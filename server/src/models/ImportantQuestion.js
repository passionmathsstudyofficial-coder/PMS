import { studyPlacement } from './StudyContent.js';
import mongoose from 'mongoose';
import { normalizeRefId, normalizeSession, slugify } from '../utils/slug.js';
import { contentPlugin } from './plugins/content.js';
import { AttachmentSchema, DIFFICULTIES, FormulaSchema, ObjectId, languageMode, l10n, richL10n, seo, textL10n } from './schemas/common.js';
import { SolutionBlockSchema } from './SolutionBlock.js';
import { blocksText, joinSearch, l10nText, labels } from '../services/searchText.js';
import { parseExternalPdfUrl } from '../utils/externalPdf.js';

const importantQuestionSchema = new mongoose.Schema(
  {
    ...studyPlacement,
    class: { type: ObjectId, ref: 'Class', default: null, required() { return !this.studyClass; }, index: true },
    subject: { type: ObjectId, ref: 'Subject', default: null, required() { return !this.studyClass; }, index: true },
    chapter: { type: ObjectId, ref: 'Chapter', default: null, index: true },
    topic: { type: ObjectId, ref: 'Topic', default: null, index: true },
    book: { type: ObjectId, ref: 'Book', default: null, index: true },
    questionCategory: { type: ObjectId, ref: 'QuestionCategory', default: null, index: true },
    questionSet: { type: ObjectId, ref: 'QuestionSet', default: null, index: true },
    mcqOptions: [{ text: richL10n(), correct: { type: Boolean, default: false } }],
    explanation: richL10n(),
    negativeMarks: { type: Number, min: 0, max: 100 },
    examType: { type: String, trim: true, maxlength: 120 },
    linkedQuestion: { type: ObjectId, ref: 'Question' },
    title: l10n(),
    number: { type: String, default: '1', trim: true },
    board: { type: String, default: 'CBSE', trim: true },
    slug: { type: String, required: true, lowercase: true, trim: true, maxlength: 140 },
    text: richL10n(),
    content: richL10n(),
    attachments: [AttachmentSchema],
    pdfFile: { type: ObjectId, ref: 'Media' },
    pdfUrl: {
      type: String,
      default: '',
      trim: true,
      maxlength: 2000,
      validate: {
        validator(value) {
          if (!value) return true;
          try {
            parseExternalPdfUrl(value);
            return true;
          } catch {
            return false;
          }
        },
        message: 'PDF URL must be a valid public HTTP(S) URL.',
      },
    },
    paperDisplayTitle: l10n(),
    paperDescription: textL10n(),
    paperCategory: l10n(),
    paperViewButtonText: {
      ...l10n(),
      default: () => ({ en: 'View Question Paper', hi: 'प्रश्न पत्र देखें' }),
    },
    paperDownloadButtonText: {
      ...l10n(),
      default: () => ({ en: 'Download PDF', hi: 'PDF डाउनलोड करें' }),
    },
    image: { type: ObjectId, ref: 'Media' },
    featuredImage: { type: ObjectId, ref: 'Media' },
    introVideo: { type: ObjectId, ref: 'Video' },
    formulas: [FormulaSchema],
    blocks: [SolutionBlockSchema],
    answer: richL10n(),
    marks: { type: Number, min: 0, max: 100 },
    source: { type: String, default: '', trim: true, maxlength: 120 },
    difficulty: { type: String, enum: DIFFICULTIES, default: 'medium' },
    category: {
      type: String,
      enum: ['vvi', 'pyq', 'sample_paper', 'extra_questions', 'syllabus', 'general'],
      default: 'vvi',
      index: true,
    },
    academicSession: { type: String, default: '2026-27', trim: true, index: true },
    year: { type: Number, index: true },
    paperSet: { type: String, default: '', trim: true },
    markingScheme: richL10n(),
    questionType: {
      type: String,
      enum: ['vsa', 'mcq', 'true_false', 'fill_blank', 'short_answer', 'long_answer', 'numerical', 'case_based', 'assertion_reason', 'competency_based', 'proof', 'subjective', 'short', 'long', 'case_study'],
      default: 'short',
    },
    extractedQuestions: [
      {
        questionNumber: { type: String, default: '1', trim: true },
        marks: { type: Number, default: 2 },
        questionType: {
          type: String,
          enum: ['vsa', 'short', 'long', 'case_study', 'mcq', 'short_answer', 'long_answer', 'case_based', 'numerical', 'proof'],
          default: 'short',
        },
        questionHtml: { type: mongoose.Schema.Types.Mixed, default: '' },
        solutionHtml: { type: mongoose.Schema.Types.Mixed, default: '' },
        needsReview: { type: Boolean, default: false },
        confidence: { type: String, default: 'high' },
        manualMarks: { type: Boolean, default: false },
        manualType: { type: Boolean, default: false },
      },
    ],
    featured: { type: Boolean, default: false },
    tags: [{ type: String, trim: true, lowercase: true, maxlength: 60 }],
    languageMode,
    seo: seo(),
    searchText: { type: String, select: false },
  },
  { timestamps: true },
);

importantQuestionSchema.plugin(contentPlugin);
importantQuestionSchema.index(
  { studyClass: 1, questionCategory: 1, questionSet: 1, studyChapter: 1, studyTopic: 1, class: 1, subject: 1, book: 1, chapter: 1, topic: 1, category: 1, academicSession: 1, slug: 1 },
  { unique: true, name: 'iq_scoped_slug_unique' }
);
importantQuestionSchema.index({ searchText: 'text' }, { default_language: 'none' });

function hasOptionContent(value) {
  return Boolean(l10nText(value).trim() ||
    ['en', 'hi', 'mixed'].some(language => /data-latex="[^"]+"|<img\b[^>]*\bsrc=/i.test(value?.[language] || '')));
}

importantQuestionSchema.pre('validate', async function buildImportantQuestion() {
  for (const field of ['class', 'subject', 'chapter', 'topic', 'book', 'studyClass', 'studyChapter', 'studyTopic', 'questionCategory', 'questionSet']) {
    this[field] = normalizeRefId(this[field]);
  }
  this.academicSession = normalizeSession(this.academicSession);
  if ((this.content?.en || this.content?.hi) && (!this.text?.en && !this.text?.hi)) {
    this.text = this.content;
  } else if ((this.text?.en || this.text?.hi) && (!this.content?.en && !this.content?.hi)) {
    this.content = this.text;
  }
  const hasCustomSlug = Boolean(this.slug && this.slug !== 'important-question');
  if (!hasCustomSlug || (!this.title?.en && !this.title?.hi && !this.text?.en && !this.text?.hi && !this.content?.en && !this.content?.hi)) {
    const base = l10nText({ en: this.title?.en }) || l10nText({ en: this.content?.en || this.text?.en }).slice(0, 60) || 'important-question';
    const idSuffix = this._id ? this._id.toString().slice(-6) : Math.random().toString(36).slice(-6);
    this.slug = `${slugify(base, 'important-question')}-${idSuffix}`;
  } else {
    this.slug = slugify(this.slug, 'important-question');
  }
  if (this.status === 'published' && this.questionType === 'mcq' && this.mcqOptions?.length > 0 && this.mcqOptions.some(option => hasOptionContent(option.text))) {
    const filled = this.mcqOptions.filter(option => hasOptionContent(option.text));
    if (filled.length < 4 || filled.length !== this.mcqOptions.length || filled.filter(option => option.correct).length !== 1) {
      this.invalidate('mcqOptions', 'Provide at least four options and choose exactly one correct answer.');
    }
  }
  if (this.negativeMarks > (this.marks ?? 0)) this.invalidate('negativeMarks', 'Negative marks cannot exceed the question marks.');
  const [cls, chapter] = await Promise.all([
    this.class ? mongoose.model('Class').findById(this.class).select('number').lean() : null,
    this.chapter ? mongoose.model('Chapter').findById(this.chapter).select('number title').lean() : null,
  ]);
  this.searchText = joinSearch(
    'important questions महत्वपूर्ण प्रश्न',
    labels.class(cls?.number),
    labels.chapter(chapter?.number),
    l10nText(chapter?.title),
    l10nText(this.title),
    this.number,
    l10nText(this.text),
    l10nText(this.answer),
    l10nText(this.explanation),
    this.mcqOptions.map(option => l10nText(option.text)),
    blocksText(this.blocks),
    this.source,
    this.tags,
  );
});

export const ImportantQuestion = mongoose.model('ImportantQuestion', importantQuestionSchema);
