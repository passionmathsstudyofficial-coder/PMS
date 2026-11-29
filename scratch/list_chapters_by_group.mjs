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

const chsRes = await fetch('https://passionmathstudy.in/api/content/chapters?limit=500&scope=admin', {
  headers: { Cookie: cookie, 'x-csrf-token': csrf }
});
const chapters = (await chsRes.json()).items || [];

console.log(`Total chapters in live DB: ${chapters.length}`);

// Group by book & class
const grouped = {};
for (const ch of chapters) {
  const bKey = ch.book?.slug || ch.book || 'NCERT';
  const cKey = `Class ${ch.class?.number || ch.class}`;
  const key = `${bKey} - ${cKey}`;
  if (!grouped[key]) grouped[key] = [];
  grouped[key].push({
    _id: ch._id,
    number: ch.number,
    slug: ch.slug,
    title: ch.title?.en,
    volume: ch.volume?.number || ch.volume,
    part: ch.part?.number || ch.part
  });
}

for (const [key, chList] of Object.entries(grouped)) {
  console.log(`\n=== ${key} (${chList.length} chapters) ===`);
  chList.sort((a, b) => (a.number || 0) - (b.number || 0));
  for (const c of chList) {
    console.log(`  Ch #${c.number} (${c.slug}) "${c.title}" [vol: ${c.volume}, part: ${c.part}]`);
  }
}
