import { useEffect, useState } from "react";
import {
  BookMarked,
  ExternalLink,
  GraduationCap,
  Image as ImageIcon,
  Search,
  Trash2,
  X,
  Youtube,
} from "lucide-react";
import { ago } from "@/lib/blocks";
import { buildSearchUrl, type ResearchReference } from "@/lib/reading";

export function ResearchPanel({
  initialQuery,
  researchQueries,
  onRecordQuery,
  onSaveAsSource,
  onRemoveQuery,
  onClose,
}: {
  initialQuery: string;
  researchQueries: ResearchReference[];
  onRecordQuery: (engine: ResearchReference["engine"], query: string, url: string) => void;
  onSaveAsSource: (ref: ResearchReference) => void;
  onRemoveQuery: (id: string) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [engine, setEngine] = useState<ResearchReference["engine"]>("google");

  useEffect(() => {
    if (initialQuery.trim()) {
      setQuery(initialQuery);
    }
  }, [initialQuery]);

  const trimmed = query.trim();
  const targetUrl = trimmed ? buildSearchUrl(engine, trimmed) : "";

  const engines: {
    id: ResearchReference["engine"];
    label: string;
    icon: typeof Search;
  }[] = [
    { id: "google", label: "Google Search", icon: Search },
    { id: "scholar", label: "Google Scholar", icon: GraduationCap },
    { id: "images", label: "Google Images", icon: ImageIcon },
    { id: "youtube", label: "YouTube", icon: Youtube },
  ];

  return (
    <div
      data-research-panel="true"
      className="shrink-0 border-b border-border/60 bg-card/55 px-6 py-3 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Search className="h-3.5 w-3.5 text-primary" />
          <span className="font-semibold text-foreground">Research Mode</span>
          <span className="text-muted-foreground">·</span>
          <span className="text-muted-foreground tabular-nums">
            {researchQueries.length} saved search{researchQueries.length === 1 ? "" : "es"}
          </span>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="flex items-center gap-1 rounded px-2 py-0.5 text-muted-foreground hover:bg-accent hover:text-foreground"
        >
          <X className="h-3.5 w-3.5" />
          <span>Exit Research</span>
        </button>
      </div>

      {/* Editable Query Composer & Direct External Tab Launchers */}
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Enter or edit a search query from your notebook..."
          aria-label="Research search query"
          className="min-w-[240px] flex-1 rounded-md border border-input bg-background px-3 py-1.5 text-xs text-foreground outline-none focus:border-ring"
        />

        <div className="flex flex-wrap items-center gap-1">
          {engines.map((item) => {
            const Icon = item.icon;
            const url = trimmed ? buildSearchUrl(item.id, trimmed) : "";
            const isSelected = engine === item.id;
            return trimmed ? (
              <a
                key={item.id}
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  setEngine(item.id);
                  onRecordQuery(item.id, trimmed, url);
                }}
                className={`flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 py-1.5 font-medium transition-colors ${
                  isSelected
                    ? "border-primary/60 bg-primary text-primary-foreground"
                    : "border-border bg-secondary/50 text-foreground hover:bg-accent"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
                <ExternalLink className="h-3 w-3 opacity-80" />
              </a>
            ) : (
              <button
                key={item.id}
                type="button"
                onClick={() => setEngine(item.id)}
                className={`flex items-center gap-1.5 whitespace-nowrap rounded-md border px-2.5 py-1.5 transition-colors ${
                  isSelected
                    ? "border-primary/60 bg-primary/20 text-primary"
                    : "border-border bg-secondary/30 text-muted-foreground hover:bg-accent hover:text-foreground"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}

          {trimmed && targetUrl && (
            <button
              type="button"
              onClick={() => onRecordQuery(engine, trimmed, targetUrl)}
              className="flex items-center gap-1 whitespace-nowrap rounded-md border border-border px-2.5 py-1.5 text-muted-foreground hover:bg-accent hover:text-foreground"
              title="Bookmark query in research history"
            >
              <BookMarked className="h-3.5 w-3.5" />
              <span>Save query</span>
            </button>
          )}
        </div>
      </div>

      {/* Saved Queries + Integrated Future Results Slot */}
      <div className="mt-2.5 flex flex-col gap-2 lg:flex-row lg:items-start">
        <div className="flex-1 rounded-md border border-dashed border-border/70 bg-background/35 px-3 py-2 text-[11px] text-muted-foreground">
          <span className="font-medium text-foreground">Integrated Research Slot:</span> Search
          links open directly in external Google Search, Google Scholar, Google Images, and YouTube
          tabs. Future live web-search API results can plug directly into this workspace container.
        </div>

        {researchQueries.length > 0 && (
          <div className="flex max-h-24 flex-1 flex-wrap items-center gap-1.5 overflow-y-auto">
            {researchQueries.slice(0, 8).map((rq) => (
              <div
                key={rq.id}
                className="flex items-center gap-1.5 rounded-md border border-border/70 bg-background/50 px-2 py-1 text-[11px]"
              >
                <a
                  href={rq.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="max-w-[180px] truncate font-medium text-primary hover:underline"
                  title={`${rq.engine}: ${rq.query}`}
                >
                  {rq.query}
                </a>
                <span className="text-muted-foreground tabular-nums">{ago(rq.createdAt)}</span>
                <button
                  type="button"
                  onClick={() => onSaveAsSource(rq)}
                  className="text-muted-foreground hover:text-foreground"
                  title="Add to Sources"
                >
                  <BookMarked className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => onRemoveQuery(rq.id)}
                  className="text-muted-foreground hover:text-destructive"
                  title="Remove saved query"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
