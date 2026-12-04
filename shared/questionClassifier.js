/**
 * Shared CBSE Question Paper Parser & Automatic Classifier.
 *
 * Isomorphic (zero browser DOM dependency): runs identically in Node.js (server & tests)
 * and the React client (CMS live preview + student rendering).
 *
 * Responsibilities:
 * - Separate multi-question HTML / Markdown / plain-text papers into distinct main questions
 * - Exclude pre-question document titles / preamble from Question 1 when main questions exist
 * - Detect Question headings (Markdown, HTML headings, bold lines, plain text, Hindi/English)
 * - Detect Solution boundaries ("Solution:", "Solution to Question 1", etc.) before Question headers
 * - Keep sub-questions ((i)-(vi), (a)-(f), nested lists) and case-study parts inside their parent question
 * - Safely handle LaTeX expressions (inline $...$, display $$...$$, Tiptap math nodes) and separators
 * - Extract marks accurately per question and preserve manual overrides
 */

export const CASE_STUDY_PATTERNS = [
  /\bcase[\s-_]*study\b/i,
  /\bcase[\s-_]*based\b/i,
  /\bread the following (?:passage|text|case|situation|information)\b/i,
  /\bbased on the above (?:information|context|case|passage)\b/i,
  /\bpassage[\s-_]*based\b/i,
  /\bsection[\s-_]*e\b/i,
  /केस[\s-_]*स्टडी/i,
  /प्रकरण[\s-_]*आधारित/i,
  /गद्यांश[\s-_]*आधारित/i,
  /निम्न(?:लिखित)?\s+(?:गद्यांश|संदर्भ|स्थिति)\s+को\s+पढ़कर/i,
];

const VOID_TAGS = new Set([
  'area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'param', 'source', 'track', 'wbr',
]);

const BLOCK_TAGS = new Set([
  'address', 'article', 'aside', 'blockquote', 'div', 'dl', 'fieldset', 'figcaption', 'figure',
  'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'header', 'hgroup', 'hr', 'main',
  'nav', 'ol', 'p', 'pre', 'section', 'table', 'ul',
]);

// Main Question headings: Question 1, Q1, Q.1, Q 1, Ques. 1, Problem 1, प्रश्न 1, प्र. 1
const EXPLICIT_QUESTION_RE =
  /^(?:question|ques\.?|que\.?|q\.?|problem|प्रश्न|प्र\.?)\s*(?:no\.?\s*)?(?:#\s*)?[-.:]?\s*(\d{1,3}[a-z]?)(?=$|[\s:.)\](\-–—/])/i;

// Trailing context allowed immediately after the captured question number in EXPLICIT_QUESTION_RE
const VALID_POST_NUM_RE =
  /^(?:\s*$|\s*[:.)\[\](\-–—/]|(?:\s+(?:[A-Z\u0900-\u097F0-9$]|\\[([]|&[a-z]+;)))/;

// Numeric-only HTML headings like <h3>1. Prove...</h3> used only as fallback when no explicit Question headings exist
const FALLBACK_NUMBERED_HEADING_RE = /^(\d{1,3})\s*[.)]\s+\S/;

// Solution headings (checked BEFORE Question headers so "Solution to Question 1" and "प्रश्न 1 का हल" are never misclassified)
const SOLUTION_HEADER_RE =
  /^(?:(?:detailed|step[-\s]*by[-\s]*step|complete)\s+)?(?:solutions?(?:\s+(?:to|for|of)\s+(?:question|ques\.?|que\.?|q\.?|प्रश्न|प्र\.?|problem)\s*(?:no\.?\s*)?\d*[a-z]?|\s+\d+[a-z]?|\s*[:.\-–—]*$|\s*[:\-–—])|(?:answers?|ans\.?|marking\s+scheme)(?:\s+(?:to|for|of)\s+(?:question|ques\.?|que\.?|q\.?|प्रश्न|प्र\.?|problem)\s*(?:no\.?\s*)?\d*[a-z]?|\s+\d+[a-z]?|\s*[:.\-–—]+|\s*$)|(?:(?:प्रश्न|प्र\.?)\s*(?:संख्या\s*)?[-.:]?\s*\d+[a-z]?\s*(?:का|के|की)\s+)?(?:विस्तृत\s+|चरणबद्ध\s+|संपूर्ण\s+)?(?:हल|उत्तर|स्पष्टीकरण|व्याख्या)\s*(?:(?:प्रश्न|प्र\.?)?\s*\d*[a-z]?)?\s*[:.\-–—]*$|(?:हल|उत्तर|स्पष्टीकरण|व्याख्या)\s*[:\-–—])/i;

const INLINE_SOLUTION_PREFIX_RE =
  /^((?:(?:detailed|step[-\s]*by[-\s]*step|complete)\s+)?(?:(?:प्रश्न|प्र\.?)\s*(?:संख्या\s*)?[-.:]?\s*\d+[a-z]?\s*(?:का|के|की)\s+)?(?:solutions?|answers?|ans\.?|marking\s+scheme|हल|उत्तर|स्पष्टीकरण|व्याख्या)(?:\s+(?:to|for|of)\s+(?:question|ques\.?|que\.?|q\.?|प्रश्न|प्र\.?|problem)\s*(?:no\.?\s*)?\d*[a-z]?|\s+\d+[a-z]?)?\s*[:\-–—])\s*(.+)$/i;

const SECTION_DIVIDER_RE =
  /^(?:section|खंड|भाग)\s+[a-z0-9]{1,3}(?:\b.*)?$/i;

const SEPARATOR_LINE_RE = /^(?:[-*_]\s*){3,}$/;

function decodeEntities(str) {
  return String(str || '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&ndash;|&#8211;/gi, '–')
    .replace(/&mdash;|&#8212;/gi, '—')
    .replace(/&times;|&#215;/gi, '×')
    .replace(/&#(\d+);/g, (_, d) => String.fromCharCode(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));
}

function escapeHtmlText(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

/**
 * Strips math formulas and inline Tiptap math nodes so numeric subscripts, fractions,
 * or brackets inside LaTeX never trigger false mark detection.
 */
function stripMathPayloads(input) {
  return String(input || '')
    .replace(/<(span|div)\b[^>]*\bdata-type=["']math["'][^>]*>[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<(span|div)\b[^>]*\bdata-latex=["'][^"']*["'][^>]*\/?>/gi, ' ')
    .replace(/\$\$[\s\S]*?\$\$/g, ' ')
    .replace(/\\\[[\s\S]*?\\\]/g, ' ')
    .replace(/\\\([\s\S]*?\\\)/g, ' ')
    .replace(/(?<!\\)\$([^$\n]+?)\$/g, ' ');
}

/**
 * Extracts readable plain text from either a string or a bilingual { en, hi, mixed } value.
 */
export function questionHtmlToPlainText(value, preferredLang = 'en') {
  const html =
    typeof value === 'string'
      ? value
      : (value?.[preferredLang] || value?.en || value?.hi || value?.mixed || '');
  if (!html || typeof html !== 'string') return '';
  return decodeEntities(
    html
      .replace(/<(span|div)\b[^>]*\bdata-latex=["']([^"']*)["'][^>]*>[\s\S]*?(?:<\/\1>)?/gi, ' $2 ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(?:p|div|li|h[1-6]|tr|blockquote|pre|figure)>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function stripTagsToSingleLine(html) {
  return decodeEntities(
    String(html || '')
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Strips outer Markdown heading hashes (#..######) and wrapping ** / __ markers. */
function cleanMarkdownDecorators(line) {
  let clean = String(line || '').trim();
  let mdLevel = 0;
  const hashMatch = clean.match(/^(#{1,6})\s+(.+)$/);
  if (hashMatch) {
    mdLevel = hashMatch[1].length;
    clean = hashMatch[2].trim();
  }
  // Remove leading/trailing symmetric markdown emphasis wrappers when inspecting header text
  clean = clean.replace(/^\*{1,2}([^*]+?)\*{1,2}$/, '$1').replace(/^_{1,2}([^_]+?)_{1,2}$/, '$1').trim();
  return { mdLevel, text: clean };
}

/**
 * Extracts marks from an HTML or plain-text string.
 * When `isHeader` is true, bare `[6]` or trailing `(6)` brackets are also accepted.
 */
export function extractMarksFromText(text, { isHeader = false } = {}) {
  if (!text || typeof text !== 'string') return { marks: null, confidence: 'none' };

  const withoutMath = stripMathPayloads(text);
  const plain = decodeEntities(withoutMath.replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();
  if (!plain) return { marks: null, confidence: 'none' };

  const explicitPatterns = [
    // [6 Marks], [6 marks], [6M], [6 अंक]
    /\[\s*(\d{1,2})\s*(?:m|marks?|अंक)\s*\]/i,
    // (6 Marks), (5 Marks), (2M), (4 अंक)
    /\(\s*(\d{1,2})\s*(?:m|marks?|अंक)\s*\)/i,
    // Marks: 6, Total Marks - 4, अंक: 5
    /(?:total\s+marks|max(?:imum)?\s+marks|marks?|अंक)\s*[:=\-–—]\s*(\d{1,2})\b/i,
    // 4 × 1 = 4 Marks (captures the RHS total)
    /\b\d{1,2}\s*[×x*]\s*\d{1,2}\s*=\s*(\d{1,2})\s*(?:m|marks?|अंक)\b/i,
    // Standalone "6 Marks" / "6 Mark" / "6 अंक" in heading
    /\b(\d{1,2})\s*(?:marks?|अंक)\b/i,
  ];

  // Collect all explicit mark matches when scanning
  for (const pattern of explicitPatterns) {
    const match = plain.match(pattern);
    if (match && match[1]) {
      const num = parseInt(match[1], 10);
      if (!isNaN(num) && num > 0 && num <= 20) {
        return { marks: num, confidence: 'high' };
      }
    }
  }

  if (isHeader) {
    const headerBracketMatch = plain.match(/\[\s*(\d{1,2})\s*\]/);
    if (headerBracketMatch?.[1]) {
      const num = parseInt(headerBracketMatch[1], 10);
      if (!isNaN(num) && num > 0 && num <= 20) {
        return { marks: num, confidence: 'high' };
      }
    }
    const headerParenMatch = plain.match(/\(\s*(\d{1,2})\s*\)\s*(?:[:.\-–—]*\s*$|(?=\s+[A-Z\u0900-\u097F]))/);
    if (headerParenMatch?.[1]) {
      const num = parseInt(headerParenMatch[1], 10);
      if (!isNaN(num) && num > 0 && num <= 20) {
        return { marks: num, confidence: 'high' };
      }
    }
  }

  // Fallback for trailing bracket `[4]` / `(4)` at the end of statement text
  const endLineMatch = plain.match(/(?:\[\s*(\d{1,2})\s*\]|\(\s*(\d{1,2})\s*\))\s*$/);
  if (endLineMatch?.[1] || endLineMatch?.[2]) {
    const num = parseInt(endLineMatch[1] || endLineMatch[2], 10);
    if (!isNaN(num) && num > 0 && num <= 20) {
      return { marks: num, confidence: 'medium' };
    }
  }

  return { marks: null, confidence: 'none' };
}

/**
 * Extracts marks strictly from a question's header first, then question body,
 * and avoids letting sub-question point values or solution arithmetic overwrite heading marks.
 */
export function resolveQuestionMarks(headerPlain, questionBodyPlain) {
  if (headerPlain) {
    const headerResult = extractMarksFromText(headerPlain, { isHeader: true });
    if (headerResult.marks !== null) return headerResult;
  }

  if (questionBodyPlain) {
    // Check if the body lists multiple sub-questions each carrying small per-part marks without an OR alternative
    const cleanedBody = stripMathPayloads(questionBodyPlain);
    const hasOrChoice = /\bOR\b|अथवा/.test(cleanedBody);
    const partMarksMatches = [...cleanedBody.matchAll(/(?:\[\s*|\(\s*)(\d{1,2})\s*(?:m|marks?|अंक)\s*(?:\]|\))/gi)];
    if (!hasOrChoice && partMarksMatches.length >= 2) {
      const nums = partMarksMatches.map((m) => parseInt(m[1], 10)).filter((n) => n > 0 && n <= 10);
      const sum = nums.reduce((acc, n) => acc + n, 0);
      if (nums.length >= 2 && sum > 0 && sum <= 15) {
        return { marks: sum, confidence: 'medium' };
      }
    }

    const bodyResult = extractMarksFromText(questionBodyPlain, { isHeader: false });
    if (bodyResult.marks !== null) return bodyResult;
  }

  return { marks: null, confidence: 'none' };
}

/**
 * Checks whether text or HTML represents a Case Study question.
 */
export function isCaseStudyQuestion(text, marks = null) {
  if (!text || typeof text !== 'string') return false;
  const plain = questionHtmlToPlainText(text);
  for (const pattern of CASE_STUDY_PATTERNS) {
    if (pattern.test(plain)) return true;
  }
  // Heuristic case-study check only applies when marks are unspecified or typical case-study range (4-5),
  // so 6-mark multi-part Long Answer questions with 3–6 sub-questions remain classified as Long Answer.
  if (marks === null || marks === 4 || marks === 5) {
    const subQuestions = plain.match(/\((?:i|ii|iii|iv|v|vi|[a-d])\)/gi);
    if (subQuestions && subQuestions.length >= 3 && plain.length > 220) {
      const firstSubIdx = plain.search(/\((?:i|a)\)/i);
      const preambleLen = firstSubIdx > 0 ? firstSubIdx : 0;
      if (preambleLen >= 100) return true;
    }
  }
  return false;
}

/**
 * Normalizes any questionType alias into one of the four canonical buckets:
 * 'vsa' | 'short' | 'long' | 'case_study'.
 */
export function getQuestionCategoryKey(type, marks) {
  const norm = String(type || '').trim().toLowerCase();
  if (norm === 'case_study' || norm === 'case_based' || norm === 'competency_based') return 'case_study';
  if (norm === 'vsa' || norm === 'mcq' || norm === 'true_false' || norm === 'fill_blank' || norm === 'assertion_reason') {
    return 'vsa';
  }
  if (norm === 'short' || norm === 'short_answer' || norm === 'numerical') return 'short';
  if (norm === 'long' || norm === 'long_answer' || norm === 'proof') return 'long';

  if (typeof marks === 'number' && !isNaN(marks)) {
    if (marks <= 2) return 'vsa';
    if (marks === 3) return 'short';
    return 'long';
  }
  return 'short';
}

/**
 * Automatically detects question type based on structural content and marks.
 * - Case Study: explicit indicator (typically 4–5 marks)
 * - VSA: 1–2 marks
 * - Short Answer: 3 marks
 * - Long Answer: >= 4 marks (4, 5, 6+ marks)
 */
export function detectQuestionType(text, marks) {
  if (isCaseStudyQuestion(text, marks)) {
    return {
      questionType: 'case_study',
      confidence: 'high',
      needsReview: false,
    };
  }

  if (typeof marks === 'number' && !isNaN(marks) && marks > 0) {
    if (marks <= 2) {
      return { questionType: 'vsa', confidence: 'high', needsReview: false };
    }
    if (marks === 3) {
      return { questionType: 'short', confidence: 'high', needsReview: false };
    }
    return { questionType: 'long', confidence: 'high', needsReview: false };
  }

  return {
    questionType: 'short',
    confidence: 'low',
    needsReview: true,
  };
}

/**
 * Converts plain-text / Markdown lines into clean `<p>...</p>` and `<hr />` blocks
 * without splitting multi-line display math (`$$...$$` or `\[...\]`).
 */
function plainTextToHtmlBlocks(input) {
  const normalized = String(input || '').replace(/\r\n?/g, '\n');
  const lines = normalized.split('\n');
  const blocks = [];
  let mathBuffer = null;
  let mathCloseToken = null;

  const flushMath = () => {
    if (!mathBuffer) return;
    const text = mathBuffer.join('\n').trim();
    if (text) blocks.push({ tag: 'p', html: `<p>${escapeHtmlText(text)}</p>`, text });
    mathBuffer = null;
    mathCloseToken = null;
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();

    if (mathBuffer) {
      mathBuffer.push(rawLine);
      if (trimmed.includes(mathCloseToken)) {
        flushMath();
      }
      continue;
    }

    if (!trimmed) continue;

    // Detect multi-line display math starting on this line
    const startsDoubleDollar = trimmed.startsWith('$$') && !trimmed.slice(2).includes('$$');
    const startsBracketMath = trimmed.startsWith('\\[') && !trimmed.includes('\\]');
    if (startsDoubleDollar || startsBracketMath) {
      mathBuffer = [rawLine];
      mathCloseToken = startsDoubleDollar ? '$$' : '\\]';
      continue;
    }

    if (SEPARATOR_LINE_RE.test(trimmed)) {
      blocks.push({ tag: 'hr', html: '<hr />', text: '' });
      continue;
    }

    const { mdLevel, text: cleaned } = cleanMarkdownDecorators(trimmed);
    const mdTag = mdLevel >= 1 && mdLevel <= 6 ? `h${mdLevel}` : 'p';
    const html = mdLevel ? `<${mdTag}>${escapeHtmlText(cleaned)}</${mdTag}>` : `<p>${escapeHtmlText(trimmed)}</p>`;
    blocks.push({ tag: mdTag, html, text: mdLevel ? cleaned : trimmed });
  }

  flushMath();
  return blocks;
}

/**
 * Splits a `<p>` or text-only `<div>` innerHTML on `<br>` and `\n` ONLY outside nested HTML tags
 * (such as Tiptap `<span data-type="math">`) and outside multi-line `$$...$$` / `\[...\]` math.
 * Returns sub-lines with any enclosing outer inline formatting tags balanced per line.
 */
function splitParagraphInnerLines(innerHtml) {
  const parts = [];
  let current = '';
  let i = 0;
  let tagDepth = 0;
  let inDoubleDollar = false;
  let inBracketMath = false;

  while (i < innerHtml.length) {
    const ch = innerHtml[i];

    if (ch === '<') {
      const gt = innerHtml.indexOf('>', i);
      if (gt !== -1) {
        const rawTag = innerHtml.slice(i, gt + 1);
        const brMatch = /^<br\s*\/?>$/i.test(rawTag);
        if (brMatch && !inDoubleDollar && !inBracketMath && tagDepth <= 2) {
          parts.push(current);
          current = '';
          i = gt + 1;
          continue;
        }

        const tagInfo = rawTag.match(/^<(\/?)([a-z0-9-]+)([\s\S]*?)>$/i);
        if (tagInfo) {
          const isClosing = tagInfo[1] === '/';
          const tagName = tagInfo[2].toLowerCase();
          const selfClosing = rawTag.endsWith('/>') || VOID_TAGS.has(tagName);
          if (!selfClosing) {
            if (isClosing) tagDepth = Math.max(0, tagDepth - 1);
            else tagDepth += 1;
          }
        }
        current += rawTag;
        i = gt + 1;
        continue;
      }
    }

    if (innerHtml.startsWith('$$', i) && innerHtml[i - 1] !== '\\') {
      inDoubleDollar = !inDoubleDollar;
      current += '$$';
      i += 2;
      continue;
    }

    if (innerHtml.startsWith('\\[', i)) {
      inBracketMath = true;
      current += '\\[';
      i += 2;
      continue;
    }
    if (innerHtml.startsWith('\\]', i) && inBracketMath) {
      inBracketMath = false;
      current += '\\]';
      i += 2;
      continue;
    }

    if ((ch === '\n' || ch === '\r') && !inDoubleDollar && !inBracketMath && tagDepth <= 2) {
      if (ch === '\r' && innerHtml[i + 1] === '\n') i += 1;
      parts.push(current);
      current = '';
      i += 1;
      continue;
    }

    current += ch;
    i += 1;
  }

  parts.push(current);

  // Repair balanced inline tags across split pieces (e.g., <p><strong>Q1<br>body</strong></p>)
  let openStack = [];
  return parts
    .map((segment) => {
      const trimmed = segment.trim();
      if (!trimmed && openStack.length === 0) return '';
      const prefix = openStack.map((t) => t.openTag).join('');
      const nextStack = [...openStack];

      const tagRe = /<(\/?)([a-z0-9-]+)([^>]*)>/gi;
      let m;
      while ((m = tagRe.exec(trimmed)) !== null) {
        const isClosing = m[1] === '/';
        const name = m[2].toLowerCase();
        const fullTag = m[0];
        if (VOID_TAGS.has(name) || fullTag.endsWith('/>')) continue;
        if (!isClosing) {
          nextStack.push({ name, openTag: fullTag });
        } else {
          for (let k = nextStack.length - 1; k >= 0; k -= 1) {
            if (nextStack[k].name === name) {
              nextStack.splice(k, 1);
              break;
            }
          }
        }
      }

      const suffix = nextStack
        .slice()
        .reverse()
        .map((t) => `</${t.name}>`)
        .join('');
      openStack = nextStack;
      const assembled = `${prefix}${trimmed}${suffix}`.trim();
      const plain = stripTagsToSingleLine(assembled);
      return plain ? assembled : '';
    })
    .filter(Boolean);
}

/**
 * Extracts top-level block elements from rich HTML / Markdown / plain text without DOM dependencies.
 */
function splitIntoBlocks(input) {
  const raw = String(input || '').trim();
  if (!raw) return [];

  const hasBlockTags = /<(?:p|h[1-6]|div|ul|ol|table|blockquote|pre|hr|figure|section|article)\b/i.test(raw);
  if (!hasBlockTags) {
    return plainTextToHtmlBlocks(raw);
  }

  const topBlocks = [];
  let i = 0;

  while (i < raw.length) {
    if (raw[i] !== '<') {
      const nextTag = raw.indexOf('<', i);
      const chunk = (nextTag === -1 ? raw.slice(i) : raw.slice(i, nextTag)).trim();
      if (chunk) {
        topBlocks.push(...plainTextToHtmlBlocks(chunk));
      }
      i = nextTag === -1 ? raw.length : nextTag;
      continue;
    }

    const gt = raw.indexOf('>', i);
    if (gt === -1) {
      const tail = raw.slice(i).trim();
      if (tail) topBlocks.push(...plainTextToHtmlBlocks(tail));
      break;
    }

    const tagText = raw.slice(i, gt + 1);
    const openMatch = tagText.match(/^<([a-z0-9-]+)(?=[\s/>])/i);
    if (!openMatch) {
      i = gt + 1;
      continue;
    }

    const tagName = openMatch[1].toLowerCase();
    const isSelfClosing = tagText.endsWith('/>') || VOID_TAGS.has(tagName);

    if (isSelfClosing) {
      topBlocks.push({ tag: tagName, html: tagText, text: '' });
      i = gt + 1;
      continue;
    }

    if (!BLOCK_TAGS.has(tagName)) {
      // Bare inline element at root (e.g. <strong>...</strong>) -> scan to closing tag
      const closeIdx = raw.indexOf(`</${tagName}>`, gt + 1);
      const endPos = closeIdx !== -1 ? closeIdx + tagName.length + 3 : raw.length;
      const outerHtml = raw.slice(i, endPos);
      topBlocks.push({ tag: 'p', html: `<p>${outerHtml}</p>`, text: stripTagsToSingleLine(outerHtml) });
      i = endPos;
      continue;
    }

    // Match matching nested block tags of the same tagName
    let depth = 1;
    let cursor = gt + 1;
    const sameTagRe = new RegExp(`<(\\/?)${tagName}\\b[^>]*>`, 'gi');
    sameTagRe.lastIndex = cursor;
    let match;
    let endPos = raw.length;

    while ((match = sameTagRe.exec(raw)) !== null) {
      const full = match[0];
      if (full.endsWith('/>')) continue;
      if (match[1] === '/') {
        depth -= 1;
        if (depth === 0) {
          endPos = sameTagRe.lastIndex;
          break;
        }
      } else {
        depth += 1;
      }
    }

    const outerHtml = raw.slice(i, endPos);
    const innerHtml = endPos > gt + 1 ? raw.slice(gt + 1, endPos - (depth === 0 ? tagName.length + 3 : 0)) : '';

    if ((tagName === 'p' || tagName === 'div') && !/<(?:p|h[1-6]|div|ul|ol|table|blockquote|pre|figure)\b/i.test(innerHtml)) {
      const hasBrOrNewline = /<br\s*\/?>|\r|\n/i.test(innerHtml);
      if (hasBrOrNewline) {
        const splitLines = splitParagraphInnerLines(innerHtml);
        const containsSpecialBoundary = splitLines.some((lineHtml) => {
          const linePlain = cleanMarkdownDecorators(stripTagsToSingleLine(lineHtml)).text;
          return (
            SEPARATOR_LINE_RE.test(linePlain) ||
            SOLUTION_HEADER_RE.test(linePlain) ||
            Boolean(matchExplicitQuestionLine(linePlain, true))
          );
        });
        if (containsSpecialBoundary && splitLines.length > 1) {
          for (const lineHtml of splitLines) {
            const linePlain = stripTagsToSingleLine(lineHtml);
            if (SEPARATOR_LINE_RE.test(linePlain)) {
              topBlocks.push({ tag: 'hr', html: '<hr />', text: '' });
            } else {
              const { mdLevel, text: cleaned } = cleanMarkdownDecorators(linePlain);
              if (mdLevel >= 1 && mdLevel <= 6) {
                topBlocks.push({ tag: `h${mdLevel}`, html: `<h${mdLevel}>${escapeHtmlText(cleaned)}</h${mdLevel}>`, text: cleaned });
              } else {
                topBlocks.push({ tag: 'p', html: `<p>${lineHtml}</p>`, text: linePlain });
              }
            }
          }
          i = endPos;
          continue;
        }
      }
    }

    const text = stripTagsToSingleLine(outerHtml);
    if (tagName === 'p') {
      const { mdLevel, text: cleaned } = cleanMarkdownDecorators(text);
      if (mdLevel >= 1 && mdLevel <= 6) {
        topBlocks.push({ tag: `h${mdLevel}`, html: `<h${mdLevel}>${escapeHtmlText(cleaned)}</h${mdLevel}>`, text: cleaned });
        i = endPos;
        continue;
      }
    }
    topBlocks.push({ tag: tagName, html: outerHtml, text });
    i = endPos;
  }

  return topBlocks.filter((b) => b.tag === 'hr' || b.text.length > 0 || /<(?:img|svg|span\b[^>]*data-type=["']math["']|div\b[^>]*data-type=["']math["'])/i.test(b.html));
}

function isStrongOnlyBlock(block) {
  if (!block || (block.tag !== 'p' && block.tag !== 'div')) return false;
  const inner = block.html.replace(/^<[^>]+>/, '').replace(/<\/[^>]+>$/, '').trim();
  return /^(<(?:strong|b)\b[^>]*>)([\s\S]*?)<\/(?:strong|b)>$/i.test(inner);
}

/**
 * Tests whether clean single-line text represents an explicit Question heading.
 * Returns { questionNumber, headerLine, bodyRemainder } or null.
 */
function matchExplicitQuestionLine(cleanText, isFormattedHeading = false) {
  if (!cleanText || SOLUTION_HEADER_RE.test(cleanText)) return null;

  const { mdLevel, text } = cleanMarkdownDecorators(cleanText);
  if (!text || SOLUTION_HEADER_RE.test(text)) return null;

  const m = text.match(EXPLICIT_QUESTION_RE);
  if (!m) return null;

  const remainder = text.slice(m[0].length);
  if (!isFormattedHeading && !mdLevel && !VALID_POST_NUM_RE.test(remainder)) {
    return null;
  }

  // Avoid treating prose like "Question 1 asks us..." as a heading unless formatted as heading/strong
  if (!isFormattedHeading && !mdLevel && /^\s+[a-z]/.test(remainder)) {
    return null;
  }

  return {
    questionNumber: m[1],
    headerLine: text,
  };
}

function isSolutionBlock(block) {
  if (!block || !block.text) return null;
  const { mdLevel, text } = cleanMarkdownDecorators(block.text);
  if (block.tag === 'li') return null;

  if (SOLUTION_HEADER_RE.test(text)) {
    return { inlineBodyHtml: null, cleanText: text };
  }

  // Inline form like "Solution to Question 1: Step 1..." inside a single paragraph
  const inlineMatch = text.match(INLINE_SOLUTION_PREFIX_RE);
  if (inlineMatch && (mdLevel || isStrongOnlyBlock(block) || /^(?:solution|प्रश्न|प्र\.?|हल|उत्तर)/i.test(inlineMatch[1]))) {
    return { inlineBodyHtml: block.html, cleanText: inlineMatch[1] };
  }

  return null;
}

function isQuestionBlock(block, { allowNumericFallback = false } = {}) {
  if (!block || !block.text) return null;
  // Never split inside list items
  if (block.tag === 'li' || block.tag === 'ol' || block.tag === 'ul') return null;

  const isHeadingTag = /^h[1-6]$/.test(block.tag);
  const { mdLevel, text } = cleanMarkdownDecorators(block.text);
  const formatted = isHeadingTag || mdLevel > 0 || isStrongOnlyBlock(block);

  const explicit = matchExplicitQuestionLine(text, formatted);
  if (explicit) return explicit;

  if (allowNumericFallback && (block.tag === 'h2' || block.tag === 'h3')) {
    const numMatch = text.match(FALLBACK_NUMBERED_HEADING_RE);
    if (numMatch && !isSolutionBlock(block)) {
      return { questionNumber: numMatch[1], headerLine: text };
    }
  }

  return null;
}

/**
 * Normalizes a matched Question heading block into clean HTML (stripping raw Markdown `##` prefixes).
 */
function formatHeaderHtml(block, cleanHeaderText) {
  if (!block) return '';
  if (/^h[1-6]$/.test(block.tag)) return block.html;
  // If <p> had raw Markdown like "## Question 1 [6 Marks]", render clean <h3>
  if (/^#{1,6}\s+/.test(block.text.trim())) {
    return `<h3>${escapeHtmlText(cleanHeaderText)}</h3>`;
  }
  return block.html;
}

/**
 * Parses combined HTML / Markdown / plain-text Question Paper content into structured questions
 * without merging pre-question Document Titles into Question 1 or misclassifying solutions.
 */
export function parseQuestionPaperHtml(html) {
  if (!html || typeof html !== 'string' || !html.trim()) return [];

  const blocks = splitIntoBlocks(html);
  if (blocks.length === 0) {
    return [
      {
        questionNumber: '1',
        headerText: '',
        questionHtml: html.trim(),
        solutionHtml: '',
        inheritedCaseStudy: false,
      },
    ];
  }

  // First check whether any explicit Question headings exist; if not, check if multiple <h2>/<h3> numbered headings exist
  const hasExplicitQuestions = blocks.some((b) => Boolean(isQuestionBlock(b, { allowNumericFallback: false })));
  const numericHCount = !hasExplicitQuestions
    ? blocks.filter((b) => (b.tag === 'h2' || b.tag === 'h3') && FALLBACK_NUMBERED_HEADING_RE.test(b.text) && !isSolutionBlock(b)).length
    : 0;
  const allowNumericFallback = !hasExplicitQuestions && numericHCount >= 2;
  const hasAnyQuestionHeaders = hasExplicitQuestions || allowNumericFallback;

  if (!hasAnyQuestionHeaders) {
    const solIdx = blocks.findIndex((b) => Boolean(isSolutionBlock(b)));
    if (solIdx !== -1) {
      const qHtml = blocks.slice(0, solIdx).map((b) => b.html).join('');
      const solHtml = blocks.slice(solIdx).map((b) => b.html).join('');
      return [
        {
          questionNumber: '1',
          headerText: '',
          questionHtml: qHtml || html.trim(),
          solutionHtml: solHtml,
          inheritedCaseStudy: false,
        },
      ];
    }
    return [
      {
        questionNumber: '1',
        headerText: '',
        questionHtml: blocks.map((b) => b.html).join('') || html.trim(),
        solutionHtml: '',
        inheritedCaseStudy: false,
      },
    ];
  }

  const groups = [];
  let current = null;
  let inSolution = false;
  let activeSectionIsCaseStudy = false;

  for (const block of blocks) {
    // 1. Skip horizontal separator blocks (<hr />, ---, ***, ___) cleanly without breaking solution grouping
    if (block.tag === 'hr' || SEPARATOR_LINE_RE.test(block.text)) {
      continue;
    }

    // 2. Check Solution heading BEFORE Question heading ("Solution to Question 1" stays a solution!)
    if (current && isSolutionBlock(block)) {
      inSolution = true;
      current.solutionElements.push(block.html);
      continue;
    }

    // 3. Check Section headers (e.g. "SECTION E (Case Study)") between or before questions
    if (!current || inSolution || block.text.length <= 100) {
      const { text: cleanSec } = cleanMarkdownDecorators(block.text);
      if (SECTION_DIVIDER_RE.test(cleanSec) && !isQuestionBlock(block, { allowNumericFallback })) {
        activeSectionIsCaseStudy = CASE_STUDY_PATTERNS.some((p) => p.test(cleanSec));
        if (inSolution) inSolution = false;
        continue;
      }
    }

    // 4. Check Main Question Heading
    const qMatch = isQuestionBlock(block, { allowNumericFallback });
    if (qMatch) {
      if (current) groups.push(current);
      current = {
        questionNumber: qMatch.questionNumber || String(groups.length + 1),
        headerText: qMatch.headerLine,
        headerHtml: formatHeaderHtml(block, qMatch.headerLine),
        questionElements: [],
        solutionElements: [],
        inheritedCaseStudy: activeSectionIsCaseStudy,
      };
      inSolution = false;
      activeSectionIsCaseStudy = false;
      continue;
    }

    // 5. Blocks appearing BEFORE the first Main Question heading are Document Title / Preamble -> skip merging!
    if (!current) {
      if (CASE_STUDY_PATTERNS.some((p) => p.test(block.text))) {
        activeSectionIsCaseStudy = true;
      }
      continue;
    }

    if (inSolution) {
      current.solutionElements.push(block.html);
    } else {
      current.questionElements.push(block.html);
    }
  }

  if (current) groups.push(current);

  return groups.map((g, idx) => {
    const qBodyHtml = g.questionElements.join('');
    const qHtml = (g.headerHtml || '') + qBodyHtml;
    return {
      questionNumber: g.questionNumber || String(idx + 1),
      headerText: g.headerText || '',
      questionHtml: qHtml || g.headerHtml || '',
      questionBodyHtml: qBodyHtml,
      solutionHtml: g.solutionElements.join(''),
      inheritedCaseStudy: Boolean(g.inheritedCaseStudy),
    };
  });
}

/**
 * Parses combined rich-text HTML / Markdown / plain text into classified questions,
 * extracting marks per question heading and preserving ONLY explicit manual overrides.
 */
export function parseAndClassifyQuestions(html, existingOverrides = []) {
  if (!html || typeof html !== 'string' || !html.trim()) return [];

  const overridesMap = new Map();
  if (Array.isArray(existingOverrides)) {
    existingOverrides.forEach((o) => {
      if (o?.questionNumber && (o.confidence === 'manual' || o.manualMarks || o.manualType)) {
        overridesMap.set(String(o.questionNumber).trim().toLowerCase(), o);
      }
    });
  }

  const parsedGroups = parseQuestionPaperHtml(html);

  return parsedGroups.map((g, idx) => {
    const qNum = String(g.questionNumber || idx + 1).trim();
    const override = overridesMap.get(qNum.toLowerCase());

    const bodyPlain = questionHtmlToPlainText(g.questionBodyHtml ?? g.questionHtml);
    const questionFullPlain = questionHtmlToPlainText(g.questionHtml);

    const { marks: extractedMarks, confidence: marksConfidence } = resolveQuestionMarks(
      g.headerText,
      g.headerText ? bodyPlain : questionFullPlain,
    );

    const hasManualMarks =
      override &&
      typeof override.marks === 'number' &&
      !isNaN(override.marks) &&
      (override.manualMarks === true || (override.confidence === 'manual' && override.manualMarks !== false));

    const hasManualType =
      override &&
      Boolean(override.questionType) &&
      (override.manualType === true || (override.confidence === 'manual' && override.manualType !== false));

    const resolvedMarks = hasManualMarks ? override.marks : (extractedMarks ?? 2);
    const detectionSourceText = g.inheritedCaseStudy ? `Case Study ${questionFullPlain}` : questionFullPlain;
    const autoClassification = detectQuestionType(detectionSourceText, hasManualMarks ? resolvedMarks : extractedMarks);

    const finalType = hasManualType ? override.questionType : autoClassification.questionType;
    const isManual = Boolean(hasManualMarks || hasManualType);

    const needsReview = isManual
      ? Boolean(override.needsReview)
      : (autoClassification.needsReview || marksConfidence === 'none');

    return {
      questionNumber: qNum,
      marks: resolvedMarks,
      questionType: finalType,
      questionHtml: g.questionHtml,
      solutionHtml: g.solutionHtml,
      needsReview,
      confidence: isManual ? 'manual' : autoClassification.confidence,
      ...(hasManualMarks ? { manualMarks: true } : {}),
      ...(hasManualType ? { manualType: true } : {}),
    };
  });
}

/**
 * Summarizes detected questions into mutually exclusive counts that always sum to `total`.
 */
export function summarizeExtractedQuestions(items = []) {
  const counts = { total: 0, vsa: 0, short: 0, long: 0, case_study: 0 };
  if (!Array.isArray(items)) return counts;
  for (const item of items) {
    counts.total += 1;
    const key = getQuestionCategoryKey(item?.questionType, item?.marks);
    counts[key] += 1;
  }
  return counts;
}

/**
 * Parses and classifies a bilingual (`{ en, hi }`) or single-language question paper
 * into structured `extractedQuestions`, preserving per-question manual overrides.
 */
export function classifyBilingualQuestionPaper(contentInput, existingOverrides = [], docFallback = null) {
  const contentObj =
    typeof contentInput === 'string'
      ? { en: contentInput, hi: '' }
      : contentInput && typeof contentInput === 'object'
        ? contentInput
        : { en: '', hi: '' };

  const enHtml = typeof contentObj.en === 'string' ? contentObj.en : '';
  const hiHtml = typeof contentObj.hi === 'string' ? contentObj.hi : '';
  const primaryHtml = enHtml.trim() ? enHtml : hiHtml;
  if (!primaryHtml.trim()) return [];

  let primaryItems = parseAndClassifyQuestions(primaryHtml, existingOverrides);

  // For single-question legacy documents without header marks, respect explicit document metadata
  if (primaryItems.length === 1 && docFallback && typeof docFallback === 'object') {
    const item = primaryItems[0];
    const hasManual = item.manualMarks || item.manualType || item.confidence === 'manual';
    if (!hasManual) {
      const parsedHeaderMarks = resolveQuestionMarks(item.questionHtml, '').marks;
      const fallbackMarks =
        parsedHeaderMarks == null && typeof docFallback.marks === 'number' && !isNaN(docFallback.marks) && docFallback.marks > 0
          ? docFallback.marks
          : item.marks;
      const fallbackType =
        docFallback.questionType && getQuestionCategoryKey(docFallback.questionType, fallbackMarks) !== 'short'
          ? docFallback.questionType
          : docFallback.questionType === 'short' || docFallback.questionType === 'short_answer'
            ? docFallback.questionType
            : detectQuestionType(item.questionHtml, fallbackMarks).questionType;
      primaryItems = [{
        ...item,
        marks: fallbackMarks,
        questionType: fallbackType,
      }];
    }
  }

  if (enHtml.trim() && hiHtml.trim()) {
    const hiItems = parseQuestionPaperHtml(hiHtml);
    if (hiItems.length === primaryItems.length) {
      return primaryItems.map((item, idx) => ({
        ...item,
        questionHtml: { en: item.questionHtml, hi: hiItems[idx].questionHtml },
        solutionHtml:
          item.solutionHtml || hiItems[idx].solutionHtml
            ? { en: item.solutionHtml || '', hi: hiItems[idx].solutionHtml || '' }
            : '',
      }));
    }
  }
  return primaryItems;
}

/**
 * Resolves the effective list of classified questions for a stored document,
 * preserving manual overrides while repairing stale merged or misclassified non-manual items.
 */
export function getEffectiveExtractedQuestions(doc, localizedRawHtml = '') {
  const storedItems = Array.isArray(doc?.extractedQuestions) ? doc.extractedQuestions : [];
  const rawHtml =
    typeof localizedRawHtml === 'string' && localizedRawHtml.trim()
      ? localizedRawHtml
      : (typeof doc?.content === 'string'
        ? doc.content
        : (doc?.content?.en || doc?.content?.hi || doc?.text?.en || doc?.text?.hi || ''));

  const parsedItems = rawHtml && rawHtml.trim() ? parseAndClassifyQuestions(rawHtml, storedItems) : [];

  if (storedItems.length === 0) {
    return parsedItems.length > 1 ? parsedItems : [];
  }

  if (parsedItems.length > storedItems.length) {
    return parsedItems;
  }

  const hasManualOverride = storedItems.some(
    (item) => item?.confidence === 'manual' || item?.manualMarks || item?.manualType,
  );
  const singleStaleNonManual =
    !hasManualOverride &&
    storedItems.length === 1 &&
    parsedItems.length === 1 &&
    (parsedItems[0].marks !== storedItems[0].marks || parsedItems[0].questionType !== storedItems[0].questionType);

  if (singleStaleNonManual) {
    return parsedItems;
  }
  return storedItems;
}

/**
 * Filters question-paper documents by normalized question category, narrowing
 * multi-question papers to matching sub-questions instead of dropping the whole paper.
 */
export function filterExtractedQuestionsByType(questions = [], selectedType = 'all', getLocalizedRaw = null) {
  if (!Array.isArray(questions) || !questions.length) return [];
  if (!selectedType || selectedType === 'all') return questions;

  const targetKey = getQuestionCategoryKey(selectedType, null);
  const out = [];

  for (const q of questions) {
    const rawHtml = typeof getLocalizedRaw === 'function' ? getLocalizedRaw(q) : '';
    const effective = getEffectiveExtractedQuestions(q, rawHtml);

    if (effective.length > 0) {
      const matchingItems = effective.filter(
        (item) => getQuestionCategoryKey(item?.questionType, item?.marks) === targetKey,
      );
      if (matchingItems.length > 0) {
        out.push({ ...q, extractedQuestions: matchingItems });
      }
      continue;
    }

    if (getQuestionCategoryKey(q?.questionType, q?.marks) === targetKey) {
      out.push(q);
    }
  }
  return out;
}

/**
 * Counts individual question cards across single-question and multi-question papers.
 */
export function countQuestionItems(questions = [], getLocalizedRaw = null) {
  if (!Array.isArray(questions)) return 0;
  let total = 0;
  for (const q of questions) {
    const rawHtml = typeof getLocalizedRaw === 'function' ? getLocalizedRaw(q) : '';
    const effective = getEffectiveExtractedQuestions(q, rawHtml);
    total += effective.length > 0 ? effective.length : 1;
  }
  return total;
}

export const QUESTION_TYPES = [
  { value: 'all', label: { en: 'All Question Types', hi: 'सभी प्रश्न प्रकार' }, marksLabel: '' },
  { value: 'vsa', label: { en: 'Very Short Answer (VSA)', hi: 'अति लघु उत्तरीय (VSA)' }, marksLabel: '1–2 Marks' },
  { value: 'short', label: { en: 'Short Answer (SA)', hi: 'लघु उत्तरीय (SA)' }, marksLabel: '3 Marks' },
  { value: 'long', label: { en: 'Long Answer (LA)', hi: 'दीर्घ उत्तरीय (LA)' }, marksLabel: '4–6 Marks' },
  { value: 'case_study', label: { en: 'Case Study', hi: 'केस स्टडी' }, marksLabel: '4–5 Marks' },
];

/**
 * Returns human-readable label and badge classes matching the resolved question type.
 */
export function getQuestionTypeBadge(type, marks) {
  const key = getQuestionCategoryKey(type, marks);
  if (key === 'case_study') {
    return {
      label: 'Case Study',
      marksText: marks ? `${marks}M` : '4–5M',
      color: 'bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/20',
    };
  }
  if (key === 'vsa') {
    return {
      label: 'Very Short Answer (VSA)',
      marksText: marks ? `${marks}M` : '1–2M',
      color: 'bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/20',
    };
  }
  if (key === 'short') {
    return {
      label: 'Short Answer',
      marksText: marks ? `${marks}M` : '3M',
      color: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20',
    };
  }
  if (key === 'long') {
    return {
      label: 'Long Answer',
      marksText: marks ? `${marks}M` : '5–6M',
      color: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20',
    };
  }
  return {
    label: 'Important Question',
    marksText: marks ? `${marks}M` : '',
    color: 'bg-brand/10 text-brand border-brand/20',
  };
}
