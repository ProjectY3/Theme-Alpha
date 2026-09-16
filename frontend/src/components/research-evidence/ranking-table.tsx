import type { RankingItem } from "@/lib/research-evidence/contract";
import { ResearchSubjectLink } from "@/components/research-dashboard/research-subject-link";
import { FactorAvailability } from "./factor-evidence";
import { getHomepageCopy, type HomepageCopy } from "@/lib/research-dashboard/homepage";

type RankingTableProps = {
  items: Array<RankingItem & { href: string | null }>;
  total: number;
  theme: string;
  date: string;
  focusedCode?: string | null;
  heading?: string;
  onNavigate?: () => void;
  copy?: HomepageCopy["ranking"];
};

export function RankingTable({ items, total, theme, date, focusedCode = null, heading = "Full Ranking", onNavigate, copy = getHomepageCopy("en").ranking }: RankingTableProps) {
  return (
    <section id="ranking" className="scroll-mt-24 overflow-hidden border border-slate-200 bg-white">
      <div className="flex items-end justify-between border-b border-slate-200 px-4 py-3">
        <div><h2 className="text-sm font-semibold">{heading}</h2><p className="text-xs text-slate-500">{copy.relative}</p></div>
        <span className="font-mono text-xs">{total} {copy.subjects}</span>
      </div>
      <div className="hidden overflow-x-auto md:block">
        <table className="w-full min-w-[700px] border-collapse text-left text-sm">
          <caption className="sr-only">{copy.caption} {date}</caption>
          <thead className="bg-slate-50 text-[10px] uppercase tracking-wider text-slate-500"><tr><th className="px-3 py-2">{copy.rank}</th><th className="px-3 py-2">{copy.company}</th><th className="px-3 py-2">{copy.rating}</th><th className="px-3 py-2 text-right">{copy.final}</th><th className="px-3 py-2">{copy.factors}</th></tr></thead>
          <tbody>{items.map((item) => <RankingRow key={item.code} item={item} theme={theme} date={date} focused={item.code === focusedCode} onNavigate={onNavigate} copy={copy} />)}</tbody>
        </table>
      </div>
      <ol className="divide-y divide-slate-200 md:hidden">{items.map((item) => <MobileRankingItem key={item.code} item={item} theme={theme} date={date} focused={item.code === focusedCode} onNavigate={onNavigate} copy={copy} />)}</ol>
    </section>
  );
}

function RankingRow({ item, theme, date, focused, onNavigate, copy }: { item: RankingItem & { href: string | null }; theme: string; date: string; focused: boolean; onNavigate?: () => void; copy: HomepageCopy["ranking"] }) {
  return (
    <tr data-state={focused ? "focused" : undefined} className="relative border-t border-slate-100 data-[state=focused]:bg-cyan-50/70">
      <td className="px-3 py-3 font-mono font-semibold">
        {item.href && <ResearchSubjectLink code={item.code} name={item.name} theme={theme} date={date}
          resolvedHref={item.href}
          onNavigate={onNavigate}
          ariaLabel={`${copy.openRank} ${item.rank}, ${item.name} ${item.code}, ${copy.score} ${item.final_score.toFixed(3)}`}
          className="absolute inset-0 z-10 outline-offset-[-3px] focus-visible:outline-2">
          <span className="sr-only">{copy.openRank} {item.rank}, {item.name}, {copy.score} {item.final_score.toFixed(3)}</span>
        </ResearchSubjectLink>}
        <span>{item.rank}</span>
      </td>
      <td className="px-3 py-3">
        <span className="flex min-h-11 flex-col justify-center font-semibold"><span>{item.name}</span><span className="font-mono text-[10px] font-normal text-slate-500">{item.code}</span></span>
      </td>
      <td className="px-3 py-3"><span className="rounded-sm border border-slate-300 px-2 py-1 font-mono text-xs font-semibold">{item.rating}</span></td>
      <td className="px-3 py-3 text-right font-mono font-semibold">{item.final_score.toFixed(3)}</td>
      <td className="px-3 py-3"><FactorAvailability factors={item.factor_summary} /></td>
    </tr>
  );
}

function MobileRankingItem({ item, theme, date, focused, onNavigate, copy }: { item: RankingItem & { href: string | null }; theme: string; date: string; focused: boolean; onNavigate?: () => void; copy: HomepageCopy["ranking"] }) {
  return (
    <li data-state={focused ? "focused" : undefined} className="data-[state=focused]:bg-cyan-50/70">
      <ResearchSubjectLink code={item.code} name={item.name} theme={theme} date={date}
        resolvedHref={item.href}
        onNavigate={onNavigate}
        ariaLabel={`${copy.openRank} ${item.rank}, ${item.name} ${item.code}, ${copy.score} ${item.final_score.toFixed(3)}`}
        className="block min-h-11 p-4 outline-offset-2 focus-visible:outline-2">
        <div className="flex items-start justify-between gap-3"><div><span className="font-mono text-xs text-slate-500">#{item.rank} / {item.code}</span><p className="mt-1 font-semibold">{item.name}</p></div><div className="text-right"><span className="rounded-sm border border-slate-300 px-2 py-1 font-mono text-xs font-semibold">{item.rating}</span><p className="mt-2 font-mono text-sm font-semibold">{item.final_score.toFixed(3)}</p></div></div>
        <div className="mt-3"><FactorAvailability factors={item.factor_summary} /></div>
      </ResearchSubjectLink>
    </li>
  );
}
