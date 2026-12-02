/**
 * Foundry Google Picker Client Loader
 * Uses client-side Google Picker JS widget strictly in the parent host window.
 * Follows AI Studio Picker rules:
 *  - No developer key required.
 *  - Uses ancestorOrigins / window.location.origin for iframe safety.
 *  - Never exposes raw OAuth tokens to companion iframes.
 */
import { googleOAuthManager } from "./GoogleOAuthManager";

declare global {
  interface Window {
    gapi?: any;
    google?: any;
  }
}

export type GooglePickerViewPreset = "docs" | "documents" | "spreadsheets" | "presentations" | "forms" | "folders";

export interface PickedGoogleFile {
  id: string;
  name: string;
  mimeType: string;
  url?: string;
  iconUrl?: string;
  sizeBytes?: number;
}

let gapiLoadPromise: Promise<void> | null = null;

export async function ensureGooglePickerLoaded(): Promise<boolean> {
  if (typeof window === "undefined") return false;
  if (window.google?.picker?.PickerBuilder) return true;

  if (!gapiLoadPromise) {
    gapiLoadPromise = new Promise<void>((resolve, reject) => {
      const existing = document.querySelector('script[src="https://apis.google.com/js/api.js"]') as HTMLScriptElement | null;
      const loadPickerModule = () => {
        if (!window.gapi) {
          reject(new Error("Google API client failed to initialize."));
          return;
        }
        window.gapi.load("picker", {
          callback: () => resolve(),
          onerror: () => reject(new Error("Failed to load Google Picker module.")),
        });
      };

      if (existing) {
        if (window.gapi) loadPickerModule();
        else {
          existing.addEventListener("load", loadPickerModule, { once: true });
          existing.addEventListener("error", () => reject(new Error("Failed to load apis.google.com/js/api.js")), {
            once: true,
          });
        }
        return;
      }

      const script = document.createElement("script");
      script.src = "https://apis.google.com/js/api.js";
      script.async = true;
      script.defer = true;
      script.onload = loadPickerModule;
      script.onerror = () => reject(new Error("Blocked or failed loading Google Picker script (apis.google.com)."));
      document.head.appendChild(script);
    });
  }

  try {
    await gapiLoadPromise;
    return Boolean(window.google?.picker?.PickerBuilder);
  } catch (err) {
    gapiLoadPromise = null;
    throw err;
  }
}

export async function openGooglePicker(options?: {
  view?: GooglePickerViewPreset;
  multiSelect?: boolean;
  title?: string;
}): Promise<{ ok: boolean; cancelled?: boolean; files: PickedGoogleFile[]; error?: string }> {
  const token = googleOAuthManager.getAccessToken();
  const state = googleOAuthManager.getState();
  if (!token || !state.connected || !state.verified) {
    return {
      ok: false,
      files: [],
      error: "AUTH_REQUIRED: Connect and verify your Google account in Settings before opening Google Picker.",
    };
  }

  try {
    const ready = await ensureGooglePickerLoaded();
    if (!ready || !window.google?.picker) {
      return { ok: false, files: [], error: "Google Picker widget unavailable in this browser." };
    }

    const gp = window.google.picker;
    const pickerOrigin =
      window.location.ancestorOrigins && window.location.ancestorOrigins.length > 0
        ? window.location.ancestorOrigins[window.location.ancestorOrigins.length - 1]
        : window.location.origin;

    const viewMap: Record<GooglePickerViewPreset, any> = {
      docs: gp.ViewId.DOCS,
      documents: gp.ViewId.DOCUMENTS,
      spreadsheets: gp.ViewId.SPREADSHEETS,
      presentations: gp.ViewId.PRESENTATIONS,
      forms: gp.ViewId.FORMS,
      folders: gp.ViewId.FOLDERS,
    };

    const viewId = viewMap[options?.view || "docs"] || gp.ViewId.DOCS;

    return await new Promise((resolve) => {
      const builder = new gp.PickerBuilder()
        .addView(viewId)
        .setOAuthToken(token)
        .setOrigin(pickerOrigin)
        .setCallback((data: any) => {
          if (data.action === gp.Action.PICKED) {
            const docs = Array.isArray(data.docs) ? data.docs : [];
            const files: PickedGoogleFile[] = docs.map((d: any) => ({
              id: String(d.id || ""),
              name: String(d.name || "Untitled"),
              mimeType: String(d.mimeType || "application/octet-stream"),
              url: d.url ? String(d.url) : undefined,
              iconUrl: d.iconUrl ? String(d.iconUrl) : undefined,
              sizeBytes: typeof d.sizeBytes === "number" ? d.sizeBytes : undefined,
            }));
            resolve({ ok: true, cancelled: false, files });
          } else if (data.action === gp.Action.CANCEL) {
            resolve({ ok: true, cancelled: true, files: [] });
          }
        });

      if (options?.multiSelect) {
        builder.enableFeature(gp.Feature.MULTISELECT_ENABLED);
      }
      if (options?.title) {
        builder.setTitle(options.title);
      }

      const picker = builder.build();
      picker.setVisible(true);
    });
  } catch (e: any) {
    return {
      ok: false,
      files: [],
      error: e?.message || "Failed to launch Google Picker.",
    };
  }
}
