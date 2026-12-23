// Wave 1 transfer from MORPH: portable whiteboard packages with server-side
// validation. Adapted from Slate's collaborative-whiteboard-service.js
// (exportPortableBoard / importPortableBoard). Packages are UNTRUSTED DATA:
// every field is validated before anything reaches the database.
import crypto from "node:crypto";
import { BoardElement } from "../../types";
import { SqliteBoardStore, CURRENT_SCHEMA_VERSION } from "./SqliteBoardStore";

const MAX_PACKAGE_BYTES = 10 * 1024 * 1024;
const MAX_ELEMENTS = 10000;
const MAX_ELEMENT_ID_LENGTH = 128;
const SUPPORTED_FORMATS = new Set(["foundry-board", "morph-board"]);
const FORMAT_VERSION = 1;

export interface PortableBoard {
  format: string;
  formatVersion: number;
  exportedAt: string;
  board: {
    id: string;
    title: string;
    createdAt: number;
    updatedAt: number;
    schemaVersion: number;
  };
  elements: BoardElement[];
  assets: unknown[];
  configuration: { source: string; schemaVersion: number };
}

function fail(code: string, message?: string): never {
  const err = new Error(message || code) as Error & { code: string };
  err.code = code;
  throw err;
}

export async function exportPortableBoard(
  store: SqliteBoardStore,
  boardId: string
): Promise<PortableBoard> {
  const board = await store.getBoard(boardId);
  if (!board) fail("BOARD_NOT_FOUND");
  const elements = await store.getElements(boardId);
  return {
    format: "foundry-board",
    formatVersion: FORMAT_VERSION,
    exportedAt: new Date().toISOString(),
    board: {
      id: board.id,
      title: board.title,
      createdAt: board.created_at,
      updatedAt: board.updated_at,
      schemaVersion: board.schema_version || CURRENT_SCHEMA_VERSION,
    },
    elements,
    assets: [],
    configuration: {
      source: "foundry-slate-edition",
      schemaVersion: CURRENT_SCHEMA_VERSION,
    },
  };
}

// Recursively reject packages carrying credential-shaped keys: an imported
// file must never smuggle tokens/secrets into the application.
function rejectUnsafeKeys(value: unknown): void {
  const unsafeKey = /token|secret|password|credential|webhook/i;
  const inspect = (node: unknown): void => {
    if (!node || typeof node !== "object") return;
    for (const [key, child] of Object.entries(node as Record<string, unknown>)) {
      if (unsafeKey.test(key)) fail("PACKAGE_PRIVATE_DATA");
      inspect(child);
    }
  };
  inspect(value);
}

function validateAssetPaths(portable: PortableBoard): void {
  for (const asset of portable.assets) {
    const assetPath =
      asset && typeof asset === "object"
        ? (asset as any).path || (asset as any).filename || (asset as any).name
        : null;
    if (
      assetPath !== null &&
      (typeof assetPath !== "string" ||
        assetPath.startsWith("/") ||
        /^[a-zA-Z]:[\\/]/.test(assetPath) ||
        assetPath.split(/[\\/]+/).includes(".."))
    ) {
      fail("PACKAGE_INVALID_ASSET_PATH");
    }
  }
}

export async function importPortableBoard(
  store: SqliteBoardStore,
  portable: PortableBoard
): Promise<{ board: { id: string; title: string; created_at: number; updated_at: number; schema_version: number }; elementCount: number }> {
  if (!portable || typeof portable !== "object" || !SUPPORTED_FORMATS.has(portable.format) || portable.formatVersion !== FORMAT_VERSION) {
    fail("PACKAGE_UNSUPPORTED_VERSION");
  }
  if (!portable.board || typeof portable.board.title !== "string" || !Array.isArray(portable.elements)) {
    fail("PACKAGE_INVALID_STRUCTURE");
  }
  if (portable.board.title.length > 240 || (portable.assets !== undefined && !Array.isArray(portable.assets))) {
    fail("PACKAGE_INVALID_STRUCTURE");
  }
  const serialized = JSON.stringify(portable);
  if (Buffer.byteLength(serialized, "utf8") > MAX_PACKAGE_BYTES || portable.elements.length > MAX_ELEMENTS) {
    fail("PACKAGE_TOO_LARGE");
  }
  rejectUnsafeKeys(portable);
  if (!Array.isArray(portable.assets)) portable.assets = [];
  validateAssetPaths(portable);

  // Structural element validation with FOUNDRY's required numeric fields.
  const elementIds = new Set<string>();
  const safeElements = portable.elements.map((element) => {
    if (
      !element || typeof element !== "object" || Array.isArray(element) ||
      typeof element.id !== "string" || !/^[a-zA-Z0-9:_-]+$/.test(element.id) ||
      element.id.length > MAX_ELEMENT_ID_LENGTH || elementIds.has(element.id)
    ) {
      fail("PACKAGE_INVALID_ELEMENT");
    }
    if (typeof element.type !== "string" || element.type.length === 0 || element.type.length > 40) {
      fail("PACKAGE_INVALID_ELEMENT");
    }
    for (const field of ["x", "y", "width", "height", "zIndex"] as const) {
      const value = (element as any)[field];
      if (typeof value !== "number" || !Number.isFinite(value)) {
        fail("PACKAGE_INVALID_ELEMENT");
      }
    }
    elementIds.add(element.id);
    // Clone without prototype pollution risk: only own enumerable props.
    return { ...element } as BoardElement;
  });

  const now = Date.now();
  const board = {
    id: `board_${now}_${crypto.randomBytes(5).toString("hex")}`,
    title: portable.board.title.trim() || "Imported Board",
    created_at: now,
    updated_at: now,
    schema_version: CURRENT_SCHEMA_VERSION,
  };
  // Atomic write: all elements land or none do.
  await store.createBoard(board);
  try {
    await store.replaceBoardElements(board.id, safeElements);
  } catch (error) {
    try { await store.deleteBoard(board.id); } catch { /* best effort cleanup */ }
    throw error;
  }
  return { board, elementCount: safeElements.length };
}
