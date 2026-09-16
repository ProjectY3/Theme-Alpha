"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { fetchThemes, fetchThemeStocks } from "@/lib/api";
import {
  createConfiguredSearchRequestGuard,
  loadConfiguredResearchCatalog,
  resolveConfiguredSearchAria,
  resolveConfiguredSearchInteraction,
  searchConfiguredResearchCatalog,
  type ConfiguredResearchCatalog,
  type ConfiguredSearchInteractionEvent,
  type ConfiguredSearchInteractionState,
} from "@/lib/research-dashboard/configured-research-search";
import type { HomepageLocale } from "@/lib/research-dashboard/homepage-locale";
import styles from "@/components/homepage-jawad/jawad-homepage.module.css";

const EMPTY_CATALOG: ConfiguredResearchCatalog = Object.freeze({ themes: Object.freeze([]), subjects: Object.freeze([]) });
const INITIAL_INTERACTION: ConfiguredSearchInteractionState = Object.freeze({ open: false, query: "", activeIndex: -1 });

const COPY = {
  zh: {
    label: "已配置研究对象与主题", placeholder: "搜索研究对象 / 主题",
    loading: "正在载入已配置研究范围…", empty: "当前配置中没有可搜索的研究对象或主题。",
    noMatches: "当前研究范围未覆盖该对象。", error: "暂时无法载入已配置研究范围。",
    partial: "部分已配置主题暂时不可用；结果仅来自已载入配置。",
    retry: "重试", theme: "主题", subject: "研究对象",
  },
  en: {
    label: "Configured research subjects and themes", placeholder: "Search research subjects / themes",
    loading: "Loading the configured research scope…",
    empty: "No research subjects or themes are available in the current configuration.",
    noMatches: "The current research scope does not cover this subject.",
    error: "The configured research scope is temporarily unavailable.",
    partial: "Some configured themes are unavailable; results include only loaded configuration.",
    retry: "Retry", theme: "Theme", subject: "Research subject",
  },
} as const;

export type ConfiguredResearchSearchCopy = Readonly<{
  label: string;
  placeholder: string;
  loading: string;
  empty: string;
  noMatches: string;
  error: string;
  partial: string;
  retry: string;
  theme: string;
  subject: string;
}>;

type LoadState = "idle" | "loading" | "ready" | "partial" | "empty" | "error";

export function ConfiguredResearchSearch({
  locale,
  date,
  targetId = "configured-research-search",
  inputId = "configured-research-search-input",
  copy: copyOverride,
  providedCatalog,
}: {
  locale: HomepageLocale;
  date: string;
  targetId?: string;
  inputId?: string;
  copy?: ConfiguredResearchSearchCopy;
  providedCatalog?: ConfiguredResearchCatalog;
}) {
  const copy = copyOverride ?? (providedCatalog ? {
    ...COPY[locale],
    label: locale === 'zh' ? '搜索已发布股票' : 'Search published stocks',
    placeholder: locale === 'zh' ? '输入股票名称或代码' : 'Enter a stock name or code',
    loading: locale === 'zh' ? '正在读取已发布股票…' : 'Loading published stocks…',
    empty: locale === 'zh' ? '当前没有已发布股票可供搜索。' : 'No published stocks are available to search.',
    noMatches: locale === 'zh' ? '已发布股票中没有匹配项。' : 'No matching published stock.',
    error: locale === 'zh' ? '已发布股票暂时无法读取。' : 'Published stocks are temporarily unavailable.',
    subject: locale === 'zh' ? '股票' : 'Stock',
  } : COPY[locale]);
  const listboxId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const suppressFocusOpenRef = useRef(false);
  const loadPromiseRef = useRef<Promise<void> | null>(null);
  const resultRefs = useRef<Array<HTMLAnchorElement | null>>([]);
  const [guard] = useState(() => createConfiguredSearchRequestGuard());
  const [loadedState, setState] = useState<LoadState>("idle");
  const [loadedCatalog, setCatalog] = useState<ConfiguredResearchCatalog>(EMPTY_CATALOG);
  const catalog=providedCatalog??loadedCatalog;
  const state:LoadState=providedCatalog?(providedCatalog.subjects.length||providedCatalog.themes.length?'ready':'empty'):loadedState;
  const [interaction, setInteraction] = useState<ConfiguredSearchInteractionState>(INITIAL_INTERACTION);

  useEffect(() => {
    guard.activate();
    return () => guard.deactivate();
  }, [guard]);

  const ensureLoaded = useCallback(() => {
    if(providedCatalog)return Promise.resolve();
    if (state !== "idle" && state !== "error") return loadPromiseRef.current ?? Promise.resolve();
    if (loadPromiseRef.current) return loadPromiseRef.current;
    setState("loading");
    const ticket = guard.begin();
    const pending = loadConfiguredResearchCatalog({ date, locale, fetchThemes, fetchThemeStocks, signal: ticket.signal })
      .then((result) => {
        ticket.commit(() => {
          setCatalog(result.catalog);
          setState(result.state);
        });
      })
      .catch(() => {
        ticket.commit(() => {
          setCatalog(EMPTY_CATALOG);
          setState("error");
        });
      })
      .finally(() => {
        ticket.commit(() => { loadPromiseRef.current = null; });
      });
    loadPromiseRef.current = pending;
    return pending;
  }, [date, guard, locale, state, providedCatalog]);

  const results = searchConfiguredResearchCatalog(catalog, interaction.query).slice(0, 8);
  const optionIds = results.map((result) => `${listboxId}-${result.kind}-${result.id}`);
  const aria = resolveConfiguredSearchAria(interaction, listboxId, optionIds);

  const transition = (event: ConfiguredSearchInteractionEvent) => {
    const next = resolveConfiguredSearchInteraction(interaction, event, results.length);
    setInteraction(next.state);
    return next;
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement | HTMLAnchorElement>) => {
    if (event.key === "Escape") {
      event.preventDefault();
      const next = transition({ type: "ESCAPE" });
      if (next.focusInput && event.currentTarget !== inputRef.current) {
        suppressFocusOpenRef.current = true;
        inputRef.current?.focus();
      }
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      void ensureLoaded();
      const next = transition({ type: event.key === "ArrowDown" ? "ARROW_DOWN" : "ARROW_UP" });
      if (event.currentTarget !== inputRef.current && next.state.activeIndex >= 0) {
        resultRefs.current[next.state.activeIndex]?.focus();
      }
      return;
    }
    if (event.key === "Enter") {
      const next = transition({ type: "ENTER" });
      if (next.activateIndex !== undefined) {
        event.preventDefault();
        resultRefs.current[next.activateIndex]?.click();
      }
    }
  };

  return (
    <div
      id={targetId}
      tabIndex={-1}
      className={styles.configuredSearch}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) transition({ type: "BLUR" });
      }}
    >
      <label className={styles.configuredSearchLabel} htmlFor={inputId}>{copy.label}</label>
      <input
        ref={inputRef}
        id={inputId}
        className={styles.configuredSearchInput}
        type="search"
        role="combobox"
        aria-autocomplete="list"
        aria-controls={aria.controls}
        aria-expanded={aria.expanded}
        aria-activedescendant={aria.activeDescendant}
        autoComplete="off"
        value={interaction.query}
        placeholder={copy.placeholder}
        onFocus={() => {
          if (suppressFocusOpenRef.current) {
            suppressFocusOpenRef.current = false;
            return;
          }
          transition({ type: "FOCUS" });
          void ensureLoaded();
        }}
        onClick={() => {
          transition({ type: "FOCUS" });
          void ensureLoaded();
        }}
        onChange={(event) => transition({ type: "QUERY", query: event.target.value })}
        onKeyDown={handleKeyDown}
      />
      <div
        data-configured-search-popup
        hidden={!interaction.open}
        className={styles.configuredSearchPanel}
      >
        <div data-configured-search-status>
          {state === "loading" ? <p role="status">{copy.loading}</p> : null}
          {state === "error" ? (
            <div role="alert">
              <p>{copy.error}</p>
              <button className={styles.configuredSearchTrigger} type="button" onClick={() => void ensureLoaded()}>{copy.retry}</button>
            </div>
          ) : null}
          {state === "partial" ? <p role="status">{copy.partial}</p> : null}
          {state === "empty" ? <p role="status">{copy.empty}</p> : null}
          {(state === "ready" || state === "partial") && interaction.query.trim() && results.length === 0 ? (
            <p role="status">{copy.noMatches}</p>
          ) : null}
        </div>
        <div
          id={listboxId}
          role="listbox"
          aria-label={copy.label}
          className={styles.configuredSearchResults}
        >
          {results.map((result, index) => (
            // Each option remains a native link so Tab, click, and modified-click
            // keep canonical navigation while arrow/Enter enhance the combobox.
            <Link
              key={`${result.kind}-${result.id}`}
              id={optionIds[index]}
              role="option"
              aria-selected={index === interaction.activeIndex}
              ref={(node) => { resultRefs.current[index] = node; }}
              className={styles.configuredSearchResult}
              href={result.href}
              onFocus={() => transition({ type: "RESULT_FOCUS", index })}
              onKeyDown={handleKeyDown}
            >
              <span>{result.kind === "theme" ? copy.theme : copy.subject}</span>
              <strong>{result.name}</strong>
              {result.kind === "subject" ? <small>{result.code} · {result.themeName}</small> : null}
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}
