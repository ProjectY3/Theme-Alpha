import { Suspense } from "react";
import { redirect } from "next/navigation";
import { FullRankingClient } from "@/components/research-dashboard/full-ranking-client";
import { resolveLegacyPageRoute } from "@/lib/research-dashboard/home-presentation";
import { buildFullRankingHref } from "@/lib/research-dashboard/navigation";
import { getFullRankingCopy, resolveProductRouteLocale } from "@/lib/research-dashboard/homepage";

export default async function ThemeRankingPage({ params, searchParams }: PageProps<"/themes/[name]/ranking">) {
  const { name } = await params;
  const query = await searchParams;

  if (Array.isArray(query.date)) throw new Error("ambiguous repeated date context");
  if (Array.isArray(query.stock)) throw new Error("ambiguous repeated stock context");
  if (Array.isArray(query.theme)) throw new Error("ambiguous repeated theme context");
  const locale = resolveProductRouteLocale(
    `/themes/${encodeURIComponent(name)}/ranking`,
    Array.isArray(query.lang) ? query.lang : query.lang === undefined ? [] : [query.lang],
  );

  const stock = query.stock;
  if (stock !== undefined) {
    redirect(resolveLegacyPageRoute(
      "/themes/" + encodeURIComponent(name) + "/ranking",
      { ...query, lang: locale },
    ));
  }

  if (query.theme !== undefined && query.theme !== name) {
    throw new Error("theme conflict");
  }
  const date = query.date;
  buildFullRankingHref({ theme: name, date, lang: locale });

  return (
    <Suspense fallback={<FullRankingLoading locale={locale} />}>
      <FullRankingClient theme={name} date={date} locale={locale} />
    </Suspense>
  );
}

function FullRankingLoading({ locale }: { locale: "zh" | "en" }) {
  const copy = getFullRankingCopy(locale);
  return (
    <div data-full-ranking-state="suspense" className="mx-auto min-h-screen max-w-[1540px] px-4 py-24 sm:px-6">
      <div role="status" className="min-h-72 animate-pulse border border-slate-200 bg-white p-8 text-sm text-slate-500 motion-reduce:animate-none">
        <h1 className="text-xl font-semibold text-slate-950">{copy.loadingTitle}</h1>
        <p className="mt-2">{copy.suspenseDetail}</p>
      </div>
    </div>
  );
}
