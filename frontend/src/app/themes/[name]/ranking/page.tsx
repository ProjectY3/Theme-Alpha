import { redirect } from "next/navigation";
import { resolveLegacyPageRoute } from "@/lib/research-dashboard/home-presentation";

export default async function ThemeRankingPage({ params, searchParams }: PageProps<"/themes/[name]/ranking">) {
  const { name } = await params;
  const destination = resolveLegacyPageRoute("/themes/" + encodeURIComponent(name) + "/ranking", await searchParams);
  redirect(destination);
}
