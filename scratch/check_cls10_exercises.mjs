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

const chsRes = await fetch('https://passionmathstudy.in/api/content/chapters?class=6ae1e67ff9bcc5e2a6a3cebb&limit=100&scope=admin', {
  headers: { Cookie: cookie, 'x-csrf-token': csrf }
});
const chapters = (await chsRes.json()).items || [];

for (const ch of chapters) {
  const exRes = await fetch(`https://passionmathstudy.in/api/content/exercises?chapter=${ch._id}&scope=admin`, {
    headers: { Cookie: cookie, 'x-csrf-token': csrf }
  });
  const exs = (await exRes.json()).items || [];
  console.log(`Ch ID: ${ch._id} | #${ch.number} (${ch.slug}) "${ch.title?.en}" | vol: ${ch.volume?._id || ch.volume} | part: ${ch.part?._id || ch.part} | Exercises: ${exs.length}`);
  for (const ex of exs) {
    const qRes = await fetch(`https://passionmathstudy.in/api/content/questions?exercise=${ex._id}&scope=admin`, {
      headers: { Cookie: cookie, 'x-csrf-token': csrf }
    });
    const qs = (await qRes.json()).items || [];
    console.log(`    Ex ID: ${ex._id} | #${ex.number} (${ex.slug}) "${ex.title?.en}" | Questions: ${qs.length}`);
  }
}
