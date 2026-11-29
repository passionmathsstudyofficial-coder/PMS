import mongoose from 'mongoose';
import { ApiError } from '../middleware/error.js';
import {
  RESERVED_CONTENT_SEGMENTS,
  normalizeRefId,
  normalizeSession,
  slugify,
} from '../utils/slug.js';

const OPTIONAL_REF_FIELDS = [
  'book',
  'volume',
  'part',
  'chapter',
  'topic',
  'studyClass',
  'studyChapter',
  'studyTopic',
  'questionCategory',
  'questionSet',
];

const SESSION_MODELS = new Set([
  'BookPart',
  'Chapter',
  'Exercise',
  'Question',
  'Note',
  'ImportantQuestion',
  'Resource',
]);

/**
 * Normalize optional ObjectId references ('' / 'none' / 'null' / undefined -> null)
 * and academicSession strings across content models before Mongoose validation runs.
 */
export function normalizeScopedFields(doc) {
  const modelName = doc?.constructor?.modelName;
  for (const field of OPTIONAL_REF_FIELDS) {
    if (!doc.schema?.path(field)) continue;
    const raw = doc.get(field);
    if (raw === '' || raw === 'none' || raw === 'null' || raw === undefined) {
      doc.set(field, null);
    }
  }
  if (modelName === 'BookPart' && doc.kind === 'volume') {
    doc.volume = null;
  }
  if (doc.schema?.path('academicSession') && SESSION_MODELS.has(modelName)) {
    doc.academicSession = normalizeSession(doc.academicSession);
  }
}

async function getNcertBookIds() {
  const books = await mongoose.model('Book').find({ category: 'ncert' }).select('_id').lean();
  return books.map((b) => b._id);
}

async function resolveBookContext(bookId) {
  if (!bookId) {
    return { book: null, isNcert: true, label: 'NCERT Mathematics' };
  }
  const book = await mongoose.model('Book').findById(bookId).select('title slug category class availableClasses').lean();
  if (!book) {
    throw new ApiError(400, 'Selected book does not exist. Refresh and choose an existing book.');
  }
  const isNcert = book.category === 'ncert';
  return {
    book,
    isNcert,
    label: book.title?.en || book.title?.hi || book.slug || 'Reference Book',
  };
}

async function assertBookSupportsClass(bookCtx, classId) {
  if (!bookCtx?.book || !classId) return null;
  const cls = await mongoose.model('Class').findById(classId).select('number name slug subjects').lean();
  if (!cls) {
    throw new ApiError(400, 'Selected class does not exist. Create or select an existing class.');
  }
  const BookClass = mongoose.model('BookClass');
  const memberships = await BookClass.exists({ book: bookCtx.book._id });
  const hasMembership = memberships && (await BookClass.exists({ book: bookCtx.book._id, class: cls._id }));
  const allowedByBook = bookCtx.book.availableClasses?.length
    ? bookCtx.book.availableClasses.includes(cls.number)
    : !bookCtx.book.class || String(bookCtx.book.class) === String(cls._id);
  if (memberships ? !hasMembership : !allowedByBook) {
    throw new ApiError(400, 'Selected book is not configured for this class. Choose the correct book or update its supported classes.');
  }
  return cls;
}

/** Generate a unique slug within `scopeQuery`, trying readable suffixes first before numeric/id fallbacks. */
export async function findAvailableSlug(Model, scopeQuery, baseSlug, excludeId, hints = []) {
  const cleanBase = slugify(baseSlug, 'item');
  const candidates = [cleanBase];
  for (const hint of hints) {
    const cleanHint = slugify(hint, '');
    if (cleanHint) candidates.push(`${cleanBase.slice(0, 118 - cleanHint.length)}-${cleanHint}`);
  }
  const exclude = excludeId ? { _id: { $ne: excludeId } } : {};
  for (const candidate of candidates) {
    if (!(await Model.exists({ ...exclude, ...scopeQuery, slug: candidate }))) {
      return candidate;
    }
  }
  for (let i = 2; i <= 50; i++) {
    const candidate = `${cleanBase.slice(0, 114)}-${i}`;
    if (!(await Model.exists({ ...exclude, ...scopeQuery, slug: candidate }))) {
      return candidate;
    }
  }
  const suffix = excludeId ? String(excludeId).slice(-6) : Math.random().toString(36).slice(-6);
  return `${cleanBase.slice(0, 112)}-${suffix}`;
}

/**
 * Prepare and auto-derive parent fields + disambiguate non-explicit slugs where appropriate
 * BEFORE `doc.validate()` runs. Also safe to call directly before `.save()`.
 */
export async function prepareScopedRecord(doc, { explicitSlug = false } = {}) {
  normalizeScopedFields(doc);
  const modelName = doc?.constructor?.modelName;

  if (modelName === 'Class') {
    if (!doc.slug && doc.number !== undefined) {
      doc.slug = slugify(`class-${doc.number}`, 'class');
    }
    return;
  }

  if (modelName === 'Book') {
    if ((doc.isNew && !explicitSlug) || !doc.slug) {
      const rawBase = doc.slug || doc.title?.en || doc.title?.hi || doc.author || 'book';
      const base = slugify(rawBase, 'book');
      doc.slug = await findAvailableSlug(mongoose.model('Book'), {}, base, doc._id);
    }
    return;
  }

  if (modelName === 'BookClass') {
    if (!doc.slug && doc.class) {
      const cls = await mongoose.model('Class').findById(doc.class).select('slug number').lean();
      if (cls) doc.slug = slugify(cls.slug || `class-${cls.number}`, 'class');
    }
    return;
  }

  if (modelName === 'BookPart') {
    if (!doc.title?.en && !doc.title?.hi) {
      const isVolume = doc.kind === 'volume';
      doc.title = isVolume
        ? { en: `Volume ${doc.number}`, hi: `वॉल्यूम ${doc.number}` }
        : { en: `Part ${doc.number}`, hi: `भाग ${doc.number}` };
    }
    return;
  }

  if (modelName === 'Chapter') {
    if (doc.part) {
      const partDoc = await mongoose.model('BookPart').findById(doc.part).select('kind book class volume academicSession').lean();
      if (partDoc) {
        if (doc.book === null && partDoc.book) doc.book = partDoc.book;
        if (!doc.class && partDoc.class) doc.class = partDoc.class;
        if (!doc.volume && partDoc.volume) doc.volume = partDoc.volume;
      }
    }
    if (doc.volume) {
      const volDoc = await mongoose.model('BookPart').findById(doc.volume).select('kind book class academicSession').lean();
      if (volDoc) {
        if (doc.book === null && volDoc.book) doc.book = volDoc.book;
        if (!doc.class && volDoc.class) doc.class = volDoc.class;
      }
    }
    if (!doc.subject && doc.class) {
      const cls = await mongoose.model('Class').findById(doc.class).select('subjects').lean();
      if (cls?.subjects?.length) doc.subject = cls.subjects[0];
      else {
        const defaultSub = await mongoose.model('Subject').findOne().select('_id').lean();
        if (defaultSub) doc.subject = defaultSub._id;
      }
    }
    if (!doc.subject && doc.book) {
      const bookDoc = await mongoose.model('Book').findById(doc.book).select('subject class').lean();
      if (bookDoc?.subject) doc.subject = bookDoc.subject;
      if (!doc.class && bookDoc?.class) doc.class = bookDoc.class;
    }
    if (!explicitSlug && !doc.slug && doc.number !== undefined) {
      doc.slug = slugify(`adhyay-${doc.number}`, `adhyay-${doc.number}`);
    }
    return;
  }

  if (modelName === 'Exercise') {
    if (doc.number !== undefined) doc.number = String(doc.number).trim();
    if (doc.chapter) {
      const ch = await mongoose.model('Chapter').findById(doc.chapter).select('class subject book academicSession').lean();
      if (ch) {
        if (doc.book && String(doc.book) !== String(ch.book || '')) {
          throw new ApiError(400, 'Selected book does not match the book that owns this chapter.');
        }
        doc.class = ch.class;
        doc.subject = ch.subject;
        doc.book = ch.book ?? null;
        doc.academicSession = normalizeSession(ch.academicSession || doc.academicSession);
      }
    }
    return;
  }

  if (modelName === 'Question') {
    if (doc.number !== undefined) doc.number = String(doc.number).trim();
    if (doc.exercise) {
      const ex = await mongoose.model('Exercise').findById(doc.exercise).select('chapter class subject book academicSession').lean();
      if (ex) {
        const ch = ex.chapter ? await mongoose.model('Chapter').findById(ex.chapter).select('book academicSession').lean() : null;
        const ownerBook = ch?.book ?? ex.book ?? null;
        if (doc.book && ownerBook && String(doc.book) !== String(ownerBook)) {
          throw new ApiError(400, 'Selected book does not match the book that owns this chapter.');
        }
        if (doc.book && !ownerBook) {
          throw new ApiError(400, 'Selected book does not match the book that owns this chapter.');
        }
        doc.exercise = ex._id;
        doc.chapter = ex.chapter;
        doc.class = ex.class;
        doc.subject = ex.subject;
        doc.book = ownerBook;
        doc.academicSession = normalizeSession(ch?.academicSession || ex.academicSession || doc.academicSession);
      }
    }
    return;
  }

  if (modelName === 'Topic') {
    if (doc.chapter) {
      const ch = await mongoose.model('Chapter').findById(doc.chapter).select('class subject book').lean();
      if (ch) {
        if (doc.book && String(doc.book) !== String(ch.book || '')) {
          throw new ApiError(400, 'Selected book does not match the book that owns this chapter.');
        }
        doc.class = ch.class;
        doc.subject = ch.subject;
        doc.book = ch.book ?? null;
      }
    }
    return;
  }

  if (modelName === 'Note') {
    if (doc.studyClass) return;
    if (doc.topic && !doc.chapter) {
      const tDoc = await mongoose.model('Topic').findById(doc.topic).select('chapter class subject book').lean();
      if (tDoc) {
        doc.chapter = tDoc.chapter;
        if (!doc.class) doc.class = tDoc.class;
        if (!doc.subject) doc.subject = tDoc.subject;
        if (doc.book === null && tDoc.book) doc.book = tDoc.book;
      }
    }
    let ch = null;
    if (doc.chapter) {
      ch = await mongoose.model('Chapter').findById(doc.chapter).select('number class subject book academicSession').lean();
      if (ch) {
        if (!doc.class) doc.class = ch.class;
        if (!doc.subject) doc.subject = ch.subject;
        if (doc.book === null && ch.book) doc.book = ch.book;
        if (!doc.academicSession) doc.academicSession = normalizeSession(ch.academicSession);
      }
    }
    if (!doc.subject && doc.class) {
      const cls = await mongoose.model('Class').findById(doc.class).select('subjects').lean();
      if (cls?.subjects?.length) doc.subject = cls.subjects[0];
      else {
        const defaultSub = await mongoose.model('Subject').findOne().select('_id').lean();
        if (defaultSub) doc.subject = defaultSub._id;
      }
    }
    if (((doc.isNew && !explicitSlug) || !doc.slug) && (doc.title?.en || doc.title?.hi)) {
      const baseSlug = slugify(doc.title?.en || doc.title?.hi, 'note');
      const bookDoc = doc.book ? await mongoose.model('Book').findById(doc.book).select('slug').lean() : null;
      const hints = [
        ch?.number !== undefined ? `ch-${ch.number}` : '',
        bookDoc?.slug || '',
      ];
      doc.slug = await findAvailableSlug(
        mongoose.model('Note'),
        { studyClass: null, class: doc.class, subject: doc.subject, book: doc.book ?? null, academicSession: doc.academicSession },
        baseSlug,
        doc._id,
        hints,
      );
    }
    return;
  }

  if (modelName === 'ImportantQuestion') {
    if (doc.studyClass) return;
    if (doc.topic && !doc.chapter) {
      const tDoc = await mongoose.model('Topic').findById(doc.topic).select('chapter class subject book').lean();
      if (tDoc) {
        doc.chapter = tDoc.chapter;
        if (!doc.class) doc.class = tDoc.class;
        if (!doc.subject) doc.subject = tDoc.subject;
        if (doc.book === null && tDoc.book) doc.book = tDoc.book;
      }
    }
    let ch = null;
    if (doc.chapter) {
      ch = await mongoose.model('Chapter').findById(doc.chapter).select('number class subject book academicSession').lean();
      if (ch) {
        if (!doc.class) doc.class = ch.class;
        if (!doc.subject) doc.subject = ch.subject;
        if (doc.book === null && ch.book) doc.book = ch.book;
        if (!doc.academicSession) doc.academicSession = normalizeSession(ch.academicSession);
      }
    }
    if (!doc.subject && doc.class) {
      const cls = await mongoose.model('Class').findById(doc.class).select('subjects').lean();
      if (cls?.subjects?.length) doc.subject = cls.subjects[0];
      else {
        const defaultSub = await mongoose.model('Subject').findOne().select('_id').lean();
        if (defaultSub) doc.subject = defaultSub._id;
      }
    }
    if (((doc.isNew && !explicitSlug) || !doc.slug) && (doc.title?.en || doc.title?.hi || doc.content?.en || doc.text?.en)) {
      const rawTitle = doc.title?.en || doc.title?.hi || doc.content?.en || doc.text?.en || '';
      const baseSlug = slugify(String(rawTitle).replace(/<[^>]+>/g, '').slice(0, 60), 'important-question');
      const bookDoc = doc.book ? await mongoose.model('Book').findById(doc.book).select('slug').lean() : null;
      const hints = [
        ch?.number !== undefined ? `ch-${ch.number}` : '',
        doc.year ? String(doc.year) : '',
        doc.paperSet || '',
        bookDoc?.slug || '',
      ];
      doc.slug = await findAvailableSlug(
        mongoose.model('ImportantQuestion'),
        {
          studyClass: null,
          class: doc.class,
          subject: doc.subject,
          book: doc.book ?? null,
          chapter: doc.chapter ?? null,
          topic: doc.topic ?? null,
          category: doc.category || 'vvi',
          academicSession: doc.academicSession,
        },
        baseSlug,
        doc._id,
        hints,
      );
    }
  }
}

/**
 * Validate parent hierarchy integrity and scoped duplicate rules across all content entities.
 * Rejects invalid/cross-parent references (400) and genuine same-scope duplicates (409),
 * while allowing repeated numbers/titles/slugs in separate parent scopes.
 */
export async function validateEntityScope(doc, { explicitSlug = false } = {}) {
  normalizeScopedFields(doc);
  const modelName = doc?.constructor?.modelName;
  const excludeSelf = doc._id ? { _id: { $ne: doc._id } } : {};

  if (modelName === 'Class') {
    const ClassLevel = mongoose.model('Class');
    if (await ClassLevel.exists({ ...excludeSelf, number: doc.number })) {
      throw new ApiError(409, `Class ${doc.number} already exists.`);
    }
    if (await ClassLevel.exists({ ...excludeSelf, slug: doc.slug })) {
      throw new ApiError(409, `Class URL slug "${doc.slug}" already exists.`);
    }
    return;
  }

  if (modelName === 'Book') {
    const Book = mongoose.model('Book');
    if (await Book.exists({ ...excludeSelf, slug: doc.slug })) {
      throw new ApiError(409, `A reference book with URL slug "${doc.slug}" already exists.`);
    }
    return;
  }

  if (modelName === 'BookClass') {
    const Book = mongoose.model('Book');
    const ClassLevel = mongoose.model('Class');
    const BookClass = mongoose.model('BookClass');
    const [book, cls] = await Promise.all([
      Book.findById(doc.book).select('title slug').lean(),
      ClassLevel.findById(doc.class).select('number name slug').lean(),
    ]);
    if (!book) throw new ApiError(400, 'Selected book does not exist.');
    if (!cls) throw new ApiError(400, 'Selected class does not exist.');
    const bookTitle = book.title?.en || book.slug;
    if (await BookClass.exists({ ...excludeSelf, book: book._id, class: cls._id })) {
      throw new ApiError(409, `Class ${cls.number} is already assigned to "${bookTitle}".`);
    }
    if (await BookClass.exists({ ...excludeSelf, book: book._id, slug: doc.slug })) {
      throw new ApiError(409, `Class URL slug "${doc.slug}" already exists in "${bookTitle}".`);
    }
    return;
  }

  if (modelName === 'BookPart') {
    const BookPart = mongoose.model('BookPart');
    const ClassLevel = mongoose.model('Class');
    const cls = await ClassLevel.findById(doc.class).select('number').lean();
    if (!cls) throw new ApiError(400, 'Selected class does not exist.');
    const bookCtx = await resolveBookContext(doc.book);
    if (bookCtx.book) await assertBookSupportsClass(bookCtx, cls._id);

    if (RESERVED_CONTENT_SEGMENTS.has(doc.slug)) {
      throw new ApiError(400, `Slug "${doc.slug}" is reserved and cannot be used for a ${doc.kind}.`);
    }

    const session = normalizeSession(doc.academicSession);
    const scopeBase = {
      book: doc.book ?? null,
      class: doc.class,
      academicSession: session,
    };

    if (doc.kind === 'volume') {
      if (await BookPart.exists({ ...excludeSelf, ...scopeBase, kind: 'volume', number: doc.number })) {
        throw new ApiError(409, `Volume ${doc.number} already exists for ${bookCtx.label} Class ${cls.number} (${session}).`);
      }
      if (await BookPart.exists({
        ...excludeSelf,
        ...scopeBase,
        slug: doc.slug,
        $or: [{ kind: 'volume' }, { volume: null }],
      })) {
        throw new ApiError(409, `URL slug "${doc.slug}" is already used in ${bookCtx.label} Class ${cls.number} (${session}).`);
      }
      if (await mongoose.model('Chapter').exists({
        ...scopeBase,
        volume: null,
        part: null,
        slug: doc.slug,
      })) {
        throw new ApiError(409, `URL slug "${doc.slug}" conflicts with a standalone chapter in ${bookCtx.label} Class ${cls.number}.`);
      }
      return;
    }

    // kind === 'part'
    let parentVol = null;
    if (doc.volume) {
      parentVol = await BookPart.findById(doc.volume).select('kind book class academicSession number title').lean();
      if (!parentVol || parentVol.kind !== 'volume') {
        throw new ApiError(400, 'Selected parent volume does not exist or is invalid.');
      }
      if (String(parentVol.book || '') !== String(doc.book || '')) {
        throw new ApiError(400, 'Selected parent volume belongs to a different book.');
      }
      if (String(parentVol.class) !== String(doc.class)) {
        throw new ApiError(400, 'Selected parent volume belongs to a different class.');
      }
      if (normalizeSession(parentVol.academicSession) !== session) {
        throw new ApiError(400, 'Selected parent volume belongs to a different academic session.');
      }
    }

    const volLabel = parentVol ? `Volume ${parentVol.number}` : 'Standalone Parts';
    const partScope = {
      ...scopeBase,
      volume: doc.volume ?? null,
    };
    const kindPartFilter = { $or: [{ kind: 'part' }, { kind: null }, { kind: { $exists: false } }] };

    if (await BookPart.exists({ ...excludeSelf, ...partScope, ...kindPartFilter, number: doc.number })) {
      throw new ApiError(409, `Part ${doc.number} already exists in ${volLabel} (${bookCtx.label}, Class ${cls.number}, ${session}).`);
    }

    const slugConflictQuery = doc.volume
      ? { ...excludeSelf, ...partScope, ...kindPartFilter, slug: doc.slug }
      : { ...excludeSelf, ...scopeBase, volume: null, slug: doc.slug };
    if (await BookPart.exists(slugConflictQuery)) {
      throw new ApiError(409, `Part URL slug "${doc.slug}" already exists in ${volLabel} (${bookCtx.label}, Class ${cls.number}).`);
    }
    if (!doc.volume && await mongoose.model('Chapter').exists({ ...scopeBase, volume: null, part: null, slug: doc.slug })) {
      throw new ApiError(409, `Part URL slug "${doc.slug}" conflicts with a standalone chapter in Class ${cls.number}.`);
    }

    // If editing a Part and moving it to another Volume, verify child chapters do not collide in target Volume
    if (!doc.isNew && doc.isModified?.('volume')) {
      const childChapters = await mongoose.model('Chapter').find({ part: doc._id }).select('_id number slug subject book class academicSession').lean();
      for (const child of childChapters) {
        const collision = await mongoose.model('Chapter').exists({
          _id: { $ne: child._id },
          class: child.class,
          subject: child.subject,
          book: child.book ?? null,
          volume: doc.volume ?? null,
          part: doc._id,
          academicSession: normalizeSession(child.academicSession),
          $or: [{ number: child.number }, { slug: child.slug }],
        });
        if (collision) {
          throw new ApiError(409, `Cannot move Part ${doc.number}: Chapter ${child.number} collides with an existing chapter in the target volume.`);
        }
      }
    }
    return;
  }

  if (modelName === 'Chapter') {
    const Chapter = mongoose.model('Chapter');
    const BookPart = mongoose.model('BookPart');
    const ClassLevel = mongoose.model('Class');

    const cls = await ClassLevel.findById(doc.class).select('number').lean();
    if (!cls) throw new ApiError(400, 'Selected class does not exist.');
    const sub = await mongoose.model('Subject').findById(doc.subject).select('_id name slug').lean();
    if (!sub) throw new ApiError(400, 'Selected subject does not exist.');

    const bookCtx = await resolveBookContext(doc.book);
    if (bookCtx.book) await assertBookSupportsClass(bookCtx, cls._id);

    const session = normalizeSession(doc.academicSession);

    if (doc.part) {
      const partDoc = await BookPart.findById(doc.part).select('kind book class volume academicSession number title').lean();
      if (!partDoc || (partDoc.kind && partDoc.kind !== 'part')) {
        throw new ApiError(400, 'Selected part does not exist or is invalid.');
      }
      if (String(partDoc.book || '') !== String(doc.book || '')) {
        throw new ApiError(400, 'Selected part belongs to a different book.');
      }
      if (String(partDoc.class) !== String(doc.class)) {
        throw new ApiError(400, 'Selected part belongs to a different class.');
      }
      if (normalizeSession(partDoc.academicSession) !== session) {
        throw new ApiError(400, 'Selected part belongs to a different academic session.');
      }
      if (partDoc.volume) {
        if (!doc.volume) {
          doc.volume = partDoc.volume;
        } else if (String(doc.volume) !== String(partDoc.volume)) {
          throw new ApiError(400, 'Selected part belongs to a different volume.');
        }
      }
    }

    if (doc.volume) {
      const volDoc = await BookPart.findById(doc.volume).select('kind book class academicSession number title').lean();
      if (!volDoc || volDoc.kind !== 'volume') {
        throw new ApiError(400, 'Selected volume does not exist or is invalid.');
      }
      if (String(volDoc.book || '') !== String(doc.book || '')) {
        throw new ApiError(400, 'Selected volume belongs to a different book.');
      }
      if (String(volDoc.class) !== String(doc.class)) {
        throw new ApiError(400, 'Selected volume belongs to a different class.');
      }
      if (normalizeSession(volDoc.academicSession) !== session) {
        throw new ApiError(400, 'Selected volume belongs to a different academic session.');
      }
    }

    const bookMatch = bookCtx.isNcert
      ? { book: { $in: [null, ...(await getNcertBookIds())] } }
      : { book: bookCtx.book._id };

    const scopedMatch = {
      ...excludeSelf,
      ...bookMatch,
      class: doc.class,
      subject: doc.subject,
      volume: doc.volume ?? null,
      part: doc.part ?? null,
      academicSession: session,
    };

    const scopeParts = [bookCtx.label, `Class ${cls.number}`];
    if (doc.volume) {
      const vol = await BookPart.findById(doc.volume).select('number').lean();
      if (vol) scopeParts.push(`Volume ${vol.number}`);
    }
    if (doc.part) {
      const prt = await BookPart.findById(doc.part).select('number').lean();
      if (prt) scopeParts.push(`Part ${prt.number}`);
    }
    const scopeLabel = scopeParts.join(' → ');

    if (await Chapter.exists({ ...scopedMatch, number: doc.number })) {
      throw new ApiError(409, `Chapter ${doc.number} already exists in ${scopeLabel} (${session}).`);
    }

    if (!explicitSlug && await Chapter.exists({ ...scopedMatch, slug: doc.slug })) {
      doc.slug = await findAvailableSlug(Chapter, { ...bookMatch, class: doc.class, subject: doc.subject, volume: doc.volume ?? null, part: doc.part ?? null, academicSession: session }, doc.slug, doc._id, [`ch-${doc.number}`]);
    } else if (await Chapter.exists({ ...scopedMatch, slug: doc.slug })) {
      throw new ApiError(409, `Chapter URL slug "${doc.slug}" already exists in ${scopeLabel} (${session}). Choose a unique slug or edit the existing chapter.`);
    }

    // A root-level standalone chapter (no volume and no part) cannot reuse a BookPart slug in the same class/book/session
    if (!doc.volume && !doc.part) {
      const partConflict = await BookPart.exists({
        book: doc.book ?? null,
        class: doc.class,
        academicSession: session,
        slug: doc.slug,
      });
      if (partConflict) {
        throw new ApiError(409, `Chapter slug "${doc.slug}" conflicts with an existing Volume/Part URL in ${scopeLabel}.`);
      }
    }
    return;
  }

  if (modelName === 'Exercise') {
    const Exercise = mongoose.model('Exercise');
    const chapter = await mongoose.model('Chapter').findById(doc.chapter).select('number class subject book academicSession').lean();
    if (!chapter) {
      throw new ApiError(400, 'Selected chapter does not exist.');
    }
    // Guarantee strict parent alignment
    doc.class = chapter.class;
    doc.subject = chapter.subject;
    doc.book = chapter.book ?? null;
    doc.academicSession = normalizeSession(chapter.academicSession || doc.academicSession);

    if (await Exercise.exists({ ...excludeSelf, chapter: chapter._id, number: doc.number })) {
      throw new ApiError(409, `Exercise ${doc.number} already exists in Chapter ${chapter.number}.`);
    }
    if (await Exercise.exists({ ...excludeSelf, chapter: chapter._id, slug: doc.slug })) {
      throw new ApiError(409, `Exercise URL slug "${doc.slug}" already exists in Chapter ${chapter.number}.`);
    }
    return;
  }

  if (modelName === 'Question') {
    const Question = mongoose.model('Question');
    const exercise = await mongoose.model('Exercise').findById(doc.exercise).select('number chapter class subject book academicSession').lean();
    if (!exercise) {
      throw new ApiError(400, 'Selected exercise does not exist.');
    }
    const chapter = await mongoose.model('Chapter').findById(exercise.chapter).select('number class subject book academicSession').lean();
    doc.chapter = exercise.chapter;
    doc.class = chapter?.class || exercise.class;
    doc.subject = chapter?.subject || exercise.subject;
    doc.book = chapter?.book ?? exercise.book ?? null;
    doc.academicSession = normalizeSession(chapter?.academicSession || exercise.academicSession || doc.academicSession);

    if (doc.topic) {
      const topic = await mongoose.model('Topic').findById(doc.topic).select('chapter').lean();
      if (!topic) throw new ApiError(400, 'Selected topic does not exist.');
      if (String(topic.chapter) !== String(exercise.chapter)) {
        throw new ApiError(400, 'Selected topic belongs to a different chapter than the exercise.');
      }
    }

    if (await Question.exists({ ...excludeSelf, exercise: exercise._id, number: doc.number })) {
      throw new ApiError(409, `Question ${doc.number} already exists in Exercise ${exercise.number}.`);
    }
    if (await Question.exists({ ...excludeSelf, exercise: exercise._id, slug: doc.slug })) {
      throw new ApiError(409, `Question URL slug "${doc.slug}" already exists in Exercise ${exercise.number}.`);
    }
    return;
  }

  if (modelName === 'Topic') {
    const Topic = mongoose.model('Topic');
    const chapter = await mongoose.model('Chapter').findById(doc.chapter).select('number class subject book').lean();
    if (!chapter) {
      throw new ApiError(400, 'Selected chapter does not exist.');
    }
    doc.class = chapter.class;
    doc.subject = chapter.subject;
    doc.book = chapter.book ?? null;

    if (doc.number !== undefined && await Topic.exists({ ...excludeSelf, chapter: chapter._id, number: doc.number })) {
      throw new ApiError(409, `Topic #${doc.number} already exists in Chapter ${chapter.number}.`);
    }
    if (await Topic.exists({ ...excludeSelf, chapter: chapter._id, slug: doc.slug })) {
      throw new ApiError(409, `Topic slug "${doc.slug}" already exists in Chapter ${chapter.number}.`);
    }
    return;
  }

  if (modelName === 'Note') {
    const Note = mongoose.model('Note');
    if (doc.studyClass) {
      if (await Note.exists({
        ...excludeSelf,
        studyClass: doc.studyClass,
        studyChapter: doc.studyChapter ?? null,
        studyTopic: doc.studyTopic ?? null,
        slug: doc.slug,
      })) {
        throw new ApiError(409, `A note with slug "${doc.slug}" already exists in this section.`);
      }
      return;
    }

    const session = normalizeSession(doc.academicSession);
    if (doc.topic) {
      const topic = await mongoose.model('Topic').findById(doc.topic).select('chapter class subject book').lean();
      if (!topic) throw new ApiError(400, 'Selected topic does not exist.');
      if (doc.chapter && String(doc.chapter) !== String(topic.chapter)) {
        throw new ApiError(400, 'Selected topic belongs to a different chapter.');
      }
      doc.chapter = topic.chapter;
    }
    if (doc.chapter) {
      const ch = await mongoose.model('Chapter').findById(doc.chapter).select('number class subject book academicSession').lean();
      if (!ch) throw new ApiError(400, 'Selected chapter does not exist.');
      if (doc.class && String(doc.class) !== String(ch.class)) throw new ApiError(400, 'Selected chapter belongs to a different class.');
      if (doc.subject && String(doc.subject) !== String(ch.subject)) throw new ApiError(400, 'Selected chapter belongs to a different subject.');
      if (doc.book && ch.book && String(doc.book) !== String(ch.book)) throw new ApiError(400, 'Selected book does not match the chapter owner.');
      doc.class = ch.class;
      doc.subject = ch.subject;
      if (ch.book) doc.book = ch.book;
    }
    if (doc.book) await assertBookSupportsClass(await resolveBookContext(doc.book), doc.class);

    const noteScope = {
      ...excludeSelf,
      studyClass: null,
      class: doc.class,
      subject: doc.subject,
      book: doc.book ?? null,
      chapter: doc.chapter ?? null,
      topic: doc.topic ?? null,
      academicSession: session,
      slug: doc.slug,
    };
    if (await Note.exists(noteScope)) {
      throw new ApiError(409, `A note with slug "${doc.slug}" already exists in this chapter/scope.`);
    }
    return;
  }

  if (modelName === 'ImportantQuestion') {
    const ImportantQuestion = mongoose.model('ImportantQuestion');
    if (doc.studyClass) {
      if (await ImportantQuestion.exists({
        ...excludeSelf,
        studyClass: doc.studyClass,
        questionCategory: doc.questionCategory ?? null,
        questionSet: doc.questionSet ?? null,
        studyChapter: doc.studyChapter ?? null,
        studyTopic: doc.studyTopic ?? null,
        slug: doc.slug,
      })) {
        throw new ApiError(409, `An important question with slug "${doc.slug}" already exists in this section.`);
      }
      return;
    }

    const session = normalizeSession(doc.academicSession);
    if (doc.topic) {
      const topic = await mongoose.model('Topic').findById(doc.topic).select('chapter').lean();
      if (!topic) throw new ApiError(400, 'Selected topic does not exist.');
      if (doc.chapter && String(doc.chapter) !== String(topic.chapter)) {
        throw new ApiError(400, 'Selected topic belongs to a different chapter.');
      }
      doc.chapter = topic.chapter;
    }
    if (doc.chapter) {
      const ch = await mongoose.model('Chapter').findById(doc.chapter).select('number class subject book academicSession').lean();
      if (!ch) throw new ApiError(400, 'Selected chapter does not exist.');
      if (doc.class && String(doc.class) !== String(ch.class)) throw new ApiError(400, 'Selected chapter belongs to a different class.');
      if (doc.subject && String(doc.subject) !== String(ch.subject)) throw new ApiError(400, 'Selected chapter belongs to a different subject.');
      if (doc.book && ch.book && String(doc.book) !== String(ch.book)) throw new ApiError(400, 'Selected book does not match the chapter owner.');
      doc.class = ch.class;
      doc.subject = ch.subject;
      if (ch.book) doc.book = ch.book;
    }
    if (doc.book) await assertBookSupportsClass(await resolveBookContext(doc.book), doc.class);

    const iqScope = {
      ...excludeSelf,
      studyClass: null,
      class: doc.class,
      subject: doc.subject,
      book: doc.book ?? null,
      chapter: doc.chapter ?? null,
      topic: doc.topic ?? null,
      category: doc.category || 'vvi',
      academicSession: session,
      slug: doc.slug,
    };
    if (await ImportantQuestion.exists(iqScope)) {
      throw new ApiError(409, `An entry with slug "${doc.slug}" already exists in this scope.`);
    }
    return;
  }

  if (modelName === 'Resource' || modelName === 'Book') {
    if (doc.topic) {
      const topic = await mongoose.model('Topic').findById(doc.topic).select('chapter class subject book').lean();
      if (!topic) throw new ApiError(400, 'Selected topic does not exist.');
      if (doc.chapter && String(doc.chapter) !== String(topic.chapter)) {
        throw new ApiError(400, 'Selected topic belongs to a different chapter.');
      }
      if (doc.class && topic.class && String(doc.class) !== String(topic.class)) {
        throw new ApiError(400, 'Selected topic belongs to a different class.');
      }
      if (doc.subject && topic.subject && String(doc.subject) !== String(topic.subject)) {
        throw new ApiError(400, 'Selected topic belongs to a different subject.');
      }
    }
    if (doc.chapter) {
      const ch = await mongoose.model('Chapter').findById(doc.chapter).select('class subject book').lean();
      if (!ch) throw new ApiError(400, 'Selected chapter does not exist.');
      if (doc.class && String(doc.class) !== String(ch.class)) {
        throw new ApiError(400, 'Selected chapter belongs to a different class.');
      }
      if (doc.subject && String(doc.subject) !== String(ch.subject)) {
        throw new ApiError(400, 'Selected chapter belongs to a different subject.');
      }
    }
  }
}
