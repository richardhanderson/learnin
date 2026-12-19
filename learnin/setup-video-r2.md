# Set up video materi di Cloudflare R2

Panduan singkat. Video tidak lagi disimpan di Supabase Storage, jadi kuota Supabase
tidak terpakai. Database hanya menyimpan kunci file video (teks).

## 1. Siapkan Cloudflare R2

1. Buat akun Cloudflare (paket gratis cukup), lalu buka menu **R2 Object Storage**.
2. Buat bucket bernama `materi-video`. Biarkan **public access mati** (privat).
3. Buka tab **Settings → CORS Policy** di bucket, tempel ini (ganti domain dengan domain situsmu):

```json
[
  {
    "AllowedOrigins": ["https://domainkamu.com", "http://localhost:8000"],
    "AllowedMethods": ["GET", "PUT", "HEAD"],
    "AllowedHeaders": ["content-type"],
    "ExposeHeaders": ["etag"],
    "MaxAgeSeconds": 3600
  }
]
```

4. Buka **R2 → Manage API Tokens → Create API Token**. Pilih izin **Object Read & Write**,
   batasi ke bucket `materi-video`. Catat tiga nilai: **Account ID**, **Access Key ID**,
   **Secret Access Key**.

Ukuran gratis: 10 GB simpan, tonton tanpa biaya. Contoh 20 video × 50 MB = 1 GB, masih gratis.

## 2. Siapkan video

Kompres video ke **MP4 (H.264, 720p)** dengan HandBrake. Untuk video 10 menit, hasilnya
biasanya 30–50 MB. Hindari file di atas 500 MB (situs menolak file lebih besar).

## 3. Pasang fungsi verifikasi `video-url`

Fungsi ini memeriksa siapa yang menonton, lalu membuat link sementara 1 jam ke R2.
Kunci R2 tidak pernah ada di kode situs.

Jalankan dari folder situs (`learnin/`, folder yang berisi `supabase/functions/video-url`):

```bash
npm install -g supabase
supabase login
supabase link --project-ref <PROJECT-ID-SUPABASE>
supabase secrets set R2_ACCOUNT_ID=... R2_ACCESS_KEY_ID=... R2_SECRET_ACCESS_KEY=... R2_BUCKET=materi-video
supabase functions deploy video-url
```

`<PROJECT-ID-SUPABASE>` ada di dashboard Supabase → Project Settings → General.

Jangan matikan verifikasi JWT untuk fungsi ini. Biarkan pengaturan bawaan.

## 4. Cara kerjanya

- **Admin** mengunggah video di admin → Materi. Browser meminta link unggah ke fungsi
  `video-url` (hanya untuk admin), lalu mengunggah langsung ke R2. Kunci file disimpan
  di `material_contents.video_path`.
- **Siswa** membuka materi. Halaman meminta link tonton ke fungsi `video-url`. Fungsi
  memeriksa aturan akses database (RLS): materi harus terbit, dan untuk materi berbayar
  siswa harus sudah punya akses (pembelian/paket). Bila boleh, fungsi memberi link
  tonton berlaku 1 jam.
- Video lama yang masih di Supabase Storage tetap bisa diputar (kunci tanpa tanda `/`).

## 5. Uji

1. Masuk sebagai admin, unggah video MP4 kecil (mis. 5 MB) di admin → Materi, simpan.
2. Buka materi itu di halaman Materi sambil masuk sebagai siswa gratis. Video harus bisa diputar.
3. Coba materi berbayar dengan akun siswa yang belum membeli. Harus muncul pesan
   "Kamu belum punya akses ke video materi ini."

## Catatan biaya

R2 gratis untuk 10 GB simpan dan tonton tanpa batas. Mulai 2027 tarif simpan
sekitar $0,0185 per GB per bulan. Request baca (Class B) $0,36 per 1 juta.
R2 sudah dilayani lewat jaringan global Cloudflare, jadi tidak perlu CDN tambahan.
