"use client";
import { useEffect, useRef, useState } from "react";
import type { EvidenceWorkspace } from "@/lib/research-evidence/contract";
import { projectKeyEventsPresentation } from "@/lib/research-dashboard/key-events";
import { getWorkspaceCopy, type WorkspaceLocale } from "@/components/research-workspace/workspace-locale";
import {
  reconcileKeyEventsReveal,
  type KeyEventsRevealState,
} from "./key-events-reveal";
import {
  buildKeyEventActionLabel,
  resolveKeyEventChartTarget,
  type KeyEventActionMode,
} from "./key-events-action";
import styles from "./key-events.module.css";

interface KeyEventsProps {
  workspace: EvidenceWorkspace;
  locale: WorkspaceLocale;
  inspectableDates: readonly string[];
  onLocateDate: (date: string, mode: KeyEventActionMode) => void;
}

export function KeyEvents({ workspace, locale, inspectableDates, onLocateDate }: KeyEventsProps) {
  const events = projectKeyEventsPresentation(workspace, locale);
  const copy = getWorkspaceCopy(locale).timeline;
  const root = useRef<HTMLDivElement>(null);
  const [revealState, setRevealState] = useState<KeyEventsRevealState>("pending");

  useEffect(() => {
    if (revealState === "final") return;
    const node = root.current;
    if (!node) return;

    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    let observer: IntersectionObserver | null = null;

    const reconcile = (input: { reduced: boolean; intersecting: boolean }) => {
      setRevealState((current) => reconcileKeyEventsReveal(current, input));
    };
    const handleMotionChange = (event: MediaQueryListEvent) => {
      reconcile({ reduced: event.matches, intersecting: false });
    };

    media.addEventListener("change", handleMotionChange);
    reconcile({ reduced: media.matches, intersecting: false });

    if (!media.matches) {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            reconcile({ reduced: false, intersecting: true });
            observer?.disconnect();
          }
        },
        { threshold: 0.15 },
      );
      observer.observe(node);
    }

    return () => {
      media.removeEventListener("change", handleMotionChange);
      observer?.disconnect();
    };
  }, [revealState]);

  return (
    <div
      ref={root}
      className={styles.timeline}
      data-key-events
      data-reveal-state={revealState}
      data-key-event-count={events.length}
      data-key-event-density={events.length === 1 ? "sparse" : "standard"}
      data-data-state={events.length > 0 ? "REAL_PRODUCT_DATA" : workspace.research_state === "INSUFFICIENT" ? "UNAVAILABLE_INSUFFICIENT" : "DATA_CONNECTION_PENDING"}
    >
      <h2 className="experience-heading mt-1 text-2xl">{copy.title}</h2>
      {events.length ? (
        <ol className={styles.list} aria-label={copy.title}>
          {events.map((event, index) => (
            <KeyEventRow
              key={event.id}
              event={event}
              index={index}
              researchDate={workspace.research_date}
              inspectableDates={inspectableDates}
              onLocateDate={onLocateDate}
              copy={copy}
            />
          ))}
        </ol>
      ) : (
        <p className={styles.empty}>{copy.empty}</p>
      )}
    </div>
  );
}

function KeyEventRow({
  event,
  index,
  researchDate,
  inspectableDates,
  onLocateDate,
  copy,
}: {
  event: ReturnType<typeof projectKeyEventsPresentation>[number];
  index: number;
  researchDate: string;
  inspectableDates: readonly string[];
  onLocateDate: (date: string, mode: KeyEventActionMode) => void;
  copy: ReturnType<typeof getWorkspaceCopy>["timeline"];
}) {
  const chartTarget = resolveKeyEventChartTarget(event.date, researchDate, inspectableDates);
  return (
    <li
      className={styles.item}
      style={{ "--event-index": index } as React.CSSProperties}
    >
      <div className={styles.primary}>
        <div>
          <p className={styles.title}>{event.title}</p>
          <p className={styles.meta}>
            {event.date} · {copy.eventDate}
          </p>
        </div>
        {chartTarget && (
          <button
            type="button"
            className={styles.inspect}
            data-timeline-action-mode={chartTarget.mode}
            data-timeline-action-date={chartTarget.date}
            aria-label={buildKeyEventActionLabel(
              copy.inspect,
              event.title,
              event.date,
              index + 1,
              copy.ordinalPrefix,
              copy.ordinalSuffix,
            )}
            onClick={() => onLocateDate(chartTarget.date, chartTarget.mode)}
          >
            {copy.inspect}
          </button>
        )}
      </div>
    </li>
  );
}
