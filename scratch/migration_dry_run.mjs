import dotenv from 'dotenv';
dotenv.config({ path: 'server/.env' });
const email = process.env.SEED_ADMIN_EMAIL || 'passionmathsstudyofficial@gmail.com';
const password = (process.env.SEED_ADMIN_PASSWORD || '').replace(/^"|"$/g, '');

const loginRes = await fetch('https://passionmathstudy.in/api/auth/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email, password })
});
const cookie = loginRes.headers.get('set-cookie');
const loginData = await loginRes.json();
const csrf = loginData.csrfToken;

console.log('Login Status:', loginRes.status);

// Fetch classes
const classRes = await fetch('https://passionmathstudy.in/api/content/classes?limit=50&scope=admin', {
  headers: { Cookie: cookie, 'x-csrf-token': csrf }
});
const classes = ((await classRes.json()).items || []).sort((a, b) => a.number - b.number);

// Fetch books
const booksRes = await fetch('https://passionmathstudy.in/api/content/books?limit=50&scope=admin', {
  headers: { Cookie: cookie, 'x-csrf-token': csrf }
});
const books = (await booksRes.json()).items || [];

const targetBooks = [
  books.find(b => b.slug === 'rs-aggarwal'),
  books.find(b => b.slug === 'rd-sharma'),
  books.find(b => b.slug === 'ml-aggarwal'),
  books.find(b => b.slug === 'kc-sinha-maths'),
].filter(Boolean);

console.log('Target Reference Books:', targetBooks.map(b => `${b.slug} (${b._id})`));
console.log('Target Classes:', classes.map(c => `Class ${c.number} (${c._id})`));

// Check existing BookParts (volumes and parts)
const partsRes = await fetch('https://passionmathstudy.in/api/content/book-parts?limit=500&scope=admin', {
  headers: { Cookie: cookie, 'x-csrf-token': csrf }
});
const existingParts = (await partsRes.json()).items || [];
console.log('Existing BookParts count:', existingParts.length);

// Plan:
// 1. NCERT Volume 1 for Classes 6-12 (7 records)
// 2. Ref Books Volume 1 for 4 books x 7 classes = 28 records
// Total Volume 1 records needed = 35.

const missingVolumes = [];
for (const cls of classes) {
  // NCERT
  const hasNcertVol1 = existingParts.find(p => !p.book && p.class?._id === cls._id && p.kind === 'volume' && p.number === 1);
  if (!hasNcertVol1) {
    missingVolumes.push({ book: null, class: cls, bookSlug: 'NCERT' });
  }

  // Ref books
  for (const b of targetBooks) {
    const hasBookVol1 = existingParts.find(p => p.book?._id === b._id && p.class?._id === cls._id && p.kind === 'volume' && p.number === 1);
    if (!hasBookVol1) {
      missingVolumes.push({ book: b, class: cls, bookSlug: b.slug });
    }
  }
}

console.log(`\nVolume 1 records to create: ${missingVolumes.length}`);
for (const mv of missingVolumes) {
  console.log(`  - ${mv.bookSlug} Class ${mv.class.number}`);
}
