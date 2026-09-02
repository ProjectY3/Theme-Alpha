import { ResearchSystemClient } from "@/components/research-dashboard/research-system-client";
import { resolveHomepageContext } from "@/lib/research-dashboard/homepage";

export default async function HomePage({ searchParams }: { searchParams: Promise<{ theme?: string | string[]; date?: string | string[] }> }) {
  const query = await searchParams;
  const { theme, date } = resolveHomepageContext(query);
  return <ResearchSystemClient theme={theme} date={date} />;
}
