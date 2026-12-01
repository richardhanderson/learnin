// ====== Sambungan ke Supabase ======
// Isi dua nilai di bawah dari Supabase: Project Settings -> API Keys
// (URL ada di Project Settings -> Data API / General).
// PENTING: pakai "Publishable key" (atau "anon key"). JANGAN PERNAH pakai "secret" / "service_role".
const SUPABASE_URL = 'https://ktchikfojfnwiwxmmikz.supabase.co';
const SUPABASE_KEY = 'sb_publishable_aq_0W6croCz7CyxszZGnRg_qkRM4AWu';

if (SUPABASE_URL.includes('PASTE') || SUPABASE_KEY.includes('PASTE')) {
  console.warn('Learnin: isi SUPABASE_URL dan SUPABASE_KEY di supabase-client.js dulu.');
} else {
  window.sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
}
