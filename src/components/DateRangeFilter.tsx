import Link from "next/link";

type DateRangeFilterProps = {
  from: string;
  to: string;
};

function formatDateKey(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function presetHref(days: number): string {
  const to = new Date();
  const from = new Date();
  from.setUTCDate(from.getUTCDate() - (days - 1));
  return `/dashboard?from=${formatDateKey(from)}&to=${formatDateKey(to)}`;
}

const PRESETS = [
  { label: "7 hari", days: 7 },
  { label: "30 hari", days: 30 },
  { label: "90 hari", days: 90 },
];

export default function DateRangeFilter({ from, to }: DateRangeFilterProps) {
  return (
    <div className="rounded-lg border border-black/10 bg-white p-5">
      <p className="mb-3 text-sm font-medium text-gray-900">Rentang tanggal laporan</p>

      <form method="get" className="flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor="from" className="mb-1 block text-xs font-medium text-gray-700">
            Dari
          </label>
          <input
            id="from"
            name="from"
            type="date"
            defaultValue={from}
            max={to}
            required
            className="rounded-md border border-gray-300 px-3 py-1.5 text-sm focus:border-[var(--brand-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)]"
          />
        </div>
        <div>
          <label htmlFor="to" className="mb-1 block text-xs font-medium text-gray-700">
            Sampai
          </label>
          <input
            id="to"
            name="to"
            type="date"
            defaultValue={to}
            min={from}
            required
            className="rounded-md border border-gray-300 px-3 py-1.5 text-sm focus:border-[var(--brand-primary)] focus:outline-none focus:ring-1 focus:ring-[var(--brand-primary)]"
          />
        </div>
        <button
          type="submit"
          className="rounded-md bg-[var(--brand-primary)] px-3 py-1.5 text-sm font-medium text-white hover:bg-[var(--brand-primary-hover)]"
        >
          Terapkan
        </button>
      </form>

      <div className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs">
        {PRESETS.map((preset) => (
          <Link
            key={preset.label}
            href={presetHref(preset.days)}
            className="text-[var(--brand-primary)] hover:underline"
          >
            {preset.label} terakhir
          </Link>
        ))}
      </div>
    </div>
  );
}
