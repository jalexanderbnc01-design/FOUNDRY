import { test, expect } from '@playwright/test';
import { BASE, createDisposableBoard, deleteDisposableBoard, preparePage, shape } from './helpers';

test.setTimeout(120000);

function connector(id: string, a: string, b: string, routing: 'direct' | 'avoid' = 'avoid'): any {
  return {
    id, type: 'connector', x: 0, y: 0, width: 1, height: 1, zIndex: 1000,
    startBinding: { elementId: a, anchor: 'auto' }, endBinding: { elementId: b, anchor: 'auto' },
    startPoint: { x: -140, y: 0 }, endPoint: { x: 200, y: 0 },
    lineStyle: 'orthogonal', routing, strokeColor: '#BCE5F8', strokeWidth: 2,
  };
}

async function stored(boardId: string): Promise<any[]> {
  const response = await fetch(`${BASE}/api/board?boardId=${boardId}`);
  return (await response.json()).elements || [];
}

test('connector tool creates a bound connection through pointer dragging', async ({ page }) => {
  const boardId = await createDisposableBoard('Phase 11 disposable connector creation', [
    shape('connector-a', -300, -50), shape('connector-b', 200, -50),
  ]);
  try {
    await preparePage(page, boardId);
    await page.getByTitle('Connector Line / Arrow (L)').click();
    await page.mouse.move(580, 450);
    await page.mouse.down();
    await page.mouse.move(920, 450, { steps: 18 });
    await page.mouse.up();
    await page.waitForTimeout(800);
    const elements = await stored(boardId);
    const connectors = elements.filter((element) => element.type === 'connector');
    console.log('PHASE11_CONNECTOR_CREATED ' + JSON.stringify(connectors));
    expect(connectors.length).toBeGreaterThan(0);
    expect(connectors[0].startBinding?.elementId).toBe('connector-a');
    expect(connectors[0].endBinding?.elementId).toBe('connector-b');
  } finally {
    await deleteDisposableBoard(boardId);
  }
});

test('attached connectors follow movement, avoid obstacles and survive reload', async ({ page }) => {
  const boardId = await createDisposableBoard('Phase 11 disposable connector routing', [
    shape('route-a', -300, -50), shape('route-b', 200, -50), shape('route-obstacle', -50, -20),
    connector('route-link', 'route-a', 'route-b'),
  ]);
  try {
    await preparePage(page, boardId);
    const path = page.locator('path[marker-end]').first();
    await path.waitFor({ state: 'visible' });
    const initial = await path.getAttribute('d');
    const obstacle = page.locator('foreignObject[x="-50"][y="-20"]');
    const obstacleHandle = await obstacle.elementHandle();
    const obstacleBox = await obstacleHandle?.boundingBox();
    if (!obstacleHandle || !obstacleBox) throw new Error('Obstacle not found');
    await page.mouse.move(obstacleBox.x + obstacleBox.width / 2, obstacleBox.y + obstacleBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(obstacleBox.x + obstacleBox.width / 2 + 80, obstacleBox.y + obstacleBox.height / 2 + 80, { steps: 12 });
    await page.mouse.up();
    await page.waitForTimeout(500);
    const movedObstacle = await path.getAttribute('d');
    expect(movedObstacle).not.toBe(initial);
    const connected = page.locator('foreignObject[x="-300"][y="-50"]');
    const connectedHandle = await connected.elementHandle();
    const connectedBox = await connectedHandle?.boundingBox();
    if (!connectedHandle || !connectedBox) throw new Error('Connected card not found');
    await page.mouse.move(connectedBox.x + connectedBox.width / 2, connectedBox.y + connectedBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(connectedBox.x + connectedBox.width / 2 - 60, connectedBox.y + connectedBox.height / 2 + 40, { steps: 12 });
    await page.mouse.up();
    await page.waitForTimeout(500);
    const movedCard = await path.getAttribute('d');
    expect(movedCard).not.toBe(movedObstacle);
    await page.reload({ waitUntil: 'networkidle' });
    await preparePage(page, boardId);
    const elements = await stored(boardId);
    const saved = elements.find((element) => element.id === 'route-link');
    expect(saved?.startBinding?.elementId).toBe('route-a');
    expect(saved?.endBinding?.elementId).toBe('route-b');
    expect(saved?.routing).toBe('avoid');
  } finally {
    await deleteDisposableBoard(boardId);
  }
});
