import type { CardTemplate, CardElement, ElementStyle } from '../types/index.ts';

type Cat = CardTemplate['category'];

const SANS = "'Plus Jakarta Sans', 'Inter', sans-serif";
const DM = "'DM Sans', 'Inter', sans-serif";
const SERIF = "'Playfair Display', serif";

function makeBuilders(prefix: string) {
  let c = 0;
  const uid = (tag: string) => `${prefix}_${tag}_${++c}`;

  const txt = (
    label: string,
    field: CardElement['field'],
    x: number,
    y: number,
    width: number,
    height: number,
    opts: {
      fontSize?: number;
      fontFamily?: string;
      fontWeight?: ElementStyle['fontWeight'];
      color?: string;
      textAlign?: ElementStyle['textAlign'];
      letterSpacing?: number;
      lineHeight?: number;
      textTransform?: ElementStyle['textTransform'];
      staticText?: string;
      backgroundColor?: string;
      borderRadius?: number;
      zIndex?: number;
    } = {}
  ): CardElement => ({
    id: uid('t'),
    type: 'text',
    field,
    staticText: opts.staticText,
    label,
    x,
    y,
    width,
    height,
    zIndex: opts.zIndex ?? 10,
    style: {
      fontSize: opts.fontSize ?? 18,
      fontFamily: opts.fontFamily ?? SANS,
      fontWeight: opts.fontWeight ?? '500',
      color: opts.color ?? '#0f172a',
      textAlign: opts.textAlign ?? 'left',
      letterSpacing: opts.letterSpacing ?? 0,
      lineHeight: opts.lineHeight ?? 1.2,
      textTransform: opts.textTransform ?? 'none',
      backgroundColor: opts.backgroundColor,
      borderRadius: opts.borderRadius,
    },
  });

  const shape = (
    label: string,
    x: number,
    y: number,
    width: number,
    height: number,
    opts: {
      backgroundColor?: string;
      gradient?: string;
      borderRadius?: number;
      shapeType?: ElementStyle['shapeType'];
      borderWidth?: number;
      borderColor?: string;
      opacity?: number;
      zIndex?: number;
    } = {}
  ): CardElement => ({
    id: uid('s'),
    type: 'shape',
    label,
    x,
    y,
    width,
    height,
    zIndex: opts.zIndex ?? 1,
    style: {
      backgroundColor: opts.backgroundColor,
      gradient: opts.gradient,
      borderRadius: opts.borderRadius ?? 0,
      shapeType: opts.shapeType ?? 'rectangle',
      borderWidth: opts.borderWidth,
      borderColor: opts.borderColor,
      opacity: opts.opacity,
    },
  });

  const img = (
    label: string,
    imageSource: CardElement['imageSource'],
    x: number,
    y: number,
    width: number,
    height: number,
    opts: {
      borderRadius?: number;
      borderWidth?: number;
      borderColor?: string;
      objectFit?: ElementStyle['objectFit'];
      zIndex?: number;
    } = {}
  ): CardElement => ({
    id: uid('i'),
    type: 'image',
    imageSource,
    label,
    x,
    y,
    width,
    height,
    zIndex: opts.zIndex ?? 8,
    style: {
      borderRadius: opts.borderRadius ?? 0,
      borderWidth: opts.borderWidth,
      borderColor: opts.borderColor,
      objectFit: opts.objectFit ?? 'cover',
    },
  });

  const qr = (
    x: number,
    y: number,
    size: number,
    opts: { backgroundColor?: string; borderRadius?: number; zIndex?: number } = {}
  ): CardElement => ({
    id: uid('q'),
    type: 'qr',
    label: 'QR Code',
    x,
    y,
    width: size,
    height: size,
    zIndex: opts.zIndex ?? 10,
    style: {
      backgroundColor: opts.backgroundColor ?? '#ffffff',
      borderRadius: opts.borderRadius ?? 10,
    },
  });

  const bc = (
    x: number,
    y: number,
    width: number,
    height: number,
    opts: { backgroundColor?: string; color?: string; zIndex?: number } = {}
  ): CardElement => ({
    id: uid('b'),
    type: 'barcode',
    field: 'code',
    label: 'Barcode',
    x,
    y,
    width,
    height,
    zIndex: opts.zIndex ?? 10,
    style: {
      backgroundColor: opts.backgroundColor ?? '#ffffff',
      color: opts.color ?? '#0f172a',
    },
  });

  return { txt, shape, img, qr, bc };
}

// ═══════════════════════════════════════════════════════════════════════
// ARCHETYPE 1: SPLIT SIDEBAR VERTICAL (Portrait 638×1010)
// Bold vertical color rail on the left + editorial right-side stack
// ═══════════════════════════════════════════════════════════════════════
interface SidebarSpec {
  id: string;
  name: string;
  description: string;
  category: Cat;
  primary: string;
  accent: string;
  surface: string;
  ink: string;
  muted: string;
  roleLabel?: string;
}

function buildSidebar(s: SidebarSpec): CardTemplate {
  const { txt, shape, img, qr, bc } = makeBuilders(s.id);
  return {
    id: s.id,
    name: s.name,
    description: s.description,
    category: s.category,
    cardWidth: 638,
    cardHeight: 1010,
    dpi: 300,
    isBuiltIn: true,
    frontElements: [
      shape('Surface', 0, 0, 638, 1010, { backgroundColor: s.surface, zIndex: 0 }),
      shape('Left Spine', 0, 0, 96, 1010, { backgroundColor: s.primary, zIndex: 1 }),
      shape('Accent Pip', 0, 0, 96, 18, { backgroundColor: s.accent, zIndex: 2 }),
      shape('Accent Bottom', 0, 964, 96, 46, { backgroundColor: s.accent, zIndex: 2 }),
      shape('Spine Rule', 96, 0, 4, 1010, { backgroundColor: s.accent, zIndex: 2 }),
      img('Org Logo', 'logo', 16, 48, 64, 64, { objectFit: 'contain', zIndex: 10 }),
      // Right content rail (x=136, width=458)
      txt('Org Name', 'orgName', 136, 56, 458, 36, { fontSize: 25, fontWeight: '800', color: s.primary, textTransform: 'uppercase', letterSpacing: 0.8 }),
      txt('Tagline', 'orgTagline', 136, 94, 458, 24, { fontSize: 14, fontWeight: '500', color: s.muted }),
      shape('Photo Frame', 136, 152, 268, 304, { backgroundColor: s.surface, borderRadius: 20, borderWidth: 3, borderColor: s.primary, zIndex: 4 }),
      img('Photo', 'photo', 144, 160, 252, 288, { borderRadius: 14, objectFit: 'cover', zIndex: 8 }),
      // Vertical ID chip beside portrait
      shape('ID Accent Bar', 430, 152, 164, 118, { backgroundColor: s.primary, borderRadius: 16, zIndex: 4 }),
      txt('ID Micro', undefined, 444, 174, 136, 20, { staticText: 'ID CODE', fontSize: 11, fontWeight: '700', color: s.accent, letterSpacing: 2, zIndex: 10 }),
      txt('ID Code', 'code', 444, 198, 136, 36, { fontSize: 22, fontWeight: '800', color: '#ffffff', letterSpacing: 0.5, zIndex: 10 }),
      shape('Blood Chip', 430, 290, 164, 80, { backgroundColor: '#fee2e2', borderRadius: 14, borderWidth: 1, borderColor: '#fecaca', zIndex: 4 }),
      txt('Blood Micro', undefined, 444, 304, 136, 18, { staticText: 'BLOOD', fontSize: 11, fontWeight: '700', color: '#b91c1c', letterSpacing: 1.5, zIndex: 10 }),
      txt('Blood Value', 'blood', 444, 324, 136, 32, { fontSize: 26, fontWeight: '800', color: '#991b1b', zIndex: 10 }),
      // Name + Role
      txt('Full Name', 'name', 136, 496, 458, 50, { fontSize: 36, fontWeight: '800', color: s.ink, lineHeight: 1.12 }),
      txt('Role', 'role', 136, 550, 458, 32, { fontSize: 20, fontWeight: '700', color: s.primary, textTransform: 'uppercase', letterSpacing: 2 }),
      shape('Divider', 136, 600, 458, 2, { backgroundColor: '#cbd5e1', zIndex: 3 }),
      // Metadata grid
      txt('DOB Label', undefined, 136, 626, 160, 20, { staticText: 'DATE OF BIRTH', fontSize: 11, fontWeight: '700', color: s.muted, letterSpacing: 1.5 }),
      txt('DOB Value', 'dob', 136, 648, 220, 28, { fontSize: 19, fontWeight: '600', color: s.ink }),
      txt('Valid Label', undefined, 376, 626, 218, 20, { staticText: 'VALID UPTO', fontSize: 11, fontWeight: '700', color: s.muted, letterSpacing: 1.5 }),
      txt('Valid Value', 'valid', 376, 648, 218, 28, { fontSize: 19, fontWeight: '600', color: s.ink }),
      txt('Contact Label', undefined, 136, 700, 220, 20, { staticText: 'PHONE NUMBER', fontSize: 11, fontWeight: '700', color: s.muted, letterSpacing: 1.5 }),
      txt('Contact Value', 'contact', 136, 722, 458, 28, { fontSize: 20, fontWeight: '600', color: s.ink }),
      // Crisp barcode base
      shape('Barcode Box', 136, 822, 458, 100, { backgroundColor: '#ffffff', borderRadius: 12, borderWidth: 1, borderColor: '#e2e8f0', zIndex: 3 }),
      bc(158, 838, 414, 68, { color: s.ink, zIndex: 10 }),
    ],
    backElements: [
      shape('Back Surface', 0, 0, 638, 1010, { backgroundColor: s.surface, zIndex: 0 }),
      shape('Top Band', 0, 0, 638, 118, { backgroundColor: s.primary, zIndex: 1 }),
      shape('Top Accent', 0, 118, 638, 8, { backgroundColor: s.accent, zIndex: 2 }),
      txt('Back Header', undefined, 54, 42, 530, 34, { staticText: 'CREDENTIAL TERMS & VERIFICATION', fontSize: 19, fontWeight: '800', color: '#ffffff', textAlign: 'center', letterSpacing: 2 }),
      txt('Terms', undefined, 60, 168, 518, 126, {
        staticText: '• This identification card remains the property of the issuing organization.\n• It must be displayed visibly while on premises and is non-transferable.\n• If found, please contact the office or scan the QR code below.',
        fontSize: 16,
        fontWeight: '500',
        color: s.ink,
        lineHeight: 1.55,
      }),
      shape('Addr Box', 60, 326, 518, 112, { backgroundColor: '#f1f5f9', borderRadius: 14, borderWidth: 1, borderColor: '#e2e8f0', zIndex: 2 }),
      txt('Addr Label', undefined, 82, 344, 474, 20, { staticText: 'ADDRESS', fontSize: 12, fontWeight: '700', color: s.primary, letterSpacing: 1.5 }),
      txt('Addr Val', 'address', 82, 370, 474, 58, { fontSize: 16, fontWeight: '500', color: s.ink, lineHeight: 1.35 }),
      shape('Emerg Box', 60, 464, 518, 88, { backgroundColor: '#fee2e2', borderRadius: 14, borderWidth: 1, borderColor: '#fecaca', zIndex: 2 }),
      txt('Emerg Label', undefined, 60, 478, 518, 20, { staticText: 'EMERGENCY CONTACT', fontSize: 12, fontWeight: '700', color: '#b91c1c', textAlign: 'center', letterSpacing: 1.8 }),
      txt('Emerg Val', 'emergency', 60, 502, 518, 34, { fontSize: 26, fontWeight: '800', color: '#7f1d1d', textAlign: 'center', letterSpacing: 1 }),
      qr(76, 616, 178, { backgroundColor: '#ffffff', borderRadius: 12 }),
      txt('QR Hint', undefined, 76, 804, 178, 20, { staticText: 'SCAN TO VERIFY', fontSize: 11, fontWeight: '700', color: s.muted, textAlign: 'center', letterSpacing: 1.2 }),
      img('Sig1', 'signature1', 310, 646, 240, 84, { objectFit: 'contain', zIndex: 8 }),
      shape('Sig1 Line', 310, 740, 240, 2, { backgroundColor: s.primary, zIndex: 3 }),
      txt('Sig1 Label', undefined, 310, 748, 240, 24, { staticText: 'Authorized Signatory', fontSize: 14, fontWeight: '700', color: s.primary, textAlign: 'center' }),
      shape('Footer', 0, 944, 638, 66, { backgroundColor: s.primary, zIndex: 1 }),
      txt('Web', 'orgWebsite', 48, 964, 542, 26, { fontSize: 16, fontWeight: '600', color: '#ffffff', textAlign: 'center', letterSpacing: 0.6 }),
    ],
  };
}

// ═══════════════════════════════════════════════════════════════════════
// ARCHETYPE 2: SWISS EDITORIAL MINIMAL (Portrait 638×1010)
// Generous whitespace, sharp hairline grid, refined serif/sans contrast
// ═══════════════════════════════════════════════════════════════════════
interface MinimalSpec {
  id: string;
  name: string;
  description: string;
  bg: string;
  ink: string;
  accent: string;
  rule: string;
  muted: string;
  serif?: boolean;
}

function buildMinimal(s: MinimalSpec): CardTemplate {
  const { txt, shape, img, qr, bc } = makeBuilders(s.id);
  const titleFont = s.serif ? SERIF : SANS;
  return {
    id: s.id,
    name: s.name,
    description: s.description,
    category: 'minimal',
    cardWidth: 638,
    cardHeight: 1010,
    dpi: 300,
    isBuiltIn: true,
    frontElements: [
      shape('Base', 0, 0, 638, 1010, { backgroundColor: s.bg, zIndex: 0 }),
      shape('Top Hairline Accent', 0, 0, 638, 10, { backgroundColor: s.accent, zIndex: 2 }),
      // Top Swiss masthead
      txt('Org Name', 'orgName', 56, 52, 412, 34, { fontSize: 22, fontWeight: '700', fontFamily: titleFont, color: s.ink, letterSpacing: 0.6 }),
      txt('Tagline', 'orgTagline', 56, 86, 412, 22, { fontSize: 13, fontWeight: '500', color: s.muted }),
      img('Org Logo', 'logo', 514, 46, 68, 68, { objectFit: 'contain', zIndex: 10 }),
      shape('Header Rule', 56, 132, 526, 1, { backgroundColor: s.rule, zIndex: 2 }),
      // Clean square-framed portrait
      img('Photo', 'photo', 56, 168, 320, 384, { borderRadius: 6, borderWidth: 1, borderColor: s.rule, objectFit: 'cover', zIndex: 8 }),
      // Right vertical editorial index
      txt('Issued Label', undefined, 404, 172, 178, 18, { staticText: 'ISSUED', fontSize: 11, fontWeight: '700', color: s.muted, letterSpacing: 2 }),
      txt('Issued Val', 'issued', 404, 194, 178, 26, { fontSize: 17, fontWeight: '600', color: s.ink }),
      shape('Mini Rule 1', 404, 240, 178, 1, { backgroundColor: s.rule, zIndex: 2 }),
      txt('Valid Label', undefined, 404, 260, 178, 18, { staticText: 'VALID THRU', fontSize: 11, fontWeight: '700', color: s.muted, letterSpacing: 2 }),
      txt('Valid Val', 'valid', 404, 282, 178, 26, { fontSize: 17, fontWeight: '600', color: s.ink }),
      shape('Mini Rule 2', 404, 328, 178, 1, { backgroundColor: s.rule, zIndex: 2 }),
      txt('Blood Label', undefined, 404, 348, 178, 18, { staticText: 'BLOOD GROUP', fontSize: 11, fontWeight: '700', color: s.muted, letterSpacing: 2 }),
      txt('Blood Val', 'blood', 404, 370, 178, 32, { fontSize: 24, fontWeight: '800', color: s.accent }),
      shape('Mini Rule 3', 404, 424, 178, 1, { backgroundColor: s.rule, zIndex: 2 }),
      txt('Code Label', undefined, 404, 444, 178, 18, { staticText: 'ID NUMBER', fontSize: 11, fontWeight: '700', color: s.muted, letterSpacing: 2 }),
      txt('Code Val', 'code', 404, 466, 178, 30, { fontSize: 20, fontWeight: '800', color: s.ink, letterSpacing: 0.6 }),
      // Large editorial name + role
      txt('Full Name', 'name', 56, 600, 526, 56, { fontSize: 40, fontWeight: '700', fontFamily: titleFont, color: s.ink, lineHeight: 1.12 }),
      txt('Role', 'role', 56, 662, 526, 30, { fontSize: 18, fontWeight: '600', color: s.accent, textTransform: 'uppercase', letterSpacing: 2.2 }),
      shape('Footer Rule', 56, 720, 526, 1, { backgroundColor: s.rule, zIndex: 2 }),
      txt('Phone', 'contact', 56, 742, 300, 26, { fontSize: 18, fontWeight: '500', color: s.ink }),
      txt('DOB', 'dob', 382, 742, 200, 26, { fontSize: 18, fontWeight: '500', color: s.muted, textAlign: 'right' }),
      // Barcode strip
      bc(56, 842, 526, 92, { backgroundColor: s.bg, color: s.ink, zIndex: 8 }),
    ],
    backElements: [
      shape('Base', 0, 0, 638, 1010, { backgroundColor: s.bg, zIndex: 0 }),
      shape('Top Bar', 0, 0, 638, 10, { backgroundColor: s.accent, zIndex: 2 }),
      txt('Back Title', undefined, 56, 76, 526, 32, { staticText: 'Identification Policy', fontSize: 26, fontWeight: '700', fontFamily: titleFont, color: s.ink }),
      shape('Rule', 56, 126, 96, 3, { backgroundColor: s.accent, zIndex: 2 }),
      txt('Terms', undefined, 56, 160, 526, 130, {
        staticText: 'This credential is issued exclusively for the named cardholder and remains the property of the organization.\n\nIf lost or found, please return to the issuing office or scan the verification code below.',
        fontSize: 16,
        fontWeight: '400',
        color: s.muted,
        lineHeight: 1.55,
      }),
      shape('Sep 1', 56, 326, 526, 1, { backgroundColor: s.rule, zIndex: 2 }),
      txt('Addr Label', undefined, 56, 356, 526, 18, { staticText: 'ADDRESS', fontSize: 11, fontWeight: '700', color: s.muted, letterSpacing: 2 }),
      txt('Addr Val', 'address', 56, 382, 526, 76, { fontSize: 17, fontWeight: '500', color: s.ink, lineHeight: 1.4 }),
      shape('Sep 2', 56, 480, 526, 1, { backgroundColor: s.rule, zIndex: 2 }),
      txt('Emerg Label', undefined, 56, 508, 526, 18, { staticText: 'EMERGENCY CONTACT', fontSize: 11, fontWeight: '700', color: s.accent, letterSpacing: 2 }),
      txt('Emerg Val', 'emergency', 56, 534, 526, 34, { fontSize: 26, fontWeight: '700', color: s.ink }),
      qr(56, 650, 176, { backgroundColor: '#ffffff', borderRadius: 6 }),
      img('Sig1', 'signature1', 352, 680, 230, 80, { objectFit: 'contain', zIndex: 8 }),
      shape('Sig Line', 352, 770, 230, 1, { backgroundColor: s.ink, zIndex: 3 }),
      txt('Sig Label', undefined, 352, 780, 230, 24, { staticText: 'Authorized Signature', fontSize: 13, fontWeight: '600', color: s.muted, textAlign: 'center' }),
      txt('Footer Web', 'orgWebsite', 56, 926, 526, 24, { fontSize: 14, fontWeight: '500', color: s.muted, textAlign: 'center', letterSpacing: 0.6 }),
    ],
  };
}

// ═══════════════════════════════════════════════════════════════════════
// ARCHETYPE 3: MEDICAL & CLINICAL PASS (Portrait 638×1010)
// Crisp hospital header, cross emblem, high-visibility blood & role pill
// ═══════════════════════════════════════════════════════════════════════
interface MedicalSpec {
  id: string;
  name: string;
  description: string;
  primary: string;
  accent: string;
  tint: string;
}

function buildMedical(s: MedicalSpec): CardTemplate {
  const { txt, shape, img, qr, bc } = makeBuilders(s.id);
  return {
    id: s.id,
    name: s.name,
    description: s.description,
    category: 'medical',
    cardWidth: 638,
    cardHeight: 1010,
    dpi: 300,
    isBuiltIn: true,
    frontElements: [
      shape('White Base', 0, 0, 638, 1010, { backgroundColor: '#ffffff', zIndex: 0 }),
      shape('Clinical Header', 0, 0, 638, 176, { backgroundColor: s.primary, zIndex: 1 }),
      shape('Accent Stripe', 0, 176, 638, 10, { backgroundColor: s.accent, zIndex: 2 }),
      // Minimal geometric medical cross in top-right header
      shape('Cross H', 536, 66, 64, 22, { backgroundColor: '#ffffff', borderRadius: 4, opacity: 0.92, zIndex: 4 }),
      shape('Cross V', 557, 45, 22, 64, { backgroundColor: '#ffffff', borderRadius: 4, opacity: 0.92, zIndex: 4 }),
      img('Hospital Logo', 'logo', 40, 42, 74, 74, { objectFit: 'contain', zIndex: 10 }),
      txt('Hospital Name', 'orgName', 128, 46, 392, 42, { fontSize: 26, fontWeight: '800', color: '#ffffff', lineHeight: 1.15 }),
      txt('Hospital Sub', 'orgTagline', 128, 92, 392, 26, { fontSize: 14, fontWeight: '500', color: '#e2e8f0' }),
      // Photo + framing halo
      shape('Photo Ring', 184, 222, 270, 270, { shapeType: 'circle', backgroundColor: s.tint, borderWidth: 6, borderColor: s.primary, zIndex: 4 }),
      img('Photo', 'photo', 196, 234, 246, 246, { borderRadius: 999, objectFit: 'cover', zIndex: 8 }),
      // Staff Identity
      txt('Full Name', 'name', 44, 520, 550, 48, { fontSize: 36, fontWeight: '800', color: '#0f172a', textAlign: 'center', lineHeight: 1.12 }),
      txt('Role Pill', 'role', 139, 578, 360, 44, {
        fontSize: 18,
        fontWeight: '800',
        color: '#ffffff',
        backgroundColor: s.primary,
        borderRadius: 999,
        textAlign: 'center',
        textTransform: 'uppercase',
        letterSpacing: 2,
        lineHeight: 1.85,
      }),
      // Clinical Info Cards
      shape('Info Tint Box', 54, 650, 530, 152, { backgroundColor: s.tint, borderRadius: 16, borderWidth: 1, borderColor: '#cbd5e1', zIndex: 2 }),
      txt('ID L', undefined, 82, 672, 160, 20, { staticText: 'STAFF ID', fontSize: 12, fontWeight: '700', color: s.primary, letterSpacing: 1.4 }),
      txt('ID V', 'code', 82, 694, 210, 28, { fontSize: 21, fontWeight: '800', color: '#0f172a' }),
      txt('BG L', undefined, 356, 672, 190, 20, { staticText: 'BLOOD GROUP', fontSize: 12, fontWeight: '700', color: '#b91c1c', letterSpacing: 1.4 }),
      txt('BG V', 'blood', 356, 694, 190, 30, { fontSize: 24, fontWeight: '800', color: '#b91c1c' }),
      txt('Ph L', undefined, 82, 740, 200, 20, { staticText: 'MOBILE', fontSize: 12, fontWeight: '700', color: s.primary, letterSpacing: 1.4 }),
      txt('Ph V', 'contact', 82, 762, 230, 26, { fontSize: 19, fontWeight: '600', color: '#0f172a' }),
      txt('Val L', undefined, 356, 740, 190, 20, { staticText: 'VALID UPTO', fontSize: 12, fontWeight: '700', color: s.primary, letterSpacing: 1.4 }),
      txt('Val V', 'valid', 356, 762, 190, 26, { fontSize: 19, fontWeight: '600', color: '#0f172a' }),
      // Barcode
      bc(119, 846, 400, 82, { color: '#0f172a', zIndex: 10 }),
      shape('Bottom Bar', 0, 976, 638, 34, { backgroundColor: s.primary, zIndex: 2 }),
    ],
    backElements: [
      shape('White Base', 0, 0, 638, 1010, { backgroundColor: '#ffffff', zIndex: 0 }),
      shape('Top Band', 0, 0, 638, 104, { backgroundColor: s.primary, zIndex: 1 }),
      txt('Back Head', undefined, 50, 36, 538, 32, { staticText: 'MEDICAL STAFF IDENTIFICATION', fontSize: 20, fontWeight: '800', color: '#ffffff', textAlign: 'center', letterSpacing: 1.8 }),
      shape('Accent Line', 0, 104, 638, 8, { backgroundColor: s.accent, zIndex: 2 }),
      txt('Terms', undefined, 60, 152, 518, 134, {
        staticText: '• Official hospital credential — wear visibly during all clinical shifts.\n• Non-transferable. Report loss immediately to Hospital Security.\n• Found cards should be returned to Administration or scanned below.',
        fontSize: 16,
        fontWeight: '500',
        color: '#334155',
        lineHeight: 1.55,
      }),
      txt('DOB L', undefined, 60, 320, 220, 20, { staticText: 'DATE OF BIRTH', fontSize: 12, fontWeight: '700', color: s.primary, letterSpacing: 1.4 }),
      txt('DOB V', 'dob', 60, 344, 240, 28, { fontSize: 20, fontWeight: '700', color: '#0f172a' }),
      txt('Iss L', undefined, 338, 320, 240, 20, { staticText: 'ISSUED ON', fontSize: 12, fontWeight: '700', color: s.primary, letterSpacing: 1.4 }),
      txt('Iss V', 'issued', 338, 344, 240, 28, { fontSize: 20, fontWeight: '700', color: '#0f172a' }),
      shape('Emerg Box', 60, 412, 518, 96, { backgroundColor: '#fee2e2', borderRadius: 16, borderWidth: 2, borderColor: '#fca5a5', zIndex: 2 }),
      txt('Emerg Title', undefined, 60, 430, 518, 22, { staticText: 'EMERGENCY / MEDICAL DESK', fontSize: 13, fontWeight: '800', color: '#b91c1c', textAlign: 'center', letterSpacing: 1.6 }),
      txt('Emerg Num', 'emergency', 60, 456, 518, 36, { fontSize: 28, fontWeight: '800', color: '#7f1d1d', textAlign: 'center' }),
      qr(239, 558, 160, { backgroundColor: '#ffffff', borderRadius: 10 }),
      img('Sig1', 'signature1', 56, 774, 190, 74, { objectFit: 'contain', zIndex: 8 }),
      shape('Sig1 Line', 56, 856, 190, 2, { backgroundColor: s.primary, zIndex: 3 }),
      txt('Sig1 Label', undefined, 56, 864, 190, 24, { staticText: 'Medical Director', fontSize: 14, fontWeight: '700', color: s.primary, textAlign: 'center' }),
      img('Sig2', 'signature2', 392, 774, 190, 74, { objectFit: 'contain', zIndex: 8 }),
      shape('Sig2 Line', 392, 856, 190, 2, { backgroundColor: s.primary, zIndex: 3 }),
      txt('Sig2 Label', undefined, 392, 864, 190, 24, { staticText: 'HR / Admin', fontSize: 14, fontWeight: '700', color: s.primary, textAlign: 'center' }),
      shape('Footer', 0, 944, 638, 66, { backgroundColor: s.primary, zIndex: 1 }),
      txt('Web', 'orgWebsite', 48, 964, 542, 26, { fontSize: 16, fontWeight: '600', color: '#ffffff', textAlign: 'center' }),
    ],
  };
}

// ═══════════════════════════════════════════════════════════════════════
// ARCHETYPE 4: CAMPUS & UNIVERSITY SHIELD (Portrait 638×1010)
// Classic academic crest header, Playfair title, dual-signature back
// ═══════════════════════════════════════════════════════════════════════
interface CampusSpec {
  id: string;
  name: string;
  description: string;
  primary: string;
  gold: string;
  soft: string;
}

function buildCampus(s: CampusSpec): CardTemplate {
  const { txt, shape, img, qr } = makeBuilders(s.id);
  return {
    id: s.id,
    name: s.name,
    description: s.description,
    category: 'school',
    cardWidth: 638,
    cardHeight: 1010,
    dpi: 300,
    isBuiltIn: true,
    frontElements: [
      shape('White Base', 0, 0, 638, 1010, { backgroundColor: '#ffffff', zIndex: 0 }),
      shape('Banner Arch', 0, 0, 638, 224, { backgroundColor: s.primary, borderRadius: 0, zIndex: 1 }),
      shape('Gold Ribbon', 0, 224, 638, 8, { backgroundColor: s.gold, zIndex: 2 }),
      img('School Logo', 'logo', 274, 24, 90, 90, { objectFit: 'contain', zIndex: 10 }),
      txt('School Name', 'orgName', 40, 120, 558, 42, { fontSize: 28, fontWeight: '800', fontFamily: SERIF, color: '#ffffff', textAlign: 'center', lineHeight: 1.15 }),
      txt('Tagline', 'orgTagline', 48, 166, 542, 24, { fontSize: 14, fontWeight: '500', color: '#e2e8f0', textAlign: 'center' }),
      shape('Outer Ring', 184, 260, 270, 270, { shapeType: 'circle', backgroundColor: '#ffffff', borderWidth: 6, borderColor: s.gold, zIndex: 5 }),
      img('Photo', 'photo', 196, 272, 246, 246, { borderRadius: 999, borderWidth: 4, borderColor: s.primary, objectFit: 'cover', zIndex: 8 }),
      txt('ID Pill', 'code', 199, 556, 240, 42, {
        fontSize: 20,
        fontWeight: '800',
        color: '#ffffff',
        backgroundColor: s.primary,
        borderRadius: 999,
        textAlign: 'center',
        letterSpacing: 1.5,
        lineHeight: 1.6,
      }),
      txt('Full Name', 'name', 40, 620, 558, 48, { fontSize: 36, fontWeight: '800', color: '#0f172a', textAlign: 'center', textTransform: 'uppercase', lineHeight: 1.15 }),
      shape('Divider', 199, 678, 240, 3, { backgroundColor: s.gold, borderRadius: 2, zIndex: 3 }),
      txt('Role', 'role', 54, 694, 530, 32, { fontSize: 21, fontWeight: '700', color: s.primary, textAlign: 'center', textTransform: 'uppercase', letterSpacing: 1.8 }),
      txt('Address Label', undefined, 54, 748, 530, 20, { staticText: 'ADDRESS', fontSize: 12, fontWeight: '700', color: '#64748b', textAlign: 'center', letterSpacing: 2 }),
      txt('Address Val', 'address', 54, 774, 530, 74, { fontSize: 18, fontWeight: '500', color: '#1e293b', textAlign: 'center', lineHeight: 1.38 }),
      shape('Footer Band', 0, 884, 638, 126, { backgroundColor: s.soft, zIndex: 1 }),
      shape('Footer Top', 0, 884, 638, 3, { backgroundColor: s.gold, zIndex: 2 }),
      txt('Iss Val', 'issued', 44, 912, 240, 28, { fontSize: 22, fontWeight: '800', color: s.primary, textAlign: 'center' }),
      txt('Iss Lab', undefined, 44, 944, 240, 20, { staticText: 'ISSUED ON', fontSize: 12, fontWeight: '700', color: '#64748b', textAlign: 'center', letterSpacing: 1.5 }),
      shape('Split', 318, 910, 2, 56, { backgroundColor: '#cbd5e1', zIndex: 3 }),
      txt('Val Val', 'valid', 354, 912, 240, 28, { fontSize: 22, fontWeight: '800', color: s.primary, textAlign: 'center' }),
      txt('Val Lab', undefined, 354, 944, 240, 20, { staticText: 'VALID UPTO', fontSize: 12, fontWeight: '700', color: '#64748b', textAlign: 'center', letterSpacing: 1.5 }),
    ],
    backElements: [
      shape('White Base', 0, 0, 638, 1010, { backgroundColor: '#ffffff', zIndex: 0 }),
      shape('Top Band', 0, 0, 638, 122, { backgroundColor: s.primary, zIndex: 1 }),
      shape('Gold Line', 0, 122, 638, 8, { backgroundColor: s.gold, zIndex: 2 }),
      txt('Rules', undefined, 44, 30, 550, 66, { staticText: '• The I-Card is non-transferable.\n• If found, please return it to the school office.', fontSize: 18, fontWeight: '600', color: '#ffffff', textAlign: 'center', lineHeight: 1.5 }),
      txt('BG L', undefined, 68, 190, 190, 28, { staticText: 'Blood Group', fontSize: 21, fontWeight: '700', color: '#0f172a' }),
      txt('BG C', undefined, 264, 190, 18, 28, { staticText: ':', fontSize: 21, fontWeight: '700', color: s.gold }),
      txt('BG V', 'blood', 290, 190, 280, 28, { fontSize: 22, fontWeight: '800', color: '#b91c1c' }),
      shape('R1', 68, 236, 502, 1, { backgroundColor: '#e2e8f0', zIndex: 2 }),
      txt('DOB L', undefined, 68, 258, 190, 28, { staticText: 'Date of Birth', fontSize: 21, fontWeight: '700', color: '#0f172a' }),
      txt('DOB C', undefined, 264, 258, 18, 28, { staticText: ':', fontSize: 21, fontWeight: '700', color: s.gold }),
      txt('DOB V', 'dob', 290, 258, 280, 28, { fontSize: 21, fontWeight: '600', color: '#1e293b' }),
      shape('R2', 68, 304, 502, 1, { backgroundColor: '#e2e8f0', zIndex: 2 }),
      txt('Ph L', undefined, 68, 326, 190, 28, { staticText: 'Contact No', fontSize: 21, fontWeight: '700', color: '#0f172a' }),
      txt('Ph C', undefined, 264, 326, 18, 28, { staticText: ':', fontSize: 21, fontWeight: '700', color: s.gold }),
      txt('Ph V', 'contact', 290, 326, 280, 28, { fontSize: 21, fontWeight: '600', color: '#1e293b' }),
      shape('Emerg Bg', 68, 404, 502, 98, { backgroundColor: '#fee2e2', borderRadius: 16, borderWidth: 1, borderColor: '#fecaca', zIndex: 2 }),
      txt('Emerg T', undefined, 68, 422, 502, 22, { staticText: 'In Case Of Emergency Contact :', fontSize: 17, fontWeight: '700', color: '#991b1b', textAlign: 'center' }),
      txt('Emerg N', 'emergency', 68, 452, 502, 34, { fontSize: 28, fontWeight: '800', color: '#7f1d1d', textAlign: 'center' }),
      qr(239, 556, 160, { backgroundColor: '#ffffff', borderRadius: 10 }),
      img('Principal Sig', 'signature1', 56, 770, 186, 74, { objectFit: 'contain', zIndex: 8 }),
      shape('S1', 56, 854, 186, 2, { backgroundColor: s.primary, zIndex: 3 }),
      txt('S1 L', undefined, 56, 862, 186, 24, { staticText: 'Principal', fontSize: 18, fontWeight: '700', color: s.primary, textAlign: 'center' }),
      img('Admin Sig', 'signature2', 396, 770, 186, 74, { objectFit: 'contain', zIndex: 8 }),
      shape('S2', 396, 854, 186, 2, { backgroundColor: s.primary, zIndex: 3 }),
      txt('S2 L', undefined, 396, 862, 186, 24, { staticText: 'Admin Head', fontSize: 18, fontWeight: '700', color: s.primary, textAlign: 'center' }),
      shape('Bot Band', 0, 944, 638, 66, { backgroundColor: s.primary, zIndex: 1 }),
      txt('Web', 'orgWebsite', 44, 964, 550, 26, { fontSize: 16, fontWeight: '600', color: '#f8fafc', textAlign: 'center' }),
    ],
  };
}

// ═══════════════════════════════════════════════════════════════════════
// ARCHETYPE 5: EVENT, SUMMIT & VIP LANYARD PASS (Portrait 638×1010)
// Lanyard slot guide, bold full-width badge ribbon, instant QR scan
// ═══════════════════════════════════════════════════════════════════════
interface EventSpec {
  id: string;
  name: string;
  description: string;
  bg: string;
  accent: string;
  accentInk: string;
  badgeText: string;
}

function buildEvent(s: EventSpec): CardTemplate {
  const { txt, shape, img, qr, bc } = makeBuilders(s.id);
  return {
    id: s.id,
    name: s.name,
    description: s.description,
    category: 'event',
    cardWidth: 638,
    cardHeight: 1010,
    dpi: 300,
    isBuiltIn: true,
    frontElements: [
      shape('Pass Base', 0, 0, 638, 1010, { backgroundColor: s.bg, zIndex: 0 }),
      // Subtle lanyard punch slot indicator
      shape('Lanyard Slot', 249, 26, 140, 22, { backgroundColor: '#ffffff', borderRadius: 999, opacity: 0.25, zIndex: 3 }),
      shape('Pass Accent Crown', 0, 0, 638, 14, { backgroundColor: s.accent, zIndex: 2 }),
      img('Event Logo', 'logo', 274, 72, 90, 90, { objectFit: 'contain', zIndex: 10 }),
      txt('Event Name', 'orgName', 44, 174, 550, 40, { fontSize: 28, fontWeight: '800', color: '#ffffff', textAlign: 'center', letterSpacing: 1.5, textTransform: 'uppercase' }),
      txt('Tagline', 'orgTagline', 44, 218, 550, 24, { fontSize: 15, fontWeight: '500', color: '#cbd5e1', textAlign: 'center', letterSpacing: 1 }),
      // Rounded portrait
      shape('Photo Halo', 184, 276, 270, 270, { shapeType: 'circle', backgroundColor: '#1e293b', borderWidth: 6, borderColor: s.accent, zIndex: 4 }),
      img('Photo', 'photo', 196, 288, 246, 246, { borderRadius: 999, objectFit: 'cover', zIndex: 8 }),
      // Big bold attendee name
      txt('Full Name', 'name', 44, 586, 550, 56, { fontSize: 42, fontWeight: '800', color: '#ffffff', textAlign: 'center', lineHeight: 1.1 }),
      txt('Role', 'role', 64, 648, 510, 32, { fontSize: 22, fontWeight: '600', color: s.accent, textAlign: 'center', letterSpacing: 1.4 }),
      // High-impact full-bleed access band
      shape('Access Band', 0, 724, 638, 108, { backgroundColor: s.accent, zIndex: 2 }),
      txt('Access Text', undefined, 40, 750, 558, 56, { staticText: s.badgeText, fontSize: 42, fontWeight: '900', color: s.accentInk, textAlign: 'center', letterSpacing: 6, zIndex: 10 }),
      // Footer code + compact QR
      txt('ID Label', undefined, 54, 882, 220, 20, { staticText: 'PASS ID', fontSize: 12, fontWeight: '700', color: '#94a3b8', letterSpacing: 2 }),
      txt('ID Code', 'code', 54, 908, 320, 36, { fontSize: 28, fontWeight: '800', color: '#ffffff', letterSpacing: 1.5 }),
      qr(464, 862, 120, { backgroundColor: '#ffffff', borderRadius: 10 }),
    ],
    backElements: [
      shape('Pass Back', 0, 0, 638, 1010, { backgroundColor: s.bg, zIndex: 0 }),
      shape('Top Bar', 0, 0, 638, 14, { backgroundColor: s.accent, zIndex: 2 }),
      txt('Back Title', undefined, 56, 76, 526, 36, { staticText: 'ACCESS GUIDELINES', fontSize: 24, fontWeight: '800', color: s.accent, textAlign: 'center', letterSpacing: 3 }),
      txt('Guidelines', undefined, 68, 146, 502, 150, {
        staticText: '• Present this badge at all security checkpoints and session halls.\n• Pass is strictly personal and valid only for the issuing event.\n• In case of emergency, contact event security immediately.',
        fontSize: 17,
        fontWeight: '500',
        color: '#e2e8f0',
        lineHeight: 1.55,
      }),
      qr(189, 344, 260, { backgroundColor: '#ffffff', borderRadius: 16 }),
      txt('Scan Caption', undefined, 56, 622, 526, 26, { staticText: 'SCAN FOR CHECK-IN & VERIFICATION', fontSize: 13, fontWeight: '700', color: s.accent, textAlign: 'center', letterSpacing: 2 }),
      txt('Emergency L', undefined, 56, 706, 526, 20, { staticText: 'EVENT SECURITY / EMERGENCY', fontSize: 12, fontWeight: '700', color: '#94a3b8', textAlign: 'center', letterSpacing: 2 }),
      txt('Emergency V', 'emergency', 56, 734, 526, 36, { fontSize: 28, fontWeight: '800', color: '#ffffff', textAlign: 'center' }),
      shape('Barcode Wrap', 99, 822, 440, 88, { backgroundColor: '#ffffff', borderRadius: 12, zIndex: 3 }),
      bc(121, 836, 396, 60, { color: '#0f172a', zIndex: 10 }),
      txt('Valid', 'valid', 56, 938, 526, 24, { fontSize: 15, fontWeight: '600', color: '#94a3b8', textAlign: 'center', letterSpacing: 1 }),
    ],
  };
}

// ═══════════════════════════════════════════════════════════════════════
// ARCHETYPE 6: GEOMETRIC STEPPED MODERN (Portrait 638×1010)
// Layered gradient header band, floating squircle portrait, two-col meta
// ═══════════════════════════════════════════════════════════════════════
interface GeometricSpec {
  id: string;
  name: string;
  description: string;
  gradStart: string;
  gradEnd: string;
  accent: string;
}

function buildGeometric(s: GeometricSpec): CardTemplate {
  const { txt, shape, img, qr, bc } = makeBuilders(s.id);
  return {
    id: s.id,
    name: s.name,
    description: s.description,
    category: 'corporate',
    cardWidth: 638,
    cardHeight: 1010,
    dpi: 300,
    isBuiltIn: true,
    frontElements: [
      shape('White Base', 0, 0, 638, 1010, { backgroundColor: '#ffffff', zIndex: 0 }),
      shape('Header Block', 0, 0, 638, 286, { gradient: `linear-gradient(135deg, ${s.gradStart}, ${s.gradEnd})`, zIndex: 1 }),
      shape('Accent Cut', 0, 286, 638, 10, { backgroundColor: s.accent, zIndex: 2 }),
      shape('Decor Circle', 468, -60, 240, 240, { shapeType: 'circle', backgroundColor: '#ffffff', opacity: 0.08, zIndex: 2 }),
      img('Org Logo', 'logo', 48, 42, 68, 68, { objectFit: 'contain', zIndex: 10 }),
      txt('Org Name', 'orgName', 132, 48, 456, 38, { fontSize: 26, fontWeight: '800', color: '#ffffff', letterSpacing: 0.6 }),
      txt('Tagline', 'orgTagline', 132, 88, 456, 24, { fontSize: 14, fontWeight: '500', color: '#e2e8f0' }),
      // Floating squircle portrait
      shape('Squircle Frame', 184, 156, 270, 270, { backgroundColor: '#ffffff', borderRadius: 44, borderWidth: 6, borderColor: '#ffffff', zIndex: 5 }),
      img('Photo', 'photo', 192, 164, 254, 254, { borderRadius: 38, objectFit: 'cover', zIndex: 8 }),
      txt('Full Name', 'name', 44, 468, 550, 50, { fontSize: 36, fontWeight: '800', color: '#0f172a', textAlign: 'center', lineHeight: 1.12 }),
      txt('Role', 'role', 64, 524, 510, 32, { fontSize: 20, fontWeight: '700', color: s.gradStart, textAlign: 'center', letterSpacing: 2, textTransform: 'uppercase' }),
      txt('ID Pill', 'code', 209, 574, 220, 42, {
        fontSize: 19,
        fontWeight: '700',
        color: '#ffffff',
        backgroundColor: s.gradStart,
        borderRadius: 12,
        textAlign: 'center',
        letterSpacing: 1.4,
        lineHeight: 1.6,
      }),
      shape('Divider', 74, 646, 490, 1, { backgroundColor: '#e2e8f0', zIndex: 2 }),
      txt('Ph L', undefined, 74, 672, 220, 18, { staticText: 'CONTACT NO.', fontSize: 11, fontWeight: '700', color: '#64748b', letterSpacing: 1.5 }),
      txt('Ph V', 'contact', 74, 694, 240, 26, { fontSize: 19, fontWeight: '600', color: '#0f172a' }),
      txt('BG L', undefined, 364, 672, 200, 18, { staticText: 'BLOOD GROUP', fontSize: 11, fontWeight: '700', color: '#64748b', letterSpacing: 1.5 }),
      txt('BG V', 'blood', 364, 694, 200, 28, { fontSize: 21, fontWeight: '800', color: '#b91c1c' }),
      txt('DOB L', undefined, 74, 744, 220, 18, { staticText: 'DATE OF BIRTH', fontSize: 11, fontWeight: '700', color: '#64748b', letterSpacing: 1.5 }),
      txt('DOB V', 'dob', 74, 766, 240, 26, { fontSize: 19, fontWeight: '600', color: '#0f172a' }),
      txt('Val L', undefined, 364, 744, 200, 18, { staticText: 'VALID UPTO', fontSize: 11, fontWeight: '700', color: '#64748b', letterSpacing: 1.5 }),
      txt('Val V', 'valid', 364, 766, 200, 26, { fontSize: 19, fontWeight: '600', color: '#0f172a' }),
      bc(119, 846, 400, 82, { color: '#0f172a', zIndex: 10 }),
      shape('Bottom Strip', 0, 976, 638, 34, { gradient: `linear-gradient(135deg, ${s.gradStart}, ${s.gradEnd})`, zIndex: 2 }),
    ],
    backElements: [
      shape('White Base', 0, 0, 638, 1010, { backgroundColor: '#ffffff', zIndex: 0 }),
      shape('Top Grad', 0, 0, 638, 108, { gradient: `linear-gradient(135deg, ${s.gradStart}, ${s.gradEnd})`, zIndex: 1 }),
      txt('Back H', undefined, 48, 38, 542, 32, { staticText: 'OFFICIAL CREDENTIAL TERMS', fontSize: 19, fontWeight: '800', color: '#ffffff', textAlign: 'center', letterSpacing: 2 }),
      shape('Accent Line', 0, 108, 638, 8, { backgroundColor: s.accent, zIndex: 2 }),
      txt('Terms', undefined, 60, 156, 518, 130, {
        staticText: '• Carry this ID card visibly at all times on company premises.\n• Non-transferable and must be returned upon termination or request.\n• If found, please contact the office or scan the QR below.',
        fontSize: 16,
        fontWeight: '500',
        color: '#334155',
        lineHeight: 1.55,
      }),
      shape('Addr Box', 60, 318, 518, 110, { backgroundColor: '#f8fafc', borderRadius: 14, borderWidth: 1, borderColor: '#e2e8f0', zIndex: 2 }),
      txt('Addr L', undefined, 82, 336, 474, 20, { staticText: 'ADDRESS', fontSize: 12, fontWeight: '700', color: s.gradStart, letterSpacing: 1.5 }),
      txt('Addr V', 'address', 82, 362, 474, 56, { fontSize: 16, fontWeight: '500', color: '#1e293b', lineHeight: 1.35 }),
      shape('Emerg Bg', 60, 456, 518, 92, { backgroundColor: '#fee2e2', borderRadius: 14, zIndex: 2 }),
      txt('Emerg L', undefined, 60, 472, 518, 20, { staticText: 'EMERGENCY CONTACT', fontSize: 12, fontWeight: '700', color: '#b91c1c', textAlign: 'center', letterSpacing: 1.8 }),
      txt('Emerg V', 'emergency', 60, 498, 518, 34, { fontSize: 26, fontWeight: '800', color: '#7f1d1d', textAlign: 'center' }),
      qr(74, 616, 174, { backgroundColor: '#ffffff', borderRadius: 12 }),
      img('Sig1', 'signature1', 312, 650, 240, 82, { objectFit: 'contain', zIndex: 8 }),
      shape('Sig Line', 312, 742, 240, 2, { backgroundColor: s.gradStart, zIndex: 3 }),
      txt('Sig Lab', undefined, 312, 752, 240, 24, { staticText: 'Authorized Signatory', fontSize: 14, fontWeight: '700', color: s.gradStart, textAlign: 'center' }),
      shape('Footer', 0, 944, 638, 66, { gradient: `linear-gradient(135deg, ${s.gradStart}, ${s.gradEnd})`, zIndex: 1 }),
      txt('Web', 'orgWebsite', 48, 964, 542, 26, { fontSize: 16, fontWeight: '600', color: '#ffffff', textAlign: 'center' }),
    ],
  };
}

// ═══════════════════════════════════════════════════════════════════════
// ARCHETYPE 7: EXECUTIVE DARK LUXE (Portrait 638×1010)
// Deep mineral dark surface, hairline metallic frame, luxury typography
// ═══════════════════════════════════════════════════════════════════════
interface DarkLuxeSpec {
  id: string;
  name: string;
  description: string;
  category: Cat;
  bg: string;
  accent: string;
  subtle: string;
}

function buildDarkLuxe(s: DarkLuxeSpec): CardTemplate {
  const { txt, shape, img, qr, bc } = makeBuilders(s.id);
  return {
    id: s.id,
    name: s.name,
    description: s.description,
    category: s.category,
    cardWidth: 638,
    cardHeight: 1010,
    dpi: 300,
    isBuiltIn: true,
    frontElements: [
      shape('Dark Base', 0, 0, 638, 1010, { backgroundColor: s.bg, zIndex: 0 }),
      shape('Outer Border', 28, 28, 582, 954, { backgroundColor: 'transparent', borderRadius: 22, borderWidth: 2, borderColor: s.accent, opacity: 0.72, zIndex: 1 }),
      img('Org Logo', 'logo', 274, 64, 90, 90, { objectFit: 'contain', zIndex: 10 }),
      txt('Org Name', 'orgName', 56, 166, 526, 40, { fontSize: 28, fontWeight: '700', fontFamily: SERIF, color: '#ffffff', textAlign: 'center', letterSpacing: 1 }),
      txt('Tagline', 'orgTagline', 56, 208, 526, 22, { fontSize: 13, fontWeight: '500', color: s.accent, textAlign: 'center', letterSpacing: 2, textTransform: 'uppercase' }),
      shape('Photo Halo', 184, 266, 270, 270, { shapeType: 'circle', backgroundColor: s.subtle, borderWidth: 4, borderColor: s.accent, zIndex: 4 }),
      img('Photo', 'photo', 194, 276, 250, 250, { borderRadius: 999, objectFit: 'cover', zIndex: 8 }),
      txt('Full Name', 'name', 56, 578, 526, 50, { fontSize: 36, fontWeight: '700', fontFamily: SERIF, color: '#ffffff', textAlign: 'center', lineHeight: 1.12 }),
      txt('Role', 'role', 64, 636, 510, 28, { fontSize: 17, fontWeight: '700', color: s.accent, textAlign: 'center', letterSpacing: 3, textTransform: 'uppercase' }),
      shape('Short Rule', 259, 682, 120, 2, { backgroundColor: s.accent, zIndex: 3 }),
      txt('Code', 'code', 64, 704, 510, 32, { fontSize: 22, fontWeight: '700', color: '#e2e8f0', textAlign: 'center', letterSpacing: 2 }),
      txt('Valid', 'valid', 64, 744, 510, 24, { fontSize: 14, fontWeight: '500', color: '#94a3b8', textAlign: 'center', letterSpacing: 1.5 }),
      shape('Barcode Card', 119, 828, 400, 90, { backgroundColor: '#ffffff', borderRadius: 12, zIndex: 3 }),
      bc(141, 842, 356, 62, { color: '#0f172a', zIndex: 10 }),
    ],
    backElements: [
      shape('Dark Base', 0, 0, 638, 1010, { backgroundColor: s.bg, zIndex: 0 }),
      shape('Outer Border', 28, 28, 582, 954, { backgroundColor: 'transparent', borderRadius: 22, borderWidth: 2, borderColor: s.accent, opacity: 0.72, zIndex: 1 }),
      txt('Back Head', undefined, 60, 86, 518, 34, { staticText: 'EXECUTIVE CREDENTIAL', fontSize: 22, fontWeight: '700', fontFamily: SERIF, color: s.accent, textAlign: 'center', letterSpacing: 2 }),
      shape('Rule', 229, 134, 180, 2, { backgroundColor: s.accent, zIndex: 2 }),
      txt('Ph L', undefined, 76, 188, 200, 20, { staticText: 'CONTACT', fontSize: 11, fontWeight: '700', color: s.accent, letterSpacing: 2 }),
      txt('Ph V', 'contact', 76, 212, 240, 28, { fontSize: 20, fontWeight: '600', color: '#ffffff' }),
      txt('BG L', undefined, 366, 188, 200, 20, { staticText: 'BLOOD GROUP', fontSize: 11, fontWeight: '700', color: s.accent, letterSpacing: 2 }),
      txt('BG V', 'blood', 366, 212, 200, 28, { fontSize: 22, fontWeight: '800', color: '#ffffff' }),
      txt('DOB L', undefined, 76, 276, 200, 20, { staticText: 'DATE OF BIRTH', fontSize: 11, fontWeight: '700', color: s.accent, letterSpacing: 2 }),
      txt('DOB V', 'dob', 76, 300, 240, 28, { fontSize: 20, fontWeight: '600', color: '#ffffff' }),
      txt('Em L', undefined, 366, 276, 200, 20, { staticText: 'EMERGENCY', fontSize: 11, fontWeight: '700', color: s.accent, letterSpacing: 2 }),
      txt('Em V', 'emergency', 366, 300, 200, 28, { fontSize: 20, fontWeight: '700', color: '#ffffff' }),
      txt('Ad L', undefined, 76, 368, 486, 20, { staticText: 'ADDRESS', fontSize: 11, fontWeight: '700', color: s.accent, letterSpacing: 2 }),
      txt('Ad V', 'address', 76, 394, 486, 78, { fontSize: 17, fontWeight: '400', color: '#e2e8f0', lineHeight: 1.45 }),
      qr(219, 514, 200, { backgroundColor: '#ffffff', borderRadius: 14 }),
      img('Sig1', 'signature1', 209, 774, 220, 74, { objectFit: 'contain', zIndex: 8 }),
      shape('Sig Line', 209, 856, 220, 2, { backgroundColor: s.accent, zIndex: 3 }),
      txt('Sig L', undefined, 209, 866, 220, 24, { staticText: 'Authorized Signatory', fontSize: 14, fontWeight: '600', color: s.accent, textAlign: 'center' }),
      txt('Web', 'orgWebsite', 60, 922, 518, 24, { fontSize: 14, fontWeight: '500', color: '#94a3b8', textAlign: 'center' }),
    ],
  };
}

// ═══════════════════════════════════════════════════════════════════════
// ARCHETYPE 8: LANDSCAPE CR80 BADGE (1010×638)
// Crisp horizontal employee/student/medical/event passes
// ═══════════════════════════════════════════════════════════════════════
interface LandscapeSpec {
  id: string;
  name: string;
  description: string;
  category: Cat;
  primary: string;
  accent: string;
  surface: string;
  ink: string;
  muted: string;
  font?: string;
}

function buildLandscape(s: LandscapeSpec): CardTemplate {
  const { txt, shape, img, qr, bc } = makeBuilders(s.id);
  const f = s.font || DM;
  return {
    id: s.id,
    name: s.name,
    description: s.description,
    category: s.category,
    cardWidth: 1010,
    cardHeight: 638,
    dpi: 300,
    isBuiltIn: true,
    frontElements: [
      shape('Surface', 0, 0, 1010, 638, { backgroundColor: s.surface, zIndex: 0 }),
      shape('Header Bar', 0, 0, 1010, 128, { backgroundColor: s.primary, zIndex: 1 }),
      shape('Accent Line', 0, 128, 1010, 8, { backgroundColor: s.accent, zIndex: 2 }),
      img('Org Logo', 'logo', 48, 28, 72, 72, { objectFit: 'contain', zIndex: 10 }),
      txt('Org Name', 'orgName', 138, 34, 620, 40, { fontSize: 30, fontWeight: '800', fontFamily: f, color: '#ffffff', letterSpacing: 0.8 }),
      txt('Tagline', 'orgTagline', 138, 74, 620, 24, { fontSize: 15, fontWeight: '500', color: '#e2e8f0' }),
      txt('ID Top Pill', 'code', 782, 42, 180, 42, {
        fontSize: 18,
        fontWeight: '800',
        color: s.primary,
        backgroundColor: '#ffffff',
        borderRadius: 999,
        textAlign: 'center',
        letterSpacing: 1,
        lineHeight: 1.75,
      }),
      // Left Portrait
      shape('Photo Frame', 52, 174, 260, 320, { backgroundColor: '#ffffff', borderRadius: 20, borderWidth: 3, borderColor: s.primary, zIndex: 4 }),
      img('Photo', 'photo', 60, 182, 244, 304, { borderRadius: 14, objectFit: 'cover', zIndex: 8 }),
      // Center Stack
      txt('Full Name', 'name', 352, 184, 412, 46, { fontSize: 32, fontWeight: '800', fontFamily: f, color: s.ink, lineHeight: 1.12 }),
      txt('Role', 'role', 352, 236, 412, 30, { fontSize: 19, fontWeight: '700', color: s.primary, textTransform: 'uppercase', letterSpacing: 1.8 }),
      shape('Mid Rule', 352, 282, 160, 3, { backgroundColor: s.accent, borderRadius: 2, zIndex: 3 }),
      txt('Ph L', undefined, 352, 310, 120, 20, { staticText: 'CONTACT', fontSize: 11, fontWeight: '700', color: s.muted, letterSpacing: 1.5 }),
      txt('Ph V', 'contact', 480, 306, 284, 26, { fontSize: 19, fontWeight: '600', color: s.ink }),
      txt('BG L', undefined, 352, 356, 120, 20, { staticText: 'BLOOD GROUP', fontSize: 11, fontWeight: '700', color: s.muted, letterSpacing: 1.5 }),
      txt('BG V', 'blood', 480, 352, 284, 28, { fontSize: 21, fontWeight: '800', color: '#b91c1c' }),
      txt('DOB L', undefined, 352, 402, 120, 20, { staticText: 'DATE OF BIRTH', fontSize: 11, fontWeight: '700', color: s.muted, letterSpacing: 1.5 }),
      txt('DOB V', 'dob', 480, 398, 284, 26, { fontSize: 19, fontWeight: '600', color: s.ink }),
      txt('Val L', undefined, 352, 448, 120, 20, { staticText: 'VALID UPTO', fontSize: 11, fontWeight: '700', color: s.muted, letterSpacing: 1.5 }),
      txt('Val V', 'valid', 480, 444, 284, 26, { fontSize: 19, fontWeight: '600', color: s.ink }),
      // Right QR Column
      qr(800, 198, 158, { backgroundColor: '#ffffff', borderRadius: 12 }),
      txt('QR Cap', undefined, 800, 368, 158, 20, { staticText: 'SCAN TO VERIFY', fontSize: 11, fontWeight: '700', color: s.muted, textAlign: 'center', letterSpacing: 1.2 }),
      // Bottom Barcode Footer
      shape('Footer Line', 52, 526, 906, 1, { backgroundColor: '#e2e8f0', zIndex: 2 }),
      txt('Web', 'orgWebsite', 52, 558, 420, 26, { fontSize: 16, fontWeight: '600', color: s.primary }),
      bc(578, 540, 380, 68, { backgroundColor: s.surface, color: s.ink, zIndex: 8 }),
    ],
    backElements: [
      shape('Surface', 0, 0, 1010, 638, { backgroundColor: s.surface, zIndex: 0 }),
      shape('Left Bar', 0, 0, 18, 638, { backgroundColor: s.primary, zIndex: 2 }),
      txt('Back H', undefined, 64, 52, 600, 34, { staticText: 'TERMS, ADDRESS & EMERGENCY', fontSize: 22, fontWeight: '800', color: s.primary, letterSpacing: 1.5 }),
      shape('Rule', 64, 96, 140, 3, { backgroundColor: s.accent, zIndex: 2 }),
      txt('Terms', undefined, 64, 126, 560, 96, {
        staticText: '• Non-transferable official identification card.\n• Carry visibly on premises and return upon separation or request.\n• If found, please contact the office using the details below.',
        fontSize: 16,
        fontWeight: '500',
        color: s.muted,
        lineHeight: 1.55,
      }),
      txt('Addr L', undefined, 64, 262, 560, 20, { staticText: 'ADDRESS', fontSize: 12, fontWeight: '700', color: s.primary, letterSpacing: 1.5 }),
      txt('Addr V', 'address', 64, 288, 560, 74, { fontSize: 18, fontWeight: '500', color: s.ink, lineHeight: 1.4 }),
      shape('Emerg Box', 64, 388, 560, 86, { backgroundColor: '#fee2e2', borderRadius: 14, zIndex: 2 }),
      txt('Emerg L', undefined, 88, 404, 512, 20, { staticText: 'EMERGENCY CONTACT', fontSize: 12, fontWeight: '700', color: '#b91c1c', letterSpacing: 1.5 }),
      txt('Emerg V', 'emergency', 88, 428, 512, 32, { fontSize: 24, fontWeight: '800', color: '#7f1d1d' }),
      img('Sig1', 'signature1', 704, 210, 240, 82, { objectFit: 'contain', zIndex: 8 }),
      shape('Sig Line', 704, 300, 240, 2, { backgroundColor: s.primary, zIndex: 3 }),
      txt('Sig Lab', undefined, 704, 310, 240, 24, { staticText: 'Authorized Signatory', fontSize: 15, fontWeight: '700', color: s.primary, textAlign: 'center' }),
      qr(749, 376, 150, { backgroundColor: '#ffffff', borderRadius: 10 }),
      shape('Bot Bar', 0, 562, 1010, 76, { backgroundColor: s.primary, zIndex: 1 }),
      txt('Web', 'orgWebsite', 64, 586, 560, 26, { fontSize: 17, fontWeight: '600', color: '#ffffff' }),
      txt('Iss', 'issued', 640, 586, 304, 26, { fontSize: 16, fontWeight: '600', color: s.accent, textAlign: 'right' }),
    ],
  };
}

// ═══════════════════════════════════════════════════════════════════════
// CURATED 45-TEMPLATE PROFESSIONAL COLLECTION (Paired with 7 Canva Originals = 52 Total)
// ═══════════════════════════════════════════════════════════════════════
export const extendedCanvaCollection: CardTemplate[] = [
  // 1. Split Sidebar Vertical (6)
  buildSidebar({ id: 'tpl_sb_emerald_bio', name: 'Emerald Biotech Spine', description: 'Modern biotech & pharma corporate card with deep emerald spine and crisp lime accent.', category: 'corporate', primary: '#065f46', accent: '#34d399', surface: '#ffffff', ink: '#0f172a', muted: '#64748b' }),
  buildSidebar({ id: 'tpl_sb_slate_fintech', name: 'Slate FinTech Pro', description: 'High-trust banking & fintech badge with slate navy sidebar and sky-blue highlight.', category: 'corporate', primary: '#0f172a', accent: '#38bdf8', surface: '#ffffff', ink: '#0f172a', muted: '#64748b' }),
  buildSidebar({ id: 'tpl_sb_crimson_legal', name: 'Crimson Legal Counsel', description: 'Authoritative law firm & advisory pass in deep burgundy with antique gold spine bar.', category: 'corporate', primary: '#7f1d1d', accent: '#f59e0b', surface: '#fffdf9', ink: '#1c1917', muted: '#57534e' }),
  buildSidebar({ id: 'tpl_sb_indigo_aero', name: 'Indigo Aerospace Tech', description: 'Engineering & R&D credential in royal indigo with crisp cyan edge rail.', category: 'corporate', primary: '#312e81', accent: '#22d3ee', surface: '#ffffff', ink: '#0f172a', muted: '#64748b' }),
  buildSidebar({ id: 'tpl_sb_ochre_arch', name: 'Ochre Architecture Studio', description: 'Warm editorial studio badge in charcoal and terracotta ochre.', category: 'custom', primary: '#292524', accent: '#ea580c', surface: '#fafaf9', ink: '#1c1917', muted: '#78716c' }),
  buildSidebar({ id: 'tpl_sb_graphite_ops', name: 'Graphite Logistics Ops', description: 'Industrial supply-chain badge with high-contrast safety amber spine.', category: 'corporate', primary: '#1f2937', accent: '#facc15', surface: '#ffffff', ink: '#111827', muted: '#6b7280' }),

  // 2. Swiss Editorial Minimal (6)
  buildMinimal({ id: 'tpl_min_porcelain', name: 'Swiss Porcelain Grid', description: 'Ultra-clean white editorial card with razor hairline rules and cobalt accent.', bg: '#ffffff', ink: '#0f172a', accent: '#1d4ed8', rule: '#e2e8f0', muted: '#64748b' }),
  buildMinimal({ id: 'tpl_min_ivory_gallery', name: 'Ivory Gallery Curator', description: 'Warm museum-inspired serif badge on soft ivory stock with espresso ink.', bg: '#fbf8f3', ink: '#292524', accent: '#92400e', rule: '#e7e0d6', muted: '#78716c', serif: true }),
  buildMinimal({ id: 'tpl_min_kyoto_linen', name: 'Kyoto Linen Minimal', description: 'Calm Japanese-editorial layout with sage accent and generous whitespace.', bg: '#f8faf8', ink: '#14261e', accent: '#0f766e', rule: '#dce5df', muted: '#52655d', serif: true }),
  buildMinimal({ id: 'tpl_min_monochrome', name: 'Monochrome Studio Swiss', description: 'Timeless black-and-white modernist credential for creative teams.', bg: '#ffffff', ink: '#09090b', accent: '#09090b', rule: '#d4d4d8', muted: '#71717a' }),
  buildMinimal({ id: 'tpl_min_nordic_frost', name: 'Nordic Frost Clean', description: 'Airy Scandinavian card in cool ice-white with fjord blue typography.', bg: '#f4f8fb', ink: '#0f172a', accent: '#0284c7', rule: '#dbe6ef', muted: '#64748b' }),
  buildMinimal({ id: 'tpl_min_sandstone', name: 'Warm Sandstone Classic', description: 'Sophisticated architectural cream card with bronze-taupe accents.', bg: '#faf6f0', ink: '#1c1917', accent: '#b45309', rule: '#e6dccf', muted: '#78716c', serif: true }),

  // 3. Medical & Clinical Cross (5)
  buildMedical({ id: 'tpl_med_mercy_blue', name: 'Mercy Clinical Blue', description: 'Clean hospital staff badge with medical cross emblem, blood group box, and dual signatures.', primary: '#0369a1', accent: '#38bdf8', tint: '#f0f9ff' }),
  buildMedical({ id: 'tpl_med_vital_teal', name: 'Vital Teal Hospital', description: 'Calming clinical teal credential designed for doctors, nurses, and caregivers.', primary: '#0f766e', accent: '#2dd4bf', tint: '#f0fdfa' }),
  buildMedical({ id: 'tpl_med_surgical_green', name: 'Surgical Emerald Care', description: 'High-legibility surgical & pharmacy ID with crisp emerald header band.', primary: '#047857', accent: '#34d399', tint: '#ecfdf5' }),
  buildMedical({ id: 'tpl_med_care_ruby', name: 'Emergency Trauma Ruby', description: 'High-urgency red clinical badge for paramedics, ICU, and ER response teams.', primary: '#b91c1c', accent: '#f87171', tint: '#fef2f2' }),
  buildMedical({ id: 'tpl_med_lab_violet', name: 'Diagnostic Lab Violet', description: 'Modern pathology & research laboratory ID in clean royal violet.', primary: '#5b21b6', accent: '#a78bfa', tint: '#f5f3ff' }),

  // 4. Campus & University Shield (6)
  buildCampus({ id: 'tpl_edu_oxford_burgundy', name: 'Oxford Burgundy Crest', description: 'Prestigious university & college ID in heritage burgundy and antique gold.', primary: '#6b1d2f', gold: '#d4a017', soft: '#fdf6f7' }),
  buildCampus({ id: 'tpl_edu_cambridge_forest', name: 'Cambridge Forest Academy', description: 'Classic boarding school & campus card in forest green and gold.', primary: '#14532d', gold: '#d4a017', soft: '#f4fbf6' }),
  buildCampus({ id: 'tpl_edu_heritage_maroon', name: 'Heritage Maroon Scholar', description: 'Timeless school student card with arched banner and dual signatures.', primary: '#7c2d12', gold: '#eab308', soft: '#fef9f5' }),
  buildCampus({ id: 'tpl_edu_scholar_sapphire', name: 'Scholar Sapphire Institute', description: 'Vibrant cobalt academic card tailored for schools and coaching institutes.', primary: '#1e3a8a', gold: '#f59e0b', soft: '#f4f7fe' }),
  buildCampus({ id: 'tpl_edu_varsity_teal', name: 'Varsity Teal College', description: 'Fresh university identity pass in deep sea-teal with warm gold trim.', primary: '#115e59', gold: '#fbbf24', soft: '#f2fbfa' }),
  buildCampus({ id: 'tpl_edu_academy_slate', name: 'Academy Slate Honor', description: 'Minimal modern collegiate badge in royal slate and brushed brass.', primary: '#1e293b', gold: '#d4a017', soft: '#f8fafc' }),

  // 5. Event, Summit & VIP Lanyard Pass (6)
  buildEvent({ id: 'tpl_evt_summit_gold', name: 'Summit Midnight VIP', description: 'Conference keynote & VIP lanyard badge in midnight obsidian and gold.', bg: '#0b0f1a', accent: '#f59e0b', accentInk: '#0b0f1a', badgeText: 'VIP' }),
  buildEvent({ id: 'tpl_evt_keynote_violet', name: 'Keynote Electric Violet', description: 'Tech summit & developer conference pass with electric violet access bar.', bg: '#09090b', accent: '#8b5cf6', accentInk: '#ffffff', badgeText: 'SPEAKER' }),
  buildEvent({ id: 'tpl_evt_press_coral', name: 'Press Coral Media Pass', description: 'High-visibility media & journalism badge with vibrant coral access strip.', bg: '#111827', accent: '#fb7185', accentInk: '#0f172a', badgeText: 'PRESS' }),
  buildEvent({ id: 'tpl_evt_expo_cyan', name: 'Expo Cyber Cyan Staff', description: 'Crisp trade-show crew badge with neon-cyan lanyard band and huge QR.', bg: '#06121e', accent: '#06b6d4', accentInk: '#04121d', badgeText: 'STAFF' }),
  buildEvent({ id: 'tpl_evt_gala_champagne', name: 'Gala Champagne Guest', description: 'Luxury evening gala & awards credential with warm champagne band.', bg: '#14110f', accent: '#e5c07b', accentInk: '#14110f', badgeText: 'GUEST' }),
  buildEvent({ id: 'tpl_evt_backstage_scarlet', name: 'Backstage Scarlet Crew', description: 'Festival & concert all-access pass in matte black and scarlet red.', bg: '#0a0a0c', accent: '#ef4444', accentInk: '#ffffff', badgeText: 'CREW' }),

  // 6. Geometric Stepped Modern (5)
  buildGeometric({ id: 'tpl_geo_apex_cobalt', name: 'Apex Cobalt Modern', description: 'Crisp corporate gradient header with floating squircle portrait and barcode.', gradStart: '#1d4ed8', gradEnd: '#0f172a', accent: '#38bdf8' }),
  buildGeometric({ id: 'tpl_geo_vanguard_sunset', name: 'Vanguard Sunset Brand', description: 'Bold startup & agency badge in fiery amber-to-crimson gradient.', gradStart: '#ea580c', gradEnd: '#9a3412', accent: '#facc15' }),
  buildGeometric({ id: 'tpl_geo_meridian_jade', name: 'Meridian Jade Clean', description: 'Fresh SaaS & healthcare-tech credential in vibrant teal-to-emerald.', gradStart: '#0f766e', gradEnd: '#064e3b', accent: '#2dd4bf' }),
  buildGeometric({ id: 'tpl_geo_horizon_steel', name: 'Horizon Steel Corporate', description: 'Enterprise engineering badge in balanced steel-blue gradient.', gradStart: '#334155', gradEnd: '#0f172a', accent: '#94a3b8' }),
  buildGeometric({ id: 'tpl_geo_nova_plum', name: 'Nova Plum Creative', description: 'Contemporary product-team badge in deep plum-indigo gradient.', gradStart: '#6d28d9', gradEnd: '#312e81', accent: '#f472b6' }),

  // 7. Executive Dark Luxe (5)
  buildDarkLuxe({ id: 'tpl_lux_obsidian_gold', name: 'Obsidian Gold Executive', description: 'Boardroom C-suite badge with gold hairline border and serif typography.', category: 'corporate', bg: '#0b0c10', accent: '#d4af37', subtle: '#181a20' }),
  buildDarkLuxe({ id: 'tpl_lux_carbon_cyan', name: 'Carbon Cyan Security', description: 'High-clearance tech & data-center access pass with crisp cyan border.', category: 'corporate', bg: '#07111a', accent: '#22d3ee', subtle: '#0f2233' }),
  buildDarkLuxe({ id: 'tpl_lux_midnight_emerald', name: 'Midnight Emerald Private', description: 'Private club & wealth-advisory card in deep forest obsidian.', category: 'custom', bg: '#071713', accent: '#34d399', subtle: '#0e2a23' }),
  buildDarkLuxe({ id: 'tpl_lux_deep_plum', name: 'Velvet Plum Signature', description: 'Boutique luxury hospitality badge in dark plum with rose-gold line.', category: 'custom', bg: '#160a1c', accent: '#e8b4a0', subtle: '#261330' }),
  buildDarkLuxe({ id: 'tpl_lux_titanium_silver', name: 'Titanium Silver Director', description: 'Minimal architectural dark pass framed in brushed platinum silver.', category: 'minimal', bg: '#111214', accent: '#cbd5e1', subtle: '#1f2125' }),

  // 8. Landscape CR80 Badges (6)
  buildLandscape({ id: 'tpl_land_metro_bank', name: 'Metro Bank Landscape', description: 'Horizontal CR80 financial-services ID with top navy band, QR, and barcode.', category: 'corporate', primary: '#0f2b5c', accent: '#f59e0b', surface: '#ffffff', ink: '#0f172a', muted: '#64748b' }),
  buildLandscape({ id: 'tpl_land_harbor_logistics', name: 'Harbor Logistics Landscape', description: 'Horizontal warehouse & transport badge in deep teal with amber accent.', category: 'corporate', primary: '#134e4a', accent: '#f59e0b', surface: '#f8fafc', ink: '#0f172a', muted: '#475569' }),
  buildLandscape({ id: 'tpl_land_campus_pass', name: 'Campus Horizontal Pass', description: 'Wide student & faculty credential in classic royal blue and gold.', category: 'school', primary: '#1e3a8a', accent: '#eab308', surface: '#ffffff', ink: '#0f172a', muted: '#64748b', font: SERIF }),
  buildLandscape({ id: 'tpl_land_clinic_staff', name: 'Clinic Horizontal Staff', description: 'Horizontal medical & dental staff badge with clean clinical sky accent.', category: 'medical', primary: '#0284c7', accent: '#10b981', surface: '#ffffff', ink: '#0f172a', muted: '#64748b' }),
  buildLandscape({ id: 'tpl_land_summit_badge', name: 'Summit Wide Event Badge', description: 'Horizontal conference delegate badge in dark slate and coral.', category: 'event', primary: '#111827', accent: '#f43f5e', surface: '#ffffff', ink: '#0f172a', muted: '#64748b' }),
  buildLandscape({ id: 'tpl_land_studio_minimal', name: 'Studio Minimal Landscape', description: 'Clean monochrome horizontal credential for modern creative offices.', category: 'minimal', primary: '#18181b', accent: '#71717a', surface: '#fafafa', ink: '#09090b', muted: '#52525b' }),
];
