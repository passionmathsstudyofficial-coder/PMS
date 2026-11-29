import mongoose from 'mongoose';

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
}
