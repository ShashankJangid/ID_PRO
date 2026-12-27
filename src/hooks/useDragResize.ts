import React, { useState, useCallback, useEffect, useRef } from 'react';
import type { CardElement, CardTemplate } from '@/types';
import {
  DRAG_THRESHOLD_PX,
  hasExceededDragThreshold,
  computeDragPosition,
  computeResizeBox,
  type BoxDims,
  type GuideLine,
} from '@/lib/drag-math';

interface UseDragResizeProps {
  currentTemplate: CardTemplate | null;
  elements: CardElement[];
  zoom: number;
  cardRef: React.RefObject<HTMLDivElement | null>;
  handleElementUpdate: (id: string, updates: Partial<CardElement>, commitToHistory?: boolean) => void;
  setSelectedElementId: (id: string | null) => void;
}

interface ActivePointerSession {
  elId: string;
  handle: string | null;
  startMouse: { x: number; y: number };
  startDims: BoxDims;
  hasMoved: boolean;
  hasCommittedHistory: boolean;
}

export function useDragResize({
  currentTemplate,
  elements,
  zoom,
  handleElementUpdate,
  setSelectedElementId,
}: UseDragResizeProps) {
  const [guides, setGuides] = useState<GuideLine[]>([]);
  const [isDragging, setIsDragging] = useState(false);
  const [activeDragId, setActiveDragId] = useState<string | null>(null);
  const [activeBounds, setActiveBounds] = useState<BoxDims | null>(null);

  const sessionRef = useRef<ActivePointerSession | null>(null);
  const rafRef = useRef<number | null>(null);
  const pendingEventRef = useRef<{ clientX: number; clientY: number; altKey: boolean } | null>(null);

  // Keep latest values in refs so window listeners never re-subscribe mid-drag
  const latestRef = useRef({ currentTemplate, elements, zoom, handleElementUpdate });
  useEffect(() => {
    latestRef.current = { currentTemplate, elements, zoom, handleElementUpdate };
  }, [currentTemplate, elements, zoom, handleElementUpdate]);

  const stopSession = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    pendingEventRef.current = null;
    sessionRef.current = null;
    setGuides([]);
    setIsDragging(false);
    setActiveDragId(null);
    setActiveBounds(null);
  }, []);

  const flushMove = useCallback(() => {
    rafRef.current = null;
    const session = sessionRef.current;
    const ev = pendingEventRef.current;
    if (!session || !ev) return;

    const { currentTemplate: tpl, elements: els, zoom: z, handleElementUpdate: update } = latestRef.current;
    if (!tpl) return;

    // Require Euclidean deadzone before moving or committing undo history
    if (!session.hasMoved) {
      if (!hasExceededDragThreshold(session.startMouse.x, session.startMouse.y, ev.clientX, ev.clientY, DRAG_THRESHOLD_PX)) {
        return;
      }
      session.hasMoved = true;
      setIsDragging(true);
      setActiveDragId(session.elId);
    }

    const commit = !session.hasCommittedHistory;
    if (commit) {
      session.hasCommittedHistory = true;
    }

    if (session.handle) {
      const { box, guides: nextGuides } = computeResizeBox(
        session.handle,
        session.startDims,
        session.startMouse,
        { x: ev.clientX, y: ev.clientY },
        z,
        tpl.cardWidth,
        tpl.cardHeight,
        session.elId,
        els,
        ev.altKey
      );
      setGuides(nextGuides);
      setActiveBounds(box);
      update(session.elId, box, commit);
    } else {
      const { x, y, guides: nextGuides } = computeDragPosition(
        session.startDims,
        session.startMouse,
        { x: ev.clientX, y: ev.clientY },
        z,
        tpl.cardWidth,
        tpl.cardHeight,
        session.elId,
        els,
        ev.altKey
      );
      const nextBox: BoxDims = {
        x,
        y,
        width: session.startDims.width,
        height: session.startDims.height,
      };
      setGuides(nextGuides);
      setActiveBounds(nextBox);
      update(session.elId, { x, y }, commit);
    }
  }, []);

  // Attach window listeners once so releasing outside the canvas can NEVER stick
  useEffect(() => {
    const onWindowMouseMove = (e: MouseEvent) => {
      if (!sessionRef.current) return;
      pendingEventRef.current = { clientX: e.clientX, clientY: e.clientY, altKey: e.altKey };
      if (rafRef.current === null) {
        rafRef.current = requestAnimationFrame(flushMove);
      }
    };

    const onWindowMouseUp = () => {
      if (!sessionRef.current) return;
      stopSession();
    };

    const onWindowKeyDown = (e: KeyboardEvent) => {
      const session = sessionRef.current;
      if (!session || e.key !== 'Escape') return;
      e.preventDefault();
      if (session.hasMoved) {
        // Restore exact starting coordinates/size on cancel
        latestRef.current.handleElementUpdate(session.elId, { ...session.startDims }, false);
      }
      stopSession();
    };

    window.addEventListener('mousemove', onWindowMouseMove);
    window.addEventListener('mouseup', onWindowMouseUp);
    window.addEventListener('keydown', onWindowKeyDown);
    return () => {
      window.removeEventListener('mousemove', onWindowMouseMove);
      window.removeEventListener('mouseup', onWindowMouseUp);
      window.removeEventListener('keydown', onWindowKeyDown);
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [flushMove, stopSession]);

  const handleMouseDown = useCallback(
    (e: React.MouseEvent, elId: string) => {
      if (e.button !== 0) return; // left click only
      e.preventDefault();
      e.stopPropagation();
      const { currentTemplate: tpl, elements: els } = latestRef.current;
      if (!tpl) return;
      const el = els.find((item) => item.id === elId);
      if (!el) return;

      // Always allow selecting, even if locked — but never drag a locked element
      setSelectedElementId(elId);
      if (el.locked) return;

      sessionRef.current = {
        elId,
        handle: null,
        startMouse: { x: e.clientX, y: e.clientY },
        startDims: { x: el.x, y: el.y, width: el.width, height: el.height },
        hasMoved: false,
        hasCommittedHistory: false,
      };
    },
    [setSelectedElementId]
  );

  const handleResizeStart = useCallback(
    (e: React.MouseEvent, elId: string, handle: string) => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      const { currentTemplate: tpl, elements: els } = latestRef.current;
      if (!tpl) return;
      const el = els.find((item) => item.id === elId);
      if (!el || el.locked) return;

      setSelectedElementId(elId);
      sessionRef.current = {
        elId,
        handle,
        startMouse: { x: e.clientX, y: e.clientY },
        startDims: { x: el.x, y: el.y, width: el.width, height: el.height },
        hasMoved: false,
        hasCommittedHistory: false,
      };
    },
    [setSelectedElementId]
  );

  // Kept as no-op callbacks for backward compatibility if passed anywhere
  const handleMouseMove = useCallback(() => {}, []);
  const handleMouseUp = useCallback(() => {
    if (sessionRef.current) stopSession();
  }, [stopSession]);

  return {
    draggedEl: activeDragId,
    isDragging,
    activeBounds,
    guides,
    handleMouseDown,
    handleResizeStart,
    handleMouseMove,
    handleMouseUp,
  };
}
