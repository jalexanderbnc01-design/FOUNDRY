/**
 * Board inspection layer (Phase 9C, layer 3). Read-only.
 * Reads canonical board objects from the board store (the same store the board routes use),
 * canvas relationships from the shared database, and the board revision from the save state.
 * A board the caller may not read is skipped entirely: no title, count or element is returned.
 */
import type { BoardAccessRepository } from "../security/boardAccessRepository";
import type { Principal } from "../security/viewInspectorAccess";
import { boardDecision, recordInspection, textSummary } from "./inspectorCore";

export interface BoardSource {
  getAllBoards(): Promise<Array<{ id: string; title: string }>>;
  getBoard(boardId: string): Promise<{ id: string; title: string; updated_at?: number } | null>;
  getElements(boardId: string): Promise<any[]>;
  getBoardSaveState(boardId: string): Promise<{ revision: number; updatedAt?: number }>;
}

export interface RelationshipSource {
  getCanvasRelationships(boardId?: string): any[];
}

export interface BoardInspectionContext {
  principal: Principal;
  repo: BoardAccessRepository;
  boards: BoardSource;
  relationships: RelationshipSource;
  auditPath: string;
  nowMs: number;
}

export interface InspectedElement {
  id: string;
  type: string;
  x: number;
  y: number;
  width: number;
  height: number;
  pageId: string | null;
  pageIds: string[];
  frameId: string | null;
  groupId: string | null;
  /** Length only. Text is never returned. */
  content: { length: number };
  hasRawHtml: boolean;
}

export interface InspectedRelationship {
  id: string;
  fromId: string;
  toId: string;
  type: string;
  status: string | null;
}

export interface InspectedConnector {
  connectorId: string;
  startElementId: string | null;
  endElementId: string | null;
}

export interface InspectedBoard {
  id: string;
  title: string;
  revision: number;
  elementCount: number;
  pages: Array<{ id: string; title: string | null }>;
  elements: InspectedElement[];
  relationships: InspectedRelationship[];
  connectors: InspectedConnector[];
}

export interface BoardInspectionResult {
  layer: "board";
  generatedAt: string;
  boards: InspectedBoard[];
  limitations: string[];
}

const BOARD_LIMITATIONS = [
  "Offscreen objects: every element on an authorized board is returned, including ones outside any client viewport. Viewport-relative offscreen flags are computed in the browser, not on the server.",
  "Element text is never returned. Only its length is.",
  "Boards the caller may not read are omitted entirely. Their existence is not disclosed.",
];

export function projectElement(el: any): InspectedElement {
  const pageIds: string[] = Array.from(
    new Set<string>([
      ...(el.pageId ? [String(el.pageId)] : []),
      ...((Array.isArray(el.pages) ? el.pages : []).map((p: any) => String(p?.id ?? "")).filter(Boolean)),
    ])
  );
  return {
    id: String(el.id),
    type: String(el.type ?? "unknown"),
    x: Number(el.x) || 0,
    y: Number(el.y) || 0,
    width: Number(el.width) || 0,
    height: Number(el.height) || 0,
    pageId: el.pageId ? String(el.pageId) : null,
    pageIds,
    frameId: el.frameId ? String(el.frameId) : null,
    groupId: el.groupId ? String(el.groupId) : null,
    content: textSummary(el.content ?? el.text ?? el.title),
    hasRawHtml: typeof el.rawHtml === "string" && el.rawHtml.length > 0,
  };
}

function projectRelationship(row: any): InspectedRelationship {
  return {
    id: String(row.id),
    fromId: String(row.fromId ?? row.from_id ?? ""),
    toId: String(row.toId ?? row.to_id ?? ""),
    type: String(row.type ?? "related_to"),
    status: row.status ? String(row.status) : null,
  };
}

async function snapshotBoard(ctx: BoardInspectionContext, boardId: string, title: string): Promise<InspectedBoard> {
  const [elements, state] = await Promise.all([ctx.boards.getElements(boardId), ctx.boards.getBoardSaveState(boardId)]);
  const projected = elements.map(projectElement);

  const pageMap = new Map<string, string | null>();
  for (const el of elements) {
    const pages: any[] = Array.isArray(el.pages) ? el.pages : [];
    for (const p of pages) {
      if (p?.id) pageMap.set(String(p.id), p.title ?? p.name ?? null);
    }
  }

  const relationships = ctx.relationships
    .getCanvasRelationships(boardId)
    .filter((row: any) => String(row.boardId ?? row.board_id ?? "") === boardId)
    .map(projectRelationship);

  const connectors: InspectedConnector[] = elements
    .filter((el: any) => el.startBinding || el.endBinding)
    .map((el: any) => ({
      connectorId: String(el.id),
      startElementId: el.startBinding?.elementId ? String(el.startBinding.elementId) : null,
      endElementId: el.endBinding?.elementId ? String(el.endBinding.elementId) : null,
    }));

  return {
    id: boardId,
    title,
    revision: Number(state.revision) || 0,
    elementCount: projected.length,
    pages: Array.from(pageMap.entries()).map(([id, t]) => ({ id, title: t })),
    elements: projected,
    relationships,
    connectors,
  };
}

/**
 * Board inspection for one board (boardId) or every board the caller may read.
 * Read-only: no board, element or relationship is written.
 */
export async function inspectBoards(ctx: BoardInspectionContext, boardId?: string): Promise<BoardInspectionResult> {
  const all = boardId ? [] : await ctx.boards.getAllBoards();
  const candidates = boardId ? [boardId] : all.map((b) => b.id);
  const boards: InspectedBoard[] = [];

  for (const id of candidates) {
    const decision = boardDecision(ctx.repo, ctx.principal, id, ctx.nowMs);
    const recorded = recordInspection(ctx.auditPath, ctx.principal, "board", `board:${id}`, decision, ctx.nowMs);
    if (!recorded || !decision.allowed) continue;
    const board = await ctx.boards.getBoard(id);
    if (!board) continue;
    boards.push(await snapshotBoard(ctx, id, board.title));
  }

  return { layer: "board", generatedAt: new Date(ctx.nowMs).toISOString(), boards, limitations: BOARD_LIMITATIONS };
}
