# Panduan Pasang Pembayaran Midtrans Snap (otomatis)

Setelah selesai, tombol **Beli** di halaman Paket membuka jendela bayar Snap.
Setelah pembeli membayar, Midtrans memanggil webhook, lalu token atau akses video masuk otomatis.

Mulai dari **Sandbox** dulu, baru pindah ke **Production** setelah lolos uji.

## Kunci Midtrans diletakkan di mana?

| Kunci | Letak | Nama |
|---|---|---|
| Server Key | Supabase → Edge Functions → **Secrets** | `MIDTRANS_SERVER_KEY` |
| Client Key | `site-config.js` → `SITE.midtrans.clientKey` | (memang publik) |
| Signature Key / Webhook | Tidak perlu disalin ke mana-mana | Midtrans mengirim tanda tangan `signature_key` di setiap notifikasi; webhook memeriksanya otomatis memakai Server Key |

Kunci Sandbox dan Production berbeda. Jangan campur.

## 1. Ambil kunci (Sandbox)

1. Dashboard Midtrans → kiri atas pilih **Environment: Sandbox**.
2. **Settings → Access Keys** (atau menu Access Keys):
   - Tab **Client Keys**: salin Client Key.
   - Tab **Server Keys**: klik **Generate server key** bila belum ada. Beri izin **Snap Checkout = Write** (opsional **Core API = Read**), lalu Generate dan salin.
3. Jangan menempel kunci di chat.

## 2. Isi Secrets di Supabase

Buka Supabase → **Edge Functions → Secrets**, tambah:

- `MIDTRANS_SERVER_KEY` = Server Key Sandbox
- `MIDTRANS_PRODUCTION` = `false` (nanti ganti `true` untuk Production)
- `SITE_URL` = alamat situs live, mis. `https://learnin.pages.dev` (tanpa garis miring di akhir)

`SUPABASE_URL`, `SUPABASE_ANON_KEY`, dan `SUPABASE_SERVICE_ROLE_KEY` sudah tersedia otomatis di Edge Functions.

## 3. Jalankan SQL bagian 14

Buka Supabase → **SQL Editor**, tempel isi `sql/migrasi-fitur-baru.sql` (atau cukup bagian 14 di paling bawah), lalu Run.
Bagian 14 memberi izin ke fungsi pembayaran untuk menulis ke tabel `orders` dan memanggil `fulfill_order`.

## 4. Pasang dua Edge Function (Via Editor)

Buka Supabase → **Edge Functions**, buat dua fungsi baru. Pilih **Via Editor**, tempel file yang sesuai dari folder `supabase/functions/`:

| Nama fungsi | File | Verify JWT |
|---|---|---|
| `midtrans-order` | `supabase/functions/midtrans-order/index.ts` | **ON** |
| `midtrans-webhook` | `supabase/functions/midtrans-webhook/index.ts` | **OFF** |

Deploy keduanya. Alamat webhook:
`https://<PROJECT-ID>.supabase.co/functions/v1/midtrans-webhook`

## 5. Isi URL di dashboard Midtrans

Dashboard Midtrans (Sandbox) → **Settings → Configuration**:

- **Payment Notification URL** = alamat webhook di atas.
- Bila ada kolom **Finish / Unfinish / Error Redirect URL**, isi `https://alamat-situs/paket.html` (opsional; fungsi juga mengirim callback yang sama).

Simpan.

## 6. Isi Client Key di website

Buka `site-config.js`:

```js
midtrans: {
  clientKey: 'SB-Mid-client-xxxxxxxx',   // Client Key Sandbox
  production: false
}
```

Unggah ulang zip, lalu tekan Ctrl+Shift+R di browser.

## 7. Uji di Sandbox

1. Masuk sebagai pengguna biasa di situs.
2. Buka halaman **Paket**, klik **Beli** pada salah satu paket.
3. Jendela Snap terbuka. Pilih metode pembayaran simulasi (mis. kartu kredit dengan nomor uji 4811 1111 1111 1115, masa depan bebas, CVV 123), atau QRIS lalu selesaikan lewat simulator.
4. Setelah bayar, cek di Supabase:
   - tabel `orders`: pesanan berubah status menjadi `dibayar` dan `fulfilled = true`.
   - pengguna mendapat token/akses video (halaman Tryout menampilkan saldo baru).
5. Cek log: Edge Functions → `midtrans-webhook` → Logs, untuk memastikan notifikasi masuk.

Bila `orders` tetap `menunggu`, periksa Payment Notification URL dan `MIDTRANS_SERVER_KEY`.

## 8. Pindah ke Production

1. Dashboard Midtrans → ganti environment ke **Production**.
2. Ambil Client Key dan Server Key Production, isi ulang Secrets dan `site-config.js`, ganti `MIDTRANS_PRODUCTION` = `true` dan `production: true`.
3. Isi **Payment Notification URL** di halaman Configuration Production dengan alamat webhook yang sama.
4. Uji dengan transaksi kecil sungguhan (mis. Rp10.000).

## Catatan

- Pembayaran memakai nama pengguna yang sedang masuk. Pastikan pembeli sudah masuk sebelum klik Beli.
- Bila `clientKey` masih kosong, tombol Beli tetap memakai `paymentLinks` (link manual dari dashboard) seperti sebelumnya.
- Harga dihitung di fungsi `midtrans-order` dari tabel `products` (harga diskon dipakai bila sedang aktif), jadi aman dari perubahan nominal di browser.
