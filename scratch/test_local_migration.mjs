import dotenv from 'dotenv';
dotenv.config({ path: 'server/.env' });
import mongoose from 'mongoose';
import '../server/src/models/index.js';

await mongoose.connect(process.env.MONGODB_URI);
const db = mongoose.connection.db;

console.log('Connected to DB:', db.databaseName);

const migrations = db.collection('contentMigrations');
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
      console.log(`Dropped obsolete chapter index: ${idx.name}`);
    } catch (e) {
      console.warn(`Could not drop chapter index ${idx.name}:`, e.message);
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
      console.log(`Dropped obsolete bookparts index: ${idx.name}`);
    } catch (e) {
      console.warn(`Could not drop bookparts index ${idx.name}:`, e.message);
    }
  }
}

// Sync indexes
const Chapter = mongoose.model('Chapter');
const BookPart = mongoose.model('BookPart');
await Chapter.syncIndexes().catch((err) => console.warn('Chapter syncIndexes:', err.message));
await BookPart.syncIndexes().catch((err) => console.warn('BookPart syncIndexes:', err.message));

// 2. Resolve target classes (Classes 6-12)
const allClasses = await classesCol.find({}).toArray();
const targetClasses = allClasses.filter((c) => c.number >= 6 && c.number <= 12).sort((a, b) => a.number - b.number);

// 3. Resolve target canonical reference books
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

// 4. Provision Volume 1 for NCERT and each Reference Book across Classes 6-12
const bookContexts = [
  { bookId: null, label: 'NCERT' },
  ...canonicalBooks.map((b) => ({ bookId: b._id, label: b.slug })),
];

let createdVols = 0;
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
      createdVols++;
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

console.log(`Created ${createdVols} Volume 1 records.`);
const totalVols = await bookPartsCol.countDocuments({ kind: 'volume', number: 1 });
console.log(`Total Volume 1 records in DB: ${totalVols} (expected: 35)`);

await mongoose.disconnect();
