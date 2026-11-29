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

const clsRes = await fetch('https://passionmathstudy.in/api/content/classes?limit=50&scope=admin', {
  headers: { Cookie: cookie, 'x-csrf-token': csrf }
});
const classes = (await clsRes.json()).items || [];
const cls9 = classes.find(c => c.number === 9);

const partsRes = await fetch('https://passionmathstudy.in/api/content/book-parts?limit=100&scope=admin', {
  headers: { Cookie: cookie, 'x-csrf-token': csrf }
});
const parts = (await partsRes.json()).items || [];
console.log('Parts for Class 9:', parts.filter(p => p.class?._id === cls9._id));

const chsRes = await fetch('https://passionmathstudy.in/api/content/chapters?limit=100&scope=admin', {
  headers: { Cookie: cookie, 'x-csrf-token': csrf }
});
const chapters = (await chsRes.json()).items || [];
const cls9Chs = chapters.filter(c => c.class?._id === cls9._id);
console.log('Chapters for Class 9: count =', cls9Chs.length);
console.log(JSON.stringify(cls9Chs.map(c => ({
  _id: c._id,
  number: c.number,
  slug: c.slug,
  title: c.title,
  volume: c.volume,
  part: c.part,
  academicSession: c.academicSession,
  book: c.book
})), null, 2));
