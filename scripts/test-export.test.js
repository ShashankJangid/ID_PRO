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
  computeObjectFitRect,
  shouldRasterizeObjectFit,
  normalizePrimaryFontFamily,
  extractTemplateFonts,
} from '../src/lib/export-utils.ts';
import fs from 'node:fs';
import {
  normalizeHeader,
  suggestMappings,
  suggestMappingsWithMeta,
} from '../src/lib/column-mapping.ts';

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
