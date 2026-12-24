import { BoardElement, BoardPage, BoardPageViewport } from "../types";

export const PAGE_META_ELEMENT_ID = "__foundry_board_pages_meta__";
export const DEFAULT_PAGE_ID = "page_1";
export const DEFAULT_PAGE_NAME = "Page 1";
export const MAX_PAGE_NAME_LENGTH = 64;

export function isPageMetaElement(el: Pick<BoardElement, "id" | "type"> | null | undefined): boolean {
  if (!el) return false;
  return el.id === PAGE_META_ELEMENT_ID || el.type === "page-meta";
}

export function stripPageMetaElements(elements: BoardElement[]): BoardElement[] {
  return elements.filter((el) => !isPageMetaElement(el));
}

function normalizeViewport(raw: unknown): BoardPageViewport | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const v = raw as Record<string, unknown>;
  const x = Number(v.x);
  const y = Number(v.y);
  const zoom = Number(v.zoom);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(zoom) || zoom <= 0) {
    return undefined;
  }
  return { x, y, zoom: Math.max(0.1, Math.min(4.0, zoom)) };
}

export function sanitizePageName(raw: string, fallback: string): string {
  const trimmed = String(raw || "").replace(/\s+/g, " ").trim();
  if (!trimmed) return fallback;
  return trimmed.slice(0, MAX_PAGE_NAME_LENGTH);
}

/**
 * Derive ordered board pages from the existing elements array.
 * Legacy boards without a page-meta element automatically synthesize Page 1
 * without modifying persisted data.
 */
export function getBoardPages(elements: BoardElement[]): BoardPage[] {
  const meta = elements.find(isPageMetaElement);
  const rawPages = Array.isArray(meta?.pages) ? meta.pages : [];
  if (rawPages.length === 0) {
    return [
      {
        id: DEFAULT_PAGE_ID,
        name: DEFAULT_PAGE_NAME,
        order: 0,
        createdAt: 0,
        updatedAt: 0,
      },
    ];
  }

  const seen = new Set<string>();
  const normalized: BoardPage[] = [];
  rawPages.forEach((p, idx) => {
    if (!p || typeof p !== "object") return;
    const id = typeof p.id === "string" && p.id.trim() ? p.id.trim() : `page_${idx + 1}`;
    if (seen.has(id)) return;
    seen.add(id);
    const name = sanitizePageName(p.name, `Page ${idx + 1}`);
    const order = Number.isFinite(Number(p.order)) ? Number(p.order) : idx;
    const createdAt = Number.isFinite(Number(p.createdAt)) ? Number(p.createdAt) : 0;
    const updatedAt = Number.isFinite(Number(p.updatedAt)) ? Number(p.updatedAt) : createdAt;
    const viewport = normalizeViewport(p.viewport);
    normalized.push({
      id,
      name,
      order,
      createdAt,
      updatedAt,
      ...(viewport ? { viewport } : {}),
    });
  });

  if (normalized.length === 0) {
    return [
      {
        id: DEFAULT_PAGE_ID,
        name: DEFAULT_PAGE_NAME,
        order: 0,
        createdAt: 0,
        updatedAt: 0,
      },
    ];
  }

  return normalized
    .sort((a, b) => a.order - b.order)
    .map((p, idx) => ({ ...p, order: idx }));
}

export function getElementPageId(el: BoardElement, fallbackPageId = DEFAULT_PAGE_ID): string {
  return typeof el.pageId === "string" && el.pageId.trim() ? el.pageId.trim() : fallbackPageId;
}

/**
 * Returns elements belonging to `pageId`, excluding hidden page-meta records.
 * Legacy elements lacking `pageId` are always treated as belonging to Page 1
 * (or the default fallback page).
 */
export function filterElementsForPage(
  elements: BoardElement[],
  pageId: string,
  legacyPageId = DEFAULT_PAGE_ID
): BoardElement[] {
  return elements.filter((el) => {
    if (isPageMetaElement(el)) return false;
    return getElementPageId(el, legacyPageId) === pageId;
  });
}

export function buildPageMetaElement(
  pages: BoardPage[],
  existing?: BoardElement
): BoardElement {
  const ordered = pages.map((p, idx) => ({ ...p, order: idx }));
  return {
    ...(existing || {}),
    id: PAGE_META_ELEMENT_ID,
    type: "page-meta",
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    zIndex: -999999,
    hidden: true,
    locked: true,
    pages: ordered,
  };
}

export function createPageId(): string {
  return `page_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function nextDefaultPageName(pages: BoardPage[]): string {
  const used = new Set(pages.map((p) => p.name.trim().toLowerCase()));
  let n = pages.length + 1;
  while (used.has(`page ${n}`)) {
    n += 1;
  }
  return `Page ${n}`;
}

/**
 * Deep-clone all elements from a page onto `targetPageId` with fresh IDs,
 * remapping internal connector bindings, frameId, and groupId references
 * so duplicated connections remain intact.
 */
export function duplicatePageElements(
  sourceElements: BoardElement[],
  targetPageId: string
): BoardElement[] {
  const regular = stripPageMetaElements(sourceElements);
  const idMap = new Map<string, string>();
  const groupMap = new Map<string, string>();
  const stamp = Date.now().toString(36);
  const rand = Math.random().toString(36).slice(2, 6);

  regular.forEach((el, idx) => {
    idMap.set(el.id, `el_${stamp}_${rand}_${idx}`);
    if (el.groupId && !groupMap.has(el.groupId)) {
      groupMap.set(el.groupId, `grp_${stamp}_${rand}_${groupMap.size}`);
    }
  });

  return regular.map((el) => {
    const clone: BoardElement = JSON.parse(JSON.stringify(el));
    clone.id = idMap.get(el.id) || `el_${stamp}_${rand}_${Math.random().toString(36).slice(2, 6)}`;
    clone.pageId = targetPageId;
    delete clone.revision;

    if (clone.frameId && idMap.has(clone.frameId)) {
      clone.frameId = idMap.get(clone.frameId);
    }
    if (clone.groupId && groupMap.has(clone.groupId)) {
      clone.groupId = groupMap.get(clone.groupId);
    }
    if (clone.startBinding?.elementId && idMap.has(clone.startBinding.elementId)) {
      clone.startBinding = {
        ...clone.startBinding,
        elementId: idMap.get(clone.startBinding.elementId)!,
      };
    }
    if (clone.endBinding?.elementId && idMap.has(clone.endBinding.elementId)) {
      clone.endBinding = {
        ...clone.endBinding,
        elementId: idMap.get(clone.endBinding.elementId)!,
      };
    }

    return clone;
  });
}

export function reorderPagesList(
  pages: BoardPage[],
  fromIndex: number,
  toIndex: number
): BoardPage[] {
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= pages.length ||
    toIndex >= pages.length
  ) {
    return pages;
  }
  const next = [...pages];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next.map((p, idx) => ({ ...p, order: idx, updatedAt: Date.now() }));
}
