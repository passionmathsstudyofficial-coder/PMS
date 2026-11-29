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

const rsBook = '6aef59cdb886514311503af4'; // RS Aggarwal
const cls8 = '6ae1e67ff9bcc5e2a6a3cebd'; // Class 8

console.log('--- Step 1: Create Test Part in RS Aggarwal Class 8 ---');
const createRes = await fetch('https://passionmathstudy.in/api/content/book-parts', {
  method: 'POST',
  headers: {
    'Content-Type': 'application/json',
    Cookie: cookie,
    'x-csrf-token': csrf
  },
  body: JSON.stringify({
    book: rsBook,
    class: cls8,
    kind: 'part',
    number: 1,
    title: { en: 'Test Part 1', hi: 'परीक्षण भाग 1' },
    slug: 'test-part-1',
    status: 'published',
    isVisible: true,
    academicSession: '2026-27'
  })
});
console.log('Create Part status:', createRes.status);
const createdPart = await createRes.json();
console.log('Created Part ID:', createdPart._id);

console.log('\n--- Step 2: Verify in Admin API ---');
const adminCheck = await fetch(`https://passionmathstudy.in/api/content/book-parts?scope=admin&book=${rsBook}&class=${cls8}&kind=part&academicSession=2026-27`, {
  headers: { Cookie: cookie, 'x-csrf-token': csrf }
});
const adminCheckData = await adminCheck.json();
console.log('Admin Parts count:', adminCheckData.items?.length, adminCheckData.items?.map(p => p.title?.en));

console.log('\n--- Step 3: Verify on Student Resolver ---');
const studentCheck = await fetch('https://passionmathstudy.in/api/public/resolve?path=/reference-books/rs-aggarwal/class-8&session=2026-27');
const studentCheckData = await studentCheck.json();
console.log('Student hasParts:', studentCheckData.data?.hasParts);
console.log('Student parts count:', studentCheckData.data?.parts?.length);
console.log('Student part title:', studentCheckData.data?.parts?.[0]?.title?.en);

console.log('\n--- Step 4: Delete Test Part ---');
const delRes = await fetch(`https://passionmathstudy.in/api/content/book-parts/${createdPart._id}`, {
  method: 'DELETE',
  headers: { Cookie: cookie, 'x-csrf-token': csrf }
});
console.log('Delete status:', delRes.status);

console.log('\n--- Step 5: Verify Removed from Both Admin and Student ---');
const adminAfter = await fetch(`https://passionmathstudy.in/api/content/book-parts?scope=admin&book=${rsBook}&class=${cls8}&kind=part&academicSession=2026-27`, {
  headers: { Cookie: cookie, 'x-csrf-token': csrf }
});
const adminAfterData = await adminAfter.json();
console.log('Admin Parts count after delete:', adminAfterData.items?.length);

const studentAfter = await fetch('https://passionmathstudy.in/api/public/resolve?path=/reference-books/rs-aggarwal/class-8&session=2026-27');
const studentAfterData = await studentAfter.json();
console.log('Student hasParts after delete:', studentAfterData.data?.hasParts);
console.log('Student parts count after delete:', studentAfterData.data?.parts?.length);
