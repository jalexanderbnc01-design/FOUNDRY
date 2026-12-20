import { test, expect } from '@playwright/test';
import {
  createDisposableBoard, deleteDisposableBoard, preparePage, openProperties, openLibrary,
  rect, overlaps, shape,
} from './helpers';

async function setupCombined(page: any, boardId: string, viewport = { width: 1440, height: 900 }) {
  await preparePage(page, boardId, viewport);
  const card = page.locator('foreignObject').first();
  await card.waitFor({ state: 'visible' });
  if (!await page.locator('#canvas-property-bar').isVisible().catch(() => false)) {
    await card.click({ position: { x: 80, y: 50 } });
  }
  await openLibrary(page);
  await openProperties(page);
  await page.waitForTimeout(1200);
}

async function assertCombinedClear(page: any) {
  const ids = [
    '#slate-notes-library-panel', '#right-properties-panel', '#canvas-property-bar',
    '#ai-selection-toolbar', '#canvas-bottom-dock', '#main-canvas-toolbar',
  ];
  const rectangles = Object.fromEntries(await Promise.all(ids.map(async (id) => [id, await rect(page, id)])));
  const pairs = [
    ['#slate-notes-library-panel', '#right-properties-panel'],
    ['#slate-notes-library-panel', '#canvas-property-bar'],
    ['#slate-notes-library-panel', '#ai-selection-toolbar'],
    ['#slate-notes-library-panel', '#canvas-bottom-dock'],
    ['#canvas-property-bar', '#ai-selection-toolbar'],
    ['#canvas-property-bar', '#canvas-bottom-dock'],
    ['#ai-selection-toolbar', '#canvas-bottom-dock'],
    ['#main-canvas-toolbar', '#canvas-bottom-dock'],
  ] as const;
  for (const [a, b] of pairs) {
    expect(overlaps(rectangles[a], rectangles[b]), `${a} must not overlap ${b}: ${JSON.stringify(rectangles)}`).toBe(false);
  }
  for (const id of ids) {
    const box = rectangles[id];
    if (!box) continue;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(1440 + 1);
    expect(box.y + box.height).toBeLessThanOrEqual(900 + 1);
  }
  return rectangles;
}

test('combined panels and contextual controls remain accessible', async ({ page }) => {
  const boardId = await createDisposableBoard('Phase 11 disposable combined panels', [shape('phase11-card', -100, -60)]);
  try {
    await setupCombined(page, boardId);
    const rectangles = await assertCombinedClear(page);
    await page.screenshot({ path: test.info().outputPath('combined-panels.png'), fullPage: true });
    console.log('PHASE11_COMBINED_RECTS ' + JSON.stringify(rectangles));
  } finally {
    await deleteDisposableBoard(boardId);
  }
});

test('manual floating-panel overlap is preserved after reload', async ({ page }) => {
  const boardId = await createDisposableBoard('Phase 11 disposable manual panel overlap', [shape('manual-panel-card', -100, -60)]);
  try {
    await preparePage(page, boardId);
    await openLibrary(page);
    await openProperties(page);
    const panel = page.locator('#slate-notes-library-panel');
    const titlebar = panel.locator('.cursor-grab').first();
    const titleBox = await titlebar.boundingBox();
    if (!titleBox) throw new Error('Library titlebar not found');
    await page.mouse.move(titleBox.x + 40, titleBox.y + 15);
    await page.mouse.down();
    await page.mouse.move(titleBox.x + 390, titleBox.y + 35, { steps: 10 });
    await page.mouse.up();
    await page.waitForTimeout(400);
    const moved = await rect(page, '#slate-notes-library-panel');
    const properties = await rect(page, '#right-properties-panel');
    expect(overlaps(moved, properties)).toBe(true);
    await page.reload({ waitUntil: 'networkidle' });
    await preparePage(page, boardId);
    await openLibrary(page);
    await openProperties(page);
    await page.waitForTimeout(400);
    const restored = await rect(page, '#slate-notes-library-panel');
    expect(Math.abs(restored!.x - moved!.x)).toBeLessThanOrEqual(2);
    expect(Math.abs(restored!.y - moved!.y)).toBeLessThanOrEqual(2);
  } finally {
    await deleteDisposableBoard(boardId);
  }
});

test('combined panels remain clear at compact window sizes', async ({ page }) => {
  const boardId = await createDisposableBoard('Phase 11 disposable compact panels', [shape('phase11-compact-card', -100, -60)]);
  try {
    for (const viewport of [{ width: 1280, height: 720 }, { width: 1024, height: 768 }]) {
      await setupCombined(page, boardId, viewport);
      const rectangles = await assertCombinedClear(page);
      const status = rectangles['#canvas-bottom-dock'];
      const toolbar = rectangles['#main-canvas-toolbar'];
      expect(toolbar && status && toolbar.y + toolbar.height <= status.y).toBe(true);
      console.log(`PHASE11_COMPACT_RECTS ${viewport.width}x${viewport.height} ` + JSON.stringify(rectangles));
      await page.screenshot({ path: test.info().outputPath(`combined-panels-${viewport.width}.png`), fullPage: true });
    }
  } finally {
    await deleteDisposableBoard(boardId);
  }
});
