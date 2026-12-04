/**
 * Shared math-safe Markdown -> HTML utilities used across CMS editors so
 * pasted Markdown (headings, bold, italic, lists, quotes, rules) formats cleanly
 * without corrupting LaTeX formulas ($...$, $$...$$, \(...\), \[...\]).
 */

const BLOCK_START_RE = /^(?:#{1,6}\s+|[-*+]\s+|\d+[.)]\s+|>\s+|(?:---+|___+|\*\*\*+)\s*$)/;
const INLINE_MD_RE = /\*\*[^*\n]+\*\*|__[^_\n]+__|\*[^*\n]+\*|`[^`\n]+`/;

function escapeHtml(text) {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function protectLatexSpans(raw) {
  const placeholders = [];
  const token = (idx) => `@@PMS_MATH_${idx}@@`;
  const protectedText = String(raw || '').replace(
    /(\$\$[\s\S]+?\$\$|\\\[[\s\S]+?\\\]|\\\([\s\S]+?\\\)|(?<!\\)\$(?!\$)([^$\n]+?)(?<!\\)\$)/g,
    (match) => {
      const idx = placeholders.length;
      placeholders.push(match);
      return token(idx);
    },
  );
  return { protectedText, placeholders };
}

function restoreLatexSpans(html, placeholders) {
  return html.replace(/@@PMS_MATH_(\d+)@@/g, (_, idx) => placeholders[Number(idx)] ?? '');
}

function formatInlineMarkdown(line) {
  let out = escapeHtml(line);
  out = out.replace(/`([^`\n]+)`/g, '<code>$1</code>');
  out = out.replace(/\*\*([^*\n]+)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/__([^_\n]+)__/g, '<strong>$1</strong>');
  out = out.replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, '<em>$1</em>');
  return out;
}

/**
 * Returns true when plain text appears to use Markdown syntax worth converting
 * during paste (headings, lists, horizontal rules, quotes, or bold/italic emphasis).
 */
export function looksLikeMarkdown(raw) {
  if (!raw || typeof raw !== 'string') return false;
  const { protectedText } = protectLatexSpans(raw);
  const lines = protectedText.replace(/\r\n?/g, '\n').split('\n');
  if (lines.some((line) => BLOCK_START_RE.test(line.trim()))) return true;
  return INLINE_MD_RE.test(protectedText);
}

/**
 * Converts plain-text Markdown into Tiptap-compatible HTML while leaving LaTeX expressions intact.
 */
export function markdownTextToHtml(raw) {
  if (!raw || typeof raw !== 'string') return '';
  const { protectedText, placeholders } = protectLatexSpans(raw);
  const lines = protectedText.replace(/\r\n?/g, '\n').split('\n');

  const out = [];
  let listType = null; // 'ul' | 'ol' | null

  const closeList = () => {
    if (listType) {
      out.push(`</${listType}>`);
      listType = null;
    }
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      closeList();
      continue;
    }

    if (/^(?:---+|___+|\*\*\*+)$/.test(trimmed)) {
      closeList();
      out.push('<hr>');
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,6})\s+(.+)$/);
    if (headingMatch) {
      closeList();
      const rawLevel = headingMatch[1].length;
      const level = Math.min(Math.max(rawLevel, 2), 4);
      out.push(`<h${level}>${formatInlineMarkdown(headingMatch[2].trim())}</h${level}>`);
      continue;
    }

    const quoteMatch = trimmed.match(/^>\s+(.+)$/);
    if (quoteMatch) {
      closeList();
      out.push(`<blockquote><p>${formatInlineMarkdown(quoteMatch[1].trim())}</p></blockquote>`);
      continue;
    }

    const ulMatch = trimmed.match(/^[-*+]\s+(.+)$/);
    if (ulMatch) {
      if (listType !== 'ul') {
        closeList();
        listType = 'ul';
        out.push('<ul>');
      }
      out.push(`<li><p>${formatInlineMarkdown(ulMatch[1].trim())}</p></li>`);
      continue;
    }

    const olMatch = trimmed.match(/^\d+[.)]\s+(.+)$/);
    if (olMatch) {
      if (listType !== 'ol') {
        closeList();
        listType = 'ol';
        out.push('<ol>');
      }
      out.push(`<li><p>${formatInlineMarkdown(olMatch[1].trim())}</p></li>`);
      continue;
    }

    closeList();
    out.push(`<p>${formatInlineMarkdown(trimmed)}</p>`);
  }

  closeList();
  return restoreLatexSpans(out.join(''), placeholders);
}
