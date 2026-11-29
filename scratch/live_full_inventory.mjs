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

console.log('Login Status:', loginRes.status, 'Admin:', loginData.admin?.email);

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

const [classes, books, bookParts, chapters, exercises, questions, solutions, topics, notes, impQuestions] = await Promise.all([
  fetchAll('classes'),
  fetchAll('books'),
  fetchAll('book-parts'),
  fetchAll('chapters'),
  fetchAll('exercises'),
  fetchAll('questions'),
  fetchAll('solutions'),
  fetchAll('topics'),
  fetchAll('notes'),
  fetchAll('important-questions'),
]);

console.log('\n=== LIVE SYSTEM INVENTORY ===');
console.log('Classes:', classes.length);
console.log('Books:', books.length);
console.log('BookParts (all):', bookParts.length);
console.log('Chapters:', chapters.length);
console.log('Exercises:', exercises.length);
console.log('Questions:', questions.length);
console.log('Solutions:', solutions.length);
console.log('Topics:', topics.length);
console.log('Notes:', notes.length);
console.log('Important Questions:', impQuestions.length);

console.log('\n--- BOOKS ---');
for (const b of books) {
  console.log(`- ${b.slug} (${b._id}) category: ${b.category} title: ${b.title?.en}`);
}

console.log('\n--- BOOK PARTS ---');
for (const p of bookParts) {
  console.log(`- ${p._id} | kind: ${p.kind} | #${p.number} ${p.slug} | book: ${p.book?.slug || p.book || 'NCERT'} | class: ${p.class?.number || p.class} | title: ${p.title?.en} | volParent: ${p.volume}`);
}

console.log('\n--- CHAPTERS PER BOOK / CURRICULUM ---');
const ncertChs = chapters.filter(c => !c.book);
console.log(`NCERT Chapters count: ${ncertChs.length}`);
for (const c of ncertChs) {
  console.log(`  NCERT Cls ${c.class?.number || c.class} Ch #${c.number} (${c.slug}) vol: ${c.volume?.number || c.volume} part: ${c.part?.number || c.part}`);
}

for (const b of books) {
  const bChs = chapters.filter(c => (c.book?._id || c.book) === b._id);
  console.log(`Book ${b.slug} Chapters count: ${bChs.length}`);
  for (const c of bChs) {
    console.log(`  ${b.slug} Cls ${c.class?.number || c.class} Ch #${c.number} (${c.slug}) vol: ${c.volume?.number || c.volume} part: ${c.part?.number || c.part}`);
  }
}
