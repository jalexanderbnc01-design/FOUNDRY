import React from "react";
import { SaveRecoveryPanel } from "../SaveRecoveryPanel";
import type { BoardElement } from "../../types";
import type { SaveStatus } from "../../services/SaveStateManager";

// Embedded "Save & Recovery" panel for the education settings `save` page.
// EducationSettingsHost passes live board/save state via `panelProps`.
export interface SaveSettingsPanelProps {
  boardId?: string;
  elements?: BoardElement[];
  elementsCount?: number;
  saveStatus?: SaveStatus;
  lastSavedAt?: number | null;
  saveErrors?: number;
  lastSaveError?: string | null;
  pendingSaveCount?: number;
  boardRevision?: number;
  connectionStatus?: "connected" | "connecting" | "offline";
  onSaveNow?: () => Promise<any>;
  onBoardChanged?: () => void;
  onOpenBoard?: (boardId: string) => void;
  saveRecoveryInitialView?: "settings" | "history" | "recovery";
  onRecoveryStateChange?: (active: boolean) => void;
}

export const SaveSettingsPanel: React.FC<{ panelProps?: SaveSettingsPanelProps }> = ({
  panelProps,
}) => {
  const {
    boardId,
    elements,
    saveStatus,
    lastSavedAt,
    saveErrors,
    lastSaveError,
    pendingSaveCount,
    boardRevision,
    connectionStatus,
    onSaveNow,
    onBoardChanged,
    onOpenBoard,
    saveRecoveryInitialView,
    onRecoveryStateChange,
  } = panelProps || {};

  if (!(boardId && elements && onSaveNow && onBoardChanged)) {
    return (
      <div className="text-xs text-[var(--su-text-muted)]">Save state is unavailable until the board is connected.</div>
    );
  }
  return (
    <SaveRecoveryPanel
      boardId={boardId}
      elements={elements}
      saveStatus={saveStatus || "saved"}
      lastSavedAt={lastSavedAt}
      saveErrors={saveErrors}
      lastSaveError={lastSaveError}
      pendingSaveCount={pendingSaveCount}
      boardRevision={boardRevision}
      connectionStatus={connectionStatus}
      onSaveNow={onSaveNow}
      onBoardChanged={onBoardChanged}
      onOpenBoard={onOpenBoard}
      initialView={saveRecoveryInitialView}
      onRecoveryStateChange={onRecoveryStateChange}
    />
  );
};

export default SaveSettingsPanel;
