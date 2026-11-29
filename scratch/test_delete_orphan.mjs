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

const id1 = '6b02ceb77b7d81d0dbc7e08d';
const id2 = '6b02cec07b7d81d0dbc7e098';

console.log('Testing GET before delete:');
const g1 = await fetch(`https://passionmathstudy.in/api/content/book-parts/${id1}`, {
  headers: { Cookie: cookie, 'x-csrf-token': csrf }
});
console.log('GET id1:', g1.status);

const del1 = await fetch(`https://passionmathstudy.in/api/content/book-parts/${id1}`, {
  method: 'DELETE',
  headers: { Cookie: cookie, 'x-csrf-token': csrf }
});
console.log('DELETE id1 status:', del1.status);
const delData1 = await del1.json();
console.log('DELETE id1 response:', delData1);

const del2 = await fetch(`https://passionmathstudy.in/api/content/book-parts/${id2}`, {
  method: 'DELETE',
  headers: { Cookie: cookie, 'x-csrf-token': csrf }
});
console.log('DELETE id2 status:', del2.status);
const delData2 = await del2.json();
console.log('DELETE id2 response:', delData2);

// Now re-check student resolve!
const studentRes = await fetch('https://passionmathstudy.in/api/public/resolve?path=/reference-books/rs-aggarwal/class-8&session=2026-27');
const sData = await studentRes.json();
console.log('\nStudent resolve after delete:');
console.log('hasParts:', sData.data?.hasParts);
console.log('parts count:', sData.data?.parts?.length);
console.log('parts:', sData.data?.parts);
