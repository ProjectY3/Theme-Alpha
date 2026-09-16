import { projectEvidenceOverview } from "@/lib/research-dashboard/home-presentation";
import { ResearchSubjectLink } from "./research-subject-link";

type Subject = ReturnType<typeof projectEvidenceOverview>["topSubjects"][number];

export function TopSubjects({ subjects, theme, date }: { subjects: Subject[]; theme: string; date: string }) {
  return (
    <section aria-labelledby="top-subjects-heading" className="py-6">
      <div className="flex items-end justify-between gap-4">
        <div><p className="experience-kicker">Top Subjects</p><h2 id="top-subjects-heading" className="experience-heading mt-2 text-xl">Current Candidates</h2></div>
        <span className="text-xs text-[var(--experience-ink-muted)]">Leading subjects in the current ranking</span>
      </div>
      {subjects.length ? (
        <ol className="experience-rule mt-3 divide-y border-y">
          {subjects.map((subject) => (
            <li key={subject.code}>
              <ResearchSubjectLink code={subject.code} name={subject.name} theme={theme} date={date}
                resolvedHref={subject.href}
                ariaLabel={"Open " + subject.name + " research snapshot"}
                className="grid min-h-11 grid-cols-[3rem_minmax(0,1fr)_auto] items-center gap-3 py-3 outline-offset-2 focus-visible:outline-2">
                <span className="font-mono text-xs text-[var(--experience-ink-muted)]">#{subject.rank}</span>
                <span><strong className="block text-sm">{subject.name}</strong><span className="font-mono text-xs text-[var(--experience-ink-muted)]">{subject.code}</span></span>
                <span className="font-mono text-xs text-[var(--experience-ink-muted)]">{subject.rating} · {subject.final_score.toFixed(3)}</span>
              </ResearchSubjectLink>
            </li>
          ))}
        </ol>
      ) : <p className="mt-3 text-sm text-slate-500">No current candidates are available.</p>}
    </section>
  );
}
