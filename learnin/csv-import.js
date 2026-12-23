// Pembaca CSV dan pemeriksa soal untuk fitur Impor di panel admin (tanpa DOM, bisa diuji terpisah).
(function (root) {
  const SUBTES = ['Penalaran Umum', 'Pengetahuan & Pemahaman Umum', 'Pemahaman Bacaan & Menulis',
    'Pengetahuan Kuantitatif', 'Literasi Bahasa Indonesia', 'Literasi Bahasa Inggris', 'Penalaran Matematika'];
  const SUB_ALIAS = { pu: SUBTES[0], ppu: SUBTES[1], pbm: SUBTES[2], pk: SUBTES[3], lbi: SUBTES[4], lbe: SUBTES[5], pm: SUBTES[6] };
  const HEAD = {
    kode: 'code', kode_soal: 'code', code: 'code',
    subtest: 'subtest', subtes: 'subtest', topik: 'topic', topic: 'topic', subtopik: 'subtopic', subtopic: 'subtopic',
    tingkat_kesulitan: 'difficulty', kesulitan: 'difficulty', difficulty: 'difficulty',
    tipe_soal: 'qtype', tipe: 'qtype', qtype: 'qtype', soal: 'question', question: 'question',
    a: 'a', b: 'b', c: 'c', d: 'd', e: 'e',
    jawaban_benar: 'answer', jawaban: 'answer', kunci: 'answer', pembahasan: 'explanation', explanation: 'explanation'
  };
  const LABEL = { subtest: 'subtest', question: 'soal', answer: 'jawaban_benar' };

  const squash = (s) => String(s).trim().toLowerCase().replace(/\s+/g, ' ');
  const dedupKey = (q) => squash(q);
  // Kode soal (bila ada) dipakai sebagai kunci utama; teks soal jadi kunci cadangan.
  const codeKey = (q) => squash(q || '');
  // Semua isi soal yang ikut dibandingkan agar perubahan bisa terdeteksi.
  const contentKey = (q) => JSON.stringify([
    squash(q.subtest || ''), squash(q.topic || ''), squash(q.subtopic || ''), squash(q.question || ''),
    Number(q.difficulty) || 5, q.qtype || 'pilihan_ganda',
    (q.options || []).map((o) => squash(o)),
    q.answer === null || q.answer === undefined ? null : Number(q.answer),
    (q.answer_keys || []).map((k) => squash(k)),
    squash(q.explanation || '')
  ]);
  // Teks polos singkat untuk pratinjau perubahan (tanpa DOM).
  function brief(v, max = 90) {
    const s = String(v === null || v === undefined ? '' : v).replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/\s+/g, ' ').trim();
    return s.length > max ? s.slice(0, max - 1) + '…' : (s || '(kosong)');
  }
  const letters = (arr) => (arr || []).map((i) => String.fromCharCode(97 + Number(i))).join(', ');
  // Rincian tiap bagian yang berubah: [{ field, from, to }].
  function diffDetail(oldQ, newQ) {
    const out = [];
    const add = (field, from, to) => out.push({ field, from, to });
    if (squash(oldQ.subtest || '') !== squash(newQ.subtest || '')) add('subtes', oldQ.subtest, newQ.subtest);
    if (squash(oldQ.topic || '') !== squash(newQ.topic || '')) add('topik', oldQ.topic, newQ.topic);
    if (squash(oldQ.subtopic || '') !== squash(newQ.subtopic || '')) add('subtopik', oldQ.subtopic, newQ.subtopic);
    if (squash(oldQ.question || '') !== squash(newQ.question || '')) add('teks soal', oldQ.question, newQ.question);
    if ((Number(oldQ.difficulty) || 5) !== Number(newQ.difficulty)) add('tingkat kesulitan', Number(oldQ.difficulty) || 5, Number(newQ.difficulty));
    if ((oldQ.qtype || 'pilihan_ganda') !== newQ.qtype) add('tipe soal', oldQ.qtype || 'pilihan_ganda', newQ.qtype);
    const opt = (o) => (o || []).map((x) => brief(x, 40)).join(' | ');
    if (opt(oldQ.options) !== opt(newQ.options)) add('pilihan jawaban', opt(oldQ.options), opt(newQ.options));
    const keyList = (q) => ['pg_kompleks', 'benar_salah', 'lemah_kuat'].includes(qtypeKey(q));
    const keyOf = (q) => (q.qtype === 'isian'
      ? (q.answer_keys || []).map((x) => squash(x)).join(', ')
      : letters(q.answer_keys));
    const ans = (q) => (q.qtype === 'isian' || keyList(q) ? keyOf(q) : (q.answer === null || q.answer === undefined ? '' : String.fromCharCode(97 + Number(q.answer))));
    if (qtypeKey(oldQ) !== qtypeKey(newQ) || ans(oldQ) !== ans(newQ) || keyOf(oldQ) !== keyOf(newQ)) {
      add('kunci jawaban', ans(oldQ), ans(newQ));
    }
    if (squash(oldQ.explanation || '') !== squash(newQ.explanation || '')) add('pembahasan', oldQ.explanation, newQ.explanation);
    return out;
  }
  const qtypeKey = (q) => q.qtype || 'pilihan_ganda';
  // Ringkasan nama bagian yang berubah antara soal lama dan soal baru dari CSV.
  function diffRow(oldQ, newQ) {
    return [...new Set(diffDetail(oldQ, newQ).map((d) => d.field))];
  }

  // Mendukung pemisah koma, titik koma (Excel Indonesia), atau tab; sel boleh berisi baris baru bila diapit tanda kutip.
  function parseCSV(text) {
    text = String(text).replace(/^\ufeff/, '');
    const firstLine = text.split(/\r?\n/, 1)[0];
    const counts = { ',': 0, ';': 0, '\t': 0 };
    let inQ = false;
    for (const ch of firstLine) {
      if (ch === '"') inQ = !inQ;
      else if (!inQ && ch in counts) counts[ch]++;
    }
    const delim = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0];
    const rows = [];
    let row = [], field = '', q = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (q) {
        if (c === '"') { if (text[i + 1] === '"') { field += '"'; i++; } else q = false; }
        else field += c;
      } else if (c === '"') q = true;
      else if (c === delim) { row.push(field); field = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(field); field = ''; rows.push(row); row = [];
      } else field += c;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows;
  }

  function matchSubtest(raw) {
    const k = squash(raw).replace(/\bdan\b/g, '&');
    return SUB_ALIAS[k] || SUBTES.find((s) => s.toLowerCase() === k) || null;
  }
  function matchType(raw) {
    const k = squash(raw).replace(/[\s\-/]+/g, '_');
    if (!k || ['pilihan_ganda', 'pg', 'pilgan'].includes(k)) return 'pilihan_ganda';
    if (['pg_kompleks', 'pilihan_ganda_kompleks', 'kompleks', 'pgk'].includes(k)) return 'pg_kompleks';
    if (['isian', 'isian_singkat'].includes(k)) return 'isian';
    if (['benar_salah', 'pernyataan_benar_salah', 'benar_salah_pernyataan', 'bs', 'true_false'].includes(k)) return 'benar_salah';
    if (['lemah_kuat', 'memperlemah_memperkuat', 'lemah_kuat_pernyataan', 'kuat_lemah'].includes(k)) return 'lemah_kuat';
    return null;
  }
  function matchDifficulty(raw) {
    const d = squash(raw);
    if (!d) return 5;
    if (d === 'mudah') return 2;
    if (d === 'sedang') return 5;
    if (d === 'sulit') return 8;
    const n = Number(d.replace(',', '.'));
    return Number.isFinite(n) && n >= 1 && n <= 10 ? Math.round(n) : null;
  }
  function parseLetters(raw) {
    const s = squash(raw);
    if (!/^[a-e]([\s,;|/&]*[a-e])*$/.test(s)) return null;
    return [...new Set(s.match(/[a-e]/g).map((c) => c.charCodeAt(0) - 97))].sort((x, y) => x - y);
  }

  // rows = hasil parseCSV. Mengembalikan { valid, errors } atau { error }.
  function build(rows) {
    if (!rows.length) return { error: 'File kosong.' };
    const idx = {};
    rows[0].forEach((h, i) => {
      const k = HEAD[String(h).trim().toLowerCase().replace(/[\s-]+/g, '_')];
      if (k && !(k in idx)) idx[k] = i;
    });
    const missing = ['subtest', 'question', 'answer'].filter((k) => !(k in idx));
    if (missing.length) return { error: 'Kolom wajib tidak ditemukan: ' + missing.map((k) => LABEL[k]).join(', ') + '. Pastikan baris pertama berisi nama kolom.' };
    const get = (r, k) => (k in idx ? String(r[idx[k]] === undefined ? '' : r[idx[k]]).trim() : '');

    const valid = [], errors = [];
    rows.slice(1).forEach((r, n) => {
      if (r.every((c) => String(c).trim() === '')) return;
      const line = n + 2;                       // nomor baris seperti di Excel
      const errs = [];
      const subtest = matchSubtest(get(r, 'subtest'));
      if (!subtest) errs.push('subtes tidak dikenali ("' + get(r, 'subtest') + '")');
      const qtype = matchType(get(r, 'qtype'));
      if (!qtype) errs.push('tipe_soal tidak dikenali ("' + get(r, 'qtype') + '")');
      const difficulty = matchDifficulty(get(r, 'difficulty'));
      if (difficulty === null) errs.push('tingkat_kesulitan harus angka 1 sampai 10');
      const question = get(r, 'question');
      if (!question) errs.push('soal kosong');

      let options = [], answer = null, answer_keys = null;
      if (qtype === 'isian') {
        answer_keys = get(r, 'answer').split(/[;|\n]+/).map((x) => x.trim()).filter(Boolean);
        if (!answer_keys.length) errs.push('jawaban_benar kosong');
      } else if (qtype === 'benar_salah' || qtype === 'lemah_kuat') {
        const stmts = ['a', 'b', 'c', 'd', 'e'].map((k) => get(r, k));
        let last = -1; stmts.forEach((t, i) => { if (t) last = i; });
        if (last < 1) errs.push('pernyataan a dan b harus terisi (minimal dua pernyataan)');
        else if (stmts.slice(0, last + 1).some((t) => !t)) errs.push('pernyataan a sampai e harus diisi berurutan tanpa ada yang kosong');
        options = stmts.slice(0, Math.max(0, last + 1));
        const raw = squash(get(r, 'answer'));
        const first = qtype === 'benar_salah' ? 'Benar' : 'Memperlemah';
        if (!raw) errs.push('jawaban_benar kosong (tulis huruf pernyataan yang ' + first + ', contoh: a,c; atau - jika tidak ada)');
        else if (raw === '-') answer_keys = [];
        else if (!/^[a-e]([\s,;|/&]*[a-e])*$/.test(raw)) errs.push('jawaban_benar harus huruf a sampai e ("' + get(r, 'answer') + '")');
        else answer_keys = [...new Set(raw.match(/[a-e]/g).map((c) => c.charCodeAt(0) - 97))].sort((x, y) => x - y);
      } else if (qtype) {
        options = ['a', 'b', 'c', 'd', 'e'].map((k) => get(r, k));
        if (options.some((o) => !o)) errs.push('pilihan a sampai e harus terisi semua');
        const letters = parseLetters(get(r, 'answer'));
        if (!letters) errs.push('jawaban_benar harus huruf a sampai e ("' + get(r, 'answer') + '")');
        else if (qtype === 'pilihan_ganda') {
          if (letters.length !== 1) errs.push('pilihan ganda hanya boleh satu jawaban benar');
          else answer = letters[0];
        } else answer_keys = letters;
      }
      if (errs.length) { errors.push({ line, message: errs.join('; ') }); return; }
      valid.push({
        line, key: dedupKey(question), code: codeKey(get(r, 'code')),
        row: {
          code: get(r, 'code') || null,
          subtest, topic: get(r, 'topic'), subtopic: get(r, 'subtopic'), difficulty, qtype,
          question, options, answer, answer_keys, explanation: get(r, 'explanation')
        }
      });
    });
    return { valid, errors };
  }

  function templateCSV() {
    const head = 'kode;subtest;topik;subtopik;tingkat_kesulitan;tipe_soal;soal;a;b;c;d;e;jawaban_benar;pembahasan';
    const rows = [
      'PU-001;Penalaran Umum;Penalaran Induktif;Korelasi dan Kausalitas;5;pilihan_ganda;Contoh soal pilihan ganda?;Pilihan A;Pilihan B;Pilihan C;Pilihan D;Pilihan E;d;Penjelasan jawabannya.',
      'PU-002;Penalaran Umum;Penalaran Deduktif;Silogisme;7;pg_kompleks;Contoh soal dengan lebih dari satu jawaban benar?;Pernyataan 1;Pernyataan 2;Pernyataan 3;Pernyataan 4;Pernyataan 5;a,c;Penjelasan jawabannya.',
      'PM-001;Penalaran Matematika;Aljabar;Persamaan Linear;4;isian;Jika 2x + 3 = 11, berapakah x?;;;;;;4;Pindahkan 3 ke ruas kanan lalu bagi 2.',
      'PU-003;Penalaran Umum;Penalaran Analitis;Kesimpulan;5;benar_salah;Perhatikan pernyataan berikut tentang teks di atas.;Semua siswa menyukai matematika.;Sebagian siswa menyukai fisika.;Tidak ada siswa yang menyukai keduanya.;;;a,c;Pembahasan tiap pernyataan.',
      'PU-004;Penalaran Umum;Penalaran Analitis;Penguatan dan Pelemahan;6;lemah_kuat;Manakah pernyataan yang memperlemah dan memperkuat argumen di atas?;Harga kebutuhan pokok naik sehingga daya beli turun.;Data menunjukkan penjualan ritel meningkat.;Pemerintah memberi bantuan langsung tunai.;;;b;Pembahasan tiap pernyataan.'
    ];
    return '\ufeff' + [head].concat(rows).join('\r\n') + '\r\n';
  }

  const api = { SUBTES, parseCSV, build, templateCSV, dedupKey, codeKey, contentKey, diffRow, diffDetail, brief };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.CsvImport = api;
})(typeof window !== 'undefined' ? window : globalThis);
