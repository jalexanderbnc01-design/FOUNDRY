import { test, expect, type Page } from '@playwright/test';
import { BASE, createDisposableBoard, deleteDisposableBoard } from './helpers';

// Like helpers.preparePage, but never waits for 'networkidle': the app pulls fonts/Tailwind from
// public CDNs, so idle depends on internet speed and made these tests time out for no UI reason.
async function preparePage(page: Page, boardId: string, viewport = { width: 1500, height: 900 }) {
  await page.setViewportSize(viewport);
  await page.goto(`${BASE}/?boardId=${boardId}`, { waitUntil: 'domcontentloaded' });
  await page.locator('#infinite-canvas-viewport').waitFor({ state: 'visible', timeout: 60000 }).catch(() => undefined);
  await page.waitForTimeout(3000);
  const guest = page.getByRole('button', { name: /Continue as Guest/i });
  if (await guest.isVisible().catch(() => false)) await guest.click();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
}

/**
 * Regression spec for the shared floating-panel system (FloatingPanelFrame / floatingPanelDom).
 * Every floating panel must: carry the layout attributes, drag (mouse + touch-type pointer),
 * cancel on Esc, resize from all 8 edges, keep its minimum size, stay inside the workspace,
 * re-fit when the browser shrinks, and raise above siblings when clicked.
 * See docs/FOUNDRY_PANEL_INTERACTION_AUDIT.md.
 */
test.setTimeout(240000);

type PanelDef = { name: string; windowId: string; min: [number, number]; open: (page: Page) => Promise<void> };

const eduPost = (type: string) => async (page: Page) => {
  const edu = page.frames().find((f) => f.name() === 'edu');
  if (!edu) throw new Error('education controller frame not mounted');
  await edu.evaluate((t) => parent.postMessage({ type: t, action: 'open' }, '*'), type);
};

const PANELS: PanelDef[] = [
  {
    name: 'Slate Notes Library', windowId: 'slate-notes-library', min: [320, 360],
    open: async (p) => { await p.evaluate(() => window.dispatchEvent(new CustomEvent('foundry:open-slate-library'))); },
  },
  {
    name: 'Lesson Notebook', windowId: 'lesson-notebook', min: [360, 360],
    open: async (p) => { await p.evaluate(() => window.dispatchEvent(new CustomEvent('foundry:open-lesson-notebook', { detail: {} }))); },
  },
  { name: 'Sticky Notes Studio', windowId: 'sticky-notes', min: [280, 380], open: eduPost('foundry:sticky-notes-action') },
  {
    name: 'Properties', windowId: 'properties-panel', min: [280, 320],
    open: async (p) => {
      await p.getByTitle('More settings and tools').click();
      await p.getByText('Properties Panel', { exact: true }).click();
    },
  },
  { name: 'YouTube Learning Studio', windowId: 'youtube-learning-studio', min: [460, 380], open: eduPost('foundry:youtube-studio-action') },
];

const sel = (id: string) => `[data-foundry-window-id="${id}"]`;
const box = async (page: Page, id: string) => {
  const b = await page.locator(sel(id)).boundingBox();
  if (!b) throw new Error(`${id} not visible`);
  return { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.width), h: Math.round(b.height) };
};
const header = async (page: Page, id: string) => {
  const b = await page.locator(`${sel(id)} .foundry-frame__header`).first().boundingBox();
  if (!b) throw new Error(`${id} header missing`);
  return { x: b.x + 50, y: b.y + b.height / 2 };
};
const handle = async (page: Page, id: string, edge: string) => {
  const idx = { n: 0, s: 1, w: 2, e: 3, nw: 4, ne: 5, sw: 6, se: 7 }[edge]!;
  const b = await page.locator(sel(id)).evaluate((el, i) => {
    const h = [...el.children].filter((c: any) => c.style && c.style.cursor)[i as number].getBoundingClientRect();
    return { x: h.left + h.width / 2, y: h.top + h.height / 2 };
  }, idx);
  return b;
};
const dragBy = async (page: Page, from: { x: number; y: number }, dx: number, dy: number, steps = 6) => {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + dx, from.y + dy, { steps });
  await page.mouse.up();
  await page.waitForTimeout(200);
};

for (const def of PANELS) {
  test(`${def.name}: shared drag / resize / clamp behaviour`, async ({ page }) => {
    const boardId = await createDisposableBoard(`panel-regression ${def.windowId}`);
    try {
      await preparePage(page, boardId, { width: 1500, height: 900 });
      await page.waitForFunction(() => !!document.querySelector('iframe[name="edu"], [data-foundry-education-controller]'), null, { timeout: 30000 }).catch(() => undefined);
      await page.waitForTimeout(2500);
      await def.open(page);
      await page.locator(sel(def.windowId)).waitFor({ state: 'visible', timeout: 15000 });

      // attributes the layout code relies on
      const panel = page.locator(sel(def.windowId));
      await expect(panel).toHaveAttribute('data-foundry-floating-panel', 'true');
      await expect(panel).toHaveAttribute('role', 'dialog');

      // mouse drag
      const r0 = await box(page, def.windowId);
      // a full-height panel (Properties) has no room to move down, so only ask for what fits
      const dy = Math.max(0, Math.min(50, 900 - 70 - (r0.y + r0.h)));
      await dragBy(page, await header(page, def.windowId), -90, dy);
      const r1 = await box(page, def.windowId);
      expect([r1.x - r0.x, r1.y - r0.y]).toEqual([-90, dy]);

      // Esc cancels an in-flight drag
      const h = await header(page, def.windowId);
      await page.mouse.move(h.x, h.y);
      await page.mouse.down();
      await page.mouse.move(h.x + 60, h.y + 30, { steps: 4 });
      await page.keyboard.press('Escape');
      await page.mouse.up();
      await page.waitForTimeout(200);
      const r2 = await box(page, def.windowId);
      expect([r2.x, r2.y]).toEqual([r1.x, r1.y]);

      // touch-type pointer drag
      const moved = await panel.evaluate((el) => {
        const hd = el.querySelector('.foundry-frame__header') as HTMLElement;
        const b = hd.getBoundingClientRect();
        const before = el.getBoundingClientRect().left;
        const mk = (t: string, dx: number) => new PointerEvent(t, { pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, buttons: 1, clientX: b.left + 40 + dx, clientY: b.top + 20, bubbles: true, cancelable: true });
        hd.dispatchEvent(mk('pointerdown', 0));
        hd.dispatchEvent(mk('pointermove', -40));
        hd.dispatchEvent(mk('pointerup', -40));
        return new Promise<number>((res) => setTimeout(() => res(Math.round(el.getBoundingClientRect().left - before)), 250));
      });
      expect(moved).toBe(-40);

      // every edge/corner resizes (sizes shrink by 30; a panel already at its minimum may not move)
      let grew = 0;
      for (const edge of ['e', 's', 'w', 'n', 'se', 'sw', 'ne', 'nw']) {
        const before = await box(page, def.windowId);
        const pt = await handle(page, def.windowId, edge);
        await dragBy(page, pt, edge.includes('e') ? -30 : edge.includes('w') ? 30 : 0, edge.includes('s') ? -30 : edge.includes('n') ? 30 : 0, 4);
        const after = await box(page, def.windowId);
        if (after.w !== before.w || after.h !== before.h) grew++;
        expect(after.w).toBeGreaterThanOrEqual(def.min[0]);
        expect(after.h).toBeGreaterThanOrEqual(def.min[1]);
      }
      expect(grew).toBeGreaterThanOrEqual(6);

      // minimum size is enforced
      const se = await handle(page, def.windowId, 'se');
      await dragBy(page, se, -1200, -1200, 8);
      const min = await box(page, def.windowId);
      expect([min.w, min.h]).toEqual(def.min);

      // dragging far off-screen stays inside the workspace
      await dragBy(page, await header(page, def.windowId), 2500, 1800, 8);
      const off = await box(page, def.windowId);
      expect(off.x + off.w).toBeLessThanOrEqual(1500);
      expect(off.y + off.h).toBeLessThanOrEqual(900);

      // shrinking the browser window pulls the panel back in
      await page.setViewportSize({ width: 900, height: 600 });
      await page.waitForTimeout(700);
      const fit = await box(page, def.windowId);
      expect(fit.x).toBeGreaterThanOrEqual(0);
      expect(fit.y).toBeGreaterThanOrEqual(0);
      expect(fit.x + fit.w).toBeLessThanOrEqual(900);
      expect(fit.y + fit.h).toBeLessThanOrEqual(600);
    } finally {
      await deleteDisposableBoard(boardId);
    }
  });
}

test('clicking a panel raises it above another open panel', async ({ page }) => {
  const boardId = await createDisposableBoard('panel-regression z-order');
  try {
    await preparePage(page, boardId, { width: 1500, height: 900 });
    await page.waitForTimeout(2500);
    await PANELS[0].open(page);
    await PANELS[2].open(page);
    await page.locator(sel('slate-notes-library')).waitFor({ state: 'visible' });
    await page.locator(sel('sticky-notes')).waitFor({ state: 'visible' });
    const z = (id: string) => page.locator(sel(id)).evaluate((el) => Number(getComputedStyle(el).zIndex));
    // separate them so a header click lands on the intended panel
    await dragBy(page, await header(page, 'sticky-notes'), -500, 120);
    await page.locator(`${sel('slate-notes-library')} .foundry-frame__header`).first().click({ position: { x: 20, y: 10 } });
    expect(await z('slate-notes-library')).toBeGreaterThan(await z('sticky-notes'));
    await page.locator(`${sel('sticky-notes')} .foundry-frame__header`).first().click({ position: { x: 20, y: 10 } });
    expect(await z('sticky-notes')).toBeGreaterThan(await z('slate-notes-library'));
  } finally {
    await deleteDisposableBoard(boardId);
  }
});
