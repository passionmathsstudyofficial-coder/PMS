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

console.log('Login status:', loginRes.status);

// Query all book-parts via admin API
const partsRes = await fetch('https://passionmathstudy.in/api/content/book-parts?limit=100', {
  headers: { Cookie: cookie, 'x-csrf-token': csrf }
});
const partsData = await partsRes.json();
console.log('Live book-parts total count:', partsData.total, 'items length:', partsData.items?.length);
for (const p of partsData.items || []) {
  console.log({
    _id: p._id,
    book: p.book,
    class: p.class,
    kind: p.kind,
    number: p.number,
    slug: p.slug,
    title: p.title,
    academicSession: p.academicSession,
    status: p.status
  });
}
