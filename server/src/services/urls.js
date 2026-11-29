// Clean SEO URLs: /class-9/maths/adhyay-5/prashnavali-5-2/prashn-3
export const urls = {
  class: (c) => `/${c.slug}`,
  subject: (c, s) => `/${c.slug}/${s.slug}`,
  exercises: (c, s) => `/${c.slug}/${s.slug}/prashnavali`,
  notes: (c, s) => `/${c.slug}/${s.slug}/notes`,
  note: (c, s, n) => `/${c.slug}/${s.slug}/notes/${n.slug}`,
  resources: (c, s) => `/${c.slug}/${s.slug}/resources`,
  books: (c, s) => `/${c.slug}/${s.slug}/books`,
  importantQuestions: (c, s) => `/${c.slug}/${s.slug}/important-questions`,
  chapter: (c, s, ch) => {
    const volSlug = ch?.volume && typeof ch.volume === 'object' ? ch.volume.slug : null;
    const partSlug = ch?.part && typeof ch.part === 'object' ? ch.part.slug : null;
    const prefixSegments = [volSlug, partSlug].filter((seg, idx, arr) => Boolean(seg) && arr.indexOf(seg) === idx);
    const cSlug = c?.slug || c;
    const sSlug = s?.slug || s;
    const chSlug = ch?.slug || ch;
    if (prefixSegments.length) return `/${cSlug}/${sSlug}/${prefixSegments.join('/')}/${chSlug}`;
    return `/${cSlug}/${sSlug}/${chSlug}`;
  },
  chapterResources: (c, s, ch) => `${urls.chapter(c, s, ch)}/resources`,
  chapterBooks: (c, s, ch) => `${urls.chapter(c, s, ch)}/books`,
  topic: (c, s, ch, t) => `${urls.chapter(c, s, ch)}/topic/${t?.slug || t}`,
  exercise: (c, s, ch, e) => `${urls.chapter(c, s, ch)}/${e?.slug || e}`,
  question: (c, s, ch, e, q) => `${urls.exercise(c, s, ch, e)}/${q?.slug || q}`,
  page: (p) => `/${p.slug}`,
  studyMaterials: () => '/study-materials',
  studyMaterialCategory: (cat) => `/study-materials/${cat}`,
  studyMaterialCategoryClass: (cat, cls) => `/study-materials/${cat}/${cls?.slug || `class-${cls?.number || cls}`}`,
  referenceSolutions: () => '/reference-solutions',
  referenceBooks: () => '/reference-books',
  referenceBook: (b) => `/reference-solutions/${b?.slug || b}`,
  referenceBookClass: (b, cls) => `/reference-solutions/${b?.slug || b}/${cls?.slug || `class-${cls?.number || cls}`}`,
  referenceBookPart: (b, cls, p) => {
    const bSlug = b?.slug || b;
    const clsSlug = cls?.slug || `class-${cls?.number || cls}`;
    const volSlug = p?.kind !== 'volume' && p?.volume && typeof p.volume === 'object' ? p.volume.slug : null;
    const pSlug = p?.slug || p;
    if (volSlug && volSlug !== pSlug) {
      return `/reference-solutions/${bSlug}/${clsSlug}/${volSlug}/${pSlug}`;
    }
    return `/reference-solutions/${bSlug}/${clsSlug}/${pSlug}`;
  },
  referenceChapter: (b, cls, ch, p) => {
    const bSlug = b?.slug || b;
    const clsSlug = cls?.slug || `class-${cls?.number || cls}`;
    const volObj = (ch?.volume && typeof ch.volume === 'object')
      ? ch.volume
      : (p?.kind === 'volume' ? p : (p?.volume && typeof p.volume === 'object' ? p.volume : null));
    const partObj = (ch?.part && typeof ch.part === 'object')
      ? ch.part
      : (p?.kind !== 'volume' && p && typeof p === 'object' ? p : null);
    const volSlug = volObj?.slug || null;
    const partSlug = partObj?.slug || (typeof p === 'string' ? p : null);
    const prefixSegments = [volSlug, partSlug].filter((seg, idx, arr) => Boolean(seg) && arr.indexOf(seg) === idx);
    if (prefixSegments.length) {
      return `/reference-solutions/${bSlug}/${clsSlug}/${prefixSegments.join('/')}/${ch?.slug || ch}`;
    }
    return `/reference-solutions/${bSlug}/${clsSlug}/${ch?.slug || ch}`;
  },
  referenceExercise: (b, cls, ch, e, p) => `${urls.referenceChapter(b, cls, ch, p)}/${e?.slug || e}`,
};

