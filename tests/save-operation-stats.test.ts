/**
 * Save-operation statistics: only receipts still in flight count as pending.
 * Uses a temporary store; no live data is read or written.
 * Run: npx tsx --test tests/save-operation-stats.test.ts
 */
import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "fs";
import os from "os";
import path from "path";
import { SqliteBoardStore } from "../src/server/persistence/SqliteBoardStore";

test("pending counts only in-flight receipts; failed and conflict are counted as failures", async () => {
  const temp = mkdtempSync(path.join(os.tmpdir(), "foundry-save-stats-"));
  const store = new SqliteBoardStore(path.join(temp, "whiteboard.sqlite"));
  try {
    await store.initialize();
    const now = Date.now();
    await store.createBoard({ id: "stats-board", title: "Synthetic stats board", created_at: now, updated_at: now, schema_version: 3 } as any);

    // In flight: one processing receipt.
    await store.beginSaveOperation({ operationId: "op-processing", boardId: "stats-board", kind: "replace", baseRevision: 0 });

    // Confirmed: begin then complete.
    await store.beginSaveOperation({ operationId: "op-confirmed", boardId: "stats-board", kind: "replace", baseRevision: 0 });
    await store.completeSaveOperation("op-confirmed", "confirmed", 1, null);

    // Failed and conflict: rejected saves, not pending.
    await store.beginSaveOperation({ operationId: "op-failed", boardId: "stats-board", kind: "replace", baseRevision: 0 });
    await store.completeSaveOperation("op-failed", "failed", 0, "Synthetic failure");
    await store.beginSaveOperation({ operationId: "op-conflict", boardId: "stats-board", kind: "replace", baseRevision: 0 });
    await store.completeSaveOperation("op-conflict", "conflict", 0, "STALE_BOARD_REVISION");

    const stats = await store.getSaveOperationStats("stats-board");
    assert.equal(stats.pendingOperations, 1, "only the processing receipt is pending");
    assert.equal(stats.failedOperations, 2, "failed and conflict receipts are failures");
    assert.equal(stats.lastAcknowledgment !== null, true, "the confirmed receipt is acknowledged");
  } finally {
    await store.close();
    rmSync(temp, { recursive: true, force: true });
  }
});

test("a board with only failed and conflict receipts has no pending saves", async () => {
  const temp = mkdtempSync(path.join(os.tmpdir(), "foundry-save-stats-"));
  const store = new SqliteBoardStore(path.join(temp, "whiteboard.sqlite"));
  try {
    await store.initialize();
    const now = Date.now();
    await store.createBoard({ id: "stale-board", title: "Synthetic stale board", created_at: now, updated_at: now, schema_version: 3 } as any);
    for (let i = 0; i < 3; i++) {
      await store.beginSaveOperation({ operationId: `op-stale-${i}`, boardId: "stale-board", kind: "replace", baseRevision: 0 });
      await store.completeSaveOperation(`op-stale-${i}`, "conflict", 0, "STALE_BOARD_REVISION");
    }
    const stats = await store.getSaveOperationStats("stale-board");
    assert.equal(stats.pendingOperations, 0);
    assert.equal(stats.failedOperations, 3);
  } finally {
    await store.close();
    rmSync(temp, { recursive: true, force: true });
  }
});
