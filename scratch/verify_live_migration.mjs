// Test public endpoint for reference solutions and NCERT
const res1 = await fetch('https://passionmathstudy.in/api/public/content/reference-solutions/rs-aggarwal/class-8');
console.log('RS Aggarwal Class 8 HTTP status:', res1.status);
if (res1.ok) {
  const data = await res1.json();
  console.log('Level:', data.data?.level);
  console.log('Has Parts:', data.data?.hasParts, 'Parts length:', data.data?.parts?.length);
  console.log('Has Volumes:', data.data?.hasVolumes, 'Volumes length:', data.data?.volumes?.length);
  console.log('Chapters length:', data.data?.chapters?.length);
}

const res2 = await fetch('https://passionmathstudy.in/api/public/content/reference-solutions');
console.log('Reference Solutions Hub status:', res2.status);

const res3 = await fetch('https://passionmathstudy.in/api/public/content/class-10/maths');
console.log('NCERT Class 10 Maths status:', res3.status);
if (res3.ok) {
  const data = await res3.json();
  const chapters = data.data?.chapters || [];
  const withVol = chapters.filter(c => c.volume);
  console.log(`NCERT Class 10 chapters: ${chapters.length}, with volume: ${withVol.length}`);
}
