/**
 * Phase 4 — "Create Connection" popup shown after a Workflow-mode connection
 * handle is dragged from one document card and dropped onto another. Lets
 * the user pick the relationship type; creating it goes through the
 * RelationshipEngine so the semantic record and its visual connector are
 * always created together and stay in sync (Section 4 of the brief).
 */
import React, { useEffect, useRef } from "react";
import {
  ArrowRightLeft,
  GitBranch,
  BookOpenCheck,
  ShieldCheck,
  Cpu,
  Link2,
  GitMerge,
  CornerDownLeft,
  Shuffle,
  Workflow,
  LogIn,
  LogOut,
} from "lucide-react";
import { RelationshipType } from "../../types";
import { WORKFLOW_RELATIONSHIP_TYPES } from "../../services/canvas/RelationshipEngine";
import { FOUNDRY_Z_LAYERS } from "../../theme";

const ICONS: Partial<Record<RelationshipType, React.ComponentType<{ size?: number }>>> = {
  precedes: ArrowRightLeft,
  depends_on: GitBranch,
  references: Link2,
  input: LogIn,
  output: LogOut,
  part_of: GitMerge,
  reviews: BookOpenCheck,
  approval: ShieldCheck,
  automation: Cpu,
  related_to: Workflow,
  feedback: CornerDownLeft,
  conditional: Shuffle,
};

interface WorkflowConnectionMenuProps {
  x: number;
  y: number;
  fromLabel: string;
  toLabel: string;
  onPick: (type: RelationshipType) => void;
  onClose: () => void;
  isDarkMode?: boolean;
}

export const WorkflowConnectionMenu: React.FC<WorkflowConnectionMenuProps> = ({
  x,
  y,
  fromLabel,
  toLabel,
  onPick,
  onClose,
  isDarkMode = true,
}) => {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const left = Math.min(Math.max(8, x), window.innerWidth - 232);
  const top = Math.min(Math.max(8, y), window.innerHeight - 420);

  return (
    <>
      <div className="fixed inset-0" style={{ zIndex: FOUNDRY_Z_LAYERS.dialog }} onMouseDown={onClose} />
      <div
        ref={ref}
        className="foundry-menu sg-surface sg-layer-popover fixed w-56 rounded-xl border border-[var(--su-border)] text-[var(--su-text-primary)] overflow-hidden text-xs"
        style={{ left, top, zIndex: FOUNDRY_Z_LAYERS.dialog + 1 }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="px-3 py-2 border-b border-[var(--su-border)] bg-[var(--su-glass-sheen)]">
          <div className="text-[10px] font-semibold uppercase tracking-wider text-[var(--su-accent)]">Create Connection</div>
          <div className="text-[10px] text-[var(--su-text-muted)] truncate mt-0.5">
            {fromLabel} → {toLabel}
          </div>
        </div>
        <div className="foundry-scroll-area py-1 max-h-80 overflow-y-auto">
          {WORKFLOW_RELATIONSHIP_TYPES.map(({ type, label }) => {
            const Icon = ICONS[type] || Workflow;
            return (
              <button
                key={type}
                onClick={() => onPick(type)}
                className="foundry-menu-item w-full flex items-center gap-2 px-3 py-1.5 text-left cursor-pointer hover:bg-[var(--su-glass-bg-control-hover)] text-[var(--su-text-primary)]"
              >
                <Icon size={13} />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </div>
    </>
  );
};
