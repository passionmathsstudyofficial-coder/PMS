import { startServer, stopServer, createAdmin, login, PNG_1x1 } from './helpers.js';
import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { initializeStudyCms } from '../src/models/StudyContent.js';
import {
  looksLikeMarkdown,
  markdownTextToHtml,
} from '../../shared/markdownHtml.js';
import {
  classifyBilingualQuestionPaper,
  countQuestionItems,
  filterExtractedQuestionsByType,
  getEffectiveExtractedQuestions,
  parseAndClassifyQuestions,
} from '../../shared/questionClassifier.js';

let app, owner, cls10, subject, pdfMedia;

const pubRead = (path, session = '2026-27', lang = 'en') =>
  request(app).get('/api/public/resolve').query({ path, session, lang });

async function createPreviewToken(entityType, id, data) {
  const res = await owner.post('/api/public/preview').send({ entityType, id: String(id), data });
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body;
}

async function createRec(resource, payload) {
  const res = await owner.post(`/api/content/${resource}`).send(payload);
  assert.equal(res.status, 201, JSON.stringify(res.body));
  return res.body;
}

before(async () => {
  ({ app } = await startServer());
  await createAdmin({ email: 'globalaudit@test.local' });
  owner = await login(app, 'globalaudit@test.local');
  await initializeStudyCms();

  subject = await createRec('subjects', {
    name: { en: 'Mathematics', hi: 'गणित' },
    slug: 'maths',
    isPublic: true,
    status: 'published',
  });
  cls10 = await createRec('classes', {
    number: 10,
    name: { en: 'Class 10', hi: 'कक्षा 10' },
    subjects: [subject._id],
    status: 'published',
  });
  const upload = await owner
    .post('/api/media/upload')
    .attach('files', PNG_1x1, { filename: 'figure.png', contentType: 'image/png' });
  assert.equal(upload.status, 201);
  pdfMedia = upload.body.items[0];
});

after(stopServer);

test('1. Shared Markdown + LaTeX helper converts structure cleanly without corrupting math subscripts', () => {
  const md = [
    '## Question 1 [6 Marks]',
    '',
    'Solve the equation $\\frac{x_1 + x_2}{2} = a_n$ and simplify **$(x+y)^2$**.',
    '',
    '- Step *one*: substitute $x_1 = 3$',
    '- Step *two*: compute $\\sqrt{a^2 + b^2}$',
    '',
    '1. First check LHS',
    '2. Then check RHS',
    '',
    '---',
    '',
    '> Important identity: $(a+b)^2 = a^2 + 2ab + b^2$',
  ].join('\n');

  assert.equal(looksLikeMarkdown(md), true);
  const html = markdownTextToHtml(md);

  assert.match(html, /<h2>Question 1 \[6 Marks\]<\/h2>/);
  assert.match(html, /\\frac\{x_1 \+ x_2\}\{2\} = a_n/);
  assert.match(html, /<strong>\$\(x\+y\)\^2\$<\/strong>/);
  assert.match(html, /<ul><li><p>Step <em>one<\/em>: substitute \$x_1 = 3\$<\/p><\/li>/);
  assert.match(html, /<ol><li><p>First check LHS<\/p><\/li>/);
  assert.match(html, /<hr>/);
  assert.match(html, /<blockquote><p>Important identity:/);

  // Converted HTML parses identically into Question 1 [6 Marks]
  const parsed = parseAndClassifyQuestions(html);
  assert.equal(parsed.length, 1);
  assert.equal(parsed[0].marks, 6);
  assert.equal(parsed[0].questionType, 'long');
});

test('2. Shared filterExtractedQuestionsByType and getEffectiveExtractedQuestions work on multi-question docs', () => {
  const doc = {
    _id: 'mock1',
    category: 'vvi',
    content: {
      en: [
        '<p>Board Revision Sheet</p>',
        '<p>Question 1 [2 Marks]</p><p>Find HCF of 12 and 18.</p><p>Solution 1</p><p>6</p>',
        '<p>Question 2 [3 Marks]</p><p>Prove $\\sqrt{3}$ is irrational.</p><p>Solution 2</p><p>Contradiction.</p>',
        '<p>Question 3 [6 Marks]</p><p>Prove Basic Proportionality Theorem.</p><p>Solution 3</p><p>Construction & proof.</p>',
      ].join(''),
    },
    // Simulate a legacy stale single-item parse saved on DB
    extractedQuestions: [
      { questionNumber: '1', marks: 2, questionType: 'vsa', questionHtml: '<p>Old merged</p>', solutionHtml: '' },
    ],
  };

  // getEffectiveExtractedQuestions repairs stale single item when 3 questions parse
  const repaired = getEffectiveExtractedQuestions(doc);
  assert.equal(repaired.length, 3);
  assert.deepEqual(repaired.map((x) => [x.questionNumber, x.marks, x.questionType]), [
    ['1', 2, 'vsa'],
    ['2', 3, 'short'],
    ['3', 6, 'long'],
  ]);
  assert.equal(countQuestionItems([doc]), 3);

  // VSA vs Short never overlap on 2-mark items
  const vsaOnly = filterExtractedQuestionsByType([doc], 'vsa');
  assert.equal(vsaOnly.length, 1);
  assert.equal(vsaOnly[0].extractedQuestions.length, 1);
  assert.equal(vsaOnly[0].extractedQuestions[0].marks, 2);

  const shortOnly = filterExtractedQuestionsByType([doc], 'short');
  assert.equal(shortOnly.length, 1);
  assert.equal(shortOnly[0].extractedQuestions.length, 1);
  assert.equal(shortOnly[0].extractedQuestions[0].marks, 3);

  const longOnly = filterExtractedQuestionsByType([doc], 'long');
  assert.equal(longOnly.length, 1);
  assert.equal(longOnly[0].extractedQuestions.length, 1);
  assert.equal(longOnly[0].extractedQuestions[0].marks, 6);
});

for (const cfg of [
  { name: 'Previous Year Questions', category: 'pyq', route: '/study-materials/previous-year-questions/class-10', key: 'solvedQuestions' },
  { name: 'CBSE Sample Papers', category: 'sample_paper', route: '/study-materials/cbse-sample-papers/class-10', key: 'questions' },
  { name: 'CBSE Extra Questions', category: 'extra_questions', route: '/study-materials/cbse-extra-questions/class-10', key: 'questions' },
  { name: 'VVI Questions', category: 'vvi', route: '/study-materials/vvi-questions/class-10', key: 'questions' },
]) {
  test(`3. ${cfg.name}: Draft -> PreviewToken -> Publish -> Edit -> Student Sync`, async () => {
    const draft = await createRec('important-questions', {
      title: { en: `Audit Draft ${cfg.category}` },
      category: cfg.category,
      class: cls10._id,
      subject: subject._id,
      academicSession: '2026-27',
      year: 2026,
      status: 'draft',
      content: {
        en: [
          '<p>Practice Document Title</p>',
          '<p>Question 1 [6 Marks]</p><p>Derive formula $\\frac{a^2-b^2}{a-b}$.</p><p>Solution to Question 1</p><p>$a+b$</p>',
          '<p>Question 2 [3 Marks]</p><p>Evaluate $102^2$.</p><p>Solution to Question 2</p><p>$10404$</p>',
        ].join(''),
      },
    });
    assert.equal(draft.extractedQuestions.length, 2);
    assert.equal(draft.extractedQuestions[0].marks, 6);
    assert.equal(draft.extractedQuestions[1].marks, 3);

    // Anonymous student must NOT see draft
    const anonBefore = await pubRead(cfg.route);
    assert.equal(anonBefore.status, 200);
    assert.equal(anonBefore.body.data[cfg.key].some((d) => String(d._id) === String(draft._id)), false);

    // Unsaved PreviewToken override shows draft + unsaved change on authenticated preview
    const previewMeta = await createPreviewToken('ImportantQuestion', draft._id, {
      title: { en: `Preview Unsaved ${cfg.category}` },
      content: { en: '<p>Question 1 [5 Marks]</p><p>Preview updated body.</p><p>Solution to Question 1</p><p>Preview answer.</p>' },
    });
    const previewRes = await owner
      .get('/api/public/resolve')
      .query({ path: previewMeta.path || cfg.route, preview: 1, previewToken: previewMeta.token, session: '2026-27', lang: 'en' });
    assert.equal(previewRes.status, 200, JSON.stringify(previewRes.body));
    const previewDoc = previewRes.body.data[cfg.key].find((d) => String(d._id) === String(draft._id));
    assert.ok(previewDoc);
    assert.equal(previewDoc.title.en, `Preview Unsaved ${cfg.category}`);
    assert.match(JSON.stringify(previewDoc.content), /Preview updated body/);

    // Publish -> Student sees it immediately (cache invalidated)
    const pubPatch = await owner.patch(`/api/important-questions/${draft._id}/status`).send({ status: 'published' });
    assert.equal(pubPatch.status, 200);

    const anonAfter = await pubRead(cfg.route);
    const liveDoc = anonAfter.body.data[cfg.key].find((d) => String(d._id) === String(draft._id));
    assert.ok(liveDoc);
    assert.equal(liveDoc.extractedQuestions.length, 2);

    // Edit existing content -> auto-reclassifies Q3 and updates student view
    const editRes = await owner.patch(`/api/important-questions/${draft._id}`).send({
      content: {
        en: `${draft.content.en}<p>Question 3 (Case Study) [4 Marks]</p><p>Case passage.</p><p>(i) Part A</p><p>Solution to Question 3</p><p>Done</p>`,
      },
    });
    assert.equal(editRes.status, 200);
    assert.equal(editRes.body.extractedQuestions.length, 3);
    assert.equal(editRes.body.extractedQuestions[2].questionType, 'case_study');
    assert.equal(editRes.body.extractedQuestions[2].marks, 4);

    const anonEdited = await pubRead(cfg.route);
    const liveEdited = anonEdited.body.data[cfg.key].find((d) => String(d._id) === String(draft._id));
    assert.equal(liveEdited.extractedQuestions.length, 3);
  });
}

test('4. Notes & Formulas (NCERT, Formula Sheets, Reference Notes, VVI Short Notes): Draft -> PreviewToken -> Publish -> Edit', async () => {
  const rsBook = await createRec('books', {
    title: { en: 'R.S. Aggarwal Maths', hi: 'आर.एस. अग्रवाल गणित' },
    slug: 'rs-aggarwal',
    category: 'reference',
    availableClasses: [10],
    status: 'published',
  });

  const noteCases = [
    { category: 'ncert_notes', route: '/notes/ncert-chapter-wise-notes/class-10', key: 'notes', book: null },
    { category: 'formula_sheet', route: '/notes/maths-formula-sheets/class-10', key: 'formulaNotes', book: null },
    { category: 'rs_aggarwal_notes', route: '/notes/rs-aggarwal-formulas-notes/class-10', key: 'notes', book: rsBook._id },
    { category: 'vvi_short_notes', route: '/notes/vvi-questions-short-notes/class-10', key: 'shortNotes', book: null },
  ];

  for (const nc of noteCases) {
    const note = await createRec('notes', {
      title: { en: `Draft ${nc.category}`, hi: `ड्राफ्ट ${nc.category}` },
      category: nc.category,
      class: cls10._id,
      subject: subject._id,
      ...(nc.book ? { book: nc.book } : {}),
      academicSession: '2026-27',
      content: { en: '<p>Formula: $(a+b)^2 = a^2 + 2ab + b^2$</p>', hi: '<p>सूत्र</p>' },
      status: 'draft',
    });

    const anonDraft = await pubRead(nc.route);
    assert.equal(anonDraft.body.data[nc.key].some((n) => String(n._id) === String(note._id)), false);

    const previewMeta = await createPreviewToken('Note', note._id, {
      content: { en: '<p>Preview Unsaved Formula $\\frac{1}{2}bh$</p>' },
    });
    const prevRes = await owner
      .get('/api/public/resolve')
      .query({ path: previewMeta.path || nc.route, preview: 1, previewToken: previewMeta.token, session: '2026-27', lang: 'en' });
    assert.equal(prevRes.status, 200);
    const prevNote = prevRes.body.data[nc.key].find((n) => String(n._id) === String(note._id));
    assert.ok(prevNote);
    assert.match(JSON.stringify(prevNote.content), /Preview Unsaved Formula/);

    await owner.patch(`/api/notes/${note._id}/status`).send({ status: 'published' }).expect(200);
    await owner.patch(`/api/notes/${note._id}`).send({ content: { en: '<p>Live Updated Theorem</p>' } }).expect(200);

    const anonPub = await pubRead(nc.route);
    const liveNote = anonPub.body.data[nc.key].find((n) => String(n._id) === String(note._id));
    assert.ok(liveNote);
    assert.match(JSON.stringify(liveNote.content), /Live Updated Theorem/);
    // Hindi preserved cleanly across partial English edit
    const gotNote = await owner.get(`/api/content/notes/${note._id}`).expect(200);
    assert.match(gotNote.body.content.hi, /सूत्र/);
  }
});

test('5. Maths Syllabus + Topics Management + Reference Book Volumes/Parts/Chapters/Exercises/Questions/IQs: Relationships & Sync', async () => {
  const rdBook = await createRec('books', {
    title: { en: 'R.D. Sharma Maths', hi: 'आर.डी. शर्मा गणित' },
    slug: 'rd-sharma',
    category: 'reference',
    availableClasses: [10],
    status: 'published',
  });

  // Syllabus Chapter + Resource + Topics
  const ncertCh = await createRec('chapters', {
    class: cls10._id,
    subject: subject._id,
    number: 1,
    title: { en: 'Real Numbers' },
    academicSession: '2026-27',
    status: 'draft',
  });
  const topic = await createRec('topics', {
    chapter: ncertCh._id,
    number: 1,
    title: { en: 'Euclid Lemma Draft' },
    notes: { en: '<p>$a = bq + r$</p>' },
    practiceQuestions: [{ question: { en: '<p>Find $\\frac{4}{2}$</p>' }, answer: { en: '2' }, solution: { en: '<p>Divide 4 by 2</p>' }, marks: 2 }],
    status: 'draft',
  });
  const sylRes = await createRec('resources', {
    title: { en: 'CBSE Maths Syllabus PDF 2026-27' },
    class: cls10._id,
    subject: subject._id,
    resourceType: 'syllabus',
    academicSession: '2026-27',
    file: pdfMedia._id,
    status: 'published',
  });

  const sylBefore = await pubRead('/study-materials/maths-syllabus/class-10');
  assert.equal(sylBefore.body.data.chapters.some((c) => String(c._id) === String(ncertCh._id)), false);
  assert.equal(sylBefore.body.data.resources.some((r) => String(r._id) === String(sylRes._id)), true);

  await owner.patch(`/api/chapters/${ncertCh._id}/status`).send({ status: 'published' }).expect(200);
  await owner.patch(`/api/topics/${topic._id}/status`).send({ status: 'published' }).expect(200);
  const sylAfter = await pubRead('/study-materials/maths-syllabus/class-10');
  assert.equal(sylAfter.body.data.chapters.some((c) => String(c._id) === String(ncertCh._id)), true);
  assert.equal(sylAfter.body.data.topics.some((t) => String(t._id) === String(topic._id)), true);

  // Volumes, Parts, Chapters with same number in separate volumes do NOT conflict
  const vol1 = await createRec('book-parts', { book: rdBook._id, class: cls10._id, kind: 'volume', number: 1, title: { en: 'Volume 1' }, academicSession: '2026-27', status: 'published' });
  const vol2 = await createRec('book-parts', { book: rdBook._id, class: cls10._id, kind: 'volume', number: 2, title: { en: 'Volume 2' }, academicSession: '2026-27', status: 'published' });
  const v1p1 = await createRec('book-parts', { book: rdBook._id, class: cls10._id, kind: 'part', volume: vol1._id, number: 1, title: { en: 'Part 1' }, academicSession: '2026-27', status: 'published' });
  const v2p1 = await createRec('book-parts', { book: rdBook._id, class: cls10._id, kind: 'part', volume: vol2._id, number: 1, title: { en: 'Part 1' }, academicSession: '2026-27', status: 'published' });

  const chV1 = await createRec('chapters', { book: rdBook._id, class: cls10._id, subject: subject._id, volume: vol1._id, part: v1p1._id, number: 1, title: { en: 'Algebra Vol 1' }, slug: 'algebra-v1', academicSession: '2026-27', status: 'published' });
  const chV2 = await createRec('chapters', { book: rdBook._id, class: cls10._id, subject: subject._id, volume: vol2._id, part: v2p1._id, number: 1, title: { en: 'Geometry Vol 2' }, slug: 'geometry-v2', academicSession: '2026-27', status: 'published' });

  const ex1 = await createRec('exercises', { chapter: chV1._id, number: '1.1', slug: 'ex-1-1', status: 'published' });
  const ex2 = await createRec('exercises', { chapter: chV2._id, number: '1.1', slug: 'ex-1-1', status: 'published' });
  assert.notEqual(ex1._id, ex2._id);

  // Reference chapter ImportantQuestion supports multi-question extractedQuestions & returns them in chapter resolve
  const refIq = await createRec('important-questions', {
    book: rdBook._id,
    class: cls10._id,
    subject: subject._id,
    chapter: chV1._id,
    category: 'vvi',
    academicSession: '2026-27',
    status: 'published',
    content: {
      en: '<p>Question 1 [5 Marks]</p><p>RD Sharma Chapter Test Q1.</p><p>Solution 1</p><p>Verified step.</p>',
    },
  });
  assert.equal(refIq.extractedQuestions.length, 1);
  assert.equal(refIq.extractedQuestions[0].marks, 5);

  const refChapterUrl = `/reference-solutions/rd-sharma/class-10/${vol1.slug}/${v1p1.slug}/${chV1.slug}`;
  const refChRes = await pubRead(refChapterUrl);
  assert.equal(refChRes.status, 200, JSON.stringify(refChRes.body));
  const foundRefIq = refChRes.body.data.importantQuestions.find((q) => String(q._id) === String(refIq._id));
  assert.ok(foundRefIq);
  assert.equal(foundRefIq.extractedQuestions.length, 1);
  assert.equal(foundRefIq.extractedQuestions[0].marks, 5);
});
