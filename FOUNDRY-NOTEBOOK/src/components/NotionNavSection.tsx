import { useCallback, useEffect, useRef, useState } from "react";
import { RefreshCw, ExternalLink } from "lucide-react";
import type { Page } from "@/lib/blocks";
import { startFoundryDrag } from "@/lib/foundryDrag";
import {
  iconOf, notebookPageFromNotion, notionBlocks, notionHealth, notionList, notionToNotebookBlocks,
  type NotionItem, type NotionStatus,
} from "@/lib/notionBridge";

type Props = {
  pages: Page[];
  activePage: Page | undefined;
  onAddPage: (p: Page) => void;
  onOpenPage: (id: string) => void;
  onReplaceBlocks: (pageId: string, blocks: ReturnType<typeof notionToNotebookBlocks>) => void;
};

/** Sidebar section: browse Notion through Slate Notes' Notion service and bring pages into the Notebook. */
export function NotionNavSection({ pages, activePage, onAddPage, onOpenPage, onReplaceBlocks }: Props) {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState<NotionStatus>("…");
  const [msg, setMsg] = useState("");
  const [q, setQ] = useState("");
  const [items, setItems] = useState<NotionItem[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const timer = useRef<number | null>(null);

  const load = useCallback(async (query: string) => {
    const r = await notionList(query);
    setStatus(r.status);
    setMsg(r.message || "");
    setItems(r.items);
  }, []);

  useEffect(() => {
    if (!open) return;
    void notionHealth().then((h) => { setStatus(h.status); if (h.message) setMsg(h.message); });
    void load("");
  }, [open, load]);

  useEffect(() => {
    if (!open) return;
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void load(q), 350);
    return () => { if (timer.current) window.clearTimeout(timer.current); };
  }, [q, open, load]);

  const bring = async (item: NotionItem) => {
    const existing = pages.find((p) => p.notion?.id === item.id);
    if (existing) { onOpenPage(existing.id); return; }
    setBusy(item.id);
    const r = await notionBlocks(item.id);
    setBusy(null);
    if (!r.ok) { setMsg(r.message || "Could not read that Notion page"); return; }
    onAddPage(notebookPageFromNotion(item, notionToNotebookBlocks(r.blocks)));
  };

  const resync = async () => {
    if (!activePage?.notion) return;
    if (!window.confirm("Replace the 'From Notion' column with the latest from Notion? Your own notes column is kept.")) return;
    setBusy(activePage.notion.id);
    const r = await notionBlocks(activePage.notion.id);
    setBusy(null);
    if (!r.ok) { setMsg(r.message || "Could not read that Notion page"); return; }
    onReplaceBlocks(activePage.id, notionToNotebookBlocks(r.blocks));
  };

  const live = status === "LIVE" || status === "DEGRADED";
  return (
    <div className="mt-3" data-testid="notion-nav">
      <button
        onClick={() => setOpen((v) => !v)}
        className="flex h-7 w-full items-center gap-2 rounded-md px-2 text-xs font-medium text-muted-foreground hover:bg-sidebar-accent"
        aria-expanded={open}
      >
        <span>{open ? "▾" : "▸"}</span>
        <span className="flex-1 text-left">Notion · via Slate Notes</span>
        {open && <span className={`rounded px-1.5 text-[10px] ${live ? "bg-emerald-500/20 text-emerald-300" : "bg-amber-500/20 text-amber-300"}`}>{status}</span>}
      </button>
      {open && (
        <div className="px-1 pb-1">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search Notion pages…"
            className="mb-1 h-7 w-full rounded-md border border-sidebar-border bg-transparent px-2 text-xs"
          />
          {activePage?.notion && (
            <div className="mb-1 flex items-center gap-1">
              <button onClick={resync} className="flex flex-1 items-center gap-1 rounded px-2 py-1 text-xs hover:bg-sidebar-accent" title="Re-read this page from Notion">
                <RefreshCw className={`h-3 w-3 ${busy === activePage.notion.id ? "animate-spin" : ""}`} /> Re-sync “{activePage.title}”
              </button>
              {activePage.notion.url && (
                <a href={activePage.notion.url} target="_blank" rel="noopener noreferrer" className="rounded p-1 hover:bg-sidebar-accent" aria-label="Open in Notion">
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          )}
          <div className="max-h-48 overflow-y-auto">
            {items.map((it) => {
              const linked = pages.some((p) => p.notion?.id === it.id);
              return (
                <button
                  key={it.id}
                  onClick={() => void bring(it)}
                  onPointerDown={(e) =>
                    startFoundryDrag(e, () => ({
                      title: it.title || "Untitled",
                      icon: iconOf(it),
                      payload: {
                        kind: "docs",
                        docs: [{
                          source: "notion", provider: "notion", documentId: it.id, title: it.title || "Untitled",
                          ...(it.url ? { sourceUrl: it.url } : {}),
                          ...(typeof it.icon === "object" && it.icon?.emoji ? { icon: it.icon.emoji } : {}),
                        }],
                      },
                    }))
                  }
                  className="flex h-7 w-full select-none items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-sidebar-accent"
                  title={linked ? "Already in your notebook — click to open. Drag onto the board for a card." : "Click to bring into the notebook. Drag onto the board for a card."}
                >
                  <span className="w-5 text-center">{busy === it.id ? "⏳" : iconOf(it)}</span>
                  <span className="flex-1 truncate">{it.title || "Untitled"}</span>
                  {linked && <span className="text-[10px] text-emerald-300">in notebook</span>}
                </button>
              );
            })}
            {!items.length && <p className="px-2 py-1 text-xs text-muted-foreground">{msg || "No Notion pages found."}</p>}
          </div>
          {items.length > 0 && msg && !live && <p className="px-2 text-[10px] text-amber-300">{msg}</p>}
        </div>
      )}
    </div>
  );
}
