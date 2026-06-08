# Phase F News Intelligence Engine Design

## Goal
Add a structured news intelligence layer so Theme Alpha can account for news, policy, announcements, and research-summary inputs when producing Advisor recommendations.

## Scope For Phase F
Phase F does not scrape external news sites. It accepts news items from manual input, JSON files, or future collectors, classifies them with deterministic rules, persists them as `news_signals`, and lets Advisor include them in summaries and risk/positive context.

## News Signal Contract
Each structured signal contains:
- date, theme, title, source, url, published_at
- sentiment: positive / negative / neutral
- impact_score: 0-100
- related_labels: labels matched from theme concepts and configured keywords
- related_stocks: stocks matched from theme config/concepts
- reacted_status: unknown / not_reacted / partially_reacted / reacted
- validity_days
- summary
- implication
- confidence: high / normal / low

## Decision Rules
The engine uses config-driven keyword rules. Positive keywords raise sentiment score, negative keywords lower it. Related stocks and labels are extracted by exact name matching and concept keyword matching. If a news item has no theme/stock/label relation, it is kept only if explicitly assigned a theme, and confidence is low.

## Advisor Integration
Advisor pulls latest news signals for the requested theme/date when no explicit `news_signals` argument is supplied. It adds a compact news context section to markdown and Feishu content, but does not allow news alone to recommend a stock unless Execution/Rotation data also supports it.

## Validation
Synthetic tests verify sentiment classification, stock/label mapping, save/query, no invented stocks, empty news handling, and Advisor integration.
