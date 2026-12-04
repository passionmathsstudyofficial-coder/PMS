import { Book, BookClass, Chapter, ClassLevel, Exercise, ImportantQuestion, Note, Question, Subject, Topic } from '../models/index.js';
import { ApiError } from '../middleware/error.js';
import { urls } from './urls.js';

const IQ_PREVIEW_SLUGS = {
  pyq: 'previous-year-questions',
  sample_paper: 'cbse-sample-papers',
  extra_questions: 'cbse-extra-questions',
  vvi: 'vvi-questions',
};

const NOTE_PREVIEW_SLUGS = {
  ncert_notes: 'ncert-chapter-wise-notes',
  formula_sheet: 'maths-formula-sheets',
  rs_aggarwal_notes: 'rs-aggarwal-formulas-notes',
  rd_sharma_notes: 'rd-sharma-formulas-notes',
  kc_sinha_notes: 'kc-sinha-formulas-notes',
  ml_aggarwal_notes: 'ml-aggarwal-formulas-notes',
  vvi_short_notes: 'vvi-questions-short-notes',
};

// Resolve saved relationships on the server so reference books and study materials use their own namespace.
export async function previewLocation(entityType, id) {
  if (entityType === 'Note') {
    const doc = await Note.findById(id).lean();
    if (!doc) throw new ApiError(404, 'Preview content no longer exists');
    if (doc.studyClass) return { path: `/notes-formulas/note/${doc._id}`, session: doc.academicSession };
    const cls = doc.class ? await ClassLevel.findById(doc.class).select('number slug').lean() : null;
    if (cls) {
      const catSlug = NOTE_PREVIEW_SLUGS[doc.category] || 'ncert-chapter-wise-notes';
      return { path: `/notes/${catSlug}/class-${cls.number}`, session: doc.academicSession };
    }
    return {};
  }
  if (entityType === 'ImportantQuestion') {
    const doc = await ImportantQuestion.findById(id).lean();
    if (!doc) throw new ApiError(404, 'Preview content no longer exists');
    if (doc.studyClass) return { path: `/important-questions/question/${doc._id}`, session: doc.academicSession };
    const cls = doc.class ? await ClassLevel.findById(doc.class).select('number slug').lean() : null;
    if (cls) {
      const catSlug = IQ_PREVIEW_SLUGS[doc.category] || 'vvi-questions';
      return { path: `/study-materials/${catSlug}/class-${cls.number}`, session: doc.academicSession };
    }
    return {};
  }
  const Model = { Chapter, Exercise, Question, Topic }[entityType];
  if (!Model) return {};
  const doc = await Model.findById(id).lean();
  if (!doc) throw new ApiError(404, 'Preview content no longer exists');
  const chapter = entityType === 'Chapter' ? doc : await Chapter.findById(doc.chapter).lean();
  if (!chapter) throw new ApiError(404, 'Preview chapter no longer exists');
  const [cls, subject, book] = await Promise.all([
    ClassLevel.findById(chapter.class).lean(),
    Subject.findById(chapter.subject).lean(),
    chapter.book ? Book.findById(chapter.book).lean() : null,
  ]);
  if (!cls || !subject || (chapter.book && !book)) throw new ApiError(404, 'Preview parent content no longer exists');
  const reference = book?.category === 'reference';
  const membership = reference ? await BookClass.findOne({ book: book._id, class: cls._id }).lean() : null;
  const bookClass = membership ? { ...cls, slug: membership.slug } : cls;
  let path = reference ? urls.referenceChapter(book, bookClass, chapter) : urls.chapter(cls, subject, chapter);
  if (entityType === 'Topic') path += `/topic/${doc.slug}`;
  if (entityType === 'Exercise' || entityType === 'Question') {
    const exercise = entityType === 'Exercise' ? doc : await Exercise.findById(doc.exercise).lean();
    if (!exercise) throw new ApiError(404, 'Preview exercise no longer exists');
    path = reference ? urls.referenceExercise(book, bookClass, chapter, exercise) : urls.exercise(cls, subject, chapter, exercise);
    if (entityType === 'Question') path += `/${doc.slug}`;
  }
  return {
    path,
    session: doc.academicSession || chapter.academicSession,
    relationships: {
      chapter: String(chapter._id),
      ...(entityType === 'Exercise' || entityType === 'Question' ? { exercise: String(entityType === 'Exercise' ? doc._id : doc.exercise) } : {}),
    },
  };
}
