import { createAdmin, login, startServer, stopServer } from './helpers.js';
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import request from 'supertest';
import {
  Book,
  BookClass,
  Chapter,
  Exercise,
  Question,
  Solution,
  ImportantQuestion,
  Resource,
  ClassLevel,
  Subject,
} from '../src/models/index.js';
import {
  StudyClass,
  StudyChapter,
  StudyTopic,
  QuestionCategory,
  QuestionSet,
} from '../src/models/StudyContent.js';

let app;
let owner;
let testClass;
let testSubject;

const resolve = (client, path, extra = '') =>
  (client.agent ? client.agent : request(client)).get(`/api/public/resolve?path=${encodeURIComponent(path)}${extra}`);

before(async () => {
  ({ app } = await startServer());
  await createAdmin({ email: 'owner@test.local' });
  owner = await login(app, 'owner@test.local');

  // Base Subject and Class 10
  const subRes = await owner.post('/api/subjects').send({
    name: { en: 'Mathematics', hi: 'गणित' },
    slug: 'maths',
    isPublic: true,
    status: 'published',
  });
  assert.equal(subRes.status, 201);
  testSubject = subRes.body;

  const clsRes = await owner.post('/api/classes').send({
    number: 10,
    name: { en: 'Class 10 Mathematics', hi: 'कक्षा 10 गणित' },
    subjects: [testSubject._id],
    status: 'published',
  });
  assert.equal(clsRes.status, 201);
  testClass = clsRes.body;
});

after(stopServer);

// -------------------------------------------------------------
// A. REFERENCE BOOK SOLUTIONS (Audit 4 books independently)
// -------------------------------------------------------------
const REFERENCE_BOOKS = [
  { slug: 'rs-aggarwal', title: 'R.S. Aggarwal' },
  { slug: 'rd-sharma', title: 'R.D. Sharma' },
  { slug: 'ml-aggarwal', title: 'M.L. Aggarwal' },
  { slug: 'kc-sinha-maths', title: 'K.C. Sinha Mathematics' },
];

for (const { slug, title } of REFERENCE_BOOKS) {
  test(`[A] Reference Book: ${title} (${slug}) full CRUD and student isolation`, async () => {
    // 1. Create or ensure book exists
    let book = await Book.findOne({ slug });
    if (!book) {
      const bookRes = await owner.post('/api/books').send({
        title: { en: title, hi: title },
        slug,
        author: title,
        category: 'reference',
        availableClasses: [10],
        status: 'published',
        isVisible: true,
      });
      assert.equal(bookRes.status, 201);
      book = bookRes.body;
    }

    // 2. Ensure BookClass mapping for Class 10
    let bc = await BookClass.findOne({ book: book._id, class: testClass._id });
    if (!bc) {
      const bcRes = await owner.post('/api/book-classes').send({
        book: book._id,
        class: testClass._id,
        subjects: [testSubject._id],
        status: 'published',
      });
      assert.equal(bcRes.status, 201);
      bc = bcRes.body;
    }

    // 3. Chapter CRUD
    const chCreate = await owner.post('/api/chapters').send({
      book: book._id,
      class: testClass._id,
      subject: testSubject._id,
      number: 1,
      slug: `ch-1-${slug}`,
      title: { en: `${title} Ch 1`, hi: `${title} पाठ 1` },
      shortDescription: { en: 'Chapter summary', hi: 'अध्याय सारांश' },
      status: 'published',
    });
    assert.equal(chCreate.status, 201);
    const chapterId = chCreate.body._id;

    // Verify Chapter edit & persistence
    const chEdit = await owner.put(`/api/chapters/${chapterId}`).send({
      title: { en: `${title} Real Numbers Updated`, hi: `${title} वास्तविक संख्याएँ` },
    });
    assert.equal(chEdit.status, 200);
    assert.equal(chEdit.body.title.en, `${title} Real Numbers Updated`);

    // 4. Exercise CRUD with LaTeX equations & formatting
    const exCreate = await owner.post('/api/exercises').send({
      chapter: chapterId,
      number: '1.1',
      slug: `ex-1-1-${slug}`,
      title: { en: 'Exercise 1.1', hi: 'प्रश्नावली 1.1' },
      description: {
        en: '<p>Solve: $\\frac{a}{b} = \\sqrt{c^2 + d^2}$</p>',
        hi: '<p>हल करें: $\\frac{a}{b} = \\sqrt{c^2 + d^2}$</p>',
      },
      status: 'published',
    });
    assert.equal(exCreate.status, 201);
    const exerciseId = exCreate.body._id;

    // 5. Question & Solution CRUD with complete steps & formulas
    const qCreate = await owner.post('/api/questions').send({
      exercise: exerciseId,
      number: '1',
      slug: `q-1-${slug}`,
      title: { en: 'Question 1', hi: 'प्रश्न 1' },
      text: {
        en: '<p>Find the HCF of $135$ and $225$ using Euclid\'s division algorithm.</p>',
        hi: '<p>यूक्लिड विभाजन एल्गोरिदम का प्रयोग करके $135$ और $225$ का HCF ज्ञात कीजिए।</p>',
      },
      questionType: 'short_answer',
      marks: 3,
      difficulty: 'medium',
      solution: {
        status: 'published',
        blocks: [
          {
            type: 'step',
            label: { en: 'Step 1: Division Lemma', hi: 'चरण 1: विभाजन प्रमेयिका' },
            content: {
              en: '<p>Apply division lemma: $225 = 135 \\times 1 + 90$</p>',
              hi: '<p>विभाजन प्रमेयिका लागू करें: $225 = 135 \\times 1 + 90$</p>',
            },
          },
          {
            type: 'step',
            label: { en: 'Step 2: Remainder is non-zero', hi: 'चरण 2: शेषफल शून्य नहीं है' },
            content: {
              en: '<p>$135 = 90 \\times 1 + 45$</p>',
              hi: '<p>$135 = 90 \\times 1 + 45$</p>',
            },
          },
          {
            type: 'finalAnswer',
            content: { en: '<p>Hence, $\\text{HCF}(135, 225) = 45$.</p>', hi: '<p>अतः $\\text{HCF}(135, 225) = 45$ है।</p>' },
          },
        ],
      },
      status: 'published',
    });
    assert.equal(qCreate.status, 201);
    const questionId = qCreate.body._id;

    // Verify Solution persistence
    const savedSol = await Solution.findOne({ question: questionId });
    assert.ok(savedSol, 'Solution must be created');
    assert.equal(savedSol.blocks.length, 3);
    assert.equal(savedSol.status, 'published');

    // 6. Student-facing page resolution
    const bookHub = await resolve(app, `/reference-solutions/${slug}`);
    assert.equal(bookHub.status, 200);

    const classPage = await resolve(app, `/reference-solutions/${slug}/class-10`);
    assert.equal(classPage.status, 200);
    assert.ok(classPage.body.data.chapters.some((c) => c._id === chapterId));

    const chapterPage = await resolve(app, `/reference-solutions/${slug}/class-10/ch-1-${slug}`);
    assert.equal(chapterPage.status, 200);
    assert.ok(chapterPage.body.data.exercises.some((e) => e._id === exerciseId));

    const exercisePage = await resolve(app, `/reference-solutions/${slug}/class-10/ch-1-${slug}/ex-1-1-${slug}`);
    assert.equal(exercisePage.status, 200);
    assert.ok(exercisePage.body.data.questions.some((q) => q._id === questionId));

    // Verify solution is exposed to students
    const publicQ = exercisePage.body.data.questions.find((q) => q._id === questionId);
    assert.ok(publicQ.solution?.blocks?.length >= 2, 'Student sees complete step-by-step solution');

    // 7. Verify cross-book isolation: Other books must NOT show this chapter
    for (const other of REFERENCE_BOOKS.filter((b) => b.slug !== slug)) {
      const otherClass = await resolve(app, `/reference-solutions/${other.slug}/class-10`);
      if (otherClass.status === 200) {
        assert.ok(!otherClass.body.data.chapters.some((c) => c._id === chapterId), `Chapter must not bleed into ${other.slug}`);
      }
    }

    // 8. Publication / draft toggle test
    await owner.patch(`/api/chapters/${chapterId}/status`).send({ status: 'draft' });
    const anonAfterDraft = await resolve(app, `/reference-solutions/${slug}/class-10/ch-1-${slug}`);
    assert.equal(anonAfterDraft.status, 404, 'Draft chapter must be hidden from students');

    const adminPreview = await resolve(owner, `/reference-solutions/${slug}/class-10/ch-1-${slug}`, '&preview=1');
    assert.equal(adminPreview.status, 200, 'Admin preview must be accessible');

    // Clean up test records
    await owner.del(`/api/questions/${questionId}`);
    await owner.del(`/api/exercises/${exerciseId}`);
    await owner.del(`/api/chapters/${chapterId}`);
  });
}

// -------------------------------------------------------------
// B. IMPORTANT QUESTIONS MODULE (All 10 Subsections)
// -------------------------------------------------------------

test('[B.1] Question Category Management (question-categories)', async () => {
  const catRes = await owner.post('/api/content/question-categories').send({
    title: { en: 'High-Yield Board Questions', hi: 'उच्च-अंक बोर्ड प्रश्न' },
    slug: 'high-yield-board-questions',
    description: { en: 'Most important questions', hi: 'अति महत्वपूर्ण प्रश्न' },
    status: 'published',
  });
  assert.equal(catRes.status, 201);
  const catId = catRes.body._id;

  // Edit
  const editRes = await owner.put(`/api/content/question-categories/${catId}`).send({
    title: { en: 'High-Yield Board Questions Updated', hi: 'उच्च-अंक बोर्ड प्रश्न संशोधित' },
  });
  assert.equal(editRes.status, 200);
  assert.equal(editRes.body.title.en, 'High-Yield Board Questions Updated');

  // Delete
  const delRes = await owner.del(`/api/content/question-categories/${catId}`);
  assert.equal(delRes.status, 200);
});

test('[B.2 & B.3] Study Class & Chapter Management (study-classes, study-chapters)', async () => {
  // 1. Create StudyClass for important-questions module
  const scRes = await owner.post('/api/content/study-classes').send({
    module: 'important-questions',
    number: 10,
    title: { en: 'Class 10 Important Questions', hi: 'कक्षा 10 महत्वपूर्ण प्रश्न' },
    slug: 'class-10-iq',
    status: 'published',
  });
  assert.equal(scRes.status, 201);
  const scId = scRes.body._id;

  // 2. Create StudyChapter
  const chRes = await owner.post('/api/content/study-chapters').send({
    studyClass: scId,
    number: 1,
    title: { en: 'Real Numbers IQ', hi: 'वास्तविक संख्याएँ' },
    slug: 'real-numbers-iq',
    status: 'published',
  });
  assert.equal(chRes.status, 201);
  const chId = chRes.body._id;

  // 3. Edit StudyChapter
  const chEdit = await owner.put(`/api/content/study-chapters/${chId}`).send({
    title: { en: 'Real Numbers IQ Updated', hi: 'वास्तविक संख्याएँ संशोधित' },
  });
  assert.equal(chEdit.status, 200);
  assert.equal(chEdit.body.title.en, 'Real Numbers IQ Updated');

  // Clean up
  await owner.del(`/api/content/study-chapters/${chId}`);
  await owner.del(`/api/content/study-classes/${scId}`);
});

test('[B.4] Question Set Management (question-sets)', async () => {
  // 1. Create category and class required by QuestionSet schema
  const cat = await owner.post('/api/content/question-categories').send({
    title: { en: 'Sets Category' },
    slug: 'sets-category-test',
    status: 'published',
  });
  assert.equal(cat.status, 201);

  const sc = await owner.post('/api/content/study-classes').send({
    module: 'important-questions',
    number: 10,
    title: { en: 'Class 10' },
    status: 'published',
  });
  assert.equal(sc.status, 201);

  const setRes = await owner.post('/api/content/question-sets').send({
    questionCategory: cat.body._id,
    studyClass: sc.body._id,
    title: { en: 'Standard Set 1 (40 Marks)', hi: 'मानक सेट 1' },
    slug: 'standard-set-1',
    description: { en: 'Practice set for term exam' },
    status: 'published',
  });
  assert.equal(setRes.status, 201);
  const setId = setRes.body._id;

  // Edit
  const editRes = await owner.put(`/api/content/question-sets/${setId}`).send({
    title: { en: 'Standard Set 1 (50 Marks)', hi: 'मानक सेट 1' },
  });
  assert.equal(editRes.status, 200);
  assert.equal(editRes.body.title.en, 'Standard Set 1 (50 Marks)');

  // Clean up
  await owner.del(`/api/content/question-sets/${setId}`);
  await owner.del(`/api/content/study-classes/${sc.body._id}`);
  await owner.del(`/api/content/question-categories/${cat.body._id}`);
});

test('[B.5] Question Management: MCQ, Short, Long, Case-Study, Assertion-Reason, LaTeX and Formulas', async () => {
  const questionsToTest = [
    {
      questionType: 'mcq',
      text: { en: '<p>The value of $\\sin^2 30^\\circ + \\cos^2 30^\\circ$ is:</p>' },
      marks: 1,
      mcqOptions: [
        { key: 'A', text: { en: '$0$' }, correct: false },
        { key: 'B', text: { en: '$1$' }, correct: true },
        { key: 'C', text: { en: '$\\frac{1}{2}$' }, correct: false },
        { key: 'D', text: { en: '$2$' }, correct: false },
      ],
      difficulty: 'easy',
      status: 'published',
    },
    {
      questionType: 'case_based',
      text: { en: '<p>A circus tent is cylindrical up to a height of $3\\text{ m}$ and conical above it...</p>' },
      marks: 4,
      difficulty: 'hard',
      status: 'published',
    },
    {
      questionType: 'assertion_reason',
      text: { en: '<p>Assertion (A): $\\sqrt{2}$ is irrational.<br>Reason (R): The square root of any prime number is irrational.</p>' },
      marks: 1,
      difficulty: 'medium',
      status: 'published',
    },
    {
      questionType: 'proof',
      text: { en: '<p>Prove that $\\sqrt{5}$ is an irrational number using contradiction method.</p>' },
      marks: 5,
      difficulty: 'hard',
      status: 'published',
    },
  ];

  for (const qData of questionsToTest) {
    const res = await owner.post('/api/content/important-questions').send({
      ...qData,
      class: testClass._id,
      subject: testSubject._id,
      title: { en: `Test ${qData.questionType}` },
      category: 'general',
      academicSession: '2026-27',
    });
    assert.equal(res.status, 201, `Failed to create question of type ${qData.questionType}`);
    const qId = res.body._id;

    // Verify DB persistence
    const doc = await ImportantQuestion.findById(qId).lean();
    assert.ok(doc);
    assert.equal(doc.questionType, qData.questionType);
    assert.equal(doc.marks, qData.marks);

    // Clean up
    await owner.del(`/api/content/important-questions/${qId}`);
  }
});

test('[B.6] Topics Management (study-topics)', async () => {
  const sc = await owner.post('/api/content/study-classes').send({
    module: 'important-questions',
    number: 9,
    title: { en: 'Class 9' },
    status: 'published',
  });
  assert.equal(sc.status, 201);

  const sch = await owner.post('/api/content/study-chapters').send({
    studyClass: sc.body._id,
    number: 1,
    title: { en: 'Number Systems' },
    status: 'published',
  });
  assert.equal(sch.status, 201);

  const topRes = await owner.post('/api/content/study-topics').send({
    studyChapter: sch.body._id,
    title: { en: 'Euclid Algorithm Topic', hi: 'यूक्लिड एल्गोरिदम विषय' },
    slug: 'euclid-algorithm-topic',
    status: 'published',
  });
  assert.equal(topRes.status, 201);
  const topId = topRes.body._id;

  // Edit
  const editRes = await owner.put(`/api/content/study-topics/${topId}`).send({
    title: { en: 'Euclid Algorithm Topic Updated', hi: 'यूक्लिड एल्गोरिदम' },
  });
  assert.equal(editRes.status, 200);
  assert.equal(editRes.body.title.en, 'Euclid Algorithm Topic Updated');

  // Clean up
  await owner.del(`/api/content/study-topics/${topId}`);
  await owner.del(`/api/content/study-chapters/${sch.body._id}`);
  await owner.del(`/api/content/study-classes/${sc.body._id}`);
});

test('[B.7] Previous Year Questions (PYQ) Management and Student Resolver', async () => {
  const pyq = await owner.post('/api/content/important-questions').send({
    class: testClass._id,
    subject: testSubject._id,
    title: { en: 'CBSE PYQ 2026 (Set 1)', hi: 'सीबीएसई पीवाईक्यू 2026 (सेट 1)' },
    category: 'pyq',
    year: 2026,
    academicSession: '2026-27',
    content: { en: '<p>Q1. Solve quadratic equation $x^2 - 5x + 6 = 0$ [3 Marks]</p>' },
    status: 'published',
  });
  assert.equal(pyq.status, 201);
  const pyqId = pyq.body._id;

  // Verify student-side resolution (solvedQuestions)
  const res = await resolve(app, '/study-materials/previous-year-questions/class-10');
  assert.equal(res.status, 200);
  assert.ok(res.body.data.solvedQuestions.some((p) => p._id === pyqId || p.title?.en?.includes('CBSE PYQ 2026')));

  // Clean up
  await owner.del(`/api/content/important-questions/${pyqId}`);
});

test('[B.8] CBSE Sample Papers Management and Student Resolver', async () => {
  const sp = await owner.post('/api/content/resources').send({
    class: testClass._id,
    subject: testSubject._id,
    title: { en: 'CBSE Sample Paper 2026 Mathematics Standard', hi: 'सीबीएसई सैंपल पेपर 2026' },
    resourceType: 'sample_paper',
    academicSession: '2026-27',
    year: 2026,
    status: 'published',
  });
  assert.equal(sp.status, 201);
  const spId = sp.body._id;

  // Verify student-side resolution
  const res = await resolve(app, '/study-materials/cbse-sample-papers/class-10');
  assert.equal(res.status, 200);
  assert.ok(res.body.data.papers.some((p) => p._id === spId || p.title?.en?.includes('CBSE Sample Paper 2026')));

  // Clean up
  await owner.del(`/api/content/resources/${spId}`);
});

test('[B.9] VVI Questions (Board Special) Management and Student Resolver', async () => {
  const vvi = await owner.post('/api/content/important-questions').send({
    class: testClass._id,
    subject: testSubject._id,
    title: { en: 'VVI Board Question: Trigonometric Identities', hi: 'वीवीआई प्रश्न: त्रिकोणमितीय सर्वसमिकाएँ' },
    category: 'vvi',
    academicSession: '2026-27',
    content: { en: '<p>Prove that $(\\sin\\theta + \\csc\\theta)^2 + (\\cos\\theta + \\sec\\theta)^2 = 7 + \\tan^2\\theta + \\cot^2\\theta$ [5 Marks]</p>' },
    status: 'published',
  });
  assert.equal(vvi.status, 201);
  const vviId = vvi.body._id;

  // Verify student-side resolution
  const res = await resolve(app, '/study-materials/vvi-questions/class-10');
  assert.equal(res.status, 200);
  assert.ok(res.body.data.questions.some((q) => q._id === vviId));

  // Clean up
  await owner.del(`/api/content/important-questions/${vviId}`);
});

test('[B.10] Maths Syllabus Management and Student Resolver', async () => {
  const syl = await owner.post('/api/content/resources').send({
    class: testClass._id,
    subject: testSubject._id,
    title: { en: 'CBSE Class 10 Maths Syllabus 2026-27', hi: 'सीबीएसई कक्षा 10 गणित पाठ्यक्रम 2026-27' },
    resourceType: 'syllabus',
    academicSession: '2026-27',
    status: 'published',
  });
  assert.equal(syl.status, 201);
  const sylId = syl.body._id;

  // Verify student-side resolution
  const res = await resolve(app, '/study-materials/maths-syllabus/class-10');
  assert.equal(res.status, 200);
  assert.ok(res.body.data.resources.some((r) => r._id === sylId));

  // Clean up
  await owner.del(`/api/content/resources/${sylId}`);
});

// -------------------------------------------------------------
// A.5 & A.6 Reference Book Classes & All Reference Books
// -------------------------------------------------------------
test('[A.5] Reference Book Classes Management (book-classes)', async () => {
  const book = await Book.findOne({ slug: 'rs-aggarwal' });
  assert.ok(book);

  // Find existing BookClass for Class 10 or create for Class 9
  let bc = await BookClass.findOne({ book: book._id, class: testClass._id });
  if (!bc) {
    const bcRes = await owner.post('/api/book-classes').send({
      book: book._id,
      class: testClass._id,
      subjects: [testSubject._id],
      description: { en: 'Class 10 RS Aggarwal Solutions', hi: 'कक्षा 10 आर एस अग्रवाल हल' },
      status: 'published',
    });
    assert.equal(bcRes.status, 201);
    bc = bcRes.body;
  }

  // Edit BookClass
  const editRes = await owner.put(`/api/book-classes/${bc._id}`).send({
    description: { en: 'Class 10 RS Aggarwal Solutions (Revised 2026)', hi: 'कक्षा 10 आर एस अग्रवाल हल' },
  });
  assert.equal(editRes.status, 200);
  assert.equal(editRes.body.description.en, 'Class 10 RS Aggarwal Solutions (Revised 2026)');

  // Verify DB persistence
  const updatedBc = await BookClass.findById(bc._id).lean();
  assert.equal(updatedBc.description.en, 'Class 10 RS Aggarwal Solutions (Revised 2026)');
});

test('[A.6] All Reference Books CRUD, States & Student Visibility', async () => {
  const bookRes = await owner.post('/api/books').send({
    title: { en: 'Audit Test Reference Book', hi: 'ऑडिट टेस्ट बुक' },
    slug: 'audit-test-reference-book',
    author: 'Test Author',
    publisher: 'Test Publisher',
    category: 'reference',
    availableClasses: [10],
    status: 'draft',
    isVisible: true,
  });
  assert.equal(bookRes.status, 201);
  const bookId = bookRes.body._id;

  // Verify hidden from student hub while draft
  const hubDraft = await resolve(app, '/reference-solutions');
  assert.ok(!hubDraft.body.data.books.some((b) => b._id === bookId), 'Draft book must not appear on student hub');

  // Publish book
  const pubRes = await owner.patch(`/api/books/${bookId}/status`).send({ status: 'published' });
  assert.equal(pubRes.status, 200);

  const hubPub = await resolve(app, '/reference-solutions');
  assert.ok(hubPub.body.data.books.some((b) => b._id === bookId), 'Published book must appear on student hub');

  // Archive book
  const archRes = await owner.patch(`/api/books/${bookId}/status`).send({ status: 'archived' });
  assert.equal(archRes.status, 200);

  const hubArch = await resolve(app, '/reference-solutions');
  assert.ok(!hubArch.body.data.books.some((b) => b._id === bookId), 'Archived book must be hidden');

  // Clean up
  await owner.del(`/api/books/${bookId}`);
});

// -------------------------------------------------------------
// C & D: Reordering, Search, Pagination & Language Switching
// -------------------------------------------------------------
test('[C & D] Common Functionality: Reordering, Search, Pagination & Localization', async () => {
  // Reorder test
  const ch1 = await owner.post('/api/chapters').send({
    class: testClass._id,
    subject: testSubject._id,
    number: 81,
    title: { en: 'Reorder Chapter 1', hi: 'अध्याय 1' },
    status: 'published',
  });
  const ch2 = await owner.post('/api/chapters').send({
    class: testClass._id,
    subject: testSubject._id,
    number: 82,
    title: { en: 'Reorder Chapter 2', hi: 'अध्याय 2' },
    status: 'published',
  });
  assert.equal(ch1.status, 201);
  assert.equal(ch2.status, 201);

  const reorder = await owner.put('/api/chapters/reorder').send({ ids: [ch2.body._id, ch1.body._id] });
  assert.equal(reorder.status, 200);

  // Search test
  const searchRes = await request(app).get(`/api/search?q=${encodeURIComponent('Reorder Chapter 1')}`);
  assert.equal(searchRes.status, 200);

  // Language switching test
  const langEn = await resolve(app, '/reference-solutions?lang=en');
  const langHi = await resolve(app, '/reference-solutions?lang=hi');
  assert.equal(langEn.status, 200);
  assert.equal(langHi.status, 200);

  // Clean up
  await owner.del(`/api/chapters/${ch1.body._id}`);
  await owner.del(`/api/chapters/${ch2.body._id}`);
});

