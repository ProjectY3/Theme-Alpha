import { ResearchSystemClient } from "@/components/research-dashboard/research-system-client";
import { resolveHomepageContext, resolveHomepageLocale } from "@/lib/research-dashboard/homepage";
import {resolveProviderRoute} from '@/lib/byod/provider-route';
import {ProviderHomepage} from '@/components/byod/provider-homepage';

export default async function HomePage({ searchParams }: { searchParams: Promise<{ theme?: string | string[]; date?: string | string[]; lang?: string | string[] }> }) {
  const query = await searchParams;
  const providerRoute=resolveProviderRoute(null,query,process.env.THEME_ALPHA_PROVIDER_ENABLED);
  if(providerRoute.mode!=='default')return <ProviderHomepage route={providerRoute}/>;
  const { theme, date } = resolveHomepageContext(query);
  const locale = resolveHomepageLocale(query.lang);
  return <ResearchSystemClient theme={theme} date={date} locale={locale} />;
}
