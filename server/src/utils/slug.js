// Slugs are ASCII (SEO-friendly transliterated keywords are typed by the admin when needed).
export function slugify(input, fallback = 'item') {
  const slug = String(input ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\./g, '-')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 120);
  return slug || fallback;
}

/** Normalize academic session strings so en-dash/em-dash match ASCII hyphen (e.g. "2026–27" -> "2026-27"). */
export function normalizeSession(value, fallback = '2026-27') {
  const raw = String(value ?? '').trim().replace(/[–—]/g, '-');
  return raw || fallback;
}

/** Normalize optional reference IDs (empty string, 'none', 'null' -> null). */
export function normalizeRefId(value) {
  if (value === undefined || value === null || value === '' || value === 'none' || value === 'null') {
    return null;
  }
  if (typeof value === 'object' && value._id) return value._id;
  return value;
}

// Segments under /:class/:subject/ that can never be used as a chapter slug.
export const RESERVED_SUBJECT_SEGMENTS = new Set([
  'notes',
  'important-questions',
  'prashnavali',
  'adhyay',
  'search',
]);

// Root segments that are also reserved under /:class/:subject/ and reference book class paths.
export const RESERVED_CONTENT_SEGMENTS = new Set([
  ...RESERVED_SUBJECT_SEGMENTS,
  'resources',
  'books',
  'topic',
]);

export function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
