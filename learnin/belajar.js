// Halaman siswa: Bank soal, Materi, Tryout. Semua data dibaca dari Supabase.
(function () {
  const $ = (id) => document.getElementById(id);
  const page = document.body.dataset.page;
  const SUBTES = ['Penalaran Umum', 'Pengetahuan & Pemahaman Umum', 'Pemahaman Bacaan & Menulis',
    'Pengetahuan Kuantitatif', 'Literasi Bahasa Indonesia', 'Literasi Bahasa Inggris', 'Penalaran Matematika'];
  const LETTERS = ['A', 'B', 'C', 'D', 'E'];
  const IMG_PREFIX = (typeof SUPABASE_URL !== 'undefined' ? SUPABASE_URL : '') + '/storage/v1/object/public/content-images/';
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
  const fmtDate = (iso) => new Date(iso).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const plain = (h) => new DOMParser().parseFromString(String(h || '').replace(/<\/(div|p|li|h3)>|<br\s*\/?>/gi, ' '), 'text/html').body.textContent.replace(/\s+/g, ' ').trim();
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

  // Hapus karakter yang merusak filter pencarian Supabase
  const cleanTerm = (s) => s.replace(/[,()%_*\\]/g, ' ').trim();

  function renderChips(selected, onPick) {
    const box = $('chips');
    box.textContent = '';
    ['Semua'].concat(SUBTES).forEach((name) => {
      const value = name === 'Semua' ? 'all' : name;
      const b = el('button', 'chip', name);
      b.type = 'button';
      b.setAttribute('aria-pressed', String(selected === value));
      b.addEventListener('click', () => onPick(value));
      box.append(b);
    });
  }

  // ===================== DISIMPAN (soal dan materi) =====================
  const saved = new Map();
  let saveBtns = [];
  const keyOf = (type, id) => type + ':' + id;
  function paintOne(btn, key) {
    const on = saved.has(key);
    btn.setAttribute('aria-pressed', String(on));
    const label = on ? 'Hapus dari Disimpan' : 'Simpan';
    btn.title = label; btn.setAttribute('aria-label', label);
    const t = btn.querySelector('span');
    if (t) t.textContent = on ? 'Tersimpan' : (key.startsWith('soal:') ? 'Simpan soal' : 'Simpan materi');
  }
  function paintSaved() {
    saveBtns = saveBtns.filter((x) => x.btn.isConnected);
    saveBtns.forEach(({ btn, key }) => paintOne(btn, key));
  }
  async function refreshSaved() {
    saved.clear();
    const { data: { session } } = await sb.auth.getSession();
    if (session) {
      const { data } = await sb.from('saved_items').select('item_type, item_id');
      (data || []).forEach((r) => saved.set(keyOf(r.item_type, r.item_id), true));
    }
    paintSaved();
  }
  function saveButton(type, id) {
    const key = keyOf(type, id);
    const btn = el('button', 'save-btn');
    btn.type = 'button';
    btn.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 3h12v18l-6-4-6 4z"/></svg><span></span>';
    btn.dataset.locked = 'fitur menyimpan ' + type;       // tamu: muncul ajakan masuk
    btn.addEventListener('click', async (ev) => {
      ev.stopPropagation();
      if (!document.body.classList.contains('is-auth')) return;
      btn.disabled = true;
      try {
        if (saved.has(key)) {
          const r = await sb.from('saved_items').delete().eq('item_type', type).eq('item_id', id);
          if (r.error) throw r.error;
          saved.delete(key);
        } else {
          const r = await sb.from('saved_items').insert({ item_type: type, item_id: id });
          if (r.error && r.error.code !== '23505') throw r.error;
          saved.set(key, true);
        }
      } catch (err) { alert('Gagal menyimpan. Coba lagi.'); }
      btn.disabled = false;
      paintSaved();
    });
    paintOne(btn, key);
    saveBtns.push({ btn, key });
    return btn;
  }

  function loginCard(heading, text) {
    const c = el('div', 'gate-card');
    c.append(el('h2', '', heading), el('p', '', text));
    [['Masuk', 'masuk', 'btn btn-solid btn-lg'], ['Daftar', 'daftar', 'btn btn-outline btn-lg']].forEach(([t, a, cls]) => {
      const l = el('a', cls, t); l.href = '#'; l.dataset.auth = a; c.append(l);
    });
    return c;
  }

  // ===== Kartu soal (dipakai Bank soal dan Disimpan) =====
  const norm = (t) => String(t).trim().toLowerCase().replace(/\s+/g, ' ');
  const asNum = (t) => { const x = norm(t).replace(',', '.'); return /^-?\d+(\.\d+)?$/.test(x) ? parseFloat(x) : null; };
  const sameText = (input, keys) => { const n = norm(input), x = asNum(input); return keys.some((k) => norm(k) === n || (x !== null && asNum(k) === x)); };
  const HINT = { pilihan_ganda: 'Pilih satu jawaban.', pg_kompleks: 'Pilih semua jawaban yang benar.', isian: 'Ketik jawabanmu.', benar_salah: 'Tentukan Benar atau Salah untuk tiap pernyataan.', lemah_kuat: 'Tentukan apakah tiap pernyataan memperlemah atau memperkuat.' };
  const TF = { benar_salah: ['Benar', 'Salah'], lemah_kuat: ['Memperlemah', 'Memperkuat'] };
  const isTF = (type) => type === 'benar_salah' || type === 'lemah_kuat';
  const bandName = (level) => { const n = Number(level) || 5; return n <= 3 ? 'Mudah' : n <= 7 ? 'Sedang' : 'Susah'; };
  const fmtHtml = (el, text) => (window.MathFmt ? MathFmt.set(el, text) : (el.textContent = text || '', el));
  const imgPanel = (url, alt) => (window.MathFmt ? MathFmt.imagePanel(url, alt) : (() => { const i = el('img', 'qimg'); i.src = url; i.alt = alt; return i; })());
  const imgPos = (p) => (p === 'atas' || p === 'bawah' ? p : 'tengah');

  function buildQuestionCard(r) {
    const type = r.qtype || 'pilihan_ganda';
    const card = el('article', 'qitem');
    const meta = el('div', 'qmeta');
    meta.append(el('span', 'tag', r.subtest));
    if (r.topic) meta.append(el('span', 'tag', r.topic));
    if (r.subtopic) meta.append(el('span', 'tag', r.subtopic));

    // tingkat kesulitan: 10 kotak, yang terisi makin merah bila makin sulit
    const level = Math.min(10, Math.max(1, Number(r.difficulty) || 5));
    const diff = el('div', 'diff');
    diff.setAttribute('role', 'img');
    diff.setAttribute('aria-label', 'Tingkat kesulitan ' + level + ' dari 10');
    const boxes = el('span', 'diff-boxes');
    boxes.style.setProperty('--c', 'hsl(' + Math.round(120 - (level - 1) * 120 / 9) + ' 70% 45%)');
    for (let i = 1; i <= 10; i++) boxes.append(el('i', i <= level ? 'on' : ''));
    diff.append(el('span', '', 'Kesulitan'), el('span', 'tag', bandName(level)), boxes, el('span', '', level + '/10'));

    const picked = new Set();
    const btns = [];
    const tfBtns = [];
    let picks = [];
    let field = null;
    let checked = false;
    const box = el('div', 'choices');
    const feedback = el('div', 'feedback');
    feedback.setAttribute('aria-live', 'polite');

    const explainBox = el('div', 'explain');
    explainBox.hidden = true;
    explainBox.append(el('b', '', 'Pembahasan'), fmtHtml(el('span'), r.explanation || 'Belum ada pembahasan untuk soal ini.'));

    const btnCheck = el('button', 'btn btn-solid', 'Cek jawaban');
    const btnExplain = el('button', 'btn btn-outline', 'Tampilkan pembahasan');
    const btnRedo = el('button', 'btn btn-ghost', 'Ulangi');
    [btnCheck, btnExplain, btnRedo].forEach((b) => { b.type = 'button'; });
    btnRedo.hidden = true;
    btnCheck.disabled = true;
    const actions = el('div', 'actions-row');
    actions.append(btnCheck, btnExplain, btnRedo);

    const ready = () => {
      if (checked) btnCheck.disabled = true;
      else if (type === 'isian') btnCheck.disabled = !field.value.trim();
      else if (isTF(type)) btnCheck.disabled = (r.options || []).some((_, i) => picks[i] !== 0 && picks[i] !== 1);
      else btnCheck.disabled = picked.size === 0;
    };

    if (type === 'isian') {
      field = el('input', 'fill');
      field.type = 'text'; field.placeholder = 'Jawabanmu'; field.autocomplete = 'off';
      field.setAttribute('aria-label', 'Jawabanmu');
      field.addEventListener('input', ready);
      field.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !btnCheck.disabled) check(); });
      box.append(field);
    } else if (isTF(type)) {
      const labels = TF[type];
      const rows = el('div', 'tf-list');
      (r.options || []).forEach((opt, i) => {
        const row = el('div', 'tf-row');
        row.append(fmtHtml(el('span'), opt));
        const wrap = el('div', 'tf-opts');
        const bs = [];
        labels.forEach((lb, k) => {
          const b = el('button', 'tf-btn', lb);
          b.type = 'button';
          b.setAttribute('aria-pressed', 'false');
          b.addEventListener('click', () => {
            if (checked) return;
            picks[i] = k;
            bs.forEach((x, j) => { x.classList.toggle('picked', j === k); x.setAttribute('aria-pressed', String(j === k)); });
            ready();
          });
          bs.push(b); wrap.append(b);
        });
        tfBtns.push(bs);
        row.append(wrap); rows.append(row);
      });
      box.append(rows);
    } else {
      (r.options || []).forEach((opt, i) => {
        const b = el('button', 'choice-btn');
        b.type = 'button';
        b.setAttribute('aria-pressed', 'false');
        b.append(el('span', 'letter', LETTERS[i]), fmtHtml(el('span'), opt));
        b.addEventListener('click', () => {
          if (checked) return;
          if (type === 'pilihan_ganda') {
            picked.clear();
            btns.forEach((x) => { x.classList.remove('picked'); x.setAttribute('aria-pressed', 'false'); });
          }
          if (picked.has(i)) { picked.delete(i); b.classList.remove('picked'); b.setAttribute('aria-pressed', 'false'); }
          else { picked.add(i); b.classList.add('picked'); b.setAttribute('aria-pressed', 'true'); }
          ready();
        });
        btns.push(b); box.append(b);
      });
    }

    function check() {
      checked = true;
      feedback.textContent = '';
      let ok, correctText;
      if (type === 'isian') {
        const keys = r.answer_keys || [];
        ok = sameText(field.value, keys);
        correctText = keys.join(' atau ');
        field.disabled = true;
        field.classList.add(ok ? 'right' : 'wrong');
      } else if (isTF(type)) {
        const labels = TF[type];
        const keys = (r.answer_keys || []).map(Number);
        const wantArr = (r.options || []).map((_, i) => (keys.includes(i) ? 0 : 1));
        ok = wantArr.every((w, i) => picks[i] === w);
        correctText = wantArr.map((w, i) => LETTERS[i] + ' ' + labels[w]).join(', ');
        tfBtns.forEach((bs, i) => bs.forEach((b, k) => {
          b.disabled = true; b.classList.remove('picked'); b.setAttribute('aria-pressed', 'false');
          const right = k === wantArr[i], mine = picks[i] === k;
          if (right && mine) b.classList.add('right');
          else if (right) b.classList.add('missed');
          else if (mine) b.classList.add('wrong');
        }));
      } else {
        const want = new Set(type === 'pilihan_ganda' ? [r.answer] : (r.answer_keys || []));
        ok = picked.size === want.size && [...picked].every((i) => want.has(i));
        correctText = [...want].sort().map((i) => LETTERS[i]).join(', ');
        btns.forEach((b, i) => {
          b.disabled = true;
          b.classList.remove('picked');
          const right = want.has(i), mine = picked.has(i);
          if (right && (mine || type === 'pilihan_ganda')) b.classList.add('right');
          else if (right) b.classList.add('missed');
          else if (mine) b.classList.add('wrong');
        });
      }
      feedback.append(el('p', 'verdict ' + (ok ? 'ok' : 'no'), ok ? 'Benar!' : 'Belum tepat.'));
      if (!ok) feedback.append(el('p', '', 'Jawaban yang benar: ' + correctText));
      btnCheck.disabled = true;
      btnRedo.hidden = false;
    }

    function redo() {
      checked = false;
      picked.clear();
      picks = [];
      btns.forEach((b) => { b.disabled = false; b.className = 'choice-btn'; b.setAttribute('aria-pressed', 'false'); });
      tfBtns.forEach((bs) => bs.forEach((b) => { b.disabled = false; b.className = 'tf-btn'; b.setAttribute('aria-pressed', 'false'); }));
      if (field) { field.disabled = false; field.value = ''; field.className = 'fill'; }
      feedback.textContent = '';
      explainBox.hidden = true;
      btnExplain.textContent = 'Tampilkan pembahasan';
      btnRedo.hidden = true;
      ready();
    }

    btnCheck.addEventListener('click', check);
    btnRedo.addEventListener('click', redo);
    btnExplain.addEventListener('click', () => {
      explainBox.hidden = !explainBox.hidden;
      btnExplain.textContent = explainBox.hidden ? 'Tampilkan pembahasan' : 'Sembunyikan pembahasan';
    });

    card.append(meta, diff);
    const qtext = fmtHtml(el('div', 'qtext'), r.question);
    const imgBox = r.image_url && r.image_url.startsWith(IMG_PREFIX) ? imgPanel(r.image_url, 'Gambar soal') : null;
    const pos = imgPos(r.image_pos);
    if (imgBox && pos === 'atas') card.append(imgBox);
    card.append(qtext);
    if (imgBox && pos === 'tengah') card.append(imgBox);
    card.append(el('p', 'type-hint', HINT[type]), box);
    if (imgBox && pos === 'bawah') card.append(imgBox);
    card.append(actions, feedback, explainBox, el('small', 'qcode', 'Kode soal: ' + r.code));
    card.append(saveButton('soal', r.id));
    return card;
  }


  // ===================== FILTER BERTINGKAT: Subtes > Topik > Subtopik =====================
  function buildFilters(box, fetchFacets, onChange, initial) {
    const cs = makeCombo('Subtes', 'Semua subtes');
    const ct = makeCombo('Topik', 'Pilih subtes dulu');
    const cu = makeCombo('Subtopik', 'Pilih topik dulu');
    box.append(cs.el, ct.el, cu.el);
    cs.setOptions(SUBTES);
    ct.setEnabled(false); cu.setEnabled(false);
    const state = { subtest: '', topic: '', subtopic: '' };
    let facets = [];
    const uniq = (arr) => [...new Set(arr.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'id'));

    async function pickSubtest(v) {
      state.subtest = v; state.topic = ''; state.subtopic = '';
      ct.clear(); cu.clear(); cu.setOptions([]); cu.setEnabled(false);
      if (v) {
        ct.setEnabled(true); ct.setOptions([]);
        facets = await fetchFacets(v);
        ct.setOptions(uniq(facets.map((x) => x.topic)));
      } else { facets = []; ct.setOptions([]); ct.setEnabled(false); }
      return onChange({ ...state });
    }
    cs.onChange = pickSubtest;
    ct.onChange = (v) => {
      state.topic = v; state.subtopic = ''; cu.clear();
      if (v) { cu.setEnabled(true); cu.setOptions(uniq(facets.filter((x) => x.topic === v).map((x) => x.subtopic))); }
      else { cu.setEnabled(false); cu.setOptions([]); }
      return onChange({ ...state });
    };
    cu.onChange = (v) => { state.subtopic = v; return onChange({ ...state }); };
    return { start() { if (initial) { cs.setValue(initial); return pickSubtest(initial); } return onChange({ ...state }); } };
  }

  // ===================== BANK SOAL =====================
  function initSoal() {
    const PAGE = 20;
    const params = new URLSearchParams(location.search);
    const fromUrl = params.get('subtes');
    let f = { subtest: '', topic: '', subtopic: '', band: '' };
    let term = cleanTerm(params.get('cari') || '');
    let loaded = 0, total = 0, token = 0;
    if (term) $('search').value = term;

    async function load(reset) {
      if (reset) { loaded = 0; $('list').textContent = ''; }
      const my = ++token;
      $('info').textContent = 'Memuat soal…';
      let req = sb.from('questions').select('*', { count: 'exact' }).eq('published', true).eq('bank', true)
        .order('created_at', { ascending: true }).range(loaded, loaded + PAGE - 1);
      if (f.subtest) req = req.eq('subtest', f.subtest);
      if (f.topic) req = req.eq('topic', f.topic);
      if (f.subtopic) req = req.eq('subtopic', f.subtopic);
      if (f.band === 'Mudah (1–3)') req = req.gte('difficulty', 1).lte('difficulty', 3);
      else if (f.band === 'Sedang (4–7)') req = req.gte('difficulty', 4).lte('difficulty', 7);
      else if (f.band === 'Susah (8–10)') req = req.gte('difficulty', 8).lte('difficulty', 10);
      if (term) req = req.or('question.ilike.%' + term + '%,topic.ilike.%' + term + '%,subtopic.ilike.%' + term + '%,code.ilike.%' + term + '%');
      const { data, error, count } = await req;
      if (my !== token) return;
      if (error) { $('info').textContent = 'Gagal memuat soal. Coba muat ulang halaman.'; return; }
      total = count || 0;
      data.forEach((r) => $('list').append(buildQuestionCard(r)));
      loaded += data.length;
      $('more').hidden = loaded >= total;
      $('info').textContent = total ? total + ' soal' : 'Belum ada soal untuk pilihan ini.';
    }

    const facets = async (s) => {
      const { data } = await sb.from('questions').select('topic, subtopic').eq('published', true).eq('bank', true).eq('subtest', s).limit(3000);
      return data || [];
    };
    const filters = buildFilters($('filters'), facets, (st) => { const band = f.band; f = { ...st, band }; return load(true); }, SUBTES.includes(fromUrl) ? fromUrl : '');
    const cd = makeCombo('Tingkat kesulitan', 'Semua tingkat');
    cd.setOptions(['Mudah (1–3)', 'Sedang (4–7)', 'Susah (8–10)']);
    cd.onChange = (v) => { f.band = v; return load(true); };
    $('filters').classList.add('four');
    $('filters').append(cd.el);
    $('search').addEventListener('input', debounce(() => { term = cleanTerm($('search').value); load(true); }, 300));
    $('more').addEventListener('click', () => load(false));
    filters.start();
  }

  // ===================== MATERI =====================
  const OK = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'H3', 'UL', 'OL', 'LI', 'P', 'DIV', 'BR']);
  const DROP = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'LINK', 'META', 'SVG']);
  function cleanNode(n) {
    [...n.childNodes].forEach((c) => {
      if (c.nodeType === 3) return;
      if (c.nodeType !== 1) { c.remove(); return; }
      cleanNode(c);
      if (c.tagName === 'IMG') {
        const src = c.getAttribute('src') || '';
        if (!src.startsWith(IMG_PREFIX)) { c.remove(); return; }
        [...c.attributes].forEach((x) => c.removeAttribute(x.name));
        c.setAttribute('src', src); c.setAttribute('alt', 'Gambar materi'); c.setAttribute('loading', 'lazy');
        return;
      }
      if (DROP.has(c.tagName)) { c.remove(); return; }
      if (!OK.has(c.tagName)) { c.replaceWith(...c.childNodes); return; }
      [...c.attributes].forEach((a) => c.removeAttribute(a.name));
    });
  }
  function safeHtml(html) {
    const d = new DOMParser().parseFromString(html || '', 'text/html');
    cleanNode(d.body);
    return d.body.innerHTML;
  }

  function initMateri() {
    let f = { subtest: '', topic: '', subtopic: '' }, term = '', items = [], token = 0, lastUid;
    const SEL = '*, material_contents(content, video_path)';
    const fromUrl = new URLSearchParams(location.search).get('subtes');

    // isi materi hanya ada kalau siswa berhak membacanya (gratis atau sudah dibeli)
    const flat = (m) => {
      const c = Array.isArray(m.material_contents) ? m.material_contents[0] : m.material_contents;
      return { ...m, content: c ? c.content : '', video_path: c ? c.video_path : null, locked: m.access === 'berbayar' && !c };
    };

    async function load() {
      const my = ++token;
      $('info').textContent = 'Memuat materi…';
      let req = sb.from('materials').select(SEL).eq('published', true).order('created_at', { ascending: true }).limit(200);
      if (f.subtest) req = req.eq('subtest', f.subtest);
      if (f.topic) req = req.eq('topic', f.topic);
      if (f.subtopic) req = req.eq('subtopic', f.subtopic);
      if (term) req = req.or('title.ilike.%' + term + '%,topic.ilike.%' + term + '%,subtopic.ilike.%' + term + '%');
      const { data, error } = await req;
      if (my !== token) return;
      if (error) { $('info').textContent = 'Gagal memuat materi. Coba muat ulang halaman.'; return; }
      items = data.map(flat);
      renderList();
    }

    function renderList() {
      $('list').textContent = '';
      $('info').textContent = items.length ? items.length + ' materi' : 'Belum ada materi untuk pilihan ini.';
      items.forEach((m) => {
        const wrap = el('div', 'mwrap');
        const c = el('button', 'mcard');
        c.type = 'button';
        const meta = el('div', 'qmeta');
        meta.append(el('span', 'tag', m.subtest));
        if (m.topic) meta.append(el('span', 'tag', m.topic));
        if (m.subtopic) meta.append(el('span', 'tag', m.subtopic));
        if (m.access === 'berbayar') meta.append(el('span', 'tag paid', 'Berbayar'));
        if (m.video_path) meta.append(el('span', 'tag', 'Video'));
        const preview = m.locked ? 'Materi berbayar. Buka untuk melihat isinya.' : plain(m.content);
        c.append(meta, el('strong', '', m.title), el('p', '', preview));
        c.addEventListener('click', () => { location.hash = m.id; });
        wrap.append(c, saveButton('materi', m.id));
        $('list').append(wrap);
      });
    }

    async function showVideo(m) {
      const box = $('article-video');
      box.textContent = '';
      if (!m.video_path) return;
      const { data: { session } } = await sb.auth.getSession();
      if (!session) {
        const note = el('div', 'lock-panel');
        note.append(el('strong', '', 'Materi ini punya video.'), el('p', '', 'Masuk untuk menontonnya.'));
        const a = el('a', 'btn btn-solid', 'Masuk'); a.href = '#'; a.dataset.auth = 'masuk';
        note.append(a); box.append(note);
        return;
      }
      // Video baru ada di Cloudflare R2: link tonton sementara dibuat oleh Edge Function 'video-url'
      // setelah server memeriksa hak akses siswa. Kunci R2 tidak pernah ada di halaman ini.
      let url = '';
      if (m.video_path.includes('/')) {
        const { data, error } = await sb.functions.invoke('video-url', { body: { action: 'watch', material_id: m.id } });
        if (data && data.url) url = data.url;
        else {
          let msg = (data && data.error) || '';
          if (!msg && error && error.context) {
            try { msg = (await error.context.json()).error || ''; } catch (e) { /* pakai pesan bawaan */ }
          }
          box.append(el('p', 'info', msg || 'Video belum bisa diputar. Coba muat ulang halaman.'));
          return;
        }
      } else {
        // video lama yang masih tersimpan di Supabase Storage
        const { data, error } = await sb.storage.from('materi-video').createSignedUrl(m.video_path, 3600);
        if (error || !data) { box.append(el('p', 'info', 'Video belum bisa diputar. Coba lagi nanti.')); return; }
        url = data.signedUrl;
      }
      const v = document.createElement('video');
      v.controls = true; v.preload = 'metadata'; v.playsInline = true;
      v.setAttribute('controlsList', 'nodownload');
      v.src = url;
      // Link sementara berlaku 1 jam. Bila siswa menonton lebih lama, siapkan link baru.
      v.addEventListener('error', () => {
        box.textContent = '';
        box.append(el('p', 'info', 'Video terputus atau akses sudah habis. Buka ulang materi ini untuk melanjutkan.'));
      });
      box.append(v);
    }

    async function showFromHash() {
      const id = decodeURIComponent(location.hash.slice(1));
      if (!id) { $('article').hidden = true; $('list-view').hidden = false; return; }
      let m = items.find((x) => x.id === id);
      if (!m) {
        const { data } = await sb.from('materials').select(SEL).eq('id', id).eq('published', true).maybeSingle();
        m = data ? flat(data) : null;
      }
      if (!m) { location.hash = ''; return; }
      $('article-tags').textContent = '';
      $('article-tags').append(el('span', 'tag', m.subtest));
      if (m.topic) $('article-tags').append(el('span', 'tag', m.topic));
      if (m.access === 'berbayar') $('article-tags').append(el('span', 'tag paid', 'Berbayar'));
      $('article-tags').append(saveButton('materi', m.id));
      $('article-title').textContent = m.title;
      $('article-video').textContent = '';
      $('article-body').textContent = '';
      if (m.locked) {
        const p = el('div', 'lock-panel');
        p.append(el('strong', '', 'Materi ini berbayar'), el('p', '', 'Materi ini hanya terbuka untuk pengguna yang sudah membeli materi ini atau paket yang mencakupnya. Sementara itu, kamu bisa mencoba materi dan soal yang gratis.'));
        $('article-body').append(p);
      } else {
        $('article-body').innerHTML = safeHtml(m.content);
        showVideo(m);
      }
      $('list-view').hidden = true;
      $('article').hidden = false;
      window.scrollTo(0, 0);
    }

    const facets = async (s) => {
      const { data } = await sb.from('materials').select('topic, subtopic').eq('published', true).eq('subtest', s).limit(1000);
      return data || [];
    };
    const filters = buildFilters($('filters'), facets, (st) => { f = st; return load(); }, SUBTES.includes(fromUrl) ? fromUrl : '');
    $('search').addEventListener('input', debounce(() => { term = cleanTerm($('search').value); load(); }, 300));
    $('back').addEventListener('click', () => { location.hash = ''; });
    window.addEventListener('hashchange', showFromHash);
    filters.start().then(showFromHash);
    // setelah masuk/keluar, hak baca bisa berubah: muat ulang
    sb.auth.onAuthStateChange((_e, session) => {
      const uid = session && session.user ? session.user.id : null;
      if (lastUid === undefined) { lastUid = uid; return; }
      if (uid === lastUid) return;
      lastUid = uid;
      setTimeout(() => load().then(showFromHash), 0);
    });
  }

  // ===================== TRYOUT =====================
  function initTryout() {
    const view = $('view');
    let lastUid;

    function gateCard() {
      const c = el('div', 'gate-card');
      c.append(
        el('h2', '', 'Masuk untuk membuka Tryout'),
        el('p', '', 'Cukup masuk agar skor dan riwayat tryoutmu tersimpan dan bisa kamu lihat lagi kapan saja.')
      );
      [['Masuk', 'masuk', 'btn btn-solid btn-lg'], ['Daftar', 'daftar', 'btn btn-outline btn-lg']].forEach(([t, a, cls]) => {
        const l = el('a', cls, t); l.href = '#'; l.dataset.auth = a; c.append(l);
      });
      return c;
    }

    function statusOf(t) {
      const now = Date.now();
      if (now < new Date(t.starts_at)) return ['soon', 'Akan dibuka'];
      if (now > new Date(t.ends_at)) return ['done', 'Sudah berakhir'];
      return ['open', 'Sedang dibuka'];
    }

    async function render(user) {
      view.textContent = '';
      if (!user) { view.append(gateCard()); return; }
      view.append(el('p', 'info', 'Memuat tryout…'));
      const { data, error } = await sb.from('tryouts').select('*').eq('published', true).order('starts_at', { ascending: true });
      view.textContent = '';
      if (error) { view.append(el('p', 'info', 'Gagal memuat tryout. Coba muat ulang halaman.')); return; }
      if (!data.length) { view.append(el('p', 'info', 'Belum ada tryout yang dijadwalkan. Pantau terus ya!')); return; }
      const grid = el('div', 'tgrid');
      data.forEach((t) => {
        const [cls, label] = statusOf(t);
        const card = el('article', 'tcard');
        const info = el('div', 'tinfo');
        info.append(el('span', 'status ' + cls, label), el('span', 'status ' + (t.access === 'berbayar' ? 'paid' : 'free'), t.access === 'berbayar' ? 'Berbayar' : 'Gratis'), el('h2', '', t.title));
        if (t.description) info.append(el('p', '', t.description));
        info.append(el('p', '', fmtDate(t.starts_at) + ' sampai ' + fmtDate(t.ends_at) + ', durasi ' + t.duration_minutes + ' menit'));
        const btn = el('button', 'btn btn-solid', 'Mulai tryout');
        btn.type = 'button';
        btn.disabled = true;
        btn.title = 'Pengerjaan tryout segera tersedia';
        card.append(info, btn);
        grid.append(card);
      });
      view.append(grid, el('p', 'note', 'Pengerjaan tryout (soal, timer, dan skor) sedang disiapkan dan akan segera tersedia.'));
    }

    if (!window.sb) { view.append(gateCard()); return; }
    sb.auth.onAuthStateChange((_e, session) => {
      const u = session && session.user;
      const uid = u ? u.id : null;
      if (uid === lastUid) return;
      lastUid = uid;
      setTimeout(() => render(u), 0);
    });
  }

  function initDisimpan() {
    const box = $('saved-view');
    async function render() {
      box.textContent = '';
      const { data: { session } } = await sb.auth.getSession();
      if (!session) { box.append(loginCard('Masuk untuk membuka Disimpan', 'Soal dan materi yang kamu simpan akan muncul di sini, jadi mudah dipelajari lagi nanti.')); return; }
      const { data: items, error } = await sb.from('saved_items').select('item_type, item_id, created_at').order('created_at', { ascending: false });
      if (error) { box.append(el('p', 'info', 'Gagal memuat. Coba muat ulang halaman.')); return; }
      const qIds = items.filter((i) => i.item_type === 'soal').map((i) => i.item_id);
      const mIds = items.filter((i) => i.item_type === 'materi').map((i) => i.item_id);
      const [qs, ms] = await Promise.all([
        qIds.length ? sb.from('questions').select('*').in('id', qIds).eq('published', true).eq('bank', true) : { data: [] },
        mIds.length ? sb.from('materials').select('id, subtest, topic, title, access').in('id', mIds).eq('published', true) : { data: [] }
      ]);
      if (!items.length) { box.append(el('p', 'info', 'Belum ada yang disimpan. Klik ikon penanda di soal atau materi untuk menyimpannya.')); return; }

      box.append(el('h2', 'saved-head', 'Soal tersimpan (' + (qs.data || []).length + ')'));
      const ql = el('div', 'saved-list');
      const order = new Map(qIds.map((id, i) => [id, i]));
      (qs.data || []).sort((a, b) => order.get(a.id) - order.get(b.id)).forEach((r) => ql.append(buildQuestionCard(r)));
      box.append((qs.data || []).length ? ql : el('p', 'info', 'Belum ada soal tersimpan.'));

      box.append(el('h2', 'saved-head', 'Materi tersimpan (' + (ms.data || []).length + ')'));
      const ml = el('div', 'mgrid');
      (ms.data || []).forEach((m) => {
        const c = el('a', 'mcard');
        c.href = 'materi.html#' + m.id;
        const meta = el('div', 'qmeta');
        meta.append(el('span', 'tag', m.subtest));
        if (m.topic) meta.append(el('span', 'tag', m.topic));
        if (m.access === 'berbayar') meta.append(el('span', 'tag paid', 'Berbayar'));
        c.append(meta, el('strong', '', m.title));
        ml.append(c);
      });
      box.append((ms.data || []).length ? ml : el('p', 'info', 'Belum ada materi tersimpan.'));
      paintSaved();
    }
    let lastUid;
    sb.auth.onAuthStateChange((_e, session) => {
      const uid = session && session.user ? session.user.id : null;
      if (uid === lastUid) return;
      lastUid = uid;
      setTimeout(async () => { await refreshSaved(); render(); }, 0);
    });
  }

  // ===================== PAKET DAN HARGA =====================
  function initPaket() {
    const rupiah = (n) => 'Rp' + Number(n).toLocaleString('id-ID');
    const date = (iso) => new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
    const activeDiscount = (p) => {
      const d = Number(p.discount_price_idr);
      if (!(d >= 1) || d >= Number(p.price_idr)) return null;
      const t = Date.now();
      if (p.discount_start && t < new Date(p.discount_start).getTime()) return null;
      if (p.discount_end && t >= new Date(p.discount_end).getTime()) return null;
      return d;
    };
    const countdown = (ms) => {
      const s = Math.max(0, Math.floor(ms / 1000));
      const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
      const pad = (x) => String(x).padStart(2, '0');
      return (d > 0 ? d + ' hari ' : '') + pad(h) + ':' + pad(m) + ':' + pad(sec);
    };
    (async () => {
      const { data, error } = await sb.from('products').select('*, seasons(name, ends_at)')
        .eq('published', true).order('sort_order').order('price_idr');
      if (error) { $('info').textContent = 'Gagal memuat paket. Coba muat ulang halaman.'; return; }
      $('info').textContent = data.length ? '' : 'Paket akan segera tersedia.';
      data.forEach((p) => {
        const season = Array.isArray(p.seasons) ? p.seasons[0] : p.seasons;
        const card = el('article', 'pcard');
        const priceBox = el('div', 'price-box');
        let timerId = null;
        const paintPrice = () => {
          priceBox.textContent = '';
          if (timerId) { clearInterval(timerId); timerId = null; }
          const d = activeDiscount(p);
          if (!d) {
            priceBox.append(el('p', 'price', rupiah(p.price_idr)));
            if (Number(p.discount_price_idr) > 0 && p.discount_start && Date.now() < new Date(p.discount_start).getTime()) {
              priceBox.append(el('p', 'price-note', 'Diskon ' + rupiah(p.discount_price_idr) + ' mulai ' + date(p.discount_start)));
            }
            return;
          }
          const pct = Math.round((1 - d / Number(p.price_idr)) * 100);
          priceBox.append(el('p', 'price price-sale', rupiah(d)));
          const meta = el('p', 'price-meta');
          meta.append(el('span', 'price-old', rupiah(p.price_idr)), el('span', 'price-badge', 'Hemat ' + pct + '%'));
          priceBox.append(meta);
          if (p.discount_end) {
            const tm = el('p', 'price-timer');
            const upd = () => {
              const left = new Date(p.discount_end).getTime() - Date.now();
              if (left <= 0) { paintPrice(); return; }
              tm.textContent = 'Diskon berakhir dalam ' + countdown(left);
            };
            upd();
            timerId = setInterval(upd, 1000);
            priceBox.append(tm);
          }
        };
        paintPrice();
        card.append(el('h2', '', p.name), priceBox);
        if (p.description) card.append(el('p', 'pdesc', p.description));
        const list = el('ul', 'pitems');
        if (p.grant_tokens > 0 && season) list.append(el('li', '', p.grant_tokens + ' token tryout untuk musim ' + season.name + ' (berlaku sampai ' + date(season.ends_at) + ')'));
        if (p.grant_video) list.append(el('li', '', p.video_until ? 'Akses materi video sampai ' + date(p.video_until) : 'Akses materi video selama ' + p.video_days + ' hari'));
        card.append(list);
        // Link pembayaran Midtrans dari site-config.js (paymentLinks), dicocokkan dengan nama paket.
        const payLinks = (window.SITE && window.SITE.paymentLinks) || {};
        const norm = (s) => String(s || '').trim().toLowerCase();
        const payLink = (prod) => {
          const keys = activeDiscount(prod) ? [norm(prod.name) + '#diskon', norm(prod.name)] : [norm(prod.name)];
          for (const k of keys) {
            for (const name of Object.keys(payLinks)) {
              const url = payLinks[name];
              if (norm(name) === k && typeof url === 'string' && url.trim()) return url.trim();
            }
          }
          return '';
        };
        const buy = el('button', 'btn btn-solid btn-lg', 'Beli');
        buy.type = 'button';
        buy.dataset.locked = 'pembelian paket';     // tamu: muncul ajakan masuk
        const payNote = el('p', 'price-note pay-note', 'Tab pembayaran Midtrans sudah dibuka. Saat membayar, isi email akun Learnin-mu. Setelah pembayaran terkonfirmasi, admin mengaktifkan akses paket ke akun itu. Simpan bukti pembayaran; bila ada kendala, hubungi halaman Kontak.');
        payNote.hidden = true;
        buy.addEventListener('click', () => {
          if (!document.body.classList.contains('is-auth')) return;
          if (window.startCheckout) {
            payNote.hidden = true;
            window.startCheckout(p.id, (msg) => { payNote.textContent = msg; payNote.hidden = false; });
            return;
          }
          const link = payLink(p);
          if (link) {
            const w = window.open(link, '_blank', 'noopener');
            if (!w) { location.href = link; return; }
            payNote.hidden = false;
            return;
          }
          alert('Pembayaran untuk paket ini belum dibuka. Hubungi kami lewat halaman Kontak.');
        });
        card.append(buy, payNote);
        $('plist').append(card);
      });
    })();
  }

  // ===================== MULAI =====================
  if (page === 'tryout') { initTryout(); return; }
  if (!window.sb) { const i = $('info') || $('saved-view'); if (i) i.textContent = 'Supabase belum diatur. Isi dulu supabase-client.js.'; return; }
  if (page === 'soal') initSoal();
  if (page === 'materi') initMateri();
  if (page === 'paket') initPaket();
  if (page === 'disimpan') initDisimpan();
  if (page === 'soal' || page === 'materi') {
    refreshSaved();
    sb.auth.onAuthStateChange(() => setTimeout(refreshSaved, 0));
  }
})();
