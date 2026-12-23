import { test, expect } from '@playwright/test';
import {
  createDisposableBoard, deleteDisposableBoard, preparePage, documentCard, getStoredElements,
} from './helpers';

test.setTimeout(120000);

async function chooseMode(page: any, label: string) {
  const card = page.locator('foreignObject').first();
  await card.getByTitle('Document options').click();
  await page.locator('.foundry-menu button').filter({ hasText: label }).first().click();
  await page.waitForTimeout(400);
}

test('document display modes retain independent dimensions and survive reload', async ({ page }) => {
  const boardId = await createDisposableBoard('Phase 11 disposable document modes', [
    documentCard('doc-modes', -150, -100, 'compact', { displaySizes: { expanded: { width: 500, height: 400 } } }),
  ]);
  try {
    await preparePage(page, boardId);
    await page.locator('foreignObject').first().waitFor({ state: 'visible' });
    await chooseMode(page, 'Expanded');
    let elements = await getStoredElements(boardId);
    expect(elements[0].documentDisplayMode).toBe('expanded');
    expect(elements[0].width).toBe(500);
    expect(elements[0].height).toBe(400);
    await chooseMode(page, 'Compact');
    elements = await getStoredElements(boardId);
    expect(elements[0].documentDisplayMode).toBe('compact');
    expect(elements[0].width).toBe(300);
    await chooseMode(page, 'Expanded');
    elements = await getStoredElements(boardId);
    expect(elements[0].width).toBe(500);
    await page.reload({ waitUntil: 'networkidle' });
    await preparePage(page, boardId);
    elements = await getStoredElements(boardId);
    expect(elements[0].documentDisplayMode).toBe('expanded');
    expect(elements[0].displaySizes.compact).toEqual({ width: 300, height: 190 });
  } finally {
    await deleteDisposableBoard(boardId);
  }
});

test('document card duplication preserves its source reference', async ({ page }) => {
  const boardId = await createDisposableBoard('Phase 11 disposable document duplicate', [
    documentCard('doc-duplicate', -150, -100),
  ]);
  try {
    await preparePage(page, boardId);
    const card = page.locator('foreignObject').first();
    await card.getByTitle('Document options').click();
    await page.locator('.foundry-menu button').filter({ hasText: 'Duplicate' }).first().click();
    await page.waitForTimeout(500);
    const elements = await getStoredElements(boardId);
    const cards = elements.filter((element) => element.type === 'document-card');
    expect(cards.length).toBe(2);
    expect(cards.every((card) => card.slateDocument?.documentId === 'disposable-doc-duplicate')).toBe(true);
  } finally {
    await deleteDisposableBoard(boardId);
  }
});
