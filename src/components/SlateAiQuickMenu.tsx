import React, { useState, useEffect, useRef } from "react";
import {
  Wand2,
  Sparkles,
  Layers,
  GitMerge,
  FileText,
  ListOrdered,
  Workflow,
  ArrowRight,
  Loader2,
  CheckCircle2,
  X,
} from "lucide-react";
import { THEME } from "../theme";
import { BoardElement } from "../types";

interface SlateAiQuickMenuProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenFullModal: () => void;
  selectedElements: BoardElement[];
  onApplyAiResult: (action: string, result: any) => void;
  boardTitle: string;
}

export const SlateAiQuickMenu: React.FC<SlateAiQuickMenuProps> = ({
  isOpen,
  onClose,
  onOpenFullModal,
  selectedElements,
  onApplyAiResult,
  boardTitle,
}) => {
  const [inquiry, setInquiry] = useState("");
  const [loadingAction, setLoadingAction] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  // Close on Esc or click outside
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const handleRunQuickAction = async (action: string, customPrompt?: string) => {
    try {
      setLoadingAction(action);
      setSuccessMsg(null);

      const response = await fetch("/api/ai/whiteboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          selectedElements,
          userPrompt: customPrompt || inquiry,
          boardTitle,
        }),
      });

      const data = await response.json();
      if (data.success && data.result) {
        onApplyAiResult(action, data.result);
        setSuccessMsg(`Applied ${action.replace("_", " ")}`);
        setTimeout(() => {
          onClose();
        }, 1200);
      } else {
        // If API key is not configured or failed, open full modal for interactive debugging
        onOpenFullModal();
        onClose();
      }
    } catch {
      onOpenFullModal();
      onClose();
    } finally {
      setLoadingAction(null);
    }
  };

  const handleInquirySubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inquiry.trim()) return;
    handleRunQuickAction("generate_notes", inquiry);
  };

  return (
    <div
      ref={menuRef}
      className="foundry-menu absolute top-12 right-12 z-50 w-72 p-3 border animate-in fade-in zoom-in-95 select-none"
      style={{ color: "var(--su-text-primary)" }}
    >
      {/* Header */}
      <div
        className="flex items-center justify-between pb-2 border-b"
        style={{ borderColor: "var(--su-border)" }}
      >
        <div className="flex items-center gap-2">
          <div className="p-1 rounded-md" style={{ background: "var(--su-accent-soft)" }}>
            <Wand2 size={14} style={{ color: "var(--su-accent)" }} />
          </div>
          <span className="font-bold text-xs tracking-wide">SLATE AI</span>
        </div>
        <button
          onClick={onClose}
          className="sg-icon-button w-7 h-7"
          aria-label="Close Slate AI quick menu"
        >
          <X size={13} />
        </button>
      </div>

      {/* Ask prompt input */}
      <form onSubmit={handleInquirySubmit} className="mt-2.5">
        <div className="foundry-glass-input flex items-center gap-2 px-2.5 py-1.5 text-xs">
          <input
            type="text"
            value={inquiry}
            onChange={(e) => setInquiry(e.target.value)}
            placeholder="Ask about this board..."
            className="w-full bg-transparent border-none outline-hidden text-xs"
            style={{ color: "var(--su-text-primary)" }}
            autoFocus
          />
          <button
            type="submit"
            disabled={!inquiry.trim() || !!loadingAction}
            className="p-1 rounded cursor-pointer disabled:opacity-40 transition-opacity"
            style={{ color: "var(--su-accent)" }}
          >
            {loadingAction === "generate_notes" ? <Loader2 size={13} className="animate-spin" /> : <ArrowRight size={13} />}
          </button>
        </div>
      </form>

      {/* Success Banner */}
      {successMsg && (
        <div
          className="mt-2 px-2 py-1 rounded text-[11px] flex items-center gap-1.5 font-medium"
          style={{ background: "var(--su-accent-soft)", color: "var(--su-accent)" }}
        >
          <CheckCircle2 size={13} />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Quick Actions List */}
      <div className="mt-3">
        <div
          className="px-1 py-1 text-[10px] font-bold uppercase tracking-wider"
          style={{ color: "var(--su-text-muted)" }}
        >
          Quick Actions
        </div>

        <div className="space-y-0.5 mt-0.5">
          {[
            { id: "summarize", label: "Summarize", Icon: FileText, color: "var(--su-warning)" },
            { id: "cluster", label: "Cluster Ideas", Icon: Layers, color: "var(--su-accent)" },
            {
              id: "generate_notes",
              label: "Generate Notes",
              Icon: Sparkles,
              color: "var(--su-warning)",
              prompt: "Generate 5 new creative ideas related to this board",
            },
            { id: "flowchart", label: "Create Flowchart", Icon: Workflow, color: "var(--su-info)" },
            { id: "action_items", label: "Create Action Items", Icon: ListOrdered, color: "var(--su-accent)" },
          ].map(({ id, label, Icon, color, prompt }) => (
            <button
              key={id}
              onClick={() => handleRunQuickAction(id, prompt)}
              disabled={!!loadingAction}
              className="foundry-menu-item w-full flex items-center justify-between px-2 py-1.5 text-xs text-left cursor-pointer hover:bg-[var(--su-glass-bg-control-hover)]"
            >
              <div className="flex items-center gap-2">
                <Icon size={13} style={{ color }} />
                <span>{label}</span>
              </div>
              {loadingAction === id && <Loader2 size={12} className="animate-spin" />}
            </button>
          ))}
        </div>
      </div>

      {/* Footer link to Advanced Modal */}
      <div
        className="mt-2.5 pt-2 border-t flex items-center justify-between"
        style={{ borderColor: "var(--su-border)" }}
      >
        <button
          onClick={() => {
            onClose();
            onOpenFullModal();
          }}
          className="text-[11px] font-semibold hover:underline cursor-pointer flex items-center gap-1"
          style={{ color: "var(--su-text-secondary)" }}
        >
          <span>Open AI Assistant panel</span>
          <ArrowRight size={11} />
        </button>
        <span className="text-[10px] font-mono" style={{ color: "var(--su-text-muted)" }}>
          ⌘J
        </span>
      </div>
    </div>
  );
};
