"use client";

import { useEffect, useMemo, useRef } from "react";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import type { EvidenceWorkspace } from "@/lib/research-evidence/contract";
import {
  EVIDENCE_LIST_REVEAL_DURATION_MS,
  formatEvidenceReaderFact,
  projectWorkspaceEvidenceList,
  resolveEvidenceListRevealFrame,
} from "@/lib/research-dashboard/workspace-presentation";
import { getWorkspaceCopy, type WorkspaceLocale } from "./workspace-locale";
import styles from "./evidence-list.module.css";

type EvidenceListItem = ReturnType<typeof projectWorkspaceEvidenceList>["items"][number];

function dateText(item: EvidenceListItem, copy: ReturnType<typeof getWorkspaceCopy>["evidenceList"]) {
  if (item.dateState === "single") return `${copy.dateSingle} · ${item.dates[0]}`;
  if (item.dateState === "multiple") return `${copy.dateMultiple} · ${item.dates.join(" / ")}`;
  return copy.dateUnavailable;
}

function sourceText(item: EvidenceListItem, copy: ReturnType<typeof getWorkspaceCopy>["evidenceList"]) {
  return copy.sourceClasses[item.sourceClass];
}

export function EvidenceList({ workspace, locale }: { workspace: EvidenceWorkspace; locale: WorkspaceLocale }) {
  const reducedMotion = useReducedMotion();
  const hostRef = useRef<HTMLElement | null>(null);
  const listRef = useRef<HTMLOListElement | null>(null);
  const activatedRef = useRef(false);
  const view = useMemo(() => projectWorkspaceEvidenceList(workspace), [workspace]);
  const copy = getWorkspaceCopy(locale).evidenceList;
  const dataState = view.items.length > 0 ? "REAL_PRODUCT_DATA" : "UNAVAILABLE_INSUFFICIENT";

  useEffect(() => {
    const host = hostRef.current;
    const list = listRef.current;
    if (!host || !list) return;
    const rows = [...list.querySelectorAll<HTMLElement>("[data-evidence-list-item]")];
    let observer: IntersectionObserver | null = null;
    let animations: Animation[] = [];
    const applyFrame = (progress: number, isReducedMotion: boolean) => {
      const frame = resolveEvidenceListRevealFrame(progress, rows.length, isReducedMotion);
      host.dataset.evidenceListRevealState = frame.state;
      host.dataset.evidenceListRevealProgress = String(frame.progress);
      rows.forEach((row, index) => {
        const itemProgress = frame.itemProgress[index] ?? 1;
        row.style.opacity = String(itemProgress);
        row.style.transform = `translate3d(0, ${(1 - itemProgress) * 12}px, 0)`;
      });
    };
    if (reducedMotion) {
      activatedRef.current = true;
      applyFrame(1, true);
      return;
    }
    if (activatedRef.current) {
      applyFrame(1, false);
      return;
    }
    applyFrame(0, false);
    const activate = () => {
      if (activatedRef.current) return;
      activatedRef.current = true;
      if (observer) observer.disconnect();
      host.dataset.evidenceListRevealState = "revealing";
      animations = rows.map((row, index) => row.animate([
        { opacity: 0, transform: "translate3d(0, 12px, 0)" },
        { opacity: 1, transform: "translate3d(0, 0, 0)" },
      ], {
        delay: index * 70,
        duration: EVIDENCE_LIST_REVEAL_DURATION_MS - index * 35,
        easing: "cubic-bezier(.22,1,.36,1)",
        fill: "forwards",
      }));
      void Promise.all(animations.map((animation) => animation.finished))
        .then(() => applyFrame(1, false))
        .catch(() => {});
    };
    if (!("IntersectionObserver" in window)) {
      activate();
      return () => animations.forEach((animation) => animation.cancel());
    }
    observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) activate();
    }, { threshold: 0.15 });
    observer.observe(host);
    return () => {
      if (observer) observer.disconnect();
      animations.forEach((animation) => animation.cancel());
    };
  }, [reducedMotion, view]);

  return (
    <section
      ref={hostRef}
      className={styles.section}
      data-evidence-list-owner
      data-evidence-list-state={view.state}
      data-data-state={dataState}
      data-evidence-list-reveal-state={reducedMotion ? "final" : "initial"}
      data-evidence-list-reveal-progress={reducedMotion ? "1" : "0"}
      data-reduced-motion={reducedMotion ? "true" : "false"}
    >
      <header className={styles.header}>
        <h2>{copy.evidence}</h2>
      </header>
      {view.items.length > 0 ? (
        <ol ref={listRef} className={styles.list} aria-label={copy.evidence}>
          {view.items.map((item, index) => {
            const title = copy.evidenceItems[item.titleKind].title;
            return (
              <li
                key={`${item.id}-${index}`}
                data-evidence-list-item
                data-evidence-state={item.state}
                data-evidence-semantic={item.semantic}
              >
                <article className={styles.itemContent}>
                  <span className={styles.factBlock}>
                    <span className={styles.title}>{title}</span>
                    <span className={styles.fact}>{formatEvidenceReaderFact(item.readerFact, locale)}</span>
                  </span>
                  <span className={styles.meta}>
                    <span className={styles.date} data-evidence-date-state={item.dateState}>{dateText(item, copy)}</span>
                    <span className={styles.source} data-evidence-source-class={item.sourceClass}>{sourceText(item, copy)}</span>
                  </span>
                </article>
              </li>
            );
          })}
        </ol>
      ) : <p className={styles.empty}>{copy.empty}</p>}
    </section>
  );
}

export default EvidenceList;
