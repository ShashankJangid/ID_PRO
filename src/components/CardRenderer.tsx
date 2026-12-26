import React, { useMemo } from 'react';
import { QRCodeCanvas } from 'qrcode.react';
import type { CardTemplate, CardData, CardElement, Organization, QRFieldKey } from '@/types';
import { getFieldValue } from '@/store';
import { encodeCode128B } from '@/lib/barcode';
import { parseLineHeightMultiplier, isSafeCanvaEmbedUrl } from '@/lib/format-utils';
import { isPhotoSlot, getCardPhotoValue } from '@/lib/photo-slots';
import { sanitizeFieldValue } from '@/lib/data-sanitize';
import { computeFittedTextLayout } from '@/lib/text-fit';

interface CardRendererProps {
  template: CardTemplate;
  cardData: CardData;
  organization: Organization;
  side: 'front' | 'back';
  scale?: number;
  className?: string;
  style?: React.CSSProperties;
  isExport?: boolean;
}


/** Get image URL for image source */
export function getImageUrl(
  el: CardElement,
  cardData: CardData,
  organization: Organization
): string | null {
  const src = el.imageSource;
  if (!src) return el.staticImageUrl || null;

  // Dynamic keyed or indexed sources: logo_N, signature_N, asset_N
  if (src.startsWith('logo_')) {
    const token = src.slice(5);
    const byKey = organization.logos?.find((l) => l.key === token);
    if (byKey?.data) return byKey.data;
    const idx = parseInt(token, 10);
    return Number.isInteger(idx) && idx >= 0 ? (organization.logos?.[idx]?.data || null) : null;
  }
  if (src.startsWith('signature_')) {
    const token = src.slice(10);
    const byKey = organization.signatures?.find((s) => s.key === token);
    if (byKey?.data) return byKey.data;
    const idx = parseInt(token, 10);
    return Number.isInteger(idx) && idx >= 0 ? (organization.signatures?.[idx]?.data || null) : null;
  }
  if (src.startsWith('asset_')) {
    const token = src.slice(6);
    const byKey = organization.assets?.find((a) => a.key === token);
    if (byKey?.data) return byKey.data;
    const idx = parseInt(token, 10);
    return Number.isInteger(idx) && idx >= 0 ? (organization.assets?.[idx]?.data || null) : null;
  }

  if (isPhotoSlot(src)) {
    return getCardPhotoValue(cardData, src) || null;
  }

  switch (src) {
    case 'logo': return organization.logos?.[0]?.data || organization.logo || null;
    case 'signature1': return organization.signatures?.[0]?.data || organization.signature1 || null;
    case 'signature2': return organization.signatures?.[1]?.data || organization.signature2 || null;
    case 'custom': return el.staticImageUrl || null;
    default: return el.staticImageUrl || null;
  }
}


/**
 * Get the raw value for a QR field key, reading from both cardData and org.
 */
function getQRFieldValue(
  key: QRFieldKey,
  cardData: CardData,
  org: Organization
): string {
  switch (key) {
    case 'orgName': return sanitizeFieldValue('orgName', org.name);
    case 'orgPhone': return sanitizeFieldValue('orgPhone', org.phone);
    case 'orgEmail': return sanitizeFieldValue('orgEmail', org.email);
    case 'orgWebsite': return sanitizeFieldValue('orgWebsite', org.website);
    default: return sanitizeFieldValue(key, (cardData as Record<string, string | undefined>)[key]);
  }
}

/**
 * Build the QR code string preserving original casing (so URLs, emails, and case-sensitive IDs stay valid).
 * Falls back to card code/name if nothing is selected or all values are empty.
 */
export function buildQRData(
  el: CardElement,
  cardData: CardData,
  org: Organization
): string {
  // Priority: element's own qrFields > org default > built-in fallback
  const fields: QRFieldKey[] =
    (el.qrFields && el.qrFields.length > 0)
      ? el.qrFields
      : (org.defaultQRFields && org.defaultQRFields.length > 0)
        ? org.defaultQRFields
        : ['name', 'code', 'role'];

  const parts: string[] = [];

  for (const key of fields) {
    const value = getQRFieldValue(key, cardData, org).trim();
    if (!value) continue;
    parts.push(value);
  }

  if (parts.length === 0) {
    // Absolute fallback — never return empty string
    return (cardData.code || cardData.name || 'ID Card').trim();
  }

  // Join values cleanly preserving case
  return parts.join(' / ');
}

/** Render a single card element */
function renderElement(
  el: CardElement,
  cardData: CardData,
  org: Organization,
  isExport: boolean,
  siblingElements: CardElement[]
): React.ReactNode {
  const rawValue = el.field ? getFieldValue(cardData, el.field, org) : '';
  const value = el.field && el.field !== 'static' ? sanitizeFieldValue(el.field, rawValue) : rawValue;
  const displayText = el.staticText || value || (!isExport && el.field ? `[${el.label}]` : '');
  const imgUrl = el.imageSource ? getImageUrl(el, cardData, org) : (el.staticImageUrl || null);

  const baseStyle: React.CSSProperties = {
    position: 'absolute',
    left: el.x,
    top: el.y,
    width: el.width,
    height: el.type === 'text' ? 'auto' : el.height,
    minHeight: el.type === 'text' ? el.height : undefined,
    zIndex: el.zIndex || 1,
    transform: el.rotation ? `rotate(${el.rotation}deg)` : undefined,
    transformOrigin: 'top left',
    overflow: el.type === 'text' ? 'visible' : 'hidden',
    margin: 0,
    padding: 0,
    boxSizing: 'border-box',
  };

  const s = el.style || {};

  switch (el.type) {
    case 'text': {
      const fontFamily = s.fontFamily || 'Inter, sans-serif';
      const fontWeight = s.fontWeight || '400';
      const fit = computeFittedTextLayout(el, displayText, siblingElements);
      const isSingleLineShrink = fit.mode === 'shrink';
      const isBounded = fit.mode !== 'none';
      const vAlign = s.verticalAlign || (isSingleLineShrink ? 'middle' : 'top');
      const justifyContent =
        vAlign === 'middle' ? 'center' : vAlign === 'bottom' ? 'flex-end' : 'flex-start';

      const textStyle: React.CSSProperties = {
        ...baseStyle,
        height: isBounded ? el.height : 'auto',
        minHeight: el.height,
        fontSize: fit.fontSize,
        fontFamily,
        fontWeight,
        color: s.color || '#000',
        textAlign: (s.textAlign as any) || 'left',
        letterSpacing: s.letterSpacing,
        lineHeight: String(parseLineHeightMultiplier(s.lineHeight, 1.15)),
        textTransform: s.textTransform || 'none',
        display: 'flex',
        flexDirection: 'column',
        justifyContent,
        wordBreak: isSingleLineShrink ? 'keep-all' : 'normal',
        overflowWrap: isSingleLineShrink ? 'normal' : 'break-word',
        whiteSpace: isSingleLineShrink ? 'nowrap' : 'pre-wrap',
        overflow: isBounded ? 'hidden' : 'visible',
        textOverflow: isSingleLineShrink ? 'ellipsis' : undefined,
        backgroundColor: s.backgroundColor || 'transparent',
        borderRadius: s.borderRadius,
        padding: `${fit.paddingY}px ${fit.paddingX}px`,
      };
      return (
        <div key={el.id} data-element-type="text" style={textStyle}>
          {displayText}
        </div>
      );
    }

    case 'image': {
      if (imgUrl) {
        const isRemoteHttp = /^https?:\/\//i.test(imgUrl);
        const imgStyle = {
          ...baseStyle,
          objectFit: (s.objectFit as any) || 'cover',
          borderRadius: s.borderRadius,
          border: s.borderWidth ? `${s.borderWidth}px solid ${s.borderColor || '#000'}` : undefined,
          boxShadow: s.shadow,
        };

        return (
          <img
            key={el.id}
            src={imgUrl}
            alt={el.label}
            crossOrigin={isExport && isRemoteHttp ? 'anonymous' : undefined}
            style={imgStyle}
          />
        );
      }
      if (isExport) return null;
      return (
        <div
          key={el.id}
          style={{
            ...baseStyle,
            backgroundColor: '#f0f0f0',
            borderRadius: s.borderRadius,
            border: `2px dashed ${s.borderColor || '#ccc'}`,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            fontSize: 11,
            color: '#999',
            textAlign: 'center',
          }}
        >
          {el.label}
        </div>
      );
    }

    case 'shape': {
      const shapeStyle: React.CSSProperties = {
        ...baseStyle,
        fontSize: 0,
        lineHeight: 0,
        background: s.gradient || s.backgroundColor || '#ccc',
        opacity: s.opacity,
        borderRadius:
          s.shapeType === 'circle'
            ? '50%'
            : s.shapeType === 'rounded-rect'
              ? s.borderRadius || 12
              : s.borderRadius || 0,
        boxShadow: s.shadow,
        border: s.borderWidth ? `${s.borderWidth}px solid ${s.borderColor || '#000'}` : undefined,
      };
      return <div key={el.id} style={shapeStyle} />;
    }

    case 'qr': {
      const qrValue = buildQRData(el, cardData, org);
      return (
        <div
          key={el.id}
          style={{
            ...baseStyle,
            height: el.height,
            backgroundColor: s.backgroundColor || '#fff',
            padding: 4,
            borderRadius: 4,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <QRCodeCanvas
            value={qrValue}
            size={256}
            style={{ width: '100%', height: '100%' }}
          />
        </div>
      );
    }

    case 'barcode': {
      const barcodeData = value || el.staticText || cardData.code || '000000';
      const encoded = encodeCode128B(barcodeData);
      return (
        <div
          key={el.id}
          data-element-type="barcode"
          style={{
            ...baseStyle,
            backgroundColor: s.backgroundColor || '#fff',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'stretch',
            justifyContent: 'center',
            overflow: 'hidden',
            padding: '4px 4px 2px',
          }}
        >
          <svg
            viewBox={`0 0 ${encoded.totalModules} 60`}
            preserveAspectRatio="none"
            style={{ width: '100%', height: '100%', display: 'block' }}
            shapeRendering="crispEdges"
            aria-label={`Barcode ${encoded.text}`}
          >
            <rect x="0" y="0" width={encoded.totalModules} height="60" fill={s.backgroundColor || '#ffffff'} />
            {encoded.bars.map((bar, i) => (
              <rect key={i} x={bar.x} y="0" width={bar.width} height="60" fill={s.color || '#000000'} />
            ))}
          </svg>
        </div>
      );
    }

    default:
      return null;
  }
}

const CardRenderer: React.FC<CardRendererProps> = ({
  template,
  cardData,
  organization,
  side,
  scale = 1,
  className = '',
  style = {},
  isExport = false,
}) => {
  const elements = (side === 'front' ? template.frontElements : template.backElements) || [];

  const bgImage = side === 'front'
    ? template.backgroundImage
    : (template.backgroundImageBack || template.backgroundImage);
  const canvaEmbedUrl = side === 'front'
    ? template.canvaEmbedUrl
    : (template.canvaEmbedUrlBack || template.canvaEmbedUrl);

  const cardStyle: React.CSSProperties = useMemo(
    () => ({
      width: template.cardWidth,
      height: template.cardHeight,
      position: 'relative',
      overflow: 'hidden',
      backgroundColor: '#ffffff',
      transform: `scale(${scale})`,
      transformOrigin: 'top left',
      boxShadow: '0 4px 24px rgba(0,0,0,0.15)',
      borderRadius: 12,
      margin: 0,
      padding: 0,
      border: 'none',
      lineHeight: 'normal',
      fontSize: 'initial',
      ...style,
    }),
    [template.cardWidth, template.cardHeight, scale, style]
  );

  const renderBackground = () => {
    const safeCanvaUrl = canvaEmbedUrl && isSafeCanvaEmbedUrl(canvaEmbedUrl) ? canvaEmbedUrl : null;
    if (safeCanvaUrl && !isExport) {
      return (
        <iframe
          src={safeCanvaUrl}
          sandbox="allow-scripts"
          referrerPolicy="no-referrer"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: '100%',
            height: '100%',
            border: 'none',
            zIndex: 0,
            pointerEvents: 'none',
            display: 'block',
          }}
          title="Canva Design"
        />
      );
    }

    if (canvaEmbedUrl && isExport) {
      console.warn('[ID Card Export] Canva background cannot be captured in exports. Use a static background image instead.');
    }

    if (bgImage) {
      const bgStyle: React.CSSProperties = {
        position: 'absolute',
        top: 0,
        left: 0,
        width: '100%',
        height: '100%',
        objectFit: 'fill',
        zIndex: 0,
        pointerEvents: 'none',
        display: 'block',
        margin: 0,
        padding: 0,
      };

      return (
        <img
          src={bgImage}
          alt="card background"
          crossOrigin={isExport && /^https?:\/\//i.test(bgImage) ? 'anonymous' : undefined}
          style={bgStyle}
        />
      );
    }

    return null;
  };

  return (
    <div className={`id-card-render ${className}`.trim()} style={cardStyle}>
      {/* Background — Canva Embed Iframe, Cached Background, or Static Image */}
      {renderBackground()}
      {elements.map((el) => renderElement(el, cardData, organization, isExport, elements))}
    </div>
  );
};

export default React.memo(CardRenderer);
