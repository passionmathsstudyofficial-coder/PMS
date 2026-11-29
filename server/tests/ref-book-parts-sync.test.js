import test from 'node:test';
import assert from 'node:assert/strict';
import { startServer, stopServer, createAdmin, login } from './helpers.js';
import { Book } from '../src/models/Book.js';
import { BookPart } from '../src/models/BookPart.js';
import { ClassLevel } from '../src/models/ClassLevel.js';
import { Subject } from '../src/models/Subject.js';
import { resolvePath } from '../src/services/publicContent.js';

test('ref-book-parts-sync: admin-student synchronization, legacy kind filter, and deletion reflection', async () => {
  const { app } = await startServer();

  try {
    const admin = await createAdmin({ email: 'owner@example.com', role: 'superadmin' });
    const { get, post, del } = await login(app, admin.email);

    const cls = await ClassLevel.create({
      number: 8,
      name: { en: 'Class 8', hi: 'कक्षा 8' },
      slug: 'class-8',
      status: 'published',
      isVisible: true,
    });
    const sub = await Subject.create({
      name: { en: 'Mathematics', hi: 'गणित' },
      slug: 'maths',
      status: 'published',
      isVisible: true,
      isPublic: true,
    });
    cls.subjects = [sub._id];
    await cls.save();

    const book = await Book.create({
      title: { en: 'R.S. Aggarwal', hi: 'आर. एस. अग्रवाल' },
      slug: 'rs-aggarwal',
      author: 'R.S. Aggarwal',
      category: 'reference',
      classes: [8],
      status: 'published',
      isVisible: true,
    });

    // 1. Initial State: No parts in DB -> Admin API & Student resolve must both show 0 parts
    const initialAdminRes = await get(`/api/content/book-parts?scope=admin&book=${book._id}&class=${cls._id}&kind=part&academicSession=2026-27`);
    assert.equal(initialAdminRes.status, 200);
    assert.equal(initialAdminRes.body.items.length, 0, 'Admin API should return 0 parts initially');

    const initialResolve = await resolvePath('/reference-books/rs-aggarwal/class-8', { session: '2026-27' });
    assert.equal(initialResolve.data.hasParts, false, 'Student resolve hasParts should be false initially');
    assert.equal(initialResolve.data.parts.length, 0, 'Student resolve parts count should be 0 initially');

    // 2. Legacy part with missing/null kind field -> Admin API with kind=part must still find it!
    const legacyPart = await BookPart.create({
      book: book._id,
      class: cls._id,
      number: 1,
      title: { en: 'Part 1', hi: 'भाग 1' },
      slug: 'part-1',
      academicSession: '2026-27',
      status: 'published',
      isVisible: true,
    });
    // Explicitly unset kind in mongo to simulate legacy record
    await BookPart.collection.updateOne({ _id: legacyPart._id }, { $unset: { kind: '' } });

    const adminLegacyRes = await get(`/api/content/book-parts?scope=admin&book=${book._id}&class=${cls._id}&kind=part&academicSession=2026-27`);
    assert.equal(adminLegacyRes.status, 200);
    assert.equal(adminLegacyRes.body.items.length, 1, 'Admin API with kind=part MUST find legacy parts where kind is missing');
    assert.equal(adminLegacyRes.body.items[0]._id, String(legacyPart._id));

    const studentLegacyRes = await resolvePath('/reference-books/rs-aggarwal/class-8', { session: '2026-27' });
    assert.equal(studentLegacyRes.data.hasParts, true, 'Student resolve should see the part');
    assert.equal(studentLegacyRes.data.parts.length, 1);

    // 3. Delete the part via Admin DELETE endpoint -> Verify immediate reflection on student resolver
    const deleteRes = await del(`/api/content/book-parts/${legacyPart._id}`);
    assert.equal(deleteRes.status, 200);
    assert.equal(deleteRes.body.ok, true);

    const adminAfterDelete = await get(`/api/content/book-parts?scope=admin&book=${book._id}&class=${cls._id}&kind=part&academicSession=2026-27`);
    assert.equal(adminAfterDelete.status, 200);
    assert.equal(adminAfterDelete.body.items.length, 0, 'Admin API should return 0 parts after deletion');

    const studentAfterDelete = await resolvePath('/reference-books/rs-aggarwal/class-8', { session: '2026-27' });
    assert.equal(studentAfterDelete.data.hasParts, false, 'Student resolve hasParts must be false after deletion');
    assert.equal(studentAfterDelete.data.parts.length, 0, 'Student resolve parts must be empty after deletion');

    // 4. Create new Part with explicit kind: 'part' via Admin API
    const createRes = await post('/api/content/book-parts').send({
      book: book._id,
      class: cls._id,
      kind: 'part',
      number: 1,
      title: { en: 'Part 1 - Algebra', hi: 'भाग 1 - बीजगणित' },
      slug: 'part-1-algebra',
      academicSession: '2026-27',
      status: 'published',
      isVisible: true,
    });
    assert.equal(createRes.status, 201);
    assert.equal(createRes.body.number, 1);

    const studentNewPart = await resolvePath('/reference-books/rs-aggarwal/class-8', { session: '2026-27' });
    assert.equal(studentNewPart.data.hasParts, true);
    assert.equal(studentNewPart.data.parts.length, 1);
    assert.equal(studentNewPart.data.parts[0].title.en, 'Part 1 - Algebra');

    // 5. Regression: kind=part with academicSession=2026-27 must NEVER return volumes (no $or overwrite)
    const vol1 = await post('/api/content/book-parts').send({
      book: book._id,
      class: cls._id,
      kind: 'volume',
      number: 1,
      title: { en: 'Volume 1', hi: 'वॉल्यूम 1' },
      slug: 'volume-1',
      academicSession: '2026-27',
      status: 'published',
      isVisible: true,
    });
    assert.equal(vol1.status, 201);

    const adminPartsOnly = await get(`/api/content/book-parts?scope=admin&book=${book._id}&class=${cls._id}&kind=part&academicSession=2026-27`);
    assert.equal(adminPartsOnly.status, 200);
    assert.equal(adminPartsOnly.body.items.length, 1, 'kind=part with session=2026-27 must only return parts, not volumes');
    assert.equal(adminPartsOnly.body.items[0].kind, 'part');

    const publicPartsOnly = await get(`/api/content/book-parts?book=${book._id}&class=${cls._id}&kind=part&academicSession=2026-27`);
    assert.equal(publicPartsOnly.status, 200);
    assert.equal(publicPartsOnly.body.items.length, 1, 'public kind=part with session=2026-27 must only return parts, not volumes');
    assert.equal(publicPartsOnly.body.items[0].kind, 'part');

    const adminVolsOnly = await get(`/api/content/book-parts?scope=admin&book=${book._id}&class=${cls._id}&kind=volume&academicSession=2026-27`);
    assert.equal(adminVolsOnly.status, 200);
    assert.equal(adminVolsOnly.body.items.length, 1);
    assert.equal(adminVolsOnly.body.items[0].kind, 'volume');
  } finally {
    await stopServer();
  }
});
