import mongoose from 'mongoose';
import { RESERVED_CONTENT_SEGMENTS, normalizeRefId, normalizeSession, slugify } from '../utils/slug.js';
import { contentPlugin } from './plugins/content.js';
import { ObjectId, languageMode, l10n, richL10n, seo, textL10n } from './schemas/common.js';
import { joinSearch, l10nText, labels } from '../services/searchText.js';

const { Schema } = mongoose;

const FormulaSchema = new Schema({
  title: l10n(),
  latex: { type: String, default: '', maxlength: 5000 },
  description: textL10n(),
});

const chapterSchema = new Schema(
  {
    class: { type: ObjectId, ref: 'Class', required: true, index: true },
    subject: { type: ObjectId, ref: 'Subject', required: true, index: true },
    number: { type: Number, required: true, min: 0 },
    title: l10n(),
    slug: { type: String, required: true, lowercase: true, trim: true, maxlength: 120 },
    shortDescription: textL10n(),
    syllabusMarks: { type: Number, min: 0 },
    image: { type: ObjectId, ref: 'Media' },
    featuredImage: { type: ObjectId, ref: 'Media' },
    introVideo: { type: ObjectId, ref: 'Video' },
    book: { type: ObjectId, ref: 'Book', default: null, index: true },
    volume: { type: ObjectId, ref: 'BookPart', default: null, index: true },
    part: { type: ObjectId, ref: 'BookPart', default: null, index: true },
    academicSession: { type: String, default: '2026-27', trim: true, index: true },
    pdfFile: { type: ObjectId, ref: 'Media' },
    pdfUrl: { type: String, default: '', trim: true, maxlength: 2000 },
    introduction: richL10n(),
    formulas: [FormulaSchema],
    notes: richL10n(),
    relatedChapters: [{ type: ObjectId, ref: 'Chapter' }],
    featured: { type: Boolean, default: false },
    languageMode,
    seo: seo(),
    searchText: { type: String, select: false },
  },
  { timestamps: true },
);

chapterSchema.plugin(contentPlugin);
chapterSchema.index(
  { class: 1, subject: 1, book: 1, volume: 1, part: 1, academicSession: 1, slug: 1 },
  { unique: true, partialFilterExpression: { status: 'published' }, name: 'chapter_scoped_slug_unique' }
);
chapterSchema.index(
  { class: 1, subject: 1, volume: 1, part: 1, academicSession: 1, number: 1 },
  { unique: true, partialFilterExpression: { book: null, volume: { $type: 'objectId' } }, name: 'chapter_ncert_vol_number_unique' }
);
chapterSchema.index(
  { class: 1, subject: 1, volume: 1, part: 1, academicSession: 1, number: 1 },
  { unique: true, partialFilterExpression: { book: null, part: { $type: 'objectId' } }, name: 'chapter_ncert_part_number_unique' }
);
chapterSchema.index(
  { class: 1, subject: 1, volume: 1, part: 1, academicSession: 1, number: 1 },
  { unique: true, partialFilterExpression: { book: null, status: 'published' }, name: 'chapter_ncert_pub_number_unique' }
);
chapterSchema.index(
  { book: 1, class: 1, volume: 1, part: 1, academicSession: 1, number: 1 },
  { unique: true, partialFilterExpression: { book: { $type: 'objectId' }, volume: { $type: 'objectId' } }, name: 'chapter_ref_vol_number_unique' }
);
chapterSchema.index(
  { book: 1, class: 1, volume: 1, part: 1, academicSession: 1, number: 1 },
  { unique: true, partialFilterExpression: { book: { $type: 'objectId' }, part: { $type: 'objectId' } }, name: 'chapter_ref_part_number_unique' }
);
chapterSchema.index(
  { book: 1, class: 1, volume: 1, part: 1, academicSession: 1, number: 1 },
  { unique: true, partialFilterExpression: { book: { $type: 'objectId' }, status: 'published' }, name: 'chapter_ref_pub_number_unique' }
);
chapterSchema.index({ class: 1, subject: 1, sortOrder: 1, number: 1 });
chapterSchema.index({ searchText: 'text' }, { default_language: 'none' });

chapterSchema.pre('validate', async function buildChapter() {
  this.book = normalizeRefId(this.book);
  this.volume = normalizeRefId(this.volume);
  this.part = normalizeRefId(this.part);
  this.academicSession = normalizeSession(this.academicSession);
  this.slug = slugify(this.slug || `adhyay-${this.number}`, `adhyay-${this.number}`);
  if (RESERVED_CONTENT_SEGMENTS.has(this.slug)) this.invalidate('slug', 'This slug is reserved');
  const cls = this.class ? await mongoose.model('Class').findById(this.class).select('number').lean() : null;
  this.searchText = joinSearch(
    labels.class(cls?.number),
    labels.chapter(this.number),
    l10nText(this.title),
    l10nText(this.shortDescription),
    l10nText(this.introduction),
    this.formulas.map((f) => [l10nText(f.title), f.latex, l10nText(f.description)]),
  );
});

chapterSchema.pre('save', function flagChildren() {
  this.$locals.refreshChildren =
    !this.isNew && (this.isModified('number') || this.isModified('title') || this.isModified('class') || this.isModified('subject') || this.isModified('book') || this.isModified('academicSession'));
});

chapterSchema.post('save', async function refreshExercises(doc) {
  if (!doc.$locals.refreshChildren) return;
  const items = await mongoose.model('Exercise').find({ chapter: doc._id });
  await Promise.all(items.map(e => e.save()));
});

export const Chapter = mongoose.model('Chapter', chapterSchema);
export default Chapter;
