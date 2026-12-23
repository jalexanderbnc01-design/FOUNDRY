/**
 * Phase 2 — Slate Notes Library client service.
 *
 * Read-only access to the canonical Slate Notes document library:
 *  - Provider availability + Notion tree/search + Obsidian listing + URL
 *    resolution go through the same-origin FOUNDRY server proxy
 *    (/api/education/slate-library/*), which forwards to the Slate host.
 *  - Browser-owned Slate Notes local documents are requested over the
 *    established SlateAppBridge channel (SLATE_APP_REQUEST → "slate-notes"
 *    adapter registered by the Slate shell).
 *
 * Foundry stores only SlateDocumentReference descriptors on board elements;
 * Slate Notes / providers remain the owners of document content.
 */
import { SlateDocumentReference } from "../../types";
import { getFoundryEducationBridge } from "../../lib/foundryEducationRuntime";

export interface SlateLibraryProvider {
  id: string;
  label: string;
  status: string; // "local" | "connected" | "disconnected" | "unavailable" | "url-only" | provider status string
  detail?: string;
}

export interface SlateLibraryProvidersResponse {
  ok: boolean;
  mode?: string;
  providers?: Record<string, SlateLibraryProvider>;
  error?: string;
}

export interface SlateLibraryDocument extends SlateDocumentReference {
  /** Extra display metadata that is not persisted on the board element. */
  parentId?: string | null;
  object?: string;
  archived?: boolean;
  inTrash?: boolean;
  isDirectory?: boolean;
}

export interface SlateLibraryResult<T> {
  ok: boolean;
  data?: T;
  error?: string;
  status?: string;
}

const PROVIDER_LABELS: Record<string, string> = {
  "slate-notes": "Slate Notes",
  notion: "Notion",
  notebook: "Notebook",
  obsidian: "Obsidian",
  "google-docs": "Google Docs",
  google: "Google Drive",
  local: "Local",
};

export function slateProviderLabel(provider: string | undefined): string {
  if (!provider) return "Document";
  return PROVIDER_LABELS[provider] || provider;
}

export function slateProviderColor(provider: string | undefined): string {
  switch (provider) {
    case "notion": return "#E8E4DC";
    case "notebook": return "#9ECBFF";
    case "obsidian": return "#A88BFA";
    case "google-docs":
    case "google": return "#7FB5FF";
    case "slate-notes":
    default: return "#9BE29B";
  }
}

async function fetchJson<T>(path: string, init?: RequestInit): Promise<SlateLibraryResult<T>> {
  try {
    const res = await fetch(path, {
      headers: { Accept: "application/json", ...(init?.headers || {}) },
      ...init,
    });
    const body = (await res.json().catch(() => null)) as (T & { error?: string; message?: string }) | null;
    if (!res.ok) {
      return { ok: false, error: body?.error || body?.message || `HTTP ${res.status}`, status: String(res.status) };
    }
    return { ok: true, data: (body || {}) as T };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "NETWORK_ERROR" };
  }
}

export async function getProviders(): Promise<SlateLibraryResult<SlateLibraryProvidersResponse>> {
  return fetchJson<SlateLibraryProvidersResponse>("/api/education/slate-library/providers");
}

export async function getNotionTree(): Promise<SlateLibraryResult<any>> {
  return fetchJson<any>("/api/education/slate-library/notion/tree");
}

export async function searchNotion(query: string): Promise<SlateLibraryResult<any>> {
  return fetchJson<any>(`/api/education/slate-library/notion/search?q=${encodeURIComponent(query.slice(0, 200))}`);
}

export async function getObsidianRoots(): Promise<SlateLibraryResult<any>> {
  return fetchJson<any>("/api/education/slate-library/obsidian/roots");
}

export async function listObsidianDirectory(path: string): Promise<SlateLibraryResult<any>> {
  return fetchJson<any>("/api/education/slate-library/obsidian/list", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ path }),
  });
}

export async function resolveDocumentUrl(url: string): Promise<SlateLibraryResult<{ reference?: SlateDocumentReference; degraded?: boolean }>> {
  return fetchJson<{ reference?: SlateDocumentReference; degraded?: boolean }>("/api/education/slate-library/resolve", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ url }),
  });
}

// ---------------------------------------------------------------------------
// Slate Notes bridge requests (local documents + open-in-Slate-Notes).
// These are answered by the "slate-notes" adapter registered in the Slate
// shell (SlateNotesRuntimeBridge) and delegated into the live navigator.
// ---------------------------------------------------------------------------

const SLATE_NOTES_APP_ID = "slate-notes";

function bridgeRequest(operation: string, payload: Record<string, unknown> = {}, timeoutMs = 8000) {
  const bridge = getFoundryEducationBridge();
  if (!bridge) return Promise.resolve({ ok: false as const, error: "BRIDGE_UNAVAILABLE" });
  return bridge.request(operation, payload, SLATE_NOTES_APP_ID, timeoutMs);
}

export interface SlateNotesListResponse {
  ok?: boolean;
  documents?: SlateLibraryDocument[];
  recents?: SlateLibraryDocument[];
  statuses?: Record<string, { status?: string; class?: string; message?: string }>;
  error?: string;
}

export async function listSlateNotesDocuments(): Promise<SlateLibraryResult<SlateNotesListResponse>> {
  const res = await bridgeRequest("slate-notes.documents.list", {}, 10000);
  if (!res.ok) return { ok: false, error: res.error || "SLATE_NOTES_UNAVAILABLE" };
  const result = (res.result || {}) as SlateNotesListResponse;
  return { ok: result.ok !== false, data: result, error: result.error };
}

export async function searchSlateNotes(query: string): Promise<SlateLibraryResult<SlateNotesListResponse>> {
  const res = await bridgeRequest("slate-notes.documents.search", { query }, 10000);
  if (!res.ok) return { ok: false, error: res.error || "SLATE_NOTES_UNAVAILABLE" };
  const result = (res.result || {}) as SlateNotesListResponse;
  return { ok: result.ok !== false, data: result, error: result.error };
}

/** Ask Slate Notes to open/focus a document. Best-effort; never throws. */
export async function openDocumentInSlateNotes(ref: SlateDocumentReference): Promise<boolean> {
  const res = await bridgeRequest("slate-notes.document.open", { document: ref }, 6000);
  return res.ok === true;
}
