/**
 * Notion through Slate Notes' own route.
 *
 * Slate Notes never holds a Notion token in the browser: it asks the Slate host's Notion service
 * (`/api/notion/*`, which owns the token and a cache). The Lesson Notebook does exactly the same
 * through its existing same-origin `/slate-api` proxy, so no new credentials, packages or servers.
 * Read-only: nothing is ever written back to Notion.
 */
import { createBlock, defaultColumns, newId, type Block, type BlockType, type Page } from "@/lib/blocks";

const BASE = "/slate-api/api/notion";

export type NotionStatus = "LIVE" | "DEGRADED" | "NO_TOKEN" | "NO_ACCESS" | "OFFLINE" | string;

export interface NotionItem {
  id: string;
  title: string;
  url?: string;
  icon?: { type?: string; emoji?: string } | string | null;
  lastEditedTime?: string;
}

interface NotionBlock {
  id: string;
  type: string;
  text?: string;
  checked?: boolean;
  divider?: boolean;
  children?: NotionBlock[];
}

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, { headers: { Accept: "application/json" }, signal: AbortSignal.timeout(12000) });
  return (await res.json()) as T;
}

export async function notionHealth(): Promise<{ status: NotionStatus; message?: string }> {
  try {
    const h = await get<{ status?: string; message?: string }>("/health");
    return { status: h.status || "OFFLINE", ...(h.message ? { message: h.message } : {}) };
  } catch {
    return { status: "OFFLINE", message: "Slate host not reachable" };
  }
}

export async function notionList(query: string): Promise<{ status: NotionStatus; items: NotionItem[]; message?: string }> {
  try {
    const r = query.trim()
      ? await get<{ status?: string; message?: string; results?: NotionItem[]; items?: NotionItem[] }>(`/search?q=${encodeURIComponent(query.trim())}&page_size=25`)
      : await get<{ status?: string; message?: string; items?: NotionItem[] }>("/tree");
    const items = ((r as { results?: NotionItem[] }).results || r.items || []).filter((i) => i && i.id).slice(0, 50);
    return { status: r.status || "LIVE", items, ...(r.message ? { message: r.message } : {}) };
  } catch {
    return { status: "OFFLINE", items: [], message: "Slate host not reachable" };
  }
}

export async function notionBlocks(id: string): Promise<{ ok: boolean; blocks: NotionBlock[]; message?: string }> {
  try {
    const r = await get<{ status?: string; message?: string; blocks?: NotionBlock[] }>(`/blocks/${encodeURIComponent(id)}?page_size=100`);
    if (!Array.isArray(r.blocks)) return { ok: false, blocks: [], message: r.message || r.status || "No content returned" };
    return { ok: true, blocks: r.blocks };
  } catch {
    return { ok: false, blocks: [], message: "Slate host not reachable" };
  }
}

const TYPE: Record<string, BlockType> = {
  heading_1: "h1", heading_2: "h2", heading_3: "h3",
  to_do: "todo", bulleted_list_item: "bullet", numbered_list_item: "bullet",
  quote: "quote", callout: "quote",
};

/** Map Notion blocks (and their children, flattened) onto the Notebook's text blocks. */
export function notionToNotebookBlocks(blocks: NotionBlock[]): Block[] {
  const out: Block[] = [];
  const walk = (list: NotionBlock[]) => {
    for (const b of list) {
      const text = (b.text || "").trim();
      if (text && !b.divider) {
        const type = TYPE[b.type] || "text";
        const nb = createBlock(type, { text });
        if (type === "todo") nb.checked = !!b.checked;
        out.push(nb);
      }
      if (b.children?.length) walk(b.children);
    }
  };
  walk(blocks);
  return out.length ? out : [createBlock("text")];
}

export function iconOf(item: NotionItem): string {
  const i = item.icon;
  if (i && typeof i === "object" && i.emoji) return i.emoji;
  return "📄";
}

/** A new Notebook page filled from a Notion page. */
export function notebookPageFromNotion(item: NotionItem, blocks: Block[]): Page {
  const cols = defaultColumns();
  return {
    id: newId(),
    title: item.title || "Untitled",
    icon: iconOf(item),
    updated: Date.now(),
    workspaceMode: "notebook",
    notion: { id: item.id, ...(item.url ? { url: item.url } : {}), syncedAt: Date.now() },
    layout: {
      columns: [
        { id: newId(), title: "From Notion", width: 520, blocks },
        { ...cols[1]!, id: newId(), blocks: [createBlock("text")], title: "My notes" },
      ],
    },
  } as Page;
}
