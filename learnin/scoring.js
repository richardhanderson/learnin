// Aturan skor dan estimasi pembagian soal per level (dipakai panel admin).
(function (root) {
  const LEVELS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
  const BASE30 = [3, 3, 3, 4, 5, 4, 3, 2, 2, 1];      // pembagian 30 soal: tabel acuan
  const weight = (level) => 6.2 + 5.5 * level;        // level 1 = 11,7 ... level 10 = 61,2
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

  // Membagi n soal ke 10 level mengikuti pola tabel acuan (metode sisa terbesar, total selalu n).
  function distribute(n) {
    const raw = BASE30.map((c) => (c * n) / 30);
    const out = raw.map(Math.floor);
    let left = n - out.reduce((a, b) => a + b, 0);
    raw.map((v, i) => [v - out[i], i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).forEach(([, i]) => { if (left > 0) { out[i]++; left--; } });
    return out;
  }

  // Poin per soal di tiap level bila komposisi soal = counts (skala total 1000).
  function pointsPerLevel(counts) {
    const total = counts.reduce((s, c, i) => s + c * weight(i + 1), 0);
    return counts.map((c, i) => (total > 0 ? (1000 * weight(i + 1)) / total : 0));
  }

  const api = { LEVELS, BASE30, weight, maxQuestions, distribute, pointsPerLevel };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Scoring = api;
})(typeof window !== 'undefined' ? window : globalThis);
