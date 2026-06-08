# Phase E Advisor Engine Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a deterministic Advisor Engine that turns existing Theme Alpha signals into intraday advice, after-close watch plans, Feishu-ready markdown, and web-displayable JSON.

**Architecture:** Add a focused `engines/advisor.py` aggregation layer on top of existing Analyst, Rotation, and Execution outputs. Keep news and human insights as structured optional inputs in the data contract, with empty defaults in Phase E. Expose Advisor output through the existing report router and daily report JSON so the frontend can display text without UI redesign.

**Tech Stack:** Python 3.12, Pandas, SQLite, FastAPI, Next.js existing fetch layer, existing Feishu webhook flow.

---

### Task 1: Advisor Config And Engine

**Files:**
- Create: `theme_alpha/config/advisor.json`
- Create: `theme_alpha/engines/advisor.py`
- Modify: `theme_alpha/config/__init__.py`
- Test: `theme_alpha/test_advisor.py`

- [ ] **Step 1: Add config loader**

Add `load_advisor_config()` in `theme_alpha/config/__init__.py` returning `config/advisor.json`.

- [ ] **Step 2: Create advisor config**

Create limits and text settings: `ready_limit`, `confirm_limit`, `avoid_limit`, `mainline_limit`, `report_output_path`, `feishu_enabled`, and `webhook_env_var`.

- [ ] **Step 3: Implement Advisor Engine**

Create functions:
- `collect_advisor_inputs(theme, date=None, human_insights=None, news_signals=None)`
- `build_advisor_report(theme, date=None, human_insights=None, news_signals=None)`
- `advisor_to_markdown(report)`
- `generate_advisor_report(theme, date=None, push_feishu=True, output_path=None)`
- `generate_advisor_feishu_card(report, report_path=None)`

- [ ] **Step 4: Write synthetic tests**

Use a temporary database and synthetic rows for label strength, execution signals, stock scores, and market status. Assert no invented stocks, READY/CONFIRM/AVOID sections exist, markdown contains the selected stocks, and empty data returns a safe low-confidence report.

- [ ] **Step 5: Run tests**

Run `python -m theme_alpha.test_advisor` and existing A-D smoke tests.

### Task 2: Pipeline And API Integration

**Files:**
- Modify: `theme_alpha/main.py`
- Modify: `theme_alpha/api/routers/reports.py`
- Modify: `theme_alpha/engines/daily_report.py`

- [ ] **Step 1: Add Advisor pipeline step**

Call `generate_advisor_report(theme, push_feishu=True)` after Analyst Report and before generic reports.

- [ ] **Step 2: Add API endpoint**

Add `GET /daily-report/advisor?theme=AI&date=...&format=json|markdown`.

- [ ] **Step 3: Add advisor block to daily report JSON**

Daily report should include a compact `advisor` field with `summary`, `mainlines`, `ready`, `confirm`, `avoid`, and `after_close_plan`.

- [ ] **Step 4: Verify API functions directly**

Import the router functions in a smoke test or use direct calls to ensure the JSON contract works without starting a server.

### Task 3: Existing Web Display Integration

**Files:**
- Modify: `theme_alpha/frontend/src/lib/api.ts`
- Modify: `theme_alpha/frontend/src/components/sections/report-section.tsx`

- [ ] **Step 1: Add frontend type**

Extend `DailyReport` with optional `advisor` fields.

- [ ] **Step 2: Use Advisor summary in existing analysis card**

Keep the same card and animation flow. If `report.advisor.summary` exists, display that plus brief READY/CONFIRM/AVOID counts. Fall back to existing generated analysis.

- [ ] **Step 3: Verify TypeScript build**

Run `npm run build` or `npm run lint` if available.

### Task 4: Commit

**Files:**
- All files above

- [ ] **Step 1: Run verification**

Run Python tests and compile checks.

- [ ] **Step 2: Stage only Phase E files**

Stage Advisor files, config, tests, API/report integration, frontend text integration, and docs.

- [ ] **Step 3: Commit**

Commit with `feat: add phase e advisor engine`.

---

## Self-Review
- Spec coverage: Advisor Engine, Feishu, web display, human/news placeholders, and no UI redesign are covered.
- Placeholder scan: no implementation placeholder remains; Phase F/G scope is explicitly excluded.
- Type consistency: Advisor report keys are consistent across engine, API, daily report, and frontend contract.
