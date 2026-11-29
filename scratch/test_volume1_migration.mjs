import dotenv from 'dotenv';
dotenv.config({ path: 'server/.env' });
const email = process.env.SEED_ADMIN_EMAIL || 'passionmathsstudyofficial@gmail.com';
const password = (process.env.SEED_ADMIN_PASSWORD || '').replace(/^"|"$/g, '');

const loginRes = await fetch('https://passionmathstudy.in/api/auth/login', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ email, password })
});
console.log('Login status:', loginRes.status);
const cookie = loginRes.headers.get('set-cookie');
const loginData = await loginRes.json();
console.log('Login data keys:', Object.keys(loginData));
const csrf = loginData.csrfToken;

async function fetchAll(endpoint) {
  const res = await fetch(`https://passionmathstudy.in/api/content/${endpoint}?limit=500&scope=admin`, {
    headers: { Cookie: cookie, 'x-csrf-token': csrf }
  });
  if (!res.ok) {
    console.error(`Failed ${endpoint}: ${res.status}`);
    return [];
  }
  const data = await res.json();
  return data.items || [];
}

const classes = (await fetchAll('classes')).sort((a, b) => a.number - b.number);
const books = await fetchAll('books');
const existingParts = await fetchAll('book-parts');

const targetBooks = [
  books.find(b => b.slug === 'rs-aggarwal'),
  books.find(b => b.slug === 'rd-sharma'),
  books.find(b => b.slug === 'ml-aggarwal'),
  books.find(b => b.slug === 'kc-sinha-maths'),
].filter(Boolean);

console.log(`Found ${classes.length} classes and ${targetBooks.length} canonical reference books.`);
console.log(`Existing BookParts: ${existingParts.length}`);

const bookContexts = [
  { book: null, name: 'NCERT' },
  ...targetBooks.map(b => ({ book: b, name: b.slug }))
];

for (const ctx of bookContexts) {
  for (const cls of classes) {
    const vol1 = existingParts.find(p => 
      p.kind === 'volume' &&
      p.number === 1 &&
      (ctx.book ? p.book?._id === ctx.book._id : !p.book) &&
      p.class?._id === cls._id
    );
    console.log(`[${ctx.name} - Class ${cls.number}] Volume 1: ${vol1 ? `Found (${vol1._id})` : 'MISSING'}`);
  }
}
