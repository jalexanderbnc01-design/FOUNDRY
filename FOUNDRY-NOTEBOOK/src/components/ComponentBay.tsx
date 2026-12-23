import { useState, type ComponentType } from "react";
import {
  BarChart3,
  Code2,
  Film,
  GitBranch,
  Heading1,
  Heading2,
  Heading3,
  ImagePlus,
  PanelRightClose,
  Search,
  Sigma,
  Sparkles,
  Table2,
  Type,
} from "lucide-react";
import type { BlockType, SourceItem, WorkspaceColumn, StudioArtifact } from "@/lib/blocks";
import type { KBFile } from "@/lib/knowledgeBase";
import { setActiveDrag, type DragPayload } from "@/lib/dnd";
import type { HighlightCategory, SavedHighlight } from "@/lib/reading";
import { SourcesTab } from "@/components/SourcesTab";
import { StudioTab } from "@/components/StudioTab";

type BayItem = {
  id: string;
  blockType: BlockType;
  label: string;
  hint: string;
  group: "Text & Structure" | "Data & STEM" | "Media & Interactive";
  icon: ComponentType<{ className?: string }>;
};

const BAY_ITEMS: BayItem[] = [
  {
    id: "text",
    blockType: "text",
    label: "Text",
    hint: "Plain paragraph block",
    group: "Text & Structure",
    icon: Type,
  },
  {
    id: "h1",
    blockType: "h1",
    label: "Heading 1",
    hint: "Large section heading",
    group: "Text & Structure",
    icon: Heading1,
  },
  {
    id: "h2",
    blockType: "h2",
    label: "Heading 2",
    hint: "Medium subheading",
    group: "Text & Structure",
    icon: Heading2,
  },
  {
    id: "h3",
    blockType: "h3",
    label: "Heading 3",
    hint: "Compact heading",
    group: "Text & Structure",
    icon: Heading3,
  },
  {
    id: "table",
    blockType: "table",
    label: "Table",
    hint: "Editable rows & columns",
    group: "Data & STEM",
    icon: Table2,
  },
  {
    id: "chart",
    blockType: "chart",
    label: "Chart",
    hint: "Bar, line, or area plot",
    group: "Data & STEM",
    icon: BarChart3,
  },
  {
    id: "diagram",
    blockType: "diagram",
    label: "Diagram",
    hint: "Node-and-edge visual flow",
    group: "Data & STEM",
    icon: GitBranch,
  },
  {
    id: "equation",
    blockType: "equation",
    label: "Equation",
    hint: "Formatted math formula",
    group: "Data & STEM",
    icon: Sigma,
  },
  {
    id: "image",
    blockType: "image",
    label: "Image",
    hint: "Upload or paste image URL",
    group: "Media & Interactive",
    icon: ImagePlus,
  },
  {
    id: "video",
    blockType: "video",
    label: "Video",
    hint: "Embed or play lecture video",
    group: "Media & Interactive",
    icon: Film,
  },
  {
    id: "html",
    blockType: "html",
    label: "HTML Container",
    hint: "Sandboxed HTML & CSS block",
    group: "Media & Interactive",
    icon: Code2,
  },
  {
    id: "interactive",
    blockType: "interactive",
    label: "Interactive Placeholder",
    hint: "Lab, quiz, or simulation slot",
    group: "Media & Interactive",
    icon: Sparkles,
  },
];

const GROUPS: BayItem["group"][] = ["Text & Structure", "Data & STEM", "Media & Interactive"];

export function ComponentBay({
  open,
  width,
  onResizeWidth,
  onClose,
  onInsert,
  sources,
  onChangeSources,
  onAddNote,
  onPreviewSource,
  artifacts,
  onChangeArtifacts,
  columns,
  onInsertArtifact,
  kbFiles,
  onToggleKbSource,
  onOpenInViewer,
  activeTab: controlledActiveTab,
  onChangeActiveTab,
  sourcesSubTab,
  onChangeSourcesSubTab,
  allHighlights,
  highlightCategories,
  onNavigateToHighlight,
  onUpdateHighlight,
  onDeleteHighlight,
  onReadAloudText,
}: {
  open: boolean;
  width: number;
  onResizeWidth: (nextWidth: number) => void;
  onClose: () => void;
  onInsert: (type: BlockType, fullWidth?: boolean) => void;
  sources: SourceItem[];
  onChangeSources: (next: SourceItem[]) => void;
  onAddNote: () => void;
  onPreviewSource: (source: SourceItem) => void;
  artifacts: StudioArtifact[];
  onChangeArtifacts: (next: StudioArtifact[]) => void;
  columns: WorkspaceColumn[];
  onInsertArtifact: (columnId: string, type: BlockType, text?: string) => void;
  kbFiles?: KBFile[] | undefined;
  onToggleKbSource?: ((fileId: string) => void) | undefined;
  onOpenInViewer?: ((fileId: string) => void) | undefined;
  activeTab?: "sources" | "studio" | "components" | undefined;
  onChangeActiveTab?: ((tab: "sources" | "studio" | "components") => void) | undefined;
  sourcesSubTab?: "sources" | "highlights" | undefined;
  onChangeSourcesSubTab?: ((sub: "sources" | "highlights") => void) | undefined;
  allHighlights?: SavedHighlight[] | undefined;
  highlightCategories?: HighlightCategory[] | undefined;
  onNavigateToHighlight?: ((highlight: SavedHighlight) => void) | undefined;
  onUpdateHighlight?:
    | ((
        id: string,
        patch: Partial<Pick<SavedHighlight, "color" | "categoryId" | "comment">>,
      ) => void)
    | undefined;
  onDeleteHighlight?: ((id: string) => void) | undefined;
  onReadAloudText?: ((text: string) => void) | undefined;
}) {
  const [localActiveTab, setLocalActiveTab] = useState<"sources" | "studio" | "components">(
    "studio",
  );
  const activeTab = controlledActiveTab ?? localActiveTab;
  const setActiveTab = (next: "sources" | "studio" | "components") => {
    setLocalActiveTab(next);
    onChangeActiveTab?.(next);
  };
  const [filter, setFilter] = useState("");
  const [insertFullWidth, setInsertFullWidth] = useState(false);

  const startResize = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = width;

    const onMove = (ev: PointerEvent) => {
      const next = Math.round(Math.min(500, Math.max(260, startW + (startX - ev.clientX))));
      onResizeWidth(next);
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const filtered = BAY_ITEMS.filter((item) => {
    const q = filter.trim().toLowerCase();
    if (!q) return true;
    return item.label.toLowerCase().includes(q) || item.hint.toLowerCase().includes(q);
  });

  return (
    <>
      {open && <div onClick={onClose} className="fixed inset-0 z-30 bg-background/60 md:hidden" />}
      <aside
        style={open ? { width: `${width}px` } : { width: "0px" }}
        className={`fixed inset-y-0 right-0 z-40 flex shrink-0 flex-col bg-sidebar text-sidebar-foreground transition-[width] duration-150 md:static ${
          open ? "border-l border-sidebar-border" : "overflow-hidden border-l-0"
        }`}
      >
        {/* Left-edge resize handle */}
        {open && (
          <div
            role="separator"
            aria-orientation="vertical"
            title="Drag to resize sidebar"
            onPointerDown={startResize}
            className="absolute inset-y-0 -left-1 z-20 hidden w-2 cursor-col-resize transition-colors hover:bg-primary/50 md:block"
          />
        )}

        {/* Header with Three Tabs */}
        <div className="flex h-11 shrink-0 items-center justify-between border-b border-sidebar-border px-3">
          <div className="flex items-center gap-0.5 bg-secondary/60 p-0.5 rounded-lg">
            <button
              type="button"
              onClick={() => setActiveTab("sources")}
              className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                activeTab === "sources"
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Sources
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("studio")}
              className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                activeTab === "studio"
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Studio
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("components")}
              className={`rounded-md px-2 py-1 text-[11px] font-medium transition-colors ${
                activeTab === "components"
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              Components
            </button>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close sidebar"
            className="rounded p-1 text-muted-foreground hover:bg-sidebar-accent hover:text-foreground"
          >
            <PanelRightClose className="h-4 w-4" />
          </button>
        </div>

        {/* Tab Content */}
        {activeTab === "sources" ? (
          <div className="flex-1 overflow-hidden">
            <SourcesTab
              sources={sources}
              onChangeSources={onChangeSources}
              onAddNote={onAddNote}
              onPreviewSource={onPreviewSource}
              kbFiles={kbFiles}
              onToggleKbSource={onToggleKbSource}
              onOpenInViewer={onOpenInViewer}
              subTab={sourcesSubTab}
              onChangeSubTab={onChangeSourcesSubTab}
              allHighlights={allHighlights}
              highlightCategories={highlightCategories}
              onNavigateToHighlight={onNavigateToHighlight}
              onUpdateHighlight={onUpdateHighlight}
              onDeleteHighlight={onDeleteHighlight}
              onReadAloudText={onReadAloudText}
            />
          </div>
        ) : activeTab === "studio" ? (
          <div className="flex-1 overflow-hidden">
            <StudioTab
              artifacts={artifacts}
              onChangeArtifacts={onChangeArtifacts}
              sources={sources}
              columns={columns}
              onInsertArtifact={onInsertArtifact}
            />
          </div>
        ) : (
          <div className="flex flex-1 flex-col overflow-hidden">
            <div className="border-b border-sidebar-border p-2.5 space-y-2">
              <div className="flex items-center gap-2 rounded-md border border-sidebar-border bg-background/40 px-2 py-1">
                <Search className="h-3.5 w-3.5 text-muted-foreground" />
                <input
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  placeholder="Filter components..."
                  className="w-full bg-transparent text-xs outline-none placeholder:text-muted-foreground"
                />
              </div>
              <label className="flex cursor-pointer items-center justify-between px-1 text-[11px] text-muted-foreground">
                <span>Insert across full width</span>
                <input
                  type="checkbox"
                  checked={insertFullWidth}
                  onChange={(e) => setInsertFullWidth(e.target.checked)}
                  className="h-3.5 w-3.5 accent-primary"
                />
              </label>
            </div>

            <div className="flex-1 space-y-4 overflow-y-auto p-2.5">
              {GROUPS.map((group) => {
                const items = filtered.filter((it) => it.group === group);
                if (!items.length) return null;
                return (
                  <div key={group}>
                    <p className="mb-1.5 px-1 text-[11px] font-medium text-muted-foreground">
                      {group}
                    </p>
                    <div className="grid grid-cols-1 gap-1.5">
                      {items.map((item) => {
                        const Icon = item.icon;
                        return (
                          <div
                            key={item.id}
                            draggable
                            onDragStart={(e) => {
                              const payload: DragPayload = {
                                source: "bay",
                                blockType: item.blockType,
                              };
                              e.dataTransfer.effectAllowed = "copy";
                              e.dataTransfer.setData(
                                "application/x-sn-component",
                                JSON.stringify(payload),
                              );
                              e.dataTransfer.setData("text/plain", item.label);
                              setActiveDrag(payload);
                            }}
                            onDragEnd={() => setActiveDrag(null)}
                            onClick={() => onInsert(item.blockType, insertFullWidth)}
                            className="group flex cursor-grab items-center gap-2.5 rounded-md border border-sidebar-border bg-background/30 px-2.5 py-2 text-left transition-colors hover:border-ring/50 hover:bg-sidebar-accent active:cursor-grabbing"
                          >
                            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-secondary text-foreground/90 group-hover:bg-primary/20 group-hover:text-primary">
                              <Icon className="h-3.5 w-3.5" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-xs font-medium text-sidebar-accent-foreground">
                                {item.label}
                              </p>
                              <p className="truncate text-[11px] text-muted-foreground">
                                {item.hint}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </aside>
    </>
  );
}
