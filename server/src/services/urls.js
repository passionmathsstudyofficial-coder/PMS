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
    const prefix = volSlug || partSlug;
    const cSlug = c?.slug || c;
    const sSlug = s?.slug || s;
    const chSlug = ch?.slug || ch;
    if (prefix) return `/${cSlug}/${sSlug}/${prefix}/${chSlug}`;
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
  referenceBookPart: (b, cls, p) => `/reference-solutions/${b?.slug || b}/${cls?.slug || `class-${cls?.number || cls}`}/${p?.slug || p}`,
  referenceChapter: (b, cls, ch, p) => {
    const partSlug = p?.slug || (ch?.part && typeof ch.part === 'object' ? ch.part.slug : null) || (typeof p === 'string' ? p : null);
    if (partSlug) {
      return `/reference-solutions/${b?.slug || b}/${cls?.slug || `class-${cls?.number || cls}`}/${partSlug}/${ch?.slug || ch}`;
    }
    return `/reference-solutions/${b?.slug || b}/${cls?.slug || `class-${cls?.number || cls}`}/${ch?.slug || ch}`;
  },
  referenceExercise: (b, cls, ch, e, p) => {
    const partSlug = p?.slug || (ch?.part && typeof ch.part === 'object' ? ch.part.slug : null) || (typeof p === 'string' ? p : null);
    if (partSlug) {
      return `/reference-solutions/${b?.slug || b}/${cls?.slug || `class-${cls?.number || cls}`}/${partSlug}/${ch?.slug || ch}/${e?.slug || e}`;
    }
    return `/reference-solutions/${b?.slug || b}/${cls?.slug || `class-${cls?.number || cls}`}/${ch?.slug || ch}/${e?.slug || e}`;
  },
};

