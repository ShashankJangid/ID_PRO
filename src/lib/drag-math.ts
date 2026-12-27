import type { CardElement } from '../types/index.ts';

export const DRAG_THRESHOLD_PX = 5;
export const SNAP_THRESHOLD_PX = 4;
export const MIN_ELEMENT_SIZE = 15;

export interface BoxDims {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SnapTarget {
  val: number;
  guide: number;
}

export interface GuideLine {
  x?: number;
  y?: number;
}

/** Return true once pointer movement exceeds the click-vs-drag deadzone. */
export function hasExceededDragThreshold(
  startX: number,
  startY: number,
  currX: number,
  currY: number,
  threshold: number = DRAG_THRESHOLD_PX
): boolean {
  const dx = currX - startX;
  const dy = currY - startY;
  return dx * dx + dy * dy >= threshold * threshold;
}

/**
 * Pick the SINGLE closest snap target within `threshold` (eliminating jitter
 * caused by breaking on the first target in array order).
 */
export function findBestSnap(
  value: number,
  targets: SnapTarget[],
  threshold: number = SNAP_THRESHOLD_PX
): SnapTarget | null {
  let best: SnapTarget | null = null;
  let bestDist = threshold + 1e-6;

  for (const t of targets) {
    const dist = Math.abs(value - t.val);
    if (dist <= threshold && dist < bestDist) {
      bestDist = dist;
      best = t;
    }
  }
  return best;
}

/** Build snap target lists from card edges/center and sibling elements (excluding locked?). */
export function buildMoveSnapTargets(
  elW: number,
  elH: number,
  cardW: number,
  cardH: number,
  draggedId: string,
  elements: CardElement[]
): { xTargets: SnapTarget[]; yTargets: SnapTarget[] } {
  const xTargets: SnapTarget[] = [
    { val: 0, guide: 0 },
    { val: (cardW - elW) / 2, guide: cardW / 2 },
    { val: cardW - elW, guide: cardW },
  ];
  const yTargets: SnapTarget[] = [
    { val: 0, guide: 0 },
    { val: (cardH - elH) / 2, guide: cardH / 2 },
    { val: cardH - elH, guide: cardH },
  ];

  for (const other of elements) {
    if (other.id === draggedId) continue;
    xTargets.push(
      { val: other.x, guide: other.x },
      { val: other.x + other.width, guide: other.x + other.width },
      { val: other.x - elW, guide: other.x },
      { val: other.x + (other.width - elW) / 2, guide: other.x + other.width / 2 }
    );
    yTargets.push(
      { val: other.y, guide: other.y },
      { val: other.y + other.height, guide: other.y + other.height },
      { val: other.y - elH, guide: other.y },
      { val: other.y + (other.height - elH) / 2, guide: other.y + other.height / 2 }
    );
  }

  return { xTargets, yTargets };
}

/**
 * Pure delta-based drag positioning (immune to live getBoundingClientRect() shifts
 * caused by scrollbars or toolbar changes).
 */
export function computeDragPosition(
  startEl: BoxDims,
  startMouse: { x: number; y: number },
  currMouse: { x: number; y: number },
  zoom: number,
  cardW: number,
  cardH: number,
  draggedId: string,
  elements: CardElement[],
  disableSnap: boolean = false,
  snapThreshold: number = SNAP_THRESHOLD_PX
): { x: number; y: number; guides: GuideLine[] } {
  const safeZoom = zoom > 0 ? zoom : 1;
  let x = startEl.x + (currMouse.x - startMouse.x) / safeZoom;
  let y = startEl.y + (currMouse.y - startMouse.y) / safeZoom;

  // Clamp strictly inside card bounds
  x = Math.min(Math.max(0, x), Math.max(0, cardW - startEl.width));
  y = Math.min(Math.max(0, y), Math.max(0, cardH - startEl.height));

  const guides: GuideLine[] = [];
  if (!disableSnap) {
    const { xTargets, yTargets } = buildMoveSnapTargets(
      startEl.width,
      startEl.height,
      cardW,
      cardH,
      draggedId,
      elements
    );
    const snapX = findBestSnap(x, xTargets, snapThreshold);
    if (snapX) {
      x = snapX.val;
      guides.push({ x: snapX.guide });
    }
    const snapY = findBestSnap(y, yTargets, snapThreshold);
    if (snapY) {
      y = snapY.val;
      guides.push({ y: snapY.guide });
    }
  }

  return {
    x: Math.round(x),
    y: Math.round(y),
    guides,
  };
}

/**
 * Pure delta-based resize box computation using closest-target edge snapping.
 */
export function computeResizeBox(
  handle: string,
  startEl: BoxDims,
  startMouse: { x: number; y: number },
  currMouse: { x: number; y: number },
  zoom: number,
  cardW: number,
  cardH: number,
  draggedId: string,
  elements: CardElement[],
  disableSnap: boolean = false,
  snapThreshold: number = SNAP_THRESHOLD_PX
): { box: BoxDims; guides: GuideLine[] } {
  const safeZoom = zoom > 0 ? zoom : 1;
  const dx = (currMouse.x - startMouse.x) / safeZoom;
  const dy = (currMouse.y - startMouse.y) / safeZoom;

  let x = startEl.x;
  let y = startEl.y;
  let width = startEl.width;
  let height = startEl.height;
  const guides: GuideLine[] = [];

  const xEdgeTargets: SnapTarget[] = [
    { val: 0, guide: 0 },
    { val: cardW, guide: cardW },
  ];
  const yEdgeTargets: SnapTarget[] = [
    { val: 0, guide: 0 },
    { val: cardH, guide: cardH },
  ];
  for (const other of elements) {
    if (other.id === draggedId) continue;
    xEdgeTargets.push(
      { val: other.x, guide: other.x },
      { val: other.x + other.width, guide: other.x + other.width }
    );
    yEdgeTargets.push(
      { val: other.y, guide: other.y },
      { val: other.y + other.height, guide: other.y + other.height }
    );
  }

  if (handle.includes('right')) {
    let rightEdge = Math.min(cardW, startEl.x + Math.max(MIN_ELEMENT_SIZE, startEl.width + dx));
    if (!disableSnap) {
      const snap = findBestSnap(rightEdge, xEdgeTargets, snapThreshold);
      if (snap && snap.val - startEl.x >= MIN_ELEMENT_SIZE) {
        rightEdge = snap.val;
        guides.push({ x: snap.guide });
      }
    }
    width = Math.max(MIN_ELEMENT_SIZE, rightEdge - startEl.x);
  } else if (handle.includes('left')) {
    const maxLeft = startEl.x + startEl.width - MIN_ELEMENT_SIZE;
    let leftEdge = Math.max(0, Math.min(maxLeft, startEl.x + dx));
    if (!disableSnap) {
      const snap = findBestSnap(leftEdge, xEdgeTargets, snapThreshold);
      if (snap && snap.val <= maxLeft && snap.val >= 0) {
        leftEdge = snap.val;
        guides.push({ x: snap.guide });
      }
    }
    x = leftEdge;
    width = Math.max(MIN_ELEMENT_SIZE, startEl.x + startEl.width - x);
  }

  if (handle.includes('bottom')) {
    let bottomEdge = Math.min(cardH, startEl.y + Math.max(MIN_ELEMENT_SIZE, startEl.height + dy));
    if (!disableSnap) {
      const snap = findBestSnap(bottomEdge, yEdgeTargets, snapThreshold);
      if (snap && snap.val - startEl.y >= MIN_ELEMENT_SIZE) {
        bottomEdge = snap.val;
        guides.push({ y: snap.guide });
      }
    }
    height = Math.max(MIN_ELEMENT_SIZE, bottomEdge - startEl.y);
  } else if (handle.includes('top')) {
    const maxTop = startEl.y + startEl.height - MIN_ELEMENT_SIZE;
    let topEdge = Math.max(0, Math.min(maxTop, startEl.y + dy));
    if (!disableSnap) {
      const snap = findBestSnap(topEdge, yEdgeTargets, snapThreshold);
      if (snap && snap.val <= maxTop && snap.val >= 0) {
        topEdge = snap.val;
        guides.push({ y: snap.guide });
      }
    }
    y = topEdge;
    height = Math.max(MIN_ELEMENT_SIZE, startEl.y + startEl.height - y);
  }

  return {
    box: {
      x: Math.round(x),
      y: Math.round(y),
      width: Math.round(width),
      height: Math.round(height),
    },
    guides,
  };
}
