import type { CardTemplate, CardElement, ElementStyle } from '../types/index.ts';
import { extendedCanvaCollection } from './collection-50.ts';

let counter = 0;
const uid = (prefix = 'el') => `${prefix}_${++counter}`;

function txt(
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
    textTransform?: 'none' | 'uppercase' | 'lowercase' | 'capitalize';
    staticText?: string;
    backgroundColor?: string;
    borderRadius?: number;
    zIndex?: number;
  } = {}
): CardElement {
  const style: ElementStyle = {
    fontSize: opts.fontSize ?? 18,
    fontFamily: opts.fontFamily ?? "'Plus Jakarta Sans', 'Inter', sans-serif",
    fontWeight: opts.fontWeight ?? '500',
    color: opts.color ?? '#0f172a',
    textAlign: opts.textAlign ?? 'left',
    letterSpacing: opts.letterSpacing ?? 0,
    lineHeight: opts.lineHeight ?? 1.2,
    textTransform: opts.textTransform ?? 'none',
    backgroundColor: opts.backgroundColor,
    borderRadius: opts.borderRadius,
  };
  return {
    id: uid('txt'),
    type: 'text',
    field,
    staticText: opts.staticText,
    label,
    x,
    y,
    width,
    height,
    zIndex: opts.zIndex ?? 10,
    style,
  };
}

function shape(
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
): CardElement {
  return {
    id: uid('shp'),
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
  };
}

function img(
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
    objectFit?: 'cover' | 'contain' | 'fill';
    zIndex?: number;
  } = {}
): CardElement {
  return {
    id: uid('img'),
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
  };
}

function qr(
  x: number,
  y: number,
  size: number,
  opts: { backgroundColor?: string; borderRadius?: number; zIndex?: number } = {}
): CardElement {
  return {
    id: uid('qr'),
    type: 'qr',
    label: 'QR Code',
    x,
    y,
    width: size,
    height: size,
    zIndex: opts.zIndex ?? 10,
    style: {
      backgroundColor: opts.backgroundColor ?? '#ffffff',
      borderRadius: opts.borderRadius ?? 8,
    },
  };
}

function barcode(
  x: number,
  y: number,
  width: number,
  height: number,
  opts: { backgroundColor?: string; color?: string; zIndex?: number } = {}
): CardElement {
  return {
    id: uid('bc'),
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
  };
}

// ═══════════════════════════════════════════════════════════════════════
// 1. COBALT WAVE CORPORATE — Real Canva Background (DAHL9EF7whA)
// ═══════════════════════════════════════════════════════════════════════
const canvaCobaltWave: CardTemplate = {
  id: 'canva_cobalt_wave',
  name: 'Cobalt Wave Corporate',
  description: 'Clean Canva blue-wave geometric ID card with circular portrait, structured metadata rail, barcode, QR, and dual signatures.',
  category: 'corporate',
  cardWidth: 638,
  cardHeight: 1010,
  dpi: 300,
  isBuiltIn: true,
  backgroundImage: '/templates/canva_blue_wave.png',
  backgroundImageBack: '/templates/canva_blue_wave.png',
  frontElements: [
    // Brand Header (kept safely clear of Canva top-right diagonal wave)
    img('Org Logo', 'logo', 48, 66, 68, 68, { objectFit: 'contain', zIndex: 12 }),
    txt('Organization Name', 'orgName', 128, 74, 338, 34, {
      fontSize: 23,
      fontWeight: '800',
      color: '#0f3c80',
      lineHeight: 1.15,
      textTransform: 'uppercase',
      letterSpacing: 0.4,
    }),
    txt('Tagline', 'orgTagline', 128, 109, 338, 24, {
      fontSize: 14,
      fontWeight: '500',
      color: '#475569',
      lineHeight: 1.2,
    }),
    // Photo ring + circular portrait
    shape('Photo Halo', 184, 178, 270, 270, {
      shapeType: 'circle',
      backgroundColor: '#ffffff',
      borderWidth: 6,
      borderColor: '#0f4fa8',
      zIndex: 5,
    }),
    img('Photo', 'photo', 198, 192, 242, 242, {
      borderRadius: 999,
      objectFit: 'cover',
      zIndex: 8,
    }),
    // Identity Stack
    txt('Full Name', 'name', 44, 480, 550, 50, {
      fontSize: 36,
      fontWeight: '800',
      color: '#0f172a',
      textAlign: 'center',
      lineHeight: 1.15,
      textTransform: 'uppercase',
    }),
    txt('Designation / Role', 'role', 64, 536, 510, 34, {
      fontSize: 20,
      fontWeight: '700',
      color: '#0f4fa8',
      textAlign: 'center',
      letterSpacing: 2,
      textTransform: 'uppercase',
      lineHeight: 1.2,
    }),
    txt('ID Pill', 'code', 209, 586, 220, 42, {
      fontSize: 19,
      fontWeight: '700',
      color: '#ffffff',
      backgroundColor: '#0f4fa8',
      borderRadius: 999,
      textAlign: 'center',
      letterSpacing: 1.5,
      lineHeight: 1.55,
    }),
    shape('Divider', 96, 656, 446, 2, { backgroundColor: '#cbd5e1', zIndex: 4 }),
    // Key metadata aligned on clean two-column rails
    txt('DOB Label', undefined, 96, 682, 168, 28, { staticText: 'DATE OF BIRTH', fontSize: 14, fontWeight: '700', color: '#64748b', letterSpacing: 1 }),
    txt('DOB Value', 'dob', 278, 680, 264, 30, { fontSize: 19, fontWeight: '600', color: '#0f172a' }),
    txt('Blood Label', undefined, 96, 722, 168, 28, { staticText: 'BLOOD GROUP', fontSize: 14, fontWeight: '700', color: '#64748b', letterSpacing: 1 }),
    txt('Blood Value', 'blood', 278, 720, 264, 30, { fontSize: 19, fontWeight: '700', color: '#b91c1c' }),
    txt('Phone Label', undefined, 96, 762, 168, 28, { staticText: 'CONTACT NO.', fontSize: 14, fontWeight: '700', color: '#64748b', letterSpacing: 1 }),
    txt('Phone Value', 'contact', 278, 760, 264, 30, { fontSize: 19, fontWeight: '600', color: '#0f172a' }),
    // Crisp barcode zone with generous bottom clearance above Canva wave
    shape('Barcode Backing', 129, 822, 380, 84, { backgroundColor: '#ffffff', borderRadius: 10, borderWidth: 1, borderColor: '#e2e8f0', zIndex: 6 }),
    barcode(145, 834, 348, 60, { zIndex: 10 }),
  ],
  backElements: [
    txt('Back Heading', undefined, 60, 128, 518, 34, {
      staticText: 'TERMS & CONDITIONS',
      fontSize: 22,
      fontWeight: '800',
      color: '#0f3c80',
      textAlign: 'center',
      letterSpacing: 2,
    }),
    shape('Back Heading Line', 249, 170, 140, 3, { backgroundColor: '#0f4fa8', borderRadius: 2, zIndex: 4 }),
    txt('Terms Copy', undefined, 68, 198, 502, 118, {
      staticText: '• This card is the property of the issuing organization and is non-transferable.\n• Always wear this credential visibly on premises.\n• If found, please return it to the reception desk immediately.',
      fontSize: 16,
      fontWeight: '500',
      color: '#334155',
      lineHeight: 1.48,
    }),
    // Address & Emergency
    shape('Address Box', 60, 336, 518, 108, { backgroundColor: '#f1f5f9', borderRadius: 12, borderWidth: 1, borderColor: '#e2e8f0', zIndex: 3 }),
    txt('Address Label', undefined, 82, 352, 474, 22, { staticText: 'RESIDENTIAL ADDRESS', fontSize: 12, fontWeight: '700', color: '#0f4fa8', letterSpacing: 1.5 }),
    txt('Address Value', 'address', 82, 378, 474, 56, { fontSize: 16, fontWeight: '500', color: '#1e293b', lineHeight: 1.32 }),
    shape('Emergency Pill Bg', 60, 466, 518, 86, {
      backgroundColor: '#fee2e2',
      borderRadius: 14,
      borderWidth: 1,
      borderColor: '#fecaca',
      zIndex: 3,
    }),
    txt('Emergency Micro Label', undefined, 60, 480, 518, 20, {
      staticText: 'IN CASE OF EMERGENCY',
      fontSize: 12,
      fontWeight: '700',
      color: '#b91c1c',
      textAlign: 'center',
      letterSpacing: 1.8,
      zIndex: 12,
    }),
    txt('Emergency Pill', 'emergency', 60, 504, 518, 34, {
      fontSize: 26,
      fontWeight: '800',
      color: '#991b1b',
      textAlign: 'center',
      letterSpacing: 1,
      lineHeight: 1.2,
      zIndex: 12,
    }),
    // Validity row
    txt('Issued Label', undefined, 70, 576, 210, 22, { staticText: 'ISSUED ON', fontSize: 12, fontWeight: '700', color: '#64748b', textAlign: 'center', letterSpacing: 1.5 }),
    txt('Issued Value', 'issued', 70, 600, 210, 28, { fontSize: 19, fontWeight: '700', color: '#0f172a', textAlign: 'center' }),
    shape('Validity Divider', 318, 578, 2, 48, { backgroundColor: '#cbd5e1', zIndex: 4 }),
    txt('Valid Label', undefined, 358, 576, 210, 22, { staticText: 'VALID UPTO', fontSize: 12, fontWeight: '700', color: '#64748b', textAlign: 'center', letterSpacing: 1.5 }),
    txt('Valid Value', 'valid', 358, 600, 210, 28, { fontSize: 19, fontWeight: '700', color: '#0f172a', textAlign: 'center' }),
    // QR + Signature Zones with ZERO overlap
    qr(68, 668, 160, { backgroundColor: '#ffffff', borderRadius: 10 }),
    txt('QR Caption', undefined, 68, 834, 160, 20, { staticText: 'SCAN TO VERIFY', fontSize: 11, fontWeight: '700', color: '#64748b', textAlign: 'center', letterSpacing: 1.2 }),
    img('Admin Signature', 'signature1', 268, 678, 140, 74, { objectFit: 'contain', zIndex: 10 }),
    shape('Sig1 Line', 262, 760, 152, 2, { backgroundColor: '#334155', zIndex: 4 }),
    txt('Sig1 Label', undefined, 258, 768, 160, 24, { staticText: 'Admin Head', fontSize: 14, fontWeight: '700', color: '#0f3c80', textAlign: 'center' }),
    img('Authorized Signature', 'signature2', 432, 678, 140, 74, { objectFit: 'contain', zIndex: 10 }),
    shape('Sig2 Line', 426, 760, 152, 2, { backgroundColor: '#334155', zIndex: 4 }),
    txt('Sig2 Label', undefined, 422, 768, 160, 24, { staticText: 'Authorized Sign.', fontSize: 14, fontWeight: '700', color: '#0f3c80', textAlign: 'center' }),
  ],
};

// ═══════════════════════════════════════════════════════════════════════
// 2. WARM ARCH STUDIO — Inspired by Canva DAHM12ETQbA
// ═══════════════════════════════════════════════════════════════════════
const canvaWarmArch: CardTemplate = {
  id: 'canva_warm_arch',
  name: 'Warm Arch Studio',
  description: 'Editorial layered arch design from Canva in deep slate-teal, warm gold, apricot, terracotta, and emerald with barcode & QR.',
  category: 'corporate',
  cardWidth: 638,
  cardHeight: 1010,
  dpi: 300,
  isBuiltIn: true,
  frontElements: [
    // Deep slate-teal base + layered warm arch crown
    shape('Base Canvas', 0, 0, 638, 1010, { backgroundColor: '#23414e', zIndex: 0 }),
    shape('Emerald Top Band', 0, 0, 638, 162, { backgroundColor: '#2a9d8f', zIndex: 1 }),
    shape('Terracotta Layer', 48, -40, 542, 272, { backgroundColor: '#e76f51', borderRadius: 44, zIndex: 2 }),
    shape('Apricot Layer', 98, -40, 442, 332, { backgroundColor: '#f4a261', borderRadius: 56, zIndex: 3 }),
    shape('Gold Arch', 148, -40, 342, 476, { backgroundColor: '#e9c46a', borderRadius: 171, zIndex: 4 }),
    // Brand inside gold arch
    img('Org Logo', 'logo', 176, 46, 62, 62, { objectFit: 'contain', zIndex: 10 }),
    txt('Organization Name', 'orgName', 246, 52, 224, 52, {
      fontSize: 20,
      fontWeight: '800',
      color: '#1e3540',
      lineHeight: 1.15,
    }),
    // Photo framed inside arch
    shape('Photo Border Ring', 184, 146, 270, 270, { shapeType: 'circle', backgroundColor: '#23414e', zIndex: 6 }),
    img('Photo', 'photo', 194, 156, 250, 250, { borderRadius: 999, objectFit: 'cover', zIndex: 9 }),
    // Name & role
    txt('Full Name', 'name', 44, 482, 550, 52, {
      fontSize: 40,
      fontWeight: '800',
      color: '#ffffff',
      textAlign: 'center',
      textTransform: 'uppercase',
      lineHeight: 1.12,
    }),
    txt('Designation / Role', 'role', 64, 542, 510, 34, {
      fontSize: 21,
      fontWeight: '600',
      color: '#e9c46a',
      textAlign: 'center',
      letterSpacing: 2.5,
      textTransform: 'uppercase',
    }),
    // Details block
    txt('ID Label', undefined, 94, 624, 142, 30, { staticText: 'ID No', fontSize: 20, fontWeight: '600', color: '#cbd5e1' }),
    txt('ID Colon', undefined, 238, 624, 16, 30, { staticText: ':', fontSize: 20, fontWeight: '600', color: '#e9c46a' }),
    txt('ID Value', 'code', 260, 624, 290, 30, { fontSize: 21, fontWeight: '700', color: '#ffffff' }),
    txt('Phone Label', undefined, 94, 672, 142, 30, { staticText: 'Phone', fontSize: 20, fontWeight: '600', color: '#cbd5e1' }),
    txt('Phone Colon', undefined, 238, 672, 16, 30, { staticText: ':', fontSize: 20, fontWeight: '600', color: '#e9c46a' }),
    txt('Phone Value', 'contact', 260, 672, 290, 30, { fontSize: 20, fontWeight: '600', color: '#ffffff' }),
    txt('Blood Label', undefined, 94, 720, 142, 30, { staticText: 'Blood', fontSize: 20, fontWeight: '600', color: '#cbd5e1' }),
    txt('Blood Colon', undefined, 238, 720, 16, 30, { staticText: ':', fontSize: 20, fontWeight: '600', color: '#e9c46a' }),
    txt('Blood Value', 'blood', 260, 720, 290, 30, { fontSize: 21, fontWeight: '700', color: '#f4a261' }),
    txt('DOB Label', undefined, 94, 768, 142, 30, { staticText: 'DOB', fontSize: 20, fontWeight: '600', color: '#cbd5e1' }),
    txt('DOB Colon', undefined, 238, 768, 16, 30, { staticText: ':', fontSize: 20, fontWeight: '600', color: '#e9c46a' }),
    txt('DOB Value', 'dob', 260, 768, 290, 30, { fontSize: 20, fontWeight: '600', color: '#ffffff' }),
    // Crisp white barcode footer
    shape('Barcode Footer', 0, 858, 638, 152, { backgroundColor: '#ffffff', zIndex: 2 }),
    barcode(119, 888, 400, 88, { color: '#1e3540', zIndex: 10 }),
  ],
  backElements: [
    shape('Back Base', 0, 0, 638, 1010, { backgroundColor: '#23414e', zIndex: 0 }),
    shape('Emerald Top Band', 0, 0, 638, 100, { backgroundColor: '#2a9d8f', zIndex: 1 }),
    shape('Terracotta Layer', 48, -40, 542, 186, { backgroundColor: '#e76f51', borderRadius: 36, zIndex: 2 }),
    shape('Apricot Layer', 98, -40, 442, 236, { backgroundColor: '#f4a261', borderRadius: 48, zIndex: 3 }),
    shape('Gold Arch', 148, -40, 342, 308, { backgroundColor: '#e9c46a', borderRadius: 150, zIndex: 4 }),
    txt('Back Org Name', 'orgName', 166, 62, 306, 56, {
      fontSize: 22,
      fontWeight: '800',
      color: '#1e3540',
      textAlign: 'center',
      lineHeight: 1.2,
    }),
    img('Back Logo', 'logo', 274, 134, 90, 90, { objectFit: 'contain', zIndex: 10 }),
    txt('Terms Heading', undefined, 50, 318, 538, 42, {
      staticText: 'TERMS & CONDITIONS',
      fontSize: 28,
      fontWeight: '800',
      color: '#ffffff',
      textAlign: 'center',
      letterSpacing: 1.5,
    }),
    txt('Terms Text', undefined, 78, 384, 482, 152, {
      staticText: '• Identification: Carry this card during working hours for verification.\n• Authorized Use: Strictly for official purposes; non-transferable.\n• Lost Card: Please contact administration or scan the QR below.',
      fontSize: 18,
      fontWeight: '400',
      color: '#e2e8f0',
      lineHeight: 1.5,
    }),
    txt('Issued Label', undefined, 114, 578, 120, 28, { staticText: 'Issued', fontSize: 20, fontWeight: '700', color: '#e9c46a' }),
    txt('Issued Val', 'issued', 248, 578, 280, 28, { fontSize: 20, fontWeight: '700', color: '#ffffff' }),
    txt('Valid Label', undefined, 114, 622, 120, 28, { staticText: 'Expire', fontSize: 20, fontWeight: '700', color: '#e9c46a' }),
    txt('Valid Val', 'valid', 248, 622, 280, 28, { fontSize: 20, fontWeight: '700', color: '#ffffff' }),
    qr(78, 706, 168, { backgroundColor: '#ffffff', borderRadius: 12 }),
    txt('Emergency Label', undefined, 284, 718, 280, 24, { staticText: 'EMERGENCY CONTACT', fontSize: 13, fontWeight: '700', color: '#f4a261', letterSpacing: 1.5 }),
    txt('Emergency Value', 'emergency', 284, 746, 280, 32, { fontSize: 23, fontWeight: '800', color: '#ffffff' }),
    img('Signature', 'signature1', 284, 796, 160, 62, { objectFit: 'contain', zIndex: 10 }),
    shape('Sig Line', 284, 864, 180, 2, { backgroundColor: '#e9c46a', zIndex: 4 }),
    txt('Sig Label', undefined, 284, 872, 180, 24, { staticText: 'Authorized Sign.', fontSize: 14, fontWeight: '600', color: '#cbd5e1' }),
    shape('Footer Accent', 0, 962, 638, 48, { backgroundColor: '#2a9d8f', zIndex: 2 }),
  ],
};

// ═══════════════════════════════════════════════════════════════════════
// 3. OBSIDIAN AMBER PORTRAIT — Inspired by Canva DAHL9IJvErU
// ═══════════════════════════════════════════════════════════════════════
const canvaObsidianAmber: CardTemplate = {
  id: 'canva_obsidian_amber',
  name: 'Obsidian Amber Portrait',
  description: 'Matte black portrait credential from Canva with vibrant studio-orange offset frame, editorial left-aligned typography, and crisp barcode.',
  category: 'corporate',
  cardWidth: 638,
  cardHeight: 1010,
  dpi: 300,
  isBuiltIn: true,
  frontElements: [
    shape('Dark Canvas', 0, 0, 638, 1010, { backgroundColor: '#111315', zIndex: 0 }),
    // Header
    txt('Org Name', 'orgName', 56, 54, 410, 36, {
      fontSize: 23,
      fontWeight: '800',
      color: '#ffffff',
      letterSpacing: 1.2,
    }),
    img('Org Logo', 'logo', 526, 44, 56, 56, { objectFit: 'contain', zIndex: 10 }),
    // Signature offset orange frame plates behind large rounded portrait
    shape('Orange Accent Top Right', 370, 128, 224, 340, { backgroundColor: '#ff6a1a', borderRadius: 30, zIndex: 2 }),
    shape('Orange Accent Bottom Left', 44, 410, 240, 310, { backgroundColor: '#ff6a1a', borderRadius: 30, zIndex: 2 }),
    img('Photo', 'photo', 56, 140, 526, 568, {
      borderRadius: 26,
      objectFit: 'cover',
      zIndex: 6,
    }),
    // Editorial Left-Aligned Name + Role
    txt('Full Name', 'name', 56, 742, 526, 56, {
      fontSize: 44,
      fontWeight: '800',
      color: '#ffffff',
      lineHeight: 1.08,
    }),
    txt('Designation / Role', 'role', 56, 804, 526, 32, {
      fontSize: 22,
      fontWeight: '500',
      color: '#d4d4d8',
      letterSpacing: 1,
    }),
    // Bottom barcode + ID No row
    shape('Barcode Backing', 56, 878, 286, 78, { backgroundColor: '#ffffff', borderRadius: 8, zIndex: 4 }),
    barcode(66, 886, 266, 62, { color: '#111315', zIndex: 10 }),
    txt('ID Label', undefined, 366, 892, 216, 22, { staticText: 'ID NUMBER', fontSize: 12, fontWeight: '700', color: '#ff6a1a', textAlign: 'right', letterSpacing: 2 }),
    txt('ID Value', 'code', 366, 916, 216, 32, { fontSize: 23, fontWeight: '700', color: '#ffffff', textAlign: 'right', letterSpacing: 1 }),
  ],
  backElements: [
    shape('Dark Canvas', 0, 0, 638, 1010, { backgroundColor: '#111315', zIndex: 0 }),
    shape('Top Amber Stripe', 0, 0, 638, 14, { backgroundColor: '#ff6a1a', zIndex: 2 }),
    txt('Org Name', 'orgName', 56, 68, 526, 38, {
      fontSize: 25,
      fontWeight: '800',
      color: '#ffffff',
      letterSpacing: 1,
    }),
    txt('Back Subhead', undefined, 56, 108, 526, 24, {
      staticText: 'CREDENTIAL & EMERGENCY DETAILS',
      fontSize: 13,
      fontWeight: '700',
      color: '#ff6a1a',
      letterSpacing: 2,
    }),
    shape('Divider', 56, 152, 526, 2, { backgroundColor: '#27272a', zIndex: 2 }),
    txt('Phone Label', undefined, 56, 186, 200, 22, { staticText: 'CONTACT', fontSize: 12, fontWeight: '700', color: '#a1a1aa', letterSpacing: 1.5 }),
    txt('Phone Value', 'contact', 56, 212, 260, 32, { fontSize: 22, fontWeight: '700', color: '#ffffff' }),
    txt('Blood Label', undefined, 356, 186, 226, 22, { staticText: 'BLOOD GROUP', fontSize: 12, fontWeight: '700', color: '#a1a1aa', letterSpacing: 1.5 }),
    txt('Blood Value', 'blood', 356, 212, 226, 32, { fontSize: 24, fontWeight: '800', color: '#ff6a1a' }),
    txt('DOB Label', undefined, 56, 276, 200, 22, { staticText: 'DATE OF BIRTH', fontSize: 12, fontWeight: '700', color: '#a1a1aa', letterSpacing: 1.5 }),
    txt('DOB Value', 'dob', 56, 302, 260, 32, { fontSize: 22, fontWeight: '700', color: '#ffffff' }),
    txt('Valid Label', undefined, 356, 276, 226, 22, { staticText: 'VALID UPTO', fontSize: 12, fontWeight: '700', color: '#a1a1aa', letterSpacing: 1.5 }),
    txt('Valid Value', 'valid', 356, 302, 226, 32, { fontSize: 22, fontWeight: '700', color: '#ffffff' }),
    txt('Address Label', undefined, 56, 368, 526, 22, { staticText: 'ADDRESS', fontSize: 12, fontWeight: '700', color: '#a1a1aa', letterSpacing: 1.5 }),
    txt('Address Value', 'address', 56, 396, 526, 78, { fontSize: 18, fontWeight: '500', color: '#e4e4e7', lineHeight: 1.4 }),
    // Amber-bordered emergency box
    shape('Emergency Card', 56, 496, 526, 92, { backgroundColor: '#1f1612', borderRadius: 14, borderWidth: 2, borderColor: '#ff6a1a', zIndex: 2 }),
    txt('Emergency Micro', undefined, 82, 514, 474, 20, { staticText: 'EMERGENCY CONTACT', fontSize: 12, fontWeight: '700', color: '#ff8f52', letterSpacing: 2 }),
    txt('Emergency Value', 'emergency', 82, 538, 474, 34, { fontSize: 26, fontWeight: '800', color: '#ffffff', letterSpacing: 1 }),
    // Centered QR + signature footer
    qr(219, 634, 200, { backgroundColor: '#ffffff', borderRadius: 14 }),
    txt('Scan Note', undefined, 56, 852, 526, 24, { staticText: 'Scan QR to verify cardholder authenticity', fontSize: 14, fontWeight: '500', color: '#a1a1aa', textAlign: 'center' }),
    shape('Bottom Divider', 56, 902, 526, 1, { backgroundColor: '#27272a', zIndex: 2 }),
    txt('Org Footer', 'orgWebsite', 56, 924, 526, 26, { fontSize: 15, fontWeight: '600', color: '#ff6a1a', textAlign: 'center', letterSpacing: 0.8 }),
  ],
};

// ═══════════════════════════════════════════════════════════════════════
// 4. MAGENTA PULSE QR PASS — Inspired by Canva DAHL9BI9mJo
// ═══════════════════════════════════════════════════════════════════════
const canvaMagentaQR: CardTemplate = {
  id: 'canva_magenta_qr',
  name: 'Magenta Pulse QR Pass',
  description: 'High-contrast obsidian pass from Canva with electric magenta ribbons, oversized portrait circle, and instant-scan QR back.',
  category: 'event',
  cardWidth: 638,
  cardHeight: 1010,
  dpi: 300,
  isBuiltIn: true,
  frontElements: [
    shape('Base Black', 0, 0, 638, 1010, { backgroundColor: '#070709', zIndex: 0 }),
    // Crisp magenta architectural ribbon counterweights (clear of name text)
    shape('Top Left Arc', -90, -80, 230, 230, { shapeType: 'circle', backgroundColor: 'transparent', borderWidth: 34, borderColor: '#e500a4', zIndex: 1 }),
    shape('Bottom Right Arc', 524, 804, 240, 240, { shapeType: 'circle', backgroundColor: 'transparent', borderWidth: 32, borderColor: '#e500a4', zIndex: 1 }),
    // Brand crown
    img('Org Logo', 'logo', 274, 72, 90, 90, { objectFit: 'contain', zIndex: 10 }),
    txt('Org Name', 'orgName', 64, 174, 510, 42, {
      fontSize: 30,
      fontWeight: '800',
      color: '#ffffff',
      textAlign: 'center',
      letterSpacing: 1,
    }),
    // Oversized circular photo
    shape('Photo Ring', 114, 248, 410, 410, { shapeType: 'circle', backgroundColor: '#18181b', borderWidth: 4, borderColor: '#e500a4', zIndex: 4 }),
    img('Photo', 'photo', 124, 258, 390, 390, { borderRadius: 999, objectFit: 'cover', zIndex: 8 }),
    // Clean centered name & role
    txt('Full Name', 'name', 44, 706, 550, 56, {
      fontSize: 44,
      fontWeight: '800',
      color: '#ffffff',
      textAlign: 'center',
      lineHeight: 1.1,
    }),
    txt('Role', 'role', 64, 770, 510, 34, {
      fontSize: 23,
      fontWeight: '500',
      color: '#f9a8d4',
      textAlign: 'center',
      letterSpacing: 1,
    }),
    txt('Code Pill', 'code', 209, 836, 220, 44, {
      fontSize: 20,
      fontWeight: '700',
      color: '#070709',
      backgroundColor: '#ffffff',
      borderRadius: 999,
      textAlign: 'center',
      letterSpacing: 1.5,
      lineHeight: 1.65,
    }),
  ],
  backElements: [
    shape('Base Black', 0, 0, 638, 1010, { backgroundColor: '#070709', zIndex: 0 }),
    shape('Right Ribbon', 598, 140, 80, 420, { backgroundColor: '#e500a4', borderRadius: 40, zIndex: 1 }),
    txt('Mobile Label', undefined, 68, 108, 480, 28, { staticText: 'Mobile', fontSize: 21, fontWeight: '800', color: '#e500a4' }),
    txt('Mobile Value', 'contact', 68, 142, 480, 36, { fontSize: 26, fontWeight: '600', color: '#ffffff' }),
    txt('Emergency Label', undefined, 68, 218, 480, 28, { staticText: 'Emergency', fontSize: 21, fontWeight: '800', color: '#e500a4' }),
    txt('Emergency Value', 'emergency', 68, 252, 480, 36, { fontSize: 26, fontWeight: '600', color: '#ffffff' }),
    txt('Address Label', undefined, 68, 328, 480, 28, { staticText: 'Address', fontSize: 21, fontWeight: '800', color: '#e500a4' }),
    txt('Address Value', 'address', 68, 362, 480, 74, { fontSize: 20, fontWeight: '500', color: '#e4e4e7', lineHeight: 1.4 }),
    qr(169, 492, 300, { backgroundColor: '#ffffff', borderRadius: 18 }),
    txt('Return Message', undefined, 68, 822, 502, 68, {
      staticText: "Found ID? Scan QR\nand we'll notify the owner.",
      fontSize: 24,
      fontWeight: '600',
      color: '#ffffff',
      textAlign: 'center',
      lineHeight: 1.35,
    }),
    txt('Valid Row', 'valid', 68, 926, 502, 26, { fontSize: 16, fontWeight: '600', color: '#f9a8d4', textAlign: 'center', letterSpacing: 1 }),
  ],
};

// ═══════════════════════════════════════════════════════════════════════
// 5. ACADEMIC CREST CAMPUS — School & University CR80 Portrait
// ═══════════════════════════════════════════════════════════════════════
const canvaAcademicCrest: CardTemplate = {
  id: 'canva_academic_crest',
  name: 'Academic Crest Campus',
  description: 'Precision school & university ID card in royal navy and academic gold with clean double-ring photo, structured rows, emergency pill, and non-overlapping signatures.',
  category: 'school',
  cardWidth: 638,
  cardHeight: 1010,
  dpi: 300,
  isBuiltIn: true,
  frontElements: [
    shape('White Base', 0, 0, 638, 1010, { backgroundColor: '#ffffff', zIndex: 0 }),
    shape('Navy Crown', 0, 0, 638, 226, { backgroundColor: '#0a2f5c', zIndex: 1 }),
    shape('Gold Rule', 0, 226, 638, 10, { backgroundColor: '#d4a017', zIndex: 2 }),
    // Crest + Institution Header
    img('School Logo', 'logo', 28, 36, 92, 92, { objectFit: 'contain', zIndex: 10 }),
    txt('School Name', 'orgName', 132, 42, 478, 48, {
      fontSize: 30,
      fontWeight: '800',
      fontFamily: "'Playfair Display', serif",
      color: '#ffffff',
      textAlign: 'left',
      lineHeight: 1.15,
    }),
    txt('Affiliation / Tagline', 'orgTagline', 132, 94, 478, 30, {
      fontSize: 15,
      fontWeight: '500',
      color: '#e2e8f0',
      lineHeight: 1.25,
    }),
    // Photo centered overlapping navy/white horizon intentionally
    shape('Outer Gold Ring', 174, 152, 290, 290, { shapeType: 'circle', backgroundColor: '#ffffff', borderWidth: 8, borderColor: '#d4a017', zIndex: 6 }),
    img('Photo', 'photo', 190, 168, 258, 258, { borderRadius: 999, borderWidth: 4, borderColor: '#0a2f5c', objectFit: 'cover', zIndex: 9 }),
    // ID Code + Name + Gold Divider + Role
    txt('ID Code', 'code', 64, 466, 510, 32, {
      fontSize: 22,
      fontWeight: '800',
      color: '#0a2f5c',
      textAlign: 'center',
      letterSpacing: 2,
    }),
    txt('Full Name', 'name', 38, 506, 562, 50, {
      fontSize: 38,
      fontWeight: '800',
      color: '#0f172a',
      textAlign: 'center',
      textTransform: 'uppercase',
      lineHeight: 1.15,
    }),
    shape('Name Divider', 169, 568, 300, 3, { backgroundColor: '#d4a017', borderRadius: 2, zIndex: 4 }),
    txt('Role / Designation', 'role', 64, 584, 510, 34, {
      fontSize: 22,
      fontWeight: '700',
      color: '#0a2f5c',
      textAlign: 'center',
      textTransform: 'uppercase',
      letterSpacing: 1.8,
    }),
    // Address Block
    txt('Address Heading', undefined, 64, 650, 510, 22, {
      staticText: 'ADDRESS',
      fontSize: 13,
      fontWeight: '800',
      color: '#64748b',
      textAlign: 'center',
      letterSpacing: 2,
    }),
    txt('Address Value', 'address', 64, 678, 510, 96, {
      fontSize: 19,
      fontWeight: '600',
      color: '#1e293b',
      textAlign: 'center',
      lineHeight: 1.4,
    }),
    // Bottom Validity Footer
    shape('Footer Band', 0, 868, 638, 142, { backgroundColor: '#f8fafc', zIndex: 1 }),
    shape('Footer Top Rule', 0, 868, 638, 2, { backgroundColor: '#e2e8f0', zIndex: 2 }),
    txt('Issued Value', 'issued', 44, 898, 240, 30, { fontSize: 23, fontWeight: '800', color: '#0a2f5c', textAlign: 'center' }),
    txt('Issued Label', undefined, 44, 932, 240, 22, { staticText: 'ISSUED ON', fontSize: 13, fontWeight: '700', color: '#64748b', textAlign: 'center', letterSpacing: 1.5 }),
    shape('Footer Split', 318, 898, 2, 58, { backgroundColor: '#cbd5e1', zIndex: 3 }),
    txt('Valid Value', 'valid', 354, 898, 240, 30, { fontSize: 23, fontWeight: '800', color: '#0a2f5c', textAlign: 'center' }),
    txt('Valid Label', undefined, 354, 932, 240, 22, { staticText: 'VALID UPTO', fontSize: 13, fontWeight: '700', color: '#64748b', textAlign: 'center', letterSpacing: 1.5 }),
  ],
  backElements: [
    shape('White Base', 0, 0, 638, 1010, { backgroundColor: '#ffffff', zIndex: 0 }),
    shape('Navy Banner', 0, 0, 638, 134, { backgroundColor: '#0a2f5c', zIndex: 1 }),
    shape('Gold Rule', 0, 134, 638, 8, { backgroundColor: '#d4a017', zIndex: 2 }),
    txt('Banner Rules', undefined, 40, 30, 558, 76, {
      staticText: '• The I-Card is non-transferable.\n• If found, please return it to the school reception.',
      fontSize: 19,
      fontWeight: '600',
      color: '#ffffff',
      textAlign: 'center',
      lineHeight: 1.55,
    }),
    // Clean aligned info table
    txt('BG Label', undefined, 62, 198, 196, 30, { staticText: 'Blood Group', fontSize: 22, fontWeight: '700', color: '#0f172a' }),
    txt('BG Colon', undefined, 266, 198, 20, 30, { staticText: ':', fontSize: 22, fontWeight: '700', color: '#d4a017' }),
    txt('BG Value', 'blood', 294, 198, 280, 30, { fontSize: 23, fontWeight: '800', color: '#b91c1c' }),
    shape('Row Line 1', 62, 246, 514, 1, { backgroundColor: '#e2e8f0', zIndex: 2 }),
    txt('DOB Label', undefined, 62, 268, 196, 30, { staticText: 'Date of Birth', fontSize: 22, fontWeight: '700', color: '#0f172a' }),
    txt('DOB Colon', undefined, 266, 268, 20, 30, { staticText: ':', fontSize: 22, fontWeight: '700', color: '#d4a017' }),
    txt('DOB Value', 'dob', 294, 268, 280, 30, { fontSize: 22, fontWeight: '600', color: '#1e293b' }),
    shape('Row Line 2', 62, 316, 514, 1, { backgroundColor: '#e2e8f0', zIndex: 2 }),
    txt('Contact Label', undefined, 62, 338, 196, 30, { staticText: 'Contact No', fontSize: 22, fontWeight: '700', color: '#0f172a' }),
    txt('Contact Colon', undefined, 266, 338, 20, 30, { staticText: ':', fontSize: 22, fontWeight: '700', color: '#d4a017' }),
    txt('Contact Value', 'contact', 294, 338, 280, 30, { fontSize: 22, fontWeight: '600', color: '#1e293b' }),
    // Emergency pill box (generous padding, zero collision)
    shape('Emergency Pill Bg', 62, 412, 514, 108, { backgroundColor: '#fee2e2', borderRadius: 18, borderWidth: 1, borderColor: '#fecaca', zIndex: 2 }),
    txt('Emergency Title', undefined, 62, 430, 514, 26, { staticText: 'In Case Of Emergency Contact :', fontSize: 18, fontWeight: '700', color: '#991b1b', textAlign: 'center' }),
    txt('Emergency Number', 'emergency', 62, 464, 514, 38, { fontSize: 30, fontWeight: '800', color: '#7f1d1d', textAlign: 'center', letterSpacing: 1 }),
    // QR centered, signatures strictly ABOVE their lines and labels (ZERO overlap!)
    qr(239, 568, 160, { backgroundColor: '#ffffff', borderRadius: 10 }),
    img('Principal Sig', 'signature1', 50, 772, 190, 78, { objectFit: 'contain', zIndex: 8 }),
    shape('Sig1 Rule', 54, 856, 182, 2, { backgroundColor: '#0a2f5c', zIndex: 4 }),
    txt('Sig1 Label', undefined, 50, 864, 190, 26, { staticText: 'Principal', fontSize: 19, fontWeight: '800', color: '#0a2f5c', textAlign: 'center' }),
    img('Admin Sig', 'signature2', 398, 772, 190, 78, { objectFit: 'contain', zIndex: 8 }),
    shape('Sig2 Rule', 402, 856, 182, 2, { backgroundColor: '#0a2f5c', zIndex: 4 }),
    txt('Sig2 Label', undefined, 398, 864, 190, 26, { staticText: 'Admin Head', fontSize: 19, fontWeight: '800', color: '#0a2f5c', textAlign: 'center' }),
    // Grounded Navy Footer Strip
    shape('Bottom Footer', 0, 938, 638, 72, { backgroundColor: '#0a2f5c', zIndex: 1 }),
    txt('Org Website Footer', 'orgWebsite', 44, 960, 550, 28, { fontSize: 17, fontWeight: '600', color: '#f8fafc', textAlign: 'center', letterSpacing: 0.8 }),
  ],
};

// ═══════════════════════════════════════════════════════════════════════
// 6. EXECUTIVE HORIZON LANDSCAPE — Inspired by Canva DAHR3mX_lfk (1010×638)
// ═══════════════════════════════════════════════════════════════════════
const canvaExecutiveLandscape: CardTemplate = {
  id: 'canva_executive_landscape',
  name: 'Executive Horizon Landscape',
  description: 'CR80 landscape corporate credential inspired by futuristic Canva geometry — obsidian slate, crisp cyan rail, left portrait, and instant-scan QR.',
  category: 'corporate',
  cardWidth: 1010,
  cardHeight: 638,
  dpi: 300,
  isBuiltIn: true,
  frontElements: [
    shape('Slate Base', 0, 0, 1010, 638, { backgroundColor: '#0f172a', zIndex: 0 }),
    shape('Cyan Left Rail', 0, 0, 22, 638, { backgroundColor: '#38bdf8', zIndex: 2 }),
    shape('Panel Frame', 48, 38, 914, 562, { backgroundColor: 'transparent', borderRadius: 20, borderWidth: 1, borderColor: '#334155', zIndex: 1 }),
    // Top Brand Header
    img('Org Logo', 'logo', 82, 66, 62, 62, { objectFit: 'contain', zIndex: 10 }),
    txt('Org Name', 'orgName', 160, 74, 560, 38, {
      fontSize: 28,
      fontWeight: '800',
      color: '#ffffff',
      letterSpacing: 1.5,
      textTransform: 'uppercase',
    }),
    txt('Tagline', 'orgTagline', 160, 110, 560, 24, {
      fontSize: 14,
      fontWeight: '500',
      color: '#94a3b8',
      letterSpacing: 1,
    }),
    // Portrait left
    shape('Photo Backing', 82, 174, 260, 320, { backgroundColor: '#1e293b', borderRadius: 20, borderWidth: 2, borderColor: '#38bdf8', zIndex: 4 }),
    img('Photo', 'photo', 90, 182, 244, 304, { borderRadius: 16, objectFit: 'cover', zIndex: 8 }),
    // Center identity stack
    txt('Full Name', 'name', 382, 194, 390, 44, {
      fontSize: 30,
      fontWeight: '800',
      color: '#ffffff',
      lineHeight: 1.15,
    }),
    txt('Role', 'role', 382, 250, 390, 32, {
      fontSize: 20,
      fontWeight: '700',
      color: '#38bdf8',
      textTransform: 'uppercase',
      letterSpacing: 2,
    }),
    shape('Rule', 382, 300, 140, 3, { backgroundColor: '#38bdf8', borderRadius: 2, zIndex: 4 }),
    txt('ID Label', undefined, 382, 330, 120, 22, { staticText: 'ID CODE', fontSize: 12, fontWeight: '700', color: '#64748b', letterSpacing: 1.5 }),
    txt('ID Value', 'code', 506, 326, 266, 28, { fontSize: 21, fontWeight: '700', color: '#ffffff' }),
    txt('Phone Label', undefined, 382, 376, 120, 22, { staticText: 'MOBILE', fontSize: 12, fontWeight: '700', color: '#64748b', letterSpacing: 1.5 }),
    txt('Phone Value', 'contact', 506, 372, 266, 28, { fontSize: 20, fontWeight: '600', color: '#e2e8f0' }),
    txt('Blood Label', undefined, 382, 422, 120, 22, { staticText: 'BLOOD', fontSize: 12, fontWeight: '700', color: '#64748b', letterSpacing: 1.5 }),
    txt('Blood Value', 'blood', 506, 418, 266, 28, { fontSize: 21, fontWeight: '800', color: '#f87171' }),
    txt('Valid Label', undefined, 382, 468, 120, 22, { staticText: 'VALID UPTO', fontSize: 12, fontWeight: '700', color: '#64748b', letterSpacing: 1.5 }),
    txt('Valid Value', 'valid', 506, 464, 266, 28, { fontSize: 20, fontWeight: '600', color: '#e2e8f0' }),
    // Right QR rail
    qr(792, 198, 136, { backgroundColor: '#ffffff', borderRadius: 12 }),
    txt('Scan Label', undefined, 782, 350, 156, 20, { staticText: 'VERIFY PASS', fontSize: 11, fontWeight: '700', color: '#94a3b8', textAlign: 'center', letterSpacing: 1.5 }),
    // Bottom footer strip
    txt('Issued Strip', 'issued', 82, 536, 320, 24, { fontSize: 14, fontWeight: '600', color: '#94a3b8', letterSpacing: 1 }),
    txt('Website Strip', 'orgWebsite', 560, 536, 368, 24, { fontSize: 14, fontWeight: '600', color: '#38bdf8', textAlign: 'right', letterSpacing: 0.5 }),
  ],
  backElements: [
    shape('Light Back Canvas', 0, 0, 1010, 638, { backgroundColor: '#f8fafc', zIndex: 0 }),
    shape('Top Dark Header', 0, 0, 1010, 96, { backgroundColor: '#0f172a', zIndex: 1 }),
    shape('Cyan Accent Line', 0, 96, 1010, 6, { backgroundColor: '#38bdf8', zIndex: 2 }),
    txt('Back Title', undefined, 64, 30, 882, 36, { staticText: 'EMPLOYEE CREDENTIAL TERMS & EMERGENCY INFO', fontSize: 20, fontWeight: '800', color: '#ffffff', letterSpacing: 2 }),
    txt('DOB Label', undefined, 64, 146, 190, 22, { staticText: 'DATE OF BIRTH', fontSize: 12, fontWeight: '700', color: '#64748b', letterSpacing: 1.5 }),
    txt('DOB Value', 'dob', 64, 174, 240, 30, { fontSize: 22, fontWeight: '700', color: '#0f172a' }),
    txt('Emergency Label', undefined, 344, 146, 260, 22, { staticText: 'EMERGENCY CONTACT', fontSize: 12, fontWeight: '700', color: '#b91c1c', letterSpacing: 1.5 }),
    txt('Emergency Value', 'emergency', 344, 174, 260, 30, { fontSize: 22, fontWeight: '800', color: '#991b1b' }),
    txt('Address Label', undefined, 64, 242, 540, 22, { staticText: 'RESIDENTIAL ADDRESS', fontSize: 12, fontWeight: '700', color: '#64748b', letterSpacing: 1.5 }),
    txt('Address Value', 'address', 64, 270, 540, 90, { fontSize: 19, fontWeight: '500', color: '#1e293b', lineHeight: 1.4 }),
    txt('Terms Copy', undefined, 64, 382, 540, 80, {
      staticText: '• Non-transferable. Return to HR/Security immediately upon separation.\n• If found, please contact the organization listed on the front.',
      fontSize: 15,
      fontWeight: '500',
      color: '#475569',
      lineHeight: 1.48,
    }),
    img('Authorized Sig', 'signature1', 706, 250, 220, 92, { objectFit: 'contain', zIndex: 8 }),
    shape('Sig Rule', 706, 352, 220, 2, { backgroundColor: '#0f172a', zIndex: 4 }),
    txt('Sig Label', undefined, 706, 362, 220, 24, { staticText: 'Authorized Signatory', fontSize: 15, fontWeight: '700', color: '#0f172a', textAlign: 'center' }),
    shape('Barcode Rail', 64, 492, 882, 92, { backgroundColor: '#ffffff', borderRadius: 12, borderWidth: 1, borderColor: '#e2e8f0', zIndex: 2 }),
    barcode(255, 504, 500, 68, { color: '#0f172a', zIndex: 10 }),
  ],
};

// ═══════════════════════════════════════════════════════════════════════
// 7. MINIMAL BLANK CANVAS — Clean Starter for Custom Canva Uploads
// ═══════════════════════════════════════════════════════════════════════
const minimalBlankCanvas: CardTemplate = {
  id: 'canva_minimal_blank',
  name: 'Blank Studio Canvas',
  description: 'Clean white CR80 starter with essential photo, name, role, ID code, QR, and signature slots — ideal for custom Canva background uploads.',
  category: 'minimal',
  cardWidth: 638,
  cardHeight: 1010,
  dpi: 300,
  isBuiltIn: true,
  frontElements: [
    img('Photo', 'photo', 209, 170, 220, 220, { borderRadius: 999, borderWidth: 2, borderColor: '#cbd5e1', objectFit: 'cover' }),
    txt('Full Name', 'name', 48, 430, 542, 48, { fontSize: 34, fontWeight: '700', color: '#0f172a', textAlign: 'center' }),
    txt('Designation / Role', 'role', 64, 486, 510, 32, { fontSize: 20, fontWeight: '500', color: '#475569', textAlign: 'center' }),
    txt('ID Code', 'code', 64, 534, 510, 30, { fontSize: 18, fontWeight: '700', color: '#0f172a', textAlign: 'center', letterSpacing: 1.5 }),
    barcode(159, 860, 320, 74),
  ],
  backElements: [
    txt('Address', 'address', 64, 200, 510, 90, { fontSize: 18, fontWeight: '500', color: '#1e293b', textAlign: 'center', lineHeight: 1.4 }),
    qr(239, 430, 160),
    img('Signature', 'signature1', 219, 760, 200, 76, { objectFit: 'contain' }),
    shape('Sig Line', 219, 844, 200, 2, { backgroundColor: '#334155', zIndex: 4 }),
    txt('Sig Label', undefined, 219, 854, 200, 24, { staticText: 'Authorized Sign.', fontSize: 15, fontWeight: '600', color: '#334155', textAlign: 'center' }),
  ],
};

export const builtInTemplates: CardTemplate[] = [
  canvaCobaltWave,
  canvaWarmArch,
  canvaObsidianAmber,
  canvaMagentaQR,
  canvaAcademicCrest,
  canvaExecutiveLandscape,
  minimalBlankCanvas,
  ...extendedCanvaCollection,
];

export function getBuiltInTemplates(): CardTemplate[] {
  return builtInTemplates.map((t) => ({ ...t }));
}
