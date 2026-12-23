import { test, expect } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { BASE, createDisposableBoard, deleteDisposableBoard, preparePage, shape, getStoredElements } from './helpers';

test('element movement restores exact coordinates after reload', async ({ page }) => {
  const boardId = await createDisposableBoard('Phase 11 disposable layout persistence', [shape('layout-card', -100, -60)]);
  try {
    await preparePage(page, boardId);
    const card = page.locator('foreignObject[x="-100"][y="-60"]');
    const handle = await card.elementHandle();
    const box = await handle?.boundingBox();
    if (!handle || !box) throw new Error('Card not found');
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 75, box.y + box.height / 2 + 45, { steps: 12 });
    await page.mouse.up();
    await page.waitForTimeout(600);
    const movedX = await handle.getAttribute('x');
    const movedY = await handle.getAttribute('y');
    await page.reload({ waitUntil: 'networkidle' });
    await preparePage(page, boardId);
    const restored = page.locator(`foreignObject[x="${movedX}"][y="${movedY}"]`);
    await restored.waitFor({ state: 'visible' });
    const elements = await getStoredElements(boardId);
    expect(elements.find((element) => element.id === 'layout-card')?.x).toBe(Number(movedX));
  } finally {
    await deleteDisposableBoard(boardId);
  }
});

test('checkpoint restore and Save As preserve independent board data', async () => {
  // Unique operation IDs per run: the server checks operation IDs across boards.
  const OP_FIRST = `first-${randomUUID()}`;
  const OP_SECOND = `second-${randomUUID()}`;
  const boardId = await createDisposableBoard('Phase 11 disposable checkpoints', [shape('checkpoint-card', 100, 100)]);
  let copyId = '';
  try {
    const current = await (await fetch(`${BASE}/api/board?boardId=${boardId}`)).json();
    const original = current.elements[0];
    const save = async (x: number, operationId: string) => fetch(`${BASE}/api/boards/${boardId}/save`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operationId, baseRevision: current.revision + (operationId === OP_SECOND ? 1 : 0), elements: [{ ...original, x }] }),
    });
    expect((await save(250, OP_FIRST)).ok).toBe(true);
    const checkpointResponse = await fetch(`${BASE}/api/boards/${boardId}/checkpoints`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Phase 11 checkpoint' }),
    });
    const checkpoint = await checkpointResponse.json();
    const checkpointId = checkpoint.checkpoint?.checkpointId;
    expect(checkpointId).toBeTruthy();
    const second = await (await fetch(`${BASE}/api/board?boardId=${boardId}`)).json();
    const secondSave = await fetch(`${BASE}/api/boards/${boardId}/save`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operationId: OP_SECOND, baseRevision: second.revision, elements: [{ ...original, x: 400 }] }),
    });
    expect(secondSave.ok).toBe(true);
    const restored = await fetch(`${BASE}/api/boards/${boardId}/checkpoints/${checkpointId}/restore`, { method: 'POST' });
    expect(restored.ok).toBe(true);
    expect((await getStoredElements(boardId))[0].x).toBe(250);
    const savedAs = await fetch(`${BASE}/api/boards/${boardId}/checkpoints/${checkpointId}/save-as`, { method: 'POST' });
    const savedAsData = await savedAs.json();
    copyId = savedAsData.board?.id;
    expect(copyId).toBeTruthy();
    expect((await getStoredElements(copyId))[0].x).toBe(250);
    expect((await getStoredElements(copyId))[0].id).not.toBe(original.id);
  } finally {
    if (copyId) await deleteDisposableBoard(copyId);
    await deleteDisposableBoard(boardId);
  }
});

test('Ctrl+S creates a confirmed manual checkpoint', async ({ page }) => {
  const boardId = await createDisposableBoard('Phase 11 disposable manual save', [shape('manual-save-card', 0, 0)]);
  try {
    await preparePage(page, boardId);
    const before = await (await fetch(`${BASE}/api/boards/${boardId}/checkpoints`)).json();
    await page.keyboard.press('Control+s');
    await page.waitForTimeout(700);
    const after = await (await fetch(`${BASE}/api/boards/${boardId}/checkpoints`)).json();
    expect(after.checkpoints.length).toBeGreaterThan(before.checkpoints.length);
  } finally {
    await deleteDisposableBoard(boardId);
  }
});

test('recovery draft restores safely and rejects a stale base revision', async () => {
  const boardId = await createDisposableBoard('Phase 11 disposable recovery conflict', [shape('recovery-card', 100, 100)]);
  try {
    const current = await (await fetch(`${BASE}/api/board?boardId=${boardId}`)).json();
    const draftResponse = await fetch(`${BASE}/api/boards/${boardId}/recovery-drafts`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: 'phase11-test', baseRevision: current.revision, revision: current.revision,
        elements: [{ ...current.elements[0], x: 600 }], pendingOperations: [{ id: 'phase11-pending' }],
      }),
    });
    const draft = await draftResponse.json();
    const draftId = draft.draft?.draftId;
    expect(draftId).toBeTruthy();
    const recovered = await fetch(`${BASE}/api/boards/${boardId}/recovery-drafts/${draftId}/recover`, { method: 'POST' });
    expect(recovered.ok).toBe(true);
    expect((await getStoredElements(boardId))[0].x).toBe(600);
    const newer = await (await fetch(`${BASE}/api/board?boardId=${boardId}`)).json();
    const staleResponse = await fetch(`${BASE}/api/boards/${boardId}/recovery-drafts`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: 'phase11-test', baseRevision: Math.max(0, newer.revision - 1), revision: newer.revision,
        elements: [{ ...current.elements[0], x: 700 }], pendingOperations: [],
      }),
    });
    const stale = await staleResponse.json();
    const staleId = stale.draft?.draftId;
    const conflict = await fetch(`${BASE}/api/boards/${boardId}/recovery-drafts/${staleId}/recover`, { method: 'POST' });
    expect(conflict.status).toBe(409);
    expect((await getStoredElements(boardId))[0].x).toBe(600);
  } finally {
    await deleteDisposableBoard(boardId);
  }
});
