# Dashboard

Next.js (App Router) + Supabase Auth, dengan login berbasis **username & password**.
Dashboard menampilkan laporan bug/isu yang diambil dari channel Microsoft Teams,
diklasifikasikan otomatis lewat LLM (endpoint sendiri, format kompatibel
OpenAI), dan diagregasi jadi tiga metrik: jumlah laporan harian, rata-rata
waktu respons harian, dan isu yang berulang.

Pengambilan pesan Teams dan klasifikasi AI **dua langkah terpisah, masing-masing
lewat tombol sendiri** — bukan satu proses gabungan yang buram progressnya:

1. **"Tarik dari Teams"** — ambil pesan dari Microsoft Graph API dan simpan
   apa adanya ke tabel `teams_raw_messages`. Tidak memanggil LLM sama
   sekali, jadi bebas biaya dan bisa diklik sesering apa pun.
2. **"Proses dengan AI"** — baru di langkah ini pesan mentah yang belum
   diproses diklasifikasi lewat LLM jadi laporan bug (`bug_reports`).
   Dibatasi per klik supaya biaya terkontrol.

Dashboard menampilkan berapa pesan mentah yang masih menunggu diklasifikasi,
jadi progressnya selalu terlihat — bukan cuma ringkasan di akhir. Channel
yang disync **dikonfigurasi lewat environment variable**
(`MS_TEAM_ID`/`MS_CHANNEL_ID`), jadi tidak ada langkah setup di UI sebelum
bisa mulai.

## Cara kerja login

Supabase Auth secara native berbasis email. Agar user cukup memakai
username, setiap username dipetakan ke email sintetis
(`username@users.dashboard.local`) yang disimpan bersamaan di tabel
`profiles`:

- **Tidak ada pendaftaran publik.** Satu-satunya cara membuat akun adalah
  lewat halaman **Tambah Pengguna** ([src/app/dashboard/users/new](src/app/dashboard/users/new)),
  yang ada di *dalam* area terproteksi — hanya user yang sudah login yang
  bisa mengaksesnya. Aksi ini membuat user di Supabase Auth lewat Admin API
  (`email_confirm: true`) + baris di `profiles`, **tanpa** mengganti sesi
  login admin yang sedang membuatnya.
- **Masuk** ([src/app/login](src/app/login)): mencari email lewat username di `profiles`,
  lalu `signInWithPassword` seperti biasa. Pesan error digeneralisasi supaya
  tidak bisa dipakai menebak username yang terdaftar.
- Session dikelola lewat cookie oleh [`@supabase/ssr`](https://supabase.com/docs/guides/auth/server-side/nextjs),
  di-refresh oleh [src/proxy.ts](src/proxy.ts) yang juga melindungi
  route `/dashboard` (redirect ke `/login` jika belum login).

**Membuat akun pertama kali:** karena tidak ada pendaftaran publik, akun
pertama harus dibuat manual lewat Supabase Dashboard → Authentication →
Add user (isi email `usernamekamu@users.dashboard.local`, centang
"Auto Confirm User"), lalu tambahkan baris di tabel `profiles` dengan
`id` = user id yang baru dibuat dan `username` = `usernamekamu`. Setelah
itu, login dan gunakan halaman Tambah Pengguna untuk akun-akun berikutnya.

## Cara kerja sync Microsoft Teams → dashboard

Tidak ada "scan" bebas — semua lewat **Microsoft Graph API** resmi, dengan
app-only auth (client credentials), dipanggil dari server, bukan browser.
Ditulis sebagai dua langkah terpisah dengan tabel data mentah di antaranya,
supaya proses "ambil data" dan "olah dengan AI" tidak tercampur jadi satu
kotak hitam.

### Langkah 1 — Tarik dari Teams

Tombol ini memanggil server action `fetchMessagesAction`
([src/app/dashboard/sync-actions.ts](src/app/dashboard/sync-actions.ts)) →
`fetchRawMessages()` ([src/lib/teams-sync.ts](src/lib/teams-sync.ts)):

1. Mengambil pesan baru di channel target lewat **delta query** Graph API
   (`/teams/{id}/channels/{id}/messages/delta`), supaya tiap klik hanya
   menarik pesan yang berubah sejak terakhir kali — posisi delta disimpan
   di tabel `teams_sync_state`.
2. Tiap pesan (baik laporan baru maupun balasan) disimpan **apa adanya**
   (setelah dibersihkan dari HTML) ke tabel `teams_raw_messages`, dengan
   `processed_at` masih kosong (`null`) menandakan belum diklasifikasi.
3. Tidak ada panggilan LLM sama sekali di langkah ini — murni pemindahan
   data, cepat dan tanpa biaya.

### Langkah 2 — Proses dengan AI

Tombol ini memanggil server action `classifyPendingAction` →
`classifyPendingMessages()`:

1. **Balasan** yang masih menunggu (`processed_at` kosong): kalau
   pengirimnya terdaftar di `support_team_members` **dan** merupakan
   balasan pertama untuk laporan itu, waktu responsnya dihitung dan
   disimpan (`response_time_seconds`) — tidak butuh LLM, jadi selalu
   diproses semua.
2. **Pesan utama** yang masih menunggu, urut dari yang paling lama,
   dikirim ke **LLM** ([src/lib/ai/classify-report.ts](src/lib/ai/classify-report.ts))
   lewat endpoint kompatibel OpenAI chat completions (`LLM_BASE_URL` +
   `LLM_API_KEY` + `LLM_MODEL` — bebas pakai LLM apa saja, tidak terikat
   provider tertentu) untuk diklasifikasikan: apakah ini laporan bug/isu,
   dan kategori apa (dipakai untuk mendeteksi isu berulang). Kalau ya,
   baris baru ditambahkan ke `bug_reports`.
   - **Kontrol biaya**: maksimum `MAX_AI_CLASSIFICATIONS_PER_SYNC`
     (default 30) panggilan LLM per klik. Sisa pesan yang belum sempat
     diproses tetap di `teams_raw_messages` (`processed_at` masih kosong)
     — tinggal klik "Proses dengan AI" lagi kapan saja.
3. Setiap pesan yang selesai diproses (baik jadi laporan maupun tidak)
   ditandai `processed_at` supaya tidak diproses ulang.

Dashboard ([src/app/dashboard/page.tsx](src/app/dashboard/page.tsx)) selalu
menampilkan **jumlah pesan yang masih menunggu diklasifikasi** (query count
ke `teams_raw_messages`), plus membaca `bug_reports` untuk mengagregasi:
jumlah laporan per hari, rata-rata waktu respons per hari, dan kategori
yang muncul lebih dari sekali dalam 30 hari terakhir.

## Setup

### 1. Database (Supabase)

Jalankan di Supabase Dashboard → SQL Editor, berurutan:

1. [supabase/schema.sql](supabase/schema.sql) — tabel `profiles` untuk login.
2. [supabase/schema_teams.sql](supabase/schema_teams.sql) — tabel
   `bug_reports`, `support_team_members`, `teams_raw_messages`,
   `teams_sync_state`.

Isi `support_team_members` secara manual (lihat komentar di file SQL-nya)
dengan Azure AD object id anggota tim yang balasannya mau dihitung sebagai
respons resmi.

### 2. Azure AD app registration (untuk baca pesan Teams)

1. Buka [Azure Portal](https://portal.azure.com) → **Azure Active Directory**
   → **App registrations** → **New registration**. Nama bebas, mis.
   "Dashboard Teams Sync".
2. Di app yang baru dibuat: **Certificates & secrets** → **New client
   secret** → catat *value*-nya (hanya muncul sekali) → ini jadi
   `MS_CLIENT_SECRET`. `MS_CLIENT_ID` = Application (client) ID,
   `MS_TENANT_ID` = Directory (tenant) ID, keduanya ada di halaman Overview.
3. **API permissions** → **Add a permission** → **Microsoft Graph** →
   **Application permissions** (bukan Delegated, karena ini app-only tanpa
   user login) → tambahkan **`ChannelMessage.Read.All`**.
4. Klik **Grant admin consent for [tenant]** — butuh role admin Microsoft
   365/Azure AD di tenant tersebut. Tanpa langkah ini panggilan Graph API
   akan ditolak meski permission sudah ditambahkan.

### 3. Cara mendapatkan MS_TEAM_ID & MS_CHANNEL_ID

Pakai [Graph Explorer](https://developer.microsoft.com/graph/graph-explorer)
(login dengan akun Microsoft 365 kamu):

1. `GET https://graph.microsoft.com/v1.0/me/joinedTeams` → cari team yang
   dituju di hasilnya, salin field `id` → ini `MS_TEAM_ID`.
2. `GET https://graph.microsoft.com/v1.0/teams/{MS_TEAM_ID}/channels` →
   cari channel yang berisi laporan bug/isu di hasilnya, salin field `id`
   → ini `MS_CHANNEL_ID` (formatnya `19:xxxxxxxx@thread.tacv2`).

### 4. LLM sendiri (klasifikasi laporan)

Isi tiga variabel ini dengan detail endpoint LLM kamu sendiri:

- `LLM_BASE_URL` — base URL endpoint, format kompatibel **OpenAI chat
  completions**. SDK yang dipakai ([openai](https://www.npmjs.com/package/openai))
  otomatis menambahkan `/chat/completions` di belakang `LLM_BASE_URL` —
  isi base URL sesuai konvensi endpoint kamu (umumnya diakhiri `/v1`).
- `LLM_API_KEY` — token/API key untuk endpoint tersebut.
- `LLM_MODEL` — nama model yang mau dipakai (mis. `gpt-5.4.0`).

Karena ini bukan Claude/Anthropic, tidak ada ketergantungan ke provider
tertentu — endpoint apa pun yang kompatibel format chat completions OpenAI
bisa dipakai. Klasifikasi hanya jalan saat kamu klik "Proses dengan AI",
dan dibatasi `MAX_AI_CLASSIFICATIONS_PER_SYNC` per klik.

### 5. Environment variables

```bash
cp .env.local.example .env.local
```

Isi semua nilai — lihat komentar di dalam file untuk sumber tiap variabel
(Supabase, Azure AD, `MS_TEAM_ID`/`MS_CHANNEL_ID`, LLM). Semua wajib diisi
kecuali yang ditandai opsional.

### 6. Install, jalankan, dan tarik data pertama kali

```bash
npm install
npm run dev
```

Buka [http://localhost:3000](http://localhost:3000) → redirect ke
`/login`. Login pakai akun yang dibuat manual di langkah "Membuat akun
pertama kali" di atas → di dashboard, klik **"Tarik dari Teams"**, lalu
**"Proses dengan AI"**. Hasil tiap langkah ditampilkan di bawah
tombol masing-masing, dan angka "menunggu diklasifikasi" di stat tile
menunjukkan sisa antrean secara real-time.

## Sync otomatis (opsional)

Defaultnya sync hanya jalan lewat dua tombol di atas. Kalau nanti mau tetap
menjadwalkan otomatis (mis. tiap 30 menit), endpoint
[src/app/api/sync/teams/route.ts](src/app/api/sync/teams/route.ts) masih
tersedia dan dilindungi `TEAMS_SYNC_SECRET` — endpoint ini menjalankan
**kedua langkah berurutan** dalam satu panggilan (tarik lalu klasifikasi),
karena cron tidak butuh visibilitas per-langkah seperti UI. Contoh
`vercel.json` untuk Vercel Cron:

```json
{
  "crons": [
    { "path": "/api/sync/teams?secret=ISI_TEAMS_SYNC_SECRET", "schedule": "*/30 * * * *" }
  ]
}
```

Kalau tidak deploy di Vercel, panggil endpoint ini dari cron job biasa
(GitHub Actions scheduled workflow, cron server, dll.) dengan header
`x-sync-secret` atau query `?secret=`. Ingat: tiap kali endpoint ini jalan,
itu berpotensi memicu panggilan LLM berbayar (dibatasi
`MAX_AI_CLASSIFICATIONS_PER_SYNC` per panggilan) — pertimbangkan ini
sebelum mengaktifkan penjadwalan otomatis.

## Struktur

- [src/lib/supabase/client.ts](src/lib/supabase/client.ts) — Supabase client untuk browser.
- [src/lib/supabase/server.ts](src/lib/supabase/server.ts) — Supabase client untuk Server Components/Actions (cookie-based).
- [src/lib/supabase/admin.ts](src/lib/supabase/admin.ts) — Supabase client dengan secret key (server-only, bypass RLS).
- [src/lib/microsoft-graph/](src/lib/microsoft-graph/) — auth app-only + fetch pesan channel.
- [src/lib/ai/classify-report.ts](src/lib/ai/classify-report.ts) — klasifikasi laporan via LLM sendiri (endpoint kompatibel OpenAI chat completions).
- [src/lib/teams-sync.ts](src/lib/teams-sync.ts) — `fetchRawMessages()` (tarik & simpan mentah, tanpa LLM) dan `classifyPendingMessages()` (klasifikasi AI + pencocokan respons), baca `MS_TEAM_ID`/`MS_CHANNEL_ID` dari env.
- [src/app/api/sync/teams/route.ts](src/app/api/sync/teams/route.ts) — endpoint sync (kedua langkah berurutan) untuk penjadwalan otomatis opsional.
- [src/app/dashboard/sync-actions.ts](src/app/dashboard/sync-actions.ts) — server action `fetchMessagesAction` & `classifyPendingAction`.
- [src/components/TeamsSyncPanel.tsx](src/components/TeamsSyncPanel.tsx) — dua tombol + status masing-masing langkah.
- [src/proxy.ts](src/proxy.ts) — refresh session + proteksi route (Next.js 16 proxy convention).
- [src/app/login](src/app/login) — halaman & server action login (satu-satunya rute auth publik).
- [src/app/dashboard/users/new](src/app/dashboard/users/new) — halaman Tambah Pengguna (terproteksi, tidak publik).
- [src/app/dashboard](src/app/dashboard) — halaman terproteksi, agregasi data laporan.
- [src/components/Logo.tsx](src/components/Logo.tsx) — logo PadiUMKM, dipakai di login & header dashboard.

## Keterbatasan yang perlu diketahui

- **Ganti channel = ganti env var.** Karena `MS_TEAM_ID`/`MS_CHANNEL_ID`
  dikonfigurasi lewat environment variable, mengganti channel yang disync
  butuh update `.env.local` (atau env var di hosting) + restart/redeploy —
  tidak ada UI untuk menggantinya on-the-fly.
- **Definisi "respons"**: hanya balasan pertama dari akun yang terdaftar di
  `support_team_members` yang dihitung. Balasan dari pelapor sendiri atau
  orang lain di luar daftar itu diabaikan.
- **Klasifikasi AI tidak 100% akurat** — nama kategori bisa sedikit
  bervariasi untuk isu yang sebenarnya sama (mis. "login-timeout" vs
  "login-lambat"), yang bisa memecah hitungan "isu berulang". Bisa
  ditingkatkan nanti dengan normalisasi kategori atau daftar kategori tetap.
- **Dua langkah manual** — data di dashboard hanya seakurat terakhir kali
  kamu klik kedua tombol. "Tarik dari Teams" tidak otomatis memicu "Proses
  dengan AI" (dan sebaliknya) — sengaja dipisah supaya kamu yang
  mengontrol kapan biaya LLM dikeluarkan.
- **Backlog pesan lama saat pertama kali pakai**: kalau channel sudah
  punya banyak histori, "Tarik dari Teams" akan menyimpan semuanya sebagai
  data mentah (gratis), tapi "Proses dengan AI" akan berhenti di
  `MAX_AI_CLASSIFICATIONS_PER_SYNC` pesan per klik — klik beberapa kali
  (atau naikkan nilai env-nya) sampai angka "menunggu diklasifikasi" jadi
  nol.

## Migrasi dari versi sebelumnya

- **Kalau pernah pakai halaman Pengaturan** (`/dashboard/settings`, tabel
  `sync_settings`) — halaman itu sudah dihapus, channel sekarang murni dari
  env var. Tabelnya boleh dihapus:
  ```sql
  drop table if exists public.sync_settings;
  ```
- **Kalau pernah pakai tombol tunggal "Sync sekarang"** (sebelum dipisah
  jadi dua langkah) — tabel `bug_reports` versi lama tidak punya kolom
  `raw_message_id` dan tabel `teams_raw_messages` belum ada. Jalankan ini
  sebelum menjalankan ulang `supabase/schema_teams.sql`:
  ```sql
  alter table public.bug_reports add column if not exists raw_message_id uuid;
  ```
