import React, { useEffect, useState, useRef } from "react";
import {
  Sparkles,
  ChevronDown,
  Plus,
  MoreHorizontal,
  Minus,
  Maximize2,
  X,
  Send,
  Paperclip,
  CheckCircle2,
  Copy,
  ArrowRight,
  BookOpen,
  HelpCircle,
  FileText,
  Sigma,
  Lightbulb,
  ListTree,
} from "lucide-react";
import type { WorkspaceColumn, Block, BlockType, SourceItem } from "@/lib/blocks";
import type { KBFile } from "@/lib/knowledgeBase";

type Message = {
  id: string;
  sender: "user" | "ai";
  text: string;
  timestamp: string;
};

type QuickAction = {
  label: string;
  badge?: string;
  prompt: string;
  icon: React.ComponentType<{ className?: string }>;
};

const QUICK_ACTIONS: QuickAction[] = [
  {
    label: "Explain selected text",
    badge: "Context",
    prompt: "Explain the selected text or concept in clear terms.",
    icon: HelpCircle,
  },
  {
    label: "Review my notes",
    prompt: "Review my notebook columns and check for clarity or gaps.",
    icon: BookOpen,
  },
  {
    label: "Ask me questions",
    badge: "Quiz",
    prompt: "Test my understanding with 3 quiz questions based on this page.",
    icon: Sparkles,
  },
  {
    label: "Summarize this page",
    prompt: "Provide a concise summary of the key takeaways on this page.",
    icon: FileText,
  },
  {
    label: "Review mathematical expressions",
    prompt: "Check equations and formulas in this notebook for accuracy.",
    icon: Sigma,
  },
  {
    label: "Generate study material",
    prompt: "Create flashcards or bullet study guides from these notes.",
    icon: Lightbulb,
  },
  {
    label: "Suggest learning resources",
    prompt: "Recommend further readings and resources for this subject.",
    icon: BookOpen,
  },
  {
    label: "Organize notebook content",
    prompt: "Suggest how to restructure or organize these columns.",
    icon: ListTree,
  },
];

export function AIAssistantPanel({
  open,
  onClose,
  pageTitle,
  columns,
  sources = [],
  kbFiles = [],
  onInsertBlock,
  onNewColumn,
  externalPromptRequest,
}: {
  open: boolean;
  onClose: () => void;
  pageTitle: string;
  columns: WorkspaceColumn[];
  sources?: SourceItem[];
  kbFiles?: KBFile[];
  onInsertBlock: (columnId: string, type: BlockType, text?: string) => void;
  onNewColumn: (title: string, blocks: Block[]) => void;
  externalPromptRequest?: { id: string; text: string } | null;
}) {
  const [position, setPosition] = useState({
    x: typeof window !== "undefined" ? window.innerWidth - 440 : 400,
    y: 90,
  });
  const [size, setSize] = useState({ width: 410, height: 600 });
  const [minimized, setMinimized] = useState(false);
  const [maximized, setMaximized] = useState(false);

  const [messages, setMessages] = useState<Message[]>([]);
  const [inputVal, setInputVal] = useState("");
  const [selectedContext, setSelectedContext] = useState<string>("Current Page");
  const [aiMode, setAiMode] = useState<string>("Auto");
  const [loading, setLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const windowRef = useRef<HTMLDivElement | null>(null);

  // Dragging title bar
  const startDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button") || maximized) return;
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = position.x;
    const origY = position.y;

    const onMove = (ev: PointerEvent) => {
      setPosition({
        x: Math.max(10, Math.min(window.innerWidth - 150, origX + (ev.clientX - startX))),
        y: Math.max(10, Math.min(window.innerHeight - 150, origY + (ev.clientY - startY))),
      });
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  // Resizing edges
  const startResize = (e: React.PointerEvent<HTMLDivElement>, direction: string) => {
    e.preventDefault();
    e.stopPropagation();
    const startX = e.clientX;
    const startY = e.clientY;
    const startW = size.width;
    const startH = size.height;

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      setSize({
        width: Math.max(320, Math.min(800, startW + dx)),
        height: Math.max(420, Math.min(900, startH + dy)),
      });
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const selectedSources = sources
    .filter((s) => s.selected)
    .map((s) => {
      if (!s.kbFileId) return s;
      const kb = kbFiles.find((f) => f.id === s.kbFileId);
      if (!kb) return s;
      return {
        ...s,
        title: kb.name,
        content: kb.editedTextContent ?? kb.textContent ?? s.content,
      };
    });

  const handleSend = (textToSend?: string) => {
    const text = textToSend || inputVal;
    if (!text.trim()) return;

    const userMsg: Message = {
      id: Math.random().toString(36).slice(2, 8),
      sender: "user",
      text,
      timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
    };

    setMessages((prev) => [...prev, userMsg]);
    if (!textToSend) setInputVal("");
    setLoading(true);

    setTimeout(() => {
      const sourceSummary =
        selectedSources.length > 0
          ? ` and ${selectedSources.length} selected source${selectedSources.length === 1 ? "" : "s"} (${selectedSources.map((s) => s.title).join(", ")})`
          : "";
      const aiResponseText = `[Simulated AI Assistant]\nContext: ${selectedContext} · Mode: ${aiMode}\nBased on your notebook page "${pageTitle}", columns (${columns.map((c) => c.title).join(", ")})${sourceSummary}: Here is the breakdown regarding "${text}".\n\n1. Key concepts are well organized.\n2. You can insert this synthesized explanation directly into any column or create a new column study guide.`;
      const aiMsg: Message = {
        id: Math.random().toString(36).slice(2, 8),
        sender: "ai",
        text: aiResponseText,
        timestamp: new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }),
      };
      setMessages((prev) => [...prev, aiMsg]);
      setLoading(false);
    }, 700);
  };

  const lastPromptIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!open || !externalPromptRequest) return;
    if (lastPromptIdRef.current === externalPromptRequest.id) return;
    lastPromptIdRef.current = externalPromptRequest.id;
    setMinimized(false);
    handleSend(externalPromptRequest.text);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, externalPromptRequest]);

  if (!open) return null;

  if (minimized) {
    const minimizedTop = typeof window !== "undefined" ? window.innerHeight - 60 : 520;
    return (
      <div
        style={{ left: `${position.x}px`, top: `${minimizedTop}px` }}
        className="fixed z-50 flex items-center gap-2 rounded-lg border border-border bg-sidebar px-4 py-2 text-xs font-medium text-sidebar-foreground shadow-2xl cursor-pointer"
        onClick={() => setMinimized(false)}
      >
        <Sparkles className="h-4 w-4 text-primary" />
        <span>AI Assistant ({pageTitle})</span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onClose();
          }}
          className="ml-2 rounded p-0.5 hover:bg-sidebar-accent"
        >
          <X className="h-3 w-3" />
        </button>
      </div>
    );
  }

  const currentBoxStyle = maximized
    ? { inset: "12px", width: "auto", height: "auto" }
    : {
        left: `${position.x}px`,
        top: `${position.y}px`,
        width: `${size.width}px`,
        height: `${size.height}px`,
      };

  return (
    <div
      ref={windowRef}
      style={currentBoxStyle}
      className="fixed z-50 flex flex-col rounded-xl border border-border bg-sidebar text-sidebar-foreground shadow-2xl overflow-hidden backdrop-blur-md"
    >
      {/* Draggable Title Bar / Header */}
      <div
        onPointerDown={startDrag}
        className="flex h-11 shrink-0 items-center justify-between border-b border-sidebar-border px-3.5 bg-sidebar/90 cursor-grab active:cursor-grabbing select-none"
      >
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex h-6 w-6 items-center justify-center rounded-full bg-primary/25 text-primary">
            <Sparkles className="h-3.5 w-3.5" />
          </div>
          <span className="truncate text-xs font-medium text-sidebar-accent-foreground">
            New AI chat
          </span>
          <ChevronDown className="h-3 w-3 text-muted-foreground" />
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setMessages([])}
            className="rounded p-1 text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
            title="New chat"
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            className="rounded p-1 text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
            title="Settings"
          >
            <MoreHorizontal className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setMinimized(true)}
            className="rounded p-1 text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
            title="Minimize"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setMaximized(!maximized)}
            className="rounded p-1 text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
            title={maximized ? "Restore" : "Maximize"}
          >
            <Maximize2 className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-muted-foreground hover:bg-sidebar-accent hover:text-destructive"
            title="Close"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Main Body */}
      <div className="flex flex-1 flex-col overflow-y-auto p-4 space-y-4">
        {messages.length === 0 ? (
          <div className="flex flex-1 flex-col items-center justify-center text-center my-auto py-6">
            <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-secondary text-foreground shadow-inner">
              <span className="text-2xl font-serif">ℵ</span>
            </div>
            <h2 className="text-base font-semibold text-foreground">How can I help you today?</h2>
            <p className="mt-1 text-xs text-muted-foreground max-w-xs">
              Select a quick action below or ask any question about your Student Notebook pages.
            </p>

            <div className="mt-5 grid w-full grid-cols-1 gap-2 text-left">
              {QUICK_ACTIONS.map((qa) => {
                const Icon = qa.icon;
                return (
                  <button
                    key={qa.label}
                    type="button"
                    onClick={() => handleSend(qa.prompt)}
                    className="flex items-center justify-between rounded-lg border border-sidebar-border bg-sidebar-accent/30 px-3 py-2 text-xs text-sidebar-accent-foreground transition-colors hover:border-ring/50 hover:bg-sidebar-accent"
                  >
                    <span className="flex items-center gap-2">
                      <Icon className="h-3.5 w-3.5 text-primary" />
                      <span>{qa.label}</span>
                    </span>
                    {qa.badge && (
                      <span className="rounded bg-primary/20 px-1.5 py-0.5 text-[10px] font-medium text-primary">
                        {qa.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="flex-1 space-y-3">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col ${m.sender === "user" ? "items-end" : "items-start"}`}
              >
                <div
                  className={`max-w-[88%] rounded-xl px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap ${
                    m.sender === "user"
                      ? "bg-primary text-primary-foreground font-medium"
                      : "border border-sidebar-border bg-secondary/50 text-foreground"
                  }`}
                >
                  {m.text}
                </div>

                {m.sender === "ai" && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(m.text);
                        setCopiedId(m.id);
                        setTimeout(() => setCopiedId(null), 2000);
                      }}
                      className="flex items-center gap-1 rounded border border-border px-2 py-0.5 hover:bg-accent hover:text-foreground"
                    >
                      {copiedId === m.id ? (
                        <CheckCircle2 className="h-3 w-3 text-green-400" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      <span>{copiedId === m.id ? "Copied" : "Copy"}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        const targetCol = columns[0];
                        if (targetCol) {
                          onInsertBlock(targetCol.id, "text", m.text);
                        }
                      }}
                      className="flex items-center gap-1 rounded border border-border px-2 py-0.5 hover:bg-accent hover:text-foreground"
                      title="Insert into first active column"
                    >
                      <ArrowRight className="h-3 w-3" />
                      <span>Insert into column</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        onNewColumn("AI Study Summary", [
                          {
                            id: Math.random().toString(36).slice(2, 8),
                            type: "text",
                            text: m.text,
                          },
                        ]);
                      }}
                      className="flex items-center gap-1 rounded border border-border px-2 py-0.5 hover:bg-accent hover:text-foreground"
                      title="Create new column from AI response"
                    >
                      <Plus className="h-3 w-3" />
                      <span>New column</span>
                    </button>
                  </div>
                )}
              </div>
            ))}
            {loading && (
              <div className="flex items-center gap-2 text-xs text-muted-foreground py-2">
                <Sparkles className="h-3.5 w-3.5 animate-spin text-primary" />
                <span>Thinking about your notebook...</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Free response / quota notice matching Notion reference */}
      <div className="px-3.5 py-1.5 bg-primary/10 border-t border-primary/20 text-[11px] text-primary flex items-center justify-between">
        <span>Student Notebook AI Assistant (Simulated)</span>
        <span className="opacity-75 tabular-nums">
          {selectedSources.length} source{selectedSources.length === 1 ? "" : "s"} active
        </span>
      </div>

      {/* Chat Input Footer */}
      <div className="border-t border-sidebar-border bg-sidebar p-3">
        <div className="rounded-xl border border-sidebar-border bg-background/50 p-2.5 focus-within:border-ring">
          <textarea
            value={inputVal}
            onChange={(e) => setInputVal(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                handleSend();
              }
            }}
            rows={2}
            placeholder="Ask AI assistant or type '/' for commands..."
            className="w-full resize-none bg-transparent text-xs text-foreground outline-none placeholder:text-muted-foreground"
          />

          <div className="mt-2 flex items-center justify-between border-t border-border/40 pt-2 text-xs">
            <div className="flex items-center gap-2 text-muted-foreground">
              <button
                type="button"
                className="flex items-center gap-1 rounded p-1 hover:bg-sidebar-accent hover:text-foreground"
                title="Attach file or image"
              >
                <Paperclip className="h-3.5 w-3.5" />
              </button>

              <select
                value={selectedContext}
                onChange={(e) => setSelectedContext(e.target.value)}
                className="rounded border border-sidebar-border bg-sidebar px-2 py-0.5 text-[11px] text-foreground outline-none"
              >
                <option value="Current Page">Page: {pageTitle}</option>
                <option value="All Columns">All Columns ({columns.length})</option>
                <option value="Selected Sources">
                  Selected Sources ({selectedSources.length})
                </option>
                <option value="Entire Notebook">Entire Notebook</option>
              </select>

              <select
                value={aiMode}
                onChange={(e) => setAiMode(e.target.value)}
                className="rounded border border-sidebar-border bg-sidebar px-2 py-0.5 text-[11px] text-foreground outline-none"
              >
                <option value="Auto">Auto</option>
                <option value="Review">Review for me</option>
                <option value="Explain">Explain deeply</option>
                <option value="Quiz">Generate quiz</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => handleSend()}
              disabled={!inputVal.trim() && !loading}
              className={`flex h-7 w-7 items-center justify-center rounded-lg transition-colors ${
                inputVal.trim()
                  ? "bg-primary text-primary-foreground hover:bg-primary/90"
                  : "bg-muted text-muted-foreground cursor-not-allowed"
              }`}
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Resize handles */}
      <div
        onPointerDown={(e) => startResize(e, "right")}
        className="absolute right-0 top-0 bottom-0 w-1.5 cursor-ew-resize hover:bg-primary/50"
      />
      <div
        onPointerDown={(e) => startResize(e, "bottom")}
        className="absolute left-0 right-0 bottom-0 h-1.5 cursor-ns-resize hover:bg-primary/50"
      />
      <div
        onPointerDown={(e) => startResize(e, "corner")}
        className="absolute right-0 bottom-0 h-4 w-4 cursor-nwse-resize hover:bg-primary/50"
      />
    </div>
  );
}
