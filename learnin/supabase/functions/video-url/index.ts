// Supabase Edge Function: video-url
// Membuat link sementara ke Cloudflare R2 untuk video materi.
// - action "watch"  : siswa yang sudah masuk (dan berhak atas materi) mendapat link tonton 1 jam.
// - action "upload" : admin mendapat link unggah 1 jam.
// Kunci R2 hanya ada di rahasia Supabase, tidak pernah dikirim ke browser.
import { AwsClient } from 'npm:aws4fetch@1.0.20';
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const env = (name: string) => Deno.env.get(name) ?? '';

function r2() {
  const account = env('R2_ACCOUNT_ID');
  const accessKeyId = env('R2_ACCESS_KEY_ID');
  const secretAccessKey = env('R2_SECRET_ACCESS_KEY');
  const bucket = env('R2_BUCKET') || 'materi-video';
  if (!account || !accessKeyId || !secretAccessKey) return null;
  return {
    account, bucket,
    client: new AwsClient({ accessKeyId, secretAccessKey, service: 's3', region: 'auto' }),
  };
}

// Link sementara (presigned URL) langsung ke bucket privat R2, berlaku 1 jam.
async function presign(method: 'GET' | 'PUT', key: string, contentType?: string) {
  const cfg = r2();
  if (!cfg) throw new Error('R2_BELUM_DIATUR');
  const path = key.split('/').map(encodeURIComponent).join('/');
  const url = new URL(`https://${cfg.account}.r2.cloudflarestorage.com/${cfg.bucket}/${path}`);
  url.searchParams.set('X-Amz-Expires', '3600');
  const headers: Record<string, string> = {};
  if (contentType) headers['Content-Type'] = contentType;
  const signed = await cfg.client.sign(
    new Request(url, { method, headers }),
    { aws: { signQuery: true, allHeaders: !!contentType } },
  );
  return signed.url.toString();
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Metode tidak didukung.' }, 405);

  const auth = req.headers.get('Authorization');
  if (!auth) return json({ error: 'Masuk dulu untuk menonton video.' }, 401);

  const supabase = createClient(
    env('SUPABASE_URL'),
    env('SUPABASE_ANON_KEY') || env('SUPABASE_PUBLISHABLE_KEY'),
    { global: { headers: { Authorization: auth } }, auth: { persistSession: false } },
  );

  const { data: { user }, error: uerr } = await supabase.auth.getUser();
  if (uerr || !user) return json({ error: 'Sesi sudah berakhir. Masuk lagi.' }, 401);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: 'Permintaan tidak valid.' }, 400); }
  const action = String(body?.action || 'watch');

  if (action === 'upload') {
    // Hanya admin. Dicek pakai peran di tabel profiles milik pengguna yang sedang masuk.
    const { data: prof } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle();
    if (!prof || prof.role !== 'admin') return json({ error: 'Hanya admin yang bisa mengunggah video.' }, 403);
    const type = String(body?.contentType || '');
    const ext = type === 'video/mp4' ? 'mp4' : type === 'video/webm' ? 'webm' : '';
    if (!ext) return json({ error: 'Format harus MP4 atau WebM.' }, 400);
    const key = 'materi/' + crypto.randomUUID() + '.' + ext;
    try {
      return json({ key, uploadUrl: await presign('PUT', key, type) });
    } catch (e) {
      const msg = (e as Error).message === 'R2_BELUM_DIATUR'
        ? 'Penyimpanan R2 belum diatur di Supabase. Hubungi admin.'
        : 'Gagal menyiapkan unggahan video. Coba lagi.';
      return json({ error: msg }, 500);
    }
  }

  if (action === 'watch') {
    const id = String(body?.material_id || '');
    if (!id) return json({ error: 'Materi tidak diminta.' }, 400);

    // Aturan baca database (RLS) yang memutuskan:
    // - materi harus terbit dan terlihat oleh pengguna ini;
    // - baris material_contents hanya terbaca bila materi gratis, sudah dibeli, atau pengguna admin.
    const { data: m } = await supabase.from('materials').select('id, published').eq('id', id).maybeSingle();
    if (!m || !m.published) return json({ error: 'Materi tidak ditemukan.' }, 404);

    const { data: mc } = await supabase
      .from('material_contents').select('video_path').eq('material_id', id).maybeSingle();
    const key = mc?.video_path;
    if (!key) return json({ error: 'Kamu belum punya akses ke video materi ini.' }, 403);

    // Path lama (tanpa "/") masih ada di Supabase Storage, bukan di R2.
    if (!key.includes('/')) return json({ error: 'Video ini masih memakai penyimpanan lama.' }, 400);

    try {
      return json({ url: await presign('GET', key) });
    } catch (e) {
      return json({ error: 'Video belum bisa diputar. Coba lagi nanti.' }, 500);
    }
  }

  return json({ error: 'Aksi tidak dikenal.' }, 400);
});
