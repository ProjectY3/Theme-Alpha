# Phase E Advisor Engine Design

## Goal
Theme Alpha's primary goal is to improve trading decisions by turning existing theme, rotation, execution, news, and human insight inputs into actionable intraday and after-close advice.

## Scope For Phase E
Phase E builds the Advisor Engine as a decision aggregation layer. It does not scrape news yet, does not parse research reports yet, and does not redesign the frontend. News and human insight are modeled as structured input slots so Phase F and Phase G can plug in later without changing the advisor contract.

## Existing Inputs
- Theme scoring and stock final scores
- Label strength from Label Engine
- Execution signals from Execution Engine
- Market style and mainline labels from Rotation Engine
- Market status from Market Engine
- Analyst data pack from Analyst Report Engine

## New Output
The Advisor Engine outputs one structured report:
- conclusion: short market conclusion
- market_view: market style and risk stance
- mainlines: strongest labels and leaders
- intraday: READY, CONFIRM, WAIT, AVOID candidates
- after_close_plan: next-session watch plan and trigger conditions
- risk_notes: stocks and conditions to avoid
- human_insights: empty or supplied structured views
- news_signals: empty or supplied structured news signals
- markdown: human-readable report for Feishu and web display

## Decision Rules
The first version remains deterministic and data-grounded. READY stocks with primary-label coverage are promoted first. CONFIRM stocks become watch candidates with trigger conditions. AVOID stocks and weak labels become risk notes. Human insight and news inputs can add context but cannot invent stocks or override AVOID without data confirmation.

## Delivery
- Backend file: `theme_alpha/engines/advisor.py`
- Config file: `theme_alpha/config/advisor.json`
- API endpoint: `/daily-report/advisor`
- Existing daily report JSON includes an `advisor` block for frontend use
- Main pipeline generates and optionally pushes Advisor report to Feishu
- Existing report section displays Advisor summary text without changing page flow or 3D UI logic

## Validation
Tests use synthetic data and temporary databases. They verify that the Advisor Engine does not invent stocks, returns READY/CONFIRM/AVOID sections, generates markdown, handles empty data, and exposes the report through the daily report API contract.
