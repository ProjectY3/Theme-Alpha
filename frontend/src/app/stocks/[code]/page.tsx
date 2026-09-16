import { Suspense } from "react";
import { EvidenceSuspenseFallback } from "@/components/research-evidence/evidence-suspense-fallback";
import { StockEvidenceClient } from "@/components/research-evidence/stock-evidence-client";
import { resolveProductRouteLocale } from "@/lib/research-dashboard/homepage-locale";
import {resolveLocalRoute, type LocalQuery} from '@/lib/byod/local-route';
import {LocalStockWorkspace} from '@/components/byod/local-stock-workspace';
import {resolveProviderRoute} from '@/lib/byod/provider-route';
import {ProviderStockWorkspace} from '@/components/byod/provider-stock-workspace';

export default async function StockEvidencePage({ params, searchParams }: {
    params: Promise<{
        code: string;
    }>;
    searchParams: Promise<LocalQuery>;
}) {
    const { code } = await params;
    const query = await searchParams;
    const localRoute=resolveLocalRoute(code,query,{enabled:process.env.THEME_ALPHA_BYOD_ENABLED,origin:process.env.THEME_ALPHA_BYOD_ORIGIN});
    if(localRoute.mode!=='default')return <LocalStockWorkspace route={localRoute}/>;
    const providerRoute=resolveProviderRoute(code,query,process.env.THEME_ALPHA_PROVIDER_ENABLED);
    if(providerRoute.mode!=='default')return <ProviderStockWorkspace route={providerRoute}/>;
    const locale = resolveProductRouteLocale(
      `/stocks/${encodeURIComponent(code)}`,
      Array.isArray(query.lang) ? query.lang : query.lang === undefined ? [] : [query.lang],
    );
    return <Suspense fallback={<EvidenceSuspenseFallback locale={locale} />}><StockEvidenceClient code={code}/></Suspense>;
}
