import assert from 'node:assert';
import test from 'node:test';
import { encodeCode128B } from '../src/lib/barcode.ts';
import {
  sanitizeFilename,
  normalizeHexColor,
  hexToHSL,
  parseLineHeightMultiplier,
  parseSpreadsheetDate,
  createId,
  clampCardDimension,
  isSafeCanvaEmbedUrl,
  sanitizeJsonObject,
} from '../src/lib/format-utils.ts';
import {
  isLocalOrPrivateHost,
  validateTargetUrl,
  resetDomainDecisions,
} from '../src/lib/network-utils.ts';
import {
  autoFitTemplate,
  rescaleElements,
  getStandardDimensions,
} from '../src/lib/templateAutoFit.ts';
import { builtInTemplates } from '../src/templates/built-in.ts';
import {
  EXPORT_GOOGLE_FONTS_HREF,
  CR80_LONG_MM,
  CR80_SHORT_MM,
  computeObjectFitRect,
  shouldRasterizeObjectFit,
  normalizePrimaryFontFamily,
  extractTemplateFonts,
  hasComplexScript,
  dedupeEntryName,
  getBatchExportScale,
  getCR80PdfDimensions,
  injectPngPhysDpi,
} from '../src/lib/export-utils.ts';
import {
  CARD_DOC_ALLOWED_KEYS,
  CARD_STRING_LIMITS,
  FIRESTORE_BATCH_LIMIT,
  MAX_CARD_IMAGE_CHARS,
  isValidFirestoreDocId,
  sanitizeDocId,
  ensureCardIds,
  isValidCardImageForFirestore,
  buildCardDocPayload,
  computeCardDiff,
  chunkItems,
  isCloudUnavailableError,
  mergeRemoteAndLocalCards,
  syncCardsWithDeps,
} from '../src/lib/cloud-cards.ts';
import {
  sanitizeAssetFileName,
  isInlineImageDataUrl,
  isRemoteHttpUrl,
  getImageExtensionFromDataUrl,
  localDataUrlAdapter,
  firebaseStorageAdapter,
  uploadCardPhotoSlots,
} from '../src/lib/storage-adapter.ts';
import fs from 'node:fs';
import {
  normalizeHeader,
  suggestMappings,
  suggestMappingsWithMeta,
} from '../src/lib/column-mapping.ts';
import { matchPhotoFilename, isPhotoSlot, PHOTO_SLOTS } from '../src/lib/photo-slots.ts';
import {
  sanitizeAddress,
  sanitizePhone,
  sanitizeCode,
  sanitizeBloodGroup,
  sanitizeDate,
  sanitizeCardList,
  cleanText,
} from '../src/lib/data-sanitize.ts';
import {
  computeFittedTextLayout,
  findEnclosingShape,
  getResolvedFitMode,
} from '../src/lib/text-fit.ts';
import {
  analyzeTemplateLayout,
  applyAllAdvisorElementPatches,
} from '../src/lib/layout-advisor.ts';
import {
  DRAG_THRESHOLD_PX,
  hasExceededDragThreshold,
  findBestSnap,
  computeDragPosition,
  computeResizeBox,
} from '../src/lib/drag-math.ts';

test('All built-in templates (50+) specify dpi: 300, unique IDs, loaded fonts, valid local assets, and CR80 size', () => {
  assert.ok(builtInTemplates.length >= 50, `expected 50+ built-in templates, got ${builtInTemplates.length}`);
  const seenIds = new Set();
  for (const t of builtInTemplates) {
    assert.ok(!seenIds.has(t.id), `Duplicate template id: ${t.id}`);
    seenIds.add(t.id);
    assert.strictEqual(t.dpi, 300, `Template "${t.id}" must specify dpi: 300`);
    const cardWMm = (t.cardWidth * 25.4) / t.dpi;
    const cardHMm = (t.cardHeight * 25.4) / t.dpi;
    const shortMm = Math.min(cardWMm, cardHMm);
    const longMm = Math.max(cardWMm, cardHMm);
    assert.ok(shortMm > 53 && shortMm < 55, `CR80 short side out of range for ${t.id}: ${shortMm}`);
    assert.ok(longMm > 84 && longMm < 87, `CR80 long side out of range for ${t.id}: ${longMm}`);

    // Verify any local /templates/*.png background exists in public/
    for (const bg of [t.backgroundImage, t.backgroundImageBack]) {
      if (bg && bg.startsWith('/templates/')) {
        const diskPath = new URL(`../public${bg}`, import.meta.url);
        assert.ok(fs.existsSync(diskPath), `Missing background asset ${diskPath} for ${t.id}`);
      }
    }

    // Verify unique element IDs within each template and loaded Google Fonts
    const elIds = new Set();
    const allEls = [...t.frontElements, ...t.backElements];
    for (const el of allEls) {
      assert.ok(!elIds.has(el.id), `Duplicate element id "${el.id}" in template "${t.id}"`);
      elIds.add(el.id);
      if (el.type === 'text' && el.style?.fontFamily) {
        const primary = normalizePrimaryFontFamily(el.style.fontFamily).replace(/\s+/g, '+');
        assert.ok(
          EXPORT_GOOGLE_FONTS_HREF.includes(primary),
          `Template "${t.id}" element "${el.label}" uses unloaded font "${primary}"`
        );
      }
    }
  }
});

test('Built-in templates preserve lineHeight when passed to txt()', () => {
  const withLineHeight = builtInTemplates
    .flatMap((t) => [...t.frontElements, ...t.backElements])
    .filter((el) => el.type === 'text' && el.style?.lineHeight !== undefined);
  assert.ok(withLineHeight.length > 0, 'expected built-in templates with explicit lineHeight');
});

test('Code 128B barcode encoder produces valid bars with quiet zones and checksum', () => {
  const encoded = encodeCode128B('IITJ-2025');
  assert.strictEqual(encoded.text, 'IITJ-2025');
  assert.ok(encoded.bars.length > 20);
  // First bar must start after 10-module leading quiet zone
  assert.strictEqual(encoded.bars[0].x, 10);
  // Last bar must leave 10-module trailing quiet zone
  const last = encoded.bars[encoded.bars.length - 1];
  assert.strictEqual(last.x + last.width + 10, encoded.totalModules);
  // Empty input falls back safely
  const fallback = encodeCode128B('');
  assert.strictEqual(fallback.text, '000000');
});

test('templateAutoFit handles zero/invalid dimensions without NaN or Infinity', () => {
  const sample = {
    id: 'bad',
    name: 'Bad',
    description: '',
    category: 'custom',
    cardWidth: 0,
    cardHeight: 100,
    frontElements: [{ id: 'e1', type: 'text', label: 'X', x: 10, y: 20, width: 50, height: 20, style: {} }],
    backElements: [],
  };
  const fitted = autoFitTemplate(sample);
  assert.strictEqual(fitted.frontElements[0].x, 10);
  const rescaled = rescaleElements(sample.frontElements, 0, 100, 638, 1010);
  assert.strictEqual(rescaled[0].x, 10);
  assert.deepStrictEqual(getStandardDimensions(1010, 638), { w: 1010, h: 638 });
  assert.deepStrictEqual(getStandardDimensions(638, 1010), { w: 638, h: 1010 });
});

test('format-utils: sanitizeFilename, color helpers, lineHeight, createId', () => {
  assert.strictEqual(sanitizeFilename('A/B:C*D?E"F<G>H|I'), 'A_B_C_D_E_F_G_H_I');
  assert.strictEqual(sanitizeFilename('   ', 'fallback'), 'fallback');

  assert.strictEqual(normalizeHexColor('#f0a'), '#ff00aa');
  assert.strictEqual(normalizeHexColor('invalid', '#123456'), '#123456');

  const hsl = hexToHSL('#fff');
  assert.deepStrictEqual(hsl, { h: 0, s: 0, l: 100 });
  const badHsl = hexToHSL('not-a-color');
  assert.ok(Number.isFinite(badHsl.h) && Number.isFinite(badHsl.s) && Number.isFinite(badHsl.l));

  assert.strictEqual(parseLineHeightMultiplier('140%'), 1.4);
  assert.strictEqual(parseLineHeightMultiplier('normal', 1.2), 1.2);
  assert.strictEqual(parseLineHeightMultiplier('invalid', 1.15), 1.15);
  assert.strictEqual(parseLineHeightMultiplier(1.5), 1.5);

  const id1 = createId('el');
  const id2 = createId('el');
  assert.notStrictEqual(id1, id2);
});

test('parseSpreadsheetDate handles pre-1982 serials, avoids false positives, and parses formats', () => {
  // 1975-01-01 in Excel serial date (UTC) is 27395 — previously dropped (< 30000)!
  assert.strictEqual(parseSpreadsheetDate('27395'), '01-01-1975');
  // Street address starting with 5 digits must NOT be parsed as a date
  assert.strictEqual(parseSpreadsheetDate('31234 Main Street'), '31234 Main Street');
  assert.strictEqual(parseSpreadsheetDate('5/6/2025'), '05-06-2025');
  assert.strictEqual(parseSpreadsheetDate('2025-06-05'), '05-06-2025');
});

test('network-utils blocks private/local, decimal/hex/octal IPs, IPv4-mapped IPv6, and untrusted hosts', () => {
  resetDomainDecisions();
  assert.strictEqual(isLocalOrPrivateHost('localhost'), true);
  assert.strictEqual(isLocalOrPrivateHost('127.0.0.1'), true);
  assert.strictEqual(isLocalOrPrivateHost('0177.0.0.1'), true);
  assert.strictEqual(isLocalOrPrivateHost('2130706433'), true);
  assert.strictEqual(isLocalOrPrivateHost('0x7f000001'), true);
  assert.strictEqual(isLocalOrPrivateHost('[::ffff:127.0.0.1]'), true);
  assert.strictEqual(isLocalOrPrivateHost('169.254.169.254'), true);
  assert.strictEqual(isLocalOrPrivateHost('printer.local'), true);
  assert.strictEqual(isLocalOrPrivateHost('example.com'), false);

  assert.throws(() => validateTargetUrl('http://127.0.0.1/secret', { allowPrompt: false }));
  assert.throws(() => validateTargetUrl('file:///etc/passwd', { allowPrompt: false }));
  assert.throws(() => validateTargetUrl('https://untrusted.co.uk/img.png', { allowPrompt: false }));
  assert.doesNotThrow(() => validateTargetUrl('https://api.github.com/users', { allowPrompt: false }));
});

test('export-utils: computeObjectFitRect and shouldRasterizeObjectFit match CSS object-fit math', () => {
  // Wide signature image (400x100) inside a square box (100x100)
  const contain = computeObjectFitRect(400, 100, 100, 100, 'contain');
  assert.deepStrictEqual(contain, { sx: 0, sy: 0, sw: 400, sh: 100, dx: 0, dy: 37.5, dw: 100, dh: 25 });

  // Tall portrait photo (200x400) inside a square box (100x100)
  const cover = computeObjectFitRect(200, 400, 100, 100, 'cover');
  assert.deepStrictEqual(cover, { sx: 0, sy: 100, sw: 200, sh: 200, dx: 0, dy: 0, dw: 100, dh: 100 });

  // Wide landscape photo (400x200) inside a square box (100x100)
  const coverWide = computeObjectFitRect(400, 200, 100, 100, 'cover');
  assert.deepStrictEqual(coverWide, { sx: 100, sy: 0, sw: 200, sh: 200, dx: 0, dy: 0, dw: 100, dh: 100 });

  // scale-down behaves like none when smaller than destination
  const scaleDownSmall = computeObjectFitRect(50, 40, 100, 100, 'scale-down');
  assert.deepStrictEqual(scaleDownSmall, { sx: 0, sy: 0, sw: 50, sh: 40, dx: 25, dy: 30, dw: 50, dh: 40 });

  // Zero/invalid dimensions return all zeros without NaN
  const invalid = computeObjectFitRect(0, 100, 100, 100, 'cover');
  assert.deepStrictEqual(invalid, { sx: 0, sy: 0, sw: 0, sh: 0, dx: 0, dy: 0, dw: 0, dh: 0 });

  assert.strictEqual(shouldRasterizeObjectFit(400, 100, 100, 100, 'contain'), true);
  assert.strictEqual(shouldRasterizeObjectFit(200, 200, 100, 100, 'cover'), false);
  assert.strictEqual(shouldRasterizeObjectFit(400, 100, 100, 100, 'fill'), false);
});

test('export-utils: extractTemplateFonts deduplicates specs and all designer fonts are loaded in index.html & export iframe', () => {
  assert.strictEqual(normalizePrimaryFontFamily("'Plus Jakarta Sans', sans-serif"), 'Plus Jakarta Sans');
  const specs = extractTemplateFonts({
    frontElements: [
      { type: 'text', style: { fontFamily: "'Plus Jakarta Sans', sans-serif", fontWeight: '700' } },
      { type: 'text', style: { fontFamily: "'Plus Jakarta Sans', sans-serif", fontWeight: '700' } },
      { type: 'text', style: { fontFamily: 'monospace', fontWeight: '400' } },
      { type: 'image', style: {} },
    ],
    backElements: [
      { type: 'text', style: { fontFamily: "'Playfair Display', serif", fontWeight: '600' } },
    ],
  });
  assert.deepStrictEqual(specs, [
    { family: 'Plus Jakarta Sans', weight: '700' },
    { family: 'Playfair Display', weight: '600' },
  ]);

  const indexHtml = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  for (const fontName of ['Inter', 'Plus+Jakarta+Sans', 'DM+Sans', 'Playfair+Display', 'Noto+Sans+Devanagari']) {
    assert.ok(EXPORT_GOOGLE_FONTS_HREF.includes(fontName), `Missing ${fontName} in EXPORT_GOOGLE_FONTS_HREF`);
    assert.ok(indexHtml.includes(fontName), `Missing ${fontName} in index.html`);
  }
});

test('security: validateTargetUrl blocks subdomain spoofing, credentials, javascript/data URLs, and IPv6 ULA/link-local', () => {
  resetDomainDecisions();
  assert.throws(() => validateTargetUrl('javascript:alert(1)', { allowPrompt: false }));
  assert.throws(() => validateTargetUrl('data:text/html,<script>alert(1)</script>', { allowPrompt: false }));
  assert.throws(() => validateTargetUrl('https://evil-googleapis.com/img.png', { allowPrompt: false }));
  assert.throws(() => validateTargetUrl('https://127.0.0.1.nip.io/img.png', { allowPrompt: false }));
  assert.strictEqual(isLocalOrPrivateHost('fe80::1'), true);
  assert.strictEqual(isLocalOrPrivateHost('fd12:3456:789a::1'), true);
  assert.strictEqual(isLocalOrPrivateHost('100.64.0.1'), true);
  assert.strictEqual(isLocalOrPrivateHost('192.168.1.1.'), true);
  assert.strictEqual(isLocalOrPrivateHost(''), true);
});

test('format-utils: sanitizeFilename strips path traversal and control characters', () => {
  assert.strictEqual(sanitizeFilename('../../etc/passwd'), 'etc_passwd');
  assert.strictEqual(sanitizeFilename('card\x00name\nline'), 'card_name_line');
  assert.strictEqual(sanitizeFilename('a'.repeat(120)).length, 80);
  assert.strictEqual(sanitizeFilename('...', 'safe'), 'safe');
});

test('barcode: encodeCode128B strips non-ASCII safely and keeps deterministic checksum widths', () => {
  const nonAscii = encodeCode128B('AB\u200B\u0905CD');
  assert.strictEqual(nonAscii.text, 'ABCD');
  const onlyBad = encodeCode128B('\u0905\u0906');
  assert.strictEqual(onlyBad.text, '000000');
  // Every bar must have positive width and remain strictly inside quiet zones
  for (const bar of nonAscii.bars) {
    assert.ok(bar.width >= 1 && bar.width <= 4);
    assert.ok(bar.x >= 10 && bar.x + bar.width <= nonAscii.totalModules - 10);
  }
});

test('network-utils: runWithConcurrency preserves order and enforces concurrency cap', async () => {
  const { runWithConcurrency } = await import('../src/lib/network-utils.ts');
  let active = 0;
  let maxActive = 0;
  const delays = [40, 10, 30, 5, 20];
  const results = await runWithConcurrency(delays, 2, async (ms, idx) => {
    active++;
    maxActive = Math.max(maxActive, active);
    await new Promise((r) => setTimeout(r, ms));
    active--;
    return `item-${idx}`;
  });
  assert.deepStrictEqual(results, ['item-0', 'item-1', 'item-2', 'item-3', 'item-4']);
  assert.ok(maxActive <= 2, `Expected max concurrency <= 2, got ${maxActive}`);
});

test('security helpers: clampCardDimension, isSafeCanvaEmbedUrl, sanitizeJsonObject', () => {
  assert.strictEqual(clampCardDimension('638'), 638);
  assert.strictEqual(clampCardDimension('638px;background:url(evil)'), 638);
  assert.strictEqual(clampCardDimension(-50, 638), 638);
  assert.strictEqual(clampCardDimension(999999, 638), 4000);
  assert.strictEqual(clampCardDimension(10, 638), 100);

  assert.strictEqual(isSafeCanvaEmbedUrl('https://www.canva.com/design/abc/view?embed'), true);
  assert.strictEqual(isSafeCanvaEmbedUrl('https://canva.com/design/abc/view'), true);
  assert.strictEqual(isSafeCanvaEmbedUrl('http://www.canva.com/design/abc/view'), false);
  assert.strictEqual(isSafeCanvaEmbedUrl('https://evil-canva.com/phish'), false);
  assert.strictEqual(isSafeCanvaEmbedUrl('javascript:alert(1)'), false);

  const raw = JSON.parse('{"safe":1,"__proto__":{"polluted":true},"nested":{"constructor":{"x":1},"ok":"yes"}}');
  const cleaned = sanitizeJsonObject(raw);
  assert.strictEqual(cleaned.safe, 1);
  assert.strictEqual(cleaned.nested.ok, 'yes');
  assert.strictEqual(Object.prototype.hasOwnProperty.call(cleaned, '__proto__'), false);
  assert.strictEqual(Object.prototype.hasOwnProperty.call(cleaned.nested, 'constructor'), false);
  assert.strictEqual(({}).polluted, undefined);
});

test('column-mapping: normalizes headers, avoids false matches, resolves globally, and uses sample data', () => {
  assert.strictEqual(normalizeHeader('Emp_Code'), 'emp code');
  assert.strictEqual(normalizeHeader('employee.personal.fullName'), 'full name');
  assert.strictEqual(normalizeHeader('D.O.B.'), 'dob');
  assert.strictEqual(normalizeHeader('Contact No. (Primary)'), 'contact no primary');

  // Complex real-world school/corporate sheet with tricky decoy columns
  const headers = [
    'PIN Code',
    "Father's Name",
    'Emp_Code',
    'Student_Name',
    'Designation',
    'D.O.B.',
    'Col_BG',
    'Contact_No.',
    'Emergency Contact No',
    'Residential Address',
    'Issued On',
    'Valid Upto',
    'Avatar Link',
  ];
  const rows = [
    ['201014', 'Rajesh Kumar', 'IE0213', 'Priya Elizabeth John', 'Principal', '25-05-1972', 'O+', '9319797959', '9958176767', 'Noida Sector 75', '01-04-2026', '31-03-2027', 'https://cdn.example.com/photo1.jpg'],
    ['201014', 'Suresh Sharma', 'IE0214', 'Amit Verma', 'Teacher', '10-10-1985', 'AB+', '9811111111', '9822222222', 'Indirapuram', '01-04-2026', '31-03-2027', 'https://cdn.example.com/photo2.png'],
  ];

  const mapped = suggestMappingsWithMeta(headers, rows);
  const byField = Object.fromEntries(mapped.map((m) => [m.field, m.excelColumn]));

  // Tricky decoys MUST NOT hijack core fields
  assert.strictEqual(byField.code, 'Emp_Code');
  assert.strictEqual(byField.name, 'Student_Name');
  assert.strictEqual(byField.role, 'Designation');
  assert.strictEqual(byField.dob, 'D.O.B.');
  assert.strictEqual(byField.blood, 'Col_BG'); // Inferred from O+ / AB+ content!
  assert.strictEqual(byField.contact, 'Contact_No.');
  assert.strictEqual(byField.emergency, 'Emergency Contact No');
  assert.strictEqual(byField.address, 'Residential Address');
  assert.strictEqual(byField.issued, 'Issued On');
  assert.strictEqual(byField.valid, 'Valid Upto');
  assert.strictEqual(byField.photo, 'Avatar Link'); // Inferred from image URLs!

  // Ensure exact 1-to-1 assignment (no duplicate field or header mappings)
  const fields = mapped.map((m) => m.field);
  const cols = mapped.map((m) => m.excelColumn);
  assert.strictEqual(new Set(fields).size, fields.length);
  assert.strictEqual(new Set(cols).size, cols.length);

  // Backward-compatible suggestMappings returns clean { excelColumn, field } pairs
  const simple = suggestMappings(headers, rows);
  assert.strictEqual(simple.length, mapped.length);
});

test('multi-photo slots match exact, suffix, prefix, and subfolder filenames without cross-hijacking', () => {
  const codeMap = new Map([
    ['ie0213', 0],
    ['i-17-11565', 1],
  ]);

  assert.deepStrictEqual(matchPhotoFilename('IE0213.jpg', codeMap), { cardIndex: 0, slot: 'photo' });
  assert.deepStrictEqual(matchPhotoFilename('IE0213_father.png', codeMap), { cardIndex: 0, slot: 'fatherPhoto' });
  assert.deepStrictEqual(matchPhotoFilename('IE0213-MOTHER.jpeg', codeMap), { cardIndex: 0, slot: 'motherPhoto' });
  assert.deepStrictEqual(matchPhotoFilename('I-17-11565_m.jpg', codeMap), { cardIndex: 1, slot: 'motherPhoto' });
  assert.deepStrictEqual(matchPhotoFilename('I-17-11565_f.jpg', codeMap), { cardIndex: 1, slot: 'fatherPhoto' });
  assert.deepStrictEqual(matchPhotoFilename('father_IE0213.jpg', codeMap), { cardIndex: 0, slot: 'fatherPhoto' });
  assert.deepStrictEqual(matchPhotoFilename('mother-IE0213.webp', codeMap), { cardIndex: 0, slot: 'motherPhoto' });
  assert.deepStrictEqual(matchPhotoFilename('IE0213_guardian.jpg', codeMap), { cardIndex: 0, slot: 'guardianPhoto' });
  assert.deepStrictEqual(matchPhotoFilename('IE0213.jpg', codeMap, 'photos/father/IE0213.jpg'), { cardIndex: 0, slot: 'fatherPhoto' });
  assert.deepStrictEqual(matchPhotoFilename('IE0213.jpg', codeMap, 'parents/mother/IE0213.jpg'), { cardIndex: 0, slot: 'motherPhoto' });
  assert.strictEqual(matchPhotoFilename('unknown_999.jpg', codeMap), null);
  assert.strictEqual(isPhotoSlot('fatherPhoto'), true);
  assert.strictEqual(isPhotoSlot('logo'), false);
  assert.ok(PHOTO_SLOTS.length >= 4);

  // Column auto-mapping distinguishes student, father, mother, and guardian photo columns cleanly
  const mapped = suggestMappingsWithMeta([
    'Admission No',
    'Student Name',
    'Student Photo',
    'Father Photo URL',
    'Mother Photo URL',
    'Guardian Photo',
  ]);
  const byField = Object.fromEntries(mapped.map((m) => [m.field, m.excelColumn]));
  assert.strictEqual(byField.photo, 'Student Photo');
  assert.strictEqual(byField.fatherPhoto, 'Father Photo URL');
  assert.strictEqual(byField.motherPhoto, 'Mother Photo URL');
  assert.strictEqual(byField.guardianPhoto, 'Guardian Photo');
});

test('data-sanitize removes NULL, empty commas, Excel floats, and normalizes fields', () => {
  // Exact user bug: trailing ", , , NULL" in address
  assert.strictEqual(
    sanitizeAddress('M308, 9 FLOOR, SPS HEIGHTS, KANAWANI VILLAGE, INDIRAPURAM, GHAZIABAD, U.P. 201010, , , NULL'),
    'M308, 9 FLOOR, SPS HEIGHTS, KANAWANI VILLAGE, INDIRAPURAM, GHAZIABAD, U.P. 201010'
  );
  assert.strictEqual(sanitizeAddress({ a: 'Line 1', b: null, c: 'NULL', d: '', e: 'Noida' }), 'Line 1, Noida');
  assert.strictEqual(sanitizeAddress('Sector 3, , Vaishali\n, NULL, \nGhaziabad, NA'), 'Sector 3, Vaishali\nGhaziabad');

  assert.strictEqual(cleanText('NULL'), '');
  assert.strictEqual(cleanText('undefined'), '');
  assert.strictEqual(cleanText('  N/A  '), '');
  assert.strictEqual(cleanText('NaN'), '');

  // Phones keep international prefixes while stripping Excel artifacts
  assert.strictEqual(sanitizePhone('00971522035532'), '00971522035532');
  assert.strictEqual(sanitizePhone('+91 93119 90014'), '+91 93119 90014');
  assert.strictEqual(sanitizePhone('9818478560.0'), '9818478560');
  assert.strictEqual(sanitizePhone('9.81848E+09'), '9818480000');
  assert.strictEqual(sanitizePhone('NULL'), '');

  // Code, blood group, dates
  assert.strictEqual(sanitizeCode('12345.0'), '12345');
  assert.strictEqual(sanitizeCode('SESC191'), 'SESC191');
  assert.strictEqual(sanitizeBloodGroup('o + '), 'O+');
  assert.strictEqual(sanitizeBloodGroup('ab -ve'), 'AB-');
  assert.strictEqual(sanitizeBloodGroup('NULL'), '');
  assert.strictEqual(sanitizeDate('00-00-0000'), '');
  assert.strictEqual(sanitizeDate('1900-01-01'), '');
  assert.strictEqual(sanitizeDate('NULL'), '');
  assert.strictEqual(sanitizeDate('1997-12-11'), '11-12-1997');

  const { records, cleanedCount } = sanitizeCardList([
    {
      name: 'DANA AMJAD GHAZI ALSANI',
      role: 'Head Operations-AI',
      code: 'SESC191',
      address: '201010, , , NULL',
      blood: 'o +',
      emergency: '00971522035532',
    },
  ]);
  assert.strictEqual(records[0].address, '201010');
  assert.strictEqual(records[0].blood, 'O+');
  assert.strictEqual(records[0].emergency, '00971522035532');
  assert.ok(cleanedCount >= 2);
});

test('text-fit auto-shrinks emergency phone, long name, and multi-line address inside bounds', () => {
  const pinkBox = {
    id: 'pink_box',
    type: 'shape',
    label: 'Emergency Box',
    x: 110,
    y: 620,
    width: 340,
    height: 80,
    zIndex: 2,
    style: { shapeType: 'rounded-rect', backgroundColor: '#f8a5a5', borderRadius: 12 },
  };
  const emergEl = {
    id: 'emerg_txt',
    type: 'text',
    field: 'emergency',
    label: 'Emergency Number',
    x: 120,
    y: 655,
    width: 180,
    height: 30,
    zIndex: 5,
    style: { fontSize: 28, fontWeight: '700', color: '#000' },
  };

  assert.strictEqual(getResolvedFitMode(emergEl), 'shrink');
  assert.strictEqual(findEnclosingShape(emergEl, [pinkBox, emergEl])?.id, 'pink_box');

  const emergFit = computeFittedTextLayout(emergEl, '00971522035532', [pinkBox, emergEl]);
  assert.strictEqual(emergFit.shrunk, true);
  assert.ok(emergFit.fontSize < 28 && emergFit.fontSize >= 8);
  assert.strictEqual(emergFit.overflowsWidth, false);

  const nameEl = {
    id: 'name_txt',
    type: 'text',
    field: 'name',
    label: 'Name',
    x: 100,
    y: 450,
    width: 240,
    height: 34,
    zIndex: 5,
    style: { fontSize: 26, fontWeight: '800', textTransform: 'uppercase' },
  };
  const nameFit = computeFittedTextLayout(nameEl, 'DANA AMJAD GHAZI ALSANI', [nameEl]);
  assert.strictEqual(nameFit.shrunk, true);
  assert.strictEqual(nameFit.overflowsWidth, false);

  const addrEl = {
    id: 'addr_txt',
    type: 'text',
    field: 'address',
    label: 'Address',
    x: 120,
    y: 520,
    width: 220,
    height: 44,
    zIndex: 5,
    style: { fontSize: 16, lineHeight: 1.2 },
  };
  assert.strictEqual(getResolvedFitMode(addrEl), 'shrink-wrap');
  const addrFit = computeFittedTextLayout(
    addrEl,
    'M308, 9 FLOOR, SPS HEIGHTS, KANAWANI VILLAGE, INDIRAPURAM, GHAZIABAD, U.P. 201010',
    [addrEl]
  );
  assert.strictEqual(addrFit.shrunk, true);
  assert.ok(addrFit.fontSize < 16);
});

test('layout-advisor detects dirty data, shadowed static text, near-aligned labels, and fixes them', () => {
  const elements = [
    {
      id: 'sig_left_lbl',
      type: 'text',
      field: 'static',
      staticText: 'Principal',
      label: 'Principal',
      x: 60,
      y: 880,
      width: 120,
      height: 28,
      zIndex: 5,
      style: { fontSize: 18, fontWeight: '700' },
    },
    {
      id: 'sig_right_lbl',
      type: 'text',
      field: 'static',
      staticText: 'Admin Head',
      label: 'Admin Head',
      x: 420,
      y: 888,
      width: 120,
      height: 28,
      zIndex: 5,
      style: { fontSize: 18, fontWeight: '700' },
    },
    {
      id: 'bad_addr',
      type: 'text',
      field: 'address',
      staticText: 'Hardcoded',
      label: 'Address',
      x: 60,
      y: 500,
      width: 300,
      height: 60,
      zIndex: 5,
      style: { fontSize: 14 },
    },
  ];
  const records = [
    { name: 'Test', role: 'Staff', code: 'E1', address: '201010, , , NULL' },
  ];

  const issues = analyzeTemplateLayout(elements, 638, 1010, records);
  const kinds = new Set(issues.map((i) => i.kind));
  assert.ok(kinds.has('dirty-data'));
  assert.ok(kinds.has('shadowed-static'));
  assert.ok(kinds.has('near-aligned'));

  const fixed = applyAllAdvisorElementPatches(elements, issues);
  const fixedAddr = fixed.find((e) => e.id === 'bad_addr');
  const fixedLeft = fixed.find((e) => e.id === 'sig_left_lbl');
  const fixedRight = fixed.find((e) => e.id === 'sig_right_lbl');
  assert.strictEqual(fixedAddr.staticText, undefined);
  assert.strictEqual(fixedLeft.y, fixedRight.y);
});

test('drag-math enforces click-vs-drag threshold, closest-target snap, Alt bypass, and clamping', () => {
  // Click wiggle under threshold must NOT initiate drag
  assert.strictEqual(hasExceededDragThreshold(100, 100, 102, 103, DRAG_THRESHOLD_PX), false);
  // Intentional drag >= 5px initiates drag
  assert.strictEqual(hasExceededDragThreshold(100, 100, 105, 100, DRAG_THRESHOLD_PX), true);
  assert.strictEqual(hasExceededDragThreshold(100, 100, 103, 104, DRAG_THRESHOLD_PX), true);

  // Closest-target snap picks distance=1 over earlier distance=3
  const snap = findBestSnap(100, [
    { val: 103, guide: 103 },
    { val: 101, guide: 101 },
    { val: 96, guide: 96 },
  ], 4);
  assert.deepStrictEqual(snap, { val: 101, guide: 101 });
  assert.strictEqual(findBestSnap(100, [{ val: 106, guide: 106 }], 4), null);

  // Delta-based drag + Alt bypass + bounds clamping
  const siblings = [
    { id: 'a', type: 'text', label: 'A', x: 50, y: 50, width: 100, height: 30, style: {} },
    { id: 'b', type: 'shape', label: 'B', x: 100, y: 120, width: 100, height: 30, style: {} },
    { id: 'c', type: 'shape', label: 'C', x: 103, y: 120, width: 100, height: 30, style: {} },
  ];
  const snapped = computeDragPosition(
    { x: 50, y: 50, width: 100, height: 30 },
    { x: 0, y: 0 },
    { x: 51, y: 0 },
    1,
    638,
    1010,
    'a',
    siblings,
    false
  );
  // Moving +51 => x=101; closer to x=100 (dist 1) than x=103 (dist 2)!
  assert.strictEqual(snapped.x, 100);

  const freeMove = computeDragPosition(
    { x: 50, y: 50, width: 100, height: 30 },
    { x: 0, y: 0 },
    { x: 51, y: 0 },
    1,
    638,
    1010,
    'a',
    siblings,
    true
  );
  assert.strictEqual(freeMove.x, 101);
  assert.strictEqual(freeMove.guides.length, 0);

  // Clamps cleanly inside card bounds
  const clamped = computeDragPosition(
    { x: 500, y: 950, width: 100, height: 30 },
    { x: 0, y: 0 },
    { x: 500, y: 500 },
    1,
    638,
    1010,
    'a',
    siblings,
    true
  );
  assert.strictEqual(clamped.x, 538);
  assert.strictEqual(clamped.y, 980);

  // Resize enforces minimum size and snaps cleanly
  const resized = computeResizeBox(
    'right',
    { x: 50, y: 50, width: 100, height: 30 },
    { x: 0, y: 0 },
    { x: -200, y: 0 },
    1,
    638,
    1010,
    'a',
    siblings,
    true
  );
  assert.strictEqual(resized.box.width, 15);
});

test('export-utils: hasComplexScript, dedupeEntryName, and getBatchExportScale protect bulk exports', () => {
  assert.strictEqual(hasComplexScript('Hello World 123'), false);
  assert.strictEqual(hasComplexScript('DEVANSH GROVER'), false);
  assert.strictEqual(hasComplexScript('नमस्ते भारत'), true);
  assert.strictEqual(hasComplexScript('مرحبا'), true);
  assert.strictEqual(hasComplexScript('שלום'), true);

  const used = new Set();
  assert.strictEqual(dedupeEntryName('EMP01_Rahul', 'pdf', used), 'EMP01_Rahul.pdf');
  assert.strictEqual(dedupeEntryName('EMP01_Rahul', 'pdf', used), 'EMP01_Rahul_2.pdf');
  assert.strictEqual(dedupeEntryName('emp01_rahul', 'PDF', used), 'emp01_rahul_3.pdf');
  assert.strictEqual(dedupeEntryName('   ', 'png', used), 'card.png');

  assert.strictEqual(getBatchExportScale('compressed', 600, 'pdf'), 2);
  assert.strictEqual(getBatchExportScale('original', 100, 'pdf'), 3);
  assert.strictEqual(getBatchExportScale('original', 1000, 'pdf'), 2);
  assert.strictEqual(getBatchExportScale('original', 50, 'png'), 3);
  assert.strictEqual(getBatchExportScale('original', 200, 'png'), 2);
  assert.strictEqual(getBatchExportScale('original', 600, 'png'), 2);
});

test('cloud-cards: doc IDs, allow-list payloads, photo guards, diffs, chunking, and merge logic', () => {
  assert.strictEqual(isValidFirestoreDocId('c_IE0213'), true);
  assert.strictEqual(isValidFirestoreDocId('..'), false);
  assert.strictEqual(isValidFirestoreDocId('.'), false);
  assert.strictEqual(isValidFirestoreDocId('bad/slash'), false);
  assert.strictEqual(isValidFirestoreDocId('a'.repeat(129)), false);
  assert.strictEqual(sanitizeDocId('../evil/id with spaces', 'fallback'), 'evil_id_with_spaces');
  assert.strictEqual(sanitizeDocId('___', 'card_7'), 'card_7');

  // ensureCardIds preserves valid unique IDs and deduplicates collisions
  const withIds = ensureCardIds([
    { id: 'custom_1', name: 'A', role: 'R', code: 'DUP' },
    { name: 'B', role: 'R', code: 'DUP' },
    { name: 'C', role: 'R', code: 'DUP' },
    { name: 'D', role: 'R', code: '' },
  ]);
  assert.strictEqual(withIds[0].id, 'custom_1');
  assert.strictEqual(withIds[1].id, 'c_DUP');
  assert.strictEqual(withIds[2].id, 'c_DUP_2');
  assert.strictEqual(withIds[3].id, 'card_4');
  assert.strictEqual(new Set(withIds.map((c) => c.id)).size, 4);

  // Image validation strictly matches firestore.rules (blocks SVG and >500k chars)
  assert.strictEqual(isValidCardImageForFirestore('https://firebasestorage.googleapis.com/a.jpg'), true);
  assert.strictEqual(isValidCardImageForFirestore('data:image/jpeg;base64,abc123'), true);
  assert.strictEqual(isValidCardImageForFirestore('data:image/svg+xml;base64,PHN2Zz4='), false);
  assert.strictEqual(isValidCardImageForFirestore('javascript:alert(1)'), false);
  assert.strictEqual(isValidCardImageForFirestore('data:image/png;base64,' + 'a'.repeat(MAX_CARD_IMAGE_CHARS)), false);

  const { payload, skippedInlinePhotos } = buildCardDocPayload(
    {
      id: 'c_1',
      name: 'N'.repeat(250),
      role: 'Staff',
      code: 'E1',
      address: 'Indirapuram',
      photo: 'https://cdn.example.com/p.jpg',
      fatherPhoto: 'data:image/svg+xml;base64,PHN2Zz4=',
      motherPhoto: 'data:image/png;base64,' + 'a'.repeat(MAX_CARD_IMAGE_CHARS),
      extraUnknownKey: 'should-be-stripped',
      createdAt: 'not-a-date',
    },
    'c_1',
    '2026-12-27T08:00:00.000Z'
  );
  assert.strictEqual(payload.name.length, CARD_STRING_LIMITS.name);
  assert.strictEqual('extraUnknownKey' in payload, false);
  assert.strictEqual('createdAt' in payload, false);
  assert.strictEqual(payload.photo, 'https://cdn.example.com/p.jpg');
  assert.deepStrictEqual(skippedInlinePhotos.sort(), ['fatherPhoto', 'motherPhoto']);

  // Merge prefers remote subcollection when present, keeps real local cards when remote empty
  const def = { name: 'Sample', role: 'Role', code: 'DEMO-001' };
  const realLocal = [{ name: 'Alice', role: 'Lead', code: 'A1' }];
  const remote = [{ id: 'r1', name: 'Bob', role: 'Dev', code: 'B1' }];
  assert.strictEqual(mergeRemoteAndLocalCards(remote, realLocal, def)[0].name, 'Bob');
  assert.strictEqual(mergeRemoteAndLocalCards([], realLocal, def)[0].name, 'Alice');
  assert.strictEqual(mergeRemoteAndLocalCards([], [def], def)[0].code, 'DEMO-001');

  // Error classification for graceful offline/billing fallback
  assert.strictEqual(isCloudUnavailableError({ code: 'permission-denied' }), true);
  assert.strictEqual(isCloudUnavailableError({ code: 'storage/unauthorized' }), true);
  assert.strictEqual(isCloudUnavailableError({ status: 403, message: 'requires billing' }), true);
  assert.strictEqual(isCloudUnavailableError(new Error('client is offline')), true);
  assert.strictEqual(isCloudUnavailableError(new Error('random bug')), false);

  assert.strictEqual(chunkItems(Array.from({ length: 1001 }, (_, i) => i), FIRESTORE_BATCH_LIMIT).length, 3);
});

test('storage-adapter: sanitizes filenames, detects data URLs, and uploads only inline photo slots', async () => {
  assert.strictEqual(sanitizeAssetFileName('../../my photo (1).png'), 'my_photo_1_.png');
  assert.match(sanitizeAssetFileName('...'), /^asset_\d+\.webp$/);
  assert.strictEqual(isInlineImageDataUrl('data:image/jpeg;base64,/9j/4AAQ'), true);
  assert.strictEqual(isInlineImageDataUrl('https://example.com/a.jpg'), false);
  assert.strictEqual(isRemoteHttpUrl('https://example.com/a.jpg'), true);
  assert.strictEqual(isRemoteHttpUrl('data:image/png;base64,abc'), false);
  assert.strictEqual(getImageExtensionFromDataUrl('data:image/jpeg;base64,abc'), 'jpg');
  assert.strictEqual(getImageExtensionFromDataUrl('data:image/webp;base64,abc'), 'webp');

  const localRes = await localDataUrlAdapter.saveImage('u1', 'photos', 'a.jpg', 'data:image/jpeg;base64,abc');
  assert.strictEqual(localRes.isRemote, false);
  assert.strictEqual(localRes.url, 'data:image/jpeg;base64,abc');

  // Without userId, firebaseStorageAdapter cleanly falls back locally
  const fbFallback = await firebaseStorageAdapter.saveImage(null, 'photos', 'a.jpg', 'data:image/jpeg;base64,abc');
  assert.strictEqual(fbFallback.isRemote, false);
  assert.strictEqual(fbFallback.fallbackUsed, true);

  // uploadCardPhotoSlots uploads inline slots only, skips HTTPS URLs, keeps failed slots intact
  const uploaded = [];
  const fakeCloudAdapter = {
    mode: 'firebase-storage',
    async saveImage(userId, category, fileName, data) {
      uploaded.push({ userId, category, fileName });
      if (fileName.includes('motherPhoto')) {
        return { url: data, isRemote: false, fallbackUsed: true };
      }
      return { url: `https://storage.example.com/${userId}/${fileName}`, isRemote: true };
    },
  };
  const updatedCard = await uploadCardPhotoSlots(
    'user_123',
    {
      id: 'c_42',
      name: 'Riya',
      role: 'Student',
      code: 'S42',
      photo: 'data:image/jpeg;base64,photoBytes',
      fatherPhoto: 'https://already-remote.example.com/father.jpg',
      motherPhoto: 'data:image/png;base64,motherBytes',
    },
    fakeCloudAdapter
  );
  assert.strictEqual(uploaded.length, 2);
  assert.strictEqual(updatedCard.photo, 'https://storage.example.com/user_123/c_42_photo.jpg');
  assert.strictEqual(updatedCard.fatherPhoto, 'https://already-remote.example.com/father.jpg');
  assert.strictEqual(updatedCard.motherPhoto, 'data:image/png;base64,motherBytes');
});

test('600-card Phase 2 stress test: batch diff, incremental update, graceful fallback, and 1,200 unique ZIP names', async () => {
  const start = performance.now();
  const baseCards = ensureCardIds(
    Array.from({ length: 600 }, (_, i) => ({
      name: i % 10 === 0 ? 'देव सिंह' : `Student ${i % 50}`,
      role: 'Student',
      code: i < 20 ? 'DUP-CODE' : `S-${i}`,
      address: `Tower ${i}, Sector 62, Noida`,
      photo: i === 5
        ? 'data:image/svg+xml;base64,PHN2Zz4='
        : i === 9
          ? 'data:image/png;base64,' + 'x'.repeat(MAX_CARD_IMAGE_CHARS)
          : 'data:image/jpeg;base64,ok',
    }))
  );

  // 1. Initial sync writes 600 docs across 2 batches (400 + 200) and skips 2 invalid photos
  const batches = [];
  const res1 = await syncCardsWithDeps('uid_test', [], baseCards, {
    commitOps: async (_uid, ops) => {
      assert.ok(ops.length <= FIRESTORE_BATCH_LIMIT);
      batches.push(ops);
    },
    now: () => '2026-12-27T08:00:00.000Z',
  });
  assert.strictEqual(res1.status, 'synced');
  assert.strictEqual(res1.written, 600);
  assert.strictEqual(res1.deleted, 0);
  assert.strictEqual(res1.skippedPhotos, 2);
  assert.deepStrictEqual(batches.map((b) => b.length), [400, 200]);

  // 2. No-op sync executes 0 batch commits
  let noopCommits = 0;
  const resNoop = await syncCardsWithDeps('uid_test', res1.syncedCards, res1.syncedCards, {
    commitOps: async () => { noopCommits++; },
  });
  assert.strictEqual(resNoop.status, 'synced');
  assert.strictEqual(noopCommits, 0);

  // 3. Edit 1 card + delete 2 cards => exactly 1 upsert and 2 deletes
  const edited = res1.syncedCards.slice(0, 598).map((c, idx) =>
    idx === 123 ? { ...c, role: 'Head Boy' } : c
  );
  const diff = computeCardDiff(res1.syncedCards, edited);
  assert.strictEqual(diff.upserts.length, 1);
  assert.strictEqual(diff.deletes.length, 2);

  const editBatches = [];
  const res2 = await syncCardsWithDeps('uid_test', res1.syncedCards, edited, {
    commitOps: async (_uid, ops) => { editBatches.push(ops); },
    now: () => '2026-12-27T08:01:00.000Z',
  });
  assert.strictEqual(res2.status, 'synced');
  assert.strictEqual(res2.written, 1);
  assert.strictEqual(res2.deleted, 2);
  assert.strictEqual(editBatches.length, 1);

  // 4. Billing / permission error falls back cleanly to local-only without throwing
  const resFallback = await syncCardsWithDeps('uid_test', [], baseCards.slice(0, 2), {
    commitOps: async () => {
      throw { code: 'permission-denied', message: 'requires billing' };
    },
  });
  assert.strictEqual(resFallback.status, 'local-only');
  assert.strictEqual(resFallback.written, 0);
  assert.strictEqual(resFallback.syncedCards.length, 2);

  // 5. 600 cards * 2 faces = 1,200 unique ZIP entry filenames despite duplicate codes
  const used = new Set();
  for (const card of baseCards) {
    dedupeEntryName(`${card.code}_${card.name}_front`, 'png', used);
    dedupeEntryName(`${card.code}_${card.name}_back`, 'png', used);
  }
  assert.strictEqual(used.size, 1200);
  assert.ok(performance.now() - start < 2000, '600-card simulation should finish swiftly');
});

test('Phase 2 rules and Firebase config stay strictly aligned with cloud-cards allow-list', () => {
  const firestoreRules = fs.readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
  const storageRules = fs.readFileSync(new URL('../storage.rules', import.meta.url), 'utf8');
  const firebaseJson = JSON.parse(fs.readFileSync(new URL('../firebase.json', import.meta.url), 'utf8'));
  const firebaserc = JSON.parse(fs.readFileSync(new URL('../.firebaserc', import.meta.url), 'utf8'));

  // Extract allowedKeys inside isValidCard(...)
  const cardSection = firestoreRules.match(/function isValidCard\([\s\S]*?let allowedKeys = \[([\s\S]*?)\];/);
  assert.ok(cardSection, 'Expected isValidCard allowedKeys in firestore.rules');
  const ruleKeys = Array.from(cardSection[1].matchAll(/'([^']+)'/g), (m) => m[1]);
  for (const key of CARD_DOC_ALLOWED_KEYS) {
    assert.ok(ruleKeys.includes(key), `Key "${key}" in CARD_DOC_ALLOWED_KEYS missing from firestore.rules isValidCard`);
  }

  assert.ok(firestoreRules.includes('allow read, write: if false;'), 'firestore.rules must default deny');
  assert.ok(storageRules.includes('request.auth != null && request.auth.uid == userId'), 'storage.rules must be owner-only');
  assert.ok(storageRules.includes('allow read, write: if false;'), 'storage.rules must default deny');
  assert.strictEqual(firebaseJson.firestore.rules, 'firestore.rules');
  assert.strictEqual(firebaseJson.storage.rules, 'storage.rules');
  assert.strictEqual(firebaserc.projects.default, 'id-card-login');
});

test('CR80 / ISO/IEC 7810 ID-1 dimensions and PNG pHYs DPI metadata match 85.60 x 53.98 mm exactly', () => {
  assert.deepStrictEqual(getCR80PdfDimensions(1010, 638), {
    cardW: CR80_LONG_MM,
    cardH: CR80_SHORT_MM,
    orientation: 'landscape',
  });
  assert.deepStrictEqual(getCR80PdfDimensions(638, 1010), {
    cardW: CR80_SHORT_MM,
    cardH: CR80_LONG_MM,
    orientation: 'portrait',
  });
  // Missing dimensions safely default to portrait CR80 instead of 96 DPI blowup
  assert.deepStrictEqual(getCR80PdfDimensions(undefined, undefined), {
    cardW: 53.98,
    cardH: 85.6,
    orientation: 'portrait',
  });

  // autoFitTemplate fills missing dpi with 300
  const noDpi = autoFitTemplate({
    id: 't1',
    name: 'No DPI',
    description: '',
    category: 'custom',
    cardWidth: 638,
    cardHeight: 1010,
    frontElements: [],
    backElements: [],
  });
  assert.strictEqual(noDpi.dpi, 300);

  // Build minimal valid PNG (1276 x 2020 px = 2x portrait card)
  const png = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, // signature
    0x00, 0x00, 0x00, 0x0d, // IHDR length = 13
    0x49, 0x48, 0x44, 0x52, // "IHDR"
    0x00, 0x00, 0x04, 0xfc, // width = 1276
    0x00, 0x00, 0x07, 0xe4, // height = 2020
    8, 6, 0, 0, 0, // bit depth/color/etc
    0, 0, 0, 0, // dummy IHDR CRC
    0x00, 0x00, 0x00, 0x00, // IDAT len = 0
    0x49, 0x44, 0x41, 0x54, // "IDAT"
    0, 0, 0, 0, // dummy IDAT CRC
  ]);

  const tagged = injectPngPhysDpi(png, CR80_SHORT_MM, CR80_LONG_MM);
  assert.strictEqual(tagged.length, png.length + 21);
  const view = new DataView(tagged.buffer);
  assert.strictEqual(view.getUint32(33, false), 9); // pHYs len
  assert.strictEqual(String.fromCharCode(tagged[37], tagged[38], tagged[39], tagged[40]), 'pHYs');
  const ppmX = view.getUint32(41, false);
  const ppmY = view.getUint32(45, false);
  assert.strictEqual(tagged[49], 1); // unit = meter
  assert.ok(Math.abs((1276 / ppmX) * 1000 - CR80_SHORT_MM) < 0.01);
  assert.ok(Math.abs((2020 / ppmY) * 1000 - CR80_LONG_MM) < 0.01);

  // Re-injecting with landscape replaces existing pHYs instead of duplicating
  const retagged = injectPngPhysDpi(tagged, CR80_LONG_MM, CR80_SHORT_MM);
  assert.strictEqual(retagged.length, tagged.length);
  const rView = new DataView(retagged.buffer);
  const rPpmX = rView.getUint32(41, false);
  assert.ok(Math.abs((1276 / rPpmX) * 1000 - CR80_LONG_MM) < 0.01);

  // Non-PNG bytes pass through untouched
  const junk = new Uint8Array([1, 2, 3]);
  assert.strictEqual(injectPngPhysDpi(junk, 85.6, 53.98), junk);
});
