// Aturan skor dan pembagian soal per tingkat kesulitan (dipakai panel admin).
// Tingkat kesulitan 1-10 dikelompokkan: Mudah 1-3, Sedang 4-7, Susah 8-10.
// Bobot per soal: susah > sedang > mudah. Skor tiap subtes selalu berskala 1000
// dan menyesuaikan jumlah soal yang diberikan (sedikit soal = poin per soal lebih besar).
(function (root) {
  const LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const BANDS = [
    { key: 'mudah', label: 'Mudah', min: 1, max: 3, weight: 1 },
    { key: 'sedang', label: 'Sedang', min: 4, max: 7, weight: 1.5 },
    { key: 'susah', label: 'Susah', min: 8, max: 10, weight: 2 }
  ];
  // Acuan pembagian 30 soal: mudah 9, sedang 16, susah 5.
  const BASE_BANDS = [9, 16, 5];
  const BASE30 = [3, 3, 3, 4, 5, 4, 3, 2, 2, 1];
  const SUB_MAX = { 'penalaran umum': 30, 'literasi bahasa indonesia': 30,
    'pengetahuan & pemahaman umum': 20, 'pemahaman bacaan & menulis': 20, 'pengetahuan kuantitatif': 20,
    'literasi bahasa inggris': 20, 'penalaran matematika': 20 };
  const ALIAS = { pu: 'penalaran umum', lbi: 'literasi bahasa indonesia', ppu: 'pengetahuan & pemahaman umum',
    pbm: 'pemahaman bacaan & menulis', pk: 'pengetahuan kuantitatif', lbe: 'literasi bahasa inggris', pm: 'penalaran matematika' };

  // Jumlah maksimal soal untuk nama subtes; null bila nama subtes tidak dikenali.
  function maxQuestions(title) {
    const k = String(title).trim().toLowerCase().replace(/\s+/g, ' ').replace(/\bdan\b/g, '&');
    return SUB_MAX[ALIAS[k] || k] || null;
  }

  function bandIndex(level) {
    const n = Math.min(10, Math.max(1, Math.round(Number(level) || 5)));
    return n <= 3 ? 0 : n <= 7 ? 1 : 2;
  }
  const bandOf = (level) => BANDS[bandIndex(level)];
  const bandLabel = (level) => BANDS[bandIndex(level)].label;

  // Membagi n soal ke 3 tingkat kesulitan mengikuti pola acuan (metode sisa terbesar, total selalu n).
  function distribute(n) {
    n = Math.max(0, Math.round(Number(n) || 0));
    const raw = BASE_BANDS.map((c) => (c * n) / 30);
    const out = raw.map(Math.floor);
    let left = n - out.reduce((a, b) => a + b, 0);
    raw.map((v, i) => [v - out[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).forEach(([, i]) => { if (left > 0) { out[i]++; left--; } });
    return out;                                   // [mudah, sedang, susah]
  }

  // Poin per soal untuk tiap tingkat kesulitan (urutan: mudah, sedang, susah).
  // counts = [mudah, sedang, susah]; total poin subtes selalu 1000.
  function pointsPerLevel(counts) {
    const total = counts.reduce((s, c, i) => s + c * BANDS[i].weight, 0);
    return counts.map((c, i) => (total > 0 ? (1000 * BANDS[i].weight) / total : 0));
  }

  // Poin per soal berdasarkan jumlah soal tiap tingkat kesulitan.
  function pointsForLevel(counts, level) { return pointsPerLevel(counts)[bandIndex(level)]; }

  const api = { LEVELS, BANDS, BASE_BANDS, BASE30, maxQuestions, bandIndex, bandOf, bandLabel, distribute, pointsPerLevel, pointsForLevel };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Scoring = api;
})(typeof window !== 'undefined' ? window : globalThis);
