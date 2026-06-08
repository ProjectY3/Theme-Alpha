# Phase H Intraday Alert Engine Spec

## Goal
Build a minimal intraday alert engine that converts existing Advisor, Execution, Rotation, News, and Human Insight data into structured alert events.

## Scope
- Backend only.
- No frontend layout changes.
- No daemon or real broker/trading integration.
- Alerts must be deterministic, deduplicated, queryable, and optionally Feishu-pushable.

## Inputs
- Advisor report: mainlines, intraday READY/CONFIRM/AVOID, news_signals, human_insights.
- Existing SQLite data through Advisor Engine.

## Outputs
- SQLite table: alert_events.
- Python engine: engines/alert.py.
- Optional Feishu card using FEISHU_WEBHOOK_URL.
- Main pipeline step after Advisor Report.

## Alert Types
- MAINLINE: market/mainline label update.
- READY_STOCK: actionable READY candidate.
- CONFIRM_WATCH: watch candidate waiting for trigger.
- RISK_AVOID: risk/avoid candidate.
- NEWS: high-impact news signal.
- INSIGHT: high-conviction human analyst view.

## Guardrails
- Do not invent stocks. Stock alerts only use codes/names in Advisor report.
- Deduplicate by stable dedupe_key.
- Empty data returns an empty list, not an exception.
- Feishu push is batched to avoid frequency limits.
