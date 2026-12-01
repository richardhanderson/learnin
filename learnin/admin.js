// Panel admin: kelola soal, materi, dan tryout.
// Keamanan sebenarnya ada di database (RLS): hanya akun dengan role 'admin' yang boleh menulis.
(function () {
  const $ = (id) => document.getElementById(id);
  const SUBTES = ['Penalaran Umum', 'Pengetahuan & Pemahaman Umum', 'Pemahaman Bacaan & Menulis',
    'Pengetahuan Kuantitatif', 'Literasi Bahasa Indonesia', 'Literasi Bahasa Inggris', 'Penalaran Matematika'];
  const LETTERS = ['A', 'B', 'C', 'D', 'E'];

  const plain = (h) => new DOMParser()
    .parseFromString(String(h || '').replace(/<\/(div|p|li|h3)>|<br\s*\/?>/gi, ' '), 'text/html')
    .body.textContent.replace(/\s+/g, ' ').trim();
  const fmtDate = (iso) => iso ? new Date(iso).toLocaleString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-';
  const toLocalInput = (iso) => { if (!iso) return ''; const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };

  // ===== Definisi tiap jenis konten =====
  const SEC = {
    soal: {
      table: 'questions', noun: 'soal',
      title: (r) => plain(r.question).slice(0, 110) || '(soal kosong)',
      meta: (r) => [r.subtest, r.topic, r.difficulty].filter(Boolean).join(', '),
      defaults: { difficulty: 'sedang', published: false },
      fields: [
        { k: 'subtest', l: 'Subtes', t: 'select', opts: SUBTES, req: 1 },
        { k: 'topic', l: 'Topik / subbab', t: 'text' },
        { k: 'difficulty', l: 'Tingkat kesulitan', t: 'select', opts: ['mudah', 'sedang', 'sulit'] },
        { k: 'question', l: 'Soal', t: 'textarea', rows: 5, req: 1 },
        { k: 'choices', l: 'Pilihan jawaban', t: 'choices' },
        { k: 'explanation', l: 'Pembahasan', t: 'textarea', rows: 4 },
        { k: 'published', l: 'Tampilkan ke siswa', t: 'checkbox' }
      ]
    },
    materi: {
      table: 'materials', noun: 'materi',
      title: (r) => r.title,
      meta: (r) => [r.subtest, r.topic].filter(Boolean).join(', '),
      defaults: { published: false },
      fields: [
        { k: 'subtest', l: 'Subtes', t: 'select', opts: SUBTES, req: 1 },
        { k: 'topic', l: 'Topik / subbab', t: 'text' },
        { k: 'title', l: 'Judul materi', t: 'text', req: 1 },
        { k: 'content', l: 'Isi materi', t: 'rich' },
        { k: 'published', l: 'Tampilkan ke siswa', t: 'checkbox' }
      ]
    },
    tryout: {
      table: 'tryouts', noun: 'tryout',
      title: (r) => r.title,
      meta: (r) => fmtDate(r.starts_at) + ' sampai ' + fmtDate(r.ends_at) + ', ' + r.duration_minutes + ' menit',
      defaults: { duration_minutes: 90, published: false },
      fields: [
        { k: 'title', l: 'Nama tryout', t: 'text', req: 1 },
        { k: 'description', l: 'Deskripsi', t: 'textarea', rows: 3 },
        { k: 'starts_at', l: 'Mulai (waktu perangkatmu)', t: 'datetime', req: 1 },
        { k: 'ends_at', l: 'Selesai', t: 'datetime', req: 1 },
        { k: 'duration_minutes', l: 'Durasi pengerjaan (menit)', t: 'number', req: 1 },
        { k: 'published', l: 'Tampilkan ke siswa', t: 'checkbox' }
      ]
    }
  };

  let current = 'soal', rows = [], editing = null, lastUid = undefined;

  // ===== Akses: harus login dan role admin =====
  function gate(msg, withLogin) {
    $('panel').hidden = true;
    $('gate').hidden = false;
    $('gate-msg').textContent = msg;
    $('gate').querySelectorAll('.btn').forEach((b) => b.remove());
    if (withLogin) {
      const a = document.createElement('a');
      a.href = '#'; a.className = 'btn btn-solid'; a.dataset.auth = 'masuk'; a.textContent = 'Masuk';
      $('gate').append(a);
    }
  }

  async function checkAccess() {
    if (!window.sb) { gate('Supabase belum diatur. Isi dulu supabase-client.js.'); return; }
    const { data: { session } } = await sb.auth.getSession();
    if (!session) { gate('Masuk dengan akun admin untuk membuka halaman ini.', true); return; }
    const { data, error } = await sb.from('profiles').select('role').eq('id', session.user.id).maybeSingle();
    if (error || !data || data.role !== 'admin') { gate('Akun ini tidak punya akses admin.'); return; }
    $('gate').hidden = true;
    $('panel').hidden = false;
    load();
  }

  // ===== Daftar =====
  async function load() {
    const sec = SEC[current];
    $('count').textContent = 'Memuat…';
    $('rows').textContent = '';
    const { data, error } = await sb.from(sec.table).select('*').order('created_at', { ascending: false });
    if (error) { $('count').textContent = 'Gagal memuat: ' + error.message; return; }
    rows = data;
    renderRows();
  }

  function renderRows() {
    const sec = SEC[current];
    const q = $('q').value.trim().toLowerCase();
    const list = rows.filter((r) => !q || (sec.title(r) + ' ' + sec.meta(r)).toLowerCase().includes(q));
    $('count').textContent = list.length + ' ' + sec.noun + (q ? ' cocok' : '');
    $('rows').textContent = '';
    list.forEach((r) => {
      const row = document.createElement('div');
      row.className = 'row';
      const main = document.createElement('div');
      main.className = 'row-main';
      const t = document.createElement('strong'); t.textContent = sec.title(r);
      const m = document.createElement('span'); m.textContent = sec.meta(r);
      main.append(t, m);

      const badge = document.createElement('span');
      badge.className = 'badge ' + (r.published ? 'on' : 'off');
      badge.textContent = r.published ? 'Terbit' : 'Draf';

      const acts = document.createElement('div');
      acts.className = 'row-actions';
      acts.append(
        mini(r.published ? 'Tarik' : 'Terbitkan', () => togglePublish(r)),
        mini('Ubah', () => openForm(r)),
        mini('Hapus', () => remove(r), true)
      );
      row.append(main, badge, acts);
      $('rows').append(row);
    });
  }

  function mini(label, fn, danger) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'mini' + (danger ? ' danger' : ''); b.textContent = label;
    b.addEventListener('click', fn);
    return b;
  }

  async function togglePublish(r) {
    const { error } = await sb.from(SEC[current].table).update({ published: !r.published, updated_at: new Date().toISOString() }).eq('id', r.id);
    if (error) { alert('Gagal: ' + error.message); return; }
    load();
  }

  async function remove(r) {
    if (!confirm('Hapus "' + SEC[current].title(r) + '"? Tindakan ini tidak bisa dibatalkan.')) return;
    const { error } = await sb.from(SEC[current].table).delete().eq('id', r.id);
    if (error) { alert('Gagal: ' + error.message); return; }
    load();
  }

  // ===== Formulir =====
  function buildField(f, row) {
    const w = document.createElement('div');
    w.className = 'fld';
    const v = row ? row[f.k] : undefined;

    if (f.t === 'choices') {
      const fs = document.createElement('fieldset');
      fs.className = 'fld';
      const lg = document.createElement('legend'); lg.textContent = f.l;
      fs.append(lg);
      LETTERS.forEach((L, i) => {
        const c = document.createElement('div'); c.className = 'choice';
        const rd = document.createElement('input');
        rd.type = 'radio'; rd.name = 'answer'; rd.value = i; rd.checked = !!row && row.answer === i;
        rd.setAttribute('aria-label', 'Jawaban benar adalah ' + L);
        const tx = document.createElement('input');
        tx.type = 'text'; tx.className = 'choice-text'; tx.placeholder = 'Pilihan ' + L;
        tx.value = (row && row.options && row.options[i]) || '';
        tx.setAttribute('aria-label', 'Pilihan ' + L);
        c.append(rd, tx); fs.append(c);
      });
      const hint = document.createElement('span'); hint.className = 'hint';
      hint.textContent = 'Isi kelima pilihan, lalu tandai lingkaran di samping jawaban yang benar.';
      fs.append(hint);
      return fs;
    }

    if (f.t === 'checkbox') {
      w.classList.add('check');
      const cb = document.createElement('input');
      cb.type = 'checkbox'; cb.id = 'f-' + f.k;
      cb.checked = row ? !!v : !!SEC[current].defaults[f.k];
      const lb = document.createElement('label'); lb.htmlFor = cb.id; lb.textContent = f.l;
      w.append(cb, lb);
      return w;
    }

    const lab = document.createElement('label');
    lab.htmlFor = 'f-' + f.k; lab.textContent = f.l + (f.req ? ' *' : '');
    w.append(lab);

    if (f.t === 'rich') {
      const wrap = document.createElement('div'); wrap.className = 'rich-wrap';
      const bar = document.createElement('div'); bar.className = 'rich-bar';
      [['B', 'bold', 'Tebal'], ['I', 'italic', 'Miring'], ['H', 'h3', 'Judul bagian'], ['•', 'insertUnorderedList', 'Daftar poin'], ['1.', 'insertOrderedList', 'Daftar nomor']].forEach(([txt, cmd, title]) => {
        const b = document.createElement('button');
        b.type = 'button'; b.textContent = txt; b.title = title; b.setAttribute('aria-label', title);
        b.addEventListener('mousedown', (e) => e.preventDefault());
        b.addEventListener('click', () => {
          $('f-' + f.k).focus();
          if (cmd === 'h3') document.execCommand('formatBlock', false, document.queryCommandValue('formatBlock').toLowerCase() === 'h3' ? 'div' : 'h3');
          else document.execCommand(cmd);
        });
        bar.append(b);
      });
      const ed = document.createElement('div');
      ed.id = 'f-' + f.k; ed.className = 'rich-edit'; ed.contentEditable = 'true';
      ed.setAttribute('role', 'textbox'); ed.setAttribute('aria-multiline', 'true');
      ed.innerHTML = cleanRich(v || '');
      ed.addEventListener('paste', (e) => { e.preventDefault(); document.execCommand('insertText', false, (e.clipboardData || window.clipboardData).getData('text/plain')); });
      wrap.append(bar, ed); w.append(wrap);
      return w;
    }

    let inp;
    if (f.t === 'select') {
      inp = document.createElement('select');
      if (f.req) inp.add(new Option('Pilih…', ''));
      f.opts.forEach((o) => inp.add(new Option(o, o)));
      inp.value = v || (SEC[current].defaults[f.k] || '');
    } else if (f.t === 'textarea') {
      inp = document.createElement('textarea'); inp.rows = f.rows || 3; inp.value = v || '';
    } else {
      inp = document.createElement('input');
      inp.type = f.t === 'datetime' ? 'datetime-local' : f.t === 'number' ? 'number' : 'text';
      if (f.t === 'number') inp.min = 1;
      inp.value = f.t === 'datetime' ? toLocalInput(v) : (v ?? SEC[current].defaults[f.k] ?? '');
    }
    inp.id = 'f-' + f.k;
    w.append(inp);
    return w;
  }

  function openForm(row) {
    const sec = SEC[current];
    editing = row || null;
    $('dlg-title').textContent = (row ? 'Ubah ' : 'Tambah ') + sec.noun;
    $('fields').textContent = '';
    sec.fields.forEach((f) => $('fields').append(buildField(f, row)));
    $('f-msg').hidden = true;
    $('dlg').showModal();
  }

  function formError(text) { $('f-msg').textContent = text; $('f-msg').hidden = false; }

  function readForm() {
    const sec = SEC[current];
    const out = {};
    for (const f of sec.fields) {
      if (f.t === 'choices') {
        const opts = [...$('fields').querySelectorAll('.choice-text')].map((i) => i.value.trim());
        const sel = $('fields').querySelector('input[name="answer"]:checked');
        if (opts.some((o) => !o)) return { err: 'Kelima pilihan jawaban harus diisi.' };
        if (!sel) return { err: 'Tandai jawaban yang benar.' };
        out.options = opts; out.answer = Number(sel.value);
        continue;
      }
      const el = $('f-' + f.k);
      let val;
      if (f.t === 'checkbox') val = el.checked;
      else if (f.t === 'rich') val = cleanRich(el.innerHTML);
      else if (f.t === 'datetime') val = el.value ? new Date(el.value).toISOString() : null;
      else if (f.t === 'number') val = el.value === '' ? null : Number(el.value);
      else val = el.value.trim();
      if (f.req && (val === '' || val === null)) return { err: 'Kolom "' + f.l + '" wajib diisi.' };
      out[f.k] = val;
    }
    if (current === 'tryout') {
      if (new Date(out.ends_at) <= new Date(out.starts_at)) return { err: 'Waktu selesai harus setelah waktu mulai.' };
      if (out.duration_minutes < 1) return { err: 'Durasi minimal 1 menit.' };
    }
    return { out };
  }

  // Bersihkan HTML materi: hanya tag dasar yang diizinkan
  const OK = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'H3', 'UL', 'OL', 'LI', 'P', 'DIV', 'BR']);
  const DROP = new Set(['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'LINK', 'META', 'SVG']);
  function cleanNode(n) {
    [...n.childNodes].forEach((c) => {
      if (c.nodeType === 3) return;
      if (c.nodeType !== 1) { c.remove(); return; }
      cleanNode(c);
      if (DROP.has(c.tagName)) { c.remove(); return; }
      if (!OK.has(c.tagName)) { c.replaceWith(...c.childNodes); return; }
      [...c.attributes].forEach((a) => c.removeAttribute(a.name));
    });
  }
  function cleanRich(html) {
    const d = new DOMParser().parseFromString(html || '', 'text/html');
    cleanNode(d.body);
    return d.body.innerHTML;
  }

  // ===== Event =====
  $('f').addEventListener('submit', async (e) => {
    e.preventDefault();
    const { out, err } = readForm();
    if (err) { formError(err); return; }
    $('f-save').disabled = true;
    const table = SEC[current].table;
    const payload = { ...out, updated_at: new Date().toISOString() };
    const { error } = editing
      ? await sb.from(table).update(payload).eq('id', editing.id)
      : await sb.from(table).insert(payload);
    $('f-save').disabled = false;
    if (error) { formError('Gagal menyimpan: ' + error.message); return; }
    $('dlg').close();
    load();
  });
  $('f-cancel').addEventListener('click', () => $('dlg').close());
  $('btn-add').addEventListener('click', () => openForm(null));
  $('q').addEventListener('input', renderRows);
  document.querySelectorAll('.tabs [data-sec]').forEach((b) => b.addEventListener('click', () => {
    current = b.dataset.sec;
    document.querySelectorAll('.tabs [data-sec]').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
    $('q').value = '';
    load();
  }));

  // ===== Mulai =====
  if (window.sb) {
    sb.auth.onAuthStateChange((_e, session) => {
      const uid = session && session.user ? session.user.id : null;
      if (uid === lastUid) return;
      lastUid = uid;
      setTimeout(checkAccess, 0);
    });
  } else {
    checkAccess();
  }
})();
