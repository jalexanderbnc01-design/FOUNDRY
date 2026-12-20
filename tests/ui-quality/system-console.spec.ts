import { test, expect } from '@playwright/test';
import { createDisposableBoard, deleteDisposableBoard, preparePage } from './helpers';

test('System Console toolbar toggle and dedicated drag handle work', async ({ page }) => {
  const boardId = await createDisposableBoard('Phase 11 disposable system console');
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  try {
    await preparePage(page, boardId);
    const toggle = page.locator('#system-console-toolbar-button');
    const host = page.locator('[data-foundry-education-controller]');
    if (await toggle.getAttribute('aria-pressed') === 'true') await toggle.click();
    await toggle.click();
    await host.waitFor({ state: 'visible', timeout: 10000 });
    expect(await toggle.getAttribute('aria-pressed')).toBe('true');
    const panel = host.locator('.controller').first();
    const handle = panel.locator('.draghandle').first();
    await handle.waitFor({ state: 'visible' });
    const before = await panel.boundingBox();
    const handleBox = await handle.boundingBox();
    if (!before || !handleBox) throw new Error('Console geometry not available');
    await page.mouse.move(handleBox.x + handleBox.width / 2, handleBox.y + handleBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(handleBox.x + handleBox.width / 2 + 90, handleBox.y + handleBox.height / 2 + 45, { steps: 12 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    const after = await panel.boundingBox();
    expect(after?.x).not.toBe(before.x);
    expect(after?.y).not.toBe(before.y);
    await toggle.click();
    expect(await toggle.getAttribute('aria-pressed')).toBe('false');
    expect(errors).toEqual([]);
  } finally {
    await deleteDisposableBoard(boardId);
  }
});
