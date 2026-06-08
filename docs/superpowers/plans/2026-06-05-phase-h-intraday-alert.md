# Phase H Intraday Alert Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a backend intraday alert engine that turns existing Theme Alpha analysis outputs into deduplicated, Feishu-ready alert events.

**Architecture:** The engine consumes the structured Advisor report, produces normalized alert dicts, saves them into a dedicated SQLite table, and optionally sends one batched Feishu card. It does not alter frontend behavior or existing `signals` semantics.

**Tech Stack:** Python 3.12, SQLite, Pandas, existing Theme Alpha engines.

---

### Task 1: Tests First

**Files:**
- Create: `test_alert.py`

- [ ] Write standalone tests for alert generation from a synthetic Advisor report.
- [ ] Verify RED by running `python -m theme_alpha.test_alert` and confirming import failure for `theme_alpha.engines.alert`.

### Task 2: Configuration and Database

**Files:**
- Create: `config/alert.json`
- Modify: `config/__init__.py`
- Modify: `database/db.py`

- [ ] Add alert thresholds and Feishu settings.
- [ ] Add `load_alert_config()`.
- [ ] Add `alert_events` table, indexes, `save_alert_events()`, and `query_alert_events()`.

### Task 3: Alert Engine

**Files:**
- Create: `engines/alert.py`

- [ ] Implement `generate_alerts_from_report()`.
- [ ] Implement `build_and_save_intraday_alerts()`.
- [ ] Implement Feishu card generation and optional sending.

### Task 4: Pipeline Integration

**Files:**
- Modify: `main.py`

- [ ] Add Phase H after Advisor Report.
- [ ] Update step count from 12 to 13.

### Task 5: Verification and Commit

- [ ] Run `python -m theme_alpha.test_alert`.
- [ ] Run regression tests for Advisor, News, Insight, Execution, Label, Analyst.
- [ ] Run syntax checks and `git diff --check`.
- [ ] Commit as `feat: add phase h intraday alert engine`.
