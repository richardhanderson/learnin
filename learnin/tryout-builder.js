// Halaman khusus admin untuk menyusun soal dalam satu tryout.
// Keamanan sebenarnya ada di database (RLS): hanya akun dengan role 'admin' yang boleh menulis.
(function () {
  const $ = (id) => document.getElementById(id);
  const SUBTES = ['Penalaran Umum', 'Pengetahuan & Pemahaman Umum', 'Pemahaman Bacaan & Menulis',
    'Pengetahuan Kuantitatif', 'Literasi Bahasa Indonesia', 'Literasi Bahasa Inggris', 'Penalaran Matematika'];
  const LETTERS = ['A', 'B', 'C', 'D', 'E'];
  const QTYPE = { pilihan_ganda: 'pilihan ganda', pg_kompleks: 'PG kompleks', isian: 'isian singkat', benar_salah: 'benar–salah', lemah_kuat: 'memperlemah/memperkuat' };
  const IMG_PREFIX = (typeof SUPABASE_URL !== 'undefined' ? SUPABASE_URL : '') + '/storage/v1/object/public/content-images/';
  const plain = (h) => new DOMParser()
    .parseFromString(String(h || '').replace(/<\/(div|p|li|h3)>|<br\s*\/?>/gi, ' '), 'text/html')
    .body.textContent.replace(/\s+/g, ' ').trim();
  function mini(label, fn, danger) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'mini' + (danger ? ' danger' : ''); b.textContent = label;
    b.addEventListener('click', fn);
    return b;
  }
  let toastTimer;
  function toast(text, bad) {
    const t = $('toast');
    t.textContent = text;
    t.className = 'toast' + (bad ? ' bad' : '');
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 3500);
  }
  function gate(msg) {
    $('panel').hidden = true;
    $('gate').hidden = false;
    $('gate-msg').textContent = msg;
  }
  const pickSel = new Map();
  // ===== Susun tryout: subtes dan soalnya =====
  const MODE_HELP = {
    langsung: 'Mode langsung: subtes berjalan berurutan tanpa jeda, seperti UTBK asli.',
    jeda: 'Mode jeda: setelah tiap subtes ada waktu istirahat, atur lamanya di kolom "Jeda setelah subtes".',
    fleksibel: 'Mode fleksibel: tiap subtes punya tombol Mulai sendiri dan boleh dikerjakan kapan saja, bebas urutan.'
  };
  let bTryout = null, openPicker = null;
  const pendingSaves = new Set();
  let checkMode = false;
  try { checkMode = localStorage.getItem('learnin_builder_check') === '1'; } catch (e) { /* abaikan */ }
  const collapsedSecs = new Set();          // subtes yang diciutkan (panah >)
  const expandedQ = new Set();              // soal yang detailnya dibuka (panah >)
  const checkSel = new Map();               // section id -> Set(question id) yang dicentang
  const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const labeled = (text, input) => { const l = mk('label', 'b-lab'); l.append(mk('span', '', text), input); return l; };
  const numInput = (v, min) => { const i = document.createElement('input'); i.type = 'number'; i.min = min; i.value = v; return i; };
  const mathInto = (node, text) => { if (window.MathFmt) MathFmt.set(node, text); else node.textContent = text || ''; return node; };
  const bandBadge = (level) => mk('span', 'badge band-' + Scoring.bandOf(level).key, Scoring.bandLabel(level) + ' · L' + level);

  async function openBuilder(t) {
    bTryout = t; openPicker = null;
    collapsedSecs.clear(); expandedQ.clear(); checkSel.clear();
    $('builder-title').textContent = 'Susun: ' + t.title;
    $('builder-mode').textContent = MODE_HELP[t.mode] || '';
    await renderBuilder();
  }

  async function renderBuilder() {
    await Promise.all([...pendingSaves]);          // pastikan perubahan nama/durasi sudah tersimpan
    const box = $('builder-body');
    const sr = await sb.from('tryout_sections').select('*').eq('tryout_id', bTryout.id).order('position');
    if (sr.error) { box.textContent = 'Gagal memuat: ' + sr.error.message; return; }
    const secs = sr.data;
    const byTq = {};
    if (secs.length) {
      const qr = await sb.from('tryout_questions')
        .select('section_id, position, questions(id, code, question, image_url, image_pos, options, answer, answer_keys, explanation, qtype, bank, difficulty, subtest, topic, subtopic)')
        .in('section_id', secs.map((s) => s.id)).order('position');
      if (qr.error) { box.textContent = 'Gagal memuat soal: ' + qr.error.message; return; }
      qr.data.forEach((r) => { (byTq[r.section_id] = byTq[r.section_id] || []).push(r); });
    }
    box.textContent = '';

    // Bilah mode: centang (pilih banyak soal) atau urutan (nomor + panah naik/turun)
    const tb = mk('div', 'b-toolbar');
    const lab = mk('label', 'bulk-all');
    const cb = document.createElement('input'); cb.type = 'checkbox'; cb.checked = checkMode; cb.id = 'b-checkmode';
    cb.addEventListener('change', () => {
      checkMode = cb.checked;
      try { localStorage.setItem('learnin_builder_check', checkMode ? '1' : '0'); } catch (e) { /* abaikan */ }
      checkSel.clear();
      renderBuilder();
    });
    lab.append(cb, document.createTextNode(' Mode centang'));
    tb.append(lab, mk('span', 'hint', checkMode
      ? 'Centang soal untuk mengeluarkannya sekaligus. Matikan mode centang untuk mengubah urutan soal.'
      : 'Mode urutan: geser ikon ⋮⋮ di tiap soal ke atas atau ke bawah untuk mengubah urutannya.'));
    box.append(tb);

    if (!secs.length) box.append(mk('p', 'hint', 'Belum ada subtes. Klik "+ Tambah subtes".'));
    secs.forEach((s) => box.append(sectionCard(s, byTq[s.id] || [])));
  }

  function questionDetail(q) {
    const d = mk('div', 'b-qdetail');
    d.append(mk('p', 'hint', [q.subtest, q.topic, q.subtopic, QTYPE[q.qtype] || 'pilihan ganda',
      'Tingkat ' + q.difficulty + '/10 (' + Scoring.bandLabel(q.difficulty) + ')'].filter(Boolean).join(' · ')));
    d.append(mathInto(mk('div', 'b-qtext'), q.question || '(soal kosong)'));
    if (q.image_url) d.append(window.MathFmt ? MathFmt.imagePanel(q.image_url, 'Gambar soal') : mk('p', 'hint', 'Ada gambar.'));
    if (q.qtype === 'isian') {
      d.append(mk('p', '', 'Jawaban benar: ' + ((q.answer_keys || []).join(' atau ') || '-')));
    } else if (q.qtype === 'benar_salah' || q.qtype === 'lemah_kuat') {
      const labels = q.qtype === 'benar_salah' ? ['Benar', 'Salah'] : ['Memperlemah', 'Memperkuat'];
      const keys = (q.answer_keys || []).map(Number);
      const ul = mk('ul', 'b-qopts');
      (q.options || []).forEach((opt, i) => {
        const li = mk('li');
        li.append(mk('b', '', LETTERS[i] + '. '), mathInto(mk('span'), opt), mk('b', '', ' — ' + labels[keys.includes(i) ? 0 : 1]));
        ul.append(li);
      });
      d.append(ul);
    } else {
      const ul = mk('ul', 'b-qopts');
      (q.options || []).forEach((opt, i) => {
        const right = q.qtype === 'pg_kompleks' ? (q.answer_keys || []).includes(i) : Number(q.answer) === i;
        const li = mk('li', right ? 'right' : '');
        li.append(mk('b', '', LETTERS[i] + '. '), mathInto(mk('span'), opt));
        ul.append(li);
      });
      d.append(ul);
    }
    if (q.explanation) {
      const ex = mk('div', 'explain');
      ex.append(mk('b', '', 'Pembahasan'), mathInto(mk('span'), q.explanation));
      d.append(ex);
    }
    return d;
  }

  // Geser soal ke atas/bawah dengan menyeret pegangan ⋮⋮ (mouse maupun sentuhan).
  // Satu kali seret bisa melewati banyak soal sekaligus; daftar menggulir sendiri di tepi layar.
  function enableDrag(list, rows, s) {
    list.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const handle = e.target.closest('.b-drag');
      if (!handle) return;
      const dragLi = handle.closest('.b-q');
      if (!dragLi) return;
      e.preventDefault();
      let moved = false, lastY = e.clientY, raf = 0, done = false;
      dragLi.classList.add('dragging');
      document.body.classList.add('b-dragging');
      const renumber = () => [...list.querySelectorAll('.b-q')].forEach((el, k) => {
        const n = el.querySelector('.b-qnum'); if (n) n.textContent = String(k + 1);
      });
      const scrollEl = () => document.scrollingElement || document.documentElement;
      // pindahkan soal ke posisi paling dekat dengan titik jari/kursor
      const place = (y) => {
        const items = [...list.querySelectorAll('.b-q')];
        const cur = items.indexOf(dragLi);
        if (cur < 0) return;
        let target = cur;
        items.forEach((it, k) => {
          if (it === dragLi) return;
          const r = it.getBoundingClientRect();
          const mid = r.top + r.height / 2;
          if (k < cur && y < mid) target = Math.min(target, k);
          if (k > cur && y > mid) target = Math.max(target, k);
        });
        if (target !== cur) {
          const ref = target > cur ? items[target].nextSibling : items[target];
          list.insertBefore(dragLi, ref);
          moved = true;
          renumber();
        }
      };
      // gulir otomatis terus-menerus walau kursor diam di dekat tepi layar
      const tick = () => {
        if (done) return;
        const sc = scrollEl();
        const edge = 110;
        let dy = 0;
        if (lastY < edge) dy = -Math.ceil((edge - lastY) / 5) - 2;
        else if (lastY > window.innerHeight - edge) dy = Math.ceil((lastY - (window.innerHeight - edge)) / 5) + 2;
        if (dy) {
          const before = sc.scrollTop;
          sc.scrollTop += dy;
          if (sc.scrollTop !== before) place(lastY);
        }
        raf = requestAnimationFrame(tick);
      };
      const onMove = (ev) => {
        if (ev.cancelable) ev.preventDefault();
        lastY = ev.clientY;
        place(lastY);
      };
      const finish = async () => {
        if (done) return;
        done = true;
        cancelAnimationFrame(raf);
        document.removeEventListener('pointermove', onMove);
        document.removeEventListener('pointerup', finish);
        document.removeEventListener('pointercancel', finish);
        dragLi.classList.remove('dragging');
        document.body.classList.remove('b-dragging');
        if (!moved) return;
        const byId = new Map(rows.map((r) => [r.questions.id, r]));
        const arr = [...list.querySelectorAll('.b-q')].map((el) => byId.get(el.dataset.qid)).filter(Boolean);
        rows.splice(0, rows.length, ...arr);
        const jobs = arr.map((r, k) => (Number(r.position) === k + 1 ? null
          : sb.from('tryout_questions').update({ position: k + 1 }).eq('section_id', s.id).eq('question_id', r.questions.id)));
        arr.forEach((r, k) => { r.position = k + 1; });
        const res = await Promise.all(jobs.filter(Boolean));
        const bad = res.find((x) => x && x.error);
        if (bad) { alert('Gagal mengubah urutan: ' + bad.error.message); renderBuilder(); }
      };
      document.addEventListener('pointermove', onMove, { passive: false });
      document.addEventListener('pointerup', finish);
      document.addEventListener('pointercancel', finish);
      place(lastY);
      raf = requestAnimationFrame(tick);
    });
  }

  function sectionCard(s, rows) {
    const card = mk('section', 'b-sec');
    const collapsed = collapsedSecs.has(s.id);
    const maxQ = Scoring.maxQuestions(s.title);
    const sel = checkSel.get(s.id) || new Set();
    checkSel.set(s.id, sel);

    // ----- kepala subtes: panah ciutkan/buka + ringkasan -----
    const top = mk('div', 'b-sec-top');
    const toggle = mk('button', 'b-sec-toggle');
    toggle.type = 'button';
    toggle.setAttribute('aria-expanded', String(!collapsed));
    toggle.title = collapsed ? 'Bentangkan subtes' : 'Ciutkan subtes';
    toggle.textContent = collapsed ? '▸' : '▾';
    toggle.addEventListener('click', () => {
      if (collapsedSecs.has(s.id)) collapsedSecs.delete(s.id); else collapsedSecs.add(s.id);
      renderBuilder();
    });
    const sum = mk('div', 'b-sec-sum');
    sum.append(mk('strong', '', s.title), mk('span', 'hint', rows.length + (maxQ ? ' / maks. ' + maxQ : '') + ' soal · ' + s.duration_minutes + ' menit'));
    top.append(toggle, sum);
    card.append(top);
    if (collapsed) return card;

    // ----- isian subtes -----
    const title = document.createElement('input');
    title.type = 'text'; title.value = s.title; title.setAttribute('list', 'subtes-list');
    const dur = numInput(s.duration_minutes, 1);
    const brk = numInput(s.break_seconds, 0);
    const jedaMode = bTryout.mode === 'jeda';
    if (!jedaMode) { brk.disabled = true; brk.value = ''; brk.placeholder = 'Hanya mode jeda'; brk.title = 'Jeda hanya bisa diisi pada tryout mode jeda'; }
    const head = mk('div', 'b-head');
    head.append(labeled('Nama subtes', title), labeled('Durasi (menit)', dur), labeled(jedaMode ? 'Jeda setelah subtes (detik)' : 'Jeda (khusus mode jeda)', brk));

    // tersimpan otomatis begitu isian diubah
    const note = mk('span', 'hint', '');
    const persist = () => {
      const name = title.value.trim();
      if (!name || Number(dur.value) < 1) {            // isian tidak valid: kembalikan
        title.value = s.title; dur.value = s.duration_minutes; return;
      }
      const row = { title: name, duration_minutes: Number(dur.value), break_seconds: jedaMode ? Math.max(0, Number(brk.value) || 0) : s.break_seconds };
      const p = sb.from('tryout_sections').update(row).eq('id', s.id).then(({ error }) => {
        if (error) { alert('Gagal menyimpan subtes: ' + error.message); return; }
        Object.assign(s, row);
        note.textContent = 'Tersimpan';
        setTimeout(() => { note.textContent = ''; }, 1500);
      });
      pendingSaves.add(p);
      p.finally(() => pendingSaves.delete(p));
    };
    [title, dur, brk].forEach((i) => i.addEventListener('change', persist));

    // ----- daftar soal: satu baris per soal, panah > untuk detail -----
    const bulk = mk('div', 'b-qbulk');
    const removePickedBtn = mk('button', 'btn btn-ghost', '');
    removePickedBtn.type = 'button';
    const paintBulk = () => {
      bulk.hidden = !checkMode;
      removePickedBtn.textContent = sel.size ? 'Keluarkan ' + sel.size + ' soal terpilih' : 'Centang soal yang akan dikeluarkan';
      removePickedBtn.disabled = !sel.size;
    };
    removePickedBtn.addEventListener('click', async () => {
      const ids = [...sel];
      if (!ids.length) return;
      if (!confirm('Keluarkan ' + ids.length + ' soal terpilih dari subtes ini? (Soalnya tidak terhapus dari bank soal.)')) return;
      const { error } = await sb.from('tryout_questions').delete().eq('section_id', s.id).in('question_id', ids);
      if (error) { alert('Gagal: ' + error.message); return; }
      sel.clear();
      renderBuilder();
    });
    if (checkMode) bulk.append(removePickedBtn);

    const list = mk('ol', 'b-qlist');
    rows.forEach((r, i) => {
      const q = r.questions;
      const li = mk('li', 'b-q');
      li.dataset.qid = q.id;
      const line = mk('div', 'b-qline');
      const key = s.id + ':' + q.id;

      if (checkMode) {
        const c = document.createElement('input');
        c.type = 'checkbox'; c.className = 'row-cb'; c.checked = sel.has(q.id);
        c.setAttribute('aria-label', 'Centang soal ' + (q.code || ''));
        c.addEventListener('change', () => { if (c.checked) sel.add(q.id); else sel.delete(q.id); paintBulk(); });
        line.append(c);
      } else {
        const drag = mk('span', 'b-drag', '⋮⋮');
        drag.title = 'Geser ke atas atau ke bawah untuk mengubah urutan';
        drag.setAttribute('aria-hidden', 'true');
        line.append(drag, mk('span', 'b-qnum', String(i + 1)));
      }

      const open = expandedQ.has(key);
      const det = mk('button', 'b-qexpand');
      det.type = 'button'; det.textContent = open ? '▾' : '▸';
      det.setAttribute('aria-expanded', String(open));
      det.title = open ? 'Sembunyikan detail soal' : 'Lihat detail soal';
      det.setAttribute('aria-label', det.title + ' ' + (q.code || ''));
      det.addEventListener('click', () => {
        if (expandedQ.has(key)) expandedQ.delete(key); else expandedQ.add(key);
        renderBuilder();
      });
      line.append(det);

      const txt = mk('span', 'b-qsum');
      txt.append(mk('b', '', '[' + (q.code || '-') + '] '), document.createTextNode(plain(q.question).slice(0, 80) || '(soal kosong)'));
      line.append(txt, bandBadge(q.difficulty));
      if (q.bank === false) line.append(mk('span', 'badge on', 'khusus tryout'));
      line.append(mini('Keluarkan', async () => {
        const { error } = await sb.from('tryout_questions').delete().eq('section_id', s.id).eq('question_id', q.id);
        if (error) { alert('Gagal: ' + error.message); return; }
        renderBuilder();
      }, true));
      li.append(line);
      if (open) li.append(questionDetail(q));
      list.append(li);
    });
    paintBulk();
    if (!checkMode) enableDrag(list, rows, s);
    if (!rows.length) list.append(mk('li', 'hint', 'Belum ada soal di subtes ini. Klik "+ Tambah soal" atau "Rekomendasi soal".'));

    // ----- tombol aksi subtes -----
    const add = mini(openPicker === s.id ? 'Tutup pencarian soal' : '+ Tambah soal', () => {
      openPicker = openPicker === s.id ? null : s.id;
      renderBuilder();
    });
    const reco = mk('button', 'mini', 'Rekomendasi soal'); reco.type = 'button';
    reco.title = 'Susun otomatis soal yang belum dipakai sesuai jumlah dan tingkat kesulitan';
    const excludeLab = mk('label', 'bulk-all');
    const excludeCb = document.createElement('input'); excludeCb.type = 'checkbox'; excludeCb.checked = true;
    excludeLab.append(excludeCb, document.createTextNode(' Exclude soal yang sudah dipakai di tryout lain'));
    reco.addEventListener('click', () => recommend(s, rows, maxQ, excludeCb.checked));
    const del = mini('Hapus subtes', async () => {
      if (!confirm('Hapus subtes "' + s.title + '" beserta daftar soalnya? (Soalnya sendiri tidak terhapus.)')) return;
      const { error } = await sb.from('tryout_sections').delete().eq('id', s.id);
      if (error) { alert('Gagal: ' + error.message); return; }
      renderBuilder();
    }, true);
    const acts = mk('div', 'row-actions b-sec-acts');
    acts.append(add, reco, excludeLab, del, note);

    card.append(head, mk('p', 'hint', rows.length + (maxQ ? ' dari maksimal ' + maxQ : '') + ' soal'), levelBox(s, rows, maxQ), bulk, list, acts);
    if (openPicker === s.id) card.append(buildPicker(s, rows));
    return card;
  }

  // Estimasi pembagian soal per tingkat kesulitan (skor subtes selalu berskala 1000)
  const openLevels = new Set();
  function levelBox(s, rows, maxQ) {
    const d = mk('details', 'lvl');
    d.open = openLevels.has(s.id);
    d.addEventListener('toggle', () => { if (d.open) openLevels.add(s.id); else openLevels.delete(s.id); });
    d.append(mk('summary', '', 'Estimasi pembagian tingkat kesulitan' + (maxQ ? ' (maks. ' + maxQ + ' soal)' : '')));
    const have = [0, 1, 2].map((b) => rows.filter((r) => Scoring.bandIndex(r.questions.difficulty) === b).length);
    if (!maxQ) {
      d.append(mk('p', 'hint', 'Nama subtes belum dikenali, jadi target per tingkat tidak ditampilkan. Skor tetap dihitung dari tingkat kesulitan tiap soal. Sebaran saat ini: ' + have.map((c, i) => Scoring.BANDS[i].label + '=' + c).join(', ') + '.'));
      return d;
    }
    const target = Scoring.distribute(maxQ);
    const pts = Scoring.pointsPerLevel(target);
    const table = mk('table', 'lvl-table');
    const head = mk('tr');
    ['Tingkat', 'Rentang', 'Target', 'Sudah ada', 'Poin per soal (acuan)'].forEach((t) => head.append(mk('th', '', t)));
    table.append(head);
    Scoring.BANDS.forEach((b, i) => {
      const tr = mk('tr', have[i] === target[i] ? 'ok' : have[i] < target[i] ? 'low' : 'over');
      tr.append(mk('td', '', b.label), mk('td', '', b.min + '–' + b.max), mk('td', '', String(target[i])), mk('td', '', String(have[i])),
        mk('td', '', pts[i].toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })));
      table.append(tr);
    });
    d.append(table, mk('p', 'hint', 'Hijau: sesuai target. Kuning: masih kurang. Merah: melebihi target. Skor tiap subtes selalu 1000 dan dibagi menurut jumlah soal serta tingkat kesulitannya: soal susah bernilai lebih besar dari sedang, dan sedang lebih besar dari mudah. Jumlah soal lebih sedikit membuat poin tiap soal menyesuaikan. Skor baru ditampilkan ke siswa setelah semua subtes selesai dikumpulkan.'));
    return d;
  }

  // Susun otomatis: utamakan subtes yang sama, penuhi target tiap tingkat kesulitan, lewati soal yang sudah dipakai.
  async function recommend(s, rows, maxQ, excludeOther) {
    if (!maxQ) { alert('Nama subtes belum dikenali, jadi batas maksimal soal tidak diketahui. Ubah nama subtes menjadi salah satu nama subtes resmi (mis. "Penalaran Umum") lalu coba lagi.'); return; }
    const remain = maxQ - rows.length;
    if (remain <= 0) { toast('Subtes ini sudah mencapai jumlah maksimal ' + maxQ + ' soal.', true); return; }
    const { data: all, error } = await sb.from('questions').select('id, code, question, subtest, difficulty, qtype, created_at').order('created_at', { ascending: true });
    if (error) { alert('Gagal memuat soal: ' + error.message); return; }
    const inThis = new Set(rows.map((r) => r.questions.id));
    const used = new Set();
    if (excludeOther) {
      const { data: tq } = await sb.from('tryout_questions').select('section_id, question_id').neq('section_id', s.id);
      (tq || []).forEach((x) => used.add(x.question_id));
    }
    const pool = (all || []).filter((q) => !inThis.has(q.id) && !used.has(q.id));
    const same = SUBTES.includes(s.title) ? pool.filter((q) => q.subtest === s.title) : pool;
    const cands = same.length >= remain ? same : same.concat(pool.filter((q) => !same.includes(q)));
    if (!cands.length) { toast('Tidak ada soal baru yang bisa direkomendasikan. Semua soal sudah dipakai atau belum diinput.', true); return; }

    const have = [0, 1, 2].map((b) => rows.filter((r) => Scoring.bandIndex(r.questions.difficulty) === b).length);
    const target = Scoring.distribute(maxQ);
    const need = target.map((t, i) => Math.max(0, t - have[i]));
    while (need.reduce((a, b) => a + b, 0) > remain) need[need.indexOf(Math.max(...need))]--;
    const picked = [];
    [0, 1, 2].forEach((b) => {
      for (const q of cands) {
        if (need[b] <= 0) break;
        if (Scoring.bandIndex(q.difficulty) !== b || picked.includes(q)) continue;
        picked.push(q); need[b]--;
      }
    });
    if (picked.length < remain) {
      for (const q of cands) { if (picked.length >= remain) break; if (!picked.includes(q)) picked.push(q); }
    }
    picked.sort((a, b) => Number(a.difficulty) - Number(b.difficulty));
    if (!picked.length) { toast('Tidak ada soal yang cocok untuk direkomendasikan.', true); return; }
    if (!confirm('Tambahkan ' + picked.length + ' soal rekomendasi ke "' + s.title + '"?\n\n' +
      Scoring.BANDS.map((b, i) => b.label + ': ' + picked.filter((q) => Scoring.bandIndex(q.difficulty) === i).length).join(', '))) return;
    let pos = rows.length ? Math.max(...rows.map((r) => Number(r.position) || 0)) : 0;
    const payload = picked.map((q) => ({ section_id: s.id, question_id: q.id, position: ++pos }));
    const { error: e2 } = await sb.from('tryout_questions').insert(payload);
    if (e2) { alert('Gagal menambahkan rekomendasi: ' + e2.message); return; }
    toast(picked.length + ' soal rekomendasi ditambahkan ke ' + s.title + '.');
    renderBuilder();
  }

  function buildPicker(s, rows) {
    pickSel.clear();
    const maxQ = Scoring.maxQuestions(s.title);
    const p = mk('div', 'b-pick');
    const q = document.createElement('input');
    q.type = 'search'; q.className = 'search'; q.placeholder = 'Cari soal atau kode soal…'; q.setAttribute('aria-label', 'Cari soal');
    const f = document.createElement('select');
    f.add(new Option('Semua subtes', ''));
    SUBTES.forEach((x) => f.add(new Option(x, x)));
    if (SUBTES.includes(s.title)) f.value = s.title;
    const fd = document.createElement('select');
    fd.add(new Option('Semua tingkat kesulitan', ''));
    Scoring.BANDS.forEach((b) => fd.add(new Option(b.label + ' (' + b.min + '–' + b.max + ')', b.key)));
    const list = mk('div', 'b-results');
    const have = new Set(rows.map((r) => r.questions.id));
    let pos = rows.length ? Math.max(...rows.map((r) => Number(r.position) || 0)) : 0;
    let shown = [];

    const bar = mk('div', 'pick-bar');
    const allLab = mk('label', 'bulk-all');
    const allCb = document.createElement('input'); allCb.type = 'checkbox';
    allLab.append(allCb, document.createTextNode(' Pilih semua yang tampil'));
    const addBtn = mk('button', 'btn btn-solid bar-btn', 'Tambah yang dipilih');
    addBtn.type = 'button'; addBtn.disabled = true;
    bar.append(allLab, addBtn);

    const refresh = () => {
      addBtn.textContent = pickSel.size ? 'Tambah ' + pickSel.size + ' soal terpilih' : 'Tambah yang dipilih';
      addBtn.disabled = !pickSel.size;
      const free = shown.filter((x) => !have.has(x.id));
      allCb.checked = free.length > 0 && free.every((x) => pickSel.has(x.id));
      allCb.indeterminate = !allCb.checked && free.some((x) => pickSel.has(x.id));
    };

    async function search() {
      list.textContent = 'Memuat…';
      let req = sb.from('questions').select('id, code, question, qtype, subtest, bank, difficulty').order('created_at', { ascending: false }).limit(40);
      if (f.value) req = req.eq('subtest', f.value);
      if (fd.value === 'mudah') req = req.gte('difficulty', 1).lte('difficulty', 3);
      else if (fd.value === 'sedang') req = req.gte('difficulty', 4).lte('difficulty', 7);
      else if (fd.value === 'susah') req = req.gte('difficulty', 8).lte('difficulty', 10);
      const term = q.value.replace(/[,()%_*\\]/g, ' ').trim();
      if (term) req = req.or('question.ilike.%' + term + '%,code.ilike.%' + term + '%');
      const { data, error } = await req;
      list.textContent = '';
      if (error) { list.textContent = 'Gagal: ' + error.message; return; }
      shown = data;
      if (!data.length) list.append(mk('p', 'hint', 'Tidak ada soal yang cocok. Buat soalnya dulu di tab Bank soal.'));
      data.forEach((x) => {
        const row = mk('label', 'b-result');
        const cb = document.createElement('input');
        cb.type = 'checkbox'; cb.checked = pickSel.has(x.id); cb.disabled = have.has(x.id);
        cb.addEventListener('change', () => { if (cb.checked) pickSel.set(x.id, x); else pickSel.delete(x.id); refresh(); });
        row.append(cb, mk('span', '', '[' + x.code + '] ' + (plain(x.question).slice(0, 80) || '(soal kosong)')),
          bandBadge(x.difficulty), mk('span', 'badge off', x.subtest),
          mk('span', 'badge ' + (x.bank ? 'off' : 'on'), have.has(x.id) ? 'sudah ada' : (x.bank ? 'bank soal' : 'khusus tryout')));
        list.append(row);
      });
      refresh();
    }

    allCb.addEventListener('change', () => {
      shown.filter((x) => !have.has(x.id)).forEach((x) => { if (allCb.checked) pickSel.set(x.id, x); else pickSel.delete(x.id); });
      list.querySelectorAll('input[type=checkbox]:not(:disabled)').forEach((c) => { c.checked = allCb.checked; });
      refresh();
    });
    addBtn.addEventListener('click', async () => {
      const ids = [...pickSel.keys()];
      if (!ids.length) return;
      if (maxQ && rows.length + ids.length > maxQ) {
        alert('Subtes ini maksimal ' + maxQ + ' soal. Saat ini sudah ' + rows.length + ' soal, kamu memilih ' + ids.length + ' lagi.');
        return;
      }
      addBtn.disabled = true;
      const payload = ids.map((id) => ({ section_id: s.id, question_id: id, position: ++pos }));
      const { error } = await sb.from('tryout_questions').insert(payload);
      if (error) { toast('Gagal: ' + error.message, true); addBtn.disabled = false; return; }
      toast(ids.length + ' soal ditambahkan ke ' + s.title + '.');
      pickSel.clear();
      renderBuilder();
    });
    let t;
    q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(search, 300); });
    f.addEventListener('change', search);
    fd.addEventListener('change', search);
    p.append(mk('p', 'hint', 'Soal dari Bank soal otomatis ikut terlihat siswa di Bank soal beserta kunci jawabannya. Untuk tryout berbayar, buat soal baru dengan opsi "Tampilkan di Bank soal" dimatikan.'), q, f, fd, bar, list);
    search();
    return p;
  }

  async function addSection() {
    const { data } = await sb.from('tryout_sections').select('position').eq('tryout_id', bTryout.id).order('position', { ascending: false }).limit(1);
    const next = data && data.length ? data[0].position + 1 : 1;
    const { error } = await sb.from('tryout_sections').insert({ tryout_id: bTryout.id, position: next, title: 'Subtes ' + next, duration_minutes: 30, break_seconds: 0 });
    if (error) { alert('Gagal: ' + error.message); return; }
    renderBuilder();
  }

  // ===== Mulai =====
  let booted = false, starting = false;
  async function start() {
    if (booted || starting) return;
    starting = true;
    try {
      if (!window.sb) { gate('Supabase belum diatur. Isi dulu supabase-client.js.'); return; }
      const { data: { session } } = await sb.auth.getSession();
      if (!session) { gate('Masuk dengan akun admin untuk membuka halaman ini.'); return; }
      const { data, error } = await sb.from('profiles').select('role').eq('id', session.user.id).maybeSingle();
      if (error || !data || data.role !== 'admin') { gate('Akun ini tidak punya akses admin.'); return; }
      booted = true;
      const id = new URLSearchParams(location.search).get('id');
      if (!id) { gate('Tryout tidak dipilih. Kembali ke halaman admin lalu pilih tryout.'); return; }
      const { data: t, error: e2 } = await sb.from('tryouts').select('*').eq('id', id).maybeSingle();
      if (e2 || !t) { gate('Tryout tidak ditemukan.'); return; }
      $('gate').hidden = true;
      $('panel').hidden = false;
      await openBuilder(t);
    } finally {
      starting = false;
    }
  }
  $('b-add-sec').addEventListener('click', addSection);
  if (window.sb) sb.auth.onAuthStateChange((_e, session) => { if (session) setTimeout(start, 0); });
  start();
})();
