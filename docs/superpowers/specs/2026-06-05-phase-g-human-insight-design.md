# Phase G Human Insight Engine Design

## Goal
Add a structured human insight layer so top analysts, research notes, and the user's own judgment can influence Advisor output without overriding objective data or risk controls.

## Scope For Phase G
Phase G accepts structured manual insight items. It does not run an LLM to parse long reports yet. It persists analyst views, maps them to themes/labels/stocks, scores conviction and direction, and lets Advisor include the context in summary, markdown, and Feishu.

## Insight Contract
Each insight signal contains:
- date, theme, author, title, content, source_type
- view: bullish / bearish / neutral
- conviction: 1-5
- impact_score: 0-100
- related_labels and related_stocks
- validity_days
- confidence: high / normal / low
- is_active

## Decision Rules
Human insights add context and can raise Advisor confidence only when they align with existing Rotation/Execution data. A bullish insight cannot make an AVOID stock become READY. A bearish insight adds risk notes and lowers confidence when it conflicts with READY candidates.

## Advisor Integration
Advisor auto-loads persisted active insights for the requested theme/date if no explicit `human_insights` argument is supplied. It appends an insight summary to Advisor summary, adds a markdown section, and includes top insights in Feishu cards.

## Validation
Synthetic tests verify view classification, stock/label mapping, save/query, Advisor integration, no invented stocks, and no override of AVOID actions.
