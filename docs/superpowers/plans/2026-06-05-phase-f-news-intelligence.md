# Phase F News Intelligence Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a deterministic news signal layer that structures manual/external news inputs and feeds them into Advisor decisions.

**Architecture:** Add `engines/news.py` and `config/news.json`, persist results in a new `news_signals` SQLite table, and let `engines/advisor.py` query those signals by theme/date. The engine is rule-based in Phase F and accepts raw item lists instead of scraping network sources.

**Tech Stack:** Python 3.12, Pandas, SQLite, existing theme config/concepts, existing Advisor Engine.

---

### Task 1: Database And Config

**Files:**
- Modify: `theme_alpha/database/db.py`
- Modify: `theme_alpha/config/__init__.py`
- Create: `theme_alpha/config/news.json`

- [ ] Create `news_signals` table with date/theme/title/source/url/published_at/sentiment/impact_score/related_labels/related_stocks/reacted_status/validity_days/summary/implication/confidence.
- [ ] Add `save_news_signals(theme, date, rows)` and `query_news_signals(theme=None, date=None, limit=20)` helpers.
- [ ] Add `load_news_config()`.

### Task 2: News Engine

**Files:**
- Create: `theme_alpha/engines/news.py`
- Test: `theme_alpha/test_news.py`

- [ ] Implement `analyze_news_item(item, theme='AI', date=None)`.
- [ ] Implement `analyze_news_items(items, theme='AI', date=None)`.
- [ ] Implement `build_and_save_news_signals(items, theme='AI', date=None)`.
- [ ] Implement `load_news_items_from_json(path)` for future manual files.

### Task 3: Advisor Integration

**Files:**
- Modify: `theme_alpha/engines/advisor.py`
- Test: `theme_alpha/test_news.py`

- [ ] If explicit `news_signals` is None, load saved news signals for the same theme/date.
- [ ] Add news context to Advisor markdown and Feishu card.
- [ ] Keep news as context only; do not promote a stock to READY from news alone.

### Task 4: Verification And Commit

- [ ] Run `python -m theme_alpha.test_news`.
- [ ] Run `python -m theme_alpha.test_advisor`.
- [ ] Run existing A/B/C tests.
- [ ] Run `npm run build` if frontend is touched; Phase F should not touch frontend.
- [ ] Commit with `feat: add phase f news intelligence engine`.

---

## Self-Review
- Spec coverage: news signal contract, persistence, deterministic analysis, Advisor integration, and no scraping are covered.
- Placeholder scan: no placeholder work remains.
- Type consistency: `news_signals` keys match database helpers, engine output, and Advisor integration.
