import { useEffect, useRef } from 'react';

/**
 * Global LIFO back-navigation stack for hardware / gesture / browser back presses.
 *
 * Modals, drawers, and multi-step subviews register handlers via `useBackHandler`
 * so pressing Back closes the top-most layer first before falling back to
 * screen-level navigation in App.jsx.
 */
const backHandlers = [];
const depthListeners = new Set();
let nextHandlerId = 1;
let rootFallbackHandler = null;

const notifyDepthListeners = () => {
  const depth = backHandlers.length;
  depthListeners.forEach((listener) => {
    try {
      listener(depth);
    } catch {
      // Ignore listener errors so other subscribers stay notified
    }
  });
};

export const registerBackHandler = (handler) => {
  const entry = { id: nextHandlerId++, handler };
  backHandlers.push(entry);
  notifyDepthListeners();
  return () => {
    const idx = backHandlers.findIndex((item) => item.id === entry.id);
    if (idx !== -1) {
      backHandlers.splice(idx, 1);
      notifyDepthListeners();
    }
  };
};

export const setRootBackFallback = (handler) => {
  rootFallbackHandler = handler;
  return () => {
    if (rootFallbackHandler === handler) {
      rootFallbackHandler = null;
    }
  };
};

export const subscribeBackStackDepth = (listener) => {
  depthListeners.add(listener);
  listener(backHandlers.length);
  return () => {
    depthListeners.delete(listener);
  };
};

export const executeAppBack = () => {
  for (let i = backHandlers.length - 1; i >= 0; i -= 1) {
    const entry = backHandlers[i];
    try {
      if (entry?.handler?.() !== false) {
        return true;
      }
    } catch (err) {
      console.warn('[BackNavigation] Handler threw during back press:', err);
    }
  }
  if (typeof rootFallbackHandler === 'function') {
    try {
      return Boolean(rootFallbackHandler());
    } catch (err) {
      console.warn('[BackNavigation] Root fallback threw during back press:', err);
    }
  }
  return false;
};

/**
 * Registers a LIFO back handler whenever `isActive` is truthy.
 * Returning `false` from `handler` lets the back press fall through to lower layers.
 */
export const useBackHandler = (isActive, handler) => {
  const handlerRef = useRef(handler);

  useEffect(() => {
    handlerRef.current = handler;
  }, [handler]);

  useEffect(() => {
    if (!isActive) return undefined;
    return registerBackHandler(() => {
      if (typeof handlerRef.current !== 'function') return false;
      return handlerRef.current() !== false;
    });
  }, [isActive]);
};
