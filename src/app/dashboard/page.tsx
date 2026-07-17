import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { logoutAction } from "./actions";
import WeeklyActivityChart from "@/components/WeeklyActivityChart";
import RecurringIssuesList from "@/components/RecurringIssuesList";
import TeamsSyncPanel from "@/components/TeamsSyncPanel";
import DateRangeFilter from "@/components/DateRangeFilter";
import Logo from "@/components/Logo";

const MAX_RANGE_DAYS = 366;
const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;

function formatDateKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function formatDisplayDate(dayKey: string): string {
  const d = new Date(`${dayKey}T00:00:00.000Z`);
  return d.toLocaleDateString("id-ID", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

function formatDayLabel(dayKey: string): string {
  const d = new Date(`${dayKey}T00:00:00.000Z`);
  return `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

function toDateKey(iso: string) {
  return iso.slice(0, 10);
}

function buildDateRange(fromKey: string, toKey: string): string[] {
  const days: string[] = [];
  const cur = new Date(`${fromKey}T00:00:00.000Z`);
  const end = new Date(`${toKey}T00:00:00.000Z`);
  while (cur.getTime() <= end.getTime()) {
    days.push(formatDateKey(cur));
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return days;
}

// Terima ?from=YYYY-MM-DD&to=YYYY-MM-DD dari query string. Default 7 hari
// terakhir kalau tidak ada/tidak valid; tukar posisi kalau kebalik; batasi
// maksimum rentang supaya query & chart tidak membengkak.
function resolveDateRange(params: { from?: string; to?: string }): { from: string; to: string } {
  const today = new Date();
  const todayKey = formatDateKey(today);
  const defaultFromDate = new Date(today);
  defaultFromDate.setUTCDate(defaultFromDate.getUTCDate() - 6);
  const defaultFromKey = formatDateKey(defaultFromDate);

  let fromKey = params.from && DATE_KEY_RE.test(params.from) ? params.from : defaultFromKey;
  let toKey = params.to && DATE_KEY_RE.test(params.to) ? params.to : todayKey;

  if (fromKey > toKey) {
    [fromKey, toKey] = [toKey, fromKey];
  }

  const fromDate = new Date(`${fromKey}T00:00:00.000Z`);
  const toDate = new Date(`${toKey}T00:00:00.000Z`);
  const rangeDays = Math.round((toDate.getTime() - fromDate.getTime()) / 86_400_000) + 1;

  if (rangeDays > MAX_RANGE_DAYS) {
    const clamped = new Date(toDate);
    clamped.setUTCDate(clamped.getUTCDate() - (MAX_RANGE_DAYS - 1));
    fromKey = formatDateKey(clamped);
  }

  return { from: fromKey, to: toKey };
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string }>;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select("username")
    .eq("id", user.id)
    .maybeSingle();

  const channelConfigured = Boolean(process.env.MS_TEAM_ID && process.env.MS_CHANNEL_ID);

  const { count: pendingCount } = await supabase
    .from("teams_raw_messages")
    .select("id", { count: "exact", head: true })
    .eq("channel_id", process.env.MS_CHANNEL_ID ?? "")
    .is("reply_to_id", null)
    .is("processed_at", null);

  const { from: fromKey, to: toKey } = resolveDateRange(await searchParams);
  const fromISO = `${fromKey}T00:00:00.000Z`;
  const toISO = `${toKey}T23:59:59.999Z`;

  const { data: reports } = await supabase
    .from("bug_reports")
    .select("reported_at, response_time_seconds, category")
    .eq("is_bug_report", true)
    .gte("reported_at", fromISO)
    .lte("reported_at", toISO)
    .order("reported_at", { ascending: true });

  const hasTeamsData = (reports?.length ?? 0) > 0;
  const rows = reports ?? [];

  const days = buildDateRange(fromKey, toKey);
  const countsByDay = new Map<string, number>();
  const responseTimesByDay = new Map<string, number[]>();
  const countsByCategory = new Map<string, number>();

  for (const row of rows) {
    const dayKey = toDateKey(row.reported_at);
    countsByDay.set(dayKey, (countsByDay.get(dayKey) ?? 0) + 1);

    if (row.response_time_seconds != null) {
      const list = responseTimesByDay.get(dayKey) ?? [];
      list.push(row.response_time_seconds);
      responseTimesByDay.set(dayKey, list);
    }

    if (row.category) {
      countsByCategory.set(row.category, (countsByCategory.get(row.category) ?? 0) + 1);
    }
  }

  const dailyReportData = days.map((day) => ({
    label: formatDayLabel(day),
    value: countsByDay.get(day) ?? 0,
  }));

  const dailyResponseTimeData = days.map((day) => {
    const times = responseTimesByDay.get(day) ?? [];
    const avgMinutes =
      times.length === 0 ? 0 : Math.round(times.reduce((a, b) => a + b, 0) / times.length / 60);
    return { label: formatDayLabel(day), value: avgMinutes };
  });

  const recurringIssues = [...countsByCategory.entries()]
    .filter(([, count]) => count > 1)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([category, count]) => ({ category, count }));

  const allResponseTimes = rows
    .map((r) => r.response_time_seconds)
    .filter((v): v is number => v != null);
  const avgResponseMinutes =
    allResponseTimes.length === 0
      ? null
      : Math.round(allResponseTimes.reduce((a, b) => a + b, 0) / allResponseTimes.length / 60);

  const periodHint = `${formatDisplayDate(fromKey)} – ${formatDisplayDate(toKey)}`;

  const statTiles = [
    {
      label: "Menunggu diklasifikasi",
      value: String(pendingCount ?? 0),
      hint: "pesan mentah, belum diproses AI",
    },
    {
      label: "Total laporan",
      value: String(rows.length),
      hint: periodHint,
    },
    {
      label: "Rata-rata waktu respons",
      value: avgResponseMinutes != null ? `${avgResponseMinutes} mnt` : "-",
      hint: periodHint,
    },
    {
      label: "Isu berulang",
      value: String(recurringIssues.length),
      hint: `kategori muncul >1x, ${periodHint}`,
    },
  ];

  return (
    <main className="min-h-screen bg-[var(--background)]">
      <div style={{ background: "var(--brand-gradient)" }} className="h-1" />
      <header className="flex items-center justify-between border-b border-black/10 bg-white px-6 py-4">
        <div className="flex items-center gap-4">
          <Logo height={28} />
          <div>
            <p className="text-sm text-[#52514e]">Selamat datang,</p>
            <p className="font-medium text-[#0b0b0b]">
              {profile?.username ?? user.email}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <Link
            href="/dashboard/users/new"
            className="text-sm text-gray-600 hover:text-[var(--brand-primary)] hover:underline"
          >
            Tambah Pengguna
          </Link>
          <form action={logoutAction}>
            <button
              type="submit"
              className="rounded-md border border-gray-300 px-3 py-1.5 text-sm font-medium text-gray-700 hover:bg-gray-50"
            >
              Keluar
            </button>
          </form>
        </div>
      </header>

      <div className="mx-auto max-w-5xl space-y-6 px-6 py-8">
        <div>
          <p className="text-sm font-medium text-gray-900">Sumber data Microsoft Teams</p>
          <p className="mb-3 text-xs text-gray-500">
            {channelConfigured
              ? "Channel dikonfigurasi lewat environment variable (MS_TEAM_ID/MS_CHANNEL_ID)."
              : "MS_TEAM_ID/MS_CHANNEL_ID belum diisi — lihat README untuk cara mengisinya."}
          </p>
          {channelConfigured && <TeamsSyncPanel pendingCount={pendingCount ?? 0} />}
        </div>

        {!hasTeamsData && channelConfigured && (
          <div className="rounded-lg border border-dashed border-black/20 bg-white p-5 text-sm text-[#52514e]">
            Belum ada laporan tersimpan untuk periode ini. Klik &quot;Tarik
            dari Teams&quot;, lalu &quot;Proses dengan AI&quot; di atas, atau
            perlebar rentang tanggal di bawah.
          </div>
        )}

        <DateRangeFilter from={fromKey} to={toKey} />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-4">
          {statTiles.map((tile) => (
            <div
              key={tile.label}
              className="rounded-lg border border-black/10 bg-white p-5 border-t-2"
              style={{ borderTopColor: "var(--brand-primary)" }}
            >
              <p className="text-xs text-[#898781]">{tile.label}</p>
              <p className="mt-2 text-2xl font-semibold text-[#0b0b0b]">{tile.value}</p>
              <p className="mt-1 text-xs text-[#898781]">{tile.hint}</p>
            </div>
          ))}
        </div>

        <WeeklyActivityChart
          title="Jumlah Laporan Harian"
          subtitle={`${periodHint}, dari channel Microsoft Teams`}
          data={dailyReportData}
        />

        <WeeklyActivityChart
          title="Rata-rata Waktu Respons Harian"
          subtitle="Dalam menit, dihitung dari balasan pertama anggota tim support"
          data={dailyResponseTimeData}
          valueFormatter={(v) => `${v}m`}
        />

        <RecurringIssuesList issues={recurringIssues} periodLabel={periodHint} />
      </div>
    </main>
  );
}
