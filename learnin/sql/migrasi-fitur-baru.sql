-- =====================================================================
-- Migrasi fitur baru Learnin (disesuaikan dengan skema SQL Anda: admin v1 - v11)
-- Jalankan SEKALI di Supabase: SQL Editor -> tempel semua isi file ini -> Run.
-- Aman dijalankan di atas skema yang sudah ada. Isinya:
--   1) Kolom baru: questions.image_pos, tryouts.visibility, tryouts.link_token
--   2) Tabel tryout_access + tahunan_sync (akses tryout per siswa)
--   3) Fungsi link tryout tersembunyi, kuota 10 gratis/tahun, dan RPC tab Akses siswa
--   4) register_tryout & start_tryout: token dipotong benar-benar (token_ledger),
--      dan akses dari admin/link tidak memotong token
--   5) get_section & get_review: menyertakan image_pos (letak gambar soal)
-- =====================================================================

-- ---------- 1. Kolom baru ----------
alter table public.questions add column if not exists image_pos text not null default 'tengah';
alter table public.tryouts   add column if not exists visibility text not null default 'publik';
alter table public.tryouts   add column if not exists link_token text;

-- ---------- 2. Akses tryout per siswa ----------
create table if not exists public.tryout_access (
  user_id    uuid not null references auth.users(id) on delete cascade,
  tryout_id  uuid not null references public.tryouts(id) on delete cascade,
  source     text not null default 'admin',      -- admin | tahunan | link
  status     text not null default 'aktif',      -- aktif | menunggu | ditolak
  tahun      int,
  created_at timestamptz not null default now(),
  primary key (user_id, tryout_id)
);
alter table public.tryout_access enable row level security;

drop policy if exists "tryout_access_read" on public.tryout_access;
create policy "tryout_access_read" on public.tryout_access
  for select to authenticated using ((select auth.uid()) = user_id or (select public.is_admin()));
grant select on public.tryout_access to authenticated;

-- Penanda kuota gratis tahunan sudah diberikan, agar akses yang dihapus admin tidak muncul lagi.
create table if not exists public.tahunan_sync (
  user_id uuid not null references auth.users(id) on delete cascade,
  tahun   int not null,
  created_at timestamptz not null default now(),
  primary key (user_id, tahun)
);
alter table public.tahunan_sync enable row level security;

-- ---------- 3. Kuota 10 tryout gratis per tahun ----------
create or replace function public.ensure_tahunan_access()
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
  th int := extract(year from now())::int;
begin
  if uid is null then return; end if;
  if exists (select 1 from public.tahunan_sync where user_id = uid and tahun = th) then return; end if;

  insert into public.tryout_access(user_id, tryout_id, source, status, tahun)
  select uid, t.id, 'tahunan', 'aktif', th
  from public.tryouts t
  where t.published
    and t.access = 'gratis'
    and coalesce(t.visibility, 'publik') = 'publik'
    and not exists (select 1 from public.tryout_access a where a.user_id = uid and a.tryout_id = t.id)
  order by t.starts_at nulls last, t.created_at
  limit 10
  on conflict (user_id, tryout_id) do nothing;

  insert into public.tahunan_sync(user_id, tahun) values (uid, th) on conflict do nothing;
end $$;

-- ---------- 4. Klaim link tryout tersembunyi ----------
create or replace function public.claim_tryout_link(p_tryout uuid, p_token text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := (select auth.uid());
begin
  if uid is null then raise exception 'Masuk dulu untuk memakai link tryout.'; end if;
  if not exists (
    select 1 from public.tryouts
    where id = p_tryout and visibility = 'tersembunyi'
      and link_token is not null and link_token = p_token
  ) then
    raise exception 'Link tryout tidak valid atau sudah tidak berlaku.';
  end if;
  insert into public.tryout_access(user_id, tryout_id, source, status, tahun)
  values (uid, p_tryout, 'link', 'menunggu', extract(year from now())::int)
  on conflict (user_id, tryout_id) do nothing;
end $$;

-- ---------- 5. RPC untuk panel admin (tab Akses siswa) ----------
create or replace function public.admin_list_students(p_search text default '')
returns table(id uuid, email text, name text)
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Akun ini bukan admin.'; end if;
  return query
    select p.id, u.email::text, coalesce(u.raw_user_meta_data->>'name', '')::text
    from public.profiles p
    join auth.users u on u.id = p.id
    where p.role <> 'admin'
      and (coalesce(p_search, '') = ''
           or u.email ilike '%' || p_search || '%'
           or coalesce(u.raw_user_meta_data->>'name', '') ilike '%' || p_search || '%')
    order by u.email
    limit 50;
end $$;

-- p_user = null -> semua akses berstatus menunggu (permintaan lewat link)
-- p_user = uuid -> semua akses milik siswa tersebut
create or replace function public.admin_list_tryout_access(p_user uuid default null)
returns table(user_id uuid, email text, tryout_id uuid, title text, source text, status text, tahun int, created_at timestamptz)
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Akun ini bukan admin.'; end if;
  return query
    select a.user_id, u.email::text, a.tryout_id, t.title, a.source, a.status, a.tahun, a.created_at
    from public.tryout_access a
    join public.tryouts t on t.id = a.tryout_id
    join auth.users u on u.id = a.user_id
    where (p_user is null and a.status = 'menunggu') or (p_user is not null and a.user_id = p_user)
    order by a.created_at desc;
end $$;

create or replace function public.admin_grant_tryout_access(p_user uuid, p_tryout uuid, p_source text default 'admin')
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Akun ini bukan admin.'; end if;
  insert into public.tryout_access(user_id, tryout_id, source, status, tahun)
  values (p_user, p_tryout, coalesce(nullif(p_source, ''), 'admin'), 'aktif', extract(year from now())::int)
  on conflict (user_id, tryout_id) do update
    set source = excluded.source, status = 'aktif', tahun = excluded.tahun;
end $$;

create or replace function public.admin_review_tryout_access(p_user uuid, p_tryout uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Akun ini bukan admin.'; end if;
  if p_status not in ('aktif', 'ditolak', 'menunggu') then raise exception 'Status tidak dikenal.'; end if;
  update public.tryout_access set status = p_status where user_id = p_user and tryout_id = p_tryout;
end $$;

create or replace function public.admin_revoke_tryout_access(p_user uuid, p_tryout uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Akun ini bukan admin.'; end if;
  delete from public.tryout_access where user_id = p_user and tryout_id = p_tryout;
end $$;

-- ---------- 6. register_tryout: potong token di sini, kecuali sudah punya akses ----------
create or replace function public.register_tryout(p_tryout uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); t record; adm boolean; bal int; charge int := 0;
        punya_akses boolean;
begin
  if uid is null then raise exception 'Masuk dulu untuk mendaftar'; end if;
  adm := public.is_admin();
  select * into t from public.tryouts where id = p_tryout;
  if not found or not (t.published or adm) then raise exception 'Tryout tidak ditemukan'; end if;
  if exists (select 1 from public.tryout_registrations where user_id = uid and tryout_id = p_tryout) then
    return;
  end if;

  if not adm then
    if now() > t.ends_at then raise exception 'Tryout ini sudah ditutup'; end if;
    punya_akses := public.has_access('tryout', p_tryout)
      or exists (select 1 from public.tryout_access
                 where user_id = uid and tryout_id = p_tryout and status in ('aktif', 'menunggu'));
    if t.access = 'berbayar' and not punya_akses then
      if t.season_id is null or t.token_cost < 1 then
        raise exception 'Harga token tryout ini belum diatur';
      end if;
      if not exists (select 1 from public.seasons where id = t.season_id and ends_at > now()) then
        raise exception 'Masa berlaku token untuk tryout ini sudah berakhir';
      end if;
      perform pg_advisory_xact_lock(hashtextextended(uid::text, 0));
      select coalesce(sum(amount), 0) into bal from public.token_ledger
       where user_id = uid and season_id = t.season_id;
      if bal < t.token_cost then raise exception 'Token tidak cukup'; end if;
      charge := t.token_cost;
    end if;
  end if;

  insert into public.tryout_registrations (user_id, tryout_id) values (uid, p_tryout);
  if charge > 0 then
    insert into public.token_ledger (user_id, season_id, amount, reason, ref_id)
    values (uid, t.season_id, -charge, 'pakai', p_tryout);
  end if;
end $$;

-- ---------- 7. start_tryout: jaga agar tryout berbayar tidak bisa dimulai tanpa token ----------
-- Bila pendaftaran sudah ada tetapi token belum pernah dipotong (mis. didaftarkan manual),
-- token dipotong di sini. Akses dari admin/link tidak memotong token.
create or replace function public.start_tryout(p_tryout uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare uid uuid := (select auth.uid()); t record; a uuid; adm boolean; first_sec uuid;
        bal int; charge int := 0; punya_akses boolean;
begin
  if uid is null then raise exception 'Masuk dulu untuk memulai tryout'; end if;
  adm := public.is_admin();
  select * into t from public.tryouts where id = p_tryout;
  if not found or not (t.published or adm) then raise exception 'Tryout tidak ditemukan'; end if;

  select id into a from public.tryout_attempts where user_id = uid and tryout_id = p_tryout;
  if a is not null then return a; end if;

  if not adm then
    if not exists (select 1 from public.tryout_registrations where user_id = uid and tryout_id = p_tryout) then
      raise exception 'Daftar dulu untuk tryout ini';
    end if;
    if now() < t.starts_at then raise exception 'Tryout ini belum dibuka'; end if;
    if now() > t.ends_at then raise exception 'Tryout ini sudah ditutup'; end if;

    punya_akses := public.has_access('tryout', p_tryout)
      or exists (select 1 from public.tryout_access
                 where user_id = uid and tryout_id = p_tryout and status in ('aktif', 'menunggu'));
    if t.access = 'berbayar' and not punya_akses then
      -- sudah dipotong saat mendaftar?
      if not exists (select 1 from public.token_ledger
                     where user_id = uid and season_id = t.season_id
                       and reason = 'pakai' and ref_id = p_tryout) then
        if t.season_id is null or t.token_cost < 1 then
          raise exception 'Harga token tryout ini belum diatur';
        end if;
        if not exists (select 1 from public.seasons where id = t.season_id and ends_at > now()) then
          raise exception 'Masa berlaku token untuk tryout ini sudah berakhir';
        end if;
        perform pg_advisory_xact_lock(hashtextextended(uid::text, 0));
        select coalesce(sum(amount), 0) into bal from public.token_ledger
         where user_id = uid and season_id = t.season_id;
        if bal < t.token_cost then raise exception 'Token tidak cukup'; end if;
        charge := t.token_cost;
      end if;
    end if;
  end if;
  if not exists (select 1 from public.tryout_questions tq
                 join public.tryout_sections s on s.id = tq.section_id where s.tryout_id = p_tryout) then
    raise exception 'Tryout ini belum punya soal';
  end if;

  insert into public.tryout_attempts (user_id, tryout_id) values (uid, p_tryout) returning id into a;
  insert into public.tryout_registrations (user_id, tryout_id) values (uid, p_tryout) on conflict do nothing;
  if charge > 0 then
    insert into public.token_ledger (user_id, season_id, amount, reason, ref_id)
    values (uid, t.season_id, -charge, 'pakai', p_tryout);
  end if;
  if t.mode in ('langsung', 'jeda') then
    select id into first_sec from public.tryout_sections where tryout_id = p_tryout order by position limit 1;
    perform public._begin_section(a, first_sec);
  end if;
  return a;
end $$;

-- ---------- 8. get_section & get_review: ikut kirim image_pos ----------
create or replace function public.get_section(p_attempt uuid, p_section uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare x record;
begin
  perform public._attempt_tryout(p_attempt);
  perform public._expire(p_attempt);
  select * into x from public.attempt_sections where attempt_id = p_attempt and section_id = p_section;
  if not found or x.submitted_at is not null then raise exception 'Subtes ini sedang tidak berjalan'; end if;
  if x.remaining_seconds is not null then
    update public.attempt_sections
       set deadline = now() + x.remaining_seconds * interval '1 second', remaining_seconds = null
     where attempt_id = p_attempt and section_id = p_section;
    select * into x from public.attempt_sections where attempt_id = p_attempt and section_id = p_section;
  end if;
  return jsonb_build_object('server_now', now(), 'deadline', x.deadline,
    'questions', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', q.id, 'code', q.code, 'question', q.question, 'image_url', q.image_url, 'image_pos', q.image_pos,
        'qtype', q.qtype, 'options', q.options, 'saved', a.answer) order by tq.position)
      from public.tryout_questions tq
      join public.questions q on q.id = tq.question_id
      left join public.attempt_answers a on a.attempt_id = p_attempt and a.question_id = q.id
      where tq.section_id = p_section), '[]'::jsonb));
end $$;

create or replace function public.get_review(p_attempt uuid, p_section uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  perform public._attempt_tryout(p_attempt);
  perform public._expire(p_attempt);
  if (select status from public.tryout_attempts where id = p_attempt) <> 'selesai' then
    raise exception 'Pembahasan tersedia setelah semua subtes dalam paket ini selesai dikerjakan';
  end if;
  if not exists (select 1 from public.attempt_sections
                  where attempt_id = p_attempt and section_id = p_section and submitted_at is not null) then
    raise exception 'Subtes ini tidak dikerjakan';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', q.id, 'code', q.code, 'question', q.question, 'image_url', q.image_url, 'image_pos', q.image_pos,
      'qtype', q.qtype, 'options', q.options,
      'topic', q.topic, 'subtopic', q.subtopic,
      'answer', q.answer, 'answer_keys', q.answer_keys, 'explanation', q.explanation,
      'yours', a.answer, 'ok', public._grade(q.id, a.answer)) order by tq.position)
    from public.tryout_questions tq
    join public.questions q on q.id = tq.question_id
    left join public.attempt_answers a on a.attempt_id = p_attempt and a.question_id = q.id
    where tq.section_id = p_section), '[]'::jsonb);
end $$;

-- ---------- 9. Hak eksekusi fungsi ----------
grant execute on function public.ensure_tahunan_access() to authenticated;
grant execute on function public.claim_tryout_link(uuid, text) to authenticated;
grant execute on function public.register_tryout(uuid) to authenticated;
grant execute on function public.start_tryout(uuid) to authenticated;
grant execute on function public.admin_list_students(text) to authenticated;
grant execute on function public.admin_list_tryout_access(uuid) to authenticated;
grant execute on function public.admin_grant_tryout_access(uuid, uuid, text) to authenticated;
grant execute on function public.admin_review_tryout_access(uuid, uuid, text) to authenticated;
grant execute on function public.admin_revoke_tryout_access(uuid, uuid) to authenticated;
