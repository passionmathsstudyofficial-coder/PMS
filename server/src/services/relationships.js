import { validateStudyPlacement } from './studyPlacement.js';
import { validateEntityScope } from './scopeValidation.js';
import mongoose from 'mongoose';
import { ApiError } from '../middleware/error.js';
import { cache } from '../lib/cache.js';
const parents = { class: 'Class', subject: 'Subject', chapter: 'Chapter', exercise: 'Exercise', question: 'Question', topic: 'Topic', book: 'Book', studyClass: 'StudyClass', studyChapter: 'StudyChapter', studyTopic: 'StudyTopic', questionCategory: 'QuestionCategory', questionSet: 'QuestionSet' };
const content = ['BookClass', 'Class', 'Subject', 'Chapter', 'Exercise', 'Question', 'Topic', 'Resource', 'Book', 'Note', 'ImportantQuestion', 'Video', 'StudyChapter', 'StudyTopic', 'QuestionSet'];

/** Reject dangling references, cross-parent mismatches, and genuine same-scope duplicates. */
export async function validateReferences(doc, options = {}) {
  for (const [path, schema] of Object.entries(doc.schema.paths)) {
    const ref = schema.options.ref || schema.caster?.options?.ref;
    if (!ref || !mongoose.models[ref] || ['createdBy', 'updatedBy'].includes(path) || (!doc.isNew && !doc.isModified(path))) continue;
    const value = doc.get(path);
    const ids = (Array.isArray(value) ? value : [value]).filter(Boolean).map(id => String(id?._id || id));
    if (!ids.length) continue;
    const count = await mongoose.model(ref).countDocuments({ _id: { $in: [...new Set(ids)] } });
    if (count !== new Set(ids).size) throw new ApiError(400, `Selected ${path} does not exist. Refresh and choose an existing record.`);
  }
  await validateStudyPlacement(doc);
  await validateEntityScope(doc, options);
}

/** Parent deletion is deliberately blocked until children are moved/deleted by an editor. */
export async function protectParent(doc) {
  const field = Object.entries(parents).find(([, model]) => model === doc.constructor.modelName)?.[0];
  if (!field || !['class', 'subject', 'chapter', 'topic', 'exercise', 'book', 'studyClass', 'studyChapter', 'studyTopic', 'questionCategory', 'questionSet'].includes(field)) return;
  for (const name of content) {
    const Model = mongoose.models[name];
    if (!Model || !Model.schema.path(field)) continue;
    if (await Model.exists({ [field]: doc._id })) throw new ApiError(409, `This ${doc.constructor.modelName} still has linked ${name} records. Move or delete them first.`);
  }
}

export async function visibleParents(doc, visited = new Set()) {
  if (doc.book && doc.class && mongoose.models.BookClass) {
    const entry = await mongoose.model('BookClass').findOne({ book: doc.book?._id || doc.book, class: doc.class?._id || doc.class }).lean();
    if (entry && !await mongoose.model('BookClass').exists(mongoose.model('BookClass').publicFilter({ _id: entry._id }))) return false;
  }
  for (const [field, name] of Object.entries(parents)) {
    const value = doc[field];
    if (!value) continue;
    const id = String(value._id || value);
    if (!mongoose.isValidObjectId(id) || visited.has(`${name}:${id}`)) continue;
    visited.add(`${name}:${id}`);
    const Model = mongoose.models[name];
    if (!Model?.publicFilter) continue;
    const parent = await Model.findOne(Model.publicFilter({ _id: id })).lean();
    if (!parent || parent.isPublic === false || !await visibleParents(parent, visited)) return false;
  }
  return true;
}

export async function publicParentFilter(Model, visited = new Set()) {
  const conditions = [];
  if (Model.modelName !== 'BookClass' && Model.schema.path('book') && Model.schema.path('class') && mongoose.models.BookClass) {
    const entries = await mongoose.model('BookClass').find().select('book class status isVisible publishedAt').lean();
    const hidden = entries.filter(row => row.status !== 'published' || !row.isVisible || row.publishedAt && new Date(row.publishedAt) > new Date());
    if (hidden.length) conditions.push({ $nor: hidden.map(row => ({book: row.book, class: row.class})) });
  }
  const next = new Set([...visited, Model.modelName]);
  for (const [field, name] of Object.entries(parents)) {
    const Parent = mongoose.models[name];
    if (!Model.schema.path(field) || !Parent?.publicFilter || next.has(name)) continue;
    const getIds = async () => {
      const scopes = await publicParentFilter(Parent, next);
      return (await Parent.find({ ...Parent.publicFilter(), ...(name === 'Subject' ? { isPublic: true } : {}), ...scopes }).select('_id').lean()).map(doc => doc._id);
    };
    const scopedParent = ['StudyClass', 'StudyChapter', 'StudyTopic', 'QuestionCategory', 'QuestionSet'].includes(name);
    const ids = scopedParent ? await getIds() : await cache.wrap(`visible-parents:${[...next].sort().join(',')}:${name}`, 60_000, getIds);
    conditions.push({ $or: [{ [field]: null }, { [field]: { $in: ids } }] });
  }
  return conditions.length ? { $and: conditions } : {};
}
