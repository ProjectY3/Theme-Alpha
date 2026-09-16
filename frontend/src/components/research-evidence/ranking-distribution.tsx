"use client";

import { useRef, type KeyboardEvent } from "react";
import type { RankingItem } from "@/lib/research-evidence/contract";
import {
  moveDistributionFocus,
  projectRankingDistribution,
  rankingMarkDescription,
} from "@/lib/research-evidence/ranking-distribution";
import { getHomepageCopy, type HomepageLocale } from "@/lib/research-dashboard/homepage";

type DistributionProps = {
  items: Array<RankingItem & { href: string | null }>;
  selectedCode: string | null;
  mode?: "full" | "preview";
  total?: number;
  locale?: HomepageLocale;
};

export function RankingDistribution({ items, selectedCode, mode = "full", total, locale = "en" }: DistributionProps) {
  const refs = useRef<Array<HTMLAnchorElement | null>>([]);
  const position = useRef<HTMLParagraphElement | null>(null);
  const view = projectRankingDistribution(items, selectedCode);
  const interactiveMarks = view.marks.filter((mark) => mark.href !== null);
  const isPreview = mode === "preview";
  const localizedCopy = getHomepageCopy(locale).ranking;
  const denominator = isPreview ? total ?? view.marks.length : view.marks.length;
  const copy = isPreview ? {
    sectionLabel: localizedCopy.previewSection,
    heading: localizedCopy.previewHeading,
    supportingText: localizedCopy.previewSupporting,
    emptyHeading: localizedCopy.previewEmpty,
    emptyCount: `0 ${localizedCopy.previewSubjects}`,
    tableDescription: localizedCopy.previewTable,
    listLabel: localizedCopy.previewSubjects,
  } : {
    sectionLabel: localizedCopy.fullSection,
    heading: localizedCopy.fullHeading,
    supportingText: localizedCopy.fullSupporting,
    emptyHeading: localizedCopy.fullEmpty,
    emptyCount: localizedCopy.fullEmptyCount,
    tableDescription: localizedCopy.fullTable,
    listLabel: localizedCopy.fullSubjects,
  };
  const layoutClass = isPreview
    ? "mt-1 grid grid-cols-[repeat(auto-fit,minmax(44px,1fr))] gap-1 sm:mt-2"
    : "mt-1 grid grid-cols-[repeat(auto-fit,minmax(44px,1fr))] gap-x-0 max-lg:flex max-lg:flex-wrap sm:mt-2 sm:grid-cols-[repeat(26,minmax(0,1fr))] sm:gap-x-1 lg:grid-cols-[repeat(91,minmax(0,1fr))]";

  if (!view.marks.length) {
    return (
      <section
        aria-label={copy.sectionLabel}
        className="border-y border-slate-300 bg-white px-3 py-3"
      >
        <h2 className="text-sm font-semibold">{copy.emptyHeading}</h2>
        <p className="mt-1 text-xs text-slate-500">{copy.emptyCount}</p>
      </section>
    );
  }

  const handleKey = (
    event: KeyboardEvent<HTMLAnchorElement>,
    index: number,
  ) => {
    if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {
      event.preventDefault();
      const nextIndex = moveDistributionFocus(
        index,
        event.key as "ArrowLeft" | "ArrowRight" | "Home" | "End",
        interactiveMarks.length,
      );
      const next = refs.current[nextIndex];
      event.currentTarget.tabIndex = -1;
      if (next) {
        next.tabIndex = 0;
        next.focus();
        if (position.current) position.current.textContent = "#" + interactiveMarks[nextIndex].rank + " / " + denominator;
      }
      return;
    }
    if (event.key === " ") {
      event.preventDefault();
      event.currentTarget.click();
    }
  };

  return (
    <section
      aria-label={copy.sectionLabel}
      className="border-y border-slate-300 bg-white px-3 py-2"
    >
      <div className="flex items-end justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold">{copy.heading}</h2>
          <p className="hidden text-[10px] text-slate-500 sm:block">{copy.supportingText}</p>
        </div>
        <p ref={position} className="font-mono text-sm font-semibold" aria-live="polite">
          #{view.selected?.rank ?? view.marks[0].rank} / {denominator}
        </p>
      </div>
      <span className="sr-only">
        {copy.tableDescription}
      </span>
      <ol
        aria-label={copy.listLabel}
        className={layoutClass}
      >
        {view.marks.map((mark) => {
          const description = locale === "en"
            ? rankingMarkDescription(mark, denominator)
            : `${mark.name} ${mark.code}，${localizedCopy.rank} ${mark.rank}/${denominator}，${localizedCopy.score} ${mark.score.toFixed(3)}`;
          if (!mark.href) {
            return (
              <li
                key={mark.code}
                aria-label={`${description}; ${localizedCopy.detailUnavailable}`}
                className="flex min-h-11 min-w-0 items-center justify-center max-lg:w-11"
              >
                <span aria-hidden="true" data-ranking-mark-shape className="block h-3 w-full min-w-1 border border-slate-400 bg-slate-300" />
              </li>
            );
          }
          const interactiveIndex = interactiveMarks.findIndex((candidate) => candidate.code === mark.code);
          return (
            <li key={mark.code} className="min-w-0 max-lg:w-11">
              <a
                ref={(node) => {
                  refs.current[interactiveIndex] = node;
                }}
                href={mark.href}
                tabIndex={mark.tabIndex}
                aria-current={mark.selected ? "true" : undefined}
                aria-label={description}
                title={description}
                onKeyDown={(event) => handleKey(event, interactiveIndex)}
                onFocus={() => {
                  if (position.current) position.current.textContent = "#" + mark.rank + " / " + denominator;
                }}
                className="flex min-h-11 min-w-0 items-center justify-center focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                <span
                  data-ranking-mark-shape
                  aria-hidden="true"
                  className={`block h-3 w-full min-w-1 border transition-colors duration-150 motion-reduce:transition-none ${
                    mark.selected
                      ? "rotate-45 border-cyan-950 bg-cyan-700"
                      : "border-slate-400 bg-slate-300"
                  }`}
                />
              </a>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
