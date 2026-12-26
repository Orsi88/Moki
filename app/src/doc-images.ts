// Pictures of a project's Markdown are files (images/ beside the document), never bytes inside the document or the page:
// a view gets <img data-moki-img="<ref>"> (scripts/lib/markdown.mjs for the reading views, the image node of
// TipTapEditor for the editor) and this fills its src with the moki-file:// URL the main process grants to this window
// (api.docImages). One observer for every view of the window; URLs are kept for the window's life, and one refused later
// (the window moved to another project) is asked again once. Pasting stores the picture beside the document (storeImage).
import { api } from './api';
export { docImagePath, imageRef } from './doc-image-path';

const urls = new Map<string, string>(); // ref -> moki-file:// URL
const absent = new Set<string>(); // refs the service left out (gone, outside the project, too large): not asked again
const waiting = new Map<string, Set<string>>(); // project -> refs to ask
let timer = 0;

const unhex = (ref: string) => new TextDecoder().decode(Uint8Array.from(ref.match(/../g) ?? [], (b) => parseInt(b, 16)));
export const imageUrl = (ref: string): string | undefined => urls.get(ref);

function fill(img: HTMLImageElement): void {
  const ref = img.dataset.mokiImg;
  if (!ref || !/^(?:[0-9a-f]{2})+$/.test(ref)) return;
  const url = urls.get(ref);
  if (url) { if (img.getAttribute('src') !== url) img.src = url; return; }
  if (absent.has(ref)) return;
  const project = unhex(ref).split('\n')[0];
  if (!project) return;
  const refs = waiting.get(project) ?? new Set<string>();
  waiting.set(project, refs.add(ref));
  if (!timer) timer = window.setTimeout(ask, 0);
}

function ask(): void {
  timer = 0;
  for (const [project, refs] of waiting) {
    waiting.delete(project);
    void api.docImages(project, [...refs]).then(({ urls: given }) => {
      for (const ref of refs) { const url = given?.[ref]; if (url) urls.set(ref, url); else absent.add(ref); }
    }, () => { for (const ref of refs) absent.add(ref); }).then(() => {
      for (const img of document.querySelectorAll<HTMLImageElement>('img[data-moki-img]')) if (refs.has(img.dataset.mokiImg ?? '')) fill(img);
    });
  }
}

// Once per window (main.tsx): every picture with a ref that appears, now or later, in any view.
export function installDocImages(): void {
  const scan = (root: ParentNode) => { for (const img of root.querySelectorAll<HTMLImageElement>('img[data-moki-img]')) fill(img); };
  new MutationObserver((records) => {
    for (const record of records) {
      if (record.type === 'attributes') { if (record.target instanceof HTMLImageElement) fill(record.target); continue; }
      for (const node of record.addedNodes) {
        if (node instanceof HTMLImageElement) fill(node);
        else if (node instanceof Element && node.querySelector('img[data-moki-img]')) scan(node);
      }
    }
  }).observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-moki-img'] });
  // A URL that stopped working (its grant was dropped) is asked for again, once per picture.
  document.addEventListener('error', (event) => {
    const img = event.target;
    if (!(img instanceof HTMLImageElement) || !img.dataset.mokiImg || img.dataset.mokiRetried) return;
    img.dataset.mokiRetried = '1';
    urls.delete(img.dataset.mokiImg);
    fill(img);
  }, true);
  scan(document);
}

const IMAGE_MAX = 1200; // px: the longer side of a pasted picture

// The picture as the editors keep it: at most IMAGE_MAX px; a JPEG gets white under transparency (it has none);
// screenshots stay PNG unless large, then JPEG.
async function shrink(file: File): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('image'));
      image.src = url;
    });
    const scale = Math.min(1, IMAGE_MAX / Math.max(img.width, img.height, 1));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext('2d');
    if (ctx) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, canvas.width, canvas.height); ctx.drawImage(img, 0, 0, canvas.width, canvas.height); }
    const blob = (type: string, quality?: number) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
    const png = file.type === 'image/jpeg' ? null : await blob('image/png');
    const out = png && png.size < 900_000 ? png : await blob('image/jpeg', 0.85);
    if (!out) throw new Error('image');
    return out;
  } finally { URL.revokeObjectURL(url); }
}

const asDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result ?? ''));
  reader.onerror = () => reject(reader.error ?? new Error('image'));
  reader.readAsDataURL(blob);
});

// Where a pasted or dropped picture goes, as the src for its ![](…): a file in images/ beside the document when the
// document is a file of the project; inside the text only while it is not one yet (a note not saved).
export async function storeImage(file: File, project: string | null | undefined, docPath: string | null | undefined): Promise<string> {
  const blob = await shrink(file);
  if (project && docPath) {
    try {
      return await api.saveDocImage(project, docPath, new Uint8Array(await blob.arrayBuffer()), blob.type);
    } catch (e) {
      if (!(e instanceof Error) || !e.message.includes('File not found')) throw e;
    }
  }
  return asDataUrl(blob);
}
