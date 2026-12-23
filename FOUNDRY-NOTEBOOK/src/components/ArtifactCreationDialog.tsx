import { useState, type ComponentType } from "react";
import {
  X,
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
} from "lucide-react";
import type { StudioArtifact, SourceItem, WorkspaceColumn, BlockType } from "@/lib/blocks";

export function ArtifactCreationDialog({
  tool,
  onClose,
  sources,
  onCreate,
}: {
  tool: {
    id: string;
    label: string;
    kind: StudioArtifact["kind"];
    icon: ComponentType<{ className?: string }>;
    color: string;
  } | null;
  onClose: () => void;
  sources: SourceItem[];
  onCreate: (artifact: StudioArtifact) => void;
}) {
  const [title, setTitle] = useState(tool ? `${tool.label} — Study Guide` : "");
  const [topic, setTopic] = useState("");
  const [objectives, setObjectives] = useState(
    "Focus on key definitions, core equations, and summary takeaways.",
  );
  const [selectedSourceIds, setSelectedSourceIds] = useState<string[]>(
    sources.filter((s) => s.selected).map((s) => s.id),
  );

  if (!tool) return null;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;

    const artifact: StudioArtifact = {
      id: Math.random().toString(36).slice(2, 8),
      title: title.trim(),
      kind: tool.kind,
      sourceCount: selectedSourceIds.length,
      createdAt: Date.now(),
      status: "Ready",
      content: `Generated ${tool.label} based on topic "${topic || title}" using ${selectedSourceIds.length} sources.\n\nLearning Objectives:\n${objectives}\n\nKey Insights & Summarized Notes:\n- Core theorems verified.\n- Practice questions compiled.\n- References mapped successfully.`,
    };

    onCreate(artifact);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-md rounded-2xl border border-border bg-card p-6 space-y-4 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-border pb-3">
          <div className="flex items-center gap-2.5">
            <div
              className="flex h-8 w-8 items-center justify-center rounded-lg text-white"
              style={{ backgroundColor: tool.color }}
            >
              <tool.icon className="h-4 w-4" />
            </div>
            <h2 className="text-sm font-bold text-foreground">Create {tool.label}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-1 text-xs">
          <label className="text-muted-foreground">Artifact Title</label>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Title..."
            className="w-full rounded border border-input bg-background px-3 py-2 text-foreground outline-none focus:border-ring"
            required
          />
        </div>

        <div className="space-y-1 text-xs">
          <label className="text-muted-foreground">Specific Topic or Focus</label>
          <input
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="e.g. Chapter 4 orbital mechanics & resonance..."
            className="w-full rounded border border-input bg-background px-3 py-2 text-foreground outline-none focus:border-ring"
          />
        </div>

        <div className="space-y-1 text-xs">
          <label className="text-muted-foreground">Learning Objectives / Prompt</label>
          <textarea
            value={objectives}
            onChange={(e) => setObjectives(e.target.value)}
            rows={3}
            className="w-full resize-none rounded border border-input bg-background p-2.5 text-foreground outline-none focus:border-ring"
          />
        </div>

        <div className="space-y-1.5 text-xs">
          <label className="text-muted-foreground">
            Source Material ({selectedSourceIds.length} selected)
          </label>
          <div className="max-h-32 overflow-y-auto rounded border border-border bg-background/50 p-2 space-y-1">
            {sources.map((s) => (
              <label key={s.id} className="flex items-center gap-2 text-xs text-foreground">
                <input
                  type="checkbox"
                  checked={selectedSourceIds.includes(s.id)}
                  onChange={(e) => {
                    if (e.target.checked) {
                      setSelectedSourceIds([...selectedSourceIds, s.id]);
                    } else {
                      setSelectedSourceIds(selectedSourceIds.filter((id) => id !== s.id));
                    }
                  }}
                  className="h-3.5 w-3.5 accent-primary"
                />
                <span className="truncate">{s.title}</span>
              </label>
            ))}
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded px-3 py-1.5 text-xs text-muted-foreground hover:bg-accent"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="flex items-center gap-1.5 rounded bg-primary px-4 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90"
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Generate Artifact</span>
          </button>
        </div>
      </form>
    </div>
  );
}
