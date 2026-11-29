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

async function fetchAll(endpoint) {
  const res = await fetch(`https://passionmathstudy.in/api/content/${endpoint}?limit=500&scope=admin`, {
    headers: { Cookie: cookie, 'x-csrf-token': csrf }
  });
  return (await res.json()).items || [];
}

const chapters = await fetchAll('chapters');
const exercises = await fetchAll('exercises');
const questions = await fetchAll('questions');
const solutions = await fetchAll('solutions');
const notes = await fetchAll('notes');
const topics = await fetchAll('topics');
const impQuestions = await fetchAll('important-questions');

console.log('=== SYSTEM AUDIT COUNTS ===');
console.log(`Chapters: ${chapters.length}`);
console.log(`Exercises: ${exercises.length}`);
console.log(`Questions: ${questions.length}`);
console.log(`Solutions: ${solutions.length}`);
console.log(`Notes: ${notes.length}`);
console.log(`Topics: ${topics.length}`);
console.log(`Important Questions: ${impQuestions.length}`);

// Check which chapters have children
const chWithChildren = chapters.map(ch => {
  const exCount = exercises.filter(e => (e.chapter?._id || e.chapter) === ch._id).length;
  const qCount = questions.filter(q => (q.chapter?._id || q.chapter) === ch._id).length;
  const nCount = notes.filter(n => (n.chapter?._id || n.chapter) === ch._id).length;
  const tCount = topics.filter(t => (t.chapter?._id || t.chapter) === ch._id).length;
  const iqCount = impQuestions.filter(iq => (iq.chapter?._id || iq.chapter) === ch._id).length;
  return {
    _id: ch._id,
    book: ch.book?.slug || ch.book || 'NCERT',
    class: ch.class?.number || ch.class,
    number: ch.number,
    slug: ch.slug,
    title: ch.title?.en,
    exCount,
    qCount,
    nCount,
    tCount,
    iqCount,
    totalChildren: exCount + qCount + nCount + tCount + iqCount
  };
}).filter(c => c.totalChildren > 0);

console.log('\nChapters with content attached:');
console.table(chWithChildren);
