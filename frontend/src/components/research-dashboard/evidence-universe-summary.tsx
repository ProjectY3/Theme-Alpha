import { projectEvidenceOverview } from "@/lib/research-dashboard/home-presentation";

type Summary = ReturnType<typeof projectEvidenceOverview>["summary"];

function coverageLabel(metric: Summary["coverage"][keyof Summary["coverage"]]) {
  return String(metric.observed) + "/" + String(metric.expected);
}

export function EvidenceUniverseSummary({ summary }: { summary: Summary }) {
  return (
    <section
      aria-labelledby="evidence-universe-heading"
      className="border-y border-slate-300 py-5"
    >
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(18rem,.6fr)]">
        <div>
          <h2
            id="evidence-universe-heading"
            className="text-3xl font-semibold tracking-tight"
          >
            Exact-date evidence universe
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-600">
            Research state {summary.researchState} for {summary.researchDate}.
            Rankings and links below preserve persisted backend order.
          </p>
        </div>
        <dl className="grid grid-cols-2 gap-x-5 gap-y-2 text-sm">
          <Coverage label="Stocks" value={coverageLabel(summary.coverage.stock_rows)} />
          <Coverage label="Scores" value={coverageLabel(summary.coverage.score_rows)} />
          <Coverage label="Indices" value={coverageLabel(summary.coverage.market_indices)} />
          <Coverage label="Theme index" value={coverageLabel(summary.coverage.theme_index)} />
        </dl>
      </div>
      {summary.warnings.length > 0 ? (
        <ul className="mt-4 space-y-1 text-sm text-amber-800">
          {summary.warnings.map((warning, index) => (
            <li key={String(index) + "-" + warning}>{warning}</li>
          ))}
        </ul>
      ) : (
        <p className="mt-4 text-sm text-slate-500">
          No persisted root warning for this snapshot.
        </p>
      )}
    </section>
  );
}

function Coverage({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3 border-b border-slate-200 py-1">
      <dt className="text-slate-500">{label}</dt>
      <dd className="font-mono font-semibold">{value}</dd>
    </div>
  );
}
