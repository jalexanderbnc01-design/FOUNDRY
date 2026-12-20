import { BoardElement, Viewport } from "../../types";
import { getConnectorEndpoint, getElementRenderBounds } from "../canvasMath";

export interface VisibleElementsInput { elements: BoardElement[]; sortedElements: BoardElement[]; viewport: Viewport; viewportWidth: number; viewportHeight: number; selectedIds: string[]; editingId: string | null; }

/** MORPH-compatible render-only culling; full state remains authoritative. */
export function getVisibleElements({ elements, sortedElements, viewport, viewportWidth, viewportHeight, selectedIds, editingId }: VisibleElementsInput): BoardElement[] {
  const zoom = Math.max(0.08, viewport.zoom);
  const buffer = 360 / zoom;
  const visibleBox = { x: -viewport.x / zoom - buffer, y: -viewport.y / zoom - buffer, width: Math.max(1, viewportWidth) / zoom + buffer * 2, height: Math.max(1, viewportHeight) / zoom + buffer * 2 };
  const selectedIdSet = new Set(selectedIds);
  const elementsById = new Map(elements.map((element) => [element.id, element]));
  const boundsFor = (element: BoardElement) => getElementRenderBounds(element, (connector, side) => {
    const binding = side === "start" ? connector.startBinding : connector.endBinding;
    const bound = binding?.elementId ? elementsById.get(binding.elementId) : undefined;
    if (!bound || !binding?.anchor) return null;
    const opposite = side === "start" ? connector.endPoint || { x: bound.x + bound.width + 1, y: bound.y + bound.height / 2 } : connector.startPoint || { x: bound.x - 1, y: bound.y + bound.height / 2 };
    return getConnectorEndpoint(bound, binding.anchor, opposite);
  });
  const visibleIds = new Set(elements.filter((element) => {
    if (selectedIdSet.has(element.id) || editingId === element.id) return true;
    const bounds = boundsFor(element);
    return bounds.x < visibleBox.x + visibleBox.width && bounds.x + bounds.width > visibleBox.x && bounds.y < visibleBox.y + visibleBox.height && bounds.y + bounds.height > visibleBox.y;
  }).map((element) => element.id));
  const visibleGroupIds = new Set(elements.filter((element) => visibleIds.has(element.id) && element.groupId).map((element) => element.groupId));
  elements.forEach((element) => {
    if (element.groupId && visibleGroupIds.has(element.groupId)) visibleIds.add(element.id);
    if (element.type === "connector" && ((element.startBinding?.elementId && visibleIds.has(element.startBinding.elementId)) || (element.endBinding?.elementId && visibleIds.has(element.endBinding.elementId)))) visibleIds.add(element.id);
  });
  return sortedElements.filter((element) => visibleIds.has(element.id));
}
