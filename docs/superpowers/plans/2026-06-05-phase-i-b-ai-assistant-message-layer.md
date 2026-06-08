# Phase I-B AI Assistant Message Layer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a deterministic AI assistant message layer for pre-market planning, intraday reminders, and after-close review.

**Architecture:** Add a backend translation layer over existing Advisor and Alert outputs, persist normalized assistant messages, expose them through FastAPI, and render a compact assistant feed on the Next.js home page. The first version is deterministic and focused on trading-assistant messages.

**Tech Stack:** Python 3.12, SQLite, Pandas, FastAPI, Next.js, TypeScript, existing Theme Alpha engines.

---

### Task 1: Backend Message Contract And Persistence

**Files:**
- Modify: `database/db.py`
- Test: `test_assistant.py`

- [ ] Write a failing test that imports `save_assistant_messages()` and `query_assistant_messages()` from `theme_alpha.database.db`, saves two duplicate assistant rows, and expects one deduped row.
- [ ] Add `assistant_messages` table in `init_db()` with columns `id`, `date`, `theme`, `session`, `priority`, `title`, `body`, `action`, `reason`, `code`, `name`, `source`, `dedupe_key`, `payload`, `status`, and `created_at`.
- [ ] Add indexes for `(theme, date)`, `session`, `priority`, and `status`.
- [ ] Implement `save_assistant_messages(theme, date, rows)` using `INSERT OR IGNORE`.
- [ ] Implement `query_assistant_messages(theme=None, date=None, session=None, status=None, limit=50)`.
- [ ] Run `python -m theme_alpha.test_assistant` and verify the persistence test passes.

### Task 2: Assistant Engine

**Files:**
- Create: `engines/assistant.py`
- Test: `test_assistant.py`

- [ ] Add failing tests for `generate_pre_market_messages()`, `generate_intraday_messages()`, and `generate_post_market_messages()` using synthetic Advisor and Alert dictionaries.
- [ ] Implement message helpers with deterministic plain-language output.
- [ ] Implement `build_assistant_messages(theme="AI", date=None, session="all", persist=True)`.
- [ ] Ensure fallback messages are returned when Advisor or alerts are empty.
- [ ] Run `python -m theme_alpha.test_assistant` and verify all assistant tests pass.

### Task 3: API Integration

**Files:**
- Create: `api/routers/assistant.py`
- Modify: `api/app.py`
- Test: `test_assistant.py`

- [ ] Add failing direct-call tests for `assistant_messages()` and `generate_assistant_messages()`.
- [ ] Create `GET /assistant/messages` with filters `theme`, `date`, `session`, `status`, and `limit`.
- [ ] Create `POST /assistant/generate` with `theme`, `date`, and `session`.
- [ ] Register the assistant router in `api/app.py`.
- [ ] Run `python -m theme_alpha.test_assistant`.

### Task 4: Frontend Assistant Feed

**Files:**
- Modify: `frontend/src/lib/api.ts`
- Create: `frontend/src/components/sections/assistant-section.tsx`
- Modify: `frontend/src/app/page.tsx`
- Modify: `frontend/src/components/sections/snap-scroll.tsx`

- [ ] Add `AssistantMessage` type and `fetchAssistantMessages()` helper.
- [ ] Create `AssistantSection` with session filter buttons and message rows for priority, title, body, action, and reason.
- [ ] Insert Assistant section between Report and Signals on the home page.
- [ ] Add `section-assistant` to snap-scroll section IDs.
- [ ] Run targeted lint, TypeScript, and production build.

### Task 5: Verification And Commit

- [ ] Run `python -m theme_alpha.test_assistant`.
- [ ] Run `python -m theme_alpha.test_alert`.
- [ ] Run `npm.cmd run test:market-overview`.
- [ ] Run `node node_modules\typescript\bin\tsc --noEmit`.
- [ ] Run targeted `npm.cmd run lint`.
- [ ] Run `npm.cmd run build`.
- [ ] Run `git diff --check`.
- [ ] Stage only Phase I-B files.
- [ ] Commit with `feat: add ai assistant message layer`.

## Self-Review

- Spec coverage: Covers assistant sessions, persistence, API, frontend feed, and fallback behavior.
- Placeholder scan: No TBD/TODO placeholders.
- Type consistency: Uses `AssistantMessage`, `session`, `priority`, `dedupe_key`, and `assistant_messages` consistently across backend, API, and frontend.
