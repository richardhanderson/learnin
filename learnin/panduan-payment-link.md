# Panduan Payment Link Midtrans untuk Learnin

Pakai ini selama akun Midtrans belum terverifikasi penuh atau sebelum Snap + webhook dipasang.
Tombol **Beli** di `paket.html` membuka link pembayaran Midtrans di tab baru.
Setelah pembeli membayar, admin mengaktifkan akses secara manual.

## 1. Siapkan di dashboard Midtrans

1. Masuk ke `https://dashboard.midtrans.com` dengan akun Learnin.
2. Di kiri atas, pilih **Environment: Production**.
3. Buka menu **Payment Link** → tombol **Create**.
4. Isi nama item **persis sama** dengan nama paket di halaman Paket Learnin (contoh: `Paket 1 Bulan`).
5. Isi harga sesuai harga yang tampil di halaman Paket (kalau sedang diskon, isi harga diskon).
6. Di **Settings** (opsional tapi disarankan):
   - Aktifkan data pembeli (nama dan email) agar email pembeli ikut terlihat di notifikasi.
   - Atur masa berlaku link (misalnya 1 hari).
   - Atur batas pemakaian link bila perlu.
7. Klik **Create**, lalu salin URL link (bentuknya `https://app.midtrans.com/payment-links/xxxxx`).
8. Ulangi untuk setiap paket yang dijual.

## 2. Tempel link ke website

1. Buka `app/learnin/site-config.js`.
2. Isi bagian `paymentLinks`:

```js
paymentLinks: {
  'Paket 1 Bulan': 'https://app.midtrans.com/payment-links/xxxxx'
}
```

- Kunci = nama paket persis seperti di halaman Paket (huruf besar/kecil tidak penting).
- Bila paket sedang diskon, tambah kunci `'Nama Paket#diskon'` dengan link bernominal harga diskon:

```js
paymentLinks: {
  'Paket 1 Bulan': 'https://app.midtrans.com/payment-links/xxxxx',
  'Paket 1 Bulan#diskon': 'https://app.midtrans.com/payment-links/yyyyy'
}
```

3. Bungkus ulang zip dan unggah ke hosting. Lalu tekan Ctrl+Shift+R di browser.

## 3. Saat ada pembeli

1. Pembeli masuk/daftar di Learnin, lalu klik **Beli** pada paket.
2. Pembeli membayar di halaman Midtrans dan mengisi email akun Learnin-nya.
3. Kamu menerima notifikasi pembayaran (email dan menu **Transaction** di dashboard).
4. Buka panel admin Learnin → menu pengguna → cari email pembeli → tombol **Berikan ke pengguna** → pilih paket yang sama. Token atau akses video langsung masuk ke akun pembeli.

## 4. Setelah akun Midtrans terverifikasi

Payment Link tetap bisa dipakai. Bila nanti integrasi otomatis (Snap + webhook) dipasang, `window.startCheckout` akan dipakai lebih dulu daripada link manual.
