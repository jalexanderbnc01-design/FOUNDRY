import { test, expect } from '@playwright/test';
import { createDisposableBoard, deleteDisposableBoard, preparePage, openLibrary, getStoredElements } from './helpers';

test.setTimeout(120000);

test('Slate Notes Library provider tabs, search and URL insertion work', async ({ page }) => {
  const boardId = await createDisposableBoard('Phase 11 disposable library');
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  try {
    await preparePage(page, boardId);
    await openLibrary(page);
    const panel = page.locator('#slate-notes-library-panel');
    const search = panel.getByPlaceholder('Search Slate Notes library…');
    await search.fill('disposable');
    await page.waitForTimeout(500);
    for (const name of ['Slate Notes', 'Notion', 'Obsidian', 'Google Docs', 'All']) {
      await panel.getByRole('button', { name: new RegExp(name, 'i') }).first().click();
    }
    const url = panel.getByPlaceholder('Paste Notion / Google Docs URL…');
    await url.fill('https://docs.google.com/document/d/phase11-disposable/edit');
    await panel.getByRole('button', { name: 'Add', exact: true }).click();
    await page.waitForTimeout(800);
    const elements = await getStoredElements(boardId);
    console.log('PHASE11_LIBRARY_INSERT ' + JSON.stringify(elements.map((element) => ({ type: element.type, documentId: element.documentId }))));
    expect(elements.some((element) => element.type === 'document-card')).toBe(true);
    expect(errors).toEqual([]);
  } finally {
    await deleteDisposableBoard(boardId);
  }
});
