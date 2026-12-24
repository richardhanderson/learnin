// Supabase Edge Function: midtrans-order
// Membuat pesanan (status 'menunggu') dan tagihan Snap Midtrans untuk pengguna yang sedang masuk.
// Harga dihitung di sini dari tabel products (termasuk diskon yang sedang aktif), jadi browser
// tidak bisa mengubah nominal. Server Key hanya ada di rahasia Supabase.
// Verify JWT: ON (hanya pengguna yang sudah masuk).
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });
const env = (name: string) => Deno.env.get(name) ?? '';

// Harga aktif: harga diskon bila sudah mulai dan belum berakhir, selain itu harga normal.
function activePrice(p: Record<string, unknown>): number {
  const normal = Number(p.price_idr) || 0;
  const disc = Number(p.discount_price_idr) || 0;
  if (!(disc >= 1) || disc >= normal) return normal;
  const now = Date.now();
  const start = p.discount_start ? new Date(String(p.discount_start)).getTime() : 0;
  const end = p.discount_end ? new Date(String(p.discount_end)).getTime() : 0;
  if (start && now < start) return normal;
  if (end && now >= end) return normal;
  return disc;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Metode tidak didukung.' }, 405);

  const auth = req.headers.get('Authorization');
  if (!auth) return json({ error: 'Masuk dulu untuk membeli paket.' }, 401);

  const supabase = createClient(
    env('SUPABASE_URL'),
    env('SUPABASE_ANON_KEY') || env('SUPABASE_PUBLISHABLE_KEY'),
    { global: { headers: { Authorization: auth } }, auth: { persistSession: false } },
  );
  const { data: { user }, error: uerr } = await supabase.auth.getUser();
  if (uerr || !user) return json({ error: 'Sesi sudah berakhir. Masuk lagi.' }, 401);

  const serverKey = env('MIDTRANS_SERVER_KEY');
  if (!serverKey) return json({ error: 'Pembayaran online belum diatur. Hubungi admin.' }, 500);
  const serviceKey = env('SUPABASE_SERVICE_ROLE_KEY');
  if (!serviceKey) return json({ error: 'Kunci layanan Supabase belum diatur. Hubungi admin.' }, 500);

  let body: Record<string, unknown>;
  try { body = await req.json(); } catch { return json({ error: 'Permintaan tidak valid.' }, 400); }
  const productId = String(body?.product_id || '');
  if (!productId) return json({ error: 'Paket tidak diminta.' }, 400);

  const admin = createClient(env('SUPABASE_URL'), serviceKey, { auth: { persistSession: false } });

  const { data: p } = await admin
    .from('products')
    .select('id, name, price_idr, discount_price_idr, discount_start, discount_end, published')
    .eq('id', productId)
    .maybeSingle();
  if (!p || !p.published) return json({ error: 'Paket tidak ditemukan.' }, 404);

  const amount = activePrice(p);
  if (!(amount >= 1)) return json({ error: 'Harga paket belum diatur. Hubungi admin.' }, 400);

  // Pesanan dibuat lebih dulu; id-nya dipakai sebagai order_id Midtrans.
  const { data: order, error: oerr } = await admin
    .from('orders')
    .insert({ user_id: user.id, product_id: p.id, amount_idr: amount, provider: 'midtrans' })
    .select('id')
    .single();
  if (oerr || !order) {
    console.error('insert order gagal', oerr);
    return json({ error: 'Gagal membuat pesanan. Coba lagi.' }, 500);
  }

  const isProd = env('MIDTRANS_PRODUCTION') === 'true';
  const snapBase = isProd ? 'https://app.midtrans.com' : 'https://app.sandbox.midtrans.com';
  const siteUrl = (env('SITE_URL') || req.headers.get('origin') || '').replace(/\/+$/, '');

  const payload: Record<string, unknown> = {
    transaction_details: { order_id: order.id, gross_amount: amount },
    item_details: [{ id: String(p.id), name: String(p.name || 'Paket Learnin').slice(0, 50), price: amount, quantity: 1 }],
    customer_details: { email: user.email || '' },
  };
  if (siteUrl) {
    payload.callbacks = {
      finish: siteUrl + '/paket.html?bayar=selesai',
      unfinish: siteUrl + '/paket.html?bayar=belum',
      error: siteUrl + '/paket.html?bayar=gagal',
    };
  }

  let snapRes: Response;
  try {
    snapRes = await fetch(snapBase + '/snap/v1/transactions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json',
        'Authorization': 'Basic ' + btoa(serverKey + ':'),
      },
      body: JSON.stringify(payload),
    });
  } catch (e) {
    console.error('fetch snap gagal', e);
    await admin.from('orders').update({ status: 'gagal' }).eq('id', order.id);
    return json({ error: 'Midtrans tidak bisa dihubungi. Coba lagi.' }, 502);
  }

  const snap = await snapRes.json().catch(() => null);
  if (!snapRes.ok || !snap || !snap.token) {
    console.error('snap error', snapRes.status, snap);
    await admin.from('orders').update({ status: 'gagal' }).eq('id', order.id);
    const detail = Array.isArray(snap?.error_messages) ? snap.error_messages.join(' ') : '';
    return json({ error: 'Gagal membuat tagihan pembayaran. Coba lagi.' + (detail ? ' (' + detail + ')' : '') }, 502);
  }

  return json({ token: snap.token, redirect_url: snap.redirect_url, order_id: order.id, amount });
});
