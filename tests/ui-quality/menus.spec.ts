import { test, expect } from '@playwright/test';
import { createDisposableBoard, deleteDisposableBoard, preparePage } from './helpers';

test('top-level menus open and expose their existing commands', async ({ page }) => {
  const boardId = await createDisposableBoard('Phase 11 disposable menus');
  const inventory: Array<{ menu: string; commands: string[] }> = [];
  try {
    await preparePage(page, boardId);
    for (const name of ['File', 'Edit', 'View', 'Insert', 'Arrange', 'Collaborate', 'Help', 'Apps']) {
      const button = page.getByRole('button', { name, exact: true }).first();
      await button.click({ timeout: 5000 });
      await page.waitForTimeout(100);
      const commands = await page.locator('button').evaluateAll((nodes) => nodes
        .filter((node) => node.getBoundingClientRect().width > 0 && node.getBoundingClientRect().height > 0)
        .map((node) => node.textContent?.trim() || '')
        .filter((text) => text.length > 0));
      inventory.push({ menu: name, commands });
      await page.keyboard.press('Escape');
    }
    console.log('PHASE11_MENU_INVENTORY ' + JSON.stringify(inventory));
    expect(inventory).toHaveLength(8);
    expect(inventory.every((entry) => entry.commands.length > 0)).toBe(true);
  } finally {
    await deleteDisposableBoard(boardId);
  }
});
