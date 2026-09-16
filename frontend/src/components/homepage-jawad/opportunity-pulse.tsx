"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { HomepageLocale } from "@/lib/research-dashboard/homepage-locale";
import {
  buildOpportunityPulseRequestIdentity,
  completeOpportunityPulseRequest,
  parseOpportunityPulseRequestIdentity,
  type OpportunityPulseLoadResult,
  type OpportunityPulseSeed,
} from "@/lib/research-dashboard/opportunity-pulse";
import { fetchResearchEvidence } from "@/lib/research-evidence/client";
import styles from "./jawad-homepage.module.css";

export type PulseState =
  | Readonly<{ kind: "loading" }>
  | OpportunityPulseLoadResult;

export function OpportunityPulse({
  theme,
  researchDate,
  locale,
  seeds,
}: Readonly<{
  theme: string;
  researchDate: string;
  locale: HomepageLocale;
  seeds: readonly OpportunityPulseSeed[];
}>) {
  const [state, setState] = useState<PulseState>({ kind: "loading" });
  const requestIdentity = buildOpportunityPulseRequestIdentity({ theme, researchDate, locale, seeds });

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    const request = parseOpportunityPulseRequestIdentity(requestIdentity);

    void completeOpportunityPulseRequest(
      request,
      controller.signal,
      fetchResearchEvidence,
      () => active,
      (result) => setState(result),
    );

    return () => {
      active = false;
      controller.abort();
    };
  }, [requestIdentity]);

  return <OpportunityPulseView locale={locale} state={state} />;
}

export function OpportunityPulseView({ locale, state, onNavigate }: Readonly<{
  locale: HomepageLocale;
  state: PulseState;
  onNavigate?: (href: string, code: string) => void;
}>) {
  const title = locale === "zh" ? "当前值得关注" : "Worth Watching Now";
  const scope = locale === "zh"
    ? "已发布股票 · 同日价格快照"
    : "Published stocks · same-date price snapshot";
  const unavailable = locale === "zh"
    ? "暂无可展示的同日股票价格。"
    : "No same-date stock prices are available to display.";
  const failed = locale === "zh"
    ? "已发布股票暂时无法读取。"
    : "Published stocks are temporarily unavailable.";

  return (
    <section data-opportunity-pulse className={styles.opportunityPulse} aria-labelledby="opportunity-pulse-title">
      <h2 id="opportunity-pulse-title" className={styles.opportunityPulseTitle}>{title}</h2>
      <p data-opportunity-pulse-scope className={styles.opportunityPulseScope}>{scope}</p>
      {state.kind === "loading" ? (
        <p role="status" className={styles.opportunityPulseMessage}>
          {locale === "zh" ? "正在读取已发布股票…" : "Loading published stocks…"}
        </p>
      ) : state.kind === "error" ? (
        <p role="alert" className={styles.opportunityPulseMessage}>{failed}</p>
      ) : state.items.length === 0 ? (
        <p className={styles.opportunityPulseMessage}>{unavailable}</p>
      ) : (
        <ul className={styles.opportunityPulseList}>
          {state.items.slice(0, 5).map((item) => (
            <li key={item.code}>
              <Link href={item.href} className={styles.opportunityPulseLink} onNavigate={onNavigate ? event => {
                event.preventDefault();
                onNavigate(item.href, item.code);
              } : undefined}>
                <span className={styles.opportunityPulseName}>{item.name}</span>
                <span className={styles.opportunityPulseChange}>
                  {item.changePct >= 0 ? "+" : ""}{item.changePct.toFixed(2)}%
                </span>
                <span className={styles.opportunityPulseTheme}>{item.themeLabel}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
