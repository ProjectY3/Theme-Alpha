"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { EvidenceWorkspace } from "@/lib/research-evidence/contract";
import { fetchStockDetail } from "@/lib/api";
import {
  projectWorkspaceRelatedCandidateSnapshot,
  projectWorkspaceRelatedCandidates,
  resolveWorkspaceRelatedRequestState,
  type WorkspaceRelatedRequestState,
} from "@/lib/research-dashboard/unified-home-presentation";
import { getWorkspaceCopy, type WorkspaceLocale } from "./workspace-locale";
import styles from "./workspace.module.css";

export function RelatedCandidates({
  workspace,
  locale,
}: {
  workspace: EvidenceWorkspace;
  locale: WorkspaceLocale;
}) {
  const presentation = useMemo(
    () => projectWorkspaceRelatedCandidates(workspace, locale),
    [workspace, locale],
  );
  const copy = getWorkspaceCopy(locale).relatedCandidates;
  const ownerKey = [
    workspace.selected_company.subject.code,
    workspace.theme.name,
    workspace.research_date,
    locale,
    presentation.items.map((item) => item.code).join(","),
  ].join(":");
  const [loaded, setLoaded] = useState<Readonly<{
    ownerKey: string;
    status: "loading" | WorkspaceRelatedRequestState;
    items: readonly NonNullable<ReturnType<typeof projectWorkspaceRelatedCandidateSnapshot>>[];
  }>>({ ownerKey, status: presentation.items.length === 0 ? "unavailable" : "loading", items: [] });

  useEffect(() => {
    if (presentation.items.length === 0) {
      return;
    }
    const controller = new AbortController();
    let current = true;

    void Promise.allSettled(
      presentation.items.map((item) => fetchStockDetail(item.code, 60, controller.signal)),
    ).then((results) => {
      if (!current || controller.signal.aborted) return;
      const items = results.flatMap((result, index) => {
        if (result.status !== "fulfilled") return [];
        const projected = projectWorkspaceRelatedCandidateSnapshot(
          presentation.items[index],
          result.value,
          workspace,
        );
        return projected ? [projected] : [];
      });
      const rejectedCount = results.filter((result) => result.status === "rejected").length;
      setLoaded({
        ownerKey,
        status: resolveWorkspaceRelatedRequestState(
          presentation.items.length,
          rejectedCount,
          items.length,
        ),
        items: Object.freeze(items),
      });
    });

    return () => {
      current = false;
      controller.abort();
    };
  }, [ownerKey, presentation, workspace]);

  const current = presentation.items.length === 0
    ? { ownerKey, status: "unavailable" as const, items: [] as const }
    : loaded.ownerKey === ownerKey
    ? loaded
    : { ownerKey, status: "loading" as const, items: [] as const };
  const formatChange = (value: number) => new Intl.NumberFormat(
    locale === "zh" ? "zh-CN" : "en-US",
    { signDisplay: "always", minimumFractionDigits: 2, maximumFractionDigits: 2 },
  ).format(value);
  const dataState = current.items.length > 0
    ? "REAL_PRODUCT_DATA"
    : current.status === "loading"
      ? "DATA_CONNECTION_PENDING"
      : "UNAVAILABLE_INSUFFICIENT";

  return (
    <section
      className={styles.relatedCandidates}
      data-related-candidates
      data-related-pane
      data-related-candidate-count={current.items.length}
      data-related-candidate-order={current.items.map((item) => item.code).join(",")}
      data-related-load-state={current.status}
      data-data-state={dataState}
      aria-labelledby="related-candidates-heading"
    >
      <div className={styles.relatedCandidatesIntro}>
        <h2 id="related-candidates-heading" className={styles.relatedCandidatesTitle}>{copy.title}</h2>
        {current.items.length === 0 && <p className={styles.relatedCandidatesState} role="status">{current.status === "loading" ? copy.loading : copy.unavailable}</p>}
      </div>
      {current.items.length > 0 && (
        <ol className={styles.relatedCandidateList}>
          {current.items.map((item) => (
            <li key={item.code} className={styles.relatedCandidateItem}>
              <div className={styles.relatedCandidateIdentity}>
                <div className={styles.relatedCandidateName}>
                  <span>{item.name}</span>
                  <span>{item.code}</span>
                </div>
                <div className={styles.relatedCandidateMeta}>
                  <span data-related-theme={item.theme}>{item.theme}</span>
                  <span data-related-change-date={item.date}>
                    {item.date} · {formatChange(item.changePct)}%
                  </span>
                </div>
              </div>
              <div className={styles.relatedCandidateAction}>
                <Link className={styles.relatedCandidateLink} href={item.href}>
                  {copy.switchSubject}
                </Link>
              </div>
            </li>
          ))}
        </ol>
      )}
      <a className={styles.relatedCandidateLink} data-related-search-escape href="#workspace-configured-search">
        {copy.searchOther}
      </a>
    </section>
  );
}
