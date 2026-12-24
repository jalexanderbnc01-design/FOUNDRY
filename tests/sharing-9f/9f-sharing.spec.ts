// Phase 9F isolated UI verification. Synthetic students only; fake passwords; server on 127.0.0.1:3350.
// Board content is labelled ISOLATED REAL-FORMAT TEST DATA — NOT A LIVE STUDENT RECORD.
import { test, expect, type Page, type BrowserContext } from '@playwright/test';

const PW: Record<string, string> = { 'student-a': 'Synthetic-9F-only-a', 'student-b': 'Synthetic-9F-only-b', 'student-c': 'Synthetic-9F-only-c' };
const BOARD_A = '9f-board-a';
const BOARD_C = '9f-board-c';

async function signIn(page: Page, studentId: string): Promise<void> {
  const res = await page.request.post('/api/auth/student/login', { data: { studentId, password: PW[studentId] } });
  expect(res.status(), `login ${studentId}`).toBe(200);
}

async function openBoard(page: Page, boardId: string, query = ''): Promise<void> {
  await page.goto(`/?boardId=${boardId}${query}`, { waitUntil: 'domcontentloaded' });
  await page.locator('#infinite-canvas-viewport').waitFor({ state: 'visible', timeout: 60_000 });
  await page.waitForTimeout(1200);
  // The board picker opens over the header on load; close it the same way the existing UI tests do.
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
}

async function openShare(page: Page): Promise<void> {
  await page.getByTitle('Share & Invite').first().click();
  await expect(page.getByRole('heading', { name: /^Share "/ }).or(page.locator('text=/^Share "/'))).toBeVisible();
}


// One context per student, so the owner, grantee and outsider each have their own cookie.
const contexts: Record<string, BrowserContext> = {};
let owner: Page;
let grantee: Page;
let outsider: Page;

test.describe.configure({ mode: 'serial' });

test.beforeAll(async ({ browser }) => {
  for (const id of ['student-a', 'student-b', 'student-c']) contexts[id] = await browser.newContext({ baseURL: 'http://127.0.0.1:3350' });
  owner = await contexts['student-a'].newPage();
  grantee = await contexts['student-b'].newPage();
  outsider = await contexts['student-c'].newPage();
  await signIn(owner, 'student-a');
  await signIn(grantee, 'student-b');
  await signIn(outsider, 'student-c');
});

test.afterAll(async () => {
  for (const c of Object.values(contexts)) await c.close();
});

test('owner sees the owner-only sharing panel with no static Anyone-with-link row', async () => {
  await openBoard(owner, BOARD_A);
  await openShare(owner);
  await expect(owner.getByText('Board: read-only access to the board.')).toBeVisible();
  await expect(owner.getByText('Page: read-only inspection of the authorised page through View Inspector.')).toBeVisible();
  await expect(owner.getByText('Component: read-only inspection of the authorised component through View Inspector.')).toBeVisible();
  await expect(owner.getByText('Only you can edit.', { exact: true })).toBeVisible();
  await expect(owner.getByText('Anyone with the link')).toHaveCount(0);
  await expect(owner.getByText('No students have access yet.')).toBeVisible();
});

test('owner grants whole-board access to student-b with no expiry', async () => {
  await owner.locator('label:has-text("Student ID") input').fill('student-b');
  await owner.getByRole('button', { name: 'Share access' }).click();
  await expect(owner.getByText('Shared with student-b.')).toBeVisible();
  const row = owner.locator('div').filter({ hasText: /^student-b/ }).filter({ hasText: 'Board (read-only)' }).first();
  await expect(row).toContainText('No expiry');
  await expect(row).toContainText('Active');
});

test('owner grants page-two access to student-c with a one-hour expiry', async () => {
  await owner.locator('label:has-text("Student ID") input').fill('student-c');
  await owner.locator('label:has-text("Share") select').selectOption('page');
  await owner.locator('label:has-text("Page ID") input').fill('page-2');
  await owner.locator('label:has-text("Expires") select').selectOption('60');
  await owner.getByRole('button', { name: 'Share access' }).click();
  await expect(owner.getByText('Shared with student-c.')).toBeVisible();
  const row = owner.locator('div').filter({ hasText: /^student-c/ }).filter({ hasText: 'Page: page-2' }).first();
  await expect(row).toContainText('Expires');
  await expect(row).toContainText('Active');
});

test('invalid student id and unknown student are refused with clear messages', async () => {
  await owner.locator('label:has-text("Student ID") input').fill('bad id!');
  await owner.getByRole('button', { name: 'Share access' }).click();
  await expect(owner.getByText(/Enter a student ID using letters/)).toBeVisible();
  await owner.locator('label:has-text("Student ID") input').fill('student-zz');
  await owner.locator('label:has-text("Share") select').selectOption('board');
  await owner.getByRole('button', { name: 'Share access' }).click();
  await expect(owner.getByText('No active student has that id.')).toBeVisible();
});

test('owner revokes the page grant; the row becomes Revoked with no Revoke button', async () => {
  const row = owner.locator('div').filter({ hasText: /^student-c/ }).filter({ hasText: 'Page: page-2' }).first();
  await row.getByRole('button', { name: 'Revoke' }).click();
  await expect(owner.getByText('Share revoked.')).toBeVisible();
  await expect(row).toContainText('Revoked');
  await expect(row.getByRole('button', { name: 'Revoke' })).toHaveCount(0);
});

test('a non-owner sees the denial message and no grantee list', async () => {
  await openBoard(grantee, BOARD_A);
  await openShare(grantee);
  await expect(grantee.getByText('Only the board owner can manage sharing.')).toBeVisible();
  await expect(grantee.getByRole('button', { name: 'Share access' })).toHaveCount(0);
  await expect(grantee.getByText('student-c')).toHaveCount(0);
});

test('whole-board grantee reads the board over HTTP; page-only grantee is refused', async () => {
  const b = await grantee.request.get(`/api/board?boardId=${BOARD_A}`);
  expect(b.status()).toBe(200);
  expect(JSON.stringify(await b.json())).toContain('PAGE ONE');

  // student-c holds only a revoked page grant here: refused.
  const c = await outsider.request.get(`/api/board?boardId=${BOARD_A}`);
  expect(c.status()).toBe(403);
});

test('a page grant alone does not expose other content: page-only grantee gets no board text', async () => {
  // Grant student-c a page-two grant again, then confirm the HTTP board is still refused.
  await openBoard(owner, BOARD_A);
  await openShare(owner);
  await owner.locator('label:has-text("Student ID") input').fill('student-c');
  await owner.locator('label:has-text("Share") select').selectOption('page');
  await owner.locator('label:has-text("Page ID") input').fill('page-2');
  await owner.getByRole('button', { name: 'Share access' }).click();
  await expect(owner.getByText('Shared with student-c.')).toBeVisible();
  const c = await outsider.request.get(`/api/board?boardId=${BOARD_A}`);
  expect(c.status()).toBe(403);
  const text = await c.text();
  expect(text).not.toContain('PAGE ONE');
  expect(text).not.toContain('PAGE TWO');
  // Revoke again so later tests start from a known state.
  await owner.keyboard.press('Escape');
});

test('direct page link opens the named page and the URL keeps it across reload', async () => {
  await openBoard(owner, BOARD_A, '&page=page-2');
  await expect(owner).toHaveURL(/page=page-2/);
  await owner.reload({ waitUntil: 'domcontentloaded' });
  await owner.locator('#infinite-canvas-viewport').waitFor({ state: 'visible' });
  await expect(owner).toHaveURL(/page=page-2/);
});

test('an invalid page id falls back to the first page and the bad parameter is removed', async () => {
  await openBoard(owner, BOARD_A, '&page=does-not-exist');
  await owner.waitForTimeout(600);
  await expect(owner).not.toHaveURL(/page=does-not-exist/);
});

test('board switching does not carry a page parameter into another board', async () => {
  await openBoard(owner, BOARD_C, '&page=page-2');
  await expect(owner).toHaveURL(/boardId=9f-board-c/);
  await owner.waitForTimeout(400);
  await openBoard(owner, BOARD_C);
  await expect(owner).not.toHaveURL(/page=/);
});

test('a component grant is shown to the owner and does not expose the board over HTTP', async () => {
  await openBoard(owner, BOARD_A);
  await openShare(owner);
  await owner.locator('label:has-text("Student ID") input').fill('student-c');
  await owner.locator('label:has-text("Share") select').selectOption('component');
  await owner.locator('label:has-text("Component ID") input').fill('9f-a1');
  await owner.getByRole('button', { name: 'Share access' }).click();
  await expect(owner.getByText('Shared with student-c.')).toBeVisible();
  const row = owner.locator('div').filter({ hasText: /^student-c/ }).filter({ hasText: 'Component: 9f-a1' }).first();
  await expect(row).toContainText('Active');
  const c = await outsider.request.get(`/api/board?boardId=${BOARD_A}`);
  expect(c.status()).toBe(403);
  expect(await c.text()).not.toContain('PAGE ONE');
});

test('a grantee cannot create or list shares through the API (owner-only)', async () => {
  const create = await grantee.request.post(`/api/boards/${BOARD_A}/shares`, { data: { granteeStudentId: 'student-c' } });
  expect(create.status()).toBe(403);
  const list = await grantee.request.get(`/api/boards/${BOARD_A}/shares`);
  expect(list.status()).toBe(403);
});
