-- Run this in the Supabase SQL editor, after schema.sql.
-- Tables used by the Microsoft Teams sync (src/app/api/sync/teams) and the
-- dashboard reports page. Team/channel to sync are configured via
-- MS_TEAM_ID/MS_CHANNEL_ID environment variables — no table for that here.
--
-- Migrasi dari versi sebelumnya (kalau bug_reports sudah ada tanpa kolom
-- raw_message_id): jalankan baris ini sekali sebelum sisa file ini —
--   alter table public.bug_reports add column if not exists raw_message_id uuid;

-- Anggota tim yang balasannya dihitung sebagai "response" untuk laporan bug.
-- Isi manual lewat SQL, contoh:
--   insert into public.support_team_members (teams_user_id, display_name)
--   values ('00000000-aaaa-bbbb-cccc-111111111111', 'Nama Anggota Tim');
-- teams_user_id didapat dari field `from.user.id` pada pesan balasan Teams
-- (bisa dilihat lewat Graph Explorer atau log sync route).
create table if not exists public.support_team_members (
  id uuid primary key default gen_random_uuid(),
  teams_user_id text not null unique,
  display_name text,
  created_at timestamptz not null default now()
);

-- Pesan mentah hasil tarik dari Microsoft Graph — BELUM diklasifikasi AI.
-- Dipisah dari bug_reports supaya "tarik dari Teams" dan "klasifikasi AI"
-- jadi dua langkah terpisah yang bisa dipantau progressnya masing-masing,
-- bukan satu proses gabungan yang buram.
create table if not exists public.teams_raw_messages (
  id uuid primary key default gen_random_uuid(),
  teams_message_id text not null unique,
  channel_id text not null,
  -- null = pesan utama (calon laporan); terisi = balasan ke pesan lain.
  reply_to_id text,
  author_name text,
  author_teams_user_id text,
  message_text text not null,
  message_created_at timestamptz not null,
  -- Diisi setelah diproses langkah klasifikasi (baik jadi bug_reports
  -- maupun tidak, dan baik untuk pesan utama maupun balasan yang sudah
  -- dicek pencocokan respons-nya). null = masih menunggu diproses.
  processed_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists teams_raw_messages_pending_idx
  on public.teams_raw_messages (channel_id, reply_to_id)
  where processed_at is null;

create table if not exists public.bug_reports (
  id uuid primary key default gen_random_uuid(),
  teams_message_id text not null unique,
  raw_message_id uuid references public.teams_raw_messages (id),
  channel_id text not null,
  author_name text,
  message_text text not null,
  reported_at timestamptz not null,
  is_bug_report boolean not null default true,
  -- Kategori hasil klasifikasi AI, dipakai untuk mengelompokkan isu berulang.
  category text,
  summary text,
  responded_at timestamptz,
  responder_teams_user_id text,
  response_time_seconds integer,
  created_at timestamptz not null default now()
);

create index if not exists bug_reports_reported_at_idx on public.bug_reports (reported_at);
create index if not exists bug_reports_category_idx on public.bug_reports (category);

-- Menyimpan delta link Microsoft Graph supaya "tarik dari Teams" berikutnya
-- hanya menarik pesan baru, bukan seluruh histori channel setiap kali.
create table if not exists public.teams_sync_state (
  channel_id text primary key,
  delta_link text,
  last_synced_at timestamptz
);

alter table public.support_team_members enable row level security;
alter table public.teams_raw_messages enable row level security;
alter table public.bug_reports enable row level security;
alter table public.teams_sync_state enable row level security;

-- Dashboard (dibaca sebagai user yang sudah login) boleh melihat laporan bug
-- dan status antrean pesan mentah yang belum diklasifikasi.
create policy "bug_reports_select_authenticated" on public.bug_reports
  for select using (auth.role() = 'authenticated');
create policy "teams_raw_messages_select_authenticated" on public.teams_raw_messages
  for select using (auth.role() = 'authenticated');

-- support_team_members dan teams_sync_state tidak punya policy select publik
-- dengan sengaja — hanya diakses lewat service role di server.
