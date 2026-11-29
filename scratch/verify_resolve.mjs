const res1 = await fetch('https://passionmathstudy.in/api/public/resolve?path=/reference-solutions/rs-aggarwal/class-8');
console.log('RS Aggarwal Class 8 HTTP status:', res1.status);
if (res1.ok) {
  const json = await res1.json();
  const data = json.data;
  console.log('Level:', data.level);
  console.log('Has Parts:', data.hasParts, 'Parts count:', data.parts?.length);
  console.log('Has Volumes:', data.hasVolumes, 'Volumes count:', data.volumes?.length);
  if (data.volumes?.length) {
    data.volumes.forEach(v => console.log(`  Volume ${v.number} (${v.slug}): ${v.chapters?.length} chapters, ${v.parts?.length} parts`));
  }
}

const res2 = await fetch('https://passionmathstudy.in/api/public/resolve?path=/class-10/maths');
console.log('\nNCERT Class 10 Maths HTTP status:', res2.status);
if (res2.ok) {
  const json = await res2.json();
  const chapters = json.data?.chapters || [];
  console.log(`Total chapters: ${chapters.length}`);
  const withVol = chapters.filter(c => c.volume);
  console.log(`Chapters with volume: ${withVol.length}`);
}
