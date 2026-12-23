import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  BookOpen,
  Code2,
  ExternalLink,
  Eye,
  FileText,
  Film,
  ImagePlus,
  Link2,
  Maximize2,
  Plus,
  Quote,
  Sigma,
  Sparkles,
  Trash2,
  Upload,
} from "lucide-react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  newId,
  type Block,
  type ChartData,
  type DiagramData,
  type EquationData,
  type HtmlData,
  type ImageData,
  type InteractiveData,
  type ReferenceData,
  type TableData,
  type VideoData,
} from "@/lib/blocks";
import { useKnowledgeBaseContext } from "@/lib/kbContext";
import { getKbBinary } from "@/lib/kbBinaryStore";
import { KbFileGlyph } from "@/components/KnowledgeBaseSidebar";
import { MarkdownRenderer } from "@/components/MarkdownRenderer";

type PatchFn = (patch: Partial<Block>) => void;

function ResizableFrame({
  block,
  onPatch,
  minHeight = 140,
  allowHeight = true,
  children,
}: {
  block: Block;
  onPatch: PatchFn;
  minHeight?: number;
  allowHeight?: boolean;
  children: ReactNode;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const widthPct = block.widthPct ?? 100;
  const heightPx = block.heightPx;

  const startResize = (
    e: React.PointerEvent<HTMLDivElement>,
    axes: { width?: boolean; height?: boolean },
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const el = containerRef.current;
    const parentEl = el?.parentElement;
    if (!el || !parentEl) return;

    const startX = e.clientX;
    const startY = e.clientY;
    const startW = el.getBoundingClientRect().width;
    const parentW = parentEl.getBoundingClientRect().width || 1;
    const startH = heightPx ?? el.getBoundingClientRect().height;

    const onMove = (ev: PointerEvent) => {
      const nextPatch: Partial<Block> = {};
      if (axes.width) {
        const dx = ev.clientX - startX;
        const pct = Math.round(Math.min(100, Math.max(30, ((startW + dx) / parentW) * 100)));
        nextPatch.widthPct = pct;
      }
      if (axes.height && allowHeight) {
        const dy = ev.clientY - startY;
        const h = Math.round(Math.min(720, Math.max(minHeight, startH + dy)));
        nextPatch.heightPx = h;
      }
      onPatch(nextPatch);
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  return (
    <div
      ref={containerRef}
      style={{ width: `${widthPct}%` }}
      className="group/frame relative max-w-full rounded-lg border border-border bg-card/80 transition-[border-color] hover:border-ring/50"
    >
      {children}

      {/* Right-edge width resize handle */}
      <div
        role="separator"
        aria-orientation="vertical"
        title="Drag to resize width"
        onPointerDown={(e) => startResize(e, { width: true })}
        className="absolute right-0 top-3 bottom-3 w-1.5 cursor-ew-resize rounded-full bg-transparent opacity-0 transition-opacity hover:bg-primary/60 group-hover/frame:opacity-100"
      />

      {/* Corner width + height resize handle */}
      <div
        title={allowHeight ? "Drag to resize width & height" : "Drag to resize width"}
        onPointerDown={(e) => startResize(e, { width: true, height: allowHeight })}
        className="absolute right-1 bottom-1 flex h-4 w-4 cursor-nwse-resize items-center justify-center rounded text-muted-foreground opacity-0 transition-opacity hover:text-foreground group-hover/frame:opacity-100"
      >
        <Maximize2 className="h-2.5 w-2.5 rotate-90" />
      </div>

      {widthPct < 100 && (
        <span className="pointer-events-none absolute top-1.5 right-2 rounded bg-background/80 px-1.5 py-0.5 text-[10px] text-muted-foreground opacity-0 group-hover/frame:opacity-100">
          {widthPct}%{allowHeight && heightPx ? ` · ${heightPx}px` : ""}
        </span>
      )}
    </div>
  );
}

/* -------------------- Image Block -------------------- */
function ImageBlockView({ block, onPatch }: { block: Block; onPatch: PatchFn }) {
  const img: ImageData = block.data?.image ?? {
    src: "",
    alt: "Study figure",
    caption: "",
    fit: "contain",
  };
  const [editingUrl, setEditingUrl] = useState(!img.src);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const heightPx = block.heightPx ?? 260;

  const setImg = (patch: Partial<ImageData>) =>
    onPatch({ data: { ...block.data, image: { ...img, ...patch } } });

  const onFile = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setImg({ src: reader.result, alt: file.name });
        setEditingUrl(false);
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <ResizableFrame block={block} onPatch={onPatch} minHeight={120}>
      <div className="p-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5 font-medium text-foreground/80">
            <ImagePlus className="h-3.5 w-3.5" /> Image
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setImg({ fit: img.fit === "contain" ? "cover" : "contain" })}
              className="rounded border border-border px-2 py-0.5 hover:bg-accent"
            >
              {img.fit === "contain" ? "Fit" : "Fill"}
            </button>
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className="flex items-center gap-1 rounded border border-border px-2 py-0.5 hover:bg-accent"
            >
              <Upload className="h-3 w-3" /> Upload
            </button>
            <button
              type="button"
              onClick={() => setEditingUrl((v) => !v)}
              className="rounded border border-border px-2 py-0.5 hover:bg-accent"
            >
              {editingUrl ? "Done" : "URL"}
            </button>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => onFile(e.target.files?.[0])}
            />
          </div>
        </div>

        {editingUrl && (
          <div className="mb-2 flex gap-2">
            <input
              type="url"
              value={img.src}
              onChange={(e) => setImg({ src: e.target.value })}
              placeholder="Paste image URL or upload an image file..."
              className="flex-1 rounded border border-input bg-background/60 px-2.5 py-1.5 text-xs outline-none focus:border-ring"
            />
          </div>
        )}

        {img.src ? (
          <div
            style={{ height: `${heightPx}px` }}
            className="w-full overflow-hidden rounded bg-background/50"
          >
            <img
              src={img.src}
              alt={img.alt || "Notebook image"}
              className={`h-full w-full ${img.fit === "cover" ? "object-cover" : "object-contain"}`}
            />
          </div>
        ) : (
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="flex h-36 w-full flex-col items-center justify-center gap-2 rounded border border-dashed border-border text-xs text-muted-foreground hover:bg-accent/40"
          >
            <ImagePlus className="h-6 w-6 opacity-60" />
            <span>Click to upload an image or paste a URL above</span>
          </button>
        )}

        <input
          value={img.caption}
          onChange={(e) => setImg({ caption: e.target.value })}
          placeholder="Add figure caption..."
          className="mt-2 w-full bg-transparent text-xs text-muted-foreground outline-none placeholder:text-muted-foreground/60"
        />
      </div>
    </ResizableFrame>
  );
}

/* -------------------- Video Block -------------------- */
function toEmbedUrl(url: string): { kind: "iframe" | "video" | "empty"; src: string } {
  const trimmed = url.trim();
  if (!trimmed) return { kind: "empty", src: "" };
  const ytMatch =
    trimmed.match(
      /(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/embed\/)([A-Za-z0-9_-]{6,})/,
    ) ?? null;
  if (ytMatch?.[1]) {
    return { kind: "iframe", src: `https://www.youtube.com/embed/${ytMatch[1]}` };
  }
  const vimeoMatch = trimmed.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (vimeoMatch?.[1]) {
    return { kind: "iframe", src: `https://player.vimeo.com/video/${vimeoMatch[1]}` };
  }
  return { kind: "video", src: trimmed };
}

function VideoBlockView({ block, onPatch }: { block: Block; onPatch: PatchFn }) {
  const vid: VideoData = block.data?.video ?? { url: "", caption: "" };
  const [showInput, setShowInput] = useState(!vid.url);
  const heightPx = block.heightPx ?? 280;
  const resolved = toEmbedUrl(vid.url);

  const setVid = (patch: Partial<VideoData>) =>
    onPatch({ data: { ...block.data, video: { ...vid, ...patch } } });

  return (
    <ResizableFrame block={block} onPatch={onPatch} minHeight={160}>
      <div className="p-3">
        <div className="mb-2 flex items-center justify-between text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5 font-medium text-foreground/80">
            <Film className="h-3.5 w-3.5" /> Video
          </span>
          <button
            type="button"
            onClick={() => setShowInput((v) => !v)}
            className="rounded border border-border px-2 py-0.5 hover:bg-accent"
          >
            {showInput ? "Done" : "Edit URL"}
          </button>
        </div>

        {showInput && (
          <input
            type="url"
            value={vid.url}
            onChange={(e) => setVid({ url: e.target.value })}
            placeholder="Paste YouTube, Vimeo, or direct MP4/WebM video URL..."
            className="mb-2 w-full rounded border border-input bg-background/60 px-2.5 py-1.5 text-xs outline-none focus:border-ring"
          />
        )}

        {resolved.kind === "iframe" && (
          <iframe
            src={resolved.src}
            title={vid.caption || "Embedded video"}
            style={{ height: `${heightPx}px` }}
            className="w-full rounded border border-border bg-black"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        )}

        {resolved.kind === "video" && (
          <video
            src={resolved.src}
            controls
            style={{ height: `${heightPx}px` }}
            className="w-full rounded bg-black object-contain"
          />
        )}

        {resolved.kind === "empty" && (
          <div className="flex h-36 items-center justify-center rounded border border-dashed border-border text-xs text-muted-foreground">
            Paste a lecture or video URL above to embed
          </div>
        )}

        <input
          value={vid.caption}
          onChange={(e) => setVid({ caption: e.target.value })}
          placeholder="Add video notes or timestamp..."
          className="mt-2 w-full bg-transparent text-xs text-muted-foreground outline-none placeholder:text-muted-foreground/60"
        />
      </div>
    </ResizableFrame>
  );
}

/* -------------------- Table Block -------------------- */
function TableBlockView({ block, onPatch }: { block: Block; onPatch: PatchFn }) {
  const table: TableData = block.data?.table ?? {
    headers: ["Column 1", "Column 2"],
    rows: [["", ""]],
  };

  const setTable = (next: TableData) => onPatch({ data: { ...block.data, table: next } });

  const updateHeader = (colIdx: number, val: string) => {
    const headers = [...table.headers];
    headers[colIdx] = val;
    setTable({ ...table, headers });
  };

  const updateCell = (rowIdx: number, colIdx: number, val: string) => {
    const rows = table.rows.map((r, ri) =>
      ri === rowIdx ? r.map((c, ci) => (ci === colIdx ? val : c)) : r,
    );
    setTable({ ...table, rows });
  };

  const addRow = () =>
    setTable({
      ...table,
      rows: [...table.rows, table.headers.map(() => "")],
    });

  const addCol = () =>
    setTable({
      headers: [...table.headers, `Column ${table.headers.length + 1}`],
      rows: table.rows.map((r) => [...r, ""]),
    });

  const removeRow = (rowIdx: number) => {
    if (table.rows.length <= 1) return;
    setTable({ ...table, rows: table.rows.filter((_, idx) => idx !== rowIdx) });
  };

  const removeCol = (colIdx: number) => {
    if (table.headers.length <= 1) return;
    setTable({
      headers: table.headers.filter((_, idx) => idx !== colIdx),
      rows: table.rows.map((r) => r.filter((_, idx) => idx !== colIdx)),
    });
  };

  return (
    <ResizableFrame block={block} onPatch={onPatch} allowHeight={false}>
      <div className="p-3">
        <div className="mb-2 flex items-center justify-between text-xs text-muted-foreground">
          <span className="font-medium text-foreground/80">Table</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={addRow}
              className="flex items-center gap-1 rounded border border-border px-2 py-0.5 hover:bg-accent"
            >
              <Plus className="h-3 w-3" /> Row
            </button>
            <button
              type="button"
              onClick={addCol}
              className="flex items-center gap-1 rounded border border-border px-2 py-0.5 hover:bg-accent"
            >
              <Plus className="h-3 w-3" /> Col
            </button>
          </div>
        </div>

        <Table>
          <TableHeader>
            <TableRow>
              {table.headers.map((h, ci) => (
                <TableHead key={ci} className="group/col relative border border-border/60 p-1">
                  <div className="flex items-center gap-1">
                    <input
                      value={h}
                      onChange={(e) => updateHeader(ci, e.target.value)}
                      className="w-full bg-transparent px-1.5 py-0.5 text-xs font-semibold text-foreground outline-none"
                    />
                    {table.headers.length > 1 && (
                      <button
                        type="button"
                        onClick={() => removeCol(ci)}
                        title="Remove column"
                        className="opacity-0 group-hover/col:opacity-100 text-muted-foreground hover:text-destructive"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </TableHead>
              ))}
              <TableHead className="w-7 border-none p-0" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {table.rows.map((row, ri) => (
              <TableRow key={ri} className="group/row">
                {row.map((cell, ci) => (
                  <TableCell key={ci} className="border border-border/60 p-1">
                    <input
                      value={cell}
                      onChange={(e) => updateCell(ri, ci, e.target.value)}
                      placeholder="..."
                      className="w-full bg-transparent px-1.5 py-1 text-xs text-foreground outline-none placeholder:text-muted-foreground/40"
                    />
                  </TableCell>
                ))}
                <TableCell className="w-7 border-none p-1 text-center">
                  {table.rows.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeRow(ri)}
                      title="Remove row"
                      className="opacity-0 group-hover/row:opacity-100 text-muted-foreground hover:text-destructive"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </ResizableFrame>
  );
}

/* -------------------- Chart Block -------------------- */
function ChartBlockView({ block, onPatch }: { block: Block; onPatch: PatchFn }) {
  const chart: ChartData = block.data?.chart ?? {
    kind: "bar",
    title: "Chart",
    seriesLabel: "Value",
    items: [
      { label: "A", value: 10 },
      { label: "B", value: 20 },
    ],
  };
  const [editing, setEditing] = useState(false);
  const heightPx = block.heightPx ?? 240;

  const setChart = (patch: Partial<ChartData>) =>
    onPatch({ data: { ...block.data, chart: { ...chart, ...patch } } });

  const updateItem = (idx: number, patch: Partial<{ label: string; value: number }>) => {
    setChart({
      items: chart.items.map((item, i) => (i === idx ? { ...item, ...patch } : item)),
    });
  };

  return (
    <ResizableFrame block={block} onPatch={onPatch} minHeight={180}>
      <div className="p-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <input
            value={chart.title}
            onChange={(e) => setChart({ title: e.target.value })}
            placeholder="Chart title..."
            className="min-w-0 flex-1 bg-transparent font-medium text-foreground outline-none"
          />
          <div className="flex items-center gap-1 text-muted-foreground">
            {(["bar", "line", "area"] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setChart({ kind: k })}
                className={`rounded px-2 py-0.5 capitalize ${
                  chart.kind === k
                    ? "bg-primary text-primary-foreground"
                    : "border border-border hover:bg-accent"
                }`}
              >
                {k}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setEditing((v) => !v)}
              className="rounded border border-border px-2 py-0.5 hover:bg-accent"
            >
              {editing ? "Hide data" : "Edit data"}
            </button>
          </div>
        </div>

        <div style={{ height: `${Math.max(140, heightPx - 44)}px` }} className="w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%">
            {chart.kind === "bar" ? (
              <BarChart data={chart.items}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                <XAxis dataKey="label" tick={{ fill: "#9ca3af", fontSize: 11 }} />
                <YAxis tick={{ fill: "#9ca3af", fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "oklch(0.25 0 0)",
                    borderColor: "rgba(255,255,255,0.12)",
                    borderRadius: "6px",
                    fontSize: "12px",
                  }}
                />
                <Bar
                  dataKey="value"
                  name={chart.seriesLabel}
                  fill="var(--chart-1)"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            ) : chart.kind === "line" ? (
              <LineChart data={chart.items}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                <XAxis dataKey="label" tick={{ fill: "#9ca3af", fontSize: 11 }} />
                <YAxis tick={{ fill: "#9ca3af", fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "oklch(0.25 0 0)",
                    borderColor: "rgba(255,255,255,0.12)",
                    borderRadius: "6px",
                    fontSize: "12px",
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="value"
                  name={chart.seriesLabel}
                  stroke="var(--chart-2)"
                  strokeWidth={2}
                  dot={{ r: 3 }}
                />
              </LineChart>
            ) : (
              <AreaChart data={chart.items}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.08)" />
                <XAxis dataKey="label" tick={{ fill: "#9ca3af", fontSize: 11 }} />
                <YAxis tick={{ fill: "#9ca3af", fontSize: 11 }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "oklch(0.25 0 0)",
                    borderColor: "rgba(255,255,255,0.12)",
                    borderRadius: "6px",
                    fontSize: "12px",
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="value"
                  name={chart.seriesLabel}
                  stroke="var(--chart-1)"
                  fill="var(--chart-1)"
                  fillOpacity={0.25}
                />
              </AreaChart>
            )}
          </ResponsiveContainer>
        </div>

        {editing && (
          <div className="mt-3 space-y-1.5 border-t border-border pt-2 text-xs">
            <div className="flex items-center justify-between text-muted-foreground">
              <span>Series label:</span>
              <input
                value={chart.seriesLabel}
                onChange={(e) => setChart({ seriesLabel: e.target.value })}
                className="w-40 rounded border border-input bg-background/50 px-2 py-0.5 text-foreground outline-none"
              />
            </div>
            {chart.items.map((item, idx) => (
              <div key={idx} className="flex items-center gap-2">
                <input
                  value={item.label}
                  onChange={(e) => updateItem(idx, { label: e.target.value })}
                  placeholder="Label"
                  className="flex-1 rounded border border-input bg-background/50 px-2 py-1 outline-none"
                />
                <input
                  type="number"
                  step="any"
                  value={item.value}
                  onChange={(e) => updateItem(idx, { value: Number(e.target.value) || 0 })}
                  className="w-24 rounded border border-input bg-background/50 px-2 py-1 outline-none"
                />
                <button
                  type="button"
                  onClick={() => setChart({ items: chart.items.filter((_, i) => i !== idx) })}
                  className="rounded p-1 text-muted-foreground hover:text-destructive"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() =>
                setChart({
                  items: [...chart.items, { label: `Item ${chart.items.length + 1}`, value: 1 }],
                })
              }
              className="flex items-center gap-1 rounded border border-border px-2 py-1 text-muted-foreground hover:bg-accent"
            >
              <Plus className="h-3 w-3" /> Add point
            </button>
          </div>
        )}
      </div>
    </ResizableFrame>
  );
}

/* -------------------- Diagram Block -------------------- */
function DiagramBlockView({ block, onPatch }: { block: Block; onPatch: PatchFn }) {
  const diag: DiagramData = block.data?.diagram ?? {
    title: "Diagram",
    nodes: [],
    edges: [],
  };
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [connectFrom, setConnectFrom] = useState<string | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const heightPx = block.heightPx ?? 240;

  const setDiag = (patch: Partial<DiagramData>) =>
    onPatch({ data: { ...block.data, diagram: { ...diag, ...patch } } });

  const addNode = () => {
    const idx = diag.nodes.length;
    const node = {
      id: newId(),
      label: `Node ${idx + 1}`,
      x: 70 + ((idx * 110) % 380),
      y: 65 + Math.floor((idx * 110) / 380) * 70,
    };
    setDiag({ nodes: [...diag.nodes, node] });
    setSelectedId(node.id);
  };

  const startDragNode = (e: React.PointerEvent<SVGGElement>, nodeId: string) => {
    e.stopPropagation();
    if (connectFrom) {
      if (connectFrom !== nodeId) {
        const exists = diag.edges.some(
          (ed) =>
            (ed.from === connectFrom && ed.to === nodeId) ||
            (ed.from === nodeId && ed.to === connectFrom),
        );
        if (!exists) {
          setDiag({
            edges: [...diag.edges, { id: newId(), from: connectFrom, to: nodeId, label: "" }],
          });
        }
      }
      setConnectFrom(null);
      return;
    }

    setSelectedId(nodeId);
    const svg = svgRef.current;
    const node = diag.nodes.find((n) => n.id === nodeId);
    if (!svg || !node) return;
    const rect = svg.getBoundingClientRect();
    const scaleX = 560 / (rect.width || 560);
    const scaleY = 220 / (rect.height || 220);
    const startX = e.clientX;
    const startY = e.clientY;
    const origX = node.x;
    const origY = node.y;

    const onMove = (ev: PointerEvent) => {
      const nx = Math.round(Math.min(500, Math.max(55, origX + (ev.clientX - startX) * scaleX)));
      const ny = Math.round(Math.min(190, Math.max(30, origY + (ev.clientY - startY) * scaleY)));
      setDiag({
        nodes: diag.nodes.map((n) => (n.id === nodeId ? { ...n, x: nx, y: ny } : n)),
      });
    };

    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
    };

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const selectedNode = diag.nodes.find((n) => n.id === selectedId);

  return (
    <ResizableFrame block={block} onPatch={onPatch} minHeight={180}>
      <div className="p-3">
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
          <input
            value={diag.title}
            onChange={(e) => setDiag({ title: e.target.value })}
            placeholder="Diagram title..."
            className="min-w-0 flex-1 bg-transparent font-medium text-foreground outline-none"
          />
          <div className="flex items-center gap-1.5 text-muted-foreground">
            <button
              type="button"
              onClick={addNode}
              className="flex items-center gap-1 rounded border border-border px-2 py-0.5 hover:bg-accent"
            >
              <Plus className="h-3 w-3" /> Node
            </button>
            {selectedNode && (
              <>
                <button
                  type="button"
                  onClick={() => setConnectFrom(connectFrom ? null : selectedNode.id)}
                  className={`rounded border px-2 py-0.5 ${
                    connectFrom
                      ? "border-primary bg-primary/20 text-primary"
                      : "border-border hover:bg-accent"
                  }`}
                >
                  {connectFrom ? "Click target..." : "Connect"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDiag({
                      nodes: diag.nodes.filter((n) => n.id !== selectedNode.id),
                      edges: diag.edges.filter(
                        (ed) => ed.from !== selectedNode.id && ed.to !== selectedNode.id,
                      ),
                    });
                    setSelectedId(null);
                  }}
                  className="rounded border border-border px-1.5 py-0.5 hover:text-destructive"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </>
            )}
          </div>
        </div>

        <svg
          ref={svgRef}
          viewBox="0 0 560 220"
          style={{ height: `${Math.max(130, heightPx - 76)}px` }}
          onClick={() => {
            setSelectedId(null);
            setConnectFrom(null);
          }}
          className="w-full rounded border border-border/70 bg-background/50 select-none"
        >
          <defs>
            <marker
              id={`arrow-${block.id}`}
              viewBox="0 0 10 10"
              refX="8"
              refY="5"
              markerWidth="6"
              markerHeight="6"
              orient="auto-start-reverse"
            >
              <path
                d="M 0 1 L 10 5 L 0 9 z"
                fill="currentColor"
                className="text-muted-foreground"
              />
            </marker>
          </defs>

          {diag.edges.map((ed) => {
            const from = diag.nodes.find((n) => n.id === ed.from);
            const to = diag.nodes.find((n) => n.id === ed.to);
            if (!from || !to) return null;
            return (
              <g key={ed.id}>
                <line
                  x1={from.x}
                  y1={from.y}
                  x2={to.x}
                  y2={to.y}
                  stroke="rgba(255,255,255,0.3)"
                  strokeWidth={1.75}
                  markerEnd={`url(#arrow-${block.id})`}
                />
                {ed.label && (
                  <text
                    x={(from.x + to.x) / 2}
                    y={(from.y + to.y) / 2 - 6}
                    textAnchor="middle"
                    className="fill-muted-foreground text-[10px]"
                  >
                    {ed.label}
                  </text>
                )}
              </g>
            );
          })}

          {diag.nodes.map((node) => {
            const active = node.id === selectedId || node.id === connectFrom;
            return (
              <g
                key={node.id}
                transform={`translate(${node.x}, ${node.y})`}
                onPointerDown={(e) => startDragNode(e, node.id)}
                className="cursor-grab active:cursor-grabbing"
              >
                <rect
                  x={-52}
                  y={-20}
                  width={104}
                  height={40}
                  rx={8}
                  fill="oklch(0.25 0 0)"
                  stroke={active ? "oklch(0.62 0.15 250)" : "rgba(255,255,255,0.18)"}
                  strokeWidth={active ? 2 : 1}
                />
                <text
                  textAnchor="middle"
                  dominantBaseline="central"
                  className="fill-foreground text-[12px] font-medium"
                >
                  {node.label.slice(0, 14)}
                </text>
              </g>
            );
          })}
        </svg>

        {selectedNode ? (
          <div className="mt-2 flex items-center gap-2 text-xs">
            <span className="text-muted-foreground">Selected node:</span>
            <input
              value={selectedNode.label}
              onChange={(e) =>
                setDiag({
                  nodes: diag.nodes.map((n) =>
                    n.id === selectedNode.id ? { ...n, label: e.target.value } : n,
                  ),
                })
              }
              className="flex-1 rounded border border-input bg-background/50 px-2 py-0.5 text-foreground outline-none"
            />
          </div>
        ) : (
          <p className="mt-2 text-[11px] text-muted-foreground">
            Drag nodes to rearrange, or click a node to rename or connect it.
          </p>
        )}
      </div>
    </ResizableFrame>
  );
}

/* -------------------- Equation Block -------------------- */
function formatEquation(expr: string): string {
  return expr
    .replace(/\\alpha/g, "α")
    .replace(/\\beta/g, "β")
    .replace(/\\gamma/g, "γ")
    .replace(/\\delta/g, "δ")
    .replace(/\\Delta/g, "Δ")
    .replace(/\\theta/g, "θ")
    .replace(/\\lambda/g, "λ")
    .replace(/\\mu/g, "μ")
    .replace(/\\pi/g, "π")
    .replace(/\\sigma/g, "σ")
    .replace(/\\sum/g, "∑")
    .replace(/\\int/g, "∫")
    .replace(/\\sqrt/g, "√")
    .replace(/\\pm/g, "±")
    .replace(/\\leq/g, "≤")
    .replace(/\\geq/g, "≥")
    .replace(/\\neq/g, "≠")
    .replace(/\\to/g, "→")
    .replace(/\\cdot/g, "·")
    .replace(/\\times/g, "×");
}

function EquationBlockView({ block, onPatch }: { block: Block; onPatch: PatchFn }) {
  const eq: EquationData = block.data?.equation ?? { expression: "", label: "" };
  const [editing, setEditing] = useState(!eq.expression);

  const setEq = (patch: Partial<EquationData>) =>
    onPatch({ data: { ...block.data, equation: { ...eq, ...patch } } });

  const symbols = ["√", "∑", "∫", "π", "θ", "Δ", "±", "≤", "≥", "≠", "→", "^2"];

  return (
    <ResizableFrame block={block} onPatch={onPatch} allowHeight={false}>
      <div className="p-3">
        <div className="mb-2 flex items-center justify-between text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5 font-medium text-foreground/80">
            <Sigma className="h-3.5 w-3.5" /> Equation
          </span>
          <button
            type="button"
            onClick={() => setEditing((v) => !v)}
            className="rounded border border-border px-2 py-0.5 hover:bg-accent"
          >
            {editing ? "Preview" : "Edit"}
          </button>
        </div>

        <div
          onClick={() => setEditing(true)}
          className="cursor-text rounded bg-background/50 px-4 py-4 text-center font-serif text-xl tracking-wide text-foreground"
        >
          {eq.expression ? formatEquation(eq.expression) : "Click to enter equation"}
        </div>

        {editing && (
          <div className="mt-2 space-y-2 border-t border-border pt-2">
            <input
              value={eq.expression}
              onChange={(e) => setEq({ expression: e.target.value })}
              placeholder="e.g. E = mc^2 or \\int_0^1 x^2 dx"
              className="w-full rounded border border-input bg-background/60 px-2.5 py-1.5 font-mono text-xs outline-none focus:border-ring"
            />
            <div className="flex flex-wrap gap-1">
              {symbols.map((sym) => (
                <button
                  key={sym}
                  type="button"
                  onClick={() => setEq({ expression: `${eq.expression}${sym}` })}
                  className="rounded border border-border px-2 py-0.5 text-xs hover:bg-accent"
                >
                  {sym}
                </button>
              ))}
            </div>
          </div>
        )}

        <input
          value={eq.label}
          onChange={(e) => setEq({ label: e.target.value })}
          placeholder="Equation title or note..."
          className="mt-2 w-full bg-transparent text-xs text-muted-foreground outline-none placeholder:text-muted-foreground/60"
        />
      </div>
    </ResizableFrame>
  );
}

/* -------------------- HTML Container Block -------------------- */
function HtmlBlockView({ block, onPatch }: { block: Block; onPatch: PatchFn }) {
  const htmlData: HtmlData = block.data?.html ?? { html: "", mode: "preview" };
  const heightPx = block.heightPx ?? 200;

  const setHtml = (patch: Partial<HtmlData>) =>
    onPatch({ data: { ...block.data, html: { ...htmlData, ...patch } } });

  return (
    <ResizableFrame block={block} onPatch={onPatch} minHeight={120}>
      <div className="p-3">
        <div className="mb-2 flex items-center justify-between text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5 font-medium text-foreground/80">
            <Code2 className="h-3.5 w-3.5" /> HTML Container
          </span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setHtml({ mode: "preview" })}
              className={`flex items-center gap-1 rounded px-2 py-0.5 ${
                htmlData.mode === "preview"
                  ? "bg-primary text-primary-foreground"
                  : "border border-border hover:bg-accent"
              }`}
            >
              <Eye className="h-3 w-3" /> Preview
            </button>
            <button
              type="button"
              onClick={() => setHtml({ mode: "code" })}
              className={`flex items-center gap-1 rounded px-2 py-0.5 ${
                htmlData.mode === "code"
                  ? "bg-primary text-primary-foreground"
                  : "border border-border hover:bg-accent"
              }`}
            >
              <Code2 className="h-3 w-3" /> HTML
            </button>
          </div>
        </div>

        {htmlData.mode === "code" ? (
          <textarea
            value={htmlData.html}
            onChange={(e) => setHtml({ html: e.target.value })}
            style={{ height: `${heightPx}px` }}
            className="w-full resize-none rounded border border-input bg-background/60 p-2.5 font-mono text-xs text-foreground outline-none focus:border-ring"
          />
        ) : (
          <iframe
            title="HTML Container Preview"
            sandbox="allow-scripts"
            srcDoc={`<!doctype html><html><body style="margin:0;background:transparent;">${htmlData.html}</body></html>`}
            style={{ height: `${heightPx}px` }}
            className="w-full rounded border border-border/60 bg-background/30"
          />
        )}
      </div>
    </ResizableFrame>
  );
}

/* -------------------- Interactive Placeholder Block -------------------- */
function InteractivePlaceholderView({ block, onPatch }: { block: Block; onPatch: PatchFn }) {
  const item: InteractiveData = block.data?.interactive ?? {
    title: "Interactive Placeholder",
    kind: "simulation",
    description: "Placeholder for an interactive component.",
    notes: "",
  };
  const heightPx = block.heightPx ?? 200;

  const setItem = (patch: Partial<InteractiveData>) =>
    onPatch({ data: { ...block.data, interactive: { ...item, ...patch } } });

  return (
    <ResizableFrame block={block} onPatch={onPatch} minHeight={150}>
      <div style={{ minHeight: `${heightPx}px` }} className="flex flex-col justify-between p-4">
        <div>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="flex items-center gap-1.5 font-medium text-primary">
              <Sparkles className="h-3.5 w-3.5" /> Interactive Component
            </span>
            <select
              value={item.kind}
              onChange={(e) => setItem({ kind: e.target.value as InteractiveData["kind"] })}
              className="rounded border border-border bg-background/70 px-2 py-0.5 text-xs text-foreground outline-none"
            >
              <option value="simulation">Simulation</option>
              <option value="quiz">Quiz Check</option>
              <option value="flashcard">Flashcards</option>
              <option value="sandbox">Interactive Lab</option>
            </select>
          </div>
          <input
            value={item.title}
            onChange={(e) => setItem({ title: e.target.value })}
            placeholder="Component title..."
            className="w-full bg-transparent text-base font-semibold text-foreground outline-none"
          />
          <textarea
            value={item.description}
            onChange={(e) => setItem({ description: e.target.value })}
            rows={2}
            placeholder="Describe what this interactive component will demonstrate..."
            className="mt-1.5 w-full resize-none bg-transparent text-xs text-muted-foreground outline-none"
          />
        </div>

        <div className="mt-3 rounded border border-dashed border-border bg-background/40 px-3 py-2 text-xs text-muted-foreground">
          <input
            value={item.notes}
            onChange={(e) => setItem({ notes: e.target.value })}
            placeholder="Placeholder parameters, learning objectives, or notes..."
            className="w-full bg-transparent outline-none"
          />
        </div>
      </div>
    </ResizableFrame>
  );
}

/* -------------------- Knowledge Base Reference Block -------------------- */
function ReferenceBlockView({ block, onPatch }: { block: Block; onPatch: PatchFn }) {
  const { files, folders, openFileInViewer } = useKnowledgeBaseContext();
  const refData: ReferenceData = block.data?.reference ?? {
    kbFileId: "",
    displayMode: "card",
    note: "",
  };
  const file = files.find((f) => f.id === refData.kbFileId);
  const folderName = file
    ? (folders.find((fld) => fld.id === file.folderId)?.name ?? "Knowledge Base")
    : "";
  const [imageUrl, setImageUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!file || file.kind !== "image" || refData.displayMode !== "preview") {
      setImageUrl(null);
      return;
    }
    let active = true;
    let objUrl: string | null = null;
    void getKbBinary(file.id).then((blob) => {
      if (!active || !blob) return;
      objUrl = URL.createObjectURL(blob);
      setImageUrl(objUrl);
    });
    return () => {
      active = false;
      if (objUrl) URL.revokeObjectURL(objUrl);
    };
  }, [file?.id, file?.kind, file?.updatedAt, refData.displayMode]);

  const setRef = (patch: Partial<ReferenceData>) =>
    onPatch({ data: { ...block.data, reference: { ...refData, ...patch } } });

  if (!file) {
    return (
      <ResizableFrame block={block} onPatch={onPatch} allowHeight={false}>
        <div className="p-3 text-xs text-muted-foreground">
          Referenced Knowledge Base document is unavailable or was removed.
        </div>
      </ResizableFrame>
    );
  }

  const liveText = (file.editedTextContent ?? file.textContent ?? "").trim();

  return (
    <ResizableFrame block={block} onPatch={onPatch} allowHeight={false}>
      <div className="p-3 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex min-w-0 items-center gap-2">
            <KbFileGlyph kind={file.kind} className="h-4 w-4 shrink-0" />
            <span className="truncate font-medium text-foreground">{file.name}</span>
          </div>

          <div className="flex items-center gap-1 text-[11px]">
            {(
              [
                ["card", "Card", BookOpen],
                ["citation", "Citation", Quote],
                ["link", "Link", Link2],
                ["preview", "Preview", FileText],
              ] as const
            ).map(([mode, label, Icon]) => (
              <button
                key={mode}
                type="button"
                onClick={() => setRef({ displayMode: mode })}
                className={`flex items-center gap-1 rounded px-1.5 py-0.5 ${
                  refData.displayMode === mode
                    ? "bg-primary/20 text-primary"
                    : "text-muted-foreground hover:bg-accent hover:text-foreground"
                }`}
                title={`Display as ${label}`}
              >
                <Icon className="h-3 w-3" />
                <span className="hidden sm:inline">{label}</span>
              </button>
            ))}
            <button
              type="button"
              onClick={() => openFileInViewer(file.id)}
              className="ml-1 flex items-center gap-1 rounded border border-border px-2 py-0.5 text-foreground hover:bg-accent"
              title="Open in Document Viewer"
            >
              <ExternalLink className="h-3 w-3" />
              <span>Open</span>
            </button>
          </div>
        </div>

        {refData.displayMode === "link" ? (
          <button
            type="button"
            onClick={() => openFileInViewer(file.id)}
            className="flex w-full items-center justify-between rounded border border-border/70 bg-background/50 px-3 py-2 text-left text-xs hover:border-primary/60 hover:bg-accent/40"
          >
            <span className="truncate font-medium text-primary underline-offset-2 hover:underline">
              {folderName} / {file.name}
            </span>
            <span className="shrink-0 font-mono text-[11px] tabular-nums text-muted-foreground">
              {file.ext} · {file.sizeLabel}
            </span>
          </button>
        ) : refData.displayMode === "citation" ? (
          <div className="border-l-2 border-primary/70 bg-background/40 px-3 py-2 text-xs leading-relaxed">
            <p className="font-medium text-foreground">
              [{file.name}] — {folderName} ({file.ext}, {file.sizeLabel})
              {file.lastPdfPage && file.kind === "pdf" ? ` · p. ${file.lastPdfPage}` : ""}
            </p>
            {liveText && <p className="mt-1 line-clamp-3 text-muted-foreground">{liveText}</p>}
          </div>
        ) : refData.displayMode === "preview" ? (
          <div className="max-h-72 overflow-y-auto rounded border border-border/70 bg-background/60 p-3 text-xs">
            {file.kind === "image" && imageUrl ? (
              <img
                src={imageUrl}
                alt={file.name}
                className="mx-auto max-h-60 rounded object-contain"
              />
            ) : file.kind === "markdown" && liveText ? (
              <MarkdownRenderer markdown={liveText} />
            ) : liveText ? (
              <pre className="whitespace-pre-wrap break-words font-sans text-xs leading-relaxed text-foreground/90">
                {liveText}
              </pre>
            ) : (
              <p className="text-muted-foreground">
                Click Open to view full {file.ext} document in the AXISTRATUM viewer.
              </p>
            )}
          </div>
        ) : (
          <div className="rounded border border-border/70 bg-background/45 p-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground tabular-nums">
              <span>
                {folderName} · {file.ext} · {file.sizeLabel}
                {file.tags.length ? ` · ${file.tags.join(", ")}` : ""}
              </span>
              {file.lastPdfPage && file.kind === "pdf" && (
                <span>Last viewed p. {file.lastPdfPage}</span>
              )}
            </div>
            {liveText && (
              <p className="mt-1.5 line-clamp-3 leading-relaxed text-foreground/85">{liveText}</p>
            )}
          </div>
        )}

        <input
          value={refData.note ?? ""}
          onChange={(e) => setRef({ note: e.target.value })}
          placeholder="Add annotation or citation note..."
          className="w-full bg-transparent text-[11px] text-muted-foreground outline-none placeholder:text-muted-foreground/60"
        />
      </div>
    </ResizableFrame>
  );
}

/* -------------------- Dispatcher -------------------- */
export function RichBlockRenderer({ block, onPatch }: { block: Block; onPatch: PatchFn }) {
  switch (block.type) {
    case "image":
      return <ImageBlockView block={block} onPatch={onPatch} />;
    case "video":
      return <VideoBlockView block={block} onPatch={onPatch} />;
    case "table":
      return <TableBlockView block={block} onPatch={onPatch} />;
    case "chart":
      return <ChartBlockView block={block} onPatch={onPatch} />;
    case "diagram":
      return <DiagramBlockView block={block} onPatch={onPatch} />;
    case "equation":
      return <EquationBlockView block={block} onPatch={onPatch} />;
    case "html":
      return <HtmlBlockView block={block} onPatch={onPatch} />;
    case "interactive":
      return <InteractivePlaceholderView block={block} onPatch={onPatch} />;
    case "reference":
      return <ReferenceBlockView block={block} onPatch={onPatch} />;
    default:
      return null;
  }
}
