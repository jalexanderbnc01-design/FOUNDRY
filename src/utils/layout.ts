/**
 * UI-STD-001 Phase 6: shared layout & viewport boundary utilities.
 *
 * Provides the proposed `LayoutBounds` geometry structure and DOM-aware
 * interface insets (header, toolbars, side panels, docked console) so floating
 * controls can be positioned, clamped and flipped consistently without
 * duplicating positioning logic.
 */

export interface LayoutBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface InterfaceInsets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

/** Spacing token for contextual controls relative to their anchor (design token). */
export const CONTEXTUAL_GAP = 8;

/** Minimum margin kept between floating controls and the viewport edge. */
export const VIEWPORT_MARGIN = 10;

function rectOf(el: Element | null): { left: number; right: number; top: number; bottom: number; width: number; height: number } | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  if (r.width <= 0 || r.height <= 0) return null;
  return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
}

/**
 * Pixel insets of fixed interface chrome, read from the live DOM.
 * Right-side floating panels are deliberately excluded: they are obstacles for
 * automatic placement, not a reason to shrink the whole canvas workspace.
 */
export function getFixedInterfaceInsets(): InterfaceInsets {
  if (typeof document === "undefined") {
    return { top: 0, right: 0, bottom: 0, left: 0 };
  }
  const insets: InterfaceInsets = { top: 0, right: 0, bottom: 0, left: 0 };

  const header = rectOf(document.getElementById("canvas-main-header"));
  if (header) insets.top = Math.max(insets.top, header.bottom);

  const bottomDock = rectOf(document.getElementById("canvas-bottom-dock"));
  if (bottomDock) insets.bottom = Math.max(insets.bottom, window.innerHeight - bottomDock.top);

  const leftToolbar = rectOf(document.getElementById("main-canvas-toolbar"));
  if (leftToolbar) insets.left = Math.max(insets.left, leftToolbar.right);

  // Docked System Console sits directly beside the left toolbar (Phase 1
  // magnetic dock): detect it by adjacency and treat it as extra left inset.
  const consoleHost = document.querySelector<HTMLElement>("[data-foundry-education-controller]");
  if (consoleHost && consoleHost.style.display !== "none" && leftToolbar) {
    const cr = rectOf(consoleHost.firstElementChild);
    if (cr) {
      const adjacentToToolbar =
        Math.abs(cr.left - leftToolbar.right) <= 24 &&
        cr.top < leftToolbar.bottom &&
        cr.bottom > leftToolbar.top;
      if (adjacentToToolbar) insets.left = Math.max(insets.left, cr.right);
    }
  }

  return insets;
}

/**
 * Pixel insets used by contextual controls and automatic panel placement.
 * Unlike fixed chrome, an open right panel removes space from the workspace.
 */
export function getInterfaceInsets(): InterfaceInsets {
  const insets = getFixedInterfaceInsets();
  if (typeof document === "undefined") return insets;
  const rightPanel = rectOf(document.getElementById("right-properties-panel"));
  // The Properties panel floats now; it only removes workspace space while it is still parked
  // against the right edge. Dragged elsewhere it is just another floating-panel obstacle.
  if (rightPanel && window.innerWidth - rightPanel.right <= 40) {
    insets.right = Math.max(insets.right, window.innerWidth - rightPanel.left);
  }
  return insets;
}

/** Visible floating panels that automatic contextual placement must avoid. */
export function getFloatingPanelObstacles(excludeIds: string[] = []): LayoutBounds[] {
  if (typeof document === "undefined") return [];
  const excluded = new Set(excludeIds);
  const nodes = document.querySelectorAll<HTMLElement>(
    "[data-foundry-floating-panel], #slate-notes-library-panel",
  );
  const obstacles: LayoutBounds[] = [];
  nodes.forEach((node) => {
    const windowId = node.getAttribute("data-foundry-window-id") || node.id;
    if (excluded.has(node.id) || excluded.has(windowId) || node.getAttribute("aria-hidden") === "true") return;
    const style = window.getComputedStyle(node);
    if (style.display === "none" || style.visibility === "hidden") return;
    const rect = rectOf(node);
    if (rect) obstacles.push({ x: rect.left, y: rect.top, width: rect.width, height: rect.height });
  });
  return obstacles;
}

/** Current viewport rectangle (optional override for tests/non-DOM contexts). */
export function getViewportRect(viewport?: { width: number; height: number }): LayoutBounds {
  if (viewport) return { x: 0, y: 0, width: viewport.width, height: viewport.height };
  if (typeof window === "undefined") return { x: 0, y: 0, width: 1920, height: 1080 };
  return { x: 0, y: 0, width: window.innerWidth, height: window.innerHeight };
}

/** Available workspace rectangle = viewport minus interface insets. */
export function getWorkspaceRect(
  insets: InterfaceInsets = getInterfaceInsets(),
  viewport?: { width: number; height: number }
): LayoutBounds {
  const vp = getViewportRect(viewport);
  return {
    x: insets.left,
    y: insets.top,
    width: Math.max(0, vp.width - insets.left - insets.right),
    height: Math.max(0, vp.height - insets.top - insets.bottom),
  };
}

/** Clamp a bounds rectangle inside the workspace (viewport minus insets). */
export function clampToViewport(
  bounds: LayoutBounds,
  insets: InterfaceInsets,
  viewport?: { width: number; height: number }
): LayoutBounds {
  const ws = getWorkspaceRect(insets, viewport);
  const x = Math.max(ws.x, Math.min(bounds.x, ws.x + ws.width - bounds.width));
  const y = Math.max(ws.y, Math.min(bounds.y, ws.y + ws.height - bounds.height));
  return { ...bounds, x: Number.isFinite(x) ? x : ws.x, y: Number.isFinite(y) ? y : ws.y };
}

/**
 * Position a floating content box relative to an anchor rectangle:
 * centered horizontally over the anchor, placed `gap` px above it; flips below
 * the anchor when there is insufficient space above; clamped to the workspace.
 */
export function placeAboveOrBelow(
  anchor: LayoutBounds,
  content: { width: number; height: number },
  insets: InterfaceInsets,
  gap: number = CONTEXTUAL_GAP,
  viewport?: { width: number; height: number }
): { x: number; y: number; placement: "above" | "below" } {
  const ws = getWorkspaceRect(insets, viewport);
  const centerX = anchor.x + anchor.width / 2 - content.width / 2;
  const aboveY = anchor.y - content.height - gap;
  const belowY = anchor.y + anchor.height + gap;
  const spaceAbove = anchor.y - ws.y;
  const placement: "above" | "below" = spaceAbove >= content.height + gap ? "above" : "below";
  const y = placement === "above" ? aboveY : belowY;
  const clamped = clampToViewport({ x: centerX, y, width: content.width, height: content.height }, insets, viewport);
  return { x: clamped.x, y: clamped.y, placement };
}

/**
 * UI-STD-001 Phase 10: choose the least obstructive contextual-control placement.
 * Above/below viewport behavior remains identical to placeAboveOrBelow; canvas
 * obstacles only break ties when the preferred side would cover another card.
 */
export function placeContextualControls(
  anchor: LayoutBounds,
  content: { width: number; height: number },
  insets: InterfaceInsets,
  obstacles: LayoutBounds[] = [],
  gap: number = CONTEXTUAL_GAP,
  viewport?: { width: number; height: number },
): { x: number; y: number; placement: "above" | "below" } {
  const centerX = anchor.x + anchor.width / 2 - content.width / 2;
  const candidate = (placement: "above" | "below"): LayoutBounds => clampToViewport(
    {
      x: centerX,
      y: placement === "above" ? anchor.y - content.height - gap : anchor.y + anchor.height + gap,
      width: content.width,
      height: content.height,
    },
    insets,
    viewport,
  );
  const above = candidate("above");
  const below = candidate("below");
  const collisionObstacles = [...obstacles, anchor];
  const overlapArea = (bounds: LayoutBounds) => collisionObstacles.reduce((total, obstacle) => {
    const width = Math.max(0, Math.min(bounds.x + bounds.width, obstacle.x + obstacle.width) - Math.max(bounds.x, obstacle.x));
    const height = Math.max(0, Math.min(bounds.y + bounds.height, obstacle.y + obstacle.height) - Math.max(bounds.y, obstacle.y));
    return total + width * height;
  }, 0);
  const aboveScore = overlapArea(above);
  const belowScore = overlapArea(below);
  const preferred = placeAboveOrBelow(anchor, content, insets, gap, viewport);
  let chosen = preferred.placement === "above" ? above : below;
  let chosenPlacement = preferred.placement;
  if (preferred.placement === "above" && aboveScore > 0 && belowScore === 0) {
    chosen = below;
    chosenPlacement = "below";
  } else if (preferred.placement === "below" && belowScore > 0 && aboveScore === 0) {
    chosen = above;
    chosenPlacement = "above";
  } else if (aboveScore < belowScore) {
    chosen = above;
    chosenPlacement = "above";
  } else if (belowScore < aboveScore) {
    chosen = below;
    chosenPlacement = "below";
  }

  // If a floating panel blocks both vertical candidates, look around the
  // obstacle and at the workspace edges instead of leaving the toolbar on top
  // of an essential panel. Keep the original above/below choice when either
  // vertical candidate is clear.
  if (aboveScore > 0 && belowScore > 0) {
    const ws = getWorkspaceRect(insets, viewport);
    const centerY = anchor.y + anchor.height / 2 - content.height / 2;
    const raw: LayoutBounds[] = [
      { x: anchor.x - content.width - gap, y: centerY, width: content.width, height: content.height },
      { x: anchor.x + anchor.width + gap, y: centerY, width: content.width, height: content.height },
      { x: ws.x + VIEWPORT_MARGIN, y: above.y, width: content.width, height: content.height },
      { x: ws.x + ws.width - content.width - VIEWPORT_MARGIN, y: above.y, width: content.width, height: content.height },
      { x: ws.x + VIEWPORT_MARGIN, y: below.y, width: content.width, height: content.height },
      { x: ws.x + ws.width - content.width - VIEWPORT_MARGIN, y: below.y, width: content.width, height: content.height },
      { x: centerX, y: ws.y + VIEWPORT_MARGIN, width: content.width, height: content.height },
      { x: centerX, y: ws.y + ws.height - content.height - VIEWPORT_MARGIN, width: content.width, height: content.height },
    ];
    obstacles.forEach((obstacle) => {
      raw.push(
        { x: centerX, y: obstacle.y - content.height - gap, width: content.width, height: content.height },
        { x: centerX, y: obstacle.y + obstacle.height + gap, width: content.width, height: content.height },
        { x: obstacle.x - content.width - gap, y: centerY, width: content.width, height: content.height },
        { x: obstacle.x + obstacle.width + gap, y: centerY, width: content.width, height: content.height },
      );
    });
    const distance = (bounds: LayoutBounds) => Math.abs(bounds.x - chosen.x) + Math.abs(bounds.y - chosen.y);
    let best: LayoutBounds | null = null;
    let bestScore = Number.POSITIVE_INFINITY;
    let bestDistance = Number.POSITIVE_INFINITY;
    raw.map((bounds) => clampToViewport(bounds, insets, viewport)).forEach((bounds) => {
      const score = overlapArea(bounds);
      const dist = distance(bounds);
      if (score < bestScore || (score === bestScore && dist < bestDistance)) {
        best = bounds;
        bestScore = score;
        bestDistance = dist;
      }
    });
    if (best && bestScore === 0) {
      chosen = best;
      chosenPlacement = best.y + best.height <= anchor.y ? "above" : "below";
    }
  }
  return { x: chosen.x, y: chosen.y, placement: chosenPlacement };
}

/** Clamp a menu's top-left position inside the workspace with margins. */
export function menuPosition(
  x: number,
  y: number,
  menuWidth: number,
  menuHeight: number,
  insets: InterfaceInsets,
  viewport?: { width: number; height: number }
): { x: number; y: number } {
  const ws = getWorkspaceRect(insets, viewport);
  const maxX = ws.x + ws.width - menuWidth - VIEWPORT_MARGIN;
  const maxY = ws.y + ws.height - menuHeight - VIEWPORT_MARGIN;
  return {
    x: Math.max(ws.x + VIEWPORT_MARGIN, Math.min(x, Math.max(ws.x + VIEWPORT_MARGIN, maxX))),
    y: Math.max(ws.y + VIEWPORT_MARGIN, Math.min(y, Math.max(ws.y + VIEWPORT_MARGIN, maxY))),
  };
}
