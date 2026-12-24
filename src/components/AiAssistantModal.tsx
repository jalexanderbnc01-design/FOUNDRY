import React, { useState } from "react";
import { useEscapeToClose } from "../hooks/useEscapeToClose";
import {
  Sparkles,
  X,
  Layers,
  GitMerge,
  CheckSquare,
  Copy,
  PlusCircle,
  ArrowRight,
  Loader2,
  Wand2,
  ListTree,
  Search,
} from "lucide-react";
import { BoardElement } from "../types";

interface AiAssistantModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedElements: BoardElement[];
  onApplyAiResult: (action: string, result: any) => void;
  isDarkMode?: boolean;
}

export const AiAssistantModal: React.FC<AiAssistantModalProps> = ({
  isOpen,
  onClose,
  selectedElements,
  onApplyAiResult,
  isDarkMode = false,
}) => {
  const [selectedAction, setSelectedAction] = useState<
    | "summarize"
    | "cluster"
    | "flowchart"
    | "action_items"
    | "find_duplicates"
    | "generate_notes"
  >(selectedElements.length > 0 ? "summarize" : "generate_notes");

  const [userPrompt, setUserPrompt] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEscapeToClose(isOpen, onClose);
  if (!isOpen) return null;

  const handleExecute = async () => {
    try {
      setIsLoading(true);
      setErrorMsg(null);

      const response = await fetch("/api/ai/whiteboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: selectedAction,
          selectedElements,
          userPrompt,
          boardTitle: "Slate Collaborative Whiteboard",
        }),
      });

      const data = await response.json();
      if (!data.success) {
        throw new Error(data.error || "AI assistant returned an error.");
      }

      onApplyAiResult(selectedAction, data.result);
      onClose();
    } catch (err: any) {
      console.error("AI execution error:", err);
      setErrorMsg(err.message || "Failed to execute AI request. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  const actionCards = [
    {
      id: "summarize",
      title: "Summarize Notes",
      desc: "Synthesize selected notes into key takeaways and a summary card.",
      icon: <Sparkles size={18} className="text-amber-500" />,
      requiresSelection: true,
    },
    {
      id: "cluster",
      title: "Auto-Cluster Ideas",
      desc: "Group scattered notes into thematic categories with color coding.",
      icon: <Layers size={18} className="text-blue-500" />,
      requiresSelection: true,
    },
    {
      id: "flowchart",
      title: "Create Flowchart",
      desc: "Convert steps or processes into linked shapes with connectors.",
      icon: <GitMerge size={18} className="text-emerald-500" />,
      requiresSelection: false,
    },
    {
      id: "action_items",
      title: "Extract Action Items",
      desc: "Turn brainstormed thoughts into prioritized action tasks.",
      icon: <CheckSquare size={18} className="text-purple-500" />,
      requiresSelection: false,
    },
    {
      id: "find_duplicates",
      title: "Find Duplicate Ideas",
      desc: "Identify overlapping concepts and recommendations to merge.",
      icon: <Search size={18} className="text-rose-500" />,
      requiresSelection: true,
    },
    {
      id: "generate_notes",
      title: "Brainstorm Sticky Notes",
      desc: "Generate 4–6 creative notes from your custom prompt or goal.",
      icon: <Wand2 size={18} className="text-cyan-500" />,
      requiresSelection: false,
    },
  ];

  return (
    <div
      className="sg-scrim flex items-center justify-center p-4 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="foundry-glass-modal w-full max-w-2xl rounded-2xl border overflow-hidden flex flex-col text-[var(--su-text-primary)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between px-6 py-4 border-b border-[var(--su-border)] bg-[var(--su-glass-sheen)]"
        >
          <div className="flex items-center gap-3">
            <div
              className="p-2 rounded-xl border border-[var(--su-border)] bg-[var(--su-accent-soft)]"
            >
              <Sparkles size={18} className="text-[var(--su-accent)]" />
            </div>
            <div>
              <h3 className="text-sm font-semibold flex items-center gap-2">
                Whiteboard AI Assistant
                <span
                  className="text-[10px] font-mono font-medium px-2 py-0.5 rounded-md bg-[var(--su-accent-soft)] text-[var(--su-text-link)] border border-[var(--su-border)]"
                >
                  Canvas AI
                </span>
              </h3>
              <p className="text-[11px] mt-0.5 text-[var(--su-text-secondary)]">
                {selectedElements.length > 0
                  ? `${selectedElements.length} object${selectedElements.length > 1 ? "s" : ""} selected`
                  : "Select an AI action or enter a prompt to generate notes"}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="sg-icon-button"
          >
            <X size={18} />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 space-y-5 foundry-scroll-area overflow-y-auto max-h-[70vh]">
          {/* Action selection grid */}
          <div>
            <label className="text-[10px] font-semibold uppercase tracking-wider block mb-2.5 text-[var(--su-text-muted)]">
              Select AI Action
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {actionCards.map((act) => {
                const isChosen = selectedAction === act.id;
                const isDimmed = act.requiresSelection && selectedElements.length === 0;

                return (
                  <button
                    key={act.id}
                    onClick={() => setSelectedAction(act.id as any)}
                    className={`p-3 rounded-xl text-left flex items-start gap-3 transition-all cursor-pointer border ${
                      isChosen
                        ? "bg-[var(--su-accent-soft)] border-[var(--su-accent)]"
                        : "bg-[var(--su-glass-bg-control)] border-[var(--su-border)] hover:bg-[var(--su-glass-bg-control-hover)]"
                    } ${isDimmed ? "opacity-50" : ""}`}
                  >
                    <div className="p-1.5 rounded-lg shrink-0 mt-0.5 bg-[var(--su-bg-surface)] border border-[var(--su-border)]">
                      {act.icon}
                    </div>
                    <div>
                      <div className="text-xs font-semibold flex items-center gap-1.5 text-[var(--su-text-primary)]">
                        <span>{act.title}</span>
                        {act.requiresSelection && selectedElements.length === 0 && (
                          <span className="text-[9px] font-mono text-[var(--su-warning)]">(Needs Selection)</span>
                        )}
                      </div>
                      <p className="text-[11px] leading-snug mt-0.5 text-[var(--su-text-secondary)]">
                        {act.desc}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Prompt input field */}
          <div>
            <label className="text-[10px] font-semibold uppercase tracking-wider block mb-1.5 text-[var(--su-text-muted)]">
              {selectedAction === "generate_notes" ? "Topic or Goal" : "Additional Instructions (Optional)"}
            </label>
            <input
              type="text"
              value={userPrompt}
              onChange={(e) => setUserPrompt(e.target.value)}
              placeholder={
                selectedAction === "generate_notes"
                  ? "e.g. Onboarding sprint ideas, micro-interactions, user pain points"
                  : "e.g. Focus on mobile usability and performance bottlenecks"
              }
              className="foundry-glass-input w-full px-3.5 py-2.5 text-xs outline-none"
            />
          </div>

          {errorMsg && (
            <div className="p-3 rounded-xl text-xs bg-[var(--su-error-soft)] border border-[var(--su-error)] text-[var(--su-error)]">
              {errorMsg}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-[var(--su-border)] bg-[var(--su-glass-sheen)]">
          <div className="text-[11px] text-[var(--su-text-secondary)]">
            Generated objects appear directly on the canvas.
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="su-btn su-btn--ghost"
            >
              Cancel
            </button>
            <button
              onClick={handleExecute}
              disabled={isLoading}
              className="su-btn su-btn--primary"
            >
              {isLoading ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  <span>Thinking…</span>
                </>
              ) : (
                <>
                  <Sparkles size={14} />
                  <span>Run AI Action</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
