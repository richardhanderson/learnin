// Supabase Edge Function: midtrans-webhook
// Menerima notifikasi pembayaran Midtrans (HTTP Notification).
// - Memeriksa tanda tangan SHA512(order_id + status_code + gross_amount + Server Key).
// - Bila lunas (capture/settlement) dan nominal cocok, memanggil fulfill_order agar token/akses masuk.
// Verify JWT: OFF (Midtrans memanggil tanpa token pengguna).
// Fungsi ini idempoten: fulfill_order tidak melakukan apa-apa bila pesanan sudah dipenuhi.
import { createClient } from 'npm:@supabase/supabase-js@2';

const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } });
const env = (name: string) => Deno.env.get(name) ?? '';

async function sha512Hex(text: string): Promise<string> {
  const buf = await crypto.subtle.digest('SHA-512', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Metode tidak didukung.' }, 405);

  const serverKey = env('MIDTRANS_SERVER_KEY');
  if (!serverKey) return json({ error: 'MIDTRANS_SERVER_KEY belum diatur.' }, 500);

  let n: Record<string, unknown>;
  try { n = await req.json(); } catch { return json({ error: 'Permintaan tidak valid.' }, 400); }

  const orderId = String(n?.order_id || '');
  const statusCode = String(n?.status_code || '');
  const gross = String(n?.gross_amount || '');
  const signature = String(n?.signature_key || '').toLowerCase();
  if (!orderId || !signature) return json({ error: 'Data notifikasi tidak lengkap.' }, 400);

  const expected = await sha512Hex(orderId + statusCode + gross + serverKey);
  if (!safeEqual(signature, expected)) return json({ error: 'Tanda tangan tidak cocok.' }, 401);

  const admin = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });

  const { data: o } = await admin
    .from('orders')
    .select('id, amount_idr, status, fulfilled')
    .eq('id', orderId)
    .maybeSingle();
  if (!o) {
    console.error('Notifikasi untuk pesanan yang tidak dikenal:', orderId);
    return json({ status: 'ok', note: 'pesanan tidak ditemukan' });
  }

  const ts = String(n?.transaction_status || '');
  const fraud = String(n?.fraud_status || '');
  const paidOk = (ts === 'settlement' || ts === 'capture') && (ts !== 'capture' || fraud === 'accept');

  if (paidOk) {
    if (Math.round(Number(gross)) !== Number(o.amount_idr)) {
      console.error('Nominal tidak cocok untuk pesanan', o.id, gross, o.amount_idr);
      return json({ status: 'ok', note: 'nominal tidak cocok' });
    }
    // Simpan nomor transaksi Midtrans bila belum ada (abaikan bila bentrok).
    const ref = String(n?.transaction_id || '');
    if (ref && !o.fulfilled) {
      const { error: rerr } = await admin.from('orders').update({ provider_ref: ref }).eq('id', o.id);
      if (rerr) console.error('gagal menyimpan provider_ref', rerr);
    }
    if (!o.fulfilled) {
      const { error } = await admin.rpc('fulfill_order', { p_order: o.id });
      if (error) {
        console.error('fulfill_order gagal', error);
        return json({ error: 'Gagal memproses pesanan.' }, 500); // Midtrans akan mengirim ulang
      }
    }
    return json({ status: 'ok' });
  }

  if (ts === 'deny' || ts === 'cancel' || ts === 'expire' || ts === 'failure') {
    const st = ts === 'expire' ? 'kedaluwarsa' : ts === 'cancel' ? 'dibatalkan' : 'gagal';
    await admin.from('orders').update({ status: st }).eq('id', o.id).eq('fulfilled', false);
  }

  return json({ status: 'ok' });
});
