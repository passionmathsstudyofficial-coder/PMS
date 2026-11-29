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
const cls10 = classes.find(c => c.number === 10);

const chsRes = await fetch('https://passionmathstudy.in/api/content/chapters?limit=200&scope=admin', {
  headers: { Cookie: cookie, 'x-csrf-token': csrf }
});
const allChapters = (await chsRes.json()).items || [];
const cls10Chs = allChapters.filter(c => !c.book && c.class?._id === cls10._id);

const exRes = await fetch('https://passionmathstudy.in/api/content/exercises?limit=500&scope=admin', {
  headers: { Cookie: cookie, 'x-csrf-token': csrf }
});
const allExercises = (await exRes.json()).items || [];

console.log(`NCERT Class 10 has ${cls10Chs.length} chapters:`);
for (const ch of cls10Chs) {
  const exes = allExercises.filter(e => e.chapter?._id === ch._id || e.chapter === ch._id);
  console.log(`ID: ${ch._id} | Ch #${ch.number} (${ch.slug}) "${ch.title?.en}" | vol: ${ch.volume?._id || ch.volume} (#${ch.volume?.number}) | part: ${ch.part?._id || ch.part} | Exercises: ${exes.length}`);
}
