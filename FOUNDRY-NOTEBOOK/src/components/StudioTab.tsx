import { SampleBadge } from "@/components/SampleBadge";
import { useState, type ComponentType } from "react";
import {
  Sparkles,
  Play,
  FileText,
  HelpCircle,
  BarChart2,
  GitBranch,
  Sigma,
  Atom,
  Presentation,
  FileSpreadsheet,
  Plus,
  Trash2,
  Copy,
  ArrowRight,
  Edit3,
  ExternalLink,
  CheckCircle2,
  X,
} from "lucide-react";
import type { StudioArtifact, SourceItem, WorkspaceColumn, BlockType } from "@/lib/blocks";
import { ArtifactCreationDialog } from "@/components/ArtifactCreationDialog";
import { setActiveDrag, type DragPayload } from "@/lib/dnd";

type StudioTool = {
  id: string;
  label: string;
  kind: StudioArtifact["kind"];
  icon: ComponentType<{ className?: string }>;
  color: string;
};

const STUDIO_TOOLS: StudioTool[] = [
  { id: "audio", label: "Audio Overview", kind: "audio", icon: Play, color: "#8b5cf6" },
  { id: "video", label: "Video Overview", kind: "video", icon: Play, color: "#ec4899" },
  { id: "slides", label: "Slide Deck", kind: "slides", icon: Presentation, color: "#3b82f6" },
  { id: "mindmap", label: "Mind Map", kind: "mindmap", icon: GitBranch, color: "#10b981" },
  { id: "reports", label: "Reports", kind: "report", icon: FileText, color: "#f59e0b" },
  { id: "flashcards", label: "Flashcards", kind: "flashcards", icon: HelpCircle, color: "#6366f1" },
  { id: "quiz", label: "Quiz", kind: "quiz", icon: Sparkles, color: "#ef4444" },
  {
    id: "infographic",
    label: "Infographic",
    kind: "infographic",
    icon: BarChart2,
    color: "#14b8a6",
  },
  { id: "charts", label: "Charts", kind: "chart", icon: FileSpreadsheet, color: "#06b6d4" },
  { id: "diagrams", label: "Diagrams", kind: "diagram", icon: GitBranch, color: "#84cc16" },
  { id: "equations", label: "Equations", kind: "equation", icon: Sigma, color: "#f97316" },
  { id: "simulations", label: "Simulations", kind: "simulation", icon: Atom, color: "#a855f7" },
];

export function StudioTab({
  artifacts,
  onChangeArtifacts,
  sources,
  columns,
  onInsertArtifact,
}: {
  artifacts: StudioArtifact[];
  onChangeArtifacts: (next: StudioArtifact[]) => void;
  sources: SourceItem[];
  columns: WorkspaceColumn[];
  onInsertArtifact: (columnId: string, type: BlockType, text?: string) => void;
}) {
  const [activeTool, setActiveTool] = useState<StudioTool | null>(null);
  const [previewArtifact, setPreviewArtifact] = useState<StudioArtifact | null>(null);
  const [targetColId, setTargetColId] = useState(columns[0]?.id ?? "");
  const [copied, setCopied] = useState(false);

  const handleDelete = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    onChangeArtifacts(artifacts.filter((a) => a.id !== id));
  };

  const handleDuplicate = (art: StudioArtifact, e: React.MouseEvent) => {
    e.stopPropagation();
    const dup: StudioArtifact = {
      ...art,
      id: Math.random().toString(36).slice(2, 8),
      title: `${art.title} (Copy)`,
      createdAt: Date.now(),
    };
    onChangeArtifacts([dup, ...artifacts]);
  };

  return (
    <div className="flex h-full flex-col p-3 space-y-4 overflow-y-auto text-sidebar-foreground">
      <div>
        <p className="mb-2 text-xs font-semibold text-muted-foreground uppercase tracking-wider">
          Studio Tools
        </p>
        <div className="grid grid-cols-2 gap-2">
          {STUDIO_TOOLS.map((tool) => {
            const Icon = tool.icon;
            return (
              <button
                key={tool.id}
                type="button"
                onClick={() => setActiveTool(tool)}
                className="group flex items-center gap-2.5 rounded-xl border border-sidebar-border bg-card/40 p-2.5 text-left transition-all hover:border-ring/50 hover:bg-sidebar-accent"
              >
                <div
                  className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg text-white shadow-sm"
                  style={{ backgroundColor: tool.color }}
                >
                  <Icon className="h-3.5 w-3.5" />
                </div>
                <span className="truncate text-xs font-medium text-sidebar-accent-foreground">
                  {tool.label}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="border-t border-sidebar-border pt-3">
        <div className="flex items-center justify-between mb-2">
          <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            Created Artifacts ({artifacts.length})
          </p>
        </div>

        <div className="space-y-2">
          {artifacts.map((art) => (
            <div
              key={art.id}
              draggable
              onDragStart={(e) => {
                const payload: DragPayload = {
                  source: "bay",
                  blockType: "text",
                };
                e.dataTransfer.setData("application/x-sn-component", JSON.stringify(payload));
                e.dataTransfer.setData("text/plain", art.title);
                setActiveDrag(payload);
              }}
              onDragEnd={() => setActiveDrag(null)}
              onClick={() => setPreviewArtifact(art)}
              className="group flex cursor-grab items-center justify-between rounded-xl border border-sidebar-border bg-card/30 p-3 transition-colors hover:border-ring/50 hover:bg-sidebar-accent active:cursor-grabbing"
            >
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-primary/20 text-primary">
                  <Sparkles className="h-3.5 w-3.5" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-medium text-sidebar-accent-foreground">
                    {art.title}
                  </p>
                  <p className="truncate text-[10px] text-muted-foreground">
                    {art.sample && <SampleBadge className="mr-1" />}{art.kind.toUpperCase()} · {art.sourceCount} sources · {art.status}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0 opacity-0 group-hover:opacity-100">
                <button
                  type="button"
                  onClick={(e) => handleDuplicate(art, e)}
                  className="rounded p-1 text-muted-foreground hover:text-foreground"
                  title="Duplicate"
                >
                  <Copy className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={(e) => handleDelete(art.id, e)}
                  className="rounded p-1 text-muted-foreground hover:text-destructive"
                  title="Delete"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Creation Modal */}
      <ArtifactCreationDialog
        tool={activeTool}
        onClose={() => setActiveTool(null)}
        sources={sources}
        onCreate={(art) => onChangeArtifacts([art, ...artifacts])}
      />

      {/* Preview Modal */}
      {previewArtifact && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm">
          <div className="w-full max-w-lg rounded-2xl border border-border bg-card p-6 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between border-b border-border pb-3">
              <div>
                <h2 className="text-base font-bold text-foreground">{previewArtifact.title}</h2>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Type: {previewArtifact.kind.toUpperCase()} · {previewArtifact.sourceCount} sources
                  linked
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewArtifact(null)}
                className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="max-h-72 overflow-y-auto rounded-lg border border-border bg-background/60 p-3 text-xs leading-relaxed text-foreground whitespace-pre-wrap">
              {previewArtifact.content}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-xs">
              <div className="flex items-center gap-2">
                <span className="text-muted-foreground">Insert into:</span>
                <select
                  value={targetColId}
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

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(previewArtifact.content);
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

                <button
                  type="button"
                  onClick={() => {
                    if (targetColId) {
                      onInsertArtifact(
                        targetColId,
                        "text",
                        `[Studio Artifact: ${previewArtifact.title}]\n${previewArtifact.content}`,
                      );
                      setPreviewArtifact(null);
                    }
                  }}
                  className="flex items-center gap-1 rounded bg-primary px-3 py-1.5 font-medium text-primary-foreground hover:bg-primary/90"
                >
                  <ArrowRight className="h-3.5 w-3.5" />
                  <span>Insert into Notebook</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
