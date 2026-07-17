type DayValue = { label: string; value: number };

const DUMMY_DATA: DayValue[] = [
  { label: "Sen", value: 42 },
  { label: "Sel", value: 58 },
  { label: "Rab", value: 51 },
  { label: "Kam", value: 67 },
  { label: "Jum", value: 73 },
  { label: "Sab", value: 21 },
  { label: "Min", value: 15 },
];

const WIDTH = 560;
const HEIGHT = 220;
const PADDING_LEFT = 28;
const PADDING_BOTTOM = 28;
const PADDING_TOP = 24;
const BAR_GAP = 16;

type WeeklyActivityChartProps = {
  title?: string;
  subtitle?: string;
  data?: DayValue[];
  valueFormatter?: (value: number) => string;
};

export default function WeeklyActivityChart({
  title = "Aktivitas Mingguan",
  subtitle = "Data contoh (dummy) — belum terhubung ke sumber data nyata.",
  data = DUMMY_DATA,
  valueFormatter = (v) => String(v),
}: WeeklyActivityChartProps) {
  const max = Math.max(1, ...data.map((d) => d.value));
  const plotWidth = WIDTH - PADDING_LEFT;
  const plotHeight = HEIGHT - PADDING_TOP - PADDING_BOTTOM;
  const barWidth =
    (plotWidth - BAR_GAP * Math.max(data.length - 1, 0)) / Math.max(data.length, 1);

  return (
    <div className="viz-root rounded-lg border border-[var(--border)] bg-[var(--surface-1)] p-5">
      <style>{`
        .viz-root {
          --surface-1: #fcfcfb;
          --text-primary: #0b0b0b;
          --text-secondary: #52514e;
          --muted: #898781;
          --grid: #e1e0d9;
          --baseline: #c3c2b7;
          --series-1: #0f45c2;
          --border: rgba(11,11,11,0.10);
        }
        @media (prefers-color-scheme: dark) {
          :root:where(:not([data-theme="light"])) .viz-root {
            --surface-1: #1a1a19;
            --text-primary: #ffffff;
            --text-secondary: #c3c2b7;
            --muted: #898781;
            --grid: #2c2c2a;
            --baseline: #383835;
            --series-1: #3369dc;
            --border: rgba(255,255,255,0.10);
          }
        }
        :root[data-theme="dark"] .viz-root {
          --surface-1: #1a1a19;
          --text-primary: #ffffff;
          --text-secondary: #c3c2b7;
          --muted: #898781;
          --grid: #2c2c2a;
          --baseline: #383835;
          --series-1: #3987e5;
          --border: rgba(255,255,255,0.10);
        }
      `}</style>

      <h2 className="mb-1 text-sm font-medium text-[var(--text-primary)]">{title}</h2>
      <p className="mb-4 text-xs text-[var(--text-secondary)]">{subtitle}</p>

      {data.length === 0 ? (
        <p className="py-10 text-center text-sm text-[var(--muted)]">
          Belum ada data untuk periode ini.
        </p>
      ) : (
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          role="img"
          aria-label={title}
          className="w-full"
        >
          {[0, 0.25, 0.5, 0.75, 1].map((t) => {
            const y = PADDING_TOP + plotHeight * (1 - t);
            return (
              <line
                key={t}
                x1={PADDING_LEFT}
                x2={WIDTH}
                y1={y}
                y2={y}
                stroke="var(--grid)"
                strokeWidth={1}
              />
            );
          })}

          <line
            x1={PADDING_LEFT}
            x2={WIDTH}
            y1={PADDING_TOP + plotHeight}
            y2={PADDING_TOP + plotHeight}
            stroke="var(--baseline)"
            strokeWidth={1}
          />

          {data.map((d, i) => {
            const barHeight = (d.value / max) * plotHeight;
            const x = PADDING_LEFT + i * (barWidth + BAR_GAP);
            const y = PADDING_TOP + plotHeight - barHeight;

            return (
              <g key={`${d.label}-${i}`}>
                <title>{`${d.label}: ${valueFormatter(d.value)}`}</title>
                <rect
                  x={x}
                  y={y}
                  width={barWidth}
                  height={Math.max(barHeight, 2)}
                  rx={4}
                  fill="var(--series-1)"
                />
                <text
                  x={x + barWidth / 2}
                  y={y - 6}
                  textAnchor="middle"
                  fontSize={11}
                  fill="var(--text-secondary)"
                >
                  {valueFormatter(d.value)}
                </text>
                <text
                  x={x + barWidth / 2}
                  y={PADDING_TOP + plotHeight + 18}
                  textAnchor="middle"
                  fontSize={11}
                  fill="var(--muted)"
                >
                  {d.label}
                </text>
              </g>
            );
          })}
        </svg>
      )}
    </div>
  );
}
