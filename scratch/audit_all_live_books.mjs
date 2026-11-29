const refBooks = ['rs-aggarwal', 'rd-sharma', 'ml-aggarwal', 'kc-sinha-maths'];
const classes = [6, 7, 8, 9, 10, 11, 12];

console.log('=== AUDITING ALL REFERENCE BOOKS ACROSS CLASSES 6–12 ===\n');

for (const book of refBooks) {
  console.log(`--- Book: ${book} ---`);
  for (const cls of classes) {
    const url = `https://passionmathstudy.in/api/public/resolve?path=/reference-solutions/${book}/class-${cls}`;
    const res = await fetch(url);
    if (!res.ok) {
      console.log(`  Class ${cls}: HTTP ${res.status}`);
      continue;
    }
    const json = await res.json();
    const data = json.data || {};
    const vols = data.volumes || [];
    const parts = data.parts || [];
    const chapters = data.chapters || [];
    console.log(`  Class ${cls}: OK | Volumes: ${vols.length} | Parts: ${parts.length} | Total Chapters: ${chapters.length}`);
    for (const v of vols) {
      console.log(`    ↳ Vol ${v.number} (${v.slug}): ${v.chapters?.length || 0} chapters, ${v.parts?.length || 0} parts`);
    }
  }
  console.log('');
}

console.log('=== AUDITING NCERT MATHEMATICS ACROSS CLASSES 6–12 ===\n');
for (const cls of classes) {
  const url = `https://passionmathstudy.in/api/public/resolve?path=/class-${cls}/maths`;
  const res = await fetch(url);
  if (!res.ok) {
    console.log(`  Class ${cls}: HTTP ${res.status}`);
    continue;
  }
  const json = await res.json();
  const chapters = json.data?.chapters || [];
  const vols = new Set(chapters.map(c => c.volume?.number || c.volume).filter(Boolean));
  console.log(`  Class ${cls}: OK | Chapters: ${chapters.length} | Volumes detected: [${Array.from(vols).join(', ')}]`);
}
