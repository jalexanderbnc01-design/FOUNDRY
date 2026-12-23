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

  const bg = isDarkMode ? "#101214" : "#F8F9FA";
  const bgHeader = isDarkMode ? "#0B0D0F" : "#F0F0F0";
  const border = isDarkMode ? "#292C30" : "#D1D5DB";
  const text = isDarkMode ? "#F5F5F5" : "#111827";
  const textSec = isDarkMode ? "#8B929C" : "#6B7280";
  const cardBg = isDarkMode ? "#17191C" : "#FFFFFF";
  const cardBorder = isDarkMode ? "#292C30" : "#E5E7EB";
  const inputBg = isDarkMode ? "#17191C" : "#FFFFFF";

  return (
    <div
      className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl rounded-2xl border shadow-2xl overflow-hidden flex flex-col"
        style={{ background: bg, borderColor: border, color: text }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between px-6 py-4 border-b"
          style={{ background: bgHeader, borderColor: border }}
        >
          <div className="flex items-center gap-3">
            <div
              className="p-2 rounded-xl"
              style={{ background: "rgba(188,229,248,0.12)", border: "1px solid rgba(188,229,248,0.25)" }}
            >
              <Sparkles size={18} style={{ color: "#BCE5F8" }} />
            </div>
            <div>
              <h3 className="text-sm font-bold flex items-center gap-2">
                Whiteboard AI Assistant
                <span
                  className="text-[10px] font-mono font-medium px-2 py-0.5 rounded-full"
                  style={{ background: "rgba(188,229,248,0.1)", color: "#BCE5F8", border: "1px solid rgba(188,229,248,0.2)" }}
                >
                  Canvas AI
                </span>
              </h3>
              <p className="text-[11px] mt-0.5" style={{ color: textSec }}>
                {selectedElements.length > 0
                  ? `${selectedElements.length} object${selectedElements.length > 1 ? "s" : ""} selected`
                  : "Select an AI action or enter a prompt to generate notes"}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg transition-colors cursor-pointer"
            style={{ color: textSec }}
            onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.background = isDarkMode ? "#202327" : "#E5E7EB"; (e.currentTarget as HTMLButtonElement).style.color = text; }}
            onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.background = "transparent"; (e.currentTarget as HTMLButtonElement).style.color = textSec; }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6 space-y-5 overflow-y-auto max-h-[70vh]">
          {/* Action selection grid */}
          <div>
            <label className="text-[10px] font-bold uppercase tracking-wider block mb-2.5" style={{ color: textSec }}>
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
                    className={`p-3 rounded-xl text-left flex items-start gap-3 transition-all cursor-pointer border ${isDimmed ? "opacity-50" : ""}`}
                    style={{
                      background: isChosen ? (isDarkMode ? "rgba(188,229,248,0.08)" : "rgba(59,130,246,0.06)") : cardBg,
                      borderColor: isChosen ? "#BCE5F8" : cardBorder,
                      boxShadow: isChosen ? "0 0 0 1px rgba(188,229,248,0.3)" : "none",
                    }}
                  >
                    <div
                      className="p-1.5 rounded-lg shrink-0 mt-0.5"
                      style={{ background: isDarkMode ? "#202327" : "#F3F4F6" }}
                    >
                      {act.icon}
                    </div>
                    <div>
                      <div className="text-xs font-semibold flex items-center gap-1.5" style={{ color: text }}>
                        <span>{act.title}</span>
                        {act.requiresSelection && selectedElements.length === 0 && (
                          <span className="text-[9px] font-mono" style={{ color: "#C4934B" }}>(Needs Selection)</span>
                        )}
                      </div>
                      <p className="text-[11px] leading-snug mt-0.5" style={{ color: textSec }}>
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
            <label className="text-[10px] font-bold uppercase tracking-wider block mb-1.5" style={{ color: textSec }}>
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
              className="w-full px-3.5 py-2.5 rounded-xl text-xs outline-none transition-colors border"
              style={{ background: inputBg, borderColor: border, color: text }}
              onFocus={(e) => { (e.target as HTMLInputElement).style.borderColor = "#BCE5F8"; }}
              onBlur={(e) => { (e.target as HTMLInputElement).style.borderColor = border; }}
            />
          </div>

          {errorMsg && (
            <div
              className="p-3 rounded-xl text-xs"
              style={{ background: "rgba(165,84,69,0.1)", border: "1px solid rgba(165,84,69,0.3)", color: "#A55445" }}
            >
              {errorMsg}
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          className="flex items-center justify-between px-6 py-4 border-t"
          style={{ background: bgHeader, borderColor: border }}
        >
          <div className="text-[11px]" style={{ color: textSec }}>
            Generated objects appear directly on the canvas.
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="px-3.5 py-2 text-xs font-medium rounded-xl transition-colors cursor-pointer"
              style={{ color: textSec }}
              onMouseEnter={(e) => { (e.currentTarget as HTMLButtonElement).style.background = isDarkMode ? "#202327" : "#E5E7EB"; }}
              onMouseLeave={(e) => { (e.currentTarget as HTMLButtonElement).style.background = "transparent"; }}
            >
              Cancel
            </button>
            <button
              onClick={handleExecute}
              disabled={isLoading}
              className="px-4 py-2 text-xs font-semibold rounded-xl shadow-xs transition-all flex items-center gap-2 cursor-pointer disabled:opacity-50"
              style={{ background: "#1a4a3a", border: "1px solid #2a6a52", color: "#39E58C" }}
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
