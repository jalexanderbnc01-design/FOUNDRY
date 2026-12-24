import React, { useEffect, useState } from "react";
import { useEscapeToClose } from "../hooks/useEscapeToClose";
import {
  X,
  Settings,
  Shield,
  Sliders,
  HardDrive,
  Cpu,
  Layers,
  Activity,
  Network,
  Sparkles,
  BookOpen,
  Globe,
  GraduationCap,
  Database,
} from "lucide-react";
import type { SaveStatus } from "../services/SaveStateManager";
import type { BoardElement } from "../types";
import { FOUNDRY_Z_LAYERS } from "../theme";
import { sharedDatabaseClient } from "../services/data/SharedDatabaseClient";
import { applicationRegistry } from "../services/ApplicationRegistry";
import { windowManager } from "../services/WindowManager";
import { GeneralSettingsPanel } from "./settings/GeneralSettingsPanel";
import { OllamaSettingsPanel } from "./settings/OllamaSettingsPanel";
import { GoogleSettingsPanel } from "./settings/GoogleSettingsPanel";
import { CanvasSettingsPanel } from "./settings/CanvasSettingsPanel";
import { SaveSettingsPanel } from "./settings/SaveSettingsPanel";
import { WindowSettingsPanel } from "./settings/WindowSettingsPanel";
import { ApplicationsSettingsPanel } from "./settings/ApplicationsSettingsPanel";
import { BridgeSettingsPanel } from "./settings/BridgeSettingsPanel";
import { PermissionsSettingsPanel } from "./settings/PermissionsSettingsPanel";
import { PrivacySettingsPanel } from "./settings/PrivacySettingsPanel";
import { DiagnosticsSettingsPanel } from "./settings/DiagnosticsSettingsPanel";

export type SettingsTab =
  | "general"
  | "ollama"
  | "knowledge"
  | "google"
  | "academic"
  | "privacy"
  | "canvas"
  | "window"
  | "save"
  | "applications"
  | "bridge"
  | "permissions"
  | "storage"
  | "data"
  | "diagnostics";

export interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialTab?: SettingsTab;
  // UI-STD-001 Phase 7/8 — layout and save/recovery dashboard values.
  elementsCount?: number;
  saveStatus?: SaveStatus;
  lastSavedAt?: number | null;
  saveErrors?: number;
  pendingSaveCount?: number;
  boardId?: string;
  elements?: BoardElement[];
  lastSaveError?: string | null;
  boardRevision?: number;
  connectionStatus?: "connected" | "connecting" | "offline";
  onSaveNow?: () => Promise<any>;
  onBoardChanged?: () => void;
  onOpenBoard?: (boardId: string) => void;
  saveRecoveryInitialView?: "settings" | "history" | "recovery";
  onRecoveryStateChange?: (active: boolean) => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  isOpen,
  onClose,
  initialTab,
  elementsCount,
  saveStatus,
  lastSavedAt,
  saveErrors,
  pendingSaveCount,
  boardId,
  elements,
  lastSaveError,
  boardRevision,
  connectionStatus,
  onSaveNow,
  onBoardChanged,
  onOpenBoard,
  saveRecoveryInitialView,
  onRecoveryStateChange,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTab>(initialTab || "general");
  const [dbStats, setDbStats] = useState<{
    coursesCount?: number;
    assignmentsCount?: number;
    tasksCount?: number;
    documentsCount?: number;
    memoriesCount?: number;
  } | null>(null);

  useEffect(() => {
    if (isOpen && initialTab) {
      setActiveTab(initialTab);
    }
  }, [isOpen, initialTab]);

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    sharedDatabaseClient
      .init()
      .then(() => sharedDatabaseClient.getStats())
      .then((s) => {
        if (!cancelled) setDbStats(s);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  useEscapeToClose(isOpen, onClose);
  if (!isOpen) return null;

  const tabs: Array<{ id: SettingsTab; label: string; icon: React.ComponentType<any> }> = [
    { id: "general", label: "Workspace & General", icon: Settings },
    { id: "ollama", label: "Ollama & AI Engine", icon: Sparkles },
    { id: "knowledge", label: "Knowledge & Memory", icon: BookOpen },
    { id: "google", label: "APIs & Integrations", icon: Globe },
    { id: "academic", label: "Academic Management", icon: GraduationCap },
    { id: "privacy", label: "Data & Privacy", icon: Database },
    { id: "canvas", label: "Canvas & Engines", icon: Sliders },
    { id: "window", label: "Window Management", icon: Layers },
    { id: "save", label: "Save & Recovery", icon: Shield },
    { id: "applications", label: "Applications", icon: Cpu },
    { id: "bridge", label: "Communication Bridge", icon: Network },
    { id: "permissions", label: "Permissions", icon: Shield },
    { id: "storage", label: "Storage & Persistence", icon: HardDrive },
    { id: "data", label: "Board Data & Backups", icon: Database },
    { id: "diagnostics", label: "Diagnostics & Log", icon: Activity },
  ];

  const openEducationCenter = (page?: string) => {
    onClose();
    applicationRegistry.launch("education-center");
    windowManager.open("education-center");
    if (page) {
      window.dispatchEvent(new CustomEvent("foundry:open-education-settings", { detail: { page } }));
    }
  };

  return (
    <div
      className="fixed inset-0 flex items-center justify-center bg-black/55 backdrop-blur-sm p-4"
      style={{ zIndex: FOUNDRY_Z_LAYERS.dialog }}
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Foundry System Settings"
        className="foundry-panel sg-surface sg-layer-modal w-full max-w-5xl h-[740px] max-h-[90vh] rounded-2xl border border-[var(--su-glass-border)] flex flex-col shadow-2xl overflow-hidden text-[var(--su-text-primary)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="foundry-panel-header h-13 px-5 border-b border-[var(--su-border)] flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <Settings size={17} className="text-[var(--su-accent)]" />
            <span className="font-semibold text-sm tracking-tight text-[var(--su-text-primary)]">
              Foundry System Settings
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-[var(--su-glass-bg-control-hover)] text-[var(--su-text-muted)] hover:text-[var(--su-text-primary)] cursor-pointer transition-colors"
            title="Close Settings"
            aria-label="Close Settings"
          >
            <X size={17} />
          </button>
        </div>

        {/* Content Body */}
        <div className="flex flex-1 min-h-0 overflow-hidden">
          {/* Sidebar */}
          <nav
            aria-label="Settings sections"
            className="w-56 border-r border-[var(--su-border)] bg-[var(--su-bg-surface)] foundry-scroll-area overflow-y-auto p-2.5 space-y-1 shrink-0"
          >
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`foundry-menu-item w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-medium transition-colors cursor-pointer text-left border ${
                    isActive
                      ? "bg-[var(--su-accent-soft)] text-[var(--su-accent)] border-[var(--su-accent)]/30"
                      : "text-[var(--su-text-secondary)] hover:text-[var(--su-text-primary)] hover:bg-[var(--su-glass-bg-control-hover)] border-transparent"
                  }`}
                >
                  <Icon
                    size={15}
                    className={isActive ? "text-[var(--su-accent)] shrink-0" : "text-[var(--su-text-muted)] shrink-0"}
                  />
                  <span className="truncate">{tab.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Tab Pane */}
          <div className="flex-1 foundry-scroll-area foundry-glass-content overflow-y-auto p-6">
            {activeTab === "general" && <GeneralSettingsPanel />}
            {activeTab === "ollama" && <OllamaSettingsPanel />}
            {activeTab === "google" && <GoogleSettingsPanel />}
            {activeTab === "canvas" && <CanvasSettingsPanel />}
            {activeTab === "window" && (
              <WindowSettingsPanel
                panelProps={{
                  elementsCount,
                  saveStatus,
                  lastSavedAt,
                  pendingSaveCount,
                  saveErrors,
                }}
              />
            )}
            {activeTab === "save" && (
              <SaveSettingsPanel
                panelProps={{
                  boardId,
                  elements,
                  elementsCount,
                  saveStatus,
                  lastSavedAt,
                  saveErrors,
                  pendingSaveCount,
                  boardRevision,
                  connectionStatus,
                  onSaveNow,
                  onBoardChanged,
                  onOpenBoard,
                  saveRecoveryInitialView,
                  onRecoveryStateChange,
                }}
              />
            )}
            {activeTab === "applications" && <ApplicationsSettingsPanel />}
            {activeTab === "bridge" && <BridgeSettingsPanel />}
            {activeTab === "permissions" && <PermissionsSettingsPanel />}
            {(activeTab === "privacy" || activeTab === "storage" || activeTab === "data") && (
              <PrivacySettingsPanel />
            )}
            {activeTab === "diagnostics" && <DiagnosticsSettingsPanel />}

            {activeTab === "knowledge" && (
              <div className="space-y-5 max-w-2xl">
                <div className="border-b border-[var(--su-border)] pb-3">
                  <h3 className="text-sm font-semibold text-[var(--su-text-primary)]">
                    Knowledge Base &amp; AI Memory
                  </h3>
                  <p className="text-xs text-[var(--su-text-secondary)] mt-0.5">
                    Manage indexed documents, study memory records, and semantic retrieval sources inside Education Studio.
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="foundry-glass-raised rounded-xl p-3.5 border border-[var(--su-border)]">
                    <div className="text-[11px] text-[var(--su-text-muted)]">Indexed Documents</div>
                    <div className="text-lg font-semibold text-[var(--su-text-primary)] tabular-nums mt-0.5">
                      {dbStats?.documentsCount ?? sharedDatabaseClient.getDocuments().length}
                    </div>
                  </div>
                  <div className="foundry-glass-raised rounded-xl p-3.5 border border-[var(--su-border)]">
                    <div className="text-[11px] text-[var(--su-text-muted)]">Saved AI Memories</div>
                    <div className="text-lg font-semibold text-[var(--su-text-primary)] tabular-nums mt-0.5">
                      {dbStats?.memoriesCount ?? sharedDatabaseClient.getMemories().length}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => openEducationCenter("knowledge")}
                  className="su-btn-primary px-3.5 py-2 rounded-xl text-xs font-medium cursor-pointer"
                >
                  Open Knowledge &amp; Memory in Education Studio
                </button>
              </div>
            )}

            {activeTab === "academic" && (
              <div className="space-y-5 max-w-2xl">
                <div className="border-b border-[var(--su-border)] pb-3">
                  <h3 className="text-sm font-semibold text-[var(--su-text-primary)]">
                    Academic Management
                  </h3>
                  <p className="text-xs text-[var(--su-text-secondary)] mt-0.5">
                    Configure courses, assignments, and study tasks synced across Foundry and Class.
                  </p>
                </div>
                <div className="grid grid-cols-3 gap-3">
                  <div className="foundry-glass-raised rounded-xl p-3.5 border border-[var(--su-border)]">
                    <div className="text-[11px] text-[var(--su-text-muted)]">Courses</div>
                    <div className="text-lg font-semibold text-[var(--su-text-primary)] tabular-nums mt-0.5">
                      {dbStats?.coursesCount ?? sharedDatabaseClient.getCourses().length}
                    </div>
                  </div>
                  <div className="foundry-glass-raised rounded-xl p-3.5 border border-[var(--su-border)]">
                    <div className="text-[11px] text-[var(--su-text-muted)]">Assignments</div>
                    <div className="text-lg font-semibold text-[var(--su-text-primary)] tabular-nums mt-0.5">
                      {dbStats?.assignmentsCount ?? sharedDatabaseClient.getAssignments().length}
                    </div>
                  </div>
                  <div className="foundry-glass-raised rounded-xl p-3.5 border border-[var(--su-border)]">
                    <div className="text-[11px] text-[var(--su-text-muted)]">Study Tasks</div>
                    <div className="text-lg font-semibold text-[var(--su-text-primary)] tabular-nums mt-0.5">
                      {dbStats?.tasksCount ?? sharedDatabaseClient.getTasks().length}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => openEducationCenter("academic")}
                  className="su-btn-primary px-3.5 py-2 rounded-xl text-xs font-medium cursor-pointer"
                >
                  Open Academic Management in Education Studio
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default SettingsModal;
