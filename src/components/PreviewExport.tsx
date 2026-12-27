import React, { useState, useCallback, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import {
  Eye,
  Download,
  Printer,
  ChevronLeft,
  ChevronRight,
  FileImage,
  FileText,
  Package,
  Loader2,
  Search,
  Trash2,
} from 'lucide-react';
// html2canvas and jspdf are dynamically imported in export functions to reduce bundle size and INP
import { useShallow } from 'zustand/react/shallow';
import { useAppStore } from '@/store';
import CardRenderer, { getImageUrl } from './CardRenderer';
import type { CardData, ExportFormat } from '@/types';
import { imageUrlToBase64, runWithConcurrency, compressImageDataUrl } from '@/lib/network-utils';
import { sanitizeFilename, clampCardDimension } from '@/lib/format-utils';
import { readFileAsBase64 } from '@/lib/file-utils';
import { PHOTO_SLOT_KEYS, isPhotoSlot, isRemotePhotoUrl, normalizePhotoUrl } from '@/lib/photo-slots';
import {
  EXPORT_GOOGLE_FONTS_HREF,
  ensureFontsLoaded,
  getBatchExportScale,
  getCR80PdfDimensions,
  injectPngPhysDpi,
  shouldRasterizeObjectFit,
  rasterizeObjectFitImage,
  applyLetterSpacingWorkaround,
} from '@/lib/export-utils';
import {
  canUseFastExport,
  exportFastSinglePdf,
  exportFastZip,
} from '@/lib/fast-exporter';

const CARD_PREVIEW_STYLE = { boxShadow: '0 4px 24px rgba(0,0,0,0.15)', borderRadius: 12 };

// Preload a single image into memory and decode it asynchronously
const preloadImage = (url: string): Promise<HTMLImageElement> => {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      if (img.decode) {
        img.decode()
          .then(() => resolve(img))
          .catch(() => resolve(img)); // fallback resolve if decode fails
      } else {
        resolve(img);
      }
    };
    img.onerror = () => {
      resolve(img); // resolve to prevent blocking export on broken assets
    };
    img.src = url;
  });
};

// Scan the template and organization to preload all static assets exactly once
const preloadStaticAssets = async (
  template: any,
  organization: any
): Promise<Map<string, HTMLImageElement>> => {
  const cache = new Map<string, HTMLImageElement>();
  const urlsToPreload = new Set<string>();

  if (template.backgroundImage) {
    urlsToPreload.add(template.backgroundImage);
  }
  if (template.backgroundImageBack) {
    urlsToPreload.add(template.backgroundImageBack);
  }

  const checkElements = (elements: any[]) => {
    for (const el of elements) {
      if (el.type === 'image' && !isPhotoSlot(el.imageSource)) {
        const url = getImageUrl(el, {} as CardData, organization);
        if (url) {
          urlsToPreload.add(url);
        }
      }
    }
  };

  checkElements(template.frontElements || []);
  checkElements(template.backElements || []);

  const urls = Array.from(urlsToPreload);
  const images = await Promise.all(urls.map((url) => preloadImage(url)));
  for (let i = 0; i < urls.length; i++) {
    cache.set(urls[i], images[i]);
  }

  return cache;
};

const PreviewExport: React.FC = () => {
  const {
    cardDataList,
    activeCardIndex,
    setActiveCardIndex,
    getActiveTemplate,
    organization,
    showToast,
    updateActiveCard,
    setCardDataList,
    exportFormat,
    setExportFormat,
  } = useAppStore(
    useShallow((s) => ({
      cardDataList: s.cardDataList,
      activeCardIndex: s.activeCardIndex,
      setActiveCardIndex: s.setActiveCardIndex,
      getActiveTemplate: s.getActiveTemplate,
      organization: s.organization,
      showToast: s.showToast,
      updateActiveCard: s.updateActiveCard,
      setCardDataList: s.setCardDataList,
      exportFormat: s.exportFormat,
      setExportFormat: s.setExportFormat,
    }))
  );

  const [side, setSide] = useState<'front' | 'back'>('front');
  const [exporting, setExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [pdfQuality, setPdfQuality] = useState<'compressed' | 'original'>('compressed');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIndices, setSelectedIndices] = useState<Set<number>>(
    () => new Set(cardDataList.map((_, i) => i))
  );

  const [rangeFrom, setRangeFrom] = useState<number | ''>(cardDataList.length > 0 ? 1 : '');
  const [rangeTo, setRangeTo] = useState<number | ''>(cardDataList.length);
  const prevCardCountRef = React.useRef<number>(cardDataList.length);

  // Preserve user selection across single edits/photo updates; only prune out-of-range indices
  // or auto-select all when a completely new dataset is loaded (e.g. from empty -> populated).
  useEffect(() => {
    const prevCount = prevCardCountRef.current;
    prevCardCountRef.current = cardDataList.length;

    if (prevCount === 0 && cardDataList.length > 0) {
      setSelectedIndices(new Set(cardDataList.map((_, i) => i)));
      setRangeFrom(1);
      setRangeTo(cardDataList.length);
      return;
    }

    setSelectedIndices((prev) => {
      const next = new Set<number>();
      prev.forEach((idx) => {
        if (idx >= 0 && idx < cardDataList.length) next.add(idx);
      });
      return next;
    });
    setRangeTo((prev) => {
      if (prev === '' || prev > cardDataList.length) return cardDataList.length;
      return prev;
    });
  }, [cardDataList.length]);

  const handleRangeChange = (fromVal: number | '', toVal: number | '') => {
    setRangeFrom(fromVal);
    setRangeTo(toVal);

    if (fromVal === '' || toVal === '' || !Number.isFinite(fromVal) || !Number.isFinite(toVal)) return;
    const start = Math.min(fromVal, toVal);
    const end = Math.max(fromVal, toVal);

    const next = new Set<number>();
    const startIdx = Math.max(1, start) - 1;
    const endIdx = Math.min(cardDataList.length, end) - 1;

    for (let i = startIdx; i <= endIdx; i++) {
      next.add(i);
    }
    setSelectedIndices(next);
  };

  // Background self-healing loop: quietly cache already-trusted/CORS photo URLs without
  // popping confirm dialogs, overwriting concurrent edits, or resetting activeCardIndex.
  const failedUrlsRef = React.useRef<Set<string>>(new Set());
  const healingInFlightRef = React.useRef(false);
  useEffect(() => {
    if (healingInFlightRef.current) return;
    const rawPhotoTargets: Array<{ idx: number; slot: (typeof PHOTO_SLOT_KEYS)[number]; url: string }> = [];
    cardDataList.forEach((c, idx) => {
      for (const slot of PHOTO_SLOT_KEYS) {
        const val = c[slot];
        if (isRemotePhotoUrl(val) && !failedUrlsRef.current.has(val)) {
          rawPhotoTargets.push({ idx, slot, url: val });
        }
      }
    });
    if (rawPhotoTargets.length === 0) return;

    let active = true;
    healingInFlightRef.current = true;
    const processPhotos = async () => {
      try {
        for (const target of rawPhotoTargets) {
          if (!active) return;
          try {
            const b64 = await imageUrlToBase64(normalizePhotoUrl(target.url), { allowPrompt: false, compress: true });
            if (!active) return;
            if (b64 && b64 !== target.url) {
              // Patch ONLY the matching card/slot in current state so concurrent edits/activeCardIndex stay intact
              useAppStore.setState((state) => {
                const idx = state.cardDataList.findIndex((c) => c[target.slot] === target.url);
                if (idx === -1) return {};
                const nextList = [...state.cardDataList];
                nextList[idx] = { ...nextList[idx], [target.slot]: b64 };
                return { cardDataList: nextList };
              });
            } else {
              failedUrlsRef.current.add(target.url);
            }
          } catch {
            failedUrlsRef.current.add(target.url);
          }
        }
      } finally {
        healingInFlightRef.current = false;
      }
    };

    processPhotos();
    return () => {
      active = false;
    };
  }, [cardDataList]);

  const template = getActiveTemplate();
  const safeActiveIndex = cardDataList.length > 0 ? Math.min(activeCardIndex, cardDataList.length - 1) : 0;
  const activeCard = cardDataList[safeActiveIndex];
  const hasBackContent = Boolean(
    template && ((template.backElements && template.backElements.length > 0) || template.backgroundImageBack)
  );

  const toggleSelect = (i: number) => {
    setSelectedIndices((prev) => {
      const next = new Set(prev);
      if (next.has(i)) {
        next.delete(i);
      } else {
        next.add(i);
      }
      return next;
    });
  };

  const normalizedQuery = searchQuery.toLowerCase();
  const filteredEntries = cardDataList
    .map((card, originalIdx) => ({ card, originalIdx }))
    .filter(({ card }) =>
      !normalizedQuery ||
      (card.name || '').toLowerCase().includes(normalizedQuery) ||
      (card.code || '').toLowerCase().includes(normalizedQuery)
    );

  const isAllFilteredSelected =
    filteredEntries.length > 0 && filteredEntries.every(({ originalIdx }) => selectedIndices.has(originalIdx));
  const selectedCount = cardDataList.reduce((acc, _, idx) => acc + (selectedIndices.has(idx) ? 1 : 0), 0);

  const toggleSelectAllFiltered = () => {
    setSelectedIndices((prev) => {
      const next = new Set(prev);
      if (isAllFilteredSelected) {
        filteredEntries.forEach(({ originalIdx }) => next.delete(originalIdx));
      } else {
        filteredEntries.forEach(({ originalIdx }) => next.add(originalIdx));
      }
      return next;
    });
  };

  // Resolve exact CR80 / ISO/IEC 7810 ID-1 physical PDF dimensions in mm
  // Landscape: 85.60 × 53.98 mm  |  Portrait: 53.98 × 85.60 mm
  const getPdfDimensions = () => getCR80PdfDimensions(template?.cardWidth, template?.cardHeight);

  // Convert a rendered canvas to a PNG Object URL with embedded CR80 pHYs DPI metadata
  const canvasToCR80PngBlob = async (canvas: HTMLCanvasElement): Promise<Blob> => {
    const { cardW, cardH } = getPdfDimensions();
    const rawBlob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encoding failed'))), 'image/png');
    });
    const pngBytes = new Uint8Array(await rawBlob.arrayBuffer());
    const tagged = injectPngPhysDpi(pngBytes, cardW, cardH);
    return new Blob([tagged as Uint8Array<ArrayBuffer>], { type: 'image/png' });
  };

  // ─── Capture card to canvas ───
  const captureCard = useCallback(
    async (
      card: CardData,
      cardSide: 'front' | 'back'
    ): Promise<HTMLCanvasElement> => {
      if (!template) throw new Error('No template');
      const safeCardW = clampCardDimension(template.cardWidth, 638);
      const safeCardH = clampCardDimension(template.cardHeight, 1010);

      // Create an off-screen iframe to completely isolate the rendering context.
      // This guarantees html2canvas does not see any host document styles (like Tailwind, Vite CSS),
      // preventing the parser from crashing with "unexpected EOF" and resolving all race conditions.
      const iframe = document.createElement('iframe');
      iframe.style.cssText = [
        'position:fixed',
        'left:0',
        'top:0',
        `width:${safeCardW}px`,
        `height:${safeCardH}px`,
        'margin:0',
        'padding:0',
        'border:none',
        'z-index:-9999',
        'pointer-events:none',
        'opacity:0',
      ].join(';');
      document.body.appendChild(iframe);

      const iframeDoc = iframe.contentDocument || iframe.contentWindow?.document;
      if (!iframeDoc) {
        iframe.remove();
        throw new Error('Could not access iframe document');
      }

      iframeDoc.open();
      iframeDoc.write(`
        <!DOCTYPE html>
        <html>
        <head>
          <meta charset="utf-8">
          <title>Export</title>
          <link rel="preconnect" href="https://fonts.googleapis.com">
          <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
          <link href="${EXPORT_GOOGLE_FONTS_HREF}" rel="stylesheet">
          <style>
            * { box-sizing: border-box !important; }
            html, body {
              margin: 0 !important;
              padding: 0 !important;
              overflow: hidden !important;
              background: #ffffff !important;
              width: ${safeCardW}px !important;
              height: ${safeCardH}px !important;
            }
            #export-capture-container {
              margin: 0 !important;
              padding: 0 !important;
              border: none !important;
              position: absolute !important;
              top: 0 !important;
              left: 0 !important;
              width: ${safeCardW}px !important;
              height: ${safeCardH}px !important;
              overflow: hidden !important;
              background: #ffffff !important;
            }
            .id-card-render {
              font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
              -webkit-font-smoothing: antialiased;
              -moz-osx-font-smoothing: grayscale;
              font-size: 0;
              line-height: 0;
            }
            .id-card-render, .id-card-render * {
              box-sizing: border-box !important;
            }
            .id-card-render > div, .id-card-render > img {
              margin: 0 !important;
              padding: 0;
            }
          </style>
        </head>
        <body>
          <div id="export-capture-container"></div>
        </body>
        </html>
      `);
      iframeDoc.close();

      // Copy loaded fonts so text metrics stay consistent
      if (document.fonts && iframeDoc.fonts) {
        document.fonts.forEach((font) => {
          try {
            iframeDoc.fonts.add(font);
          } catch {
            // Browser may reject duplicate or system-managed FontFace entries
          }
        });
      }

      const container = iframeDoc.getElementById('export-capture-container')!;

      // Reset default margins/paddings that cause offset
      iframeDoc.body.style.margin = '0';
      iframeDoc.body.style.padding = '0';
      iframeDoc.documentElement.style.margin = '0';
      iframeDoc.documentElement.style.padding = '0';

      // Render CardRenderer inside the iframe container
      let root: any = null;
      await new Promise<void>((resolve) => {
        root = createRoot(container);
        root.render(
          React.createElement(CardRenderer, {
            template,
            cardData: card,
            organization,
            side: cardSide,
            scale: 1,
            style: { boxShadow: 'none', borderRadius: 0, transform: 'none', transformOrigin: 'top left' },
            isExport: true,
          })
        );
        
        const startTime = Date.now();
        const checkReady = () => {
          const hasCard = container.querySelector('.id-card-render');
          const imgs = Array.from(container.querySelectorAll('img'));
          const allDone = imgs.every((img) => img.complete);

          if (hasCard && allDone) {
            resolve();
          } else if (Date.now() - startTime > 5000) {
            resolve();
          } else {
            setTimeout(checkReady, 15);
          }
        };
        setTimeout(checkReady, 15);
      });

      // Ensure every template font is loaded in BOTH the parent document (used by
      // html2canvas's FontMetrics) and the isolated export iframe document.
      await Promise.all([
        ensureFontsLoaded(template, document),
        ensureFontsLoaded(template, iframeDoc),
      ]);

      // Await any inner images loading & decoding
      const imgs = Array.from(container.querySelectorAll('img')) as HTMLImageElement[];
      await Promise.all(
        imgs.map(
          (img) =>
            new Promise<void>((res) => {
              const finish = () => {
                if (typeof img.decode === 'function') {
                  img.decode().then(() => res()).catch(() => res());
                } else {
                  res();
                }
              };
              if (img.complete) finish();
              else {
                const timer = setTimeout(finish, 5000);
                img.onload = () => {
                  clearTimeout(timer);
                  finish();
                };
                img.onerror = () => {
                  clearTimeout(timer);
                  res();
                };
              }
            })
        )
      );

      // Two paint frames: first for layout, second for paint — ensures shapes are fully composited
      await new Promise((r) => requestAnimationFrame(r));
      await new Promise((r) => requestAnimationFrame(r));

      const exportScale = pdfQuality === 'compressed' ? 2 : 3;

      // html2canvas 1.4.1 ignores CSS `object-fit` and stretches every <img> to fill its box.
      // Pre-rasterize cover/contain/none/scale-down images onto crisp offscreen canvases so
      // signatures, logos, and photos keep their exact preview aspect ratio and placement.
      const iframeWin = iframe.contentWindow;
      const swappedImgs: HTMLImageElement[] = [];
      for (const img of imgs) {
        if (!img.complete || img.naturalWidth <= 0 || img.naturalHeight <= 0) continue;
        const computedFit =
          img.style.objectFit ||
          (iframeWin ? iframeWin.getComputedStyle(img).objectFit : 'fill') ||
          'fill';
        const rect = img.getBoundingClientRect();
        const dstW = img.clientWidth || rect.width || parseFloat(img.style.width) || 0;
        const dstH = img.clientHeight || rect.height || parseFloat(img.style.height) || 0;
        if (!shouldRasterizeObjectFit(img.naturalWidth, img.naturalHeight, dstW, dstH, computedFit)) {
          continue;
        }
        const rasterizedUrl = rasterizeObjectFitImage(
          img,
          dstW,
          dstH,
          computedFit,
          exportScale
        );
        if (rasterizedUrl) {
          img.src = rasterizedUrl;
          img.style.objectFit = 'fill';
          swappedImgs.push(img);
        }
      }

      if (swappedImgs.length > 0) {
        await Promise.all(
          swappedImgs.map(
            (img) =>
              new Promise<void>((res) => {
                const finish = () => {
                  if (typeof img.decode === 'function') {
                    img.decode().then(() => res()).catch(() => res());
                  } else {
                    res();
                  }
                };
                if (img.complete) finish();
                else {
                  img.onload = () => finish();
                  img.onerror = () => res();
                }
              })
          )
        );
        await new Promise((r) => requestAnimationFrame(r));
      }

      let canvas: HTMLCanvasElement | undefined;
      try {
        const { default: html2canvas } = await import('html2canvas');
        canvas = await html2canvas(container, {
          scale: exportScale,
          useCORS: true,
          allowTaint: false,
          backgroundColor: '#ffffff',
          width: safeCardW,
          height: safeCardH,
          logging: false,
          imageTimeout: 15000,
          onclone: (clonedDoc) => {
            if (clonedDoc.body) {
              clonedDoc.body.style.cssText = `margin:0;padding:0;overflow:hidden;background:#ffffff;width:${safeCardW}px;height:${safeCardH}px;`;
            }
            if (clonedDoc.documentElement) {
              clonedDoc.documentElement.style.cssText = `margin:0;padding:0;overflow:hidden;background:#ffffff;width:${safeCardW}px;height:${safeCardH}px;`;
            }

            const containerEl = clonedDoc.getElementById('export-capture-container');
            if (containerEl) {
              containerEl.style.cssText = `width:${safeCardW}px;height:${safeCardH}px;position:absolute;top:0;left:0;margin:0;padding:0;border:none;overflow:hidden;background:#ffffff;`;
            }

            const cardWrapper = clonedDoc.querySelector('.id-card-render') as HTMLElement | null;
            if (cardWrapper) {
              cardWrapper.style.cssText = `width:${safeCardW}px;height:${safeCardH}px;position:absolute;top:0;left:0;margin:0;padding:0;border:none;transform:none;transform-origin:top left;overflow:hidden;background:#ffffff;line-height:normal;font-size:initial;`;
              applyLetterSpacingWorkaround(cardWrapper, clonedDoc);
            }
          },
        });
      } finally {
        if (root) root.unmount();
        iframe.remove();
      }

      return canvas;
    },
    [template, organization, pdfQuality]
  );

  // ─── Export Single Card ───
  const exportSingle = async (format: ExportFormat) => {
    if (!activeCard || !template) return;
    setExporting(true);
    setExportProgress(0);

    try {
      const { jsPDF } = await import('jspdf');
      // 1. Await all template fonts ready once globally
      await ensureFontsLoaded(template, document);

      // 2. Preload assets
      await preloadStaticAssets(template, organization);

      const hasBackSide = Boolean(
        (template.backElements && template.backElements.length > 0) || template.backgroundImageBack
      );
      const isCompressed = pdfQuality === 'compressed';
      const imgType = isCompressed ? 'JPEG' : 'PNG';

      if (format === 'pdf') {
        const frontCanvas = await captureCard(activeCard, 'front');
        setExportProgress(50);
        let backCanvas: HTMLCanvasElement | null = null;
        if (hasBackSide) {
          backCanvas = await captureCard(activeCard, 'back');
          setExportProgress(80);
        }

        const { cardW, cardH } = getPdfDimensions();
        const pdf = new jsPDF({ orientation: cardW > cardH ? 'landscape' : 'portrait', unit: 'mm', format: [cardW, cardH] });
        
        const frontDataUrl = isCompressed ? frontCanvas.toDataURL('image/jpeg', 0.82) : frontCanvas.toDataURL('image/png');
        pdf.addImage(frontDataUrl, imgType, 0, 0, cardW, cardH, undefined, isCompressed ? 'FAST' : undefined);
        
        if (hasBackSide && backCanvas) {
          pdf.addPage([cardW, cardH], cardW > cardH ? 'landscape' : 'portrait');
          const backDataUrl = isCompressed ? backCanvas.toDataURL('image/jpeg', 0.82) : backCanvas.toDataURL('image/png');
          pdf.addImage(backDataUrl, imgType, 0, 0, cardW, cardH, undefined, isCompressed ? 'FAST' : undefined);
        }
        pdf.save(`${sanitizeFilename(activeCard.code, 'id_card')}.pdf`);
      } else if (format === 'png') {
        const frontCanvas = await captureCard(activeCard, 'front');
        setExportProgress(50);
        let backCanvas: HTMLCanvasElement | null = null;
        if (hasBackSide) {
          backCanvas = await captureCard(activeCard, 'back');
          setExportProgress(80);
        }

        const safeCode = sanitizeFilename(activeCard.code, 'id_card');
        const frontBlob = await canvasToCR80PngBlob(frontCanvas);
        const frontUrl = URL.createObjectURL(frontBlob);
        const link = document.createElement('a');
        link.download = `${safeCode}_front.png`;
        link.href = frontUrl;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(frontUrl), 10_000);

        if (hasBackSide && backCanvas) {
          await new Promise((r) => setTimeout(r, 500));
          const backBlob = await canvasToCR80PngBlob(backCanvas);
          const backUrl = URL.createObjectURL(backBlob);
          const link2 = document.createElement('a');
          link2.download = `${safeCode}_back.png`;
          link2.href = backUrl;
          document.body.appendChild(link2);
          link2.click();
          document.body.removeChild(link2);
          setTimeout(() => URL.revokeObjectURL(backUrl), 10_000);
        }
      } else if (format === 'print') {
        const frontCanvas = await captureCard(activeCard, 'front');
        setExportProgress(50);
        let backCanvas: HTMLCanvasElement | null = null;
        if (hasBackSide) {
          backCanvas = await captureCard(activeCard, 'back');
          setExportProgress(80);
        }

        const { cardW, cardH } = getPdfDimensions();
        const pdf = new jsPDF({ orientation: cardW > cardH ? 'landscape' : 'portrait', unit: 'mm', format: [cardW, cardH] });
        
        const frontDataUrl = isCompressed ? frontCanvas.toDataURL('image/jpeg', 0.82) : frontCanvas.toDataURL('image/png');
        pdf.addImage(frontDataUrl, imgType, 0, 0, cardW, cardH, undefined, isCompressed ? 'FAST' : undefined);
        
        if (hasBackSide && backCanvas) {
          pdf.addPage([cardW, cardH], cardW > cardH ? 'landscape' : 'portrait');
          const backDataUrl = isCompressed ? backCanvas.toDataURL('image/jpeg', 0.82) : backCanvas.toDataURL('image/png');
          pdf.addImage(backDataUrl, imgType, 0, 0, cardW, cardH, undefined, isCompressed ? 'FAST' : undefined);
        }
        const blob = pdf.output('blob');
        const url = URL.createObjectURL(blob);
        const printFrame = document.createElement('iframe');
        printFrame.style.cssText = 'position:fixed;top:-10000px;left:-10000px;width:1px;height:1px;';
        document.body.appendChild(printFrame);
        printFrame.src = url;
        printFrame.onload = () => {
          setTimeout(() => {
            try { printFrame.contentWindow?.print(); } catch { window.open(url, '_blank', 'noopener,noreferrer'); }
            setTimeout(() => { printFrame.parentNode?.removeChild(printFrame); URL.revokeObjectURL(url); }, 60000);
          }, 500);
        };
      }

      setExportProgress(100);
      showToast('Export completed!', 'success');
    } catch (err) {
      showToast('Export failed: ' + (err as Error).message, 'error');
    } finally {
      setExporting(false);
      setExportProgress(0);
    }
  };

  // ─── Export Selected Cards ───
  const exportAll = async (format: ExportFormat, separatePdf: boolean = false) => {
    if (!template || cardDataList.length === 0) return;

    // Filter selected cards
    const cardsToExport = cardDataList.filter((_, idx) => selectedIndices.has(idx));

    if (cardsToExport.length === 0) {
      showToast('No cards selected for export.', 'error');
      return;
    }

    setExporting(true);
    setExportProgress(0);

    const hasBackSide = Boolean(
      (template.backElements && template.backElements.length > 0) || template.backgroundImageBack
    );
    const { cardW, cardH } = getPdfDimensions();
    const exportScale = getBatchExportScale(pdfQuality, cardsToExport.length, format);

    try {
      // ─── Phase 1 Fast Engine (Direct Canvas2D / OffscreenCanvas + pdf-lib / fflate ZIP) ───
      // 25x-50x faster than html2canvas with flat RAM for 600-1,000+ cards.
      if (canUseFastExport(template) && (format === 'pdf' || format === 'print' || (format === 'png' && cardsToExport.length > 1))) {
        try {
          if (format === 'pdf' && !separatePdf) {
            const res = await exportFastSinglePdf(
              {
                template,
                cards: cardsToExport,
                organization,
                scale: exportScale,
                quality: pdfQuality,
                includeBack: hasBackSide,
                onProgress: (pct) => setExportProgress(pct),
              },
              cardW,
              cardH,
              'all_id_cards.pdf'
            );
            showToast(
              `Exported ${cardsToExport.length} cards (${res.pages} pages) in ${(res.elapsedMs / 1000).toFixed(1)}s!`,
              'success'
            );
            return;
          }
          if (format === 'print') {
            const res = await exportFastSinglePdf(
              {
                template,
                cards: cardsToExport,
                organization,
                scale: exportScale,
                quality: pdfQuality,
                includeBack: hasBackSide,
                download: false,
                onProgress: (pct) => setExportProgress(pct),
              },
              cardW,
              cardH
            );
            const url = URL.createObjectURL(res.blob);
            const printFrame = document.createElement('iframe');
            printFrame.style.cssText = 'position:fixed;top:-10000px;left:-10000px;width:1px;height:1px;';
            document.body.appendChild(printFrame);
            printFrame.src = url;
            printFrame.onload = () => {
              setTimeout(() => {
                try { printFrame.contentWindow?.print(); } catch { window.open(url, '_blank', 'noopener,noreferrer'); }
                setTimeout(() => { printFrame.parentNode?.removeChild(printFrame); URL.revokeObjectURL(url); }, 60000);
              }, 500);
            };
            showToast(
              `Prepared ${cardsToExport.length} cards for printing in ${(res.elapsedMs / 1000).toFixed(1)}s!`,
              'success'
            );
            return;
          }
          if ((format === 'pdf' && separatePdf) || format === 'png') {
            const res = await exportFastZip(
              {
                template,
                cards: cardsToExport,
                organization,
                scale: exportScale,
                quality: format === 'png' ? 'original' : pdfQuality,
                includeBack: hasBackSide,
                outputKind: format === 'png' ? 'png' : 'pdf',
                pdfWidthMm: cardW,
                pdfHeightMm: cardH,
                onProgress: (pct) => setExportProgress(pct),
              },
              format === 'png' ? 'id_cards_images.zip' : 'id_cards_pdfs.zip'
            );
            showToast(
              `Packaged ${res.files} files into 1 ZIP in ${(res.elapsedMs / 1000).toFixed(1)}s!`,
              'success'
            );
            return;
          }
        } catch (fastErr) {
          console.warn('Fast export engine failed; falling back to legacy DOM capture:', fastErr);
          setExportProgress(0);
        }
      }

      // Legacy DOM capture fallback (Canva iframes or unexpected Canvas2D failure)
      // 1. Await all template fonts ready once globally
      await ensureFontsLoaded(template, document);

      // 2. Preload assets
      await preloadStaticAssets(template, organization);

      const { jsPDF } = await import('jspdf');

      const isCompressed = pdfQuality === 'compressed';
      const imgType = isCompressed ? 'JPEG' : 'PNG';

      // 3. Construct concurrency tasks
      type CaptureTask = {
        card: CardData;
        side: 'front' | 'back';
        cardIndex: number;
      };

      const tasks: CaptureTask[] = [];
      cardsToExport.forEach((card, index) => {
        tasks.push({ card, side: 'front', cardIndex: index });
        if (hasBackSide) {
          tasks.push({ card, side: 'back', cardIndex: index });
        }
      });

      // 4. Capture all canvases concurrently (limit 3)
      let completedTasks = 0;
      const taskResults = await runWithConcurrency(tasks, 3, async (task) => {
        const canvas = await captureCard(task.card, task.side);
        completedTasks++;
        setExportProgress(Math.round((completedTasks / tasks.length) * 100));
        return { canvas, side: task.side, cardIndex: task.cardIndex };
      });

      // 5. Assemble format-specific outputs sequentially
      if (format === 'pdf') {
        const { cardW, cardH } = getPdfDimensions();

        if (separatePdf) {
          // Download PDFs one-by-one
          for (let i = 0; i < cardsToExport.length; i++) {
            const card = cardsToExport[i];
            const pdf = new jsPDF({ orientation: cardW > cardH ? 'landscape' : 'portrait', unit: 'mm', format: [cardW, cardH] });

            if (hasBackSide) {
              const frontCanvas = taskResults[i * 2].canvas;
              const backCanvas = taskResults[i * 2 + 1].canvas;
              
              const frontDataUrl = isCompressed ? frontCanvas.toDataURL('image/jpeg', 0.82) : frontCanvas.toDataURL('image/png');
              const backDataUrl = isCompressed ? backCanvas.toDataURL('image/jpeg', 0.82) : backCanvas.toDataURL('image/png');
              
              pdf.addImage(frontDataUrl, imgType, 0, 0, cardW, cardH, undefined, isCompressed ? 'FAST' : undefined);
              pdf.addPage([cardW, cardH], cardW > cardH ? 'landscape' : 'portrait');
              pdf.addImage(backDataUrl, imgType, 0, 0, cardW, cardH, undefined, isCompressed ? 'FAST' : undefined);
            } else {
              const frontCanvas = taskResults[i].canvas;
              const frontDataUrl = isCompressed ? frontCanvas.toDataURL('image/jpeg', 0.82) : frontCanvas.toDataURL('image/png');
              pdf.addImage(frontDataUrl, imgType, 0, 0, cardW, cardH, undefined, isCompressed ? 'FAST' : undefined);
            }

            pdf.save(`${sanitizeFilename(card.code, 'id_card')}_${sanitizeFilename(card.name, String(i + 1))}.pdf`);
            // Small delay to prevent browser throttling/skipping downloads
            await new Promise((r) => setTimeout(r, 150));
          }
        } else {
          // Single PDF
          const pdf = new jsPDF({ orientation: cardW > cardH ? 'landscape' : 'portrait', unit: 'mm', format: [cardW, cardH] });

          if (hasBackSide) {
            for (let i = 0; i < cardsToExport.length; i++) {
              const frontCanvas = taskResults[i * 2].canvas;
              const backCanvas = taskResults[i * 2 + 1].canvas;
              
              const frontDataUrl = isCompressed ? frontCanvas.toDataURL('image/jpeg', 0.82) : frontCanvas.toDataURL('image/png');
              const backDataUrl = isCompressed ? backCanvas.toDataURL('image/jpeg', 0.82) : backCanvas.toDataURL('image/png');

              if (i > 0) pdf.addPage([cardW, cardH], cardW > cardH ? 'landscape' : 'portrait');
              pdf.addImage(frontDataUrl, imgType, 0, 0, cardW, cardH, undefined, isCompressed ? 'FAST' : undefined);
              pdf.addPage([cardW, cardH], cardW > cardH ? 'landscape' : 'portrait');
              pdf.addImage(backDataUrl, imgType, 0, 0, cardW, cardH, undefined, isCompressed ? 'FAST' : undefined);
            }
          } else {
            // Front only
            for (let i = 0; i < cardsToExport.length; i++) {
              const frontCanvas = taskResults[i].canvas;
              const frontDataUrl = isCompressed ? frontCanvas.toDataURL('image/jpeg', 0.82) : frontCanvas.toDataURL('image/png');

              if (i > 0) pdf.addPage([cardW, cardH], cardW > cardH ? 'landscape' : 'portrait');
              pdf.addImage(frontDataUrl, imgType, 0, 0, cardW, cardH, undefined, isCompressed ? 'FAST' : undefined);
            }
          }
          pdf.save('all_id_cards.pdf');
        }
      } else if (format === 'png') {
        // PNG export (fallback path) with embedded CR80 pHYs DPI metadata
        for (let i = 0; i < taskResults.length; i++) {
          const { canvas, side, cardIndex } = taskResults[i];
          const card = cardsToExport[cardIndex];
          const blob = await canvasToCR80PngBlob(canvas);
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.download = `${sanitizeFilename(card.code, 'card')}_${cardIndex + 1}_${side}.png`;
          link.href = url;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          setTimeout(() => URL.revokeObjectURL(url), 10_000);
          // Delay to prevent browser throttling/skipping downloads
          await new Promise((r) => setTimeout(r, 150));
        }
      } else if (format === 'print') {
        const { cardW, cardH } = getPdfDimensions();
        const pdf = new jsPDF({ orientation: cardW > cardH ? 'landscape' : 'portrait', unit: 'mm', format: [cardW, cardH] });

        if (hasBackSide) {
          for (let i = 0; i < cardsToExport.length; i++) {
            const frontCanvas = taskResults[i * 2].canvas;
            const backCanvas = taskResults[i * 2 + 1].canvas;
            
            const frontDataUrl = isCompressed ? frontCanvas.toDataURL('image/jpeg', 0.82) : frontCanvas.toDataURL('image/png');
            const backDataUrl = isCompressed ? backCanvas.toDataURL('image/jpeg', 0.82) : backCanvas.toDataURL('image/png');

            if (i > 0) pdf.addPage([cardW, cardH], cardW > cardH ? 'landscape' : 'portrait');
            pdf.addImage(frontDataUrl, imgType, 0, 0, cardW, cardH, undefined, isCompressed ? 'FAST' : undefined);
            pdf.addPage([cardW, cardH], cardW > cardH ? 'landscape' : 'portrait');
            pdf.addImage(backDataUrl, imgType, 0, 0, cardW, cardH, undefined, isCompressed ? 'FAST' : undefined);
          }
        } else {
          // Front only
          for (let i = 0; i < cardsToExport.length; i++) {
            const frontCanvas = taskResults[i].canvas;
            const frontDataUrl = isCompressed ? frontCanvas.toDataURL('image/jpeg', 0.82) : frontCanvas.toDataURL('image/png');

            if (i > 0) pdf.addPage([cardW, cardH], cardW > cardH ? 'landscape' : 'portrait');
            pdf.addImage(frontDataUrl, imgType, 0, 0, cardW, cardH, undefined, isCompressed ? 'FAST' : undefined);
          }
        }

        const blob = pdf.output('blob');
        const url = URL.createObjectURL(blob);
        const printFrame = document.createElement('iframe');
        printFrame.style.cssText = 'position:fixed;top:-10000px;left:-10000px;width:1px;height:1px;';
        document.body.appendChild(printFrame);
        printFrame.src = url;
        printFrame.onload = () => {
          setTimeout(() => {
            try { printFrame.contentWindow?.print(); } catch { window.open(url, '_blank', 'noopener,noreferrer'); }
            setTimeout(() => { printFrame.parentNode?.removeChild(printFrame); URL.revokeObjectURL(url); }, 60000);
          }, 500);
        };
      }

      showToast(`Exported ${cardsToExport.length} cards!`, 'success');
    } catch (err) {
      showToast('Bulk export failed: ' + (err as Error).message, 'error');
    } finally {
      setExporting(false);
      setExportProgress(0);
    }
  };

  // ─── Delete Individual Card ───
  const deleteCard = (originalIdx: number) => {
    if (cardDataList.length <= 1) {
      showToast('Cannot delete the last card.', 'error');
      return;
    }
    const list = cardDataList.filter((_, i) => i !== originalIdx);
    setCardDataList(list);

    // Adjust activeCardIndex
    if (safeActiveIndex >= list.length) {
      setActiveCardIndex(Math.max(0, list.length - 1));
    }

    // Adjust selectedIndices
    setSelectedIndices((prev) => {
      const next = new Set<number>();
      prev.forEach((idx) => {
        if (idx < originalIdx) {
          next.add(idx);
        } else if (idx > originalIdx) {
          next.add(idx - 1);
        }
      });
      return next;
    });

    showToast('Record deleted', 'info');
  };

  // ─── Remove Selected Cards ───
  const removeSelectedCards = () => {
    const selectedCount = cardDataList.filter((_, idx) => selectedIndices.has(idx)).length;
    if (selectedCount === 0) {
      showToast('No cards selected to remove.', 'error');
      return;
    }
    if (selectedCount === cardDataList.length) {
      if (window.confirm('Are you sure you want to remove ALL records? You must have at least one record.')) {
        // Keep a default record
        const defaultCard: CardData = {
          name: 'Sample Name', role: 'Designation', code: 'DEMO-001',
          dob: '01-01-2000', blood: 'A+', contact: '+91-XXXXXXXXXX',
          address: 'School Address, City', issued: '01-06-2025',
          valid: '31-05-2026', emergency: '+91-XXXXXXXXXX',
        };
        setCardDataList([defaultCard]);
        setActiveCardIndex(0);
        setSelectedIndices(new Set([0]));
        showToast('All records cleared and reset to sample.', 'success');
      }
      return;
    }

    if (window.confirm(`Are you sure you want to remove the ${selectedCount} selected records?`)) {
      const list = cardDataList.filter((_, idx) => !selectedIndices.has(idx));
      setCardDataList(list);
      setActiveCardIndex(0);
      setSelectedIndices(new Set());
      showToast(`Removed ${selectedCount} records.`, 'success');
    }
  };

  if (!template || !activeCard) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-center">
          <Eye className="w-12 h-12 text-gray-300 mx-auto mb-3" />
          <p className="text-gray-500 font-medium">No template or data selected</p>
          <p className="text-gray-400 text-sm mt-1">Select a template and import data first</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full">
      {/* Left panel - Card list */}
      <div className="w-64 bg-white dark:bg-[hsl(222,47%,7%)] border-r border-gray-200 dark:border-[hsl(222,47%,18%)] flex flex-col">
        <div className="p-4 border-b border-gray-100 dark:border-[hsl(222,47%,18%)]">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search cards..."
              className="w-full pl-8 pr-3 py-2 border border-gray-300 dark:border-gray-700 bg-white dark:bg-[hsl(222,47%,11%)] text-gray-900 dark:text-white rounded-lg text-xs focus:ring-2 focus:ring-emerald-500 outline-none"
            />
          </div>
          <div className="flex items-center justify-between text-[11px] text-gray-500 dark:text-gray-400 mt-2 px-1">
            <label className="flex items-center gap-1.5 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={filteredEntries.length > 0 && isAllFilteredSelected}
                ref={(el) => {
                  if (el) {
                    const anySelected = filteredEntries.some(({ originalIdx }) => selectedIndices.has(originalIdx));
                    const allSelected = filteredEntries.length > 0 && filteredEntries.every(({ originalIdx }) => selectedIndices.has(originalIdx));
                    el.indeterminate = anySelected && !allSelected;
                  }
                }}
                onChange={toggleSelectAllFiltered}
                className="w-3.5 h-3.5 text-emerald-600 border-gray-300 rounded focus:ring-emerald-500"
              />
              <span>Select All Matching</span>
            </label>
            <span>
              {selectedCount} of {cardDataList.length} selected
            </span>
          </div>
          <div className="mt-3 border-t border-gray-100 dark:border-[hsl(222,47%,18%)] pt-2 space-y-2 text-[10px]">
            <div className="flex items-center gap-1.5">
              <span className="text-gray-400 font-medium">From:</span>
              <input
                type="number"
                min={1}
                max={cardDataList.length}
                value={rangeFrom}
                onChange={(e) => {
                  const parsed = parseInt(e.target.value, 10);
                  const val = e.target.value === '' || isNaN(parsed) ? '' : parsed;
                  handleRangeChange(val, rangeTo);
                }}
                className="w-12 px-1.5 py-0.5 border border-gray-300 dark:border-gray-700 bg-white dark:bg-[hsl(222,47%,11%)] text-gray-900 dark:text-white rounded text-center text-[10px] focus:ring-1 focus:ring-emerald-500 outline-none"
              />
              <span className="text-gray-400 font-medium">Till:</span>
              <input
                type="number"
                min={1}
                max={cardDataList.length}
                value={rangeTo}
                onChange={(e) => {
                  const parsed = parseInt(e.target.value, 10);
                  const val = e.target.value === '' || isNaN(parsed) ? '' : parsed;
                  handleRangeChange(rangeFrom, val);
                }}
                placeholder={String(cardDataList.length)}
                className="w-12 px-1.5 py-0.5 border border-gray-300 dark:border-gray-700 bg-white dark:bg-[hsl(222,47%,11%)] text-gray-900 dark:text-white rounded text-center text-[10px] focus:ring-1 focus:ring-emerald-500 outline-none"
              />
              <span className="text-gray-400 font-medium text-right flex-1">(Last: {cardDataList.length})</span>
            </div>
            <button
              onClick={removeSelectedCards}
              className="w-full py-1 text-center bg-red-50 dark:bg-red-950/30 hover:bg-red-100 dark:hover:bg-red-950/50 text-red-600 dark:text-red-400 rounded border border-red-200 dark:border-red-900/50 font-medium transition-colors text-[10px]"
              title="Remove selected cards"
            >
              Remove Selected Records
            </button>
          </div>
        </div>
        <div className="flex-1 overflow-y-auto">
          {filteredEntries.map(({ card, originalIdx }) => {
            const isSelected = selectedIndices.has(originalIdx);
            return (
              <div
                key={card.id || `${card.code || 'card'}_${originalIdx}`}
                className={`flex items-center border-b border-gray-50 dark:border-gray-800/50 transition-colors hover:bg-gray-50 dark:hover:bg-white/5 group ${
                  originalIdx === safeActiveIndex ? 'bg-emerald-50/60 dark:bg-emerald-950/20 border-l-4 border-l-emerald-500' : ''
                }`}
              >
                <div className="pl-3 pr-2 flex items-center">
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => toggleSelect(originalIdx)}
                    className="w-3.5 h-3.5 text-emerald-600 border-gray-300 rounded focus:ring-emerald-500 cursor-pointer"
                  />
                </div>
                <button
                  onClick={() => setActiveCardIndex(originalIdx)}
                  className="flex-1 px-2 py-2.5 text-left outline-none min-w-0"
                >
                  <p className="text-sm font-medium text-gray-900 dark:text-white truncate">{card.name || 'Unnamed'}</p>
                  <p className="text-xs text-gray-500 dark:text-gray-400 truncate">
                    {card.code || '—'} • {card.role || '—'}
                  </p>
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    if (window.confirm(`Are you sure you want to remove ${card.name || 'this card'}?`)) {
                      deleteCard(originalIdx);
                    }
                  }}
                  className="p-1.5 mr-2 text-gray-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 rounded transition-colors opacity-0 group-hover:opacity-100 focus:opacity-100"
                  title="Remove card"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      </div>

      {/* Center - Card Preview */}
      <div className="flex-1 bg-gray-100 dark:bg-[hsl(222,47%,5%)] overflow-auto flex flex-col">
        <div className="bg-white dark:bg-[hsl(222,47%,7%)] border-b border-gray-200 dark:border-[hsl(222,47%,18%)] px-4 py-2 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="text-sm font-semibold text-gray-700 dark:text-gray-200">
              {safeActiveIndex + 1} / {cardDataList.length}
            </span>
            <div className="flex bg-gray-100 dark:bg-white/10 rounded-lg p-0.5">
              <button
                onClick={() => setSide('front')}
                className={`px-3 py-1 rounded-md text-xs font-medium transition-all ${
                  side === 'front' ? 'bg-white dark:bg-gray-800 text-gray-900 dark:text-white shadow-sm' : 'text-gray-500 dark:text-gray-400'
                }`}
              >
                Front
              </button>
              <button
                onClick={() => setSide('back')}
                disabled={!hasBackContent}
                title={!hasBackContent ? 'This template has no back side' : undefined}
                className={`px-3 py-1 rounded-md text-xs font-medium transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
                  side === 'back' ? 'bg-white dark:bg-gray-800 text-gray-900 dark:text-white shadow-sm' : 'text-gray-500 dark:text-gray-400'
                }`}
              >
                Back
              </button>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={() => setActiveCardIndex(Math.max(0, safeActiveIndex - 1))}
              disabled={safeActiveIndex === 0}
              className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-white/10 text-gray-700 dark:text-gray-200 disabled:opacity-30 transition-colors"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              onClick={() => setActiveCardIndex(Math.min(cardDataList.length - 1, safeActiveIndex + 1))}
              disabled={safeActiveIndex === cardDataList.length - 1}
              className="p-1.5 rounded-lg hover:bg-gray-100 dark:hover:bg-white/10 text-gray-700 dark:text-gray-200 disabled:opacity-30 transition-colors"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Card preview — scale to fit */}
        <div className="flex-1 overflow-auto flex justify-center items-start p-8">
          <div
            style={{
              width: template.cardWidth * 0.55,
              height: template.cardHeight * 0.55,
              position: 'relative',
              flexShrink: 0,
            }}
          >
            <div style={{ transform: 'scale(0.55)', transformOrigin: 'top left', position: 'absolute' }}>
              <CardRenderer
                template={template}
                cardData={activeCard}
                organization={organization}
                side={side}
                scale={1}
                style={CARD_PREVIEW_STYLE}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Right panel - Export controls */}
      <div className="w-72 bg-white dark:bg-[hsl(222,47%,7%)] border-l border-gray-200 dark:border-[hsl(222,47%,18%)] p-5 overflow-y-auto">
        <h3 className="text-sm font-bold text-gray-900 dark:text-white mb-4">Export Options</h3>

        <div className="space-y-2 mb-6">
          {[
            { id: 'pdf' as ExportFormat, icon: FileText, label: 'PDF', desc: 'CR80 / ISO/IEC 7810 ID-1 (85.60 × 53.98 mm)' },
            { id: 'png' as ExportFormat, icon: FileImage, label: 'PNG Images', desc: 'High resolution images' },
            { id: 'print' as ExportFormat, icon: Printer, label: 'Print', desc: 'Open print dialog' },
          ].map(({ id, icon: Icon, label, desc }) => (
            <button
              key={id}
              onClick={() => setExportFormat(id)}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl border-2 transition-all ${
                exportFormat === id
                  ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/20 text-emerald-800 dark:text-emerald-300'
                  : 'border-gray-200 dark:border-gray-800 hover:border-gray-300 dark:hover:border-gray-700 bg-transparent text-gray-700 dark:text-gray-300'
              }`}
            >
              <Icon className={`w-5 h-5 ${exportFormat === id ? 'text-emerald-600 dark:text-emerald-400' : 'text-gray-400 dark:text-gray-500'}`} />
              <div className="text-left">
                <p className={`text-sm font-semibold ${exportFormat === id ? 'text-emerald-800 dark:text-emerald-300' : 'text-gray-700 dark:text-gray-300'}`}>{label}</p>
                <p className="text-[10px] text-gray-500 dark:text-gray-400">{desc}</p>
              </div>
            </button>
          ))}
        </div>

        {(exportFormat === 'pdf' || exportFormat === 'print') && (
          <div className="mb-6 pt-4 border-t border-gray-100 dark:border-[hsl(222,47%,18%)]">
            <h4 className="text-xs font-semibold text-gray-500 uppercase mb-3">PDF Size / Quality</h4>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => setPdfQuality('compressed')}
                className={`px-3 py-2.5 rounded-xl border text-[11px] font-semibold transition-all flex flex-col items-center justify-center leading-tight ${
                  pdfQuality === 'compressed'
                    ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/20 text-emerald-800 dark:text-emerald-300'
                    : 'border-gray-200 dark:border-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-900'
                }`}
              >
                <span>Standard (JPEG)</span>
                <span className="text-[9px] font-normal opacity-70 mt-0.5">Compressed (&lt; 1MB)</span>
              </button>
              <button
                onClick={() => setPdfQuality('original')}
                className={`px-3 py-2.5 rounded-xl border text-[11px] font-semibold transition-all flex flex-col items-center justify-center leading-tight ${
                  pdfQuality === 'original'
                    ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/20 text-emerald-800 dark:text-emerald-300'
                    : 'border-gray-200 dark:border-gray-800 text-gray-600 dark:text-gray-400 hover:bg-gray-50 dark:hover:bg-gray-900'
                }`}
              >
                <span>HD Print (PNG)</span>
                <span className="text-[9px] font-normal opacity-70 mt-0.5">Uncompressed (~3MB)</span>
              </button>
            </div>
          </div>
        )}

        <div className="space-y-3">
          <button
            onClick={() => exportSingle(exportFormat)}
            disabled={exporting}
            className="w-full flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-600 text-white rounded-xl text-sm font-semibold hover:bg-emerald-700 disabled:opacity-50 transition-all"
          >
            {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
            {exportFormat === 'pdf'
              ? `Export Current Card (${pdfQuality === 'compressed' ? 'Small PDF' : 'HD PDF'})`
              : 'Export Current Card'}
          </button>

          {cardDataList.length > 1 && (
            <button
              onClick={() => exportAll(exportFormat, false)}
              disabled={exporting || selectedCount === 0}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 border-2 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 rounded-xl text-sm font-semibold hover:bg-emerald-50 dark:hover:bg-emerald-950/30 disabled:opacity-50 transition-all"
            >
              {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Package className="w-4 h-4" />}
              {exportFormat === 'pdf'
                ? `Export Selected (${pdfQuality === 'compressed' ? 'Fast Single PDF' : 'Fast HD PDF'})`
                : exportFormat === 'png'
                  ? `Export Selected as ZIP (${selectedCount})`
                  : `Export Selected (${selectedCount})`}
            </button>
          )}

          {cardDataList.length > 1 && exportFormat === 'pdf' && (
            <button
              onClick={() => exportAll('pdf', true)}
              disabled={exporting || selectedCount === 0}
              className="w-full flex items-center justify-center gap-2 px-4 py-2.5 border-2 border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 rounded-xl text-sm font-semibold disabled:opacity-50 transition-all"
            >
              {exporting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
              {pdfQuality === 'compressed'
                ? `Export Separate PDFs as ZIP (${selectedCount})`
                : `Export HD PDFs as ZIP (${selectedCount})`}
            </button>
          )}
        </div>

        {exporting && (
          <div className="mt-4">
            <div className="flex items-center justify-between mb-1">
              <span className="text-xs text-gray-500">Exporting...</span>
              <span className="text-xs font-semibold text-emerald-600">{exportProgress}%</span>
            </div>
            <div className="w-full h-2 bg-gray-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-500 rounded-full transition-all duration-300"
                style={{ width: `${exportProgress}%` }}
              />
            </div>
          </div>
        )}

        <div className="mt-6 pt-4 border-t border-gray-200 dark:border-[hsl(222,47%,18%)]">
          <h4 className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase mb-3">Current Card</h4>
          <div className="space-y-2 text-xs">
            {[
              ['Name', activeCard.name],
              ['Code', activeCard.code],
              ['Role', activeCard.role],
              ['Template', template.name],
            ].map(([label, val]) => (
              <div key={label} className="flex justify-between">
                <span className="text-gray-500 dark:text-gray-400">{label}</span>
                <span className="font-medium text-gray-900 dark:text-white truncate ml-2 max-w-[140px]">{val}</span>
              </div>
            ))}
          </div>

          {/* Photo Upload */}
          <div className="mt-4 pt-4 border-t border-gray-100 dark:border-[hsl(222,47%,18%)]">
            <h4 className="text-xs font-semibold text-gray-500 dark:text-gray-400 uppercase mb-3">Card Photo</h4>
            <label className="cursor-pointer block">
              <div className="w-full h-28 border-2 border-dashed border-gray-300 dark:border-gray-700 rounded-xl flex items-center justify-center overflow-hidden bg-gray-50 dark:bg-white/5 hover:border-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/20 transition-all">
                {activeCard.photo ? (
                  <img src={activeCard.photo} alt="Card photo" className="w-full h-full object-cover rounded-xl" />
                ) : (
                  <div className="text-center px-3">
                    <div className="w-8 h-8 rounded-full bg-gray-200 dark:bg-white/10 flex items-center justify-center mx-auto mb-2">
                      <svg className="w-4 h-4 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                      </svg>
                    </div>
                    <p className="text-xs text-gray-400 font-medium">Click to upload photo</p>
                    <p className="text-[10px] text-gray-400 mt-0.5">JPG, PNG supported · Max 5MB</p>
                  </div>
                )}
              </div>
              <input
                type="file"
                accept="image/*"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  if (file.size > 5 * 1024 * 1024) {
                    showToast('Image must be under 5MB', 'error');
                    return;
                  }
                  if (!file.type.startsWith('image/')) {
                    showToast('Please select a valid image file', 'error');
                    return;
                  }
                  try {
                    const raw = await readFileAsBase64(file);
                    const compressed = await compressImageDataUrl(raw, 600, 0.82);
                    updateActiveCard({ photo: compressed });
                    showToast('Photo uploaded!', 'success');
                  } catch {
                    showToast('Failed to read image file', 'error');
                  }
                }}
              />
            </label>
            {activeCard.photo && (
              <button
                className="mt-2 w-full text-xs text-red-400 hover:text-red-600 hover:underline transition-colors"
                onClick={() => updateActiveCard({ photo: undefined })}
              >
                Remove photo
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default PreviewExport;
