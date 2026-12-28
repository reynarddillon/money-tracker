-- Tempat simpan cloud Money Tracker, untuk proyek Supabase milikmu sendiri.
-- Cara pakai: buka proyekmu di supabase.com, pilih SQL Editor, tempel seluruh isi file ini, lalu tekan Run.
-- Aman dijalankan ulang, datanya tidak hilang.
--
-- Semua tabel ada di schema `mt`, yang tidak dibuka ke internet dan tidak bisa disentuh langsung oleh siapa pun.
-- Satu-satunya jalan masuk adalah sembilan fungsi public.mt_* di bagian bawah, dan tiap fungsi memeriksa dulu siapa yang memanggil.

create schema if not exists mt;

-- Satu ruang = satu buku. rev naik tiap ada kiriman, dan dipakai perangkat untuk meminta yang baru saja.
-- base = mata uang tempat semua jumlah di buku itu disimpan. Ditentukan sekali saat buku dibuat dan tidak pernah berubah.
create table if not exists mt.spaces (
  id uuid primary key,
  name text not null check (char_length(name) between 1 and 40),
  base text not null check (base ~ '^[A-Z]{3}$'),
  rev bigint not null default 0,
  dead boolean not null default false,
  made timestamptz not null default now()
);

-- Pemilik buku adalah anggota aktif yang paling lama. Yang keluar hanya ditandai, supaya perangkatnya tahu harus melepas buku itu.
create table if not exists mt.members (
  space uuid not null references mt.spaces on delete cascade,
  person uuid not null references auth.users on delete cascade,
  name text not null default '' check (char_length(name) <= 40),
  main boolean not null default false, -- buku utama orang ini
  gone boolean not null default false,
  joined timestamptz not null default clock_timestamp(),
  primary key (space, person)
);
create index if not exists members_person on mt.members (person);
create unique index if not exists members_main on mt.members (person) where main;

-- Isi buku: satu baris per catatan, dompet, kategori, dan seterusnya. v kosong = sudah dihapus.
-- up = kapan diubah menurut perangkatnya. Kalau dua perangkat mengubah baris yang sama, yang terakhir diubah yang dipakai.
create table if not exists mt.items (
  space uuid not null references mt.spaces on delete cascade,
  id text collate "C" not null check (char_length(id) between 1 and 80),
  v jsonb check (v is null or (jsonb_typeof(v) = 'object' and octet_length(v::text) <= 4000)),
  up bigint not null,
  rev bigint not null,
  primary key (space, id)
);
create index if not exists items_rev on mt.items (space, rev, id);

create table if not exists mt.invites (
  space uuid primary key references mt.spaces on delete cascade,
  code text not null unique,
  until timestamptz not null
);

-- RLS menyala tanpa satu pun aturan = semua ditolak. Ini lapisan kedua kalau suatu hari schema-nya tidak sengaja dibuka.
alter table mt.spaces enable row level security;
alter table mt.members enable row level security;
alter table mt.items enable row level security;
alter table mt.invites enable row level security;
revoke all on all tables in schema mt from public, anon, authenticated;

-- Kalau sebuah akun dihapus dari dashboard, buku yang tidak punya anggota lagi ikut dihapus.
create or replace function mt.sweep() returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from mt.spaces s where not exists (select 1 from mt.members m where m.space = s.id);
  return null;
end $$;
create or replace trigger sweep after delete on mt.members for each statement execute function mt.sweep();

/* ---------- pemeriksaan ---------- */

create or replace function mt.me() returns uuid language plpgsql stable set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'no-account' using errcode = '42501'; end if;
  return auth.uid();
end $$;

-- Berhenti kalau yang memanggil bukan anggota aktif. p_boss = harus pemiliknya.
create or replace function mt.enter(p_space uuid, p_boss boolean default false) returns uuid language plpgsql stable set search_path = '' as $$
declare u uuid := mt.me();
begin
  if not exists (select 1 from mt.members m join mt.spaces s on s.id = m.space where m.space = p_space and m.person = u and not m.gone and not s.dead) then
    raise exception 'not-member';
  end if;
  if p_boss and u <> (select m.person from mt.members m where m.space = p_space and not m.gone order by m.joined, m.person limit 1) then
    raise exception 'not-owner';
  end if;
  return u;
end $$;

/* ---------- isi fungsinya ---------- */

-- Semua buku orang ini. Dipanggil berkala, jadi sengaja kecil: rev sudah cukup untuk tahu ada yang baru atau tidak.
create or replace function mt.books() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare u uuid := mt.me();
begin
  return jsonb_build_object('now', (extract(epoch from clock_timestamp()) * 1000)::bigint, 'books', coalesce((
    select jsonb_agg(case when m.gone or s.dead then jsonb_build_object('id', s.id, 'gone', true)
      else jsonb_build_object('id', s.id, 'name', s.name, 'base', s.base, 'rev', s.rev, 'main', m.main, 'people', (
        select jsonb_agg(jsonb_build_array(p.person, p.name) order by p.joined, p.person) from mt.members p where p.space = s.id and not p.gone
      )) end order by m.joined, s.id)
    from mt.members m join mt.spaces s on s.id = m.space where m.person = u
  ), '[]'::jsonb));
end $$;

-- Membuat buku. Id-nya dibuat perangkat, jadi permintaan yang diulang karena sinyal putus tidak membuat dua buku.
-- Buku utama cuma satu per orang: kalau sudah ada, id yang lama yang dikembalikan.
create or replace function mt.open_book(p_id uuid, p_name text, p_base text, p_main boolean) returns uuid language plpgsql security definer set search_path = '' as $$
declare u uuid := mt.me(); have uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended(u::text, 0)); -- dua perangkat yang baru masuk bersamaan antre di sini
  if p_main then
    select m.space into have from mt.members m where m.person = u and m.main;
    if found then return have; end if;
  end if;
  if (select count(*) from mt.members m join mt.spaces s on s.id = m.space where m.person = u and not m.gone and not s.dead) >= 30 then raise exception 'too-many-books'; end if;
  insert into mt.spaces (id, name, base) values (p_id, left(btrim(p_name), 40), p_base) on conflict (id) do nothing;
  if not found then return (select p_id from mt.enter(p_id)); end if; -- id yang sudah dipakai orang lain ditolak di sini
  insert into mt.members (space, person, main) values (p_id, u, p_main);
  return p_id;
end $$;

-- Mengirim perubahan sekaligus mengambil yang baru.
-- p_since dan p_after = sampai baris mana perangkat ini sudah tahu; p_after '~' berarti semua di rev itu sudah diambil.
create or replace function mt.sync(p_space uuid, p_since bigint, p_after text, p_rows jsonb) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  t constant bigint := (extract(epoch from clock_timestamp()) * 1000)::bigint;
  size constant int := 1000;
  n bigint; latest bigint; lost jsonb := '[]'; page jsonb; got int; last_rev bigint; last_id text;
begin
  perform mt.enter(p_space);
  if jsonb_array_length(p_rows) > 500 then raise exception 'too-many-rows'; end if;
  if jsonb_array_length(p_rows) > 0 then
    -- Baris bukunya terkunci sampai selesai: kiriman ke buku yang sama antre, jadi rev tidak pernah terbaca meloncat.
    update mt.spaces set rev = rev + 1 where id = p_space returning rev into n;
    -- Jam perangkat yang kecepatan dibatasi, supaya ubahannya tidak menang terus dari perangkat lain.
    insert into mt.items as i (space, id, v, up, rev)
      select distinct on (x.id) p_space, x.id, x.v, least(x.up, t + 60000), n from jsonb_to_recordset(p_rows) as x(id text, v jsonb, up bigint) order by x.id, x.up desc
      on conflict (space, id) do update set v = excluded.v, up = excluded.up, rev = excluded.rev where i.up < excluded.up;
    -- Yang kalah karena di sini ada versi lebih baru: versi itu dikirim balik.
    select coalesce(jsonb_agg(jsonb_build_array(i.id, i.v, i.up)), '[]') into lost from mt.items i
      where i.space = p_space and i.rev <> n and i.id in (select x.id from jsonb_to_recordset(p_rows) as x(id text));
  end if;
  select s.rev into latest from mt.spaces s where s.id = p_space; -- dibaca sebelum isinya, supaya kiriman yang masuk di sela-sela tidak terlewat
  select count(*), coalesce(jsonb_agg(jsonb_build_array(q.id, q.v, q.up) order by q.rev, q.id), '[]'), (array_agg(q.rev order by q.rev desc, q.id desc))[1], (array_agg(q.id order by q.rev desc, q.id desc))[1]
    into got, page, last_rev, last_id
    from (select i.id, i.v, i.up, i.rev from mt.items i where i.space = p_space and (i.rev, i.id) > (p_since, p_after) and i.rev is distinct from n order by i.rev, i.id limit size) q;
  return jsonb_build_object('rows', page, 'lost', lost, 'now', t, 'more', got = size, 'rev', case when got = size then last_rev else latest end, 'after', case when got = size then last_id else '~' end);
end $$;

-- Mengganti nama buku (pemilik) dan nama sendiri yang dilihat anggota lain.
create or replace function mt.rename(p_space uuid, p_name text, p_me text) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := mt.enter(p_space, p_name is not null);
begin
  if p_name is not null then update mt.spaces set name = left(btrim(p_name), 40) where id = p_space; end if;
  if p_me is not null then update mt.members set name = left(btrim(p_me), 40) where space = p_space and person = u; end if;
end $$;

-- Kode undangan: sepuluh huruf acak tanpa 0 O 1 I, berlaku dua hari. Selama masih lama berlakunya, kode yang sama dipakai lagi.
create or replace function mt.invite(p_space uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare r bytea := uuid_send(gen_random_uuid()); c text := ''; k int; i mt.invites;
begin
  perform mt.enter(p_space, true);
  foreach k in array array[0, 1, 2, 3, 4, 5, 9, 10, 11, 12] loop c := c || substr('ABCDEFGHJKLMNPQRSTUVWXYZ23456789', get_byte(r, k) % 32 + 1, 1); end loop;
  insert into mt.invites as v (space, code, until) values (p_space, c, now() + interval '2 days')
    on conflict (space) do update set code = excluded.code, until = excluded.until where v.until < now() + interval '1 day';
  select * into i from mt.invites v where v.space = p_space;
  return jsonb_build_object('code', i.code, 'until', (extract(epoch from i.until) * 1000)::bigint);
end $$;

create or replace function mt.join_book(p_code text, p_name text) returns uuid language plpgsql security definer set search_path = '' as $$
declare u uuid := mt.me(); s uuid;
begin
  select i.space into s from mt.invites i join mt.spaces b on b.id = i.space
    where i.code = upper(regexp_replace(p_code, '[^A-Za-z0-9]', '', 'g')) and i.until > now() and not b.dead;
  if s is null then raise exception 'bad-code'; end if;
  if (select count(*) from mt.members m where m.space = s and not m.gone and m.person <> u) >= 20 then raise exception 'too-many-people'; end if;
  insert into mt.members as m (space, person, name) values (s, u, left(btrim(p_name), 40))
    on conflict (space, person) do update set name = excluded.name, gone = false, joined = case when m.gone then excluded.joined else m.joined end;
  return s;
end $$;

-- Keluar dari buku, atau pemilik mengeluarkan orang lain. Buku utama sendiri tidak bisa ditinggal.
create or replace function mt.leave(p_space uuid, p_person uuid) returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := mt.enter(p_space, p_person is distinct from auth.uid());
begin
  update mt.members set gone = true where space = p_space and person = p_person and not main and not gone;
  if not found then raise exception 'not-member'; end if;
  if p_person <> u then delete from mt.invites where space = p_space; end if; -- kode lamanya tidak bisa dipakai untuk masuk lagi
  if not exists (select 1 from mt.members where space = p_space and not gone) then
    update mt.spaces set dead = true where id = p_space;
    delete from mt.items where space = p_space;
  end if;
end $$;

-- Menghapus buku untuk semua anggotanya.
create or replace function mt.close_book(p_space uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform mt.enter(p_space, true);
  if exists (select 1 from mt.members where space = p_space and main) then raise exception 'main-book'; end if;
  update mt.spaces set dead = true where id = p_space;
  delete from mt.items where space = p_space;
  delete from mt.invites where space = p_space;
end $$;

-- Menghapus akun sendiri. Buku yang tidak punya anggota lain ikut dihapus. Buku bersama tetap ada, dan pemiliknya jadi anggota paling lama berikutnya.
create or replace function mt.erase_me() returns void language plpgsql security definer set search_path = '' as $$
declare u uuid := mt.me(); b uuid;
begin
  for b in select m.space from mt.members m where m.person = u and not m.gone loop
    if not exists (select 1 from mt.members m where m.space = b and m.person <> u and not m.gone) then
      update mt.spaces set dead = true where id = b;
      delete from mt.items where space = b;
      delete from mt.invites where space = b;
    end if;
  end loop;
  delete from auth.users where id = u; -- keanggotaan dan sesinya ikut terhapus, lalu sweep() membuang buku yang sudah kosong
end $$;

/* ---------- pintu masuk ----------
   Fungsi di public hanya meneruskan. Yang boleh memanggil hanya orang yang sudah masuk ke akunnya. */

create or replace function public.mt_books() returns jsonb language sql stable set search_path = '' as $$ select mt.books() $$;
create or replace function public.mt_open(p_id uuid, p_name text, p_base text, p_main boolean) returns uuid language sql set search_path = '' as $$ select mt.open_book(p_id, p_name, p_base, p_main) $$;
create or replace function public.mt_sync(p_space uuid, p_since bigint, p_after text, p_rows jsonb) returns jsonb language sql set search_path = '' as $$ select mt.sync(p_space, p_since, p_after, p_rows) $$;
create or replace function public.mt_rename(p_space uuid, p_name text, p_me text) returns void language sql set search_path = '' as $$ select mt.rename(p_space, p_name, p_me) $$;
create or replace function public.mt_invite(p_space uuid) returns jsonb language sql set search_path = '' as $$ select mt.invite(p_space) $$;
create or replace function public.mt_join(p_code text, p_name text) returns uuid language sql set search_path = '' as $$ select mt.join_book(p_code, p_name) $$;
create or replace function public.mt_leave(p_space uuid, p_person uuid) returns void language sql set search_path = '' as $$ select mt.leave(p_space, p_person) $$;
create or replace function public.mt_close(p_space uuid) returns void language sql set search_path = '' as $$ select mt.close_book(p_space) $$;
create or replace function public.mt_erase() returns void language sql set search_path = '' as $$ select mt.erase_me() $$;

revoke all on schema mt from public, anon;
grant usage on schema mt to authenticated;
revoke execute on all functions in schema mt from public, anon, authenticated;
grant execute on function mt.books(), mt.open_book(uuid, text, text, boolean), mt.sync(uuid, bigint, text, jsonb), mt.rename(uuid, text, text), mt.invite(uuid), mt.join_book(text, text), mt.leave(uuid, uuid), mt.close_book(uuid), mt.erase_me() to authenticated;
revoke execute on function public.mt_books(), public.mt_open(uuid, text, text, boolean), public.mt_sync(uuid, bigint, text, jsonb), public.mt_rename(uuid, text, text), public.mt_invite(uuid), public.mt_join(text, text), public.mt_leave(uuid, uuid), public.mt_close(uuid), public.mt_erase() from public, anon;
grant execute on function public.mt_books(), public.mt_open(uuid, text, text, boolean), public.mt_sync(uuid, bigint, text, jsonb), public.mt_rename(uuid, text, text), public.mt_invite(uuid), public.mt_join(text, text), public.mt_leave(uuid, uuid), public.mt_close(uuid), public.mt_erase() to authenticated;

notify pgrst, 'reload schema';
