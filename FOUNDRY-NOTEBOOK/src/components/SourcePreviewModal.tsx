import { useState } from "react";
import { X, BookOpen, ArrowRight, Copy, CheckCircle2, Link2 } from "lucide-react";
import type { SourceItem, WorkspaceColumn, BlockType } from "@/lib/blocks";
import type { KBFile } from "@/lib/knowledgeBase";

export function SourcePreviewModal({
  source,
  onClose,
  columns,
  onInsertToColumn,
  kbFiles = [],
  onOpenInViewer,
}: {
  source: SourceItem | null;
  onClose: () => void;
  columns: WorkspaceColumn[];
  onInsertToColumn: (columnId: string, type: BlockType, text?: string, kbFileId?: string) => void;
  kbFiles?: KBFile[];
  onOpenInViewer?: (fileId: string) => void;
}) {
  const [targetColId, setTargetColId] = useState(columns[0]?.id ?? "");
  const [copied, setCopied] = useState(false);

  if (!source) return null;

  const kbFile = source.kbFileId ? kbFiles.find((f) => f.id === source.kbFileId) : undefined;
  const resolvedTitle = kbFile ? kbFile.name : source.title;
  const resolvedContent = kbFile
    ? (kbFile.editedTextContent ??
      kbFile.textContent ??
      `Linked Knowledge Base ${kbFile.ext} file (${kbFile.sizeLabel}). Open in Document Viewer to view full document.`)
    : source.content;
  const resolvedUpdated = kbFile ? kbFile.updatedAt : source.updatedAt;
  const effectiveColId = columns.some((c) => c.id === targetColId)
    ? targetColId
    : (columns[0]?.id ?? "");

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm">
      <div className="w-full max-w-lg space-y-4 rounded-2xl border border-border bg-card p-6 shadow-2xl">
        <div className="flex items-start justify-between border-b border-border pb-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-xl">
                {source.kind === "pdf" ? "📕" : source.kind === "markdown" ? "📝" : "📄"}
              </span>
              <h2 className="text-base font-bold text-foreground">{resolvedTitle}</h2>
            </div>
            <p className="mt-1 text-xs text-muted-foreground">
              Category: {kbFile ? "Knowledge Base" : source.category} · Type:{" "}
              {(kbFile ? kbFile.ext : source.kind).toUpperCase()} · Updated:{" "}
              {new Date(resolvedUpdated).toLocaleDateString()}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-72 overflow-y-auto whitespace-pre-wrap rounded-lg border border-border bg-background/60 p-3 text-xs leading-relaxed text-foreground">
          {resolvedContent}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs">
          <div className="flex items-center gap-2">
            <span className="text-muted-foreground">Insert into:</span>
            <select
              value={effectiveColId}
              onChange={(e) => setTargetColId(e.target.value)}
              className="rounded border border-input bg-background px-2.5 py-1 text-xs text-foreground outline-none"
            >
              {columns.map((col) => (
                <option key={col.id} value={col.id}>
                  {col.title}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {kbFile && onOpenInViewer && (
              <button
                type="button"
                onClick={() => {
                  onOpenInViewer(kbFile.id);
                  onClose();
                }}
                className="flex items-center gap-1 rounded border border-border px-3 py-1.5 text-foreground hover:bg-accent"
              >
                <BookOpen className="h-3.5 w-3.5 text-primary" />
                <span>Open in Viewer</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(resolvedContent);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              }}
              className="flex items-center gap-1 rounded border border-border px-3 py-1.5 hover:bg-accent"
            >
              {copied ? (
                <CheckCircle2 className="h-3.5 w-3.5 text-green-400" />
              ) : (
                <Copy className="h-3.5 w-3.5" />
              )}
              <span>{copied ? "Copied" : "Copy"}</span>
            </button>

            {kbFile && (
              <button
                type="button"
                onClick={() => {
                  if (effectiveColId) {
                    onInsertToColumn(effectiveColId, "reference", undefined, kbFile.id);
                    onClose();
                  }
                }}
                className="flex items-center gap-1 rounded border border-primary/40 bg-primary/15 px-3 py-1.5 font-medium text-primary hover:bg-primary/25"
              >
                <Link2 className="h-3.5 w-3.5" />
                <span>Insert Reference</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                if (effectiveColId) {
                  onInsertToColumn(
                    effectiveColId,
                    "text",
                    `[Source: ${resolvedTitle}]\n${resolvedContent}`,
                  );
                  onClose();
                }
              }}
              className="flex items-center gap-1 rounded bg-primary px-3 py-1.5 font-medium text-primary-foreground hover:bg-primary/90"
            >
              <ArrowRight className="h-3.5 w-3.5" />
              <span>Insert Excerpt</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
