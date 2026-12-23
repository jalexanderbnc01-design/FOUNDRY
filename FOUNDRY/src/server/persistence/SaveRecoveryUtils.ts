/**
 * UI-STD-001 Phase 8 — validation and cloning helpers for save recovery.
 * These functions are pure so checkpoint/restore safety can be tested without
 * a browser or a running server.
 */
import crypto from "node:crypto";
import type { BoardElement } from "../../types";

export function saveRecoveryFail(code: string, message?: string): never {
  const error = new Error(message || code) as Error & { code: string };
  error.code = code;
  throw error;
}

/** Validate a complete board snapshot before an atomic replace/restore. */
export function validateBoardSnapshot(value: unknown): BoardElement[] {
  if (!Array.isArray(value) || value.length > 10000) saveRecoveryFail("SNAPSHOT_INVALID");
  const ids = new Set<string>();
  return value.map((raw) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) saveRecoveryFail("SNAPSHOT_INVALID_ELEMENT");
    const element = raw as BoardElement;
    if (typeof element.id !== "string" || !/^[a-zA-Z0-9:_-]+$/.test(element.id) || element.id.length > 128 || ids.has(element.id)) {
      saveRecoveryFail("SNAPSHOT_INVALID_ELEMENT");
    }
    if (typeof element.type !== "string" || !element.type || element.type.length > 40) {
      saveRecoveryFail("SNAPSHOT_INVALID_ELEMENT");
    }
    for (const field of ["x", "y", "width", "height", "zIndex"] as const) {
      const number = (element as any)[field];
      if (typeof number !== "number" || !Number.isFinite(number)) saveRecoveryFail("SNAPSHOT_INVALID_ELEMENT");
    }
    ids.add(element.id);
    return structuredClone(element);
  });
}

export function countBoardRelationships(elements: BoardElement[]): number {
  return elements.filter((element) =>
    element.type === "connector" && Boolean(element.startBinding || element.endBinding)
  ).length;
}

/**
 * Clone a board for Save As / checkpoint-save-as. Fresh IDs and remapped
 * internal references keep the new board independent while preserving groups,
 * frames and connector attachments. Linked document references are untouched.
 */
export function cloneElementsForIndependentBoard(elements: BoardElement[]): BoardElement[] {
  const idMap = new Map(elements.map((element) => [element.id, `el_${crypto.randomUUID()}`]));
  const groupMap = new Map<string, string>();
  return elements.map((element) => {
    const groupId = element.groupId
      ? groupMap.get(element.groupId) || (() => {
          const next = `group_${crypto.randomUUID()}`;
          groupMap.set(element.groupId, next);
          return next;
        })()
      : undefined;
    return {
      ...structuredClone(element),
      id: idMap.get(element.id)!,
      groupId,
      frameId: element.frameId ? idMap.get(element.frameId) || element.frameId : undefined,
      startBinding: element.startBinding
        ? { ...element.startBinding, elementId: idMap.get(element.startBinding.elementId) || element.startBinding.elementId }
        : undefined,
      endBinding: element.endBinding
        ? { ...element.endBinding, elementId: idMap.get(element.endBinding.elementId) || element.endBinding.elementId }
        : undefined,
      // A restored/copied element is a new revision in its new board, not a
      // continuation of the source board's revision history.
      revision: 1,
    };
  });
}
