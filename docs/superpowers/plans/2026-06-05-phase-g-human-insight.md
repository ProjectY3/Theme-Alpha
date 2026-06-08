# Phase G Human Insight Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a structured human insight layer that lets analyst/research/manual views influence Advisor context safely.

**Architecture:** Add `engines/insight.py` and `config/insight.json`, persist results in `human_insights`, and let `engines/advisor.py` query active insights by theme/date. Keep insights context-only in Phase G: they shape summary/risk/confidence but do not override execution actions.

**Tech Stack:** Python 3.12, Pandas, SQLite, existing theme config/concepts, existing Advisor Engine.

---

### Task 1: Database And Config

**Files:**
- Modify: `theme_alpha/database/db.py`
- Modify: `theme_alpha/config/__init__.py`
- Create: `theme_alpha/config/insight.json`

- [ ] Create `human_insights` table and indexes.
- [ ] Add `save_human_insights(theme, date, rows)` and `query_human_insights(theme=None, date=None, active_only=True, limit=20)`.
- [ ] Add `load_insight_config()`.

### Task 2: Insight Engine

**Files:**
- Create: `theme_alpha/engines/insight.py`
- Test: `theme_alpha/test_insight.py`

- [ ] Implement `analyze_insight_item(item, theme='AI', date=None)`.
- [ ] Implement `analyze_insight_items(items, theme='AI', date=None)`.
- [ ] Implement `build_and_save_human_insights(items, theme='AI', date=None)`.
- [ ] Implement `load_insight_items_from_json(path)`.

### Task 3: Advisor Integration

**Files:**
- Modify: `theme_alpha/engines/advisor.py`
- Test: `theme_alpha/test_insight.py`

- [ ] Auto-load persisted active insights when explicit `human_insights` is None.
- [ ] Add insight counts and conflict warning to Advisor summary.
- [ ] Add insight section to Advisor markdown and Feishu card.
- [ ] Keep action buckets unchanged.

### Task 4: Verification And Commit

- [ ] Run `python -m theme_alpha.test_insight`.
- [ ] Run `python -m theme_alpha.test_advisor`.
- [ ] Run `python -m theme_alpha.test_news`.
- [ ] Run existing A/B/C tests.
- [ ] Commit with `feat: add phase g human insight engine`.

---

## Self-Review
- Spec coverage: persistence, mapping, scoring, Advisor integration, conflict safety, and tests are covered.
- Placeholder scan: no placeholders remain.
- Type consistency: insight keys match database helpers, engine output, and Advisor integration.
