import React, { useEffect, useMemo, useRef, useCallback, useState } from 'react';
import { useShallow } from 'zustand/react/shallow';
import { PenTool, Save, Download, Sparkles, CheckCircle2, AlertTriangle, Info, X } from 'lucide-react';
import { useAppStore } from '@/store';
import { useDragResize } from '@/hooks/useDragResize';
import { useDesignerHistory } from '@/hooks/useDesignerHistory';
import DesignerToolbar from './designer/DesignerToolbar';
import DesignerCanvas from './designer/DesignerCanvas';
import PropertiesPanel from './designer/PropertiesPanel';
import LayersPanel from './designer/LayersPanel';
import TemplatePropertiesPanel from './designer/TemplatePropertiesPanel';
import { rescaleElements } from '@/lib/templateAutoFit';
import { createId } from '@/lib/format-utils';
import { sanitizeCardList } from '@/lib/data-sanitize';
import {
  analyzeTemplateLayout,
  applyAdvisorElementPatch,
  applyAllAdvisorElementPatches,
  type AdvisorIssue,
} from '@/lib/layout-advisor';
import type { CardElement, CardTemplate } from '@/types';

const CardDesigner: React.FC = () => {
  const {
    getActiveTemplate,
    updateTemplate,
    addTemplate,
    organization,
    cardDataList,
    setCardDataList,
    designerSide,
    setDesignerSide,
    selectedElementId,
    setSelectedElementId,
    zoom,
    setZoom,
    showToast,
  } = useAppStore(
    useShallow((s) => ({
      getActiveTemplate: s.getActiveTemplate,
      updateTemplate: s.updateTemplate,
      addTemplate: s.addTemplate,
      organization: s.organization,
      cardDataList: s.cardDataList,
      setCardDataList: s.setCardDataList,
      designerSide: s.designerSide,
      setDesignerSide: s.setDesignerSide,
      selectedElementId: s.selectedElementId,
      setSelectedElementId: s.setSelectedElementId,
      zoom: s.zoom,
      setZoom: s.setZoom,
      showToast: s.showToast,
    }))
  );

  const activeTemplate = getActiveTemplate();

  // Initialize and track history for the template edits
  const {
    state: currentTemplate,
    set: setCurrentTemplate,
    undo,
    redo,
    reset,
    canUndo,
    canRedo,
  } = useDesignerHistory<CardTemplate | null>(null);

  // Sync with active template when selected
  useEffect(() => {
    if (activeTemplate && (!currentTemplate || currentTemplate.id !== activeTemplate.id)) {
      reset(activeTemplate);
    }
  }, [activeTemplate, reset, currentTemplate]);

  const cardRef = useRef<HTMLDivElement>(null);

  const demoCard = cardDataList[0] || {
    name: 'Sample Name',
    role: 'Designation',
    code: 'DEMO-001',
    dob: '01-01-2000',
    blood: 'A+',
    contact: '+91-XXXXXXXXXX',
    address: 'School Address, City',
    issued: '01-06-2025',
    valid: '31-05-2026',
    emergency: '+91-XXXXXXXXXX',
  };

  const [showAdvisor, setShowAdvisor] = useState(false);

  const elements = useMemo(
    () =>
      currentTemplate
        ? designerSide === 'front'
          ? currentTemplate.frontElements
          : currentTemplate.backElements
        : [],
    [currentTemplate, designerSide]
  );

  const selectedElement = elements.find((el) => el.id === selectedElementId);

  const handleElementUpdate = useCallback(
    (id: string, updates: Partial<CardElement>, commitToHistory = true) => {
      setCurrentTemplate((prev) => {
        if (!prev) return null;
        const newTemplate = { ...prev };
        const sideElements =
          designerSide === 'front' ? [...newTemplate.frontElements] : [...newTemplate.backElements];
        const idx = sideElements.findIndex((el) => el.id === id);
        if (idx >= 0) {
          sideElements[idx] = { ...sideElements[idx], ...updates };
          if (designerSide === 'front') {
            newTemplate.frontElements = sideElements;
          } else {
            newTemplate.backElements = sideElements;
          }
          return newTemplate;
        }
        return prev;
      }, commitToHistory);
    },
    [designerSide, setCurrentTemplate]
  );

  // Dragging and alignment guides logic
  const {
    guides,
    isDragging,
    activeBounds,
    handleMouseDown,
    handleResizeStart,
    handleMouseMove,
    handleMouseUp,
  } = useDragResize({
    currentTemplate,
    elements,
    zoom,
    cardRef,
    handleElementUpdate,
    setSelectedElementId,
  });

  // Pause heavy cross-record Advisor measurements while actively dragging/resizing
  // by keeping the last settled template snapshot in state (pure render, no ref reads).
  const [settledTemplate, setSettledTemplate] = useState<CardTemplate | null>(currentTemplate);
  if (!isDragging && settledTemplate !== currentTemplate) {
    setSettledTemplate(currentTemplate);
  }
  const advisorIssues = useMemo(() => {
    if (!settledTemplate) return [];
    const advisorElements =
      designerSide === 'front' ? settledTemplate.frontElements : settledTemplate.backElements;
    return analyzeTemplateLayout(
      advisorElements,
      settledTemplate.cardWidth,
      settledTemplate.cardHeight,
      cardDataList,
      organization
    );
  }, [settledTemplate, designerSide, cardDataList, organization]);

  const handleToggleLock = useCallback(
    (id: string) => {
      const target = elements.find((e) => e.id === id);
      if (!target) return;
      handleElementUpdate(id, { locked: !target.locked }, true);
    },
    [elements, handleElementUpdate]
  );

  const flaggedElementIds = useMemo(() => {
    const map = new Map<string, 'error' | 'warning' | 'info'>();
    const rank = { error: 0, warning: 1, info: 2 };
    for (const issue of advisorIssues) {
      if (!issue.elementId) continue;
      const existing = map.get(issue.elementId);
      if (!existing || rank[issue.severity] < rank[existing]) {
        map.set(issue.elementId, issue.severity);
      }
    }
    return map;
  }, [advisorIssues]);

  const handleApplyIssueFix = useCallback(
    (issue: AdvisorIssue) => {
      if (issue.patch?.sanitizeData) {
        const { records, cleanedCount } = sanitizeCardList(cardDataList);
        setCardDataList(records);
        showToast(`Cleaned ${cleanedCount} dirty value(s) across ${records.length} records!`, 'success');
      }
      if (issue.patch?.elementUpdates && issue.patch.elementUpdates.length > 0) {
        setCurrentTemplate((prev) => {
          if (!prev) return null;
          const nextTemplate = { ...prev };
          if (designerSide === 'front') {
            nextTemplate.frontElements = applyAdvisorElementPatch(prev.frontElements, issue);
          } else {
            nextTemplate.backElements = applyAdvisorElementPatch(prev.backElements, issue);
          }
          return nextTemplate;
        }, true);
        showToast(`Applied fix: ${issue.fixLabel || issue.title}`, 'success');
      }
    },
    [cardDataList, designerSide, setCardDataList, setCurrentTemplate, showToast]
  );

  const handleApplyAllFixes = useCallback(() => {
    const hasDirty = advisorIssues.some((i) => i.patch?.sanitizeData);
    let cleanedCount = 0;
    if (hasDirty) {
      const res = sanitizeCardList(cardDataList);
      setCardDataList(res.records);
      cleanedCount = res.cleanedCount;
    }
    const elementIssues = advisorIssues.filter((i) => i.patch?.elementUpdates?.length);
    if (elementIssues.length > 0) {
      setCurrentTemplate((prev) => {
        if (!prev) return null;
        const nextTemplate = { ...prev };
        if (designerSide === 'front') {
          nextTemplate.frontElements = applyAllAdvisorElementPatches(prev.frontElements, elementIssues);
        } else {
          nextTemplate.backElements = applyAllAdvisorElementPatches(prev.backElements, elementIssues);
        }
        return nextTemplate;
      }, true);
    }
    showToast(
      `Applied ${elementIssues.length} layout fix(es)${cleanedCount ? ` and cleaned ${cleanedCount} value(s)` : ''}!`,
      'success'
    );
  }, [advisorIssues, cardDataList, designerSide, setCardDataList, setCurrentTemplate, showToast]);

  const addElement = (type: CardElement['type'] | 'logo') => {
    if (!currentTemplate) return;
    let newEl: CardElement;
    if (type === 'logo') {
      newEl = {
        id: createId('el'),
        type: 'image',
        imageSource: 'logo',
        label: 'Company Logo',
        x: 25,
        y: 25,
        width: 70,
        height: 70,
        style: {
          objectFit: 'contain',
        },
      };
    } else {
      newEl = {
        id: createId('el'),
        type,
        field: type === 'barcode' ? 'code' : undefined,
        label: `New ${type}`,
        x: 50,
        y: 50,
        width: type === 'text' ? 200 : type === 'qr' ? 100 : type === 'barcode' ? 220 : 150,
        height: type === 'text' ? 30 : type === 'qr' ? 100 : type === 'barcode' ? 60 : 150,
        style: {
          fontSize: 14,
          color: '#000000',
          fontWeight: '400',
          backgroundColor: type === 'shape' ? '#cccccc' : type === 'barcode' ? '#ffffff' : undefined,
        },
      };
    }
    setCurrentTemplate((prev) => {
      if (!prev) return null;
      const newTemplate = { ...prev };
      const existing = designerSide === 'front' ? prev.frontElements : prev.backElements;
      const withZ = { ...newEl, zIndex: existing.length + 1 };
      if (designerSide === 'front') {
        newTemplate.frontElements = [...prev.frontElements, withZ];
      } else {
        newTemplate.backElements = [...prev.backElements, withZ];
      }
      return newTemplate;
    });
    setSelectedElementId(newEl.id);
  };

  const deleteElement = useCallback(
    (id: string) => {
      setCurrentTemplate((prev) => {
        if (!prev) return null;
        const newTemplate = { ...prev };
        if (designerSide === 'front') {
          newTemplate.frontElements = newTemplate.frontElements.filter((e) => e.id !== id);
        } else {
          newTemplate.backElements = newTemplate.backElements.filter((e) => e.id !== id);
        }
        return newTemplate;
      });
      setSelectedElementId(null);
    },
    [designerSide, setCurrentTemplate, setSelectedElementId]
  );

  const duplicateElement = useCallback(
    (el: CardElement) => {
      if (!currentTemplate) return;
      const newId = createId('el');
      const newEl: CardElement = {
        ...el,
        id: newId,
        style: { ...el.style },
        qrFields: el.qrFields ? [...el.qrFields] : undefined,
        x: el.x + 20,
        y: el.y + 20,
      };
      setCurrentTemplate((prev) => {
        if (!prev) return null;
        const newTemplate = { ...prev };
        const existing = designerSide === 'front' ? prev.frontElements : prev.backElements;
        const withZ = { ...newEl, zIndex: existing.length + 1 };
        if (designerSide === 'front') {
          newTemplate.frontElements = [...prev.frontElements, withZ];
        } else {
          newTemplate.backElements = [...prev.backElements, withZ];
        }
        return newTemplate;
      });
      setSelectedElementId(newId);
    },
    [currentTemplate, designerSide, setCurrentTemplate, setSelectedElementId]
  );

  const handleSave = useCallback(() => {
    if (!currentTemplate || !activeTemplate) return;

    if (currentTemplate.isBuiltIn) {
      // Save as new custom template
      const newTemplate: CardTemplate = {
        ...currentTemplate,
        id: createId('custom'),
        name: `${currentTemplate.name} (Custom)`,
        isBuiltIn: false,
        category: 'custom',
        createdAt: new Date().toISOString(),
      };
      addTemplate(newTemplate);
      reset(newTemplate);
      showToast('Saved as new custom template!', 'success');
    } else {
      // Update existing custom template
      updateTemplate(currentTemplate.id, currentTemplate);
      reset(currentTemplate);
      showToast('Template updated!', 'success');
    }
  }, [activeTemplate, addTemplate, currentTemplate, reset, showToast, updateTemplate]);

  const handleDownloadTemplate = (template: CardTemplate) => {
    try {
      const exportable = {
        ...template,
        isBuiltIn: false,
        updatedAt: new Date().toISOString(),
      };
      const jsonString = JSON.stringify(exportable, null, 2);
      const blob = new Blob([jsonString], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${template.name.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_template.json`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
      showToast(`Template "${template.name}" exported successfully!`, 'success');
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      console.error('Failed to download template:', error);
      showToast(`Failed to export template: ${msg}`, 'error');
    }
  };

  const moveElement = useCallback(
    (id: string, direction: 'up' | 'down') => {
      setCurrentTemplate((prev) => {
        if (!prev) return null;
        const newTemplate = { ...prev };
        const sideElements =
          designerSide === 'front' ? [...newTemplate.frontElements] : [...newTemplate.backElements];
        const idx = sideElements.findIndex((el) => el.id === id);
        if (idx === -1) return prev;

        const newIdx = direction === 'up' ? idx + 1 : idx - 1;
        if (newIdx < 0 || newIdx >= sideElements.length) return prev;

        // Swap and rewrite explicit zIndex so visual stacking matches layer order
        const temp = sideElements[idx];
        sideElements[idx] = sideElements[newIdx];
        sideElements[newIdx] = temp;
        const normalized = sideElements.map((el, i) => ({ ...el, zIndex: i + 1 }));

        if (designerSide === 'front') {
          newTemplate.frontElements = normalized;
        } else {
          newTemplate.backElements = normalized;
        }
        return newTemplate;
      });
    },
    [designerSide, setCurrentTemplate]
  );

  const reorderElements = useCallback(
    (newElements: CardElement[]) => {
      setCurrentTemplate((prev) => {
        if (!prev) return null;
        const newTemplate = { ...prev };
        const normalized = newElements.map((el, i) => ({ ...el, zIndex: i + 1 }));
        if (designerSide === 'front') {
          newTemplate.frontElements = normalized;
        } else {
          newTemplate.backElements = normalized;
        }
        return newTemplate;
      });
    },
    [designerSide, setCurrentTemplate]
  );

  // Keyboard commands support (Undo, Redo, Duplicate, Delete, Save, Nudge)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore when user is typing in form inputs
      const activeEl = document.activeElement;
      if (
        activeEl &&
        (activeEl.tagName === 'INPUT' ||
          activeEl.tagName === 'TEXTAREA' ||
          activeEl.tagName === 'SELECT' ||
          (activeEl as HTMLElement).contentEditable === 'true')
      ) {
        return;
      }

      const isMac = navigator.platform.toUpperCase().indexOf('MAC') >= 0;
      const isCmdOrCtrl = isMac ? e.metaKey : e.ctrlKey;

      // 1. Undo / Redo
      if (isCmdOrCtrl && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          if (canRedo) redo();
        } else {
          if (canUndo) undo();
        }
        return;
      }
      if (isCmdOrCtrl && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        if (canRedo) redo();
        return;
      }

      // 2. Duplicate element
      if (isCmdOrCtrl && e.key.toLowerCase() === 'd') {
        e.preventDefault();
        if (selectedElement) duplicateElement(selectedElement);
        return;
      }

      // 3. Save template
      if (isCmdOrCtrl && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSave();
        return;
      }

      // 4. Delete element (ignore if locked)
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedElementId && !selectedElement?.locked) {
          e.preventDefault();
          deleteElement(selectedElementId);
        }
        return;
      }

      // 5. Arrow key nudges (move element)
      const step = e.shiftKey ? 10 : 1;
      let dx = 0;
      let dy = 0;

      switch (e.key) {
        case 'ArrowUp':
          dy = -step;
          e.preventDefault();
          break;
        case 'ArrowDown':
          dy = step;
          e.preventDefault();
          break;
        case 'ArrowLeft':
          dx = -step;
          e.preventDefault();
          break;
        case 'ArrowRight':
          dx = step;
          e.preventDefault();
          break;
        default:
          return;
      }

      if (dx !== 0 || dy !== 0) {
        if (selectedElementId) {
          const el = elements.find((x) => x.id === selectedElementId);
          if (el && !el.locked) {
            handleElementUpdate(selectedElementId, {
              x: el.x + dx,
              y: el.y + dy,
            });
          }
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [
    selectedElementId,
    selectedElement,
    elements,
    handleElementUpdate,
    canUndo,
    canRedo,
    undo,
    redo,
    duplicateElement,
    deleteElement,
    handleSave,
  ]);

  const handleDiscard = () => {
    if (activeTemplate) {
      reset(activeTemplate);
      setSelectedElementId(null);
      showToast('Changes discarded', 'info');
    }
  };

  if (!activeTemplate || !currentTemplate) {
    return (
      <div className="flex items-center justify-center h-full">
        <div className="text-center">
          <PenTool className="w-12 h-12 text-gray-300 mx-auto mb-3" />
          <p className="text-gray-500 font-medium">No template selected</p>
          <p className="text-gray-400 text-sm mt-1">Select a template from the gallery first</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full">
      {/* Toolbar */}
      <DesignerToolbar
        onAddElement={addElement}
        zoom={zoom}
        onZoomChange={setZoom}
        onUndo={undo}
        onRedo={redo}
        canUndo={canUndo}
        canRedo={canRedo}
      />

      {/* Element Layers List */}
      <LayersPanel
        elements={elements}
        selectedElementId={selectedElementId}
        onSelectElement={setSelectedElementId}
        onMoveElement={moveElement}
        onDeleteElement={deleteElement}
        onReorderElements={reorderElements}
        onToggleLock={handleToggleLock}
      />

      {/* Canvas Area */}
      <div className="flex-1 bg-gray-100/50 dark:bg-[hsl(222,47%,5%)] overflow-auto flex flex-col">
        {/* Top bar */}
        <div className="glass-panel border-b border-gray-200/10 px-4 py-2 flex items-center justify-between min-w-0 gap-4 flex-shrink-0">
          <div className="flex items-center gap-3 min-w-0 overflow-hidden">
            <span className="text-sm font-bold text-gray-900 dark:text-white min-w-0 flex-shrink flex items-center gap-1.5" title={currentTemplate.name}>
              <span className="truncate">{currentTemplate.name}</span>
              <span
                className={`text-amber-500 text-[10px] whitespace-nowrap bg-amber-500/10 dark:bg-amber-950/40 px-1.5 py-0.5 rounded border border-amber-500/20 flex-shrink-0 transition-opacity ${
                  canUndo ? 'opacity-100' : 'opacity-0 pointer-events-none'
                }`}
              >
                (Unsaved)
              </span>
            </span>
            <div className="flex bg-gray-500/10 rounded-lg p-0.5">
              <button
                onClick={() => setDesignerSide('front')}
                className={`px-3 py-1 rounded-md text-xs font-semibold transition-all ${
                  designerSide === 'front' ? 'bg-white dark:bg-gray-800 text-gray-900 dark:text-white shadow-sm' : 'text-gray-500 dark:text-gray-400'
                }`}
              >
                Front
              </button>
              <button
                onClick={() => setDesignerSide('back')}
                className={`px-3 py-1 rounded-md text-xs font-semibold transition-all ${
                  designerSide === 'back' ? 'bg-white dark:bg-gray-800 text-gray-900 dark:text-white shadow-sm' : 'text-gray-500 dark:text-gray-400'
                }`}
              >
                Back
              </button>
            </div>

            {/* Orientation Toggle */}
            <div className="flex bg-gray-500/10 rounded-lg p-0.5">
              <button
                onClick={() => {
                  if (currentTemplate.cardWidth > currentTemplate.cardHeight) {
                    setCurrentTemplate((prev) => {
                      if (!prev) return null;
                      const newW = 638;
                      const newH = 1010;
                      return {
                        ...prev,
                        cardWidth: newW,
                        cardHeight: newH,
                        frontElements: rescaleElements(prev.frontElements, prev.cardWidth, prev.cardHeight, newW, newH),
                        backElements: rescaleElements(prev.backElements, prev.cardWidth, prev.cardHeight, newW, newH),
                      };
                    });
                  }
                }}
                className={`px-3 py-1 rounded-md text-xs font-semibold transition-all ${
                  currentTemplate.cardWidth <= currentTemplate.cardHeight ? 'bg-white dark:bg-gray-800 text-gray-900 dark:text-white shadow-sm' : 'text-gray-500 dark:text-gray-400'
                }`}
              >
                Vertical
              </button>
              <button
                onClick={() => {
                  if (currentTemplate.cardWidth <= currentTemplate.cardHeight) {
                    setCurrentTemplate((prev) => {
                      if (!prev) return null;
                      const newW = 1010;
                      const newH = 638;
                      return {
                        ...prev,
                        cardWidth: newW,
                        cardHeight: newH,
                        frontElements: rescaleElements(prev.frontElements, prev.cardWidth, prev.cardHeight, newW, newH),
                        backElements: rescaleElements(prev.backElements, prev.cardWidth, prev.cardHeight, newW, newH),
                      };
                    });
                  }
                }}
                className={`px-3 py-1 rounded-md text-xs font-semibold transition-all ${
                  currentTemplate.cardWidth > currentTemplate.cardHeight ? 'bg-white dark:bg-gray-800 text-gray-900 dark:text-white shadow-sm' : 'text-gray-500 dark:text-gray-400'
                }`}
              >
                Horizontal
              </button>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-shrink-0 ml-auto">
            {/* Smart Layout & Data Advisor toggle */}
            <button
              type="button"
              onClick={() => setShowAdvisor((v) => !v)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 border ${
                advisorIssues.some((i) => i.severity === 'error')
                  ? 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100'
                  : advisorIssues.length > 0
                    ? 'bg-amber-50 text-amber-700 border-amber-200 hover:bg-amber-100'
                    : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
              }`}
              title="Inspect overflow, alignment, and dirty data across all imported records"
            >
              <Sparkles className="w-3.5 h-3.5" />
              Advisor {advisorIssues.length > 0 ? `(${advisorIssues.length})` : '✓'}
            </button>
            {/* Always show Download button for current template design */}
            <button
              onClick={() => handleDownloadTemplate(currentTemplate)}
              className="px-3 py-1.5 glass-btn rounded-lg text-xs font-semibold text-gray-600 dark:text-gray-300 hover:text-emerald-500 dark:hover:text-emerald-400 transition-colors flex items-center gap-1.5"
              title="Download Template File"
            >
              <Download className="w-3.5 h-3.5" />
              Download Template
            </button>
            {/* Always keep Discard / Save slots rendered so top bar NEVER shifts horizontally */}
            <button
              type="button"
              onClick={handleDiscard}
              disabled={!canUndo}
              className="px-3 py-1.5 glass-btn rounded-lg text-xs font-semibold text-gray-600 dark:text-gray-300 hover:text-red-500 disabled:opacity-35 disabled:cursor-not-allowed transition-colors"
            >
              Discard
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={!canUndo}
              className="px-3 py-1.5 bg-emerald-600 text-white rounded-lg text-xs font-semibold hover:bg-emerald-700 disabled:opacity-35 disabled:cursor-not-allowed transition-all active:scale-[0.97] flex items-center gap-1.5"
            >
              <Save className="w-3.5 h-3.5" />
              Save
            </button>
          </div>
        </div>

        {/* Smart Advisor collapsible bar */}
        {showAdvisor && (
          <div className="border-b border-gray-200/20 bg-white/95 dark:bg-[hsl(222,47%,9%)] px-4 py-3 max-h-56 overflow-y-auto z-20">
            <div className="flex items-center justify-between mb-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-emerald-600" />
                <span className="text-xs font-bold text-gray-900 dark:text-white">
                  Smart Alignment &amp; Data Advisor
                </span>
                <span className="text-[10px] text-gray-500">
                  Checked {cardDataList.length || 1} record(s) on {designerSide}
                </span>
              </div>
              <div className="flex items-center gap-2">
                {advisorIssues.length > 0 && (
                  <button
                    type="button"
                    onClick={handleApplyAllFixes}
                    className="px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded-md text-[10px] font-semibold transition-colors"
                  >
                    Fix All ({advisorIssues.length})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowAdvisor(false)}
                  className="p-1 text-gray-400 hover:text-gray-600 rounded"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
            {advisorIssues.length === 0 ? (
              <div className="flex items-center gap-2 text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
                <CheckCircle2 className="w-4 h-4" />
                Everything looks cleanly aligned, sanitized, and fitted inside its bounds.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {advisorIssues.map((issue) => (
                  <div
                    key={issue.id}
                    onClick={() => issue.elementId && setSelectedElementId(issue.elementId)}
                    className={`flex items-start justify-between gap-2 p-2.5 rounded-lg border cursor-pointer transition-colors ${
                      issue.severity === 'error'
                        ? 'bg-red-50/70 border-red-200 hover:bg-red-50'
                        : issue.severity === 'warning'
                          ? 'bg-amber-50/70 border-amber-200 hover:bg-amber-50'
                          : 'bg-blue-50/70 border-blue-200 hover:bg-blue-50'
                    }`}
                  >
                    <div className="flex items-start gap-2 min-w-0">
                      {issue.severity === 'info' ? (
                        <Info className="w-3.5 h-3.5 text-blue-600 flex-shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle
                          className={`w-3.5 h-3.5 flex-shrink-0 mt-0.5 ${
                            issue.severity === 'error' ? 'text-red-600' : 'text-amber-600'
                          }`}
                        />
                      )}
                      <div className="min-w-0">
                        <p className="text-[11px] font-bold text-gray-900 truncate">
                          {issue.elementLabel}: {issue.title}
                        </p>
                        <p className="text-[10px] text-gray-600 leading-snug">{issue.detail}</p>
                      </div>
                    </div>
                    {issue.patch && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleApplyIssueFix(issue);
                        }}
                        className="px-2 py-1 bg-white border border-gray-300 hover:border-emerald-400 hover:text-emerald-700 text-gray-700 rounded text-[10px] font-semibold flex-shrink-0 transition-colors"
                      >
                        {issue.fixLabel || 'Fix'}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Canvas */}
        <DesignerCanvas
          currentTemplate={currentTemplate}
          demoCard={demoCard}
          organization={organization}
          designerSide={designerSide}
          zoom={zoom}
          elements={elements}
          selectedElementId={selectedElementId}
          isDragging={isDragging}
          activeBounds={activeBounds}
          flaggedElementIds={flaggedElementIds}
          guides={guides}
          cardRef={cardRef}
          onMouseDown={handleMouseDown}
          onResizeStart={handleResizeStart}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUp}
          onDeselect={() => setSelectedElementId(null)}
        />
      </div>

      {/* Properties Panel */}
      {selectedElement ? (
        <PropertiesPanel
          selectedElement={selectedElement}
          currentTemplate={currentTemplate}
          organization={organization}
          onElementUpdate={handleElementUpdate}
          onDuplicateElement={duplicateElement}
          onDeleteElement={deleteElement}
          cardData={demoCard}
          allRecords={cardDataList}
          siblingElements={elements}
          isDragging={isDragging}
        />
      ) : (
        <TemplatePropertiesPanel
          currentTemplate={currentTemplate}
          onUpdateTemplate={(updated) => setCurrentTemplate(updated)}
        />
      )}
    </div>
  );
};

export default CardDesigner;
