// Ctrl + scroll zoom inside a lab view (spec 6.4): only a wheel with Ctrl (or a trackpad pinch, which arrives as one)
// is taken; a plain wheel scrolls as always. The point under the cursor stays put. Limits 25–400%.
import { useEffect, useRef } from 'react';

export const ZOOM = { min: 0.25, max: 4 };
export const clampZoom = (z: number) => Math.min(ZOOM.max, Math.max(ZOOM.min, z));

// Keeps a ctrl + wheel over the element from reaching the page (Moki's own zoom, Chromium's zoom).
export function useKeepCtrlWheel(ref: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const stop = (e: WheelEvent) => { if (e.ctrlKey || e.metaKey) { e.preventDefault(); e.stopPropagation(); } };
    el.addEventListener('wheel', stop, { passive: false });
    return () => el.removeEventListener('wheel', stop);
  }, [ref]);
}

// For a scrolling element whose content is laid out at `zoom` (sizes and fonts scaled, not a transform).
export function useCtrlWheelZoom(ref: React.RefObject<HTMLElement | null>, zoom: number, setZoom: (z: number) => void) {
  const current = useRef(zoom);
  current.current = zoom;
  const anchor = useRef<{ x: number; y: number; old: number } | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault(); e.stopPropagation();
      const old = current.current, next = clampZoom(old * Math.exp(-e.deltaY * 0.0025));
      if (next === old) return;
      const r = el.getBoundingClientRect();
      anchor.current = { x: e.clientX - r.left, y: e.clientY - r.top, old };
      setZoom(next);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [ref, setZoom]);
  // After the new size is laid out: scroll so the same content point is under the cursor.
  useEffect(() => {
    const el = ref.current, a = anchor.current;
    if (!el || !a) return;
    anchor.current = null;
    const k = zoom / a.old;
    el.scrollLeft = (el.scrollLeft + a.x) * k - a.x;
    el.scrollTop = (el.scrollTop + a.y) * k - a.y;
  }, [ref, zoom]);
}
