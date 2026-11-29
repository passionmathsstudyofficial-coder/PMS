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

// Fetch all bookparts IDs
const partsRes = await fetch('https://passionmathstudy.in/api/content/book-parts?limit=500', {
  headers: { Cookie: cookie, 'x-csrf-token': csrf }
});
const validPartIds = new Set(((await partsRes.json()).items || []).map(p => String(p._id)));
console.log('Valid bookpart IDs count:', validPartIds.size);

// Fetch all chapters
const chsRes = await fetch('https://passionmathstudy.in/api/content/chapters?limit=500', {
  headers: { Cookie: cookie, 'x-csrf-token': csrf }
});
const chapters = (await chsRes.json()).items || [];
console.log('Total chapters in DB:', chapters.length);

let orphanedParts = 0;
let orphanedVols = 0;

for (const ch of chapters) {
  if (ch.part) {
    const pId = String(ch.part._id || ch.part);
    if (!validPartIds.has(pId)) {
      console.log(`ORPHANED PART in Ch ${ch._id} (#${ch.number} ${ch.slug}): partId ${pId} does not exist!`);
      orphanedParts++;
    }
  }
  if (ch.volume) {
    const vId = String(ch.volume._id || ch.volume);
    if (!validPartIds.has(vId)) {
      console.log(`ORPHANED VOLUME in Ch ${ch._id} (#${ch.number} ${ch.slug}): volumeId ${vId} does not exist!`);
      orphanedVols++;
    }
  }
}

console.log(`Audit complete: ${orphanedParts} orphaned parts, ${orphanedVols} orphaned volumes.`);
