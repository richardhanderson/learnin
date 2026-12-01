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
          <button type="submit" class="btn btn-solid btn-lg block">Masuk</button>
        </form>

        <form id="form-daftar" class="auth-form" hidden>
          <label>Nama<input type="text" required autocomplete="name" placeholder="Nama panggilanmu"></label>
          <label>Email<input type="email" required autocomplete="email" placeholder="nama@email.com"></label>
          <label>Kata sandi<input type="password" required minlength="6" autocomplete="new-password" placeholder="Minimal 6 karakter"></label>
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

  // Klik pada menu terkunci atau tombol Masuk/Daftar
  document.addEventListener('click', (e) => {
    const locked = e.target.closest('[data-locked]');
    const auth = e.target.closest('[data-auth]');
    if (locked) { e.preventDefault(); open('masuk', locked.dataset.locked); }
    else if (auth) { e.preventDefault(); open(auth.dataset.auth); }
  });

  tabs.forEach((t) => t.addEventListener('click', () => show(t.dataset.tab)));
  dlg.querySelector('.auth-close').addEventListener('click', () => dlg.close());
  dlg.querySelector('.auth-skip').addEventListener('click', () => dlg.close());
  dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); }); // klik area gelap

  // Tahap ini masih tampilan saja: form belum tersambung ke Supabase.
  Object.values(forms).forEach((f) => f.addEventListener('submit', (e) => e.preventDefault()));
})();
