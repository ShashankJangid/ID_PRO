---
name: designer-canvas-stability
description: >-
  Use when editing or debugging the Card Designer canvas, drag/resize hooks,
  snapping guides, selection overlays, toolbar chrome, or live layout advisor
  so clicking and dragging elements remain calm, accurate, and free of jitter.
---

# Designer Canvas Stability Checklist

Apply these invariants whenever changing `CardDesigner.tsx`, `useDragResize.ts`,
`DesignerCanvas.tsx`, `PropertiesPanel.tsx`, or `LayersPanel.tsx`:

## 1. Click vs. Drag Separation
- Never mutate element position or commit undo history on `mousedown`.
- Require a Euclidean movement deadzone (`>= 5px`) before entering active drag/resize.
- Support `Escape` mid-drag to cancel and restore starting bounds cleanly.

## 2. Window-Level Delta Tracking
- Attach `mousemove`/`mouseup` listeners to `window` during active drag/resize so
  releasing outside the canvas can never leave an element stuck to the cursor.
- Compute movement from `{ startMouse, startElement }` deltas divided by `zoom` —
  never recompute from live `getBoundingClientRect()` mid-drag.

## 3. Closest-Target Snapping
- Always select the single nearest snap target (`min |delta|`) rather than breaking
  on the first match in array order.
- Provide an `Alt` / `Option` bypass to free-move without snapping.

## 4. Zero Layout Shift & Smooth 60fps
- Reserve fixed width/space for conditional toolbar controls (`Save`/`Discard`) and
  apply `scrollbar-gutter: stable` on scrollable designer panels and `#designer-canvas`.
- Pause heavy cross-record analysis (`analyzeTemplateLayout`, `evaluateElementWorstCase`)
  while `isDragging` is true and recompute on `mouseup`.
