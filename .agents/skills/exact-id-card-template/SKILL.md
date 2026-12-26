---
name: exact-id-card-template
description: >-
  Use when recreating a physical ID card photo or design reference as an exact,
  upload-ready custom CardTemplate JSON in ID Card Studio, ensuring pixel-aligned
  layout, dynamic data binding, Firestore size compliance, and visual overlay verification.
---

# Exact ID Card Template Recreation

Follow this procedure whenever converting a reference photo/mockup into a custom
`CardTemplate` JSON for ID Card Studio (`638 x 1010` portrait or `1010 x 638` landscape).

## 1. Prepare Upright Reference Images
- Convert unsupported formats (e.g., `.HEIC` via `sips -s format jpeg`) and rotate upright.
- Perspective-unwarp both front and back card corners onto exact target dimensions
  (`638 x 1010` portrait or `1010 x 638` landscape from `src/lib/templateAutoFit.ts`).
- Inspect the unwarped PNGs visually to confirm edges are straight and not clipped
  by table reflections or shadows before measuring anything.

## 2. Check Renderer & Schema Constraints First
Before authoring elements, remember these codebase invariants:
- **`staticText` overrides `field`** (`src/components/CardRenderer.tsx`):
  `el.staticText || value || (!isExport && el.field ? ... : '')`.
  Never put `staticText` on a dynamic data field. For mixed prefix + value strings
  (e.g., `Adm no.: I-17/11565`), split into two adjacent text elements.
- **Unsupported `ElementStyle` properties** (`src/types/index.ts`):
  No `borderStyle` (dotted/dashed) and no `fontStyle` (italic). Put curved waves,
  swishes, complex icons, glossy pills, and dotted borders inside
  `backgroundImage` / `backgroundImageBack` (vector SVG rasterized to compact `2x` PNG
  or SVG data URL tested with `html2canvas`).
- **Firestore size headroom** (`src/store/index.ts`):
  Keep total serialized template JSON comfortably under `FIRESTORE_SAFE_DOC_BYTES`
  (`900_000` bytes).
- **Upload validation** (`src/components/TemplateGallery.tsx`):
  Every element must define `id`, `type`, `x`, `y`, `width`, `height`, and `style`.

## 3. Measure Coordinates, Colors & Reuse Repo Assets
- Sample hex colors from clean interior pixels (avoid glare/scratches).
- Measure exact element bounding boxes, baselines, circles, and curve paths from the
  unwarped `638 x 1010` / `1010 x 638` PNGs using Python (`PIL`/`numpy`).
- Check `src/assets/` for existing logos before recreating crests from scratch.

## 4. Visual Verification Loop (Mandatory Before Claiming Match)
1. Validate JSON syntax, required fields, zero `staticText`+`field` collisions, and
   serialized byte size `< 900_000`.
2. Render both Front and Back via the real `CardRenderer` (e.g., local Vite dev server
   + browser screenshot) using representative sample data matching the reference card.
3. Generate **side-by-side** and **50% opacity overlay** images comparing the unwarped
   reference against the rendered card in a scratch directory.
4. Iterate curve paths, positions, font sizes, line-heights, and colors until visual
   alignment holds across all bands, logos, photo frames, badges, barcode, and signature.
5. Swap in a second dummy student row to verify every dynamic field updates cleanly.
