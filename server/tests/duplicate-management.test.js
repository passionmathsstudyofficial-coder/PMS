import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { createAdmin, login, PASSWORD, startServer, stopServer } from './helpers.js';
import { resolvePath } from '../src/services/publicContent.js';

let app;
let owner;
const created = {};

const publishBase = async () => {
  await createAdmin({ email: 'dup-owner@pms.local', role: 'superadmin', password: PASSWORD });
  owner = await login(app, 'dup-owner@pms.local');

  const cls9 = await owner.post('/api/classes').send({
    number: 9,
    name: { en: 'Class 9', hi: 'कक्षा 9' },
    slug: 'class-9',
    status: 'published',
    isVisible: true,
  });
  assert.equal(cls9.status, 201, JSON.stringify(cls9.body));

  const cls8 = await owner.post('/api/classes').send({
    number: 8,
    name: { en: 'Class 8', hi: 'कक्षा 8' },
    slug: 'class-8',
    status: 'published',
    isVisible: true,
  });
  assert.equal(cls8.status, 201, JSON.stringify(cls8.body));

  const maths = await owner.post('/api/subjects').send({
    name: { en: 'Mathematics', hi: 'गणित' },
    slug: 'maths',
    isPublic: true,
    status: 'published',
    isVisible: true,
  });
  assert.equal(maths.status, 201, JSON.stringify(maths.body));

  await owner.put(`/api/classes/${cls9.body._id}`).send({ subjects: [maths.body._id] });
  await owner.put(`/api/classes/${cls8.body._id}`).send({ subjects: [maths.body._id] });

  const books = {};
  for (const [slug, enTitle] of [
    ['rs-aggarwal', 'R.S. Aggarwal'],
    ['rd-sharma', 'R.D. Sharma'],
    ['ml-aggarwal', 'M.L. Aggarwal'],
    ['kc-sinha-maths', 'K.C. Sinha Mathematics'],
  ]) {
    const b = await owner.post('/api/books').send({
      title: { en: enTitle, hi: enTitle },
      slug,
      category: 'reference',
      availableClasses: [8],
      status: 'published',
      isVisible: true,
    });
    assert.equal(b.status, 201, `${slug}: ${JSON.stringify(b.body)}`);
    books[slug] = b.body;
  }

  created.cls9 = cls9.body;
  created.cls8 = cls8.body;
  created.maths = maths.body;
  created.books = books;
};

before(async () => {
  ({ app } = await startServer());
  await publishBase();
});

after(async () => {
  await stopServer();
});

test('Class / BookClass scoping: allows same class across all reference books and rejects duplicate in same book', async () => {
  const rs = created.books['rs-aggarwal'];
  const rd = created.books['rd-sharma'];

  // Duplicate Class 8 inside R.S. Aggarwal rejected
  const dupBc = await owner.post(`/api/books/${rs._id}/classes`).send({
    classId: created.cls8._id,
    slug: 'class-8',
    status: 'published',
  });
  assert.equal(dupBc.status, 409, JSON.stringify(dupBc.body));

  // Create a brand new Class 10 and assign it independently to R.S. Aggarwal & R.D. Sharma -> both 201
  const cls10 = await owner.post('/api/classes').send({
    number: 10,
    name: { en: 'Class 10', hi: 'कक्षा 10' },
    slug: 'class-10',
    subjects: [created.maths._id],
    status: 'published',
    isVisible: true,
  });
  assert.equal(cls10.status, 201, JSON.stringify(cls10.body));

  const addRs10 = await owner.post(`/api/books/${rs._id}/classes`).send({
    classId: cls10.body._id,
    slug: 'class-10',
    status: 'published',
    isVisible: true,
  });
  assert.equal(addRs10.status, 201, JSON.stringify(addRs10.body));

  const addRd10 = await owner.post(`/api/books/${rd._id}/classes`).send({
    classId: cls10.body._id,
    slug: 'class-10',
    status: 'published',
    isVisible: true,
  });
  assert.equal(addRd10.status, 201, JSON.stringify(addRd10.body));

  // Verify duplicate Class 10 inside R.S. Aggarwal rejected
  const dupRs10 = await owner.post(`/api/books/${rs._id}/classes`).send({
    classId: cls10.body._id,
    slug: 'class-10',
    status: 'published',
  });
  assert.equal(dupRs10.status, 409, JSON.stringify(dupRs10.body));

  // Verify Class 8, Class 9, and Class 10 exist independently in R.D. Sharma without conflict with R.S. Aggarwal
  const rdList = await owner.get(`/api/books/${rd._id}/classes?scope=admin`);
  assert.equal(rdList.status, 200);
  assert.equal(rdList.body.items.length, 3);

  // Genuine duplicate ClassLevel number 8 rejected
  const dupClass = await owner.post('/api/classes').send({ number: 8, name: { en: 'Dup 8' }, slug: 'class-8-dup' });
  assert.equal(dupClass.status, 409);
});

test('Volume scoping: allows Volume 1 across NCERT, multiple Ref Books, and multiple Sessions, while blocking same-scope duplicates', async () => {
  const rs = created.books['rs-aggarwal'];
  const rd = created.books['rd-sharma'];

  // NCERT Class 9 Vol 1 & Vol 2
  const ncertVol1 = await owner.post('/api/book-parts').send({
    book: null,
    class: created.cls9._id,
    kind: 'volume',
    number: 1,
    slug: 'volume-1',
    title: { en: 'Volume 1', hi: 'वॉल्यूम 1' },
    academicSession: '2026-27',
    status: 'published',
    isVisible: true,
  });
  assert.equal(ncertVol1.status, 201, JSON.stringify(ncertVol1.body));

  const ncertVol2 = await owner.post('/api/book-parts').send({
    book: null,
    class: created.cls9._id,
    kind: 'volume',
    number: 2,
    slug: 'volume-2',
    title: { en: 'Volume 2', hi: 'वॉल्यूम 2' },
    academicSession: '2026-27',
    status: 'published',
    isVisible: true,
  });
  assert.equal(ncertVol2.status, 201, JSON.stringify(ncertVol2.body));

  // Reference books R.S. Aggarwal & R.D. Sharma Class 8 both get Volume 1 & Volume 2
  const rsVol1 = await owner.post('/api/book-parts').send({
    book: rs._id,
    class: created.cls8._id,
    kind: 'volume',
    number: 1,
    slug: 'volume-1',
    title: { en: 'Volume 1', hi: 'वॉल्यूम 1' },
    academicSession: '2026-27',
    status: 'published',
    isVisible: true,
  });
  assert.equal(rsVol1.status, 201, JSON.stringify(rsVol1.body));

  const rsVol2 = await owner.post('/api/book-parts').send({
    book: rs._id,
    class: created.cls8._id,
    kind: 'volume',
    number: 2,
    slug: 'volume-2',
    title: { en: 'Volume 2', hi: 'वॉल्यूम 2' },
    academicSession: '2026-27',
    status: 'published',
    isVisible: true,
  });
  assert.equal(rsVol2.status, 201, JSON.stringify(rsVol2.body));

  const rdVol1 = await owner.post('/api/book-parts').send({
    book: rd._id,
    class: created.cls8._id,
    kind: 'volume',
    number: 1,
    slug: 'volume-1',
    title: { en: 'Volume 1', hi: 'वॉल्यूम 1' },
    academicSession: '2026-27',
    status: 'published',
    isVisible: true,
  });
  assert.equal(rdVol1.status, 201, JSON.stringify(rdVol1.body));

  // Same Volume 1 in different academic session is allowed
  const rsVol1PrevSession = await owner.post('/api/book-parts').send({
    book: rs._id,
    class: created.cls8._id,
    kind: 'volume',
    number: 1,
    slug: 'volume-1',
    title: { en: 'Volume 1 (2025-26)', hi: 'वॉल्यूम 1' },
    academicSession: '2025-26',
    status: 'published',
    isVisible: true,
  });
  assert.equal(rsVol1PrevSession.status, 201, JSON.stringify(rsVol1PrevSession.body));

  // En-dash vs hyphen academicSession normalizes and detects genuine duplicate inside R.S. Aggarwal 2026-27
  const dupVol = await owner.post('/api/book-parts').send({
    book: rs._id,
    class: created.cls8._id,
    kind: 'volume',
    number: 1,
    slug: 'volume-1-duplicate',
    title: { en: 'Dup Vol 1' },
    academicSession: '2026–27',
    status: 'published',
  });
  assert.equal(dupVol.status, 409, JSON.stringify(dupVol.body));

  // Duplicate volume slug in same scope also rejected
  const dupVolSlug = await owner.post('/api/book-parts').send({
    book: rs._id,
    class: created.cls8._id,
    kind: 'volume',
    number: 9,
    slug: 'volume-1',
    title: { en: 'Vol 9 reusing slug' },
    academicSession: '2026-27',
    status: 'published',
  });
  assert.equal(dupVolSlug.status, 409, JSON.stringify(dupVolSlug.body));

  created.ncertVol1 = ncertVol1.body;
  created.ncertVol2 = ncertVol2.body;
  created.rsVol1 = rsVol1.body;
  created.rsVol2 = rsVol2.body;
  created.rdVol1 = rdVol1.body;
});

test('Part scoping: allows Part 1 across Vol 1 & Vol 2 and different books while blocking same-volume duplicates', async () => {
  const rs = created.books['rs-aggarwal'];

  const rsVol1Part1 = await owner.post('/api/book-parts').send({
    book: rs._id,
    class: created.cls8._id,
    volume: created.rsVol1._id,
    kind: 'part',
    number: 1,
    slug: 'part-1',
    title: { en: 'Part 1', hi: 'भाग 1' },
    academicSession: '2026-27',
    status: 'published',
    isVisible: true,
  });
  assert.equal(rsVol1Part1.status, 201, JSON.stringify(rsVol1Part1.body));

  const rsVol1Part2 = await owner.post('/api/book-parts').send({
    book: rs._id,
    class: created.cls8._id,
    volume: created.rsVol1._id,
    kind: 'part',
    number: 2,
    slug: 'part-2',
    title: { en: 'Part 2', hi: 'भाग 2' },
    academicSession: '2026-27',
    status: 'published',
    isVisible: true,
  });
  assert.equal(rsVol1Part2.status, 201, JSON.stringify(rsVol1Part2.body));

  // Part 1 inside Volume 2 MUST be allowed even with number: 1 and slug: 'part-1'!
  const rsVol2Part1 = await owner.post('/api/book-parts').send({
    book: rs._id,
    class: created.cls8._id,
    volume: created.rsVol2._id,
    kind: 'part',
    number: 1,
    slug: 'part-1',
    title: { en: 'Part 1', hi: 'भाग 1' },
    academicSession: '2026-27',
    status: 'published',
    isVisible: true,
  });
  assert.equal(rsVol2Part1.status, 201, JSON.stringify(rsVol2Part1.body));

  // Genuine duplicate Part 1 inside Vol 1 rejected
  const dupPart = await owner.post('/api/book-parts').send({
    book: rs._id,
    class: created.cls8._id,
    volume: created.rsVol1._id,
    kind: 'part',
    number: 1,
    slug: 'part-1-dup',
    title: { en: 'Part 1 Duplicate' },
    academicSession: '2026-27',
    status: 'published',
  });
  assert.equal(dupPart.status, 409, JSON.stringify(dupPart.body));

  // Cross-book parent mismatch (R.D. Sharma Part pointing to R.S. Aggarwal Volume) rejected
  const crossPart = await owner.post('/api/book-parts').send({
    book: created.books['rd-sharma']._id,
    class: created.cls8._id,
    volume: created.rsVol1._id,
    kind: 'part',
    number: 1,
    slug: 'part-1',
    status: 'published',
  });
  assert.equal(crossPart.status, 400, JSON.stringify(crossPart.body));

  created.rsVol1Part1 = rsVol1Part1.body;
  created.rsVol1Part2 = rsVol1Part2.body;
  created.rsVol2Part1 = rsVol2Part1.body;
});

test('Chapter scoping & student URLs: NCERT Vol 1 vs Vol 2 and Ref Vol+Part combinations work with same numbers & slugs', async () => {
  const rs = created.books['rs-aggarwal'];

  // Screenshot exact regression: Class 9 NCERT Vol 1 Ch 1 "real-number" -> Vol 2 Ch 1 "real-number" (and without slug)
  const ncertV1C1 = await owner.post('/api/chapters').send({
    class: created.cls9._id,
    subject: created.maths._id,
    book: null,
    volume: created.ncertVol1._id,
    part: null,
    number: 1,
    title: { en: 'Real Numbers', hi: 'वास्तविक संख्याएँ' },
    slug: 'real-number',
    academicSession: '2026-27',
    status: 'published',
    isVisible: true,
  });
  assert.equal(ncertV1C1.status, 201, JSON.stringify(ncertV1C1.body));

  const ncertV2C1 = await owner.post('/api/chapters').send({
    class: created.cls9._id,
    subject: created.maths._id,
    book: null,
    volume: created.ncertVol2._id,
    part: null,
    number: 1,
    title: { en: 'real number', hi: 'वास्तविक संख्याएँ (Vol 2)' },
    slug: 'real-number',
    academicSession: '2026-27',
    status: 'published',
    isVisible: true,
  });
  assert.equal(ncertV2C1.status, 201, JSON.stringify(ncertV2C1.body));

  // Same chapter number 2 in Vol 2 with blank slug -> auto-generates cleanly without conflicting with Vol 1
  const ncertV1C2 = await owner.post('/api/chapters').send({
    class: created.cls9._id,
    subject: created.maths._id,
    book: null,
    volume: created.ncertVol1._id,
    number: 2,
    title: { en: 'Polynomials', hi: 'बहुपद' },
    status: 'published',
    isVisible: true,
  });
  assert.equal(ncertV1C2.status, 201, JSON.stringify(ncertV1C2.body));

  const ncertV2C2 = await owner.post('/api/chapters').send({
    class: created.cls9._id,
    subject: created.maths._id,
    book: null,
    volume: created.ncertVol2._id,
    number: 2,
    title: { en: 'Polynomials Vol 2', hi: 'बहुपद वॉल्यूम 2' },
    status: 'published',
    isVisible: true,
  });
  assert.equal(ncertV2C2.status, 201, JSON.stringify(ncertV2C2.body));

  // Genuine duplicate inside NCERT Class 9 Vol 2 rejected (both number 1 and slug 'real-number')
  const ncertDupNum = await owner.post('/api/chapters').send({
    class: created.cls9._id,
    subject: created.maths._id,
    book: null,
    volume: created.ncertVol2._id,
    number: 1,
    title: { en: 'Duplicate Number' },
    slug: 'unique-slug-99',
    status: 'published',
  });
  assert.equal(ncertDupNum.status, 409, JSON.stringify(ncertDupNum.body));

  const ncertDupSlug = await owner.post('/api/chapters').send({
    class: created.cls9._id,
    subject: created.maths._id,
    book: null,
    volume: created.ncertVol2._id,
    number: 99,
    title: { en: 'Duplicate Slug' },
    slug: 'real-number',
    status: 'published',
  });
  assert.equal(ncertDupSlug.status, 409, JSON.stringify(ncertDupSlug.body));

  // Reference book R.S. Aggarwal Class 8:
  // Vol 1 -> Part 1 -> Ch 1 ('real-number')
  // Vol 1 -> Part 2 -> Ch 1 ('real-number')
  // Vol 2 -> Part 1 -> Ch 1 ('real-number')
  // Vol 1 -> standalone Ch 1 ('real-number')
  const rsV1P1C1 = await owner.post(`/api/books/${rs._id}/chapters`).send({
    class: created.cls8._id,
    subject: created.maths._id,
    volume: created.rsVol1._id,
    part: created.rsVol1Part1._id,
    number: 1,
    title: { en: 'Rational Numbers V1P1', hi: 'परिमेय संख्याएँ V1P1' },
    slug: 'real-number',
    status: 'published',
    isVisible: true,
  });
  assert.equal(rsV1P1C1.status, 201, JSON.stringify(rsV1P1C1.body));

  const rsV1P2C1 = await owner.post('/api/chapters').send({
    book: rs._id,
    class: created.cls8._id,
    subject: created.maths._id,
    volume: created.rsVol1._id,
    part: created.rsVol1Part2._id,
    number: 1,
    title: { en: 'Rational Numbers V1P2', hi: 'परिमेय संख्याएँ V1P2' },
    slug: 'real-number',
    status: 'published',
    isVisible: true,
  });
  assert.equal(rsV1P2C1.status, 201, JSON.stringify(rsV1P2C1.body));

  const rsV2P1C1 = await owner.post('/api/chapters').send({
    book: rs._id,
    class: created.cls8._id,
    subject: created.maths._id,
    volume: created.rsVol2._id,
    part: created.rsVol2Part1._id,
    number: 1,
    title: { en: 'Rational Numbers V2P1', hi: 'परिमेय संख्याएँ V2P1' },
    slug: 'real-number',
    status: 'published',
    isVisible: true,
  });
  assert.equal(rsV2P1C1.status, 201, JSON.stringify(rsV2P1C1.body));

  const rsV1StandaloneC1 = await owner.post('/api/chapters').send({
    book: rs._id,
    class: created.cls8._id,
    subject: created.maths._id,
    volume: created.rsVol1._id,
    part: null,
    number: 1,
    title: { en: 'Standalone in V1', hi: 'वॉल्यूम 1 स्वतंत्र' },
    slug: 'real-number',
    status: 'published',
    isVisible: true,
  });
  assert.equal(rsV1StandaloneC1.status, 201, JSON.stringify(rsV1StandaloneC1.body));

  // Verify NCERT student URL resolution keeps volumes isolated (including prev/next siblings!)
  const resolvedNcertV1 = await resolvePath('/class-9/maths/volume-1/real-number');
  assert.equal(resolvedNcertV1.data.chapter._id.toString(), ncertV1C1.body._id);
  assert.equal(resolvedNcertV1.data.next?.url, `/class-9/maths/volume-1/${ncertV1C2.body.slug}`);

  const resolvedNcertV2 = await resolvePath('/class-9/maths/volume-2/real-number');
  assert.equal(resolvedNcertV2.data.chapter._id.toString(), ncertV2C1.body._id);
  assert.equal(resolvedNcertV2.data.next?.url, `/class-9/maths/volume-2/${ncertV2C2.body.slug}`);

  // Verify Reference book Volume hub, Part hub, and nested Chapter URLs resolve uniquely with no content mixing
  const refVolHub = await resolvePath('/reference-solutions/rs-aggarwal/class-8/volume-1');
  assert.equal(refVolHub.data.level, 'part');
  assert.equal(refVolHub.data.parts.length, 2);

  const refV1P1 = await resolvePath('/reference-solutions/rs-aggarwal/class-8/volume-1/part-1/real-number');
  assert.equal(refV1P1.data.chapter._id.toString(), rsV1P1C1.body._id);

  const refV1P2 = await resolvePath('/reference-solutions/rs-aggarwal/class-8/volume-1/part-2/real-number');
  assert.equal(refV1P2.data.chapter._id.toString(), rsV1P2C1.body._id);

  const refV2P1 = await resolvePath('/reference-solutions/rs-aggarwal/class-8/volume-2/part-1/real-number');
  assert.equal(refV2P1.data.chapter._id.toString(), rsV2P1C1.body._id);

  const refV1Direct = await resolvePath('/reference-solutions/rs-aggarwal/class-8/volume-1/real-number');
  assert.equal(refV1Direct.data.chapter._id.toString(), rsV1StandaloneC1.body._id);

  created.ncertV1C1 = ncertV1C1.body;
  created.ncertV2C1 = ncertV2C1.body;
  created.rsV1P1C1 = rsV1P1C1.body;
  created.rsV2P1C1 = rsV2P1C1.body;
});

test('Exercise, Question, Topic, Note & ImportantQuestion scoping + cross-parent validation', async () => {
  // Exercise 1.1 allowed in NCERT Vol 1 Ch 1, NCERT Vol 2 Ch 1, AND R.S. Aggarwal Vol 1 Part 1 Ch 1
  const exNcert1 = await owner.post('/api/exercises').send({
    chapter: created.ncertV1C1._id,
    number: '1.1',
    slug: 'prashnavali-1-1',
    status: 'published',
    isVisible: true,
  });
  assert.equal(exNcert1.status, 201, JSON.stringify(exNcert1.body));

  const exNcert2 = await owner.post(`/api/chapters/${created.ncertV2C1._id}/exercises`).send({
    number: '1.1',
    slug: 'prashnavali-1-1',
    status: 'published',
    isVisible: true,
  });
  assert.equal(exNcert2.status, 201, JSON.stringify(exNcert2.body));
  assert.equal(exNcert2.body.book ?? null, null);

  const exRs = await owner.post('/api/exercises').send({
    chapter: created.rsV1P1C1._id,
    number: '1.1',
    slug: 'exercise-1-1',
    status: 'published',
    isVisible: true,
  });
  assert.equal(exRs.status, 201, JSON.stringify(exRs.body));
  assert.equal(String(exRs.body.book?._id || exRs.body.book), created.books['rs-aggarwal']._id);

  // Genuine duplicate Exercise 1.1 in same chapter rejected
  const dupEx = await owner.post('/api/exercises').send({
    chapter: created.ncertV1C1._id,
    number: '1.1',
    slug: 'prashnavali-1-1-dup',
    status: 'published',
  });
  assert.equal(dupEx.status, 409, JSON.stringify(dupEx.body));

  // Cross-book mismatch rejected on Exercise create
  const crossEx = await owner.post('/api/exercises').send({
    chapter: created.rsV1P1C1._id,
    book: created.books['rd-sharma']._id,
    number: '1.2',
    status: 'published',
  });
  assert.equal(crossEx.status, 400, JSON.stringify(crossEx.body));

  // Question 1 allowed in both exercises, blocked if duplicate inside same exercise
  const q1 = await owner.post(`/api/exercises/${exNcert1.body._id}/questions`).send({
    number: '1',
    text: { en: '<p>NCERT V1 Q1</p>', hi: '<p>एनसीईआरटी V1 प्रश्न 1</p>' },
    status: 'published',
    isVisible: true,
  });
  assert.equal(q1.status, 201, JSON.stringify(q1.body));

  const q2 = await owner.post('/api/questions').send({
    exercise: exNcert2.body._id,
    number: '1',
    text: { en: '<p>NCERT V2 Q1</p>', hi: '<p>एनसीईआरटी V2 प्रश्न 1</p>' },
    status: 'published',
    isVisible: true,
  });
  assert.equal(q2.status, 201, JSON.stringify(q2.body));

  const dupQ = await owner.post('/api/questions').send({
    exercise: exNcert1.body._id,
    number: '1',
    text: { en: '<p>Duplicate Q1</p>' },
    slug: 'prashn-1-dup',
    status: 'published',
  });
  assert.equal(dupQ.status, 409, JSON.stringify(dupQ.body));

  // Verify student URLs resolve each exercise & question without mixing
  const resolvedExV2 = await resolvePath('/class-9/maths/volume-2/real-number/prashnavali-1-1');
  assert.equal(resolvedExV2.data.exercise._id.toString(), exNcert2.body._id);
  const resolvedQV2 = await resolvePath('/class-9/maths/volume-2/real-number/prashnavali-1-1/prashn-1');
  assert.equal(resolvedQV2.data.question._id.toString(), q2.body._id);

  const resolvedRsQ = await resolvePath('/reference-solutions/rs-aggarwal/class-8/volume-1/part-1/real-number/exercise-1-1');
  assert.equal(resolvedRsQ.data.exercise._id.toString(), exRs.body._id);

  // Topics, Notes & ImportantQuestions allow identical title & slug across Vol 1 / Vol 2 / different Books!
  const tp1 = await owner.post('/api/topics').send({
    chapter: created.ncertV1C1._id,
    number: 1,
    title: { en: 'Euclid Division Lemma', hi: 'यूक्लिड विभाजन प्रमेयिका' },
    slug: 'euclid-lemma',
    status: 'published',
    isVisible: true,
  });
  assert.equal(tp1.status, 201, JSON.stringify(tp1.body));

  const tp2 = await owner.post('/api/topics').send({
    chapter: created.ncertV2C1._id,
    number: 1,
    title: { en: 'Euclid Division Lemma', hi: 'यूक्लिड विभाजन प्रमेयिका' },
    slug: 'euclid-lemma',
    status: 'published',
    isVisible: true,
  });
  assert.equal(tp2.status, 201, JSON.stringify(tp2.body));

  const dupTp = await owner.post('/api/topics').send({
    chapter: created.ncertV1C1._id,
    number: 1,
    title: { en: 'Other Topic Same Number' },
    slug: 'other-topic',
    status: 'published',
  });
  assert.equal(dupTp.status, 409, JSON.stringify(dupTp.body));

  const noteV1 = await owner.post('/api/notes').send({
    class: created.cls9._id,
    subject: created.maths._id,
    chapter: created.ncertV1C1._id,
    title: { en: 'Chapter Summary Notes', hi: 'सारांश नोट्स' },
    slug: 'summary-notes',
    content: { en: '<p>Vol 1 notes</p>' },
    status: 'published',
  });
  assert.equal(noteV1.status, 201, JSON.stringify(noteV1.body));

  const noteV2 = await owner.post('/api/notes').send({
    class: created.cls9._id,
    subject: created.maths._id,
    chapter: created.ncertV2C1._id,
    title: { en: 'Chapter Summary Notes', hi: 'सारांश नोट्स' },
    slug: 'summary-notes',
    content: { en: '<p>Vol 2 notes</p>' },
    status: 'published',
  });
  assert.equal(noteV2.status, 201, JSON.stringify(noteV2.body));

  const dupNoteSameChapter = await owner.post('/api/notes').send({
    class: created.cls9._id,
    subject: created.maths._id,
    chapter: created.ncertV1C1._id,
    title: { en: 'Chapter Summary Notes Duplicate' },
    slug: 'summary-notes',
    status: 'published',
  });
  assert.equal(dupNoteSameChapter.status, 409, JSON.stringify(dupNoteSameChapter.body));

  const iqRs = await owner.post('/api/important-questions').send({
    book: created.books['rs-aggarwal']._id,
    class: created.cls8._id,
    subject: created.maths._id,
    chapter: created.rsV1P1C1._id,
    title: { en: 'Board Question 1' },
    text: { en: '<p>Solve for x.</p>' },
    slug: 'board-question-1',
    category: 'vvi',
    status: 'published',
  });
  assert.equal(iqRs.status, 201, JSON.stringify(iqRs.body));

  const iqRsV2 = await owner.post('/api/important-questions').send({
    book: created.books['rs-aggarwal']._id,
    class: created.cls8._id,
    subject: created.maths._id,
    chapter: created.rsV2P1C1._id,
    title: { en: 'Board Question 1' },
    text: { en: '<p>Solve for y.</p>' },
    slug: 'board-question-1',
    category: 'vvi',
    status: 'published',
  });
  assert.equal(iqRsV2.status, 201, JSON.stringify(iqRsV2.body));
});

test('Self-edit, parent move sync, Hindi+English preservation, and concurrent duplicate protection', async () => {
  // Editing own chapter without changing slug/number succeeds and preserves bilingual title
  const editRes = await owner.put(`/api/chapters/${created.ncertV2C1._id}`).send({
    shortDescription: { en: 'Updated description', hi: 'अपडेटेड विवरण' },
  });
  assert.equal(editRes.status, 200, JSON.stringify(editRes.body));
  assert.equal(editRes.body.slug, 'real-number');
  assert.equal(editRes.body.title?.hi, 'वास्तविक संख्याएँ (Vol 2)');

  // Move a Part from Volume 2 to a fresh Volume 3 and verify child chapters sync volume cleanly!
  const rs = created.books['rs-aggarwal'];
  const rsVol3 = await owner.post('/api/book-parts').send({
    book: rs._id,
    class: created.cls8._id,
    kind: 'volume',
    number: 3,
    slug: 'volume-3',
    title: { en: 'Volume 3' },
    academicSession: '2026-27',
    status: 'published',
  });
  assert.equal(rsVol3.status, 201);

  const movedPart = await owner.put(`/api/book-parts/${created.rsVol2Part1._id}`).send({
    volume: rsVol3.body._id,
  });
  assert.equal(movedPart.status, 200, JSON.stringify(movedPart.body));

  const chAfterMove = await owner.get(`/api/chapters/${created.rsV2P1C1._id}`);
  assert.equal(String(chAfterMove.body.volume?._id || chAfterMove.body.volume), rsVol3.body._id);

  // Concurrency race test: two simultaneous identical chapter creations inside the same scope -> 1x 201, 1x 409 (never 500!)
  const [raceA, raceB] = await Promise.all([
    owner.post('/api/chapters').send({
      class: created.cls9._id,
      subject: created.maths._id,
      book: null,
      volume: created.ncertVol2._id,
      number: 10,
      title: { en: 'Concurrent Chapter 10' },
      slug: 'concurrent-10',
      status: 'published',
    }),
    owner.post('/api/chapters').send({
      class: created.cls9._id,
      subject: created.maths._id,
      book: null,
      volume: created.ncertVol2._id,
      number: 10,
      title: { en: 'Concurrent Chapter 10' },
      slug: 'concurrent-10',
      status: 'published',
    }),
  ]);
  const statuses = [raceA.status, raceB.status].sort((a, b) => a - b);
  assert.deepEqual(statuses, [201, 409], `Expected [201, 409], got [${raceA.status}, ${raceB.status}]`);

  // Concurrency race test on Exercises: two simultaneous identical exercises inside the same chapter -> 1x 201, 1x 409
  const [exRaceA, exRaceB] = await Promise.all([
    owner.post('/api/exercises').send({
      chapter: created.ncertV2C1._id,
      number: '1.9',
      slug: 'prashnavali-1-9',
      status: 'published',
    }),
    owner.post('/api/exercises').send({
      chapter: created.ncertV2C1._id,
      number: '1.9',
      slug: 'prashnavali-1-9',
      status: 'published',
    }),
  ]);
  const exStatuses = [exRaceA.status, exRaceB.status].sort((a, b) => a - b);
  assert.deepEqual(exStatuses, [201, 409], `Expected [201, 409], got [${exRaceA.status}, ${exRaceB.status}]`);
});
