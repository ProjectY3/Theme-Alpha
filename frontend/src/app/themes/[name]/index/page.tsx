import { redirect } from "next/navigation";
import { resolveLegacyPageRoute } from "@/lib/research-dashboard/home-presentation";

export default async function ThemeIndexPage({ params, searchParams }: PageProps<"/themes/[name]/index">) {
  const { name } = await params;
  const destination = resolveLegacyPageRoute("/themes/" + encodeURIComponent(name) + "/index", await searchParams);
  redirect(destination);
}
