import { useState, useCallback } from 'react';

interface HistoryState<T> {
  past: T[];
  present: T;
  future: T[];
}

/**
 * Pure, React StrictMode-safe undo/redo history hook.
 * Uses a single atomic state object to avoid nested setState calls inside updaters.
 */
export function useDesignerHistory<T>(initialState: T, maxDepth = 30) {
  const [history, setHistory] = useState<HistoryState<T>>({
    past: [],
    present: initialState,
    future: [],
  });

  const set = useCallback(
    (newState: T | ((prev: T) => T), commitToHistory = true) => {
      setHistory((curr) => {
        const resolved =
          typeof newState === 'function' ? (newState as (prev: T) => T)(curr.present) : newState;
        if (resolved === curr.present) return curr;

        if (!commitToHistory) {
          return { ...curr, present: resolved };
        }

        const nextPast = [...curr.past, curr.present];
        if (nextPast.length > maxDepth) {
          nextPast.shift();
        }
        return {
          past: nextPast,
          present: resolved,
          future: [],
        };
      });
    },
    [maxDepth]
  );

  const undo = useCallback(() => {
    setHistory((curr) => {
      if (curr.past.length === 0) return curr;
      const previous = curr.past[curr.past.length - 1];
      return {
        past: curr.past.slice(0, -1),
        present: previous,
        future: [curr.present, ...curr.future],
      };
    });
  }, []);

  const redo = useCallback(() => {
    setHistory((curr) => {
      if (curr.future.length === 0) return curr;
      const next = curr.future[0];
      return {
        past: [...curr.past, curr.present],
        present: next,
        future: curr.future.slice(1),
      };
    });
  }, []);

  const reset = useCallback((state: T) => {
    setHistory({ past: [], present: state, future: [] });
  }, []);

  return {
    state: history.present,
    set,
    undo,
    redo,
    reset,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
  };
}
