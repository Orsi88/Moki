// Where the picture of a Markdown document is, as the app names it: its path in the project, and its ref (the project and
// that path, as desktop/service.ts imageRef writes it). Pure, for doc-images.ts and the editor's image node.

const hex = (text: string) => Array.from(new TextEncoder().encode(text), (b) => b.toString(16).padStart(2, '0')).join('');

// The ref of a picture: its project and its path in the project (as the service's imageRef).
export const imageRef = (project: string, rel: string): string => hex(`${project}\n${rel}`);

// The project path of a picture a document at `docPath` points to with `src`, or null when it is not a relative file path.
export function docImagePath(docPath: string, src: unknown): string | null {
  if (typeof src !== 'string' || !src || /^[a-z][a-z0-9+.-]*:/i.test(src) || src.startsWith('/') || src.startsWith('\\')) return null;
  let decoded: string;
  try { decoded = decodeURIComponent(src); } catch { return null; }
  const parts = docPath.split('/').slice(0, -1);
  for (const part of decoded.replace(/\\/g, '/').split('/')) {
    if (part === '..') { if (!parts.length) return null; parts.pop(); } else if (part && part !== '.') parts.push(part);
  }
  return parts.length ? parts.join('/') : null;
}

