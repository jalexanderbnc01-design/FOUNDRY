import type { Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';

export const BASE = 'http://localhost:3210';

export type Rect = { x: number; y: number; width: number; height: number };

export async function createDisposableBoard(title: string, elements: any[] = []): Promise<string> {
  // Each call owns its board: a unique title suffix, and a fresh UUID for the setup operation.
  const uniqueTitle = `${title} [${randomUUID()}]`;
  const response = await fetch(`${BASE}/api/boards`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: uniqueTitle, template: 'blank' }),
  });
  const created = await response.json();
  const boardId = created.board?.id as string | undefined;
  if (!boardId) throw new Error(`Could not create disposable board: ${JSON.stringify(created)}`);
  if (elements.length > 0) {
    const save = await fetch(`${BASE}/api/boards/${boardId}/save`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ operationId: `ui-quality-${randomUUID()}`, baseRevision: 0, elements }),
    });
    if (!save.ok) throw new Error(`Board setup failed: ${save.status} ${await save.text()}`);
  }
  return boardId;
}

export async function getStoredElements(boardId: string): Promise<any[]> {
  const response = await fetch(`${BASE}/api/board?boardId=${boardId}`);
  return (await response.json()).elements || [];
}

export async function deleteDisposableBoard(boardId: string): Promise<void> {
  if (boardId) await fetch(`${BASE}/api/boards/${boardId}`, { method: 'DELETE' }).catch(() => undefined);
}

export async function preparePage(page: Page, boardId: string, viewport = { width: 1440, height: 900 }): Promise<void> {
  await page.setViewportSize(viewport);
  // 'networkidle' never settles when the public CDNs (fonts/Tailwind) are slow, so wait for the app itself.
  await page.goto(`${BASE}/?boardId=${boardId}`, { waitUntil: 'domcontentloaded' });
  await page.locator('#infinite-canvas-viewport').waitFor({ state: 'visible', timeout: 60000 }).catch(() => undefined);
  await page.waitForTimeout(2500);
  const guest = page.getByRole('button', { name: /Continue as Guest/i });
  if (await guest.isVisible().catch(() => false)) await guest.click();
  await page.keyboard.press('Escape');
  const consoleToggle = page.locator('#system-console-toolbar-button');
  if (await consoleToggle.getAttribute('aria-pressed') === 'true') await consoleToggle.click();
  await page.locator('#infinite-canvas-viewport').waitFor({ state: 'visible' });
  await page.waitForTimeout(250);
}

export async function openProperties(page: Page): Promise<void> {
  if (await page.locator('#right-properties-panel').isVisible().catch(() => false)) return;
  await page.getByTitle('More settings and tools').click();
  await page.getByText('Properties Panel', { exact: true }).click();
  await page.locator('#right-properties-panel').waitFor({ state: 'visible' });
}

export async function openLibrary(page: Page): Promise<void> {
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('foundry:open-slate-library')));
  await page.locator('#slate-notes-library-panel').waitFor({ state: 'visible' });
}

export async function rect(page: Page, selector: string): Promise<Rect | null> {
  return page.locator(selector).evaluate((element) => {
    const rect = element.getBoundingClientRect();
    return { x: rect.x, y: rect.y, width: rect.width, height: rect.height };
  }).catch(() => null);
}

export function overlaps(a: Rect | null, b: Rect | null): boolean {
  if (!a || !b) return false;
  const width = Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x));
  const height = Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));
  return width > 1 && height > 1;
}

export function documentCard(id: string, x: number, y: number, mode = 'compact', overrides: Record<string, any> = {}): any {
  return {
    id, type: 'document-card', x, y, width: mode === 'expanded' ? 650 : mode === 'preview' ? 340 : 300,
    height: mode === 'expanded' ? 700 : mode === 'preview' ? 240 : 190,
    zIndex: 1, title: `Disposable document ${id}`,
    documentId: `disposable-${id}`,
    slateDocument: { documentId: `disposable-${id}`, provider: 'slate-notes', title: `Disposable document ${id}` },
    documentDisplayMode: mode,
    ...overrides,
  };
}

export function shape(id: string, x: number, y: number, title = id): any {
  return {
    id, type: 'shape', shapeType: 'rect', x, y, width: 160, height: 100,
    zIndex: 1, title, fillColor: '#292C30', strokeColor: '#BCE5F8',
  };
}
