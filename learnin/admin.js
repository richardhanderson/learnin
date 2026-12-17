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

  const rupiah = (n) => 'Rp' + Number(n).toLocaleString('id-ID');
  let SEASON_OPTS = [];
  async function loadSeasons() {
    const { data } = await sb.from('seasons').select('id, name').order('ends_at');
    SEASON_OPTS = (data || []).map((s) => [s.id, s.name]);
  }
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
      title: (r) => '[' + r.code + '] ' + (plain(r.question).slice(0, 100) || '(soal kosong)'),
      meta: (r) => [r.subtest, r.topic, r.subtopic, 'tingkat ' + r.difficulty + '/10 (' + Scoring.bandLabel(r.difficulty) + ')', QTYPE[r.qtype] || 'pilihan ganda', r.bank === false ? 'khusus tryout' : ''].filter(Boolean).join(', '),
      defaults: { difficulty: 5, published: false, qtype: 'pilihan_ganda', bank: true, image_pos: 'tengah' },
      fields: [
        { k: 'code', l: 'Kode soal', t: 'text', req: 1 },
        { k: 'question', l: 'Soal', t: 'textarea', rows: 5, req: 1 },
        { k: 'difficulty', l: 'Tingkat kesulitan: 1–3 Mudah, 4–7 Sedang, 8–10 Susah (1 = paling mudah, 10 = paling sulit)', t: 'number', max: 10 },
        { k: 'subtest', l: 'Subtes (pilih atau ketik)', t: 'combo', list: 'subtes-list', req: 1 },
        { k: 'topic', l: 'Topik', t: 'text' },
        { k: 'subtopic', l: 'Subtopik', t: 'text' },
        { k: 'qtype', l: 'Tipe soal', t: 'select', opts: [['pilihan_ganda', 'Pilihan ganda'], ['pg_kompleks', 'Pilihan ganda kompleks (bisa lebih dari satu jawaban benar)'], ['isian', 'Isian singkat']] },
        { k: 'image_url', l: 'Gambar untuk soal (opsional)', t: 'image' },
        { k: 'image_pos', l: 'Letak gambar', t: 'select', opts: [['atas', 'Sebelum teks soal'], ['tengah', 'Di antara soal dan pilihan jawaban'], ['bawah', 'Setelah pilihan jawaban']] },
        { k: 'choices', l: 'Pilihan jawaban', t: 'choices' },
        { k: 'explanation', l: 'Pembahasan', t: 'textarea', rows: 4 },
        { k: 'bank', l: 'Tampilkan di Bank soal (hilangkan centang untuk soal khusus tryout)', t: 'checkbox' },
        { k: 'published', l: 'Tampilkan ke siswa', t: 'checkbox' }
      ]
    },
    materi: {
      table: 'materials', noun: 'materi',
      title: (r) => r.title,
      meta: (r) => [r.subtest, r.topic, r.subtopic, r.access === 'berbayar' ? 'berbayar' : 'gratis'].filter(Boolean).join(', '),
      defaults: { published: false, access: 'gratis' },
      fields: [
        { k: 'subtest', l: 'Subtes (pilih atau ketik)', t: 'combo', list: 'subtes-list', req: 1 },
        { k: 'topic', l: 'Topik', t: 'text' },
        { k: 'subtopic', l: 'Subtopik', t: 'text' },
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
      meta: (r) => 'Dibuka ' + fmtDate(r.starts_at) + ' sampai ' + fmtDate(r.ends_at) + ', mode ' + r.mode + ', ' + (r.access === 'berbayar' ? 'berbayar, ' + r.token_cost + ' token' : 'gratis') + (r.visibility === 'tersembunyi' ? ', tersembunyi (hanya lewat link)' : ''),
      defaults: { published: false, access: 'gratis', mode: 'langsung', token_cost: 1, visibility: 'publik' },
      fields: [
        { k: 'title', l: 'Nama tryout', t: 'text', req: 1 },
        { k: 'access', l: 'Akses', t: 'select', opts: ['gratis', 'berbayar'] },
        { k: 'visibility', l: 'Tampilan di daftar Tryout', t: 'select', opts: [['publik', 'Terlihat semua siswa'], ['tersembunyi', 'Tersembunyi: hanya orang dengan link yang bisa mendaftar']] },
        { k: 'link_token', l: 'Kode link rahasia (kosongkan untuk dibuat otomatis saat menyimpan tryout tersembunyi)', t: 'text' },
        { k: 'season_id', l: 'Musim (token yang berlaku untuk tryout ini)', t: 'select', opts: () => SEASON_OPTS, optional: 1, nullable: 1 },
        { k: 'token_cost', l: 'Jumlah token yang dipakai (jika berbayar)', t: 'number' },
        { k: 'description', l: 'Deskripsi', t: 'textarea', rows: 3 },
        { k: 'mode', l: 'Cara berpindah subtes', t: 'select', opts: [['langsung', 'Langsung lanjut, tanpa jeda (seperti UTBK asli)'], ['jeda', 'Ada jeda antar subtes (atur di tiap subtes)'], ['fleksibel', 'Fleksibel: tiap subtes punya tombol Mulai sendiri, bebas urutan']] },
        { k: 'starts_at', l: 'Mulai bisa dikerjakan (waktu perangkatmu)', t: 'datetime', req: 1 },
        { k: 'ends_at', l: 'Ditutup pada', t: 'datetime', req: 1 },
        { k: 'published', l: 'Tampilkan ke siswa', t: 'checkbox' }
      ]
    },
    akses: { table: 'tryout_access', noun: 'akses', custom: true, readOnly: true, fields: [] },
    laporan: {
      table: 'question_reports', noun: 'laporan', readOnly: true, flag: 'resolved',
      select: '*, questions(question, subtest, code)',
      onLabel: 'Selesai', offLabel: 'Baru', toggle: ['Tandai selesai', 'Buka lagi'],
      title: (r) => {
        const q = Array.isArray(r.questions) ? r.questions[0] : r.questions;
        return ({ salah_ketik: 'Salah ketik', kunci_salah: 'Kunci jawaban', gambar: 'Gambar', lainnya: 'Lainnya' }[r.reason] || r.reason) + ': ' + (q ? '[' + q.code + '] ' + plain(q.question).slice(0, 70) : '(soal terhapus)');
      },
      meta: (r) => (r.note ? r.note + ' | ' : '') + fmtDate(r.created_at),
      defaults: {}, fields: []
    },
    produk: {
      table: 'products', noun: 'produk',
      title: (r) => r.name + ' (' + rupiah(r.price_idr) + ')',
      meta: (r) => [r.grant_tokens > 0 ? r.grant_tokens + ' token' : '', r.grant_video ? (r.video_until ? 'video sampai ' + fmtDate(r.video_until) : 'video ' + r.video_days + ' hari') : ''].filter(Boolean).join(', ') || 'tanpa isi',
      defaults: { grant_tokens: 0, grant_video: false, sort_order: 0, published: false },
      fields: [
        { k: 'name', l: 'Nama paket', t: 'text', req: 1 },
        { k: 'description', l: 'Deskripsi (tampil di halaman Paket)', t: 'textarea', rows: 3 },
        { k: 'price_idr', l: 'Harga (Rupiah)', t: 'number', req: 1 },
        { k: 'grant_tokens', l: 'Jumlah token yang didapat', t: 'number' },
        { k: 'season_id', l: 'Musim token', t: 'select', opts: () => SEASON_OPTS, optional: 1, nullable: 1 },
        { k: 'grant_video', l: 'Termasuk akses materi video', t: 'checkbox' },
        { k: 'video_days', l: 'Lama akses video (hari)', t: 'number' },
        { k: 'video_until', l: 'ATAU akses video sampai tanggal (mengalahkan lama hari)', t: 'datetime' },
        { k: 'sort_order', l: 'Urutan tampil (kecil = lebih atas)', t: 'number' },
        { k: 'published', l: 'Tampilkan di halaman Paket', t: 'checkbox' }
      ]
    },
    musim: {
      table: 'seasons', noun: 'musim',
      title: (r) => r.name,
      meta: (r) => 'Token berlaku sampai ' + fmtDate(r.ends_at),
      defaults: { published: true },
      fields: [
        { k: 'name', l: 'Nama musim (mis. 2027)', t: 'text', req: 1 },
        { k: 'ends_at', l: 'Token berlaku sampai (mis. setelah seleksi mandiri selesai)', t: 'datetime', req: 1 },
        { k: 'published', l: 'Aktif', t: 'checkbox' }
      ]
    }
  };

  let current = 'soal', rows = [], editing = null, lastUid = undefined;
  const selected = new Set();       // baris yang dicentang di daftar
  let shownList = [];
  const pickSel = new Map();        // soal yang dicentang di pencarian soal tryout
  let dlgSnap = '';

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
    await loadSeasons();
    load();
  }

  // ===== Daftar =====
  async function load() {
    const sec = SEC[current];
    selected.clear();
    $('btn-import').hidden = current !== 'soal';
    $('btn-add').hidden = !!sec.readOnly || !!sec.custom;
    $('q').hidden = !!sec.custom;
    $('q-diff').hidden = current !== 'soal';
    $('bulk').hidden = !!sec.custom;
    if (sec.custom) { $('count').textContent = 'Memuat…'; $('rows').textContent = ''; renderAkses(); return; }
    $('count').textContent = 'Memuat…';
    $('rows').textContent = '';
    const { data, error } = await sb.from(sec.table).select(current === 'materi' ? '*, material_contents(content, video_path)' : (sec.select || '*')).order('created_at', { ascending: false });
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
    const band = current === 'soal' ? $('q-diff').value : '';
    const list = rows.filter((r) => {
      if (band && Scoring.bandOf(r.difficulty).key !== band) return false;
      return !q || (sec.title(r) + ' ' + sec.meta(r)).toLowerCase().includes(q);
    });
    $('count').textContent = list.length + ' ' + sec.noun + (q ? ' cocok' : '');
    $('rows').textContent = '';
    shownList = list;
    list.forEach((r) => {
      const row = document.createElement('div');
      row.className = 'row';
      const cb = document.createElement('input');
      cb.type = 'checkbox'; cb.className = 'row-cb'; cb.checked = selected.has(r.id);
      cb.setAttribute('aria-label', 'Pilih ' + sec.title(r));
      cb.addEventListener('change', () => { if (cb.checked) selected.add(r.id); else selected.delete(r.id); syncBulk(); });
      const main = document.createElement('div');
      main.className = 'row-main';
      const t = document.createElement('strong'); t.textContent = sec.title(r);
      const m = document.createElement('span'); m.textContent = sec.meta(r);
      main.append(t, m);

      const badge = document.createElement('span');
      const flag = sec.flag || 'published';
      const on = !!r[flag];
      badge.className = 'badge ' + (on ? 'on' : 'off');
      badge.textContent = on ? (sec.onLabel || 'Terbit') : (sec.offLabel || 'Draf');

      const acts = document.createElement('div');
      acts.className = 'row-actions';
      acts.append(
        mini(sec.toggle ? sec.toggle[on ? 1 : 0] : (on ? 'Tarik' : 'Terbitkan'), () => togglePublish(r)),
        mini('Hapus', () => remove(r), true)
      );
      if (!sec.readOnly) acts.insertBefore(mini('Ubah', () => openForm(r)), acts.lastChild);
      if (current === 'tryout') {
        acts.prepend(mini('Susun soal', () => openBuilder(r)));
        if (r.visibility === 'tersembunyi' && r.link_token) acts.prepend(mini('Salin link', async () => {
          const url = location.origin + location.pathname.replace(/[^/]*$/, '') + 'tryout.html#' + r.id + '?k=' + encodeURIComponent(r.link_token);
          try { await navigator.clipboard.writeText(url); toast('Link tryout tersembunyi disalin.'); }
          catch (e) { prompt('Salin link ini:', url); }
        }));
      }
      if (current === 'produk') acts.prepend(mini('Berikan ke pengguna', async () => {
        const email = prompt('Email akun pengguna yang akan diberi "' + r.name + '":');
        if (!email) return;
        const { error } = await sb.rpc('admin_grant_product', { p_email: email.trim(), p_product: r.id });
        alert(error ? 'Gagal: ' + error.message : 'Berhasil. Isi paket sudah masuk ke akun itu.');
      }));
      row.append(cb, main, badge, acts);
      $('rows').append(row);
    });
    syncBulk();
  }

  // ===== Notifikasi kecil =====
  let toastTimer;
  function toast(text, bad) {
    const t = $('toast');
    t.textContent = text;
    t.className = 'toast' + (bad ? ' bad' : '');
    t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { t.hidden = true; }, 3500);
  }
  const friendlyDeleteError = (e) => (e.code === '23503'
    ? 'Tidak bisa dihapus karena masih dipakai (misalnya soal yang ada di tryout, atau produk yang sudah punya pesanan).'
    : 'Gagal: ' + e.message);

  // ===== Aksi massal dengan kotak centang =====
  function syncBulk() {
    const sec = SEC[current];
    $('bulk').hidden = !shownList.length;
    const all = $('bulk-all');
    all.checked = shownList.length > 0 && shownList.every((r) => selected.has(r.id));
    all.indeterminate = selected.size > 0 && !all.checked;
    $('bulk-count').textContent = selected.size ? selected.size + ' ' + sec.noun + ' dipilih' : 'Centang untuk aksi massal';
    ['bulk-pub', 'bulk-unpub', 'bulk-del'].forEach((id) => { $(id).hidden = !selected.size; });
    $('bulk-pub').textContent = sec.toggle ? sec.toggle[0] : 'Terbitkan';
    $('bulk-unpub').textContent = sec.toggle ? sec.toggle[1] : 'Tarik';
  }

  async function bulkSet(value) {
    const sec = SEC[current];
    const ids = [...selected];
    if (!ids.length) return;
    const verb = (sec.toggle ? sec.toggle[value ? 0 : 1] : (value ? 'Terbitkan' : 'Tarik')).toLowerCase();
    if (!confirm('Apakah Anda yakin ingin ' + verb + ' ' + ids.length + ' ' + sec.noun + ' ini?')) return;
    const { error } = await sb.from(sec.table).update({ [sec.flag || 'published']: value, updated_at: new Date().toISOString() }).in('id', ids);
    if (error) { toast('Gagal: ' + error.message, true); return; }
    toast(ids.length + ' ' + sec.noun + ' berhasil diperbarui.');
    load();
  }

  async function bulkDelete() {
    const sec = SEC[current];
    const ids = [...selected];
    if (!ids.length) return;
    if (!confirm('Apakah Anda yakin ingin menghapus ' + ids.length + ' ' + sec.noun + ' ini? Tindakan ini tidak bisa dibatalkan.')) return;
    const { error } = await sb.from(sec.table).delete().in('id', ids);
    if (error) { toast(friendlyDeleteError(error), true); return; }
    toast(ids.length + ' ' + sec.noun + ' berhasil dihapus.');
    load();
  }

  // ===== Keluar dari formulir dengan klik area gelap =====
  function snapshot() {
    const f = $('fields');
    const vals = [...f.querySelectorAll('input, select, textarea')].map((e) => (e.type === 'checkbox' || e.type === 'radio') ? e.checked : (e.type === 'file' ? '' : e.value));
    const rich = [...f.querySelectorAll('.rich-edit')].map((e) => e.innerHTML);
    const holders = [...f.querySelectorAll('[data-value]')].map((e) => e.dataset.value);
    return JSON.stringify([vals, rich, holders]);
  }
  const formDirty = () => snapshot() !== dlgSnap;
  function tryCloseForm() {
    if (!formDirty()) { $('dlg').close(); return; }
    if (!$('leave').open) $('leave').showModal();
  }

  function mini(label, fn, danger) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'mini' + (danger ? ' danger' : ''); b.textContent = label;
    b.addEventListener('click', fn);
    return b;
  }

  async function togglePublish(r) {
    const { error } = await sb.from(SEC[current].table).update({ [SEC[current].flag || 'published']: !r[SEC[current].flag || 'published'], updated_at: new Date().toISOString() }).eq('id', r.id);
    if (error) { alert('Gagal: ' + error.message); return; }
    load();
  }

  async function remove(r) {
    if (!confirm('Hapus "' + SEC[current].title(r) + '"? Tindakan ini tidak bisa dibatalkan.')) return;
    const { error } = await sb.from(SEC[current].table).delete().eq('id', r.id);
    if (error) { toast(friendlyDeleteError(error), true); return; }
    toast('Berhasil dihapus.');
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
    if (f.t === 'combo') {
      inp = document.createElement('input');
      inp.type = 'text'; inp.setAttribute('list', f.list); inp.autocomplete = 'off'; inp.placeholder = 'Pilih atau ketik';
      inp.value = v || '';
    } else if (f.t === 'select') {
      inp = document.createElement('select');
      const list = typeof f.opts === 'function' ? f.opts() : f.opts;
      if (f.req) inp.add(new Option('Pilih…', ''));
      if (f.optional) inp.add(new Option('— tidak ada —', ''));
      list.forEach((o) => inp.add(Array.isArray(o) ? new Option(o[1], o[0]) : new Option(o, o)));
      inp.value = v || (SEC[current].defaults[f.k] || '');
    } else if (f.t === 'textarea') {
      inp = document.createElement('textarea'); inp.rows = f.rows || 3; inp.value = v || '';
    } else {
      inp = document.createElement('input');
      inp.type = f.t === 'datetime' ? 'datetime-local' : f.t === 'number' ? 'number' : 'text';
      if (f.t === 'number') { inp.min = 1; if (f.max) inp.max = f.max; }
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
    if (current === 'soal') {
      // Formulir singkat: kode soal, soal, tingkat kesulitan. Sisanya tersembunyi di balik panah >.
      const front = ['code', 'question', 'difficulty'];
      sec.fields.filter((f) => front.includes(f.k)).forEach((f) => $('fields').append(buildField(f, row)));
      const fCode = $('f-code');
      if (fCode && !row) fCode.placeholder = 'Kosongkan untuk dibuat otomatis';
      const det = document.createElement('details');
      det.className = 'more-fields';
      det.open = !!row;
      det.append(mk('summary', '', 'Detail soal lainnya: subtes, pilihan jawaban, gambar, pembahasan'));
      const body = mk('div', 'more-body');
      sec.fields.filter((f) => !front.includes(f.k)).forEach((f) => body.append(buildField(f, row)));
      det.append(body);
      $('fields').append(det);
    } else {
      sec.fields.forEach((f) => $('fields').append(buildField(f, row)));
    }
    $('f-msg').hidden = true;
    $('f-msg').classList.remove('ok');
    $('dlg').showModal();
    dlgSnap = snapshot();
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
      else if (f.t === 'combo') {
        val = SUBTES.find((s) => s.toLowerCase() === el.value.trim().toLowerCase()) || '';
        if (!val) {
          const det = $('fields').querySelector('details.more-fields');
          if (det) det.open = true;                      // buka detail agar kolom subtes terlihat
          return { err: 'Subtes wajib dipilih: pilih dari daftar di bagian "Detail soal lainnya".' };
        }
      } else val = el.value.trim();
      if (current === 'soal' && f.k === 'code' && !val) val = 'Q' + Date.now().toString(36).toUpperCase().slice(-6);
      if (f.nullable && val === '') val = null;
      if (f.req && (val === '' || val === null) && !(current === 'soal' && f.k === 'code')) {
        if (current === 'soal') { const det = $('fields').querySelector('details.more-fields'); if (det && ['subtest'].includes(f.k)) det.open = true; }
        return { err: 'Kolom "' + f.l + '" wajib diisi.' };
      }
      out[f.k] = val;
    }
    if (current === 'tryout') {
      if (new Date(out.ends_at) <= new Date(out.starts_at)) return { err: 'Waktu selesai harus setelah waktu mulai.' };
      out.visibility = out.visibility || 'publik';
      out.link_token = (out.link_token || '').trim() || (out.visibility === 'tersembunyi' ? crypto.randomUUID().replace(/-/g, '').slice(0, 12) : null);
      if (out.visibility !== 'tersembunyi') out.link_token = out.link_token || null;
    }
    if (current === 'tryout' && out.access === 'berbayar' && (!out.season_id || !(out.token_cost >= 1))) {
      return { err: 'Tryout berbayar harus punya musim dan jumlah token minimal 1. Kalau belum ada musim, buat dulu di tab Musim.' };
    }
    if (current === 'soal' && !(out.difficulty >= 1 && out.difficulty <= 10)) return { err: 'Tingkat kesulitan harus 1 sampai 10.' };
    if (current === 'produk') {
      out.grant_tokens = out.grant_tokens || 0;
      out.sort_order = out.sort_order || 0;
      if (out.grant_tokens > 0 && !out.season_id) return { err: 'Pilih musim untuk token yang diberikan.' };
      if (out.grant_video && !out.video_until && !(out.video_days >= 1)) return { err: 'Isi lama akses video (hari) atau tanggal berakhirnya.' };
      if (!out.grant_video) { out.video_days = null; out.video_until = null; }
      if (out.grant_tokens === 0 && !out.grant_video) return { err: 'Paket harus memberi token atau akses video.' };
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
    $('builder').showModal();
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
      : 'Mode urutan: nomor dan tombol ↑ ↓ tampil di tiap soal untuk mengubah urutannya.'));
    box.append(tb);

    if (!secs.length) box.append(mk('p', 'hint', 'Belum ada subtes. Klik "+ Tambah subtes".'));
    secs.forEach((s) => box.append(sectionCard(s, byTq[s.id] || [])));
  }

  function questionDetail(q) {
    const d = mk('div', 'b-qdetail');
    d.append(mk('p', 'hint', [q.subtest, q.topic, q.subtopic, QTYPE[q.qtype] || 'pilihan ganda',
      'Tingkat ' + q.difficulty + '/10 (' + Scoring.bandLabel(q.difficulty) + ')'].filter(Boolean).join(' · ')));
    d.append(mathInto(mk('p', 'b-qtext'), q.question || '(soal kosong)'));
    if (q.image_url) d.append(window.MathFmt ? MathFmt.imagePanel(q.image_url, 'Gambar soal') : mk('p', 'hint', 'Ada gambar.'));
    if (q.qtype === 'isian') {
      d.append(mk('p', '', 'Jawaban benar: ' + ((q.answer_keys || []).join(' atau ') || '-')));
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

    const move = async (from, to) => {
      if (to < 0 || to >= rows.length) return;
      const arr = rows.slice();
      [arr[from], arr[to]] = [arr[to], arr[from]];
      const jobs = arr.map((r, k) => (Number(r.position) === k + 1 ? null
        : sb.from('tryout_questions').update({ position: k + 1 }).eq('section_id', s.id).eq('question_id', r.questions.id))).filter(Boolean);
      const res = await Promise.all(jobs);
      const bad = res.find((x) => x && x.error);
      if (bad) { alert('Gagal mengubah urutan: ' + bad.error.message); return; }
      renderBuilder();
    };

    const list = mk('ol', 'b-qlist');
    rows.forEach((r, i) => {
      const q = r.questions;
      const li = mk('li', 'b-q');
      const line = mk('div', 'b-qline');
      const key = s.id + ':' + q.id;

      if (checkMode) {
        const c = document.createElement('input');
        c.type = 'checkbox'; c.className = 'row-cb'; c.checked = sel.has(q.id);
        c.setAttribute('aria-label', 'Centang soal ' + (q.code || ''));
        c.addEventListener('change', () => { if (c.checked) sel.add(q.id); else sel.delete(q.id); paintBulk(); });
        line.append(c);
      } else {
        line.append(mk('span', 'b-qnum', String(i + 1)));
        const up = mk('button', 'mini b-move', '↑'); up.type = 'button'; up.title = 'Naikkan urutan'; up.setAttribute('aria-label', 'Naikkan urutan soal ' + (i + 1)); up.disabled = i === 0;
        const down = mk('button', 'mini b-move', '↓'); down.type = 'button'; down.title = 'Turunkan urutan'; down.setAttribute('aria-label', 'Turunkan urutan soal ' + (i + 1)); down.disabled = i === rows.length - 1;
        up.addEventListener('click', () => move(i, i - 1));
        down.addEventListener('click', () => move(i, i + 1));
        line.append(up, down);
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
    d.append(table, mk('p', 'hint', 'Hijau: sesuai target. Kuning: masih kurang. Merah: melebihi target. Skor tiap subtes selalu 1000 dan dibagi menurut jumlah soal serta tingkat kesulitannya: soal susah bernilai lebih besar dari sedang, dan sedang lebih besar dari mudah. Jumlah soal lebih sedikit membuat poin tiap soal menyesuaikan.'));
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

  // ===== Akses siswa: tryout di akun siswa + verifikasi link =====
  let aksesStudent = null, aksesTryouts = [];
  async function renderAkses() {
    const box = $('rows'); box.textContent = '';
    $('count').textContent = 'Akses tryout siswa';
    const pendingBox = mk('div', 'ak-block');
    pendingBox.append(mk('h3', '', 'Permintaan lewat link (menunggu verifikasi)'));
    const pList = mk('div', 'ak-list'); pList.textContent = 'Memuat…'; pendingBox.append(pList); box.append(pendingBox);
    const studBox = mk('div', 'ak-block');
    studBox.append(mk('h3', '', 'Akses tryout per siswa'));
    const bar = mk('div', 'admin-bar');
    const inp = document.createElement('input'); inp.type = 'search'; inp.className = 'search'; inp.placeholder = 'Cari email atau nama siswa…';
    const btn = mk('button', 'btn btn-solid', 'Cari'); btn.type = 'button';
    bar.append(inp, btn); studBox.append(bar);
    const resBox = mk('div', 'ak-res'), detail = mk('div', 'ak-detail');
    studBox.append(resBox, detail); box.append(studBox);

    const loadPending = async () => {
      const { data, error } = await sb.rpc('admin_list_tryout_access', { p_user: null });
      pList.textContent = '';
      if (error) { pList.append(mk('p', 'auth-msg', 'Gagal memuat: ' + error.message)); return; }
      const rowsP = (data || []).filter((x) => x.status === 'menunggu');
      if (!rowsP.length) { pList.append(mk('p', 'hint', 'Belum ada permintaan link yang menunggu verifikasi.')); return; }
      rowsP.forEach((a) => {
        const row = mk('div', 'row');
        const main = mk('div', 'row-main');
        main.append(mk('strong', '', a.email + ' — ' + a.title), mk('span', '', 'Lewat link · ' + fmtDate(a.created_at)));
        const acts = mk('div', 'row-actions');
        acts.append(
          mini('Verifikasi & terima', async () => {
            const { error: e1 } = await sb.rpc('admin_review_tryout_access', { p_user: a.user_id, p_tryout: a.tryout_id, p_status: 'aktif' });
            if (e1) { toast('Gagal: ' + e1.message, true); return; }
            toast('Akses ' + a.email + ' diverifikasi.'); loadPending(); if (aksesStudent && aksesStudent.id === a.user_id) showStudent(aksesStudent);
          }),
          mini('Tolak & hapus akses', async () => {
            if (!confirm('Tolak dan hapus akses "' + a.title + '" dari ' + a.email + '?')) return;
            const { error: e2 } = await sb.rpc('admin_revoke_tryout_access', { p_user: a.user_id, p_tryout: a.tryout_id });
            if (e2) { toast('Gagal: ' + e2.message, true); return; }
            toast('Akses dihapus.'); loadPending(); if (aksesStudent && aksesStudent.id === a.user_id) showStudent(aksesStudent);
          }, true)
        );
        row.append(main, acts); pList.append(row);
      });
    };

    const showStudent = async (st) => {
      aksesStudent = st;
      detail.textContent = '';
      detail.append(mk('strong', '', (st.name ? st.name + ' · ' : '') + st.email));
      const { data, error } = await sb.rpc('admin_list_tryout_access', { p_user: st.id });
      if (error) { detail.append(mk('p', 'auth-msg', 'Gagal memuat akses: ' + error.message)); return; }
      const list = mk('div', 'ak-list');
      (data || []).forEach((a) => {
        const row = mk('div', 'row');
        const main = mk('div', 'row-main');
        const badge = mk('span', 'badge ' + (a.status === 'aktif' ? 'on' : a.status === 'ditolak' ? 'off' : 'low'), a.status);
        main.append(mk('strong', '', a.title), mk('span', '', [a.source === 'tahunan' ? 'gratis tahunan ' + (a.tahun || '') : a.source === 'link' ? 'lewat link' : 'dari admin', 'sejak ' + fmtDate(a.created_at)].join(' · ')));
        const acts = mk('div', 'row-actions');
        if (a.status === 'menunggu') acts.append(mini('Verifikasi', async () => {
          const { error: e } = await sb.rpc('admin_review_tryout_access', { p_user: st.id, p_tryout: a.tryout_id, p_status: 'aktif' });
          if (e) { toast('Gagal: ' + e.message, true); return; }
          showStudent(st); loadPending();
        }));
        acts.append(mini('Hapus akses', async () => {
          if (!confirm('Hapus akses "' + a.title + '" dari ' + st.email + '?')) return;
          const { error: e } = await sb.rpc('admin_revoke_tryout_access', { p_user: st.id, p_tryout: a.tryout_id });
          if (e) { toast('Gagal: ' + e.message, true); return; }
          toast('Akses dihapus.'); showStudent(st); loadPending();
        }, true));
        row.append(main, badge, acts); list.append(row);
      });
      if (!(data || []).length) list.append(mk('p', 'hint', 'Siswa ini belum punya akses tryout.'));
      detail.append(list);

      if (!aksesTryouts.length) {
        const tr = await sb.from('tryouts').select('id, title').order('created_at', { ascending: false });
        aksesTryouts = tr.data || [];
      }
      const addBar = mk('div', 'ak-add');
      const sel = document.createElement('select');
      sel.add(new Option('Pilih tryout…', ''));
      aksesTryouts.forEach((t) => sel.add(new Option(t.title, t.id)));
      const src = document.createElement('select');
      [['admin', 'Dari admin'], ['tahunan', 'Gratis tahunan'], ['link', 'Lewat link']].forEach(([v, l]) => src.add(new Option(l, v)));
      const addBtn = mk('button', 'btn btn-solid', '+ Tambah tryout ke akun'); addBtn.type = 'button';
      addBtn.addEventListener('click', async () => {
        if (!sel.value) { toast('Pilih tryout dulu.', true); return; }
        const { error } = await sb.rpc('admin_grant_tryout_access', { p_user: st.id, p_tryout: sel.value, p_source: src.value });
        if (error) { toast('Gagal: ' + error.message, true); return; }
        toast('Tryout ditambahkan ke akun ' + st.email + '.'); showStudent(st); loadPending();
      });
      addBar.append(sel, src, addBtn); detail.append(addBar);
    };

    const search = async () => {
      resBox.textContent = 'Mencari…';
      const { data, error } = await sb.rpc('admin_list_students', { p_search: inp.value.trim() });
      resBox.textContent = '';
      if (error) { resBox.append(mk('p', 'auth-msg', 'Gagal mencari siswa: ' + error.message)); return; }
      if (!(data || []).length) { resBox.append(mk('p', 'hint', 'Tidak ada siswa yang cocok.')); return; }
      (data || []).slice(0, 20).forEach((st) => resBox.append(mini((st.name ? st.name + ' · ' : '') + st.email, () => showStudent(st))));
    };
    btn.addEventListener('click', search);
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') search(); });
    await loadPending();
  }

  // ===== Impor soal dari CSV =====
  let impRows = [], impChanges = [];

  function impReport(html) { $('imp-report').textContent = ''; $('imp-report').append(html); }

  // Peta soal yang sudah ada: kunci = teks soal, isi = daftar baris (id + isi) untuk mendeteksi perubahan.
  async function existingQuestionMap() {
    const map = new Map();
    for (let from = 0; ; from += 1000) {
      const { data, error } = await sb.from('questions')
        .select('id, question, difficulty, qtype, options, answer, answer_keys, explanation').range(from, from + 999);
      if (error) throw error;
      data.forEach((r) => {
        const k = CsvImport.dedupKey(r.question);
        if (!map.has(k)) map.set(k, []);
        map.get(k).push(r);
      });
      if (data.length < 1000) break;
    }
    return map;
  }

  async function readImportFile(file) {
    impRows = []; impChanges = [];
    $('imp-go').disabled = true;
    if (!file) { impReport(mk('p', 'hint', '')); return; }
    impReport(mk('p', 'hint', 'Memeriksa file…'));
    try {
      const built = CsvImport.build(CsvImport.parseCSV(await file.text()));
      if (built.error) { impReport(mk('p', 'auth-msg', built.error)); return; }
      const have = await existingQuestionMap();
      const usedRows = new Set();
      const seenNew = new Set();
      const dupes = [];
      built.valid.forEach((v) => {
        const list = have.get(v.key) || [];
        const content = CsvImport.contentKey(v.row);
        // sudah ada dan isinya persis sama -> lewati
        if (list.some((r) => CsvImport.contentKey(r) === content)) { dupes.push(v.line); return; }
        // teks soal sama tetapi ada isi yang berubah (mis. kunci jawaban) -> perbarui soal lama
        const target = list.find((r) => !usedRows.has(r.id));
        if (target) {
          usedRows.add(target.id);
          impChanges.push({ v, id: target.id, changes: CsvImport.diffRow(target, v.row) });
          return;
        }
        // soal baru; baris kembar di dalam file yang sama dilewati
        if (seenNew.has(v.key + content)) { dupes.push(v.line); return; }
        seenNew.add(v.key + content);
        impRows.push(v);
      });
      const box = mk('div');
      box.append(mk('p', '', impRows.length + ' soal baru siap diimpor, ' + impChanges.length + ' soal lama akan diperbarui, ' + built.errors.length + ' baris bermasalah, ' + dupes.length + ' soal tidak berubah (dilewati).'));
      if (impRows.length) {
        const det = mk('details', 'imp-det');
        det.append(mk('summary', '', 'Lihat daftar soal baru yang akan diimpor'));
        const ul = mk('ul', 'imp-list');
        impRows.forEach((v) => ul.append(mk('li', '', 'Baris ' + v.line + ' (' + v.row.subtest + '): ' + v.row.question.replace(/\s+/g, ' ').slice(0, 70))));
        det.append(ul);
        box.append(det);
      }
      if (impChanges.length) {
        const det = mk('details', 'imp-det'); det.open = true;
        det.append(mk('summary', '', 'Lihat soal lama yang akan diperbarui (' + impChanges.length + ')'));
        const ul = mk('ul', 'imp-list');
        impChanges.forEach((c) => ul.append(mk('li', '', 'Baris ' + c.v.line + ': ' + c.v.row.question.replace(/\s+/g, ' ').slice(0, 60) + ' → berubah: ' + (c.changes.join(', ') || 'isi soal'))));
        det.append(ul);
        box.append(det);
      }
      if (dupes.length) box.append(mk('p', 'hint', 'Tidak ada perubahan (soal sama persis) di baris: ' + dupes.slice(0, 30).join(', ') + (dupes.length > 30 ? ', ...' : '')));
      if (built.errors.length) {
        const ul = mk('ul', 'imp-errors');
        built.errors.slice(0, 40).forEach((e) => ul.append(mk('li', '', 'Baris ' + e.line + ': ' + e.message)));
        if (built.errors.length > 40) ul.append(mk('li', '', '... dan ' + (built.errors.length - 40) + ' baris lain.'));
        box.append(mk('p', 'auth-msg', 'Baris bermasalah tidak akan diimpor. Perbaiki di Excel lalu impor ulang.'), ul);
      }
      impReport(box);
      $('imp-go').disabled = impRows.length + impChanges.length === 0;
      $('imp-go').textContent = 'Impor ' + impRows.length + ' soal' + (impChanges.length ? ' + perbarui ' + impChanges.length + ' soal' : '');
    } catch (e) {
      impReport(mk('p', 'auth-msg', 'Gagal membaca file: ' + (e.message || 'coba lagi')));
    }
  }

  async function runImport() {
    if (!impRows.length && !impChanges.length) return;
    $('imp-go').disabled = true;
    const bank = $('imp-bank').checked, published = $('imp-pub').checked;
    let done = 0, updated = 0;
    // 1) Perbarui soal lama yang isinya berubah (mis. kunci jawaban diganti). Bank/published lama tidak diubah.
    for (let i = 0; i < impChanges.length; i += 10) {
      const chunk = impChanges.slice(i, i + 10);
      impReport(mk('p', 'hint', 'Memperbarui soal lama ' + Math.min(i + 10, impChanges.length) + ' dari ' + impChanges.length + '…'));
      const res = await Promise.all(chunk.map((c) => sb.from('questions').update({
        subtest: c.v.row.subtest, topic: c.v.row.topic, subtopic: c.v.row.subtopic, difficulty: c.v.row.difficulty,
        qtype: c.v.row.qtype, question: c.v.row.question, options: c.v.row.options, answer: c.v.row.answer,
        answer_keys: c.v.row.answer_keys, explanation: c.v.row.explanation, updated_at: new Date().toISOString()
      }).eq('id', c.id)));
      const bad = res.find((r) => r.error);
      if (bad) {
        impReport(mk('p', 'auth-msg', updated + ' soal lama berhasil diperbarui, lalu gagal: ' + bad.error.message));
        load(); return;
      }
      updated += chunk.length;
    }
    // 2) Tambahkan soal baru.
    const payload = impRows.map((v) => ({ ...v.row, bank, published }));
    for (let i = 0; i < payload.length; i += 100) {
      const batch = payload.slice(i, i + 100);
      impReport(mk('p', 'hint', 'Mengimpor ' + Math.min(i + 100, payload.length) + ' dari ' + payload.length + '…'));
      const { error } = await sb.from('questions').insert(batch);
      if (error) {
        impReport(mk('p', 'auth-msg', done + ' soal baru berhasil masuk (' + updated + ' soal lama diperbarui), lalu gagal pada soal ke-' + (i + 1) + ' dan seterusnya: ' + error.message + '. Jangan impor ulang seluruh file; cukup impor lagi, soal yang sudah masuk akan dilewati.'));
        load();
        return;
      }
      done += batch.length;
    }
    impRows = []; impChanges = [];
    $('imp-file').value = '';
    $('imp-go').textContent = 'Impor';
    impReport(mk('p', 'auth-msg ok', done + ' soal baru berhasil diimpor' + (updated ? ', ' + updated + ' soal lama berhasil diperbarui' : '') + (done && published ? ' dan sudah diterbitkan.' : done ? ' sebagai draf.' : '.')));
    load();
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
    if (current === 'musim') await loadSeasons();
    load();
  });
  $('f-cancel').addEventListener('click', () => tryCloseForm());
  $('dlg').addEventListener('click', (e) => { if (e.target === $('dlg')) tryCloseForm(); });          // klik area gelap
  $('dlg').addEventListener('cancel', (e) => { if (formDirty()) { e.preventDefault(); tryCloseForm(); } }); // tombol Esc
  $('leave').addEventListener('click', (e) => { if (e.target === $('leave')) $('leave').close(); });
  $('leave-back').addEventListener('click', () => $('leave').close());
  $('leave-discard').addEventListener('click', () => { $('leave').close(); $('dlg').close(); });
  $('leave-save').addEventListener('click', () => { $('leave').close(); $('f').requestSubmit(); });
  $('bulk-all').addEventListener('change', (e) => {
    shownList.forEach((r) => { if (e.target.checked) selected.add(r.id); else selected.delete(r.id); });
    renderRows();
  });
  $('bulk-pub').addEventListener('click', () => bulkSet(true));
  $('bulk-unpub').addEventListener('click', () => bulkSet(false));
  $('bulk-del').addEventListener('click', bulkDelete);
  const closeBuilder = () => {
    if (pickSel.size && !confirm('Ada ' + pickSel.size + ' soal yang dicentang tapi belum ditambahkan. Tutup tanpa menambahkannya?')) return;
    pickSel.clear();
    $('builder').close();
  };
  $('builder').addEventListener('click', (e) => { if (e.target === $('builder')) closeBuilder(); });
  $('imp').addEventListener('click', (e) => {
    if (e.target !== $('imp')) return;
    if (impRows.length && !confirm('Impor belum dijalankan. Tutup tanpa mengimpor?')) return;
    $('imp').close();
  });
  $('btn-add').addEventListener('click', () => openForm(null));
  $('btn-import').addEventListener('click', () => { impRows = []; impChanges = []; $('imp-file').value = ''; $('imp-go').disabled = true; $('imp-go').textContent = 'Impor'; impReport(mk('p', 'hint', '')); $('imp').showModal(); });
  $('imp-close').addEventListener('click', () => $('imp').close());
  $('imp-file').addEventListener('change', () => readImportFile($('imp-file').files[0]));
  $('imp-go').addEventListener('click', runImport);
  $('imp-template').addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([CsvImport.templateCSV()], { type: 'text/csv;charset=utf-8' }));
    const l = document.createElement('a'); l.href = url; l.download = 'template-soal-learnin.csv'; l.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  $('b-add-sec').addEventListener('click', addSection);
  $('builder-close').addEventListener('click', closeBuilder);
  $('q').addEventListener('input', renderRows);
  $('q-diff').addEventListener('change', renderRows);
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
