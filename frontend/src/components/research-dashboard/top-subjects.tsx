import { projectEvidenceOverview } from "@/lib/research-dashboard/home-presentation";
import { ResearchSubjectLink } from "./research-subject-link";

type Subject = ReturnType<typeof projectEvidenceOverview>["topSubjects"][number];

export function TopSubjects({ subjects, theme, date }: { subjects: Subject[]; theme: string; date: string }) {
  return (
    <section aria-labelledby="top-subjects-heading" className="py-6">
      <div className="flex items-end justify-between gap-4">
        <h2 id="top-subjects-heading" className="text-xl font-semibold">Top Subjects</h2>
        <span className="text-xs text-slate-500">Persisted backend order</span>
      </div>
      {subjects.length ? (
        <ol className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          {subjects.map((subject) => (
            <li key={subject.code}>
              <ResearchSubjectLink code={subject.code} name={subject.name} theme={theme} date={date}
                resolvedHref={subject.href}
                ariaLabel={"Open " + subject.name + " research snapshot"}
                className="block min-h-24 border border-slate-300 p-3 outline-offset-2 transition-colors hover:border-cyan-700 focus-visible:outline-2 motion-reduce:transition-none">
                <span className="flex items-center justify-between gap-2 font-mono text-xs text-slate-500"><span>#{subject.rank}</span><span>{subject.rating}</span></span>
                <strong className="mt-2 block text-sm">{subject.name}</strong>
                <span className="mt-1 block font-mono text-xs text-slate-500">{subject.code} / {subject.final_score.toFixed(3)}</span>
              </ResearchSubjectLink>
            </li>
          ))}
        </ol>
      ) : <p className="mt-3 text-sm text-slate-500">No persisted subjects are available.</p>}
    </section>
  );
}
