"use client";

import {
  useSyncExternalStore,
  type CSSProperties,
  type MouseEvent as ReactMouseEvent,
} from "react";
import type { HomepageLocale } from "@/lib/research-dashboard/homepage-locale";
import {
  HOMEPAGE_LINK_FOCUS_EVENT,
  announceHomepageLinkFocus,
} from "@/lib/research-dashboard/homepage";
import styles from "./jawad-homepage.module.css";
import {
  applyJawadRailNavigationIntent,
  getJawadRailActiveStageSnapshot,
  subscribeToJawadRailActiveStage,
} from "./jawad-stage-progress";

const STAGES = [
  {
    href: "#research-network",
    targetId: "research-network",
    en: "NOW · Opportunity Pulse",
    zh: "NOW · 机会脉冲",
    visual: { en: "Now", zh: "机会" },
  },
  {
    href: "#theme-strength",
    targetId: "theme-strength",
    en: "WHY · Theme Context",
    zh: "WHY · 主题语境",
    visual: { en: "Why", zh: "主题" },
  },
  {
    href: "#research-subjects",
    targetId: "research-subjects",
    en: "RELATIONSHIP · Relationship Graph",
    zh: "RELATIONSHIP · 关系图谱",
    visual: { en: "Graph", zh: "关系" },
  },
] as const;

export function JawadStageRail({ locale }: { locale: HomepageLocale }) {
  const activeStage = useSyncExternalStore(
    subscribeToJawadRailActiveStage,
    getJawadRailActiveStageSnapshot,
    () => 0 as const,
  );

  const navigate = (event: ReactMouseEvent<HTMLAnchorElement>, href: string) => {
    if (
      event.button !== 0
      || event.metaKey
      || event.ctrlKey
      || event.shiftKey
      || event.altKey
    ) return;

    applyJawadRailNavigationIntent({
      currentHash: window.location.hash,
      targetHref: href,
      preventDefault: () => event.preventDefault(),
      announce: () => announceHomepageLinkFocus(href, window.location.href, (targetId) => {
        window.dispatchEvent(new CustomEvent(HOMEPAGE_LINK_FOCUS_EVENT, { detail: targetId }));
      }),
      pushHistory: () => {
        const nextUrl = new URL(href, window.location.href);
        window.history.pushState(window.history.state, "", nextUrl);
      },
    });
  };

  return (
    <nav className={styles.stageRail} aria-label={locale === "zh" ? "首页阶段" : "Homepage stages"}>
      <span
        className={styles.stageDockIndicator}
        data-active-stage={activeStage}
        style={{ "--jawad-stage-index": activeStage } as CSSProperties}
        aria-hidden="true"
      />
      {STAGES.map((stage, index) => {
        const active = activeStage === index;
        const label = stage[locale];
        const visualLabel = stage.visual[locale];
        return (
          <a
            key={stage.targetId}
            href={stage.href}
            className={styles.stageRailLink}
            aria-current={active ? "step" : undefined}
            aria-label={label}
            onClick={(event) => navigate(event, stage.href)}
          >
            <span className={styles.stageRailDot} aria-hidden="true" />
            <span className={styles.stageRailLabel}>{visualLabel}</span>
          </a>
        );
      })}
    </nav>
  );
}
