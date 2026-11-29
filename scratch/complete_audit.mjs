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

// 1. Fetch all classes
const classRes = await fetch('https://passionmathstudy.in/api/content/classes?limit=50', {
  headers: { Cookie: cookie, 'x-csrf-token': csrf }
});
const classData = await classRes.json();
const classes = (classData.items || []).sort((a, b) => a.number - b.number);
console.log('Classes found:', classes.map(c => `Class ${c.number} (${c._id})`));

// 2. Fetch all books
const booksRes = await fetch('https://passionmathstudy.in/api/content/books?limit=50', {
  headers: { Cookie: cookie, 'x-csrf-token': csrf }
});
const booksData = await booksRes.json();
const books = booksData.items || [];
console.log('Books found:', books.map(b => `${b.slug} (${b._id})`));

// 3. Fetch all book-parts without any filter (raw count)
const allPartsRes = await fetch('https://passionmathstudy.in/api/content/book-parts?limit=200', {
  headers: { Cookie: cookie, 'x-csrf-token': csrf }
});
const allPartsData = await allPartsRes.json();
console.log(`\n=== TOTAL BOOKPARTS IN DB: ${allPartsData.items?.length || 0} ===`);
for (const p of allPartsData.items || []) {
  console.log(`  Part ID: ${p._id} | Book: ${p.book?.slug || p.book || 'NCERT'} | Class: ${p.class?.number || p.class} | kind: ${p.kind} | #${p.number} ${p.slug} | title: ${JSON.stringify(p.title)} | session: ${p.academicSession} | status: ${p.status}`);
}

// 4. Fetch all chapters for reference books
const allChsRes = await fetch('https://passionmathstudy.in/api/content/chapters?limit=500', {
  headers: { Cookie: cookie, 'x-csrf-token': csrf }
});
const allChsData = await allChsRes.json();
const refChapters = (allChsData.items || []).filter(c => c.book != null);
console.log(`\n=== TOTAL REFERENCE CHAPTERS IN DB: ${refChapters.length} ===`);
for (const c of refChapters) {
  console.log(`  Ch ID: ${c._id} | Book: ${c.book?.slug || c.book} | Class: ${c.class?.number || c.class} | #${c.number} ${c.slug} | part: ${c.part} | vol: ${c.volume} | title: ${JSON.stringify(c.title)}`);
}

// 5. Test each Book and Class combination on Student Resolver vs Admin API
console.log(`\n=== AUDITING REFERENCE BOOKS: RS Aggarwal, RD Sharma, ML Aggarwal, KC Sinha across Classes 6-12 ===`);
const targetBookSlugs = ['rs-aggarwal', 'rd-sharma', 'ml-aggarwal', 'kc-sinha-maths'];
const targetClassNumbers = [6, 7, 8, 9, 10, 11, 12];

const matrix = [];

for (const bSlug of targetBookSlugs) {
  const bookDoc = books.find(b => b.slug === bSlug);
  for (const cNum of targetClassNumbers) {
    const classDoc = classes.find(c => c.number === cNum);
    if (!bookDoc || !classDoc) continue;

    // Admin API queries
    const adminPartsRes = await fetch(`https://passionmathstudy.in/api/content/book-parts?scope=admin&book=${bookDoc._id}&class=${classDoc._id}&kind=part&academicSession=2026-27`, {
      headers: { Cookie: cookie, 'x-csrf-token': csrf }
    });
    const adminParts = (await adminPartsRes.json()).items || [];

    const adminVolsRes = await fetch(`https://passionmathstudy.in/api/content/book-parts?scope=admin&book=${bookDoc._id}&class=${classDoc._id}&kind=volume&academicSession=2026-27`, {
      headers: { Cookie: cookie, 'x-csrf-token': csrf }
    });
    const adminVols = (await adminVolsRes.json()).items || [];

    const adminChsRes = await fetch(`https://passionmathstudy.in/api/content/chapters?scope=admin&book=${bookDoc._id}&class=${classDoc._id}&academicSession=2026-27`, {
      headers: { Cookie: cookie, 'x-csrf-token': csrf }
    });
    const adminChs = (await adminChsRes.json()).items || [];

    // Student Resolver query
    const studentUrl = `https://passionmathstudy.in/api/public/resolve?path=/reference-books/${bSlug}/class-${cNum}&session=2026-27`;
    const studentRes = await fetch(studentUrl);
    let studentStatus = studentRes.status;
    let studentData = null;
    if (studentStatus === 200) {
      studentData = (await studentRes.json()).data;
    }

    matrix.push({
      book: bSlug,
      class: cNum,
      adminPartsCount: adminParts.length,
      adminVolsCount: adminVols.length,
      adminChsCount: adminChs.length,
      studentStatus,
      studentHasParts: studentData?.hasParts ?? false,
      studentPartsCount: studentData?.parts?.length ?? 0,
      studentChsCount: studentData?.chapters?.length ?? 0,
      discrepancy: (adminParts.length !== (studentData?.parts?.length ?? 0))
    });
  }
}

console.log('\nAudit Matrix:');
console.table(matrix);
