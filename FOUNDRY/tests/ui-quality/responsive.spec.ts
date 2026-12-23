import { test, expect } from '@playwright/test';
import { createDisposableBoard, deleteDisposableBoard, preparePage, openProperties, openLibrary, rect, overlaps, shape } from './helpers';

test.setTimeout(300000);

test('responsive chrome remains accessible at representative sizes and zoom levels', async ({ page }) => {
  const boardId = await createDisposableBoard('Phase 11 disposable responsive chrome', [shape('responsive-card', -100, -60)]);
  page.setDefaultTimeout(10000);
  try {
    await preparePage(page, boardId);
    for (const viewport of [
      { width: 1920, height: 1080, zooms: [0.25, 0.5, 1, 1.5, 2] },
      { width: 1440, height: 900, zooms: [0.25, 0.5, 1, 1.5, 2] },
      { width: 1280, height: 720, zooms: [0.5, 1, 1.5] },
      { width: 1024, height: 768, zooms: [0.5, 1, 1.5] },
    ]) {
      for (const zoom of viewport.zooms) {
        await page.setViewportSize({ width: viewport.width, height: viewport.height });
        await page.evaluate(({ boardId, zoom }) => {
          localStorage.setItem(`foundry.viewport.${boardId}`, JSON.stringify({ x: 200, y: 150, zoom }));
        }, { boardId, zoom });
        await preparePage(page, boardId, { width: viewport.width, height: viewport.height });
        await openProperties(page);
        await openLibrary(page);
        await page.waitForTimeout(500);
        console.log(`PHASE11_RESPONSIVE_STEP ${viewport.width}x${viewport.height} zoom=${zoom}`);
        const toolbar = await rect(page, '#main-canvas-toolbar');
        const status = await rect(page, '#canvas-bottom-dock');
        const properties = await rect(page, '#right-properties-panel');
        const library = await rect(page, '#slate-notes-library-panel');
        expect(toolbar).toBeTruthy();
        expect(status).toBeTruthy();
        expect(overlaps(toolbar, status)).toBe(false);
        expect(overlaps(properties, library)).toBe(false);
        for (const box of [toolbar, status, properties, library]) {
          expect(box!.x).toBeGreaterThanOrEqual(0);
          expect(box!.y).toBeGreaterThanOrEqual(0);
          expect(box!.x + box!.width).toBeLessThanOrEqual(viewport.width + 1);
          expect(box!.y + box!.height).toBeLessThanOrEqual(viewport.height + 1);
        }
        await page.screenshot({ path: test.info().outputPath(`responsive-${viewport.width}-${String(zoom).replace('.', '_')}.png`), fullPage: true });
      }
    }
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.getByTitle('More settings and tools').click();
    const menu = page.getByText('Properties Panel', { exact: true });
    await menu.waitFor({ state: 'visible' });
    const menuRect = await menu.boundingBox();
    expect(menuRect!.x).toBeGreaterThanOrEqual(0);
    expect(menuRect!.y).toBeGreaterThanOrEqual(0);
    expect(menuRect!.x + menuRect!.width).toBeLessThanOrEqual(1025);
    expect(menuRect!.y + menuRect!.height).toBeLessThanOrEqual(769);
  } finally {
    await deleteDisposableBoard(boardId);
  }
});
