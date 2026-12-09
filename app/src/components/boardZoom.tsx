// Zoom of an operation board (the builder's and a run's): − % + in a corner, Ctrl + wheel over the board, and "fit",
// which shows the whole flow in the room there is. Remembered per operation. The board is drawn with CSS zoom, so its
// scroll area grows and shrinks with it; pointer maths on a zoomed board divide by the zoom.
import { useEffect, useState, type RefObject } from 'react';
import { recall, remember } from '../prefs';
import { t } from '../i18n';

export const ZOOM_MIN = 0.4;
export const ZOOM_MAX = 2;
const clamp = (z: number) => Math.round(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z)) * 100) / 100;

export function useBoardZoom(key: string, scroller: RefObject<HTMLElement | null>, size: { width: number; height: number }) {
  const store = `qa-ops-zoom:${key}`;
  const [zoom, setZoomState] = useState(() => clamp(Number(recall(store)) || 1));
  useEffect(() => { setZoomState(clamp(Number(recall(store)) || 1)); }, [store]);
  const setZoom = (z: number) => { const next = clamp(z); setZoomState(next); remember(store, String(next)); };
  const fit = () => {
    const el = scroller.current;
    if (!el || !size.width || !size.height) return;
    setZoom(Math.min((el.clientWidth - 8) / size.width, (el.clientHeight - 8) / size.height, 1));
  };
  // Ctrl + wheel zooms around the board (a listener that may cancel the page's own zoom).
  // Listened on the window (the board may appear after this mounts), for a wheel over the board.
  useEffect(() => {
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey || e.shiftKey || !scroller.current?.contains(e.target as Node)) return; // Ctrl + Shift + wheel: the whole window
      e.preventDefault();
      setZoomState((z) => { const next = clamp(z * (e.deltaY < 0 ? 1.1 : 1 / 1.1)); remember(store, String(next)); return next; });
    };
    window.addEventListener('wheel', onWheel, { passive: false });
    return () => window.removeEventListener('wheel', onWheel);
  }, [scroller, store]);
  return { zoom, setZoom, fit };
}

export function BoardZoomControls({ zoom, setZoom, fit }: { zoom: number; setZoom: (z: number) => void; fit: () => void }) {
  return (
    <div className="ops-zoom" role="group" aria-label={t('Zoom')}>
      <button type="button" className="icon-btn" title={t('Zoom out')} aria-label={t('Zoom out')} disabled={zoom <= ZOOM_MIN} onClick={() => setZoom(zoom - 0.1)}>−</button>
      <button type="button" className="ops-zoom-value small" title={t('Back to 100%')} aria-label={t('Back to 100%')} onClick={() => setZoom(1)}>{Math.round(zoom * 100)}%</button>
      <button type="button" className="icon-btn" title={t('Zoom in')} aria-label={t('Zoom in')} disabled={zoom >= ZOOM_MAX} onClick={() => setZoom(zoom + 0.1)}>+</button>
      <button type="button" className="icon-btn" title={t('Fit the whole flow')} aria-label={t('Fit the whole flow')} onClick={fit}>⤢</button>
    </div>
  );
}
