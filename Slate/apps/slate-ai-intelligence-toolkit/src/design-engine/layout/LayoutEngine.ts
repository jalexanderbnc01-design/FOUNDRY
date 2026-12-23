import { SnapGuide, ViewportPreset } from '../types';

export interface BoxBounds {
  id: string;
  left: number;
  top: number;
  width: number;
  height: number;
  centerX: number;
  centerY: number;
  right: number;
  bottom: number;
}

export class LayoutEngine {
  public static getViewportWidth(preset: ViewportPreset): number {
    switch (preset) {
      case 'desktop':
        return 1120;
      case 'tablet':
        return 768;
      case 'mobile':
        return 375;
      case 'slide':
        return 960;
      default:
        return 1120;
    }
  }

  public static snapToGrid(value: number, gridSize = 8, enabled = true): number {
    if (!enabled) return Math.round(value);
    return Math.round(value / gridSize) * gridSize;
  }

  /**
   * Computes magnetic alignment guides against sibling bounds and canvas center.
   */
  public static computeSnapGuides(
    active: { left: number; top: number; width: number; height: number },
    siblings: BoxBounds[],
    canvasWidth: number,
    threshold = 6
  ): { snappedLeft: number; snappedTop: number; guides: SnapGuide[] } {
    let snappedLeft = active.left;
    let snappedTop = active.top;
    const guides: SnapGuide[] = [];

    const activeCenterX = active.left + active.width / 2;
    const activeRight = active.left + active.width;
    const canvasCenterX = canvasWidth / 2;

    if (Math.abs(activeCenterX - canvasCenterX) <= threshold) {
      snappedLeft = canvasCenterX - active.width / 2;
      guides.push({ orientation: 'vertical', position: canvasCenterX, label: 'Center' });
    }

    for (const sib of siblings) {
      // Left-to-left
      if (Math.abs(active.left - sib.left) <= threshold) {
        snappedLeft = sib.left;
        guides.push({ orientation: 'vertical', position: sib.left });
      }
      // Center-to-center X
      else if (Math.abs(activeCenterX - sib.centerX) <= threshold) {
        snappedLeft = sib.centerX - active.width / 2;
        guides.push({ orientation: 'vertical', position: sib.centerX });
      }
      // Right-to-right
      else if (Math.abs(activeRight - sib.right) <= threshold) {
        snappedLeft = sib.right - active.width;
        guides.push({ orientation: 'vertical', position: sib.right });
      }

      // Top-to-top
      if (Math.abs(active.top - sib.top) <= threshold) {
        snappedTop = sib.top;
        guides.push({ orientation: 'horizontal', position: sib.top });
      }
      // Bottom-to-bottom
      else if (Math.abs(active.top + active.height - sib.bottom) <= threshold) {
        snappedTop = sib.bottom - active.height;
        guides.push({ orientation: 'horizontal', position: sib.bottom });
      }
    }

    return { snappedLeft, snappedTop, guides };
  }
}
