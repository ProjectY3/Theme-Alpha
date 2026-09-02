import { redirect } from "next/navigation";
import { resolveLegacyPageRoute } from "@/lib/research-dashboard/home-presentation";

export default async function ReportPage({ searchParams }: PageProps<"/report">) {
  const destination = resolveLegacyPageRoute("/report", await searchParams);
  redirect(destination);
}
