import { startServer, stopServer, createAdmin, login } from './helpers.js';
import { before, after, test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import {
  parseQuestionPaperHtml,
  parseAndClassifyQuestions,
  classifyBilingualQuestionPaper,
  summarizeExtractedQuestions,
  getQuestionTypeBadge,
  resolveQuestionMarks,
  detectQuestionType,
  questionHtmlToPlainText,
} from '../../shared/questionClassifier.js';

let app, owner, cls, subject;

before(async () => {
  ({ app } = await startServer());
  await createAdmin({ email: 'qclassifier@test.local' });
  owner = await login(app, 'qclassifier@test.local');
  const subRes = await owner
    .post('/api/subjects')
    .send({ name: { en: 'Mathematics' }, slug: 'mathematics', isPublic: true, status: 'published' });
  assert.equal(subRes.status, 201, JSON.stringify(subRes.body));
  subject = subRes.body;

  const clsRes = await owner
    .post('/api/classes')
    .send({ number: 10, name: { en: 'Class 10' }, subjects: [subject._id], status: 'published' });
  assert.equal(clsRes.status, 201, JSON.stringify(clsRes.body));
  cls = clsRes.body;
});

after(stopServer);

test('1. Multiple questions with document title and separate solutions (exact prompt case)', () => {
  const html = [
    '<p>Algebraic Identities – Questions and Solutions</p>',
    '<p></p>',
    '<p>Question 1 [6 Marks]</p>',
    '<p>Prove that $(x+y)^3 = x^3 + y^3 + 3xy(x+y)$ and simplify $(2a+3b)^3$.</p>',
    '<p>Solution to Question 1</p>',
    '<p>Expanding $(x+y)^3 = (x+y)(x^2+2xy+y^2) = x^3+y^3+3xy(x+y)$.</p>',
    '<p></p>',
    '<p>Question 2 [3 Marks]</p>',
    '<p>Factorise $8x^3 + 27y^3$.</p>',
    '<p>Solution to Question 2</p>',
    '<p>$(2x)^3 + (3y)^3 = (2x+3y)(4x^2 - 6xy + 9y^2)$.</p>',
  ].join('');

  const items = parseAndClassifyQuestions(html);
  assert.equal(items.length, 2);

  assert.equal(items[0].questionNumber, '1');
  assert.equal(items[0].marks, 6);
  assert.equal(items[0].questionType, 'long');
  assert.doesNotMatch(items[0].questionHtml, /Algebraic Identities/);
  assert.match(items[0].questionHtml, /\(x\+y\)\^3/);
  assert.match(items[0].solutionHtml, /Solution to Question 1/);
  assert.match(items[0].solutionHtml, /Expanding/);
  assert.doesNotMatch(items[0].solutionHtml, /Factorise/);

  assert.equal(items[1].questionNumber, '2');
  assert.equal(items[1].marks, 3);
  assert.equal(items[1].questionType, 'short');
  assert.match(items[1].questionHtml, /Factorise/);
  assert.match(items[1].solutionHtml, /Solution to Question 2/);
  assert.match(items[1].solutionHtml, /\(2x\)\^3/);

  const summary = summarizeExtractedQuestions(items);
  assert.deepEqual(summary, { total: 2, vsa: 0, short: 1, long: 1, case_study: 0 });
  assert.equal(summary.vsa + summary.short + summary.long + summary.case_study, items.length);
});

test('2. One 6-mark question containing six sub-questions (i)-(vi) stays 1 long question', () => {
  const html = `
    <p>Algebraic Identities – Questions and Solutions</p>
    <h2>Question 1 [6 Marks]</h2>
    <p>Evaluate each of the following identities:</p>
    <p>(i) $(x + 4)(x + 10)$</p>
    <p>(ii) $(x + 8)(x - 10)$</p>
    <p>(iii) $(3x + 4)(3x - 5)$</p>
    <p>(iv) $(y^2 + \\frac{3}{2})(y^2 - \\frac{3}{2})$</p>
    <p>(v) $(3 - 2x)(3 + 2x)$</p>
    <p>(vi) $105 \\times 106$</p>
    <h3>Solution to Question 1</h3>
    <p>(i) Using $(x+a)(x+b) = x^2 + (a+b)x + ab = x^2 + 14x + 40$.</p>
    <p>(ii) $x^2 - 2x - 80$.</p>
    <p>(iii) $9x^2 - 3x - 20$.</p>
    <p>(iv) $y^4 - \\frac{9}{4}$.</p>
    <p>(v) $9 - 4x^2$.</p>
    <p>(vi) $(100+5)(100+6) = 11130$.</p>
  `;

  const items = parseAndClassifyQuestions(html);
  assert.equal(items.length, 1);
  assert.equal(items[0].questionNumber, '1');
  assert.equal(items[0].marks, 6);
  assert.equal(items[0].questionType, 'long');
  assert.match(items[0].questionHtml, /\(vi\)/);
  assert.match(items[0].solutionHtml, /11130/);
});

test('3. LaTeX fractions, multiline display math, and Tiptap math spans do not corrupt marks', () => {
  const html = `
    <p>Question 1 [5 Marks]</p>
    <p>Simplify $\\frac{x^2 - 1}{x - 1} + \\frac{1}{2}$ where $x \\neq 1$ and check for <span data-type="math" data-latex="\\frac{3}{4} = 0.75"></span>.</p>
    <p>$$\\n\\frac{a}{b} = \\frac{2}{3} \\implies 3a = 2b\\n$$</p>
    <p>Solution to Question 1</p>
    <p>Since $\\frac{x^2-1}{x-1} = x+1$, the value is $x + \\frac{3}{2}$ [1 Mark step note].</p>
    <p>Question 2 [2 Marks]</p>
    <p>Evaluate $\\sqrt[3]{8} + \\frac{1}{2}$.</p>
    <p>Solution to Question 2</p>
    <p>$2 + 0.5 = 2.5$.</p>
  `;

  const items = parseAndClassifyQuestions(html);
  assert.equal(items.length, 2);
  assert.equal(items[0].marks, 5);
  assert.equal(items[0].questionType, 'long');
  assert.equal(items[1].marks, 2);
  assert.equal(items[1].questionType, 'vsa');

  const mathOnlyCheck = resolveQuestionMarks('', 'Compute $\\frac{2}{3}$ [1 Mark] — wait math first $\\frac{5}{6}$');
  assert.equal(mathOnlyCheck.marks, 1);
  const pureMath = resolveQuestionMarks('', 'Find $\\frac{3}{4} = 0.75$ and $x^2 + 6 = 0$');
  assert.equal(pureMath.marks, null);
});

test('4. Markdown headings pasted inside HTML paragraphs or raw Markdown text', () => {
  const mdInHtml = [
    '<p>Chapter Practice Sheet</p>',
    '<p>## Question 1 [6 Marks]</p>',
    '<p>Derive the quadratic formula.</p>',
    '<p>### Solution to Question 1</p>',
    '<p>Complete the square.</p>',
    '<p>### Question 2 [3 Marks]</p>',
    '<p>Find the discriminant of $2x^2 - 4x + 3 = 0$.</p>',
    '<p>Solution to Question 2</p>',
    '<p>$D = (-4)^2 - 4(2)(3) = -8$.</p>',
  ].join('');

  const fromHtml = parseAndClassifyQuestions(mdInHtml);
  assert.equal(fromHtml.length, 2);
  assert.equal(fromHtml[0].marks, 6);
  assert.equal(fromHtml[0].questionType, 'long');
  assert.equal(fromHtml[1].marks, 3);
  assert.equal(fromHtml[1].questionType, 'short');
  assert.doesNotMatch(fromHtml[0].questionHtml, /Chapter Practice Sheet/);

  const rawMarkdown = [
    '# Sample Test Paper',
    '',
    '## Question 1 [6 Marks]',
    'Prove Pythagoras theorem.',
    '',
    '### Solution to Question 1',
    'Draw altitude from right angle vertex.',
    '',
    '### Question 2 [3 Marks]',
    'Find hypotenuse for legs 3 and 4.',
    '',
    'Solution to Question 2',
    '5 units.',
  ].join('\n');

  const fromRaw = parseAndClassifyQuestions(rawMarkdown);
  assert.equal(fromRaw.length, 2);
  assert.equal(fromRaw[0].marks, 6);
  assert.equal(fromRaw[1].marks, 3);
});

test('5. All supported heading formats without Markdown (Q1, Q.1, br-separated, bold, Hindi)', () => {
  const mixedContent = [
    '<p>Document Header: Board Revision<br>Q1 (5 Marks)<br>Prove that $\\sqrt{2}$ is irrational.<br>Solution to Q1<br>Assume $\\sqrt{2} = p/q$.</p>',
    '<p><strong>Q.2 [2 Marks]</strong></p>',
    '<p>Find HCF of 26 and 91.</p>',
    '<p><strong>Answer 2:</strong> 13.</p>',
    '<h3>Question 3 [6 Marks]</h3>',
    '<p>Solve the system graphically.</p>',
    '<h4>Solution:</h4>',
    '<p>Plot both lines.</p>',
  ].join('');

  const items = parseAndClassifyQuestions(mixedContent);
  assert.equal(items.length, 3);
  assert.equal(items[0].questionNumber, '1');
  assert.equal(items[0].marks, 5);
  assert.equal(items[0].questionType, 'long');
  assert.doesNotMatch(items[0].questionHtml, /Document Header/);

  assert.equal(items[1].questionNumber, '2');
  assert.equal(items[1].marks, 2);
  assert.equal(items[1].questionType, 'vsa');

  assert.equal(items[2].questionNumber, '3');
  assert.equal(items[2].marks, 6);
  assert.equal(items[2].questionType, 'long');

  const hindi = parseAndClassifyQuestions(
    '<p>प्रश्न 1 [6 अंक]</p><p>सिद्ध कीजिए।</p><p>हल 1:</p><p>उपपत्ति।</p>',
  );
  assert.equal(hindi.length, 1);
  assert.equal(hindi[0].marks, 6);
  assert.equal(hindi[0].questionType, 'long');
  assert.match(hindi[0].solutionHtml, /उपपत्ति/);
});

test('6. Case-study questions preserve total 4/5 marks and classify as case_study', () => {
  const html = `
    <p>SECTION E (Case Study Based Questions)</p>
    <p>Question 3 (Case Study) [4 Marks]</p>
    <p>A school is organizing a mathematics exhibition. Based on the seating layout shown in a grid:</p>
    <p>(i) Find the coordinates of the stage. [1 Mark]</p>
    <p>(ii) Find the distance between booths A and B. [1 Mark]</p>
    <p>(iii) Find the midpoint of AB. [2 Marks]</p>
    <p>OR</p>
    <p>Check whether A, B, C are collinear. [2 Marks]</p>
    <p>Solution to Question 3</p>
    <p>(i) $(2, 3)$ (ii) $5$ units (iii) $(4, 5)$.</p>
  `;

  const items = parseAndClassifyQuestions(html);
  assert.equal(items.length, 1);
  assert.equal(items[0].questionNumber, '3');
  assert.equal(items[0].marks, 4);
  assert.equal(items[0].questionType, 'case_study');
  assert.doesNotMatch(items[0].questionHtml, /SECTION E/);

  const multi = detectQuestionType('Case study based problem: Read the passage below. (i) ... (ii) ... (iii) ...', 4);
  assert.equal(multi.questionType, 'case_study');
});

test('7. Blank lines and horizontal separators (<hr>, ---, ***) inside and between questions', () => {
  const raw = [
    'CBSE Sample Exercise',
    '',
    '---',
    '',
    'Question 1 [2 Marks]',
    'Find the degree of polynomial $5x^3 + 4x^2 + 7x$.',
    '',
    'Solution to Question 1',
    'Step 1: Highest power of $x$ is $3$.',
    '---',
    'Step 2: Degree is $3$.',
    '',
    '***',
    '',
    'Question 2 [6 Marks]',
    'State and prove Basic Proportionality Theorem.',
    '',
    'Solution to Question 2',
    'Given $\\triangle ABC$ with $DE \\parallel BC$.',
  ].join('\n');

  const items = parseAndClassifyQuestions(raw);
  assert.equal(items.length, 2);
  assert.equal(items[0].marks, 2);
  assert.match(items[0].solutionHtml, /Step 2/);
  assert.equal(items[1].marks, 6);
  assert.match(items[1].questionHtml, /Basic Proportionality/);

  const htmlHr =
    '<p>Title Only</p><hr/><p>Question 1 [4 Marks]</p><p>Body 1</p><p>Solution 1:</p><p>Sol A</p><hr><p>Sol B</p><hr/><p>Question 2 [3 Marks]</p><p>Body 2</p>';
  const parsedHr = parseAndClassifyQuestions(htmlHr);
  assert.equal(parsedHr.length, 2);
  assert.match(parsedHr[0].solutionHtml, /Sol B/);
  assert.equal(parsedHr[1].marks, 3);
});

test('8. Manual overrides preservation, summary consistency, badges, and bilingual helper', () => {
  const html = `
    <p>Question 1 [6 Marks]</p><p>Long derivation</p>
    <p>Question 2 [3 Marks]</p><p>Short proof</p>
  `;
  const initial = parseAndClassifyQuestions(html);
  assert.equal(initial[0].confidence !== 'manual', true);

  // Non-manual edits in content must update cleanly on reparse; explicit manual flags stay pinned
  const editedHtml = `
    <p>Question 1 [5 Marks]</p><p>Updated derivation</p>
    <p>Question 2 [6 Marks]</p><p>Expanded proof</p>
  `;
  const overrides = [
    { ...initial[0], marks: 4, manualMarks: true, questionType: 'case_study', manualType: true, confidence: 'manual' },
    { ...initial[1] }, // non-manual: should NOT freeze previous 3M/short
  ];
  const reparsed = parseAndClassifyQuestions(editedHtml, overrides);
  assert.equal(reparsed.length, 2);
  assert.equal(reparsed[0].marks, 4);
  assert.equal(reparsed[0].questionType, 'case_study');
  assert.equal(reparsed[0].manualMarks, true);
  assert.equal(reparsed[0].manualType, true);
  assert.equal(reparsed[1].marks, 6);
  assert.equal(reparsed[1].questionType, 'long');
  assert.equal(Boolean(reparsed[1].manualMarks), false);

  const badge = getQuestionTypeBadge('case_study', 6);
  assert.equal(badge.label, 'Case Study');
  assert.equal(badge.marksText, '6M');

  const bilingual = classifyBilingualQuestionPaper({
    en: '<p>Question 1 [6 Marks]</p><p>Solve $x^2=9$.</p><p>Solution 1</p><p>$x=\\pm 3$.</p>',
    hi: '<p>प्रश्न 1 [6 अंक]</p><p>$x^2=9$ हल करें।</p><p>हल 1</p><p>$x=\\pm 3$.</p>',
  });
  assert.equal(bilingual.length, 1);
  assert.equal(bilingual[0].marks, 6);
  assert.equal(typeof bilingual[0].questionHtml, 'object');
  assert.match(questionHtmlToPlainText(bilingual[0].questionHtml.en), /Solve/);
  assert.match(questionHtmlToPlainText(bilingual[0].questionHtml.hi), /हल करें/);
});

test('9. End-to-end API create, server auto-classification, manual override update, and student resolve', async () => {
  const createRes = await owner.post('/api/important-questions').send({
    title: { en: 'CBSE Sample Paper 2027', hi: 'सीबीएसई सैंपल पेपर 2027' },
    category: 'sample_paper',
    class: cls._id,
    subject: subject._id,
    academicSession: '2026-27',
    year: 2027,
    status: 'published',
    content: {
      en: [
        '<p>Algebraic Identities – Questions and Solutions</p>',
        '<p>Question 1 [6 Marks]</p>',
        '<p>Factorise $x^3 - 23x^2 + 142x - 120$.</p>',
        '<p>Solution to Question 1</p>',
        '<p>$(x - 1)(x - 10)(x - 12)$.</p>',
        '<p>Question 2 [3 Marks]</p>',
        '<p>Evaluate $99^3$ using identity.</p>',
        '<p>Solution to Question 2</p>',
        '<p>$(100 - 1)^3 = 970299$.</p>',
      ].join(''),
      hi: '',
    },
  });
  assert.equal(createRes.status, 201, JSON.stringify(createRes.body));
  const created = createRes.body;

  assert.equal(created.extractedQuestions.length, 2);
  assert.equal(created.extractedQuestions[0].questionNumber, '1');
  assert.equal(created.extractedQuestions[0].marks, 6);
  assert.equal(created.extractedQuestions[0].questionType, 'long');
  assert.match(created.extractedQuestions[0].solutionHtml, /x - 10/);

  assert.equal(created.extractedQuestions[1].questionNumber, '2');
  assert.equal(created.extractedQuestions[1].marks, 3);
  assert.equal(created.extractedQuestions[1].questionType, 'short');
  assert.match(created.extractedQuestions[1].solutionHtml, /970299/);

  // Student-facing endpoint receives both separated questions and solutions
  const studentRes = await request(app)
    .get('/api/public/resolve')
    .query({ path: '/study-materials/cbse-sample-papers/class-10', session: '2026-27', lang: 'en' });
  assert.equal(studentRes.status, 200, JSON.stringify(studentRes.body));
  const samplePaper = studentRes.body.data.questions.find((p) => p._id === String(created._id));
  assert.ok(samplePaper);
  assert.equal(samplePaper.extractedQuestions.length, 2);
  assert.equal(samplePaper.extractedQuestions[0].marks, 6);
  assert.equal(samplePaper.extractedQuestions[1].marks, 3);

  // Manual override persisted via PUT + preserved when updating paper content without extractedQuestions
  const manualOverrides = [
    { ...created.extractedQuestions[0], marks: 5, manualMarks: true, confidence: 'manual' },
    created.extractedQuestions[1],
  ];
  const overrideRes = await owner
    .put(`/api/important-questions/${created._id}`)
    .send({ extractedQuestions: manualOverrides });
  assert.equal(overrideRes.status, 200, JSON.stringify(overrideRes.body));
  assert.equal(overrideRes.body.extractedQuestions[0].marks, 5);
  assert.equal(overrideRes.body.extractedQuestions[0].manualMarks, true);

  const editContentRes = await owner.patch(`/api/important-questions/${created._id}`).send({
    content: {
      en: `${created.content.en}<p>Question 3 [2 Marks]</p><p>Evaluate $101^2$.</p><p>Solution to Question 3</p><p>10201.</p>`,
      hi: '',
    },
  });
  assert.equal(editContentRes.status, 200, JSON.stringify(editContentRes.body));
  assert.equal(editContentRes.body.extractedQuestions.length, 3);
  assert.equal(editContentRes.body.extractedQuestions[0].marks, 5);
  assert.equal(editContentRes.body.extractedQuestions[0].manualMarks, true);
  assert.equal(editContentRes.body.extractedQuestions[2].marks, 2);
  assert.equal(editContentRes.body.extractedQuestions[2].questionType, 'vsa');
});

test('10. Hindi solution headers (प्रश्न 1 का हल / प्र. 2 का उत्तर) attach to parent question and never split as separate questions', () => {
  const hiHtml = [
    '<h2>प्रश्न 1 [6 अंक]</h2>',
    '<p>$x^2 - 5x + 6 = 0$ के मूल ज्ञात कीजिए।</p>',
    '<h3>प्रश्न 1 का हल</h3>',
    '<p>गुणनखंड करने पर $(x-2)(x-3)=0$ प्राप्त होता है।</p>',
    '<h2>प्रश्न 2 [3 अंक]</h2>',
    '<p>सिद्ध कीजिए कि $\\sqrt{2}$ एक अपरिमेय संख्या है।</p>',
    '<h3>प्र. 2 का उत्तर</h3>',
    '<p>मान लीजिए $\\sqrt{2} = \\frac{p}{q}$ है।</p>',
  ].join('');

  const items = parseAndClassifyQuestions(hiHtml);
  assert.equal(items.length, 2);
  assert.equal(items[0].questionNumber, '1');
  assert.equal(items[0].marks, 6);
  assert.equal(items[0].questionType, 'long');
  assert.match(items[0].solutionHtml, /प्रश्न 1 का हल/);
  assert.equal(items[1].questionNumber, '2');
  assert.equal(items[1].marks, 3);
  assert.equal(items[1].questionType, 'short');
  assert.match(items[1].solutionHtml, /प्र\. 2 का उत्तर/);
});
