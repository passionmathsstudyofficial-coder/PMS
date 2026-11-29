import mongoose from 'mongoose';
import dotenv from 'dotenv';
dotenv.config({ path: 'server/.env' });

await mongoose.connect(process.env.MONGODB_URI);

console.log('Connected DB name in URI:', mongoose.connection.db.databaseName);

const adminDb = mongoose.connection.db.admin();
const dbs = await adminDb.listDatabases();
console.log('All databases on cluster:', dbs.databases.map(d => ({ name: d.name, size: d.sizeOnDisk })));

for (const dbInfo of dbs.databases) {
  if (dbInfo.name === 'admin' || dbInfo.name === 'local') continue;
  const db = mongoose.connection.client.db(dbInfo.name);
  const collections = await db.listCollections().toArray();
  for (const c of collections) {
    if (['books', 'bookparts', 'classes', 'chapters'].includes(c.name)) {
      const count = await db.collection(c.name).countDocuments();
      console.log(`\n--- DB: ${dbInfo.name} | Collection: ${c.name} | Count: ${count} ---`);
      if (c.name === 'books') {
        const docs = await db.collection(c.name).find({}).toArray();
        docs.forEach(b => console.log(`  Book: ${b._id} | slug: ${b.slug} | title: ${JSON.stringify(b.title?.en || b.title)}`));
      }
      if (c.name === 'classes') {
        const docs = await db.collection(c.name).find({}).toArray();
        docs.forEach(cl => console.log(`  Class: ${cl._id} | num: ${cl.number} | slug: ${cl.slug}`));
      }
      if (c.name === 'bookparts') {
        const docs = await db.collection(c.name).find({}).toArray();
        docs.forEach(bp => console.log(`  BookPart: ${bp._id} | book: ${bp.book} | class: ${bp.class} | ${bp.kind} ${bp.number} | slug: ${bp.slug} | title: ${JSON.stringify(bp.title)}`));
      }
      if (c.name === 'chapters') {
        const docs = await db.collection(c.name).find({ book: { $ne: null } }).toArray();
        console.log(`  Chapters with book != null: ${docs.length}`);
        docs.forEach(ch => console.log(`    Ch: ${ch._id} | book: ${ch.book} | class: ${ch.class} | num: ${ch.number} | part: ${ch.part} | slug: ${ch.slug}`));
      }
    }
  }
}

await mongoose.disconnect();
