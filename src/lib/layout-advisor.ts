import type { CardData, CardElement, Organization } from '../types/index.ts';
import { hasDirtyArtifacts, sanitizeFieldValue } from './data-sanitize.ts';
import { computeFittedTextLayout, findEnclosingShape } from './text-fit.ts';

export type AdvisorSeverity = 'error' | 'warning' | 'info';

export type AdvisorIssueKind =
  | 'overflow-box'
  | 'shape-center'
  | 'near-aligned'
  | 'edge-margin'
  | 'shadowed-static'
  | 'dirty-data';

export interface AdvisorIssue {
  id: string;
  kind: AdvisorIssueKind;
  severity: AdvisorSeverity;
  elementId?: string;
  elementLabel: string;
  title: string;
  detail: string;
  fixLabel?: string;
  /** Internal patch metadata used by `applyAdvisorFix` */
  patch?: {
    elementUpdates?: Array<{ id: string; updates: Partial<CardElement> }>;
    sanitizeData?: boolean;
  };
}

function getRawFieldValue(record: CardData, field: CardElement['field'], org?: Organization): string {
  if (!field || field === 'static') return '';
  if (org) {
    if (field === 'orgName') return org.name || '';
    if (field === 'orgAddress') return org.address || '';
    if (field === 'orgPhone') return org.phone || '';
    if (field === 'orgEmail') return org.email || '';
    if (field === 'orgWebsite') return org.website || '';
    if (field === 'orgTagline') return org.tagline || '';
    if (field === 'orgEmergency') return org.emergencyContact || '';
  }
  return record[field] || '';
}

export interface WorstCaseFit {
  recordIndex: number;
  value: string;
  fontSize: number;
  originalFontSize: number;
  shrunk: boolean;
  overflowsWidth: boolean;
  overflowsHeight: boolean;
  checkedRecords: number;
}

/**
 * Evaluate a text element across ALL imported records to find the worst-case (tightest) fit.
 */
export function evaluateElementWorstCase(
  el: CardElement,
  siblingElements: CardElement[],
  records: CardData[],
  org?: Organization
): WorstCaseFit {
  const sampleRecords = records.length > 0 ? records : [];
  if (el.field === 'static' || (!el.field && el.staticText)) {
    const val = el.staticText || '';
    const fit = computeFittedTextLayout(el, val, siblingElements);
    return {
      recordIndex: 0,
      value: val,
      fontSize: fit.fontSize,
      originalFontSize: fit.originalFontSize,
      shrunk: fit.shrunk,
      overflowsWidth: fit.overflowsWidth,
      overflowsHeight: fit.overflowsHeight,
      checkedRecords: 1,
    };
  }

  let worst: WorstCaseFit = {
    recordIndex: 0,
    value: '',
    fontSize: el.style?.fontSize || 14,
    originalFontSize: el.style?.fontSize || 14,
    shrunk: false,
    overflowsWidth: false,
    overflowsHeight: false,
    checkedRecords: sampleRecords.length,
  };

  sampleRecords.forEach((rec, idx) => {
    const raw = getRawFieldValue(rec, el.field, org);
    const val = sanitizeFieldValue(el.field, raw);
    if (!val) return;
    const fit = computeFittedTextLayout(el, val, siblingElements);
    const isWorse =
      (fit.overflowsWidth || fit.overflowsHeight) && !(worst.overflowsWidth || worst.overflowsHeight)
        ? true
        : (fit.overflowsWidth || fit.overflowsHeight) === (worst.overflowsWidth || worst.overflowsHeight) &&
          (fit.fontSize < worst.fontSize || (fit.fontSize === worst.fontSize && val.length > worst.value.length));
    if (isWorse || !worst.value) {
      worst = {
        recordIndex: idx,
        value: val,
        fontSize: fit.fontSize,
        originalFontSize: fit.originalFontSize,
        shrunk: fit.shrunk,
        overflowsWidth: fit.overflowsWidth,
        overflowsHeight: fit.overflowsHeight,
        checkedRecords: sampleRecords.length,
      };
    }
  });

  return worst;
}

/**
 * Analyze a card side for overflow, box centering, near-alignment, bleed margins,
 * shadowed dynamic fields, and dirty imported values.
 */
export function analyzeTemplateLayout(
  elements: CardElement[],
  cardWidth: number,
  cardHeight: number,
  records: CardData[],
  org?: Organization
): AdvisorIssue[] {
  const issues: AdvisorIssue[] = [];
  const SAFE_MARGIN = 10;

  // 1. Check dirty data across imported records (single summary issue)
  let dirtyCount = 0;
  let dirtyExample = '';
  const boundFields = new Set(
    elements
      .filter((el) => el.type === 'text' && el.field && el.field !== 'static')
      .map((el) => el.field!)
  );
  records.forEach((rec, rIdx) => {
    for (const field of boundFields) {
      if (field.startsWith('org')) continue;
      const raw = rec[field];
      if (hasDirtyArtifacts(field, raw)) {
        dirtyCount++;
        if (!dirtyExample) {
          dirtyExample = `Row ${rIdx + 1} ${field}: "${String(raw).slice(0, 42)}"`;
        }
      }
    }
  });
  if (dirtyCount > 0) {
    issues.push({
      id: 'dirty-data',
      kind: 'dirty-data',
      severity: 'warning',
      elementLabel: 'Imported Data',
      title: `${dirtyCount} dirty value(s) detected (NULL / empty commas / .0)`,
      detail: `Example — ${dirtyExample}. Cleaning removes them permanently from stored records.`,
      fixLabel: 'Clean Data',
      patch: { sanitizeData: true },
    });
  }

  // 2. Per-element checks
  for (const el of elements) {
    // 2a. Shadowed dynamic field
    if (el.type === 'text' && el.field && el.field !== 'static' && el.staticText && el.staticText.trim()) {
      issues.push({
        id: `shadowed_${el.id}`,
        kind: 'shadowed-static',
        severity: 'error',
        elementId: el.id,
        elementLabel: el.label,
        title: `Static text overrides "${el.field}"`,
        detail: `Every card will print "${el.staticText}" instead of each person's ${el.field}.`,
        fixLabel: 'Use Dynamic Data',
        patch: {
          elementUpdates: [{ id: el.id, updates: { staticText: undefined } }],
        },
      });
    }

    // 2b. Edge bleed margin check (ignore full-bleed backgrounds & shapes touching edges by design)
    const isFullBleedShape = el.type === 'shape' && (el.width >= cardWidth * 0.85 || el.height >= cardHeight * 0.85);
    if (!isFullBleedShape && (el.type === 'text' || el.type === 'qr' || el.type === 'barcode')) {
      const clampedX = Math.max(SAFE_MARGIN, Math.min(el.x, cardWidth - SAFE_MARGIN - el.width));
      const clampedY = Math.max(SAFE_MARGIN, Math.min(el.y, cardHeight - SAFE_MARGIN - el.height));
      if (
        el.x < SAFE_MARGIN ||
        el.y < SAFE_MARGIN ||
        el.x + el.width > cardWidth - SAFE_MARGIN ||
        el.y + el.height > cardHeight - SAFE_MARGIN
      ) {
        const clampedW = Math.min(el.width, Math.max(20, cardWidth - SAFE_MARGIN * 2));
        issues.push({
          id: `margin_${el.id}`,
          kind: 'edge-margin',
          severity: 'warning',
          elementId: el.id,
          elementLabel: el.label,
          title: 'Too close to card edge',
          detail: `Keep text/codes at least ${SAFE_MARGIN}px inside the cut edge for clean printing.`,
          fixLabel: 'Move Inside',
          patch: {
            elementUpdates: [{ id: el.id, updates: { x: Math.round(clampedX), y: Math.round(clampedY), width: Math.round(clampedW) } }],
          },
        });
      }
    }

    // 2c. Text overflow & enclosing-shape checks
    if (el.type === 'text') {
      const enclosing = findEnclosingShape(el, elements);
      const worst = evaluateElementWorstCase(el, elements, records, org);

      const extendsOutsideShape = Boolean(
        enclosing &&
          (el.x < enclosing.x + 2 ||
            el.x + el.width > enclosing.x + enclosing.width - 2 ||
            el.y < enclosing.y + 2 ||
            el.y + el.height > enclosing.y + enclosing.height - 2)
      );

      if (worst.overflowsWidth || worst.overflowsHeight || extendsOutsideShape) {
        const updates: Partial<CardElement> = {
          style: {
            ...el.style,
            autoFit: el.field === 'address' || el.field === 'orgAddress' ? 'shrink-wrap' : 'shrink',
            paddingX: el.style?.paddingX ?? (enclosing ? 6 : el.style?.backgroundColor ? 8 : 2),
            paddingY: el.style?.paddingY ?? (enclosing ? 2 : el.style?.backgroundColor ? 4 : 0),
          },
        };
        if (enclosing) {
          const pad = 8;
          updates.x = Math.round(enclosing.x + pad);
          updates.width = Math.max(20, Math.round(enclosing.width - pad * 2));
          if (el.y < enclosing.y + 2) updates.y = Math.round(enclosing.y + 4);
          if (el.y + el.height > enclosing.y + enclosing.height - 2) {
            updates.height = Math.max(16, Math.round(enclosing.y + enclosing.height - (updates.y ?? el.y) - 4));
          }
        }
        const reason = worst.value
          ? `Row ${worst.recordIndex + 1} ("${worst.value.slice(0, 28)}") exceeds box bounds.`
          : 'Element bounds extend outside its container box.';
        issues.push({
          id: `overflow_${el.id}`,
          kind: 'overflow-box',
          severity: 'error',
          elementId: el.id,
          elementLabel: el.label,
          title: extendsOutsideShape ? 'Text box extends outside shape' : 'Potential text overflow',
          detail: reason,
          fixLabel: 'Auto-Fit Inside',
          patch: { elementUpdates: [{ id: el.id, updates }] },
        });
      }

      // Check horizontal centering inside enclosing shape (e.g., emergency number in pink box)
      if (enclosing && !extendsOutsideShape) {
        const shapeCx = enclosing.x + enclosing.width / 2;
        const elCx = el.x + el.width / 2;
        const dx = Math.abs(elCx - shapeCx);
        if (dx > 4 && dx < enclosing.width * 0.25) {
          issues.push({
            id: `center_${el.id}`,
            kind: 'shape-center',
            severity: 'info',
            elementId: el.id,
            elementLabel: el.label,
            title: `Off-center inside "${enclosing.label}"`,
            detail: `Shifted ${Math.round(dx)}px from the box center.`,
            fixLabel: 'Center in Box',
            patch: {
              elementUpdates: [
                {
                  id: el.id,
                  updates: {
                    x: Math.round(shapeCx - el.width / 2),
                    style: { ...el.style, textAlign: 'center' },
                  },
                },
              ],
            },
          });
        }
      }
    }
  }

  // 3. Sibling near-alignment check (e.g., Principal vs Admin Head labels slightly offset in Y)
  const alignCandidates = elements.filter(
    (el) => el.type === 'text' && el.width < cardWidth * 0.55
  );
  const flaggedPairs = new Set<string>();
  for (let i = 0; i < alignCandidates.length; i++) {
    for (let j = i + 1; j < alignCandidates.length; j++) {
      const a = alignCandidates[i];
      const b = alignCandidates[j];
      const dy = Math.abs(a.y - b.y);
      // Side-by-side labels (non-overlapping in X) whose top Y differs by 2..14px
      const overlapX = a.x < b.x + b.width && a.x + a.width > b.x;
      if (!overlapX && dy >= 2 && dy <= 14) {
        const pairKey = [a.id, b.id].sort().join('::');
        if (flaggedPairs.has(pairKey)) continue;
        flaggedPairs.add(pairKey);
        const targetY = Math.min(a.y, b.y);
        issues.push({
          id: `align_${pairKey}`,
          kind: 'near-aligned',
          severity: 'info',
          elementId: b.id,
          elementLabel: `${a.label} & ${b.label}`,
          title: `Labels slightly misaligned (${Math.round(dy)}px Y offset)`,
          detail: `"${a.label}" (y=${a.y}) and "${b.label}" (y=${b.y}) look intended to share a baseline.`,
          fixLabel: 'Align Y',
          patch: {
            elementUpdates: [
              { id: a.id, updates: { y: targetY } },
              { id: b.id, updates: { y: targetY } },
            ],
          },
        });
      }
    }
  }

  // Sort: errors first, then warnings, then info
  const rank: Record<AdvisorSeverity, number> = { error: 0, warning: 1, info: 2 };
  return issues.sort((a, b) => rank[a.severity] - rank[b.severity]);
}

/** Apply a single Advisor issue's element patch immutably. */
export function applyAdvisorElementPatch(
  elements: CardElement[],
  issue: AdvisorIssue
): CardElement[] {
  const updates = issue.patch?.elementUpdates;
  if (!updates || updates.length === 0) return elements;
  const byId = new Map(updates.map((u) => [u.id, u.updates]));
  return elements.map((el) => {
    const patch = byId.get(el.id);
    if (!patch) return el;
    return {
      ...el,
      ...patch,
      style: patch.style ? { ...el.style, ...patch.style } : el.style,
    };
  });
}

/** Apply all element patches from an issue list immutably. */
export function applyAllAdvisorElementPatches(
  elements: CardElement[],
  issues: AdvisorIssue[]
): CardElement[] {
  let next = elements;
  for (const issue of issues) {
    next = applyAdvisorElementPatch(next, issue);
  }
  return next;
}
