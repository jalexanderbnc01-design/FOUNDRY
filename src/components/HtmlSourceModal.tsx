import React, { useState, useEffect } from "react";
import { useEscapeToClose } from "../hooks/useEscapeToClose";
import DOMPurify from "dompurify";
import { BoardElement } from "../types";
import { X, Code, Check, Copy } from "lucide-react";

interface HtmlSourceModalProps {
  element: BoardElement | null;
  isOpen: boolean;
  onClose: () => void;
  onSave: (id: string, updatedHtml: string) => void;
}

export const HtmlSourceModal: React.FC<HtmlSourceModalProps> = ({
  element,
  isOpen,
  onClose,
  onSave,
}) => {
  const [code, setCode] = useState("");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (element) {
      setCode(element.rawHtml || element.content || "");
    }
  }, [element]);

  useEscapeToClose(isOpen, onClose);
  if (!isOpen || !element) return null;

  const handleCopy = () => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };

  const handleSave = () => {
    const sanitized = DOMPurify.sanitize(code, {
      ADD_ATTR: ["target", "rel", "style", "class"],
      ADD_TAGS: ["style", "iframe"],
    });
    onSave(element.id, sanitized);
    onClose();
  };

  return (
    <div className="sg-scrim flex items-center justify-center p-4 animate-in fade-in duration-150">
      <div
        className="foundry-glass-modal w-full max-w-2xl rounded-2xl border overflow-hidden flex flex-col max-h-[85vh]"
        style={{ color: "var(--su-text-primary)" }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="foundry-panel-header flex items-center justify-between px-6 py-4 border-b rounded-none"
          style={{ borderColor: "var(--su-border)" }}
        >
          <div className="flex items-center gap-2">
            <Code size={18} style={{ color: "var(--su-accent)" }} />
            <h3 className="font-bold text-sm">
              HTML Card Source: {element.title || element.sourceName || "Card"}
            </h3>
          </div>
          <button
            onClick={onClose}
            className="sg-icon-button"
            aria-label="Close HTML source editor"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-6 flex-1 foundry-scroll-area overflow-y-auto space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold" style={{ color: "var(--su-text-secondary)" }}>
              Raw HTML Markup
            </span>
            <button
              onClick={handleCopy}
              className="su-btn px-2.5 min-h-[28px] text-xs"
            >
              {copied ? <Check size={12} style={{ color: "var(--su-success)" }} /> : <Copy size={12} />}
              <span>{copied ? "Copied" : "Copy"}</span>
            </button>
          </div>

          <textarea
            value={code}
            onChange={(e) => setCode(e.target.value)}
            rows={12}
            className="foundry-glass-content w-full p-3 font-mono text-xs rounded-xl border outline-hidden resize-y focus:border-[var(--su-focus-ring)]"
            style={{
              background: "var(--su-bg-canvas)",
              color: "var(--su-text-primary)",
              borderColor: "var(--su-border)",
            }}
          />
        </div>

        <div
          className="flex items-center justify-end gap-2 px-6 py-4 border-t"
          style={{ borderColor: "var(--su-border)", background: "var(--su-glass-sheen)" }}
        >
          <button
            onClick={onClose}
            className="su-btn su-btn--ghost text-xs px-4"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            className="su-btn su-btn--primary text-xs px-4"
          >
            <Check size={14} />
            <span>Apply Changes</span>
          </button>
        </div>
      </div>
    </div>
  );
};
