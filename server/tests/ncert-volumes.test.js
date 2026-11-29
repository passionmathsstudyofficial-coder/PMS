import test from 'node:test';
import assert from 'node:assert/strict';
import { startServer, stopServer } from './helpers.js';
import { Chapter } from '../src/models/Chapter.js';
import { BookPart } from '../src/models/BookPart.js';
import { Exercise } from '../src/models/Exercise.js';
import { ClassLevel } from '../src/models/ClassLevel.js';
import { Subject } from '../src/models/Subject.js';
import { resolvePath } from '../src/services/publicContent.js';

test('ncert-volumes: independent chapter numbering per volume, uniqueness scoped by volume, and public URL routing', async () => {
  const { app } = await startServer();

  try {
    const cls = await ClassLevel.create({ number: 10, name: { en: 'Class 10', hi: 'कक्षा 10' }, slug: 'class-10', status: 'published', isVisible: true });
    const sub = await Subject.create({ name: { en: 'Mathematics', hi: 'गणित' }, slug: 'maths', status: 'published', isVisible: true, isPublic: true });
    cls.subjects = [sub._id];
    await cls.save();

    // Create Volume 1 and Volume 2 for Class 10 NCERT
    const vol1 = await BookPart.create({
      class: cls._id,
      book: null,
      kind: 'volume',
      number: 1,
      title: { en: 'Volume 1', hi: 'वॉल्यूम 1' },
      slug: 'volume-1',
      academicSession: '2026-27',
      status: 'published',
      isVisible: true,
    });

    const vol2 = await BookPart.create({
      class: cls._id,
      book: null,
      kind: 'volume',
      number: 2,
      title: { en: 'Volume 2', hi: 'वॉल्यूम 2' },
      slug: 'volume-2',
      academicSession: '2026-27',
      status: 'published',
      isVisible: true,
    });

    // 1. Create Chapter 1 in Volume 1
    const chVol1 = await Chapter.create({
      class: cls._id,
      subject: sub._id,
      book: null,
      volume: vol1._id,
      number: 1,
      title: { en: 'Real Numbers', hi: 'वास्तविक संख्याएँ' },
      slug: 'adhyay-1',
      academicSession: '2026-27',
      status: 'published',
      isVisible: true,
    });
    assert.equal(chVol1.number, 1);
    assert.equal(chVol1.slug, 'adhyay-1');

    // 2. Create Chapter 1 in Volume 2 (Same number and slug, but in Volume 2!)
    const chVol2 = await Chapter.create({
      class: cls._id,
      subject: sub._id,
      book: null,
      volume: vol2._id,
      number: 1,
      title: { en: 'Areas Related to Circles', hi: 'वृत्तों से संबंधित क्षेत्रफल' },
      slug: 'adhyay-1',
      academicSession: '2026-27',
      status: 'published',
      isVisible: true,
    });
    assert.equal(chVol2.number, 1);
    assert.equal(chVol2.slug, 'adhyay-1');
    assert.notEqual(String(chVol1._id), String(chVol2._id));

    // 3. Attempting to create duplicate Chapter 1 in Volume 1 must be rejected
    await assert.rejects(
      async () => {
        await Chapter.create({
          class: cls._id,
          subject: sub._id,
          book: null,
          volume: vol1._id,
          number: 1,
          title: { en: 'Duplicate Chapter', hi: 'डुप्लीकेट अध्याय' },
          slug: 'adhyay-1-dup',
          academicSession: '2026-27',
          status: 'published',
          isVisible: true,
        });
      },
      /duplicate key error/i,
      'Duplicate chapter number in the same volume must be rejected'
    );

    // 4. Create an Exercise under Volume 2 Chapter 1
    const exVol2 = await Exercise.create({
      chapter: chVol2._id,
      class: cls._id,
      subject: sub._id,
      academicSession: '2026-27',
      number: '1.1',
      title: { en: 'Exercise 1.1', hi: 'प्रश्नावली 1.1' },
      slug: 'prashnavali-1-1',
      status: 'published',
      isVisible: true,
    });
    assert.equal(exVol2.number, '1.1');

    // 5. Test public URL resolution for Subject Page: chapters must have volume details
    const subjectResolved = await resolvePath('/class-10/maths');
    assert.equal(subjectResolved.type, 'subject');
    assert.equal(subjectResolved.data.chapters.length, 2);
    assert.equal(subjectResolved.data.chapters[0].url, '/class-10/maths/volume-1/adhyay-1');
    assert.equal(subjectResolved.data.chapters[1].url, '/class-10/maths/volume-2/adhyay-1');

    // 6. Test resolving Volume 1 Chapter 1
    const vol1Resolved = await resolvePath('/class-10/maths/volume-1/adhyay-1');
    assert.equal(vol1Resolved.type, 'chapter');
    assert.equal(vol1Resolved.data.chapter.title.en, 'Real Numbers');
    assert.equal(vol1Resolved.data.chapter.number, 1);
    assert.equal(vol1Resolved.breadcrumbs.some(b => b.label?.en === 'Volume 1'), true);

    // 7. Test resolving Volume 2 Chapter 1
    const vol2Resolved = await resolvePath('/class-10/maths/volume-2/adhyay-1');
    assert.equal(vol2Resolved.type, 'chapter');
    assert.equal(vol2Resolved.data.chapter.title.en, 'Areas Related to Circles');
    assert.equal(vol2Resolved.data.chapter.number, 1);
    assert.equal(vol2Resolved.breadcrumbs.some(b => b.label?.en === 'Volume 2'), true);

    // 8. Test resolving Exercise under Volume 2 Chapter 1
    const exerciseResolved = await resolvePath('/class-10/maths/volume-2/adhyay-1/prashnavali-1-1');
    assert.equal(exerciseResolved.type, 'exercise');
    assert.equal(exerciseResolved.data.exercise.number, '1.1');
    assert.equal(exerciseResolved.breadcrumbs.some(b => b.label?.en === 'Volume 2'), true);
  } finally {
    await stopServer();
  }
});
