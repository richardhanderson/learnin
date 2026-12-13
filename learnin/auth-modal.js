// Pop-up Masuk/Daftar. Dipakai di semua halaman.
// Cara pakai di HTML:
//   data-locked="Tryout"  -> menu yang butuh akun (klik = pop-up muncul)
//   data-auth="masuk"     -> tombol Masuk   |   data-auth="daftar" -> tombol Daftar
(function () {
  const dlg = document.createElement('dialog');
  dlg.className = 'auth-dialog';
  dlg.setAttribute('aria-labelledby', 'auth-title');
  dlg.innerHTML = `
    <div class="auth-grid">
      <aside class="auth-side">
        <h3>Dengan akun Learnin, belajarmu jadi lebih lengkap</h3>
        <ul>
          <li>Ikut tryout dan lihat perkembangan skormu</li>
          <li>Simpan soal dan materi untuk dipelajari nanti</li>
          <li>Catatan dengan topik, pencarian, dan format lengkap, tersimpan permanen</li>
        </ul>
      </aside>
      <div class="auth-main">
        <button type="button" class="auth-close" aria-label="Tutup">&times;</button>
        <img class="auth-logo" src="assets/logo.png" alt="Learnin">
        <h2 id="auth-title"></h2>
        <p id="auth-sub"></p>

        <div class="auth-tabs" role="group" aria-label="Pilih masuk atau daftar">
          <button type="button" data-tab="masuk">Masuk</button>
          <button type="button" data-tab="daftar">Daftar</button>
        </div>

        <form id="form-masuk" class="auth-form">
          <label>Email<input type="email" required autocomplete="email" placeholder="nama@email.com"></label>
          <label>Kata sandi<input type="password" required autocomplete="current-password" placeholder="Kata sandimu"></label>
          <p class="auth-msg" role="alert" hidden></p>
          <button type="submit" class="btn btn-solid btn-lg block">Masuk</button>
        </form>

        <form id="form-daftar" class="auth-form" hidden>
          <label>Nama<input type="text" required autocomplete="name" placeholder="Nama panggilanmu"></label>
          <label>Email<input type="email" required autocomplete="email" placeholder="nama@email.com"></label>
          <label>Kata sandi<input type="password" required minlength="6" autocomplete="new-password" placeholder="Minimal 6 karakter"></label>
          <p class="auth-msg" role="alert" hidden></p>
          <p class="auth-terms">Dengan mendaftar, kamu menyetujui <a href="syarat.html" target="_blank" rel="noopener">Syarat dan Ketentuan</a> dan <a href="privasi.html" target="_blank" rel="noopener">Kebijakan Privasi</a>.</p>
          <button type="submit" class="btn btn-solid btn-lg block">Buat akun</button>
        </form>

        <button type="button" class="auth-skip">Nanti saja, lanjut tanpa masuk</button>
      </div>
    </div>`;
  document.body.append(dlg);

  const title = dlg.querySelector('#auth-title');
  const sub = dlg.querySelector('#auth-sub');
  const tabs = dlg.querySelectorAll('[data-tab]');
  const forms = { masuk: dlg.querySelector('#form-masuk'), daftar: dlg.querySelector('#form-daftar') };

  function show(tab, feature) {
    tabs.forEach((t) => t.setAttribute('aria-pressed', String(t.dataset.tab === tab)));
    forms.masuk.hidden = tab !== 'masuk';
    forms.daftar.hidden = tab !== 'daftar';

    if (feature) {
      title.textContent = 'Masuk untuk membuka ' + feature;
      sub.textContent = 'Cukup masuk agar progres, soal tersimpan, dan catatanmu aman dan bisa dibuka lagi kapan saja.';
    } else if (tab === 'daftar') {
      title.textContent = 'Buat akun Learnin';
      sub.textContent = 'Cukup email dan kata sandi, lalu semua fitur bisa kamu pakai.';
    } else {
      title.textContent = 'Masuk ke Learnin';
      sub.textContent = 'Lanjutkan belajarmu dan simpan semua progresmu.';
    }
  }

  function open(tab, feature) {
    show(tab, feature);
    if (!dlg.open) dlg.showModal();
  }

  // ===== Gelembung kecil untuk fitur yang butuh akun =====
  let pop = null;
  function hidePop() { if (pop) { pop.remove(); pop = null; } }
  function popBtn(label, cls, fn) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = cls; b.textContent = label;
    b.addEventListener('click', fn);
    return b;
  }
  function showPop(target, feature) {
    hidePop();
    pop = document.createElement('div');
    pop.className = 'auth-pop';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'Perlu masuk');
    const p = document.createElement('p');
    p.textContent = 'Masuk dulu untuk membuka ' + feature + '.';
    const row = document.createElement('div');
    row.className = 'auth-pop-actions';
    const go = popBtn('Masuk', 'btn btn-solid', () => { hidePop(); open('masuk', feature); });
    row.append(go, popBtn('Daftar', 'btn btn-ghost', () => { hidePop(); open('daftar'); }));
    pop.append(p, row);
    document.body.append(pop);
    const r = target.getBoundingClientRect();
    const w = pop.offsetWidth, h = pop.offsetHeight;
    pop.style.left = Math.min(Math.max(8, r.left), window.innerWidth - w - 8) + 'px';
    let top = r.bottom + 8;
    if (top + h > window.innerHeight - 8) top = Math.max(8, r.top - h - 8);
    pop.style.top = top + 'px';
    go.focus({ preventScroll: true });
  }
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') hidePop(); });
  window.addEventListener('scroll', hidePop, { passive: true });

  // Klik pada menu terkunci atau tombol Masuk/Daftar
  document.addEventListener('click', (e) => {
    const locked = e.target.closest('[data-locked]');
    const auth = e.target.closest('[data-auth]');
    if (!e.target.closest('.auth-pop')) hidePop();
    if (locked && !document.body.classList.contains('is-auth')) {
      const href = locked.getAttribute('href');
      if (href && href !== '#') return;          // pindah halaman: halaman itu sendiri yang mengajak masuk
      e.preventDefault();
      showPop(locked, locked.dataset.locked);    // gelembung kecil dulu, pop-up penuh hanya kalau dipilih
    } else if (auth && !locked) { e.preventDefault(); open(auth.dataset.auth); }
  });

  tabs.forEach((t) => t.addEventListener('click', () => show(t.dataset.tab)));
  dlg.querySelector('.auth-close').addEventListener('click', () => dlg.close());
  dlg.querySelector('.auth-skip').addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); }); // klik area gelap

  // ====== Supabase: masuk, daftar, keluar ======
  function message(form, text, ok, action) {
    const el = form.querySelector('.auth-msg');
    el.textContent = text;
    if (action) {
      el.append(' ');
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'auth-link';
      b.textContent = action.label;
      b.addEventListener('click', action.fn);
      el.append(b);
    }
    el.hidden = !text;
    el.className = 'auth-msg' + (ok ? ' ok' : '');
  }

  function friendlyError(err) {
    const m = (err.message || '').toLowerCase();
    if (m.includes('invalid login')) return 'Email atau kata sandi salah.';
    if (m.includes('not confirmed')) return 'Email belum dikonfirmasi. Cek kotak masuk emailmu.';
    if (m.includes('already registered')) return 'Email ini sudah terdaftar. Coba masuk.';
    if (m.includes('password')) return 'Kata sandi terlalu lemah. Gunakan minimal 6 karakter.';
    if (m.includes('rate limit')) return 'Terlalu banyak percobaan. Coba lagi beberapa menit lagi.';
    return 'Terjadi kendala. Coba lagi sebentar.';
  }

  async function handleSubmit(e, kind) {
    e.preventDefault();
    const form = e.currentTarget;
    const btn = form.querySelector('button[type="submit"]');
    message(form, '');
    if (!window.sb) { message(form, 'Supabase belum diatur. Isi dulu supabase-client.js.'); return; }

    const inputs = form.querySelectorAll('input');
    btn.disabled = true;
    try {
      let result;
      if (kind === 'masuk') {
        result = await sb.auth.signInWithPassword({ email: inputs[0].value.trim(), password: inputs[1].value });
      } else {
        result = await sb.auth.signUp({
          email: inputs[1].value.trim(),
          password: inputs[2].value,
          options: { data: { name: inputs[0].value.trim() } }
        });
      }
      if (result.error) {
        if (kind === 'masuk' && /invalid login/i.test(result.error.message || '')) {
          message(form, 'Email atau kata sandi salah. Belum punya akun?', false,
            { label: 'Daftar sekarang', fn: () => { message(form, ''); show('daftar'); } });
        } else {
          message(form, friendlyError(result.error));
        }
        return;
      }

      if (kind === 'daftar' && !result.data.session) {
        message(form, 'Akun dibuat. Cek emailmu untuk konfirmasi, lalu masuk.', true);
      } else {
        form.reset();
        dlg.close();
      }
    } catch {
      message(form, 'Tidak bisa terhubung. Periksa koneksi internetmu.');
    } finally {
      btn.disabled = false;
    }
  }
  forms.masuk.addEventListener('submit', (e) => handleSubmit(e, 'masuk'));
  forms.daftar.addEventListener('submit', (e) => handleSubmit(e, 'daftar'));

  // ====== Ubah tampilan sesuai status login ======
  const authBoxes = [...document.querySelectorAll('.auth, .side-auth')];
  authBoxes.forEach((box) => { box.dataset.guest = box.innerHTML; });

  function applySession(session) {
    const user = session && session.user;
    document.body.classList.toggle('is-auth', !!user);
    authBoxes.forEach((box) => {
      if (!user) { box.innerHTML = box.dataset.guest; return; }
      box.textContent = '';
      const name = document.createElement('span');
      name.className = 'user-name';
      name.textContent = (user.user_metadata && user.user_metadata.name) || user.email;
      const out = document.createElement('button');
      out.type = 'button';
      out.className = 'btn btn-ghost';
      out.textContent = 'Keluar';
      out.addEventListener('click', () => sb.auth.signOut());
      box.append(name, out);
    });
  }

  if (window.sb) {
    sb.auth.onAuthStateChange((_event, session) => applySession(session));
  }
})();
