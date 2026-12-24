import React, { useState, useRef, useMemo } from "react";
import { useEscapeToClose } from "../hooks/useEscapeToClose";
import DOMPurify from "dompurify";
import {
  X,
  Upload,
  Code2,
  Sparkles,
  Check,
  Eye,
  ShieldCheck,
  RotateCcw,
  Copy,
  Layers,
} from "lucide-react";

interface HtmlUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  onInsertHtml: (html: string, title?: string) => void;
  isDarkMode?: boolean;
}

interface TemplateItem {
  name: string;
  desc: string;
  badge: string;
  html: string;
}

const SAMPLE_HTML_TEMPLATES: TemplateItem[] = [
  {
    name: "Product Feature Card",
    badge: "UI Card",
    desc: "Header, pill badge, bullet list, and button",
    html: `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; padding: 4px;">
  <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px;">
    <span style="font-size: 11px; font-weight: 700; background: #e0f2fe; color: #0284c7; padding: 3px 8px; border-radius: 9999px; text-transform: uppercase; letter-spacing: 0.04em;">Release v2.4</span>
    <span style="font-size: 11px; color: #64748b;">Live Preview</span>
  </div>
  <h3 style="margin: 0 0 6px 0; font-size: 16px; font-weight: 700; color: #0f172a;">Real-Time Collaborative Engine</h3>
  <p style="margin: 0 0 12px 0; font-size: 13px; color: #475569; line-height: 1.5;">
    Broadcast pointer vectors and document operations across zero-latency WebSockets with conflict-free state merging.
  </p>
  <ul style="margin: 0 0 14px 0; padding-left: 18px; font-size: 12px; color: #334155; line-height: 1.6;">
    <li>Multiplayer presence & live cursor paths</li>
    <li>Interactive live DOM synchronization</li>
    <li>One-click rasterization snapshot</li>
  </ul>
  <div style="display: flex; gap: 8px;">
    <button style="background: #2563eb; color: white; border: none; padding: 6px 14px; border-radius: 6px; font-size: 12px; font-weight: 600; cursor: pointer;">
      Explore Docs &rarr;
    </button>
  </div>
</div>`,
  },
  {
    name: "Metrics & Data Table",
    badge: "Analytics Table",
    desc: "Clean data table with target metrics and growth badges",
    html: `<div style="font-family: system-ui, -apple-system, sans-serif; padding: 2px;">
  <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;">
    <strong style="font-size: 14px; color: #1e293b;">Q3 Whiteboard Performance</strong>
    <span style="font-size: 11px; background: #dcfce7; color: #15803d; padding: 2px 8px; border-radius: 9999px; font-weight: 700;">+24.8% YoY</span>
  </div>
  <table style="width: 100%; border-collapse: collapse; font-size: 12px; text-align: left;">
    <thead>
      <tr style="border-bottom: 2px solid #e2e8f0; color: #64748b;">
        <th style="padding: 6px 4px;">Metric</th>
        <th style="padding: 6px 4px;">Target</th>
        <th style="padding: 6px 4px;">Actual</th>
        <th style="padding: 6px 4px;">Status</th>
      </tr>
    </thead>
    <tbody style="color: #334155;">
      <tr style="border-bottom: 1px solid #f1f5f9;">
        <td style="padding: 6px 4px; font-weight: 500;">Active Sessions</td>
        <td style="padding: 6px 4px;">12,000</td>
        <td style="padding: 6px 4px; font-weight: 600; color: #0284c7;">14,350</td>
        <td style="padding: 6px 4px;"><span style="color: #16a34a; font-weight: 600;">● Exceeded</span></td>
      </tr>
      <tr style="border-bottom: 1px solid #f1f5f9;">
        <td style="padding: 6px 4px; font-weight: 500;">Sync Latency</td>
        <td style="padding: 6px 4px;">&lt; 50ms</td>
        <td style="padding: 6px 4px; font-weight: 600; color: #0284c7;">28ms</td>
        <td style="padding: 6px 4px;"><span style="color: #16a34a; font-weight: 600;">● Nominal</span></td>
      </tr>
      <tr>
        <td style="padding: 6px 4px; font-weight: 500;">Canvas Render FPS</td>
        <td style="padding: 6px 4px;">60 FPS</td>
        <td style="padding: 6px 4px; font-weight: 600; color: #0284c7;">60 FPS</td>
        <td style="padding: 6px 4px;"><span style="color: #16a34a; font-weight: 600;">● Smooth</span></td>
      </tr>
    </tbody>
  </table>
</div>`,
  },
  {
    name: "Live DOM Callout Banner",
    badge: "Live Callout",
    desc: "Dark mode banner with high contrast typography",
    html: `<div style="font-family: -apple-system, sans-serif; background: #0f172a; color: #f8fafc; padding: 16px; border-radius: 10px; border: 1px solid #334155;">
  <div style="display: flex; gap: 12px; align-items: flex-start;">
    <div style="font-size: 24px; line-height: 1;">⚡</div>
    <div style="flex: 1;">
      <div style="font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; color: #38bdf8; font-weight: 700; margin-bottom: 4px;">Live DOM Card</div>
      <div style="font-size: 14px; font-weight: 700; color: #ffffff; margin-bottom: 6px;">Interactive HTML on the Canvas</div>
      <p style="font-size: 12px; color: #94a3b8; margin: 0 0 10px 0; line-height: 1.5;">
        This card stays a live DOM surface — scripts, styles, and interactions keep working right on the whiteboard.
      </p>
      <span style="font-size: 11px; background: #1e293b; color: #5eead4; border: 1px solid #0f766e; padding: 2px 8px; border-radius: 4px; font-family: monospace;">
        state: live
      </span>
    </div>
  </div>
</div>`,
  },
];

export const HtmlUploadModal: React.FC<HtmlUploadModalProps> = ({
  isOpen,
  onClose,
  onInsertHtml,
  isDarkMode = false,
}) => {
  const [htmlCode, setHtmlCode] = useState(SAMPLE_HTML_TEMPLATES[0].html);
  const [cardTitle, setCardTitle] = useState("Product Feature Card");
  const [isDragging, setIsDragging] = useState(false);
  const [previewBg, setPreviewBg] = useState<"canvas" | "white" | "dark">("canvas");
  const [copied, setCopied] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Real-time sanitized HTML preview calculation via DOMPurify instantly as user types
  const sanitizedPreview = useMemo(() => {
    if (!htmlCode.trim()) return "";
    return DOMPurify.sanitize(htmlCode, {
      ADD_ATTR: ["target", "rel", "style", "class"],
      ADD_TAGS: ["style", "iframe"],
    });
  }, [htmlCode]);

  const lineCount = useMemo(() => {
    return htmlCode.split("\n").length;
  }, [htmlCode]);

  useEscapeToClose(isOpen, onClose);
  if (!isOpen) return null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    readAndSetFile(file);
  };

  const readAndSetFile = (file: File) => {
    const cleanName = file.name.replace(/\.[^/.]+$/, "");
    setCardTitle(cleanName);
    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      if (content) {
        setHtmlCode(content);
      }
    };
    reader.readAsText(file);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      readAndSetFile(file);
    }
  };

  const handleInsert = () => {
    if (!htmlCode.trim()) return;
    onInsertHtml(htmlCode, cardTitle.trim() || "HTML Card");
    onClose();
  };

  const handleSelectTemplate = (tmpl: TemplateItem) => {
    setHtmlCode(tmpl.html);
    setCardTitle(tmpl.name);
  };

  const handleCopyCode = () => {
    navigator.clipboard.writeText(htmlCode);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div
      className="sg-scrim flex items-center justify-center p-3 sm:p-6 animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="foundry-glass-modal w-full max-w-6xl rounded-2xl border overflow-hidden flex flex-col h-[90vh] max-h-[850px]"
        style={{ color: "var(--su-text-primary)" }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Header Bar */}
        <div
          className="foundry-panel-header flex items-center justify-between px-6 py-3.5 border-b shrink-0 rounded-none"
          style={{ borderColor: "var(--su-border)" }}
        >
          <div className="flex items-center gap-3">
            <div
              className="w-8 h-8 rounded-lg flex items-center justify-center border"
              style={{
                background: "var(--su-accent-soft)",
                color: "var(--su-accent)",
                borderColor: "var(--su-border)",
              }}
            >
              <Code2 size={18} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold" style={{ color: "var(--su-text-primary)" }}>
                  HTML Card Creator
                </h2>
                <span
                  className="text-[10px] font-semibold border px-2 py-0.5 rounded-md flex items-center gap-1"
                  style={{
                    background: "var(--su-accent-soft)",
                    color: "var(--su-accent)",
                    borderColor: "var(--su-border)",
                  }}
                >
                  <Layers size={11} />
                  Split-Pane Real-Time Preview
                </span>
              </div>
              <p className="text-xs" style={{ color: "var(--su-text-secondary)" }}>
                Input raw HTML on the left and see the sanitized layout rendered live on the right as you type.
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="sg-icon-button"
            title="Close"
            aria-label="Close HTML card creator"
          >
            <X size={18} />
          </button>
        </div>

        {/* Subheader: Templates & Card Title */}
        <div
          className="flex flex-wrap items-center justify-between gap-3 px-6 py-2.5 border-b shrink-0"
          style={{ borderColor: "var(--su-border)", background: "var(--su-glass-sheen)" }}
        >
          {/* Quick Starter Templates */}
          <div className="flex items-center gap-2 text-xs">
            <span className="font-medium text-[11px] flex items-center gap-1" style={{ color: "var(--su-text-secondary)" }}>
              <Sparkles size={12} style={{ color: "var(--su-warning)" }} />
              Templates:
            </span>
            <div className="flex items-center gap-1.5">
              {SAMPLE_HTML_TEMPLATES.map((tmpl) => {
                const active = cardTitle === tmpl.name;
                return (
                  <button
                    key={tmpl.name}
                    onClick={() => handleSelectTemplate(tmpl)}
                    className="px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors cursor-pointer border"
                    style={
                      active
                        ? {
                            background: "var(--su-accent-soft)",
                            color: "var(--su-accent)",
                            borderColor: "var(--su-accent)",
                            fontWeight: 600,
                          }
                        : {
                            color: "var(--su-text-secondary)",
                            borderColor: "transparent",
                            background: "transparent",
                          }
                    }
                    title={tmpl.desc}
                  >
                    {tmpl.badge}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Card Title Input */}
          <div className="flex items-center gap-2">
            <label className="text-xs font-semibold whitespace-nowrap" style={{ color: "var(--su-text-secondary)" }}>
              Card Title:
            </label>
            <input
              type="text"
              value={cardTitle}
              onChange={(e) => setCardTitle(e.target.value)}
              placeholder="e.g. Product Feature Card"
              className="foundry-glass-input px-2.5 py-1 text-xs w-48 sm:w-60"
            />
          </div>
        </div>

        {/* ================= SPLIT-PANE LAYOUT ================= */}
        <div
          className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x flex-1 overflow-hidden"
          style={{ borderColor: "var(--su-border)" }}
        >
          {/* ================= LEFT PANE: RAW HTML TEXTAREA ================= */}
          <div
            className={`flex flex-col h-full overflow-hidden relative ${
              isDragging ? "ring-2 ring-inset" : ""
            }`}
            style={{
              background: "var(--su-bg-panel)",
              borderColor: "var(--su-border)",
              ...(isDragging ? { outlineColor: "var(--su-accent)" } : {}),
            }}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
          >
            {/* Hidden file input for uploading */}
            <input
              ref={fileInputRef}
              type="file"
              accept=".html,.htm,.txt"
              onChange={handleFileChange}
              className="hidden"
            />

            {/* Left Pane Header */}
            <div
              className="px-4 py-2.5 border-b flex items-center justify-between shrink-0"
              style={{ borderColor: "var(--su-border)", background: "var(--su-bg-nav)" }}
            >
              <div className="flex items-center gap-2">
                <Code2 size={15} style={{ color: "var(--su-accent)" }} />
                <span className="text-xs font-bold" style={{ color: "var(--su-text-primary)" }}>
                  Raw HTML Input
                </span>
                <span
                  className="text-[10px] font-mono px-1.5 py-0.5 rounded border tabular-nums"
                  style={{
                    background: "var(--su-glass-bg-control)",
                    borderColor: "var(--su-border)",
                    color: "var(--su-text-secondary)",
                  }}
                >
                  {lineCount} {lineCount === 1 ? "line" : "lines"} · {htmlCode.length} chars
                </span>
              </div>

              {/* Toolbar actions for textarea */}
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => fileInputRef.current?.click()}
                  className="su-btn px-2 min-h-[26px] text-[11px]"
                  title="Upload .html file from computer"
                >
                  <Upload size={12} style={{ color: "var(--su-accent)" }} />
                  <span>Upload .html</span>
                </button>
                <button
                  onClick={handleCopyCode}
                  className="su-btn su-btn--ghost px-2 min-h-[26px] text-[11px]"
                  title="Copy raw markup to clipboard"
                >
                  {copied ? <Check size={12} style={{ color: "var(--su-success)" }} /> : <Copy size={12} />}
                  <span>{copied ? "Copied" : "Copy"}</span>
                </button>
                <button
                  onClick={() => setHtmlCode("")}
                  className="su-btn su-btn--ghost px-2 min-h-[26px] text-[11px]"
                  title="Clear input"
                >
                  <RotateCcw size={12} />
                  <span>Clear</span>
                </button>
              </div>
            </div>

            {/* Raw HTML Textarea Area (calm opaque reading/editing surface) */}
            <div className="flex-1 p-3 flex flex-col min-h-0 relative">
              <div
                className="foundry-glass-content flex-1 relative border rounded-xl overflow-hidden flex flex-col"
                style={{ borderColor: "var(--su-border-strong)" }}
              >
                <textarea
                  value={htmlCode}
                  onChange={(e) => setHtmlCode(e.target.value)}
                  placeholder="Type or paste your raw HTML here... (e.g. <div><h2>Welcome</h2><p>Interactive DOM</p></div>)"
                  className="w-full flex-1 p-3.5 font-mono text-xs outline-hidden resize-none leading-relaxed foundry-scroll-area overflow-y-auto bg-transparent"
                  style={{ color: "var(--su-text-primary)" }}
                  spellCheck={false}
                  autoFocus
                />
              </div>

              {/* Left Pane Status & Drag/Drop Notice */}
              <div className="mt-2 flex items-center justify-between text-[11px] px-0.5" style={{ color: "var(--su-text-secondary)" }}>
                <span className="flex items-center gap-1.5">
                  <span className="w-1.5 h-1.5 rounded-full" style={{ background: "var(--su-success)" }} />
                  <span>Live updating as you type</span>
                </span>
                <span className="hidden sm:inline" style={{ color: "var(--su-text-muted)" }}>
                  Tip: Drag &amp; drop any .html file onto this pane
                </span>
              </div>
            </div>
          </div>

          {/* ================= RIGHT PANE: REAL-TIME PREVIEW WINDOW ================= */}
          <div
            className="flex flex-col h-full overflow-hidden"
            style={{ background: "var(--su-bg-canvas)", borderColor: "var(--su-border)" }}
          >
            {/* Right Pane Header */}
            <div
              className="px-4 py-2.5 border-b flex items-center justify-between shrink-0"
              style={{ borderColor: "var(--su-border)", background: "var(--su-bg-nav)" }}
            >
              <div className="flex items-center gap-2">
                <Eye size={15} style={{ color: "var(--su-accent)" }} />
                <span className="text-xs font-bold" style={{ color: "var(--su-text-primary)" }}>
                  Real-Time Preview
                </span>
                <span
                  className="inline-flex items-center gap-1 text-[10px] font-semibold border px-2 py-0.5 rounded-md"
                  style={{
                    background: "var(--su-success-soft)",
                    color: "var(--su-success)",
                    borderColor: "var(--su-border)",
                  }}
                >
                  <ShieldCheck size={11} />
                  <span>DOMPurify Sanitized</span>
                </span>
              </div>

              {/* Backdrop Style Switcher */}
              <div className="flex items-center gap-1 text-[11px] font-medium" style={{ color: "var(--su-text-secondary)" }}>
                <span className="mr-1 text-[10px]" style={{ color: "var(--su-text-muted)" }}>Backdrop:</span>
                {(
                  [
                    { id: "canvas" as const, label: "Dots", title: "Canvas dot grid" },
                    { id: "white" as const, label: "Light", title: "Clean white background" },
                    { id: "dark" as const, label: "Dark", title: "Dark slate background" },
                  ]
                ).map((mode) => (
                  <button
                    key={mode.id}
                    onClick={() => setPreviewBg(mode.id)}
                    className="px-2 py-0.5 rounded-md transition-colors cursor-pointer"
                    style={
                      previewBg === mode.id
                        ? {
                            background: "var(--su-accent-soft)",
                            color: "var(--su-accent)",
                            fontWeight: 600,
                          }
                        : { color: "var(--su-text-secondary)" }
                    }
                    title={mode.title}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Preview Viewport Stage */}
            <div
              className={`flex-1 p-4 foundry-scroll-area overflow-y-auto flex items-center justify-center relative transition-colors ${
                previewBg === "canvas"
                  ? "bg-[#f8fafc]"
                  : previewBg === "white"
                  ? "bg-white"
                  : "bg-[#0B0D10]"
              }`}
              style={
                previewBg === "canvas"
                  ? {
                      backgroundImage:
                        "radial-gradient(circle, #cbd5e1 1.2px, transparent 1.2px)",
                      backgroundSize: "20px 20px",
                    }
                  : undefined
              }
            >
              {sanitizedPreview ? (
                /* Simulated Whiteboard Card Frame (keeps intentional light document render) */
                <div className="w-full max-w-md bg-white rounded-xl shadow-[0_10px_30px_rgba(0,0,0,0.12)] border border-slate-300/80 overflow-hidden flex flex-col max-h-[460px] animate-in fade-in zoom-in-98 duration-100">
                  {/* Simulated Card Header matching canvas card */}
                  <div className="h-8 px-3 bg-slate-900 text-slate-200 text-[11px] font-mono font-medium flex items-center justify-between select-none border-b border-slate-800 shrink-0">
                    <div className="flex items-center gap-1.5 truncate">
                      <span className="w-2 h-2 rounded-full bg-emerald-400" />
                      <span className="font-bold text-white tracking-wider truncate">
                        PASTED · HTML
                      </span>
                      <span className="text-[9px] text-slate-400 bg-slate-800 px-1.5 py-0.2 rounded truncate">
                        {cardTitle || "LIVE DOM"}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 text-[10px] text-slate-400">
                      <span className="px-1.5 py-0.5 bg-slate-800 border border-slate-700 rounded text-slate-300">
                        LIVE DOM
                      </span>
                    </div>
                  </div>

                  {/* Sanitized HTML Live Output Container */}
                  <div className="p-4 overflow-y-auto flex-1 text-slate-800 text-xs selection:bg-blue-100">
                    <div
                      dangerouslySetInnerHTML={{ __html: sanitizedPreview }}
                      className="html-live-rendered-preview break-words leading-relaxed"
                    />
                  </div>

                  {/* Card Simulation Footer */}
                  <div className="px-3 py-1.5 bg-slate-50 border-t border-slate-200 text-[10px] text-slate-600 flex items-center justify-between shrink-0 font-mono">
                    <span>Simulated Size: 440×320</span>
                    <span className="text-emerald-700 font-semibold flex items-center gap-1">
                      <ShieldCheck size={11} />
                      Safe Sanitized Render
                    </span>
                  </div>
                </div>
              ) : (
                /* Empty / Awaiting Input State */
                <div className="text-center p-8 max-w-xs select-none">
                  <div className="w-12 h-12 mx-auto mb-3 rounded-2xl bg-slate-200/80 text-slate-500 flex items-center justify-center">
                    <Code2 size={24} />
                  </div>
                  <h4 className={`text-xs font-bold mb-1 ${previewBg === "dark" ? "text-slate-100" : "text-slate-700"}`}>
                    Awaiting Raw HTML
                  </h4>
                  <p className={`text-[11px] leading-relaxed mb-3 ${previewBg === "dark" ? "text-slate-400" : "text-slate-500"}`}>
                    Type or paste markup in the left textarea, or choose a template above to see the sanitized output rendered here instantly.
                  </p>
                  <button
                    onClick={() => handleSelectTemplate(SAMPLE_HTML_TEMPLATES[0])}
                    className="su-btn su-btn--primary text-xs px-3 min-h-[30px]"
                  >
                    <Sparkles size={13} />
                    <span>Load Sample Template</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div
          className="flex items-center justify-between px-6 py-3.5 border-t shrink-0"
          style={{ borderColor: "var(--su-border)", background: "var(--su-glass-sheen)" }}
        >
          <div className="text-xs flex items-center gap-1.5" style={{ color: "var(--su-text-secondary)" }}>
            <span className="hidden sm:inline">Tip: You can also copy HTML from any webpage and press</span>
            <kbd
              className="px-1.5 py-0.5 border rounded font-mono text-[10px]"
              style={{
                background: "var(--su-glass-bg-control)",
                borderColor: "var(--su-border)",
                color: "var(--su-text-primary)",
              }}
            >
              Ctrl+V
            </kbd>
            <span>directly on the canvas</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={onClose}
              className="su-btn su-btn--ghost text-xs px-4"
            >
              Cancel
            </button>
            <button
              onClick={handleInsert}
              disabled={!htmlCode.trim()}
              className="su-btn su-btn--primary text-xs px-4"
            >
              <Check size={14} />
              <span>Insert HTML Card to Canvas</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
