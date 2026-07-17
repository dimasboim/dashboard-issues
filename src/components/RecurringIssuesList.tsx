type IssueCount = { category: string; count: number };

type RecurringIssuesListProps = {
  issues: IssueCount[];
  periodLabel: string;
};

export default function RecurringIssuesList({ issues, periodLabel }: RecurringIssuesListProps) {
  const max = Math.max(1, ...issues.map((i) => i.count));

  return (
    <div className="viz-root rounded-lg border border-[var(--border)] bg-[var(--surface-1)] p-5">
      <style>{`
        .viz-root {
          --surface-1: #fcfcfb;
          --text-primary: #0b0b0b;
          --text-secondary: #52514e;
          --muted: #898781;
          --grid: #e1e0d9;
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
          --series-1: #3369dc;
          --border: rgba(255,255,255,0.10);
        }
      `}</style>

      <h2 className="mb-1 text-sm font-medium text-[var(--text-primary)]">
        Isu Berulang
      </h2>
      <p className="mb-4 text-xs text-[var(--text-secondary)]">
        Kategori laporan yang muncul lebih dari sekali &mdash; {periodLabel}.
      </p>

      {issues.length === 0 ? (
        <p className="py-10 text-center text-sm text-[var(--muted)]">
          Belum ada isu berulang pada periode ini.
        </p>
      ) : (
        <ul className="space-y-3">
          {issues.map((issue) => (
            <li key={issue.category}>
              <div className="mb-1 flex items-baseline justify-between text-xs">
                <span className="text-[var(--text-primary)]">{issue.category}</span>
                <span className="text-[var(--text-secondary)]">{issue.count}x</span>
              </div>
              <div className="h-2 w-full rounded-full bg-[var(--grid)]">
                <div
                  className="h-2 rounded-full bg-[var(--series-1)]"
                  style={{ width: `${Math.max((issue.count / max) * 100, 6)}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
