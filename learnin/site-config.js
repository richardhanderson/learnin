// Isi data usahamu DI SINI SAJA. Halaman Syarat, Privasi, Pengembalian Dana, dan Kontak
// otomatis memakai nilai ini. Bagian yang masih kosong tampil dengan latar kuning di halaman.
window.SITE = {
  operator: 'Learnin.id',      // nama pemilik atau badan usaha, mis. "Budi Santoso" atau "CV Contoh Belajar"
  email: 'learninutbk@gmail.com',         // email layanan pelanggan
  whatsapp: '085526000800',      // opsional, mis. "0812-3456-7890" (biarkan kosong bila tidak ada)
  address: 'JL DR SOEPARNO NO. 123',       // alamat usaha / domisili
  hours: 'Senin sampai Jumat, pukul 09.00 sampai 17.00 WIB',
  responseDays: '3', // balasan paling lambat (hari kerja)
  refundDays: '7',   // batas waktu permintaan pengembalian untuk salah beli (hari)
  updated: '15 Desember 2026',       // tanggal terakhir halaman legal diperbarui, mis. "1 Januari 2027"

  // Link pembayaran Midtrans (menu Payment Link di dashboard Midtrans, environment Production).
  // Kunci = nama paket PERSIS seperti di halaman Paket dan Harga (huruf besar/kecil tidak penting).
  // Bila paket sedang diskon, boleh tambah kunci "Nama Paket#diskon" dengan nominal harga diskon.
  // Contoh:
  // paymentLinks: {
  //   'Paket 1 Bulan': 'https://app.midtrans.com/payment-links/xxxxx',
  //   'Paket 1 Bulan#diskon': 'https://app.midtrans.com/payment-links/yyyyy'
  // }
  paymentLinks: {},

  // Pembayaran Midtrans Snap (otomatis). Isi clientKey dari dashboard Midtrans:
  // Settings -> Access Keys -> Client Keys. production: false = Sandbox, true = Production.
  // Bila clientKey kosong, tombol Beli memakai paymentLinks di atas.
  midtrans: {
    clientKey: 'Mid-client-Qbwi4mcPDTKIYac4',
    production: true
  }
};
(function () {
  function fill() {
    document.querySelectorAll('[data-site]').forEach(function (n) {
      var key = n.getAttribute('data-site');
      var v = window.SITE[key];
      if (v) { n.textContent = v; n.classList.remove('todo'); }
      else if (n.hasAttribute('data-optional')) { var p = n.closest('[data-optional-block]'); if (p) p.hidden = true; }
      else { n.textContent = '[isi ' + key + ' di site-config.js]'; n.classList.add('todo'); }
    });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fill); else fill();
})();
