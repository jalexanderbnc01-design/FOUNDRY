import test from "node:test";
import assert from "node:assert/strict";
import { relationshipEngine } from "../src/services/canvas/RelationshipEngine";
import type { BoardElement } from "../src/types";

// Phase 9B-1: Connect / Suggest previews candidate links without saving them.
// Uses a stubbed fetch and synthetic board objects only. No server, no identity, no real records.

const BOARD = "phase9b-test-board";

// Two objects that share a source document, so the engine infers a link between them.
const elements = [
  { id: "obj-a", type: "sticky", title: "Alpha note", content: "", sourceDocumentIds: ["doc-1"] },
  { id: "obj-b", type: "sticky", title: "Beta note", content: "", sourceDocumentIds: ["doc-1"] },
] as unknown as BoardElement[];

type Call = { url: string; method: string };

function stubFetch(status: number) {
  const calls: Call[] = [];
  const original = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(input), method: init?.method ?? "GET" });
    return new Response(JSON.stringify({ ok: status < 400 }), { status });
  }) as typeof fetch;
  return {
    calls,
    restore: () => {
      globalThis.fetch = original;
    },
  };
}

// The engine keeps rows in a private in-memory Map; clear it directly so tests stay isolated.
function resetBoard() {
  (relationshipEngine as unknown as { relationships: Map<string, unknown> }).relationships.clear();
}

test("preview returns candidates and performs no write", async () => {
  resetBoard();
  const stub = stubFetch(200);
  try {
    const drafts = relationshipEngine.previewRelationshipSuggestions(BOARD, elements, ["obj-a"]);
    assert.equal(drafts.length, 1, "one candidate expected for the shared-document pair");
    assert.equal(drafts[0].fromId !== drafts[0].toId, true);
    assert.equal(drafts[0].boardId, BOARD);
    assert.equal(stub.calls.length, 0, "preview must not call the server");
    assert.equal(relationshipEngine.list(BOARD).length, 0, "preview must not store anything");
  } finally {
    stub.restore();
  }
});

test("commitSuggestionDraft saves one proposed link when the server accepts it", async () => {
  resetBoard();
  const [draft] = relationshipEngine.previewRelationshipSuggestions(BOARD, elements, ["obj-a"]);
  const stub = stubFetch(200);
  try {
    const saved = await relationshipEngine.commitSuggestionDraft(draft);
    assert.equal(saved.status, "proposed");
    assert.equal(saved.createdBy, "ai");
    assert.equal(stub.calls.length, 1);
    assert.equal(stub.calls[0].method, "POST");
    assert.equal(stub.calls[0].url, "/api/canvas/relationships");
    assert.equal(relationshipEngine.list(BOARD, "proposed").length, 1);
  } finally {
    stub.restore();
  }
});

test("commitSuggestionDraft throws and rolls back when the server rejects the save", async () => {
  resetBoard();
  const [draft] = relationshipEngine.previewRelationshipSuggestions(BOARD, elements, ["obj-a"]);
  const stub = stubFetch(500);
  try {
    await assert.rejects(() => relationshipEngine.commitSuggestionDraft(draft), /HTTP 500/);
    assert.equal(relationshipEngine.list(BOARD).length, 0, "failed save must not leave a row in memory");
  } finally {
    stub.restore();
  }
});

test("suggestRelationships (AI tool path) keeps best-effort persistence", async () => {
  resetBoard();
  const stub = stubFetch(500);
  try {
    const created = await relationshipEngine.suggestRelationships(BOARD, elements, ["obj-a"]);
    assert.equal(created.length, 1, "AI path returns the row even when the POST fails");
    assert.equal(stub.calls.length, 1);
  } finally {
    stub.restore();
  }
});
