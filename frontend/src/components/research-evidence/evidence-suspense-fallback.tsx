import { getHomepageCopy, type HomepageLocale } from "@/lib/research-dashboard/homepage-locale";

export function EvidenceSuspenseFallback({ locale }: { locale: HomepageLocale }) {
  const copy = getHomepageCopy(locale).request;
  return (
    <div
      role="status"
      className="mx-auto min-h-[60vh] max-w-[1600px] animate-pulse px-4 py-24 text-sm text-muted-foreground motion-reduce:animate-none sm:px-6 lg:px-8"
    >
      <h1 id="request-suspense-heading" className="text-xl font-semibold text-foreground">
        {copy.loading}
      </h1>
      <p className="mt-2">{copy.loadingSnapshot}</p>
    </div>
  );
}
