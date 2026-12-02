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

  const QTYPE = { pilihan_ganda: 'pilihan ganda', pg_kompleks: 'PG kompleks', isian: 'isian singkat' };

  // ===== Unggah gambar & video =====
  const IMG_BUCKET = 'content-images';
  const VIDEO_BUCKET = 'materi-video';
  const IMG_PREFIX = (typeof SUPABASE_URL !== 'undefined' ? SUPABASE_URL : '') + '/storage/v1/object/public/' + IMG_BUCKET + '/';

  async function compress(file, maxSide = 1600) {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    return new Promise((res, rej) => canvas.toBlob((b) => (b ? res(b) : rej(new Error('gagal memproses gambar'))), 'image/jpeg', 0.85));
  }
  async function uploadImage(file) {
    if (!file.type.startsWith('image/')) throw new Error('file harus berupa gambar');
    const path = 'img/' + crypto.randomUUID() + '.jpg';
    const { error } = await sb.storage.from(IMG_BUCKET).upload(path, await compress(file), { contentType: 'image/jpeg', cacheControl: '31536000' });
    if (error) throw error;
    return sb.storage.from(IMG_BUCKET).getPublicUrl(path).data.publicUrl;
  }
  async function uploadVideo(file) {
    if (!/^video\/(mp4|webm)$/.test(file.type)) throw new Error('format harus MP4 atau WebM');
    if (file.size > 50 * 1024 * 1024) throw new Error('ukuran maksimal 50 MB');
    const path = crypto.randomUUID() + (file.type === 'video/webm' ? '.webm' : '.mp4');
    const { error } = await sb.storage.from(VIDEO_BUCKET).upload(path, file, { contentType: file.type });
    if (error) throw error;
    return path;
  }

  // ===== Definisi tiap jenis konten =====
  const SEC = {
    soal: {
      table: 'questions', noun: 'soal',
      title: (r) => plain(r.question).slice(0, 110) || '(soal kosong)',
      meta: (r) => [r.subtest, r.topic, r.difficulty, QTYPE[r.qtype] || 'pilihan ganda'].filter(Boolean).join(', '),
      defaults: { difficulty: 'sedang', published: false, qtype: 'pilihan_ganda' },
      fields: [
        { k: 'subtest', l: 'Subtes', t: 'select', opts: SUBTES, req: 1 },
        { k: 'topic', l: 'Topik / subbab', t: 'text' },
        { k: 'difficulty', l: 'Tingkat kesulitan', t: 'select', opts: ['mudah', 'sedang', 'sulit'] },
        { k: 'qtype', l: 'Tipe soal', t: 'select', opts: [['pilihan_ganda', 'Pilihan ganda'], ['pg_kompleks', 'Pilihan ganda kompleks (bisa lebih dari satu jawaban benar)'], ['isian', 'Isian singkat']] },
        { k: 'question', l: 'Soal', t: 'textarea', rows: 5, req: 1 },
        { k: 'image_url', l: 'Gambar untuk soal (opsional)', t: 'image' },
        { k: 'choices', l: 'Pilihan jawaban', t: 'choices' },
        { k: 'explanation', l: 'Pembahasan', t: 'textarea', rows: 4 },
        { k: 'published', l: 'Tampilkan ke siswa', t: 'checkbox' }
      ]
    },
    materi: {
      table: 'materials', noun: 'materi',
      title: (r) => r.title,
      meta: (r) => [r.subtest, r.topic, r.access === 'berbayar' ? 'berbayar' : 'gratis'].filter(Boolean).join(', '),
      defaults: { published: false, access: 'gratis' },
      fields: [
        { k: 'subtest', l: 'Subtes', t: 'select', opts: SUBTES, req: 1 },
        { k: 'topic', l: 'Topik / subbab', t: 'text' },
        { k: 'title', l: 'Judul materi', t: 'text', req: 1 },
        { k: 'access', l: 'Akses', t: 'select', opts: ['gratis', 'berbayar'] },
        { k: 'content', l: 'Isi materi', t: 'rich' },
        { k: 'video_path', l: 'Video materi (opsional, hanya bisa ditonton setelah masuk)', t: 'video' },
        { k: 'published', l: 'Tampilkan ke siswa', t: 'checkbox' }
      ]
    },
    tryout: {
      table: 'tryouts', noun: 'tryout',
      title: (r) => r.title,
      meta: (r) => fmtDate(r.starts_at) + ' sampai ' + fmtDate(r.ends_at) + ', ' + r.duration_minutes + ' menit, ' + (r.access === 'berbayar' ? 'berbayar' : 'gratis'),
      defaults: { duration_minutes: 90, published: false, access: 'gratis' },
      fields: [
        { k: 'title', l: 'Nama tryout', t: 'text', req: 1 },
        { k: 'access', l: 'Akses', t: 'select', opts: ['gratis', 'berbayar'] },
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
    const { data, error } = await sb.from(sec.table).select(current === 'materi' ? '*, material_contents(content, video_path)' : '*').order('created_at', { ascending: false });
    if (error) { $('count').textContent = 'Gagal memuat: ' + error.message; return; }
    rows = data.map((r) => {
      if (current !== 'materi') return r;
      const c = Array.isArray(r.material_contents) ? r.material_contents[0] : r.material_contents;
      return { ...r, content: c ? c.content : '', video_path: c ? c.video_path : null };
    });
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
  // Isi bagian jawaban sesuai tipe soal (dipanggil saat formulir dibuka dan saat tipe diganti)
  function fillChoices(fs, type, data) {
    const old = [...fs.querySelectorAll('.choice-text')].map((i) => i.value);
    fs.textContent = '';
    const lg = document.createElement('legend');
    lg.textContent = type === 'isian' ? 'Jawaban yang benar' : 'Pilihan jawaban';
    fs.append(lg);
    const hint = document.createElement('span');
    hint.className = 'hint';
    const same = !!data && data.qtype === type;

    if (type === 'isian') {
      const inp = document.createElement('input');
      inp.type = 'text'; inp.id = 'f-isian'; inp.placeholder = 'Contoh: 12; 12,0';
      inp.value = same && Array.isArray(data.answer_keys) ? data.answer_keys.join('; ') : '';
      inp.setAttribute('aria-label', 'Jawaban yang benar');
      hint.textContent = 'Pisahkan dengan titik koma (;) jika ada beberapa penulisan yang dianggap benar. Huruf besar/kecil dan koma/titik desimal tidak dibedakan.';
      fs.append(inp, hint);
      return;
    }

    const multi = type === 'pg_kompleks';
    const keys = same ? (multi ? (data.answer_keys || []) : [data.answer]) : [];
    const texts = old.length ? old : ((data && data.options) || []);
    LETTERS.forEach((L, i) => {
      const c = document.createElement('div'); c.className = 'choice';
      const mk = document.createElement('input');
      mk.type = multi ? 'checkbox' : 'radio'; mk.name = 'answer'; mk.value = i;
      mk.checked = keys.includes(i);
      mk.setAttribute('aria-label', 'Jawaban benar adalah ' + L);
      const tx = document.createElement('input');
      tx.type = 'text'; tx.className = 'choice-text'; tx.placeholder = 'Pilihan ' + L;
      tx.value = texts[i] || '';
      tx.setAttribute('aria-label', 'Pilihan ' + L);
      c.append(mk, tx); fs.append(c);
    });
    hint.textContent = multi ? 'Isi kelima pilihan, lalu centang SEMUA jawaban yang benar.' : 'Isi kelima pilihan, lalu tandai lingkaran di samping jawaban yang benar.';
    fs.append(hint);
  }

  function buildField(f, row) {
    const w = document.createElement('div');
    w.className = 'fld';
    const v = row ? row[f.k] : undefined;

    if (f.t === 'choices') {
      const fs = document.createElement('fieldset');
      fs.className = 'fld'; fs.id = 'f-choices';
      fillChoices(fs, (row && row.qtype) || 'pilihan_ganda', row);
      return fs;
    }

    if (f.t === 'image' || f.t === 'video') {
      const isImg = f.t === 'image';
      const lab2 = document.createElement('label');
      lab2.htmlFor = 'f-' + f.k + '-file'; lab2.textContent = f.l;
      const preview = document.createElement('img');
      preview.className = 'upload-preview'; preview.alt = 'Pratinjau gambar';
      const status = document.createElement('span'); status.className = 'hint';
      const file = document.createElement('input');
      file.type = 'file'; file.id = 'f-' + f.k + '-file';
      file.accept = isImg ? 'image/png,image/jpeg,image/webp,image/gif' : 'video/mp4,video/webm';
      const clear = document.createElement('button');
      clear.type = 'button'; clear.className = 'mini danger'; clear.textContent = isImg ? 'Hapus gambar' : 'Hapus video';
      const holder = document.createElement('div');
      holder.id = 'f-' + f.k; holder.hidden = true; holder.dataset.value = v || '';
      const refresh = () => {
        const has = !!holder.dataset.value;
        clear.hidden = !has;
        preview.hidden = !isImg || !has;
        if (isImg && has) preview.src = holder.dataset.value;
        status.textContent = has ? (isImg ? 'Gambar terpasang.' : 'Video terpasang.')
          : (isImg ? 'Belum ada gambar.' : 'Belum ada video (MP4 atau WebM, maksimal 50 MB).');
      };
      file.addEventListener('change', async () => {
        const fl = file.files[0]; file.value = '';
        if (!fl) return;
        status.textContent = 'Mengunggah…';
        $('f-save').disabled = true;
        try { holder.dataset.value = isImg ? await uploadImage(fl) : await uploadVideo(fl); }
        catch (e) { status.textContent = 'Gagal mengunggah: ' + (e.message || 'coba lagi'); $('f-save').disabled = false; return; }
        $('f-save').disabled = false;
        refresh();
      });
      clear.addEventListener('click', () => { holder.dataset.value = ''; refresh(); });
      refresh();
      w.append(lab2, preview, status, file, clear, holder);
      return w;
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
      let savedRange = null;
      const imgIn = document.createElement('input');
      imgIn.type = 'file'; imgIn.accept = 'image/png,image/jpeg,image/webp,image/gif'; imgIn.hidden = true;
      imgIn.addEventListener('change', async () => {
        const fl = imgIn.files[0]; imgIn.value = '';
        if (!fl) return;
        try {
          const url = await uploadImage(fl);
          const ed2 = $('f-' + f.k); ed2.focus();
          const s = document.getSelection(); s.removeAllRanges();
          if (savedRange) s.addRange(savedRange);
          else { const r = document.createRange(); r.selectNodeContents(ed2); r.collapse(false); s.addRange(r); }
          document.execCommand('insertImage', false, url);
        } catch (e) { formError('Gagal mengunggah gambar: ' + (e.message || 'coba lagi')); }
      });
      [['B', 'bold', 'Tebal'], ['I', 'italic', 'Miring'], ['H', 'h3', 'Judul bagian'], ['•', 'insertUnorderedList', 'Daftar poin'], ['1.', 'insertOrderedList', 'Daftar nomor'], ['Gambar', 'image', 'Sisipkan gambar']].forEach(([txt, cmd, title]) => {
        const b = document.createElement('button');
        b.type = 'button'; b.textContent = txt; b.title = title; b.setAttribute('aria-label', title);
        b.addEventListener('mousedown', (e) => e.preventDefault());
        b.addEventListener('click', () => {
          if (cmd === 'image') {
            const s = document.getSelection();
            savedRange = s.rangeCount && $('f-' + f.k).contains(s.anchorNode) ? s.getRangeAt(0).cloneRange() : null;
            imgIn.click();
            return;
          }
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
      wrap.append(bar, ed, imgIn); w.append(wrap);
      return w;
    }

    let inp;
    if (f.t === 'select') {
      inp = document.createElement('select');
      if (f.req) inp.add(new Option('Pilih…', ''));
      f.opts.forEach((o) => inp.add(Array.isArray(o) ? new Option(o[1], o[0]) : new Option(o, o)));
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
    if (f.k === 'qtype') inp.addEventListener('change', () => fillChoices($('f-choices'), inp.value, editing));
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
        const type = $('f-qtype').value;
        out.qtype = type;
        if (type === 'isian') {
          const keys = $('f-isian').value.split(';').map((x) => x.trim()).filter(Boolean);
          if (!keys.length) return { err: 'Isi jawaban yang benar.' };
          out.options = []; out.answer = null; out.answer_keys = keys;
          continue;
        }
        const opts = [...$('fields').querySelectorAll('.choice-text')].map((i) => i.value.trim());
        if (opts.some((o) => !o)) return { err: 'Kelima pilihan jawaban harus diisi.' };
        const picked = [...$('fields').querySelectorAll('input[name="answer"]:checked')].map((i) => Number(i.value));
        if (!picked.length) return { err: type === 'pg_kompleks' ? 'Centang minimal satu jawaban yang benar.' : 'Tandai jawaban yang benar.' };
        out.options = opts;
        if (type === 'pg_kompleks') { out.answer = null; out.answer_keys = picked; }
        else { out.answer = picked[0]; out.answer_keys = null; }
        continue;
      }
      const el = $('f-' + f.k);
      let val;
      if (f.t === 'image' || f.t === 'video') val = el.dataset.value || null;
      else if (f.t === 'checkbox') val = el.checked;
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
      if (c.tagName === 'IMG') {
        const src = c.getAttribute('src') || '';
        if (!src.startsWith(IMG_PREFIX)) { c.remove(); return; }
        [...c.attributes].forEach((x) => c.removeAttribute(x.name));
        c.setAttribute('src', src); c.setAttribute('alt', 'Gambar materi');
        return;
      }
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
    let error;
    if (current === 'materi') {
      const { content, video_path, ...meta } = payload;
      let id = editing && editing.id;
      if (editing) ({ error } = await sb.from('materials').update(meta).eq('id', id));
      else {
        const r = await sb.from('materials').insert(meta).select('id').single();
        error = r.error; id = r.data && r.data.id;
      }
      if (!error) ({ error } = await sb.from('material_contents').upsert({ material_id: id, content, video_path }));
    } else {
      ({ error } = editing
        ? await sb.from(table).update(payload).eq('id', editing.id)
        : await sb.from(table).insert(payload));
    }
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
