import type { EvidenceWorkspace, RankingItem } from "../research-evidence/contract";
import { buildStockDetailHref, resolveLegacyRoute } from "./navigation";

type OverviewWorkspace = Pick<
  EvidenceWorkspace,
  "research_date" | "research_state" | "coverage" | "ranking" | "warnings"
>;

type SubjectContext = { theme: string; date: string };

export function researchSubjectHref({
  code,
  theme,
  date,
}: SubjectContext & { code: string }) {
  return buildStockDetailHref({ code, theme, date, anchor: "evidence-summary" });
}

export function projectResearchSubject(
  subject: { code?: string | null; name?: string | null },
  context: SubjectContext,
) {
  const code = subject.code?.trim() ?? "";
  const name = subject.name?.trim() || code || "Uncoded research subject";
  return {
    code: code || null,
    name,
    href: /^\d{6}$/.test(code)
      ? researchSubjectHref({ ...context, code })
      : null,
  };
}

function projectRankingItem(
  item: RankingItem,
  context: SubjectContext,
) {
  const subject = projectResearchSubject(item, context);
  return {
    ...item,
    href: subject.href,
  };
}

export function projectEvidenceOverview(
  workspace: OverviewWorkspace,
  theme: string,
) {
  const context = { theme, date: workspace.research_date };
  const items = workspace.ranking.items.map((item) =>
    projectRankingItem(item, context),
  );
  return {
    summary: {
      researchDate: workspace.research_date,
      researchState: workspace.research_state,
      coverage: workspace.coverage,
      warnings: workspace.warnings.map((warning) => warning.message),
    },
    total: workspace.ranking.total,
    items,
    topSubjects: items.slice(0, 5),
  };
}

export function resolveLegacyPageRoute(
  pathname: string,
  query: Record<string, string | string[] | undefined>,
) {
  const search = new URLSearchParams();
  for (const name of ["theme", "date", "stock"] as const) {
    const value = query[name];
    if (Array.isArray(value)) value.forEach((item) => search.append(name, item));
    else if (value !== undefined) search.append(name, value);
  }
  return resolveLegacyRoute({
    pathname: pathname + (search.size ? "?" + search.toString() : ""),
  });
}
