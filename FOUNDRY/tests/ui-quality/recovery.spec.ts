import { test, expect } from '@playwright/test';
import { createDisposableBoard, deleteDisposableBoard, preparePage, shape, getStoredElements } from './helpers';

test.setTimeout(120000);

test('offline committed work is preserved through reconnect and recovery handling', async ({ page }) => {
  const boardId = await createDisposableBoard('Phase 11 disposable offline recovery', [shape('offline-card', -100, -60)]);
  page.setDefaultTimeout(10000);
  const pageErrors: string[] = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  try {
    await preparePage(page, boardId);
    const card = page.locator('foreignObject[x="-100"][y="-60"]');
    const handle = await card.elementHandle();
    const box = await handle?.boundingBox();
    if (!handle || !box) throw new Error('Card not found');
    await page.context().setOffline(true);
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 70, box.y + box.height / 2 + 35, { steps: 10 });
    await page.mouse.up();
    const offlineX = await handle.getAttribute('x');
    await page.waitForFunction((id) => {
      try {
        const drafts = JSON.parse(localStorage.getItem('foundry.recovery-drafts.v1') || '[]');
        return drafts.some((draft: any) => draft.boardId === id);
      } catch { return false; }
    }, boardId, { timeout: 20000 }).catch(() => undefined);
    const localDrafts = await page.evaluate(() => JSON.parse(localStorage.getItem('foundry.recovery-drafts.v1') || '[]'));
    console.log('PHASE11_OFFLINE_DRAFTS ' + JSON.stringify(localDrafts));
    expect(localDrafts.length).toBeGreaterThan(0);
    expect(localDrafts[0].elements.some((element: any) => String(element.x) === offlineX)).toBe(true);
    await page.context().setOffline(false);
    await page.reload({ waitUntil: 'networkidle' });
    await preparePage(page, boardId);
    await page.locator('button[title^="Save state:"]').click();
    await page.getByRole('button', { name: 'Recovery', exact: true }).click();
    await page.getByText(/Recovery draft ·/).waitFor({ state: 'visible' });
    await page.getByRole('button', { name: 'Recover', exact: true }).click();
    await page.waitForTimeout(800);
    const elements = await getStoredElements(boardId);
    const remainingDrafts = await page.evaluate(() => JSON.parse(localStorage.getItem('foundry.recovery-drafts.v1') || '[]'));
    console.log('PHASE11_RECOVERY_FINAL ' + JSON.stringify({ elements, remainingDrafts, pageErrors }));
    expect(String(elements.find((element) => element.id === 'offline-card')?.x)).toBe(offlineX);
    expect(pageErrors).toEqual([]);
  } finally {
    await page.context().setOffline(false).catch(() => undefined);
    await page.evaluate(() => localStorage.removeItem('foundry.recovery-drafts.v1')).catch(() => undefined);
    await deleteDisposableBoard(boardId);
  }
});
