import mongoose from 'mongoose';

export async function initializeNcertManagement() {
  const db = mongoose.connection.db;
  if (!db) return;

  const migrations = db.collection('contentMigrations');
  const migrationId = 'ncert-management-v1';
  const done = await migrations.findOne({ _id: migrationId });
  if (done) return;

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
