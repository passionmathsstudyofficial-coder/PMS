/** Client-side ASCII slug helper matching server slugification rules. */
export function slugifyText(input, fallback = '') {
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

/** Normalize academic session labels so en-dash and hyphen compare identically. */
export function normalizeSessionValue(value, fallback = '2026-27') {
  const raw = String(value ?? '').trim().replace(/[–—]/g, '-');
  return raw || fallback;
}

/**
 * Generate a scoped chapter slug preview from title/number.
 * Always keeps a clean readable slug inside the target scope, adding
 * suffix disambiguation only when another sibling in the SAME scope already uses it.
 */
export function suggestScopedSlug({
  titleEn,
  number,
  fallbackPrefix = 'adhyay',
  siblings = [],
  excludeId = null,
}) {
  const base = slugifyText(titleEn) || (number ? `${fallbackPrefix}-${slugifyText(number, '1')}` : '');
  if (!base) return '';
  const used = new Set(
    siblings
      .filter((item) => !excludeId || String(item._id) !== String(excludeId))
      .map((item) => String(item.slug || '').trim().toLowerCase())
      .filter(Boolean)
  );
  if (!used.has(base)) return base;
  let counter = 2;
  while (used.has(`${base}-${counter}`)) counter += 1;
  return `${base}-${counter}`;
}
