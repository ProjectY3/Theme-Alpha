import { redirect } from "next/navigation";
import { resolveLegacyPageRoute } from "@/lib/research-dashboard/home-presentation";

export default async function SignalsPage({ searchParams }: PageProps<"/signals">) {
  const destination = resolveLegacyPageRoute("/signals", await searchParams);
  redirect(destination);
}
