import { test, expect } from '@playwright/test';
import { BASE } from './helpers';

test.describe('UI-02: Sticky Notes Toolbar Button & Unified Panel Frame', () => {
  test('verifies Sticky Notes button placement, styling, opening, focus, frame, and persistence', async ({ page }) => {
    // Navigate to the managed FOUNDRY runtime (shared BASE from helpers.ts)
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(BASE, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1500);

    // Dismiss guest login modal if present
    const guestBtn = page.getByRole('button', { name: /Continue as Guest/i });
    if (await guestBtn.isVisible().catch(() => false)) {
      await guestBtn.click();
      await page.waitForTimeout(500);
    }

    // Dismiss AppMenuDrawer if open (closes scrim that covers header)
    const drawerCloseBtn = page.locator('button[aria-label="Close menu"]');
    if (await drawerCloseBtn.isVisible().catch(() => false)) {
      await drawerCloseBtn.click();
      await page.waitForTimeout(300);
    }

    // Escape any other modal
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);

    // 1. Placement in Header
    const header = page.locator('#canvas-main-header');
    await expect(header).toBeVisible();

    const stickyBtn = page.locator('button[title="Sticky Notes Studio"]');
    await expect(stickyBtn).toBeVisible();

    // Verify button text and icon
    await expect(stickyBtn).toContainText('Sticky Notes');

    // Verify ordering: View Mode select -> Sticky Notes button -> Comments button
    const orderCheck = await page.evaluate(() => {
      const headerEl = document.querySelector('#canvas-main-header');
      if (!headerEl) return { valid: false, reason: 'No header' };
      const select = headerEl.querySelector('select');
      const sticky = headerEl.querySelector('button[title="Sticky Notes Studio"]');
      const comments = headerEl.querySelector('button[title^="Comments & Discussion Threads"]');
      if (!select || !sticky || !comments) {
        return { valid: false, reason: 'Missing elements', hasSelect: !!select, hasSticky: !!sticky, hasComments: !!comments };
      }
      const selectRect = select.getBoundingClientRect();
      const stickyRect = sticky.getBoundingClientRect();
      const commentsRect = comments.getBoundingClientRect();

      const ordered = selectRect.right <= stickyRect.left && stickyRect.right <= commentsRect.left;
      const alignedY = Math.abs(stickyRect.top - commentsRect.top) < 6;
      return { valid: ordered && alignedY, selectRight: selectRect.right, stickyLeft: stickyRect.left, stickyRight: stickyRect.right, commentsLeft: commentsRect.left, alignedY };
    });
    expect(orderCheck.valid).toBe(true);

    // 2. Initial state is inactive
    const initialClasses = await stickyBtn.getAttribute('class');
    expect(initialClasses).toContain('var(--su-glass-bg-control)');
    expect(initialClasses).not.toContain('var(--su-accent-soft)');

    // 3. Click Sticky Notes button to open panel
    await stickyBtn.click();
    await page.waitForTimeout(500);

    // Verify panel is now open
    const stickyPanel = page.locator('#sticky-notes-panel');
    await expect(stickyPanel).toBeVisible();

    // Verify UI-10 Unified Panel Frame attributes
    await expect(stickyPanel).toHaveAttribute('data-fp-variant', 'standard');
    await expect(stickyPanel).toHaveAttribute('data-fp-focused', 'true');

    // Title bar verify
    const titleBar = stickyPanel.locator('.foundry-frame__header');
    await expect(titleBar).toBeVisible();
    await expect(titleBar).toContainText('Sticky Notes Studio');

    // Verify window controls exist (minimize, expand/restore, close)
    const closeBtn = stickyPanel.locator('button[aria-label="Close panel"]');
    await expect(closeBtn).toBeVisible();
    const minBtn = stickyPanel.locator('button[aria-label="Minimize panel"]');
    await expect(minBtn).toBeVisible();
    const maxBtn = stickyPanel.locator('button[aria-label="Expand panel"], button[aria-label="Restore panel size"]');
    await expect(maxBtn).toBeVisible();

    // 4. Verify Active state on toolbar button
    const activeClasses = await stickyBtn.getAttribute('class');
    expect(activeClasses).toContain('var(--su-accent-soft)');

    // 5. Internal UI Preservation: New Note, Tear Out Top, Category Pills, Search
    const newNoteBtn = stickyPanel.locator('button:has-text("New Note")');
    await expect(newNoteBtn).toBeVisible();

    const tearOutTopBtn = stickyPanel.locator('button:has-text("Tear Out Top")');
    await expect(tearOutTopBtn).toBeVisible();

    // Category pills exist (e.g. All Notes, CS-304)
    const allNotesPill = stickyPanel.locator('button:has-text("All Notes")');
    await expect(allNotesPill).toBeVisible();

    // Search input exists and filters notes
    const searchInput = stickyPanel.locator('input[placeholder*="Search"]');
    await expect(searchInput).toBeVisible();

    // Verify notes feed has cards
    const noteTitles = await stickyPanel.locator('.foundry-scroll-area h4, .foundry-scroll-area [class*="font-semibold"], .foundry-scroll-area [class*="font-bold"]').allTextContents();
    console.log('Available note elements in feed:', noteTitles.slice(0, 5));

    const firstCard = stickyPanel.locator('.foundry-scroll-area .group').first();
    await expect(firstCard).toBeVisible();
    const firstCardText = await firstCard.innerText();
    const words = firstCardText.split(/\s+/).filter((w: string) => w.length > 3);
    const searchWord = words[0] || 'Note';

    await searchInput.fill(searchWord);
    await page.waitForTimeout(200);
    expect(await firstCard.isVisible()).toBe(true);

    await searchInput.fill('__non_existent_query_xyz__');
    await page.waitForTimeout(200);
    expect(await stickyPanel.locator('text=No matching notes found').isVisible()).toBe(true);

    await searchInput.fill('');
    await page.waitForTimeout(200);

    // Resizing handle verification (UI-10 & UI-02 requirement)
    const seGrip = stickyPanel.locator('div[role="separator"][aria-label="Resize panel (arrow keys)"]');
    await expect(seGrip).toBeVisible();
    const boxBefore = await stickyPanel.boundingBox();
    if (boxBefore) {
      await seGrip.focus();
      await page.keyboard.press('ArrowRight');
      await page.keyboard.press('ArrowDown');
      await page.waitForTimeout(200);
      const boxAfter = await stickyPanel.boundingBox();
      if (boxAfter) {
        expect(boxAfter.width).toBeGreaterThanOrEqual(boxBefore.width);
      }
    }

    // 6. Test Prevent Duplicate Instance & Focus existing
    const panelsCountBefore = await page.locator('#sticky-notes-panel').count();
    expect(panelsCountBefore).toBe(1);

    // Clicking toolbar button again while panel is open focuses it
    await stickyBtn.click();
    await page.waitForTimeout(300);

    const panelsCountAfter = await page.locator('#sticky-notes-panel').count();
    expect(panelsCountAfter).toBe(1);
    await expect(stickyPanel).toHaveAttribute('data-fp-focused', 'true');

    // 7. Verify other top-right toolbar buttons remain functional and visible
    const viewModeSelect = header.locator('select');
    await expect(viewModeSelect).toBeVisible();

    const commentsBtn = header.locator('button[title^="Comments & Discussion Threads"]');
    await expect(commentsBtn).toBeVisible();

    const searchBtn = header.locator('button[title*="Search"]');
    await expect(searchBtn).toBeVisible();

    // 8. Close panel and check active state clears
    await closeBtn.click();
    await page.waitForTimeout(500);

    await expect(stickyPanel).toBeHidden();
    const closedClasses = await stickyBtn.getAttribute('class');
    expect(closedClasses).not.toContain('var(--su-accent-soft)');
    expect(closedClasses).toContain('var(--su-glass-bg-control)');

    // 9. Reopening panel restores notes and active state
    await stickyBtn.click();
    await page.waitForTimeout(500);

    await expect(stickyPanel).toBeVisible();
    const reopenedClasses = await stickyBtn.getAttribute('class');
    expect(reopenedClasses).toContain('var(--su-accent-soft)');

    // Notes remain intact
    expect(await stickyPanel.locator('button:has-text("All Notes")').isVisible()).toBe(true);
    expect(await stickyPanel.locator('button:has-text("New Note")').isVisible()).toBe(true);

    // 10. Responsive layout check: at <= 1280px, label text is hidden, icon remains visible without overflowing header
    await page.setViewportSize({ width: 1024, height: 768 });
    await page.waitForTimeout(300);
    const labelSpan = stickyBtn.locator('span');
    await expect(labelSpan).toBeHidden();
    await expect(stickyBtn).toBeVisible();

    // Clean up: close panel
    await closeBtn.click();
    await page.waitForTimeout(300);
  });
});
