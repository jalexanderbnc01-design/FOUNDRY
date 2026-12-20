import { test, expect } from '@playwright/test';
import { BASE, createDisposableBoard, deleteDisposableBoard, preparePage, shape, documentCard, getStoredElements } from './helpers';

const MINUTES = Number(process.env.FOUNDRY_STABILITY_MINUTES || 30);
const DURATION = MINUTES * 60_000;
test.setTimeout((MINUTES + 3) * 60_000);

function link(id: string, a: string, b: string): any {
  return {
    id, type: 'connector', x: 0, y: 0, width: 1, height: 1, zIndex: 1000,
    startBinding: { elementId: a, anchor: 'auto' }, endBinding: { elementId: b, anchor: 'auto' },
    lineStyle: 'orthogonal', routing: 'avoid', strokeColor: '#BCE5F8', strokeWidth: 2,
  };
}

test(`extended editing stability — ${MINUTES} minutes`, async ({ page }) => {
  const elements = [
    ...Array.from({ length: 8 }, (_, index) => shape(`stability-${index}`, (index % 4) * 190 - 350, Math.floor(index / 4) * 150 - 100)),
    documentCard('stability-doc', 450, -100, 'compact'),
    link('stability-link-0', 'stability-0', 'stability-1'),
    link('stability-link-1', 'stability-2', 'stability-3'),
  ];
  const boardId = await createDisposableBoard('Phase 11 disposable extended stability', elements);
  const otherBoardId = await createDisposableBoard('Phase 11 disposable extended stability other board', [shape('other-card', 0, 0)]);
  const errors: string[] = [];
  const consoleErrors: string[] = [];
  const samples: any[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(`${message.text()} @ ${message.location().url || 'unknown'}`);
  });
  page.on('response', (response) => {
    if (response.status() >= 500) consoleErrors.push(`HTTP ${response.status()} ${response.url()}`);
  });
  try {
    await preparePage(page, boardId);
    await page.evaluate(() => {
      const w = window as any;
      w.__stability = { active: true, frames: [], last: performance.now() };
      const tick = (now: number) => {
        if (!w.__stability.active) return;
        w.__stability.frames.push(now - w.__stability.last);
        w.__stability.last = now;
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
    const started = Date.now();
    let iteration = 0;
    let switched = false;
    while (Date.now() - started < DURATION) {
      iteration += 1;
      const card = page.locator('foreignObject').first();
      const handle = await card.elementHandle();
      const box = await handle?.boundingBox();
      if (handle && box && box.width > 0) {
        const dx = iteration % 2 === 0 ? 12 : -12;
        const dy = iteration % 3 === 0 ? 8 : -8;
        await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await page.mouse.down();
        await page.mouse.move(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy, { steps: 3 });
        await page.mouse.up();
      }
      if (iteration % 10 === 0) await page.keyboard.press('Control+z');
      if (iteration % 10 === 5) await page.keyboard.press('Control+Shift+z');
      if (iteration % 25 === 0) {
        await page.evaluate(() => window.dispatchEvent(new CustomEvent('foundry:open-slate-library')));
        await page.waitForTimeout(100);
        await page.locator('#slate-notes-library-panel button[title="Close"]').click().catch(() => undefined);
      }
      if (iteration % 40 === 0) {
        await page.getByTitle('Whiteboard Freehand Drawing Mode (B)').click();
        await page.getByTitle('Whiteboard Pen (B)').click();
        await page.mouse.move(700, 400);
        await page.mouse.down();
        await page.mouse.move(730, 430, { steps: 4 });
        await page.mouse.up();
        await page.getByTitle('Whiteboard Selection & Organization Mode').click();
      }
      if (iteration % 80 === 0) {
        const response = await fetch(`${BASE}/api/boards/${boardId}/checkpoints`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: 'Stability checkpoint', reason: 'stability' }),
        });
        if (!response.ok) consoleErrors.push(`checkpoint HTTP ${response.status}`);
      }
      if (!switched && Date.now() - started > DURATION / 2) {
        switched = true;
        const priorFrames = await page.evaluate(() => {
          const w = window as any;
          w.__stability.active = false;
          return w.__stability.frames as number[];
        });
        await page.goto(`${BASE}/?boardId=${otherBoardId}`, { waitUntil: 'networkidle' });
        await preparePage(page, otherBoardId);
        await page.goto(`${BASE}/?boardId=${boardId}`, { waitUntil: 'networkidle' });
        await preparePage(page, boardId);
        await page.evaluate((frames) => {
          const w = window as any;
          w.__stability = { active: true, frames, last: performance.now() };
          const tick = (now: number) => {
            if (!w.__stability.active) return;
            w.__stability.frames.push(now - w.__stability.last);
            w.__stability.last = now;
            requestAnimationFrame(tick);
          };
          requestAnimationFrame(tick);
        }, priorFrames);
      }
      if (iteration % 60 === 0) {
        samples.push(await page.evaluate(() => ({
          at: Date.now(),
          heap: (performance as any).memory?.usedJSHeapSize || null,
          elements: document.querySelectorAll('foreignObject').length,
        })));
      }
      await page.waitForTimeout(350);
    }
    const metrics = await page.evaluate(() => {
      const w = window as any;
      w.__stability.active = false;
      const frames = w.__stability.frames.slice(2) as number[];
      const sorted = [...frames].sort((a, b) => a - b);
      const average = frames.reduce((sum, value) => sum + value, 0) / Math.max(1, frames.length);
      return {
        frames: frames.length,
        averageFrameMs: average,
        p95FrameMs: sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))] || 0,
        approximateFps: average ? 1000 / average : 0,
        heapUsed: (performance as any).memory?.usedJSHeapSize || null,
      };
    });
    const stored = await getStoredElements(boardId);
    const result = { minutes: MINUTES, iterations: iteration, ...metrics, samples, pageErrors: errors, consoleErrors, storedElements: stored.length };
    console.log('PHASE11_STABILITY_RESULT ' + JSON.stringify(result));
    expect(errors).toEqual([]);
    expect(stored.length).toBeGreaterThan(0);
  } finally {
    await deleteDisposableBoard(boardId);
    await deleteDisposableBoard(otherBoardId);
  }
});
