// The person's comments on what a step delivered, given back to its author as the changes asked for:
// in a Markdown file, the text marked between <!--c:ID--> and <!--/c:ID--> and the comment in its block at the end
// (app/src/md-comments.ts); in a PDF, the page and the note of each annotation, with its replies. Pure.
import { readComments } from '../../app/src/md-comments.ts';

export interface ReviewComment { file: string; page?: number; quote?: string; text: string; replies: string[] }
interface PdfLike { page: number; contents: string | null; replies: PdfLike[] }

const clip = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);
const plain = (s: string) => s.replace(/<!--\/?c:[a-z0-9]+-->/g, '').replace(/\s+/g, ' ').trim();

export function mdReview(file: string, text: string): ReviewComment[] {
  const { body, comments } = readComments(text);
  return comments.filter((c) => c.text.trim()).map((c) => {
    const at = body.indexOf(`<!--c:${c.id}-->`);
    const end = at < 0 ? -1 : body.indexOf(`<!--/c:${c.id}-->`, at);
    const quote = at >= 0 && end > at ? plain(body.slice(at + `<!--c:${c.id}-->`.length, end)) : '';
    return { file, ...(quote ? { quote: clip(quote, 300) } : {}), text: c.text.trim(), replies: c.replies.map((r) => r.text.trim()).filter(Boolean) };
  });
}

export function pdfReview(file: string, comments: PdfLike[]): ReviewComment[] {
  return comments.filter((c) => c.contents?.trim()).sort((a, b) => a.page - b.page).map((c) => ({
    file, page: c.page, text: c.contents!.trim(), replies: c.replies.map((r) => r.contents?.trim() ?? '').filter(Boolean),
  }));
}

// The request the author reads on its next visit: the person's own words first, then every comment where it was left.
export function reviewRequest(comments: ReviewComment[], said = ''): string {
  const lines = comments.map((c) => {
    const where = [c.file.split('/').pop(), c.page ? `page ${c.page}` : ''].filter(Boolean).join(', ');
    const quoted = c.quote ? ` "${c.quote}"` : '';
    const more = c.replies.length ? ` (replies: ${c.replies.join(' / ')})` : '';
    return `- ${where}${quoted}: ${c.text}${more}`;
  });
  return [said.trim(), lines.length ? `Comments I left in what you delivered (fix each one where it is):\n${lines.join('\n')}` : ''].filter(Boolean).join('\n\n');
}
