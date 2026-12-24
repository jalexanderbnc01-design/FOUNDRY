import React from "react";
import { useEscapeToClose } from "../hooks/useEscapeToClose";
import { BOARD_TEMPLATES } from "../data/templates";
import { Template, BoardElement } from "../types";
import { generateId } from "../utils/canvasMath";
import { Sparkles, Layout, GitBranch, ArrowRight, Server, X } from "lucide-react";

interface TemplatesModalProps {
  isOpen: boolean;
  onClose: () => void;
  onApplyTemplate: (elements: BoardElement[], mode: "replace" | "add") => void;
  isDarkMode?: boolean;
}

export const TemplatesModal: React.FC<TemplatesModalProps> = ({
  isOpen,
  onClose,
  onApplyTemplate,
  isDarkMode = false,
}) => {
  useEscapeToClose(isOpen, onClose);
  if (!isOpen) return null;

  const handleSelect = (template: Template, mode: "replace" | "add") => {
    // Generate fresh unique IDs for all elements in template
    const idMap = new Map<string, string>();
    const instantiated: BoardElement[] = template.elements.map((el, i) => {
      const newId = generateId();
      idMap.set(`temp-${i}`, newId);
      return {
        ...el,
        id: newId,
      } as BoardElement;
    });

    onApplyTemplate(instantiated, mode);
    onClose();
  };

  const getIcon = (category: string) => {
    switch (category) {
      case "Agile":
        return <Layout className="text-blue-500" size={20} />;
      case "Brainstorming":
        return <Sparkles className="text-amber-500" size={20} />;
      case "Diagramming":
        return <GitBranch className="text-emerald-500" size={20} />;
      case "Architecture":
        return <Server className="text-purple-500" size={20} />;
      default:
        return <Layout size={20} />;
    }
  };

  return (
    <div className="sg-scrim flex items-center justify-center p-4">
      <div
        className="foundry-glass-modal rounded-2xl max-w-2xl w-full max-h-[85vh] flex flex-col border animate-in fade-in zoom-in-95"
        style={{ color: "var(--su-text-primary)" }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between p-5 border-b"
          style={{ borderColor: "var(--su-border)" }}
        >
          <div className="flex items-center gap-2.5">
            <div
              className="w-8 h-8 rounded-lg flex items-center justify-center border"
              style={{
                background: "var(--su-warning-soft)",
                color: "var(--su-warning)",
                borderColor: "var(--su-border)",
              }}
            >
              <Sparkles size={18} />
            </div>
            <div>
              <h2 className="text-base font-bold" style={{ color: "var(--su-text-primary)" }}>
                Foundry Template Library
              </h2>
              <p className="text-xs" style={{ color: "var(--su-text-secondary)" }}>
                Kickstart your board with production layouts
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="sg-icon-button"
            aria-label="Close templates modal"
          >
            <X size={18} />
          </button>
        </div>

        {/* Template Cards Grid */}
        <div className="p-5 foundry-scroll-area overflow-y-auto space-y-3 flex-1">
          {BOARD_TEMPLATES.map((tmpl) => (
            <div
              key={tmpl.id}
              className="foundry-glass-raised p-4 rounded-xl border transition-all flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 group"
            >
              <div className="flex items-start gap-3.5">
                <div
                  className="p-2.5 rounded-xl border transition-transform group-hover:scale-105"
                  style={{
                    background: "var(--su-bg-panel)",
                    borderColor: "var(--su-border)",
                  }}
                >
                  {getIcon(tmpl.category)}
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="font-semibold text-sm" style={{ color: "var(--su-text-primary)" }}>
                      {tmpl.name}
                    </h3>
                    <span
                      className="text-[10px] px-2 py-0.5 rounded-md font-medium border"
                      style={{
                        background: "var(--su-glass-bg-control)",
                        color: "var(--su-text-secondary)",
                        borderColor: "var(--su-border)",
                      }}
                    >
                      {tmpl.category}
                    </span>
                  </div>
                  <p className="text-xs mt-1 leading-relaxed max-w-md" style={{ color: "var(--su-text-secondary)" }}>
                    {tmpl.description}
                  </p>
                  <span className="text-[11px] font-medium mt-1 inline-block tabular-nums" style={{ color: "var(--su-text-muted)" }}>
                    {tmpl.elements.length} components included
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto justify-end shrink-0">
                <button
                  onClick={() => handleSelect(tmpl, "add")}
                  className="su-btn text-xs px-3 min-h-[32px]"
                >
                  Insert on Board
                </button>
                <button
                  onClick={() => handleSelect(tmpl, "replace")}
                  className="su-btn su-btn--primary text-xs px-3 min-h-[32px]"
                >
                  <span>Use Template</span>
                  <ArrowRight size={14} />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );

};
