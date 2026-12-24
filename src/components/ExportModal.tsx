import React, { useState } from "react";
import { useEscapeToClose } from "../hooks/useEscapeToClose";
import {
  Download,
  X,
  FileImage,
  FileCode,
  FileJson,
  Check,
  Maximize,
  Crop,
  Layers,
  Sparkles,
  Sliders,
} from "lucide-react";
import { BoardElement, Viewport, ExportOptions } from "../types";

interface ExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  elements: BoardElement[];
  selectedIds: string[];
  viewport: Viewport;
  onExport: (options: ExportOptions) => void;
  boardTitle: string;
  isDarkMode?: boolean;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  isOpen,
  onClose,
  elements,
  selectedIds,
  viewport,
  onExport,
  boardTitle,
  isDarkMode = false,
}) => {
  const [format, setFormat] = useState<"png" | "svg" | "json">("png");
  const [scale, setScale] = useState<1 | 2 | 3>(2);
  const [scope, setScope] = useState<"all" | "viewport" | "selected">(
    selectedIds.length > 0 ? "selected" : "all"
  );
  const [transparentBg, setTransparentBg] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  useEscapeToClose(isOpen, onClose);
  if (!isOpen) return null;

  const selectedCount = selectedIds.length;
  const totalCount = elements.length;

  const handleTriggerExport = () => {
    setIsExporting(true);
    try {
      onExport({
        format,
        scale,
        scope,
        transparentBg,
      });
    } finally {
      setTimeout(() => {
        setIsExporting(false);
        onClose();
      }, 300);
    }
  };

  return (
    <div className="sg-scrim flex items-center justify-center p-4 animate-in fade-in duration-150">
      <div
        className="foundry-glass-modal w-full max-w-lg rounded-2xl p-6 border transition-all"
        style={{ color: "var(--su-text-primary)" }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between pb-4 border-b"
          style={{ borderColor: "var(--su-border)" }}
        >
          <div className="flex items-center gap-2.5">
            <div
              className="p-2 rounded-xl border"
              style={{
                background: "var(--su-accent-soft)",
                color: "var(--su-accent)",
                borderColor: "var(--su-border)",
              }}
            >
              <Download size={20} />
            </div>
            <div>
              <h2 className="text-base font-bold tracking-tight" style={{ color: "var(--su-text-primary)" }}>
                Export Board
              </h2>
              <p className="text-xs" style={{ color: "var(--su-text-secondary)" }}>
                Download {boardTitle || "your whiteboard"} in high quality
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="sg-icon-button"
            aria-label="Close export modal"
          >
            <X size={18} />
          </button>
        </div>

        <div className="mt-5 space-y-5">
          {/* Format Selection */}
          <div>
            <label className="text-xs font-bold uppercase tracking-wider mb-2.5 block" style={{ color: "var(--su-text-secondary)" }}>
              File Format
            </label>
            <div className="grid grid-cols-3 gap-2.5">
              {(
                [
                  { id: "png" as const, title: "PNG Image", sub: "Raster graphic", Icon: FileImage },
                  { id: "svg" as const, title: "SVG Vector", sub: "Crisp scalable paths", Icon: FileCode },
                  { id: "json" as const, title: "Board JSON", sub: "Full backup file", Icon: FileJson },
                ]
              ).map(({ id, title, sub, Icon }) => {
                const active = format === id;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setFormat(id)}
                    className="p-3 rounded-xl border text-left transition-all cursor-pointer flex flex-col justify-between"
                    style={{
                      background: active ? "var(--su-accent-soft)" : "var(--su-glass-bg-control)",
                      borderColor: active ? "var(--su-accent)" : "var(--su-border)",
                      color: active ? "var(--su-accent)" : "var(--su-text-primary)",
                    }}
                  >
                    <div className="flex items-center justify-between">
                      <Icon size={20} />
                      {active && <Check size={16} />}
                    </div>
                    <div className="mt-3">
                      <div className="text-xs font-bold">{title}</div>
                      <div className="text-[10px]" style={{ color: "var(--su-text-secondary)" }}>{sub}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Scope Selection */}
          <div>
            <label className="text-xs font-bold uppercase tracking-wider mb-2.5 block" style={{ color: "var(--su-text-secondary)" }}>
              Export Scope
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setScope("all")}
                className={`p-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer tabular-nums ${
                  scope === "all" ? "su-btn--primary" : ""
                }`}
                style={
                  scope === "all"
                    ? {
                        background: "var(--su-accent)",
                        color: "var(--su-text-on-accent)",
                        borderColor: "var(--su-accent)",
                      }
                    : {
                        background: "var(--su-glass-bg-control)",
                        color: "var(--su-text-secondary)",
                        borderColor: "var(--su-border)",
                      }
                }
              >
                <Layers size={14} />
                <span>Entire Board ({totalCount})</span>
              </button>

              <button
                type="button"
                onClick={() => setScope("viewport")}
                className="p-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer"
                style={
                  scope === "viewport"
                    ? {
                        background: "var(--su-accent)",
                        color: "var(--su-text-on-accent)",
                        borderColor: "var(--su-accent)",
                      }
                    : {
                        background: "var(--su-glass-bg-control)",
                        color: "var(--su-text-secondary)",
                        borderColor: "var(--su-border)",
                      }
                }
              >
                <Maximize size={14} />
                <span>View Area</span>
              </button>

              <button
                type="button"
                disabled={selectedCount === 0}
                onClick={() => setScope("selected")}
                className="p-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed tabular-nums"
                style={
                  scope === "selected"
                    ? {
                        background: "var(--su-accent)",
                        color: "var(--su-text-on-accent)",
                        borderColor: "var(--su-accent)",
                      }
                    : {
                        background: "var(--su-glass-bg-control)",
                        color: "var(--su-text-secondary)",
                        borderColor: "var(--su-border)",
                      }
                }
              >
                <Crop size={14} />
                <span>Selected ({selectedCount})</span>
              </button>
            </div>
          </div>

          {/* Resolution Scale (for PNG) */}
          {format === "png" && (
            <div>
              <div className="flex items-center justify-between mb-2">
                <label className="text-xs font-bold uppercase tracking-wider" style={{ color: "var(--su-text-secondary)" }}>
                  Resolution Scale
                </label>
                <span className="text-[11px] font-medium tabular-nums" style={{ color: "var(--su-accent)" }}>
                  {scale === 1 ? "Standard (1x)" : scale === 2 ? "Retina HD (2x)" : "Ultra-HD 4K (3x)"}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {[1, 2, 3].map((s) => {
                  const active = scale === s;
                  return (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setScale(s as 1 | 2 | 3)}
                      className="flex-1 py-2 rounded-xl border text-xs font-bold transition-all cursor-pointer tabular-nums"
                      style={{
                        background: active ? "var(--su-accent-soft)" : "var(--su-glass-bg-control)",
                        borderColor: active ? "var(--su-accent)" : "var(--su-border)",
                        color: active ? "var(--su-accent)" : "var(--su-text-secondary)",
                      }}
                    >
                      {s}x
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Transparent Background Toggle */}
          {format !== "json" && (
            <label
              className="flex items-center justify-between p-3 rounded-xl border cursor-pointer select-none"
              style={{
                background: "var(--su-glass-bg-control)",
                borderColor: "var(--su-border)",
              }}
            >
              <span className="text-xs font-semibold" style={{ color: "var(--su-text-primary)" }}>
                Transparent Background
              </span>
              <input
                type="checkbox"
                checked={transparentBg}
                onChange={(e) => setTransparentBg(e.target.checked)}
                className="w-4 h-4 rounded cursor-pointer accent-[var(--su-accent)]"
              />
            </label>
          )}
        </div>

        {/* Footer Actions */}
        <div
          className="mt-6 flex items-center justify-end gap-2.5 pt-4 border-t"
          style={{ borderColor: "var(--su-border)" }}
        >
          <button
            type="button"
            onClick={onClose}
            className="su-btn su-btn--ghost text-xs"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isExporting}
            onClick={handleTriggerExport}
            className="su-btn su-btn--primary text-xs px-5"
          >
            <Download size={15} />
            <span>{isExporting ? "Generating..." : `Export ${format.toUpperCase()}`}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
