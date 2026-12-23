import { test, expect } from '@playwright/test';
import { BASE, createDisposableBoard, deleteDisposableBoard, preparePage, documentCard } from './helpers';

test.setTimeout(300000);
const MODES = ['compact', 'preview', 'expanded', 'workflow'] as const;

function benchmarkElements(count: number, mode: string): any[] {
  const cards = Array.from({ length: count }, (_, index) => {
    const card = documentCard(`bench-${mode}-${index}`, (index % 10) * 360, Math.floor(index / 10) * 260, mode);
    card.slateDocument = { documentId: `bench-${mode}-${index}`, provider: 'notion', title: `Benchmark ${mode} ${index}` };
    card.documentId = `bench-${mode}-${index}`;
    // Controlled compact benchmark bounds keep the expanded renderer visible at 25% zoom.
    if (mode === 'expanded') { card.width = 300; card.height = 220; }
    return card;
  });
  const connectors = cards.slice(0, -1).map((card, index) => ({
    id: `bench-link-${mode}-${index}`, type: 'connector', x: 0, y: 0, width: 1, height: 1, zIndex: 5000 + index,
    startBinding: { elementId: card.id, anchor: 'auto' },
    endBinding: { elementId: cards[index + 1].id, anchor: 'auto' },
    startPoint: { x: card.x + card.width, y: card.y + card.height / 2 },
    endPoint: { x: cards[index + 1].x, y: cards[index + 1].y + cards[index + 1].height / 2 },
    lineStyle: 'orthogonal', routing: 'direct', strokeColor: '#BCE5F8', strokeWidth: 2,
  }));
  return [...cards, ...connectors];
}

async function monitor(page: any) {
  await page.evaluate(() => {
    const w = window as any;
    w.__phase11Perf = { active: true, frames: [], last: performance.now() };
    const tick = (now: number) => {
      if (!w.__phase11Perf.active) return;
      w.__phase11Perf.frames.push(now - w.__phase11Perf.last);
      w.__phase11Perf.last = now;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
}

async function stopMonitor(page: any) {
  return page.evaluate(() => {
    const w = window as any;
    w.__phase11Perf.active = false;
    const frames = w.__phase11Perf.frames.slice(2) as number[];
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
}

for (const count of [10, 25, 50, 100]) {
  test(`document renderer benchmark — ${count} cards`, async ({ page }) => {
    const results: any[] = [];
    const boards: string[] = [];
    let documentRequests = 0;
    page.on('request', (request) => {
      if (request.url().includes('/api/education/slate-library/notion/')) documentRequests += 1;
    });
    try {
      for (const mode of MODES) {
        const boardId = await createDisposableBoard(`Phase 11 disposable ${count} ${mode} document benchmark`, benchmarkElements(count, mode));
        boards.push(boardId);
        await page.addInitScript(({ boardId }) => {
          localStorage.setItem(`foundry.viewport.${boardId}`, JSON.stringify({ x: 200, y: 150, zoom: 0.25 }));
        }, { boardId });
        const requestsBefore = documentRequests;
        await preparePage(page, boardId, { width: 1920, height: 1080 });
        await page.waitForFunction((expected) => document.querySelectorAll('foreignObject').length >= Math.min(expected, 10), count, { timeout: 20000 });
        const path = page.locator('path[marker-end]').first();
        const pathBefore = await path.count() ? await path.getAttribute('d') : null;
        await monitor(page);
        const card = page.locator('foreignObject').first();
        const handle = await card.elementHandle();
        const box = await handle?.boundingBox();
        if (handle && box) {
          const dragX = mode === 'expanded' ? box.x + 20 : box.x + box.width / 2;
          const dragY = mode === 'expanded' ? box.y + 15 : box.y + box.height / 2;
          await page.mouse.move(dragX, dragY);
          await page.mouse.down();
          await page.mouse.move(dragX + 24, dragY + 12, { steps: 12 });
          await page.mouse.up();
        }
        await page.waitForTimeout(1200);
        const metrics = await stopMonitor(page);
        const pathAfter = await path.count() ? await path.getAttribute('d') : null;
        const rendered = await page.locator('foreignObject').count();
        const result = {
          count, mode, rendered, connectors: await page.locator('path[marker-end]').count(),
          ...metrics, documentRequests: documentRequests - requestsBefore,
          connectorChanged: pathBefore !== pathAfter,
          cardXAfter: handle ? await handle.getAttribute('x') : null,
        };
        results.push(result);
        console.log('PHASE11_DOCUMENT_PERFORMANCE ' + JSON.stringify(result));
        await deleteDisposableBoard(boardId);
        boards.splice(boards.indexOf(boardId), 1);
      }
      expect(results).toHaveLength(4);
      expect(results.every((result) => result.rendered > 0)).toBe(true);
    } finally {
      for (const boardId of boards) await deleteDisposableBoard(boardId);
    }
  });
}
