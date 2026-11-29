import mongoose from 'mongoose';
import { normalizeRefId, normalizeSession } from '../utils/slug.js';

export async function initializeNcertManagement() {
  const db = mongoose.connection.db;
  if (!db) return;

  const migrations = db.collection('contentMigrations');
  const migrationId = 'ncert-management-v1';
  const done = await migrations.findOne({ _id: migrationId });
  if (!done) {
    console.log('[ncert-init] Running NCERT management migration & index cleanup...');

  try {
    const chaptersCol = db.collection('chapters');
    const indexes = await chaptersCol.indexes();
    for (const idx of indexes) {
      if (
        idx.name === 'class_1_subject_1_book_1_slug_1' ||
        (idx.key && idx.key.class === 1 && idx.key.subject === 1 && idx.key.book === 1 && idx.key.slug === 1 && !idx.key.part)
      ) {
        try {
          await chaptersCol.dropIndex(idx.name);
          console.log(`[ncert-init] Dropped obsolete chapter index: ${idx.name}`);
        } catch (e) {
          console.warn(`[ncert-init] Could not drop index ${idx.name}:`, e.message);
        }
      }
    }

    const Chapter = mongoose.model('Chapter');
    const BookPart = mongoose.model('BookPart');
    await Chapter.syncIndexes().catch((err) => console.warn('[ncert-init] Chapter syncIndexes:', err.message));
    await BookPart.syncIndexes().catch((err) => console.warn('[ncert-init] BookPart syncIndexes:', err.message));

    // Backfill academicSession: '2026-27' on chapters missing it
    const chRes = await chaptersCol.updateMany(
      { $or: [{ academicSession: null }, { academicSession: '' }, { academicSession: { $exists: false } }] },
      { $set: { academicSession: '2026-27' } }
    );
    if (chRes.modifiedCount > 0) {
      console.log(`[ncert-init] Backfilled academicSession on ${chRes.modifiedCount} chapters`);
    }

    // Backfill academicSession on exercises, questions, notes, important questions
    await db.collection('exercises').updateMany(
      { $or: [{ academicSession: null }, { academicSession: '' }, { academicSession: { $exists: false } }] },
      { $set: { academicSession: '2026-27' } }
    );
    await db.collection('questions').updateMany(
      { $or: [{ academicSession: null }, { academicSession: '' }, { academicSession: { $exists: false } }] },
      { $set: { academicSession: '2026-27' } }
    );

    await migrations.updateOne({ _id: migrationId }, { $setOnInsert: { appliedAt: new Date() } }, { upsert: true });
    console.log('[ncert-init] Migration ncert-management-v1 completed successfully');
  } catch (err) {
    console.error('[ncert-init] Migration failed:', err.message);
  }
}

  const v2MigrationId = 'ncert-volume-management-v3';
  const v2Done = await migrations.findOne({ _id: v2MigrationId });
  if (!v2Done) {
    console.log('[ncert-init] Running NCERT Volume management migration & index cleanup (v2)...');
    try {
      const chaptersCol = db.collection('chapters');
      const indexes = await chaptersCol.indexes();
      for (const idx of indexes) {
        if (
          idx.name === 'class_1_subject_1_book_1_slug_1' ||
          idx.name === 'class_1_subject_1_book_1_part_1_academicSession_1_slug_1' ||
          idx.name === 'book_1_class_1_part_1_academicSession_1_number_1' ||
          (idx.key && idx.key.class === 1 && idx.key.subject === 1 && idx.key.slug === 1 && !idx.key.volume)
        ) {
          try {
            await chaptersCol.dropIndex(idx.name);
            console.log(`[ncert-init] Dropped obsolete chapter index: ${idx.name}`);
          } catch (e) {
            console.warn(`[ncert-init] Could not drop index ${idx.name}:`, e.message);
          }
        }
      }

      // Fix Class 9 Part 1 if needed for Orienting Yourself: The Use of Coordinates
      const cls9 = await db.collection('classes').findOne({ number: 9 });
      if (cls9) {
        let part1 = await db.collection('bookparts').findOne({ class: cls9._id, book: null, kind: 'part', number: 1 });
        if (!part1) {
          const insertPart1 = await db.collection('bookparts').insertOne({
            book: null,
            class: cls9._id,
            kind: 'part',
            number: 1,
            title: { en: 'GANITA MANJARI PART 1', hi: 'गणित मंजरी भाग 1' },
            slug: 'ganita-manjari-part-1',
            academicSession: '2026-27',
            status: 'published',
            isVisible: true,
            sortOrder: 1,
            createdAt: new Date(),
            updatedAt: new Date(),
          });
          part1 = await db.collection('bookparts').findOne({ _id: insertPart1.insertedId });
          console.log('[ncert-init] Created Class 9 NCERT Part 1:', part1._id);
        }
        await chaptersCol.updateOne(
          { class: cls9._id, slug: 'orienting-yourself-the-use-of-coordinates' },
          { $set: { part: part1._id } }
        );
      }

      // Migrate Class 10 NCERT volumes and chapters
      const cls10 = await db.collection('classes').findOne({ number: 10 });
      if (cls10) {
        let vol1 = await db.collection('bookparts').findOne({ class: cls10._id, book: null, kind: 'volume', number: 1 });
        if (!vol1) {
          const insertVol1 = await db.collection('bookparts').insertOne({
            book: null,
            class: cls10._id,
            kind: 'volume',
            number: 1,
            title: { en: 'Volume 1', hi: 'वॉल्यूम 1' },
            slug: 'volume-1',
            academicSession: '2026-27',
            status: 'published',
            isVisible: true,
            sortOrder: 1,
            createdAt: new Date(),
            updatedAt: new Date(),
          });
          vol1 = await db.collection('bookparts').findOne({ _id: insertVol1.insertedId });
          console.log('[ncert-init] Created Class 10 NCERT Volume 1:', vol1._id);
        }

        let vol2 = await db.collection('bookparts').findOne({ class: cls10._id, book: null, kind: 'volume', number: 2 });
        if (!vol2) {
          const insertVol2 = await db.collection('bookparts').insertOne({
            book: null,
            class: cls10._id,
            kind: 'volume',
            number: 2,
            title: { en: 'Volume 2', hi: 'वॉल्यूम 2' },
            slug: 'volume-2',
            academicSession: '2026-27',
            status: 'published',
            isVisible: true,
            sortOrder: 2,
            createdAt: new Date(),
            updatedAt: new Date(),
          });
          vol2 = await db.collection('bookparts').findOne({ _id: insertVol2.insertedId });
          console.log('[ncert-init] Created Class 10 NCERT Volume 2:', vol2._id);
        }

        // Assign Chapters 1-10 to Volume 1
        await chaptersCol.updateMany(
          { class: cls10._id, book: null, number: { $gte: 1, $lte: 10 }, $or: [{ volume: null }, { volume: { $exists: false } }] },
          { $set: { volume: vol1._id } }
        );

        // Migrate Chapters 11-14 to Volume 2 with renumbering 1..4
        const vol2Mapping = [
          { oldNum: 11, newNum: 1, slug: 'adhyay-1' },
          { oldNum: 12, newNum: 2, slug: 'adhyay-2' },
          { oldNum: 13, newNum: 3, slug: 'adhyay-3' },
          { oldNum: 14, newNum: 4, slug: 'adhyay-4' },
        ];

        for (const m of vol2Mapping) {
          const oldCh = await chaptersCol.findOne({ class: cls10._id, book: null, number: m.oldNum });
          if (oldCh) {
            await chaptersCol.updateOne(
              { _id: oldCh._id },
              { $set: { volume: vol2._id, number: m.newNum, slug: m.slug } }
            );
            console.log(`[ncert-init] Renumbered Class 10 Ch ${m.oldNum} -> Volume 2 Ch ${m.newNum} (${m.slug})`);
          }
        }
      }

      const Chapter = mongoose.model('Chapter');
      const BookPart = mongoose.model('BookPart');
      await Chapter.syncIndexes().catch((err) => console.warn('[ncert-init] Chapter syncIndexes:', err.message));
      await BookPart.syncIndexes().catch((err) => console.warn('[ncert-init] BookPart syncIndexes:', err.message));

      await migrations.updateOne({ _id: v2MigrationId }, { $setOnInsert: { appliedAt: new Date() } }, { upsert: true });
      console.log('[ncert-init] Migration ncert-volume-management-v2 completed successfully');
    } catch (err) {
      console.error('[ncert-init] Migration v2 failed:', err.message);
    }
  }

  const partKindMigrationId = 'bookpart-kind-backfill-v1';
  const partKindDone = await migrations.findOne({ _id: partKindMigrationId });
  if (!partKindDone) {
    try {
      const bookPartsCol = db.collection('bookparts');
      const updated = await bookPartsCol.updateMany(
        { $or: [{ kind: null }, { kind: { $exists: false } }] },
        { $set: { kind: 'part' } }
      );
      if (updated.modifiedCount > 0) {
        console.log(`[ncert-init] Backfilled kind: 'part' on ${updated.modifiedCount} bookparts`);
      }
      await migrations.updateOne({ _id: partKindMigrationId }, { $setOnInsert: { appliedAt: new Date() } }, { upsert: true });
    } catch (err) {
      console.error('[ncert-init] Backfill bookpart kind failed:', err.message);
    }
  }

  const v4MigrationId = 'unified-volume1-migration-v4';
  const v4Done = await migrations.findOne({ _id: v4MigrationId });
  if (!v4Done) {
    console.log('[ncert-init] Running Unified Volume 1 & Reference Books Migration (v4)...');
    try {
      const chaptersCol = db.collection('chapters');
      const bookPartsCol = db.collection('bookparts');
      const booksCol = db.collection('books');
      const classesCol = db.collection('classes');
      const exercisesCol = db.collection('exercises');

      // 1. Drop obsolete indexes
      const chIndexes = await chaptersCol.indexes();
      for (const idx of chIndexes) {
        if (
          idx.name === 'class_1_subject_1_book_1_slug_1' ||
          idx.name === 'class_1_subject_1_book_1_part_1_academicSession_1_slug_1' ||
          idx.name === 'book_1_class_1_part_1_academicSession_1_number_1' ||
          (idx.key && idx.key.class === 1 && idx.key.subject === 1 && idx.key.slug === 1 && !idx.key.volume)
        ) {
          try {
            await chaptersCol.dropIndex(idx.name);
            console.log(`[ncert-init] Dropped obsolete chapter index: ${idx.name}`);
          } catch (e) {
            console.warn(`[ncert-init] Could not drop chapter index ${idx.name}:`, e.message);
          }
        }
      }

      const bpIndexes = await bookPartsCol.indexes();
      for (const idx of bpIndexes) {
        if (
          idx.name === 'book_1_class_1_kind_1_academicSession_1_slug_1' ||
          idx.name === 'book_1_class_1_kind_1_number_1'
        ) {
          try {
            await bookPartsCol.dropIndex(idx.name);
            console.log(`[ncert-init] Dropped obsolete bookparts index: ${idx.name}`);
          } catch (e) {
            console.warn(`[ncert-init] Could not drop bookparts index ${idx.name}:`, e.message);
          }
        }
      }

      const Chapter = mongoose.model('Chapter');
      const BookPart = mongoose.model('BookPart');
      await Chapter.syncIndexes().catch((err) => console.warn('[ncert-init] Chapter syncIndexes:', err.message));
      await BookPart.syncIndexes().catch((err) => console.warn('[ncert-init] BookPart syncIndexes:', err.message));

      // 2. Resolve target classes (Classes 6-12)
      const allClasses = await classesCol.find({}).toArray();
      const targetClasses = allClasses.filter((c) => c.number >= 6 && c.number <= 12).sort((a, b) => a.number - b.number);

      // 3. Resolve canonical reference books
      const allBooks = await booksCol.find({}).toArray();
      const canonicalBookSlugs = ['rs-aggarwal', 'rd-sharma', 'ml-aggarwal', 'kc-sinha-maths'];
      const canonicalBooks = [];

      for (const slug of canonicalBookSlugs) {
        let b = allBooks.find((book) => book.slug === slug);
        if (!b) {
          const titleMap = {
            'rs-aggarwal': 'R.S. Aggarwal',
            'rd-sharma': 'R.D. Sharma',
            'ml-aggarwal': 'M.L. Aggarwal',
            'kc-sinha-maths': 'K.C. Sinha Mathematics',
          };
          const res = await booksCol.insertOne({
            title: titleMap[slug] || slug,
            slug,
            category: 'reference',
            status: 'published',
            isVisible: true,
            sortOrder: 0,
            academicSession: '2026-27',
            availableClasses: [6, 7, 8, 9, 10, 11, 12],
            createdAt: new Date(),
            updatedAt: new Date(),
          });
          b = await booksCol.findOne({ _id: res.insertedId });
        }
        canonicalBooks.push(b);
      }

      // Re-assign non-canonical book chapters/parts to canonical books
      const kcSinhaOther = allBooks.find((b) => b.slug === 'kc-sinha');
      const kcSinhaCanonical = canonicalBooks.find((b) => b.slug === 'kc-sinha-maths');
      if (kcSinhaOther && kcSinhaCanonical && String(kcSinhaOther._id) !== String(kcSinhaCanonical._id)) {
        await chaptersCol.updateMany({ book: kcSinhaOther._id }, { $set: { book: kcSinhaCanonical._id } });
        await bookPartsCol.updateMany({ book: kcSinhaOther._id }, { $set: { book: kcSinhaCanonical._id } });
      }

      const rdSharmaOther = allBooks.find((b) => b.slug === 'mathematics-for-class-10-by-r-d-sharma');
      const rdSharmaCanonical = canonicalBooks.find((b) => b.slug === 'rd-sharma');
      if (rdSharmaOther && rdSharmaCanonical && String(rdSharmaOther._id) !== String(rdSharmaCanonical._id)) {
        await chaptersCol.updateMany({ book: rdSharmaOther._id }, { $set: { book: rdSharmaCanonical._id } });
        await bookPartsCol.updateMany({ book: rdSharmaOther._id }, { $set: { book: rdSharmaCanonical._id } });
      }

      const rsAggarwalOther = allBooks.find((b) => b.slug === 'secondary-school-mathematics-for-class-10-by-r-s-aggarwal');
      const rsAggarwalCanonical = canonicalBooks.find((b) => b.slug === 'rs-aggarwal');
      if (rsAggarwalOther && rsAggarwalCanonical && String(rsAggarwalOther._id) !== String(rsAggarwalCanonical._id)) {
        await chaptersCol.updateMany({ book: rsAggarwalOther._id }, { $set: { book: rsAggarwalCanonical._id } });
        await bookPartsCol.updateMany({ book: rsAggarwalOther._id }, { $set: { book: rsAggarwalCanonical._id } });
      }

      // 4. Provision Volume 1 across Classes 6-12
      const bookContexts = [
        { bookId: null, label: 'NCERT' },
        ...canonicalBooks.map((b) => ({ bookId: b._id, label: b.slug })),
      ];

      for (const ctx of bookContexts) {
        for (const cls of targetClasses) {
          let vol1 = await bookPartsCol.findOne({
            book: ctx.bookId,
            class: cls._id,
            kind: 'volume',
            number: 1,
          });

          if (!vol1) {
            const insRes = await bookPartsCol.insertOne({
              book: ctx.bookId,
              class: cls._id,
              kind: 'volume',
              volume: null,
              number: 1,
              title: { en: 'Volume 1', hi: 'वॉल्यूम 1' },
              slug: 'volume-1',
              academicSession: '2026-27',
              sortOrder: 1,
              status: 'published',
              isVisible: true,
              createdAt: new Date(),
              updatedAt: new Date(),
            });
            vol1 = await bookPartsCol.findOne({ _id: insRes.insertedId });
            console.log(`[ncert-init] Provisioned Volume 1 for ${ctx.label} Class ${cls.number}`);
          }

          // Link parts to Volume 1
          await bookPartsCol.updateMany(
            {
              book: ctx.bookId,
              class: cls._id,
              kind: { $ne: 'volume' },
              $or: [{ volume: null }, { volume: { $exists: false } }],
            },
            { $set: { volume: vol1._id, kind: 'part' } }
          );

          // Link chapters to Volume 1
          await chaptersCol.updateMany(
            {
              book: ctx.bookId,
              class: cls._id,
              $or: [{ volume: null }, { volume: { $exists: false } }],
            },
            { $set: { volume: vol1._id } }
          );
        }
      }

      // 5. Backfill volume to exercises matching chapter volume
      const allChaptersWithVol = await chaptersCol.find({ volume: { $ne: null } }).toArray();
      for (const ch of allChaptersWithVol) {
        await exercisesCol.updateMany(
          { chapter: ch._id, $or: [{ volume: null }, { volume: { $exists: false } }] },
          { $set: { volume: ch.volume } }
        );
      }

      await migrations.updateOne({ _id: v4MigrationId }, { $setOnInsert: { appliedAt: new Date() } }, { upsert: true });
      console.log('[ncert-init] Unified Volume 1 migration (v4) completed successfully');
    } catch (err) {
      console.error('[ncert-init] Migration v4 failed:', err.message);
    }
  }

  const v5MigrationId = 'complete-scope-repair-v5';
  const v5Done = await migrations.findOne({ _id: v5MigrationId });
  if (!v5Done) {
    console.log('[ncert-init] Running complete scope repair & index migration (v5)...');
    try {
      const dropObsoleteIndexes = async (colName, shouldDrop) => {
        const col = db.collection(colName);
        const idxs = await col.indexes().catch(() => []);
        for (const idx of idxs) {
          if (idx.name === '_id_') continue;
          if (shouldDrop(idx)) {
            await col.dropIndex(idx.name).catch((err) => {
              console.warn(`[ncert-init] v5 could not drop ${colName}.${idx.name}:`, err.message);
            });
          }
        }
      };

      const keepChapterIndexes = new Set([
        'chapter_scoped_slug_unique',
        'chapter_ncert_vol_number_unique',
        'chapter_ncert_part_number_unique',
        'chapter_ncert_pub_number_unique',
        'chapter_ref_vol_number_unique',
        'chapter_ref_part_number_unique',
        'chapter_ref_pub_number_unique',
      ]);

      await dropObsoleteIndexes('chapters', (idx) => idx.unique && !keepChapterIndexes.has(idx.name));
      await dropObsoleteIndexes(
        'notes',
        (idx) =>
          idx.name === 'class_1_subject_1_academicSession_1_slug_1' ||
          idx.name === 'class_1_subject_1_slug_1' ||
          (idx.unique && !['note_scoped_slug_unique'].includes(idx.name))
      );
      await dropObsoleteIndexes(
        'importantquestions',
        (idx) =>
          idx.name === 'class_1_subject_1_slug_1' ||
          idx.name === 'class_1_subject_1_academicSession_1_slug_1' ||
          (idx.unique && !['iq_scoped_slug_unique'].includes(idx.name))
      );
      await dropObsoleteIndexes(
        'bookparts',
        (idx) => idx.unique && idx.key && (idx.key.slug === 1 || idx.key.number === 1) && idx.key.volume !== 1
      );
      await dropObsoleteIndexes(
        'books',
        (idx) => idx.name === 'slug_1' || (idx.key && idx.key.slug === 1 && idx.name !== 'book_slug_unique')
      );

      // Normalize academicSession strings & missing null refs so unique partial/compound indexes behave uniformly
      const sessionCollections = [
        'bookclasses',
        'bookparts',
        'chapters',
        'exercises',
        'questions',
        'topics',
        'notes',
        'importantquestions',
      ];
      for (const colName of sessionCollections) {
        const col = db.collection(colName);
        const docs = await col.find({}, { projection: { academicSession: 1 } }).toArray();
        for (const d of docs) {
          const norm = normalizeSession(d.academicSession);
          if (d.academicSession !== norm) {
            await col.updateOne({ _id: d._id }, { $set: { academicSession: norm } });
          }
        }
      }

      const normalizeNullRefs = async (colName, fields) => {
        const col = db.collection(colName);
        const orMissing = [];
        for (const f of fields) {
          orMissing.push({ [f]: { $exists: false } }, { [f]: '' });
        }
        if (!orMissing.length) return;
        const docs = await col.find({ $or: orMissing }, { projection: Object.fromEntries(fields.map((f) => [f, 1])) }).toArray();
        for (const d of docs) {
          const patch = {};
          for (const f of fields) {
            if (d[f] === undefined || d[f] === '') patch[f] = null;
          }
          if (Object.keys(patch).length) {
            await col.updateOne({ _id: d._id }, { $set: patch });
          }
        }
      };

      await normalizeNullRefs('bookparts', ['book', 'volume']);
      await normalizeNullRefs('chapters', ['book', 'volume', 'part']);
      await normalizeNullRefs('exercises', ['book', 'volume', 'part', 'topic']);
      await normalizeNullRefs('questions', ['book', 'topic']);
      await normalizeNullRefs('topics', ['book']);
      await normalizeNullRefs('notes', ['studyClass', 'studyChapter', 'studyTopic', 'class', 'subject', 'book', 'chapter', 'topic']);
      await normalizeNullRefs('importantquestions', [
        'studyClass',
        'questionCategory',
        'questionSet',
        'studyChapter',
        'studyTopic',
        'class',
        'subject',
        'book',
        'chapter',
        'topic',
        'category',
      ]);

      // Repair Part -> volume null for kind='volume'
      await db.collection('bookparts').updateMany({ kind: 'volume', volume: { $ne: null } }, { $set: { volume: null } });

      // Sync Chapter.volume & Chapter.book from assigned Part
      const partsCol = db.collection('bookparts');
      const chaptersCol = db.collection('chapters');
      const exercisesCol = db.collection('exercises');
      const questionsCol = db.collection('questions');
      const topicsCol = db.collection('topics');

      const allParts = await partsCol.find({}).toArray();
      const partMap = new Map(allParts.map((p) => [String(p._id), p]));

      const allChapters = await chaptersCol.find({}).toArray();
      for (const ch of allChapters) {
        const patch = {};
        if (ch.part) {
          const p = partMap.get(String(ch.part));
          if (p) {
            if (p.volume && String(ch.volume || '') !== String(p.volume)) {
              patch.volume = p.volume;
            }
            if (!ch.book && p.book) {
              patch.book = p.book;
            }
          }
        }
        if (Object.keys(patch).length) {
          await chaptersCol.updateOne({ _id: ch._id }, { $set: patch });
          Object.assign(ch, patch);
        }
      }

      const chapterMap = new Map(allChapters.map((c) => [String(c._id), c]));

      // Sync Exercise parent metadata (fixes missing book, mismatched volume/part/class/subject/session)
      const allExercises = await exercisesCol.find({}).toArray();
      for (const ex of allExercises) {
        const ch = ex.chapter ? chapterMap.get(String(ex.chapter)) : null;
        if (!ch) continue;
        const nextBook = ch.book ?? null;
        const nextVol = ch.volume ?? null;
        const nextPart = ch.part ?? null;
        const nextSession = normalizeSession(ch.academicSession);
        const patch = {};
        if (String(ex.book || '') !== String(nextBook || '')) patch.book = nextBook;
        if (String(ex.class || '') !== String(ch.class || '')) patch.class = ch.class;
        if (String(ex.subject || '') !== String(ch.subject || '')) patch.subject = ch.subject;
        if (String(ex.volume || '') !== String(nextVol || '')) patch.volume = nextVol;
        if (String(ex.part || '') !== String(nextPart || '')) patch.part = nextPart;
        if (ex.academicSession !== nextSession) patch.academicSession = nextSession;
        const normNum = String(ex.number ?? '').trim();
        if (ex.number !== normNum && normNum) patch.number = normNum;
        if (Object.keys(patch).length) {
          await exercisesCol.updateOne({ _id: ex._id }, { $set: patch });
          Object.assign(ex, patch);
        }
      }

      // Sync Topic parent metadata (fixes cross-class / missing book mismatches)
      const allTopics = await topicsCol.find({}).toArray();
      for (const tp of allTopics) {
        const ch = tp.chapter ? chapterMap.get(String(tp.chapter)) : null;
        if (!ch) continue;
        const nextBook = ch.book ?? null;
        const patch = {};
        if (String(tp.class || '') !== String(ch.class || '')) patch.class = ch.class;
        if (String(tp.subject || '') !== String(ch.subject || '')) patch.subject = ch.subject;
        if (String(tp.book || '') !== String(nextBook || '')) patch.book = nextBook;
        if (Object.keys(patch).length) {
          await topicsCol.updateOne({ _id: tp._id }, { $set: patch });
          Object.assign(tp, patch);
        }
      }

      // Sync Question parent metadata from Exercise -> Chapter
      const exerciseMap = new Map(allExercises.map((e) => [String(e._id), e]));
      const allQuestions = await questionsCol.find({}).toArray();
      for (const q of allQuestions) {
        const ex = q.exercise ? exerciseMap.get(String(q.exercise)) : null;
        const ch = ex?.chapter ? chapterMap.get(String(ex.chapter)) : (q.chapter ? chapterMap.get(String(q.chapter)) : null);
        if (!ex && !ch) continue;
        const nextChapter = ex?.chapter || ch?._id || q.chapter;
        const nextClass = ex?.class || ch?.class || q.class;
        const nextSubject = ex?.subject || ch?.subject || q.subject;
        const nextBook = normalizeRefId(ex?.book ?? ch?.book ?? null);
        const nextSession = normalizeSession(ex?.academicSession || ch?.academicSession || q.academicSession);
        const patch = {};
        if (String(q.chapter || '') !== String(nextChapter || '')) patch.chapter = nextChapter;
        if (String(q.class || '') !== String(nextClass || '')) patch.class = nextClass;
        if (String(q.subject || '') !== String(nextSubject || '')) patch.subject = nextSubject;
        if (String(q.book || '') !== String(nextBook || '')) patch.book = nextBook;
        if (q.academicSession !== nextSession) patch.academicSession = nextSession;
        if (Object.keys(patch).length) {
          await questionsCol.updateOne({ _id: q._id }, { $set: patch });
          Object.assign(q, patch);
        }
      }

      // Deduplicate Exercises sharing (chapter, number): delete ONLY completely empty duplicates (0 questions & no PDF); otherwise renumber
      const exByGroup = new Map();
      for (const ex of allExercises) {
        if (!ex.chapter || !ex.number) continue;
        const key = `${ex.chapter}::${String(ex.number).trim()}`;
        if (!exByGroup.has(key)) exByGroup.set(key, []);
        exByGroup.get(key).push(ex);
      }
      for (const [, group] of exByGroup) {
        if (group.length <= 1) continue;
        const withCounts = [];
        for (const ex of group) {
          const qCount = await questionsCol.countDocuments({ exercise: ex._id });
          withCounts.push({ ex, qCount });
        }
        withCounts.sort((a, b) => {
          if (b.qCount !== a.qCount) return b.qCount - a.qCount;
          if (a.ex.status === 'published' && b.ex.status !== 'published') return -1;
          if (b.ex.status === 'published' && a.ex.status !== 'published') return 1;
          return new Date(a.ex.createdAt || 0) - new Date(b.ex.createdAt || 0);
        });
        const chapterExercises = allExercises.filter((e) => String(e.chapter) === String(group[0].chapter));
        const usedNumbers = new Set(chapterExercises.map((e) => String(e.number).trim()));
        for (let i = 1; i < withCounts.length; i++) {
          const { ex, qCount } = withCounts[i];
          const hasPdf = Boolean(ex.pdfUrl || ex.pdfFile);
          if (qCount === 0 && !hasPdf) {
            await exercisesCol.deleteOne({ _id: ex._id });
            console.log(`[ncert-init] v5 removed empty duplicate exercise ${ex._id} (${ex.number})`);
          } else {
            let suffix = 2;
            let nextNum = `${String(ex.number).trim()}-${suffix}`;
            while (usedNumbers.has(nextNum)) {
              suffix += 1;
              nextNum = `${String(ex.number).trim()}-${suffix}`;
            }
            usedNumbers.add(nextNum);
            await exercisesCol.updateOne({ _id: ex._id }, { $set: { number: nextNum } });
            console.log(`[ncert-init] v5 renumbered non-empty duplicate exercise ${ex._id} -> ${nextNum}`);
          }
        }
      }

      // Deduplicate Topics sharing (chapter, number) cleanly without losing content
      const tpByGroup = new Map();
      for (const tp of allTopics) {
        if (!tp.chapter || tp.number == null) continue;
        const key = `${tp.chapter}::${tp.number}`;
        if (!tpByGroup.has(key)) tpByGroup.set(key, []);
        tpByGroup.get(key).push(tp);
      }
      for (const [, group] of tpByGroup) {
        if (group.length <= 1) continue;
        const chTopics = allTopics.filter((t) => String(t.chapter) === String(group[0].chapter));
        let maxNum = Math.max(0, ...chTopics.map((t) => Number(t.number) || 0));
        for (let i = 1; i < group.length; i++) {
          maxNum += 1;
          await topicsCol.updateOne({ _id: group[i]._id }, { $set: { number: maxNum } });
          console.log(`[ncert-init] v5 renumbered duplicate topic ${group[i]._id} -> ${maxNum}`);
        }
      }

      // Deduplicate Questions sharing (exercise, number) cleanly without losing content
      const qByGroup = new Map();
      for (const q of allQuestions) {
        if (!q.exercise || q.number == null) continue;
        const key = `${q.exercise}::${q.number}`;
        if (!qByGroup.has(key)) qByGroup.set(key, []);
        qByGroup.get(key).push(q);
      }
      for (const [, group] of qByGroup) {
        if (group.length <= 1) continue;
        const exQuestions = allQuestions.filter((q) => String(q.exercise) === String(group[0].exercise));
        let maxNum = Math.max(0, ...exQuestions.map((q) => Number(q.number) || 0));
        for (let i = 1; i < group.length; i++) {
          maxNum += 1;
          await questionsCol.updateOne({ _id: group[i]._id }, { $set: { number: maxNum } });
          console.log(`[ncert-init] v5 renumbered duplicate question ${group[i]._id} -> ${maxNum}`);
        }
      }

      // Sync schema indexes across all content models
      for (const modelName of [
        'Book',
        'BookClass',
        'BookPart',
        'Chapter',
        'Exercise',
        'Question',
        'Topic',
        'Note',
        'ImportantQuestion',
      ]) {
        const Model = mongoose.models[modelName];
        if (Model) {
          await Model.syncIndexes().catch((err) => {
            console.warn(`[ncert-init] v5 ${modelName}.syncIndexes:`, err.message);
          });
        }
      }

      await migrations.updateOne({ _id: v5MigrationId }, { $setOnInsert: { appliedAt: new Date() } }, { upsert: true });
      console.log('[ncert-init] Complete scope repair & index migration (v5) completed successfully');
    } catch (err) {
      console.error('[ncert-init] Migration v5 failed:', err.message);
    }
  }

  const v6MigrationId = 'chapter-partial-index-align-v6';
  const v6Done = await migrations.findOne({ _id: v6MigrationId });
  if (!v6Done) {
    try {
      const chaptersCol = db.collection('chapters');
      const chapterIndexes = await chaptersCol.indexes().catch(() => []);
      for (const idx of chapterIndexes) {
        if (idx.name === 'chapter_ncert_scoped_number_unique') {
          await chaptersCol.dropIndex(idx.name).catch(() => {});
        }
        if (idx.name === 'chapter_scoped_slug_unique' && !idx.partialFilterExpression) {
          await chaptersCol.dropIndex(idx.name).catch(() => {});
        }
      }
      const ChapterModel = mongoose.models.Chapter;
      if (ChapterModel) {
        await ChapterModel.syncIndexes().catch((err) => {
          console.warn('[ncert-init] v6 Chapter.syncIndexes:', err.message);
        });
      }
      await migrations.updateOne({ _id: v6MigrationId }, { $setOnInsert: { appliedAt: new Date() } }, { upsert: true });
      console.log('[ncert-init] Chapter partial index alignment (v6) completed');
    } catch (err) {
      console.error('[ncert-init] Migration v6 failed:', err.message);
    }
  }
}
