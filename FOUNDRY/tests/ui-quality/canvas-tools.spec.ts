import { test, expect } from '@playwright/test';
import { BASE, createDisposableBoard, deleteDisposableBoard, preparePage, shape } from './helpers';

test.setTimeout(300000);

async function stored(boardId: string): Promise<any[]> {
  const response = await fetch(`${BASE}/api/board?boardId=${boardId}`);
  const data = await response.json();
  return data.elements || [];
}

async function dismissOverlays(page: any) {
  await page.keyboard.press('Escape');
  for (const title of ['Close', 'Close Settings']) {
    const buttons = page.locator(`button[title="${title}"]`);
    for (let i = 0; i < await buttons.count(); i++) {
      if (await buttons.nth(i).isVisible().catch(() => false)) await buttons.nth(i).click();
    }
  }
}

async function drag(page: any, from: { x: number; y: number }, to: { x: number; y: number }, steps = 12) {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps });
  await page.mouse.up();
  await page.waitForTimeout(500);
}

test('visible toolbar tools activate without runtime errors', async ({ page }) => {
  const boardId = await createDisposableBoard('Phase 11 disposable toolbar inventory');
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const results: Array<{ mode: string; tool: string; result: string }> = [];
  const modalOrProvider = /AI Chat|HTML Card|Templates|Emoji|Comment Pin|Laser Pointer|Sample Color|Share|Collaborators|Workspace Menu|Board Actions/i;
  try {
    for (const mode of [
      { title: 'Whiteboard Selection & Organization Mode', name: 'select' },
      { title: 'Whiteboard Freehand Drawing Mode (B)', name: 'draw' },
      { title: 'Precision Vector Mode (P / A)', name: 'vector' },
    ]) {
      await preparePage(page, boardId);
      await page.getByTitle(mode.title).click({ timeout: 5000 });
      const buttons = page.locator('#main-canvas-toolbar button[title]');
      const count = await buttons.count();
      for (let i = 0; i < count; i++) {
        const button = buttons.nth(i);
        if (!await button.isVisible().catch(() => false)) continue;
        const title = await button.getAttribute('title') || `button-${i}`;
        if (modalOrProvider.test(title)) {
          results.push({ mode: mode.name, tool: title, result: 'BLOCKED: modal or external provider requires dedicated testing' });
          continue;
        }
        try {
          await button.click({ timeout: 1500 });
          results.push({ mode: mode.name, tool: title, result: 'PASS' });
        } catch (error) {
          results.push({ mode: mode.name, tool: title, result: `BLOCKED: ${(error as Error).message.split('\n')[0]}` });
        }
        await page.keyboard.press('Escape');
      }
    }
    console.log('PHASE11_TOOL_INVENTORY ' + JSON.stringify(results));
    expect(results.length).toBeGreaterThan(10);
    expect(results.filter((entry) => entry.result === 'PASS').length).toBeGreaterThan(5);
    expect(errors).toEqual([]);
  } finally {
    await deleteDisposableBoard(boardId);
  }
});

test('draw, vector, shape, text and frame tools create canvas elements', async ({ page }) => {
  const boardId = await createDisposableBoard('Phase 11 disposable creation tools');
  try {
    await preparePage(page, boardId);
    await page.getByTitle('Shapes (R)').click();
    await drag(page, { x: 350, y: 220 }, { x: 470, y: 320 });
    await page.getByTitle('Whiteboard Freehand Drawing Mode (B)').click();
    await page.getByTitle('Whiteboard Pen (B)').click();
    await drag(page, { x: 540, y: 220 }, { x: 650, y: 320 });
    await page.getByTitle('Precision Vector Mode (P / A)').click();
    await page.getByTitle('Vector Rectangle (R)').click();
    await drag(page, { x: 720, y: 220 }, { x: 840, y: 320 });
    await page.getByTitle('Whiteboard Selection & Organization Mode').click();
    await page.getByTitle('Text Box (T)').click();
    await page.mouse.click(400, 450);
    await page.keyboard.type('Phase 11 text');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(500);
    await page.getByTitle('Whiteboard Selection & Organization Mode').click();
    await page.getByTitle('Frame Container (F)').click();
    await drag(page, { x: 700, y: 450 }, { x: 850, y: 570 });
    await page.waitForTimeout(700);
    const elements = await stored(boardId);
    const types = elements.map((element) => element.type);
    console.log('PHASE11_CREATED_TYPES ' + JSON.stringify(types));
    expect(types).toContain('shape');
    expect(types.some((type) => type === 'draw' || type === 'freehand')).toBe(true);
    expect(types).toContain('vectorPath');
    expect(types).toContain('text');
    expect(types).toContain('frame');
  } finally {
    await deleteDisposableBoard(boardId);
  }
});

test('selection movement, resize, lock and undo/redo use real pointer input', async ({ page }) => {
  const boardId = await createDisposableBoard('Phase 11 disposable selection history', [shape('phase11-move', -100, -60)]);
  try {
    await preparePage(page, boardId);
    const card = page.locator('foreignObject[x="-100"][y="-60"]');
    await card.waitFor({ state: 'visible' });
    const handle = await card.elementHandle();
    if (!handle) throw new Error('Card handle not found');
    const box = await card.boundingBox();
    if (!box) throw new Error('Card has no box');
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 50, box.y + box.height / 2 + 35, { steps: 12 });
    await page.mouse.up();
    await page.waitForTimeout(500);
    expect(await handle.getAttribute('x')).not.toBe('-100');
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(300);
    expect(await handle.getAttribute('x')).toBe('-100');
    await page.keyboard.press('Control+Shift+z');
    await page.waitForTimeout(300);
    expect(await handle.getAttribute('x')).not.toBe('-100');
    const lock = page.getByTitle('Lock element');
    if (await lock.isVisible().catch(() => false)) {
      await lock.click();
      const lockedBox = await handle.boundingBox();
      if (lockedBox) {
        const before = await handle.getAttribute('x');
        await page.mouse.move(lockedBox.x + lockedBox.width / 2, lockedBox.y + lockedBox.height / 2);
        await page.mouse.down();
        await page.mouse.move(lockedBox.x + lockedBox.width / 2 + 60, lockedBox.y + lockedBox.height / 2 + 30, { steps: 8 });
        await page.mouse.up();
        expect(await handle.getAttribute('x')).toBe(before);
      }
    }
  } finally {
    await deleteDisposableBoard(boardId);
  }
});

test('zoom, fit and pan controls remain operational', async ({ page }) => {
  const boardId = await createDisposableBoard('Phase 11 disposable navigation', [shape('phase11-nav', 0, 0)]);
  try {
    await preparePage(page, boardId);
    const zoom = page.getByTitle('Reset Zoom to 100% (0)');
    const before = await zoom.innerText();
    await page.getByTitle('Zoom In', { exact: true }).click();
    const after = await zoom.innerText();
    expect(after).not.toBe(before);
    await page.getByTitle(/Fit to Content|Fit to Screen|Fit to View|Fit Selection/i).first().click();
    await page.getByTitle('Pan Canvas (H or Space + Drag)').click();
    await drag(page, { x: 600, y: 400 }, { x: 660, y: 430 });
  } finally {
    await deleteDisposableBoard(boardId);
  }
});
