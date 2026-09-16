"use client";

import { ConfiguredResearchSearch } from "@/components/research-dashboard/configured-research-search";
import { buildConfiguredSearchOwnerKey } from "@/lib/research-dashboard/configured-research-search";
import { buildHomeSectionHref, buildStockWorkspaceLocaleHref } from "@/lib/research-dashboard/navigation";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  getWorkspaceNavigationCopy,
  type WorkspaceLocale,
} from "./workspace-locale";
import styles from "./workspace.module.css";

type WorkspaceNavigationProps = Readonly<{
  date: string;
  locale: WorkspaceLocale;
  theme: string;
}>;

export function WorkspaceNavigation({ date, locale, theme }: WorkspaceNavigationProps) {
  const copy = getWorkspaceNavigationCopy(locale);
  const router = useRouter();
  const switchLocale = (nextLocale: WorkspaceLocale) => {
    router.push(buildStockWorkspaceLocaleHref(window.location.href, nextLocale));
  };

  return (
    <div className={styles.workspaceNavigation}>
      <Link
        data-secondary-back
        href={buildHomeSectionHref({ theme, date, lang: locale, section: "evidence-overview" })}
        className={styles.workspaceBack}
      >
        {locale === "zh" ? "返回" : "Back"}
      </Link>
      <div className={styles.workspaceNavigationActions}>
        <ConfiguredResearchSearch
          key={buildConfiguredSearchOwnerKey(date, locale)}
          locale={locale}
          date={date}
          targetId="workspace-configured-search"
          inputId="workspace-configured-search-input"
          copy={copy.searchCopy}
        />
        <div data-product-locale-control role="group" aria-label={copy.language} className={styles.workspaceLocaleControl}>
          {(["zh", "en"] as const).map((nextLocale) => (
            <button key={nextLocale} type="button" aria-pressed={locale === nextLocale} onClick={() => switchLocale(nextLocale)} className={styles.workspaceLocaleButton}>
              {nextLocale === "zh" ? "中" : "EN"}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
