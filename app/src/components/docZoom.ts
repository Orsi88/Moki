// Zoom shortcuts of a document view (PDF pages, Markdown): Ctrl + wheel over it, and Ctrl + = / Ctrl + − / Ctrl + 0
// while the pointer is over it or the focus is in it (two documents side by side: the one you are on). The view
// keeps its own zoom.
import { useEffect, useRef, type RefObject } from 'react';

// at: the pointer (client coordinates) for a wheel; none for a key (the view's centre).
export interface ZoomKeys { zoomIn: (at?: { x: number; y: number }) => void; zoomOut: (at?: { x: number; y: number }) => void; reset: () => void }

export function useZoomKeys(box: RefObject<HTMLElement | null>, keys: ZoomKeys, on = true): void {
  const latest = useRef(keys);
  latest.current = keys;
  // Listened on the window (the view may appear after this mounts), for a wheel or a key on the view.
  useEffect(() => {
    if (!on) return undefined;
    const onWheel = (e: WheelEvent) => {
      const el = box.current;
      if (!e.ctrlKey || e.shiftKey || !el?.contains(e.target as Node)) return; // Ctrl + Shift + wheel: the whole window
      e.preventDefault();
      const at = { x: e.clientX, y: e.clientY };
      if (e.deltaY < 0) latest.current.zoomIn(at); else if (e.deltaY > 0) latest.current.zoomOut(at);
    };
    const onKey = (e: KeyboardEvent) => {
      const el = box.current;
      if (!el || !(e.ctrlKey || e.metaKey) || e.altKey || !(el.matches(':hover') || el.contains(document.activeElement))) return;
      if (e.key === '=' || e.key === '+') latest.current.zoomIn();
      else if (e.key === '-' || e.key === '_') latest.current.zoomOut();
      else if (e.key === '0') latest.current.reset();
      else return;
      e.preventDefault();
    };
    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('keydown', onKey);
    return () => { window.removeEventListener('wheel', onWheel); window.removeEventListener('keydown', onKey); };
  }, [box, on]);
}
