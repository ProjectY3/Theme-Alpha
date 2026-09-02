export function ResearchConditionsSection() {
  return (
    <section
      id="signals"
      tabIndex={-1}
      className="scroll-mt-20 border-y border-slate-200 bg-white px-4 py-12 text-slate-950 sm:px-6 lg:px-10"
    >
      <div className="mx-auto max-w-7xl">
        <p className="font-mono text-xs uppercase tracking-[0.18em] text-sky-700">
          Research Conditions
        </p>
        <h2 className="mt-3 text-3xl font-semibold tracking-tight">
          No system-level persisted condition records
        </h2>
        <p className="mt-3 max-w-3xl text-sm leading-6 text-slate-600">
          Company rule evaluations are not promoted into a universe-level condition. This section
          remains intentionally empty until an exact-date system record exists.
        </p>
      </div>
    </section>
  );
}
