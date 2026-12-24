import React, { useEffect, useRef, useState } from "react";
import { OllamaSettingsPanel } from "./OllamaSettingsPanel";
import { SaveSettingsPanel, SaveSettingsPanelProps } from "./SaveSettingsPanel";
import { DiagnosticsPagePanel } from "./DiagnosticsPagePanel";
import { CanvasSettingsPanel } from "./CanvasSettingsPanel";
import { WindowSettingsPanel } from "./WindowSettingsPanel";
import { ApplicationsSettingsPanel } from "./ApplicationsSettingsPanel";
import { GoogleSettingsPanel } from "./GoogleSettingsPanel";
import { PermissionsSettingsPanel } from "./PermissionsSettingsPanel";
import { PrivacySettingsPanel } from "./PrivacySettingsPanel";
import { GeneralSettingsPanel } from "./GeneralSettingsPanel";

// Education Settings embed host (Foundry Settings Consolidation, Phase 2+).
//
// The education controller iframe exposes #centerSettingsView with an .es-nav
// rail and .es-main content area. When the user opens a settings page that has
// a migrated system panel, this component overlays the real React panel on
// top of .es-main so the iframe's draft stub is never visible for that page.
//
// Contract (see docs/FOUNDRY_SETTINGS_CONSOLIDATION_PLAN.md §1c):
//  - ctrl.getHost() dispatches "foundry:controller-state" CustomEvents whose
//    detail includes settingsOpen / settingsPage / visible / minimized.
//  - Panel selection is driven by SETTINGS_PAGE_PANELS below.

export type EducationSettingsPage =
  | "home" | "personal" | "display" | "windows" | "apps" | "ai"
  | "assistants" | "permissions" | "knowledge" | "academic" | "workflows"
  | "apis" | "canvas" | "challenges" | "diagnostics" | "save" | "privacy"
  | "search" | string;

interface ControllerStateDetail {
  settingsOpen?: boolean;
  settingsPage?: string | null;
  visible?: boolean;
  minimized?: boolean;
}

interface PanelProps {
  controller: any;
  panelProps?: SaveSettingsPanelProps;
}

// Education settings page -> embedded system panel. Add entries as tabs migrate.
const SETTINGS_PAGE_PANELS: Record<string, React.ComponentType<PanelProps>> = {
  ai: OllamaSettingsPanel,
  save: SaveSettingsPanel,
  diagnostics: DiagnosticsPagePanel,
  canvas: CanvasSettingsPanel,
  windows: WindowSettingsPanel,
  apps: ApplicationsSettingsPanel,
  apis: GoogleSettingsPanel,
  permissions: PermissionsSettingsPanel,
  privacy: PrivacySettingsPanel,
  display: GeneralSettingsPanel,
};

interface OverlayRect {
  left: number;
  top: number;
  width: number;
  height: number;
  zIndex: number;
}

function readOverlayRect(controller: any): OverlayRect | null {
  try {
    const frame: HTMLIFrameElement | null = controller?.getFrame?.();
    const doc = frame?.contentDocument;
    const main = doc?.querySelector?.("#centerSettingsView .es-main") as HTMLElement | null;
    if (!frame || !main) return null;
    const fr = frame.getBoundingClientRect();
    const layoutW = frame.offsetWidth || 1;
    if (!fr.width || !layoutW) return null;
    const sx = fr.width / layoutW;
    const r = main.getBoundingClientRect();
    if (!r.width || !r.height) return null;
    const host: HTMLElement | null = controller?.getHost?.() || null;
    const zRaw = host ? Number(host.style.getPropertyValue("--foundry-controller-z")) : NaN;
    const zIndex = (Number.isFinite(zRaw) ? zRaw : 100) + 2;
    return {
      left: fr.left + r.left * sx,
      top: fr.top + r.top * sx,
      width: r.width * sx,
      height: r.height * sx,
      zIndex,
    };
  } catch {
    return null;
  }
}

export const EducationSettingsHost: React.FC<{
  controller: any;
  panelProps?: SaveSettingsPanelProps;
}> = ({ controller, panelProps }) => {
  const [page, setPage] = useState<string | null>(null);
  const [rect, setRect] = useState<OverlayRect | null>(null);
  const rafRef = useRef<number>(0);
  const lastRectRef = useRef<string>("");

  useEffect(() => {
    const host: HTMLElement | null = controller?.getHost?.() || null;
    if (!host) return;

    const onState = (ev: Event) => {
      const d = (ev as CustomEvent<ControllerStateDetail>).detail || {};
      const open = Boolean(d.settingsOpen) && d.visible !== false && !d.minimized;
      const p = open && d.settingsPage ? String(d.settingsPage) : null;
      setPage(SETTINGS_PAGE_PANELS[p || ""] ? p : null);
      if (!p || !SETTINGS_PAGE_PANELS[p]) {
        setRect(null);
        lastRectRef.current = "";
      }
    };

    host.addEventListener("foundry:controller-state", onState);
    host.addEventListener("foundry:controller-ready", onState);
    // Seed from current state in case the event fired before mount.
    try {
      const s = controller?.getInternalWorkspaceState?.();
      if (s) onState({ detail: s } as any);
    } catch {}

    return () => {
      host.removeEventListener("foundry:controller-state", onState);
      host.removeEventListener("foundry:controller-ready", onState);
      cancelAnimationFrame(rafRef.current);
    };
  }, [controller]);

  // Track the .es-main rect every frame while a migrated page is active —
  // the controller window drags, resizes, docks and minimizes.
  useEffect(() => {
    if (!page) {
      setRect(null);
      return;
    }
    const tick = () => {
      const next = readOverlayRect(controller);
      const sig = next ? `${next.left}|${next.top}|${next.width}|${next.height}|${next.zIndex}` : "";
      if (sig !== lastRectRef.current) {
        lastRectRef.current = sig;
        setRect(next);
      }
      rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [controller, page]);

  if (!page || !rect) return null;
  const Panel = SETTINGS_PAGE_PANELS[page];
  if (!Panel) return null;

  return (
    <div
      data-foundry-education-settings-embed={page}
      className="foundry-scroll-area foundry-glass-content"
      style={{
        position: "fixed",
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
        zIndex: rect.zIndex,
        overflow: "auto",
        background: "var(--su-bg-panel)",
        color: "var(--su-text-primary)",
        borderRadius: "0 0 12px 12px",
      }}
    >
      <div className="p-4 md:p-6">
        {/* Remount the save panel when its requested sub-view changes so
            SaveRecoveryPanel's initialView prop is honored. */}
        <Panel
          key={page === "save" ? `save:${panelProps?.saveRecoveryInitialView || "settings"}` : page}
          controller={controller}
          panelProps={panelProps}
        />
      </div>
    </div>
  );
};

export default EducationSettingsHost;
