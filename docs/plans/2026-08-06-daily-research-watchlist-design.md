# Daily Research Watchlist Design

## Goal

Upgrade the existing `SignalsSection` into a daily, evidence-based research watchlist while preserving real stock output and avoiding trading-instruction language.

## Data source and selection

- Reuse `GET /daily-report/advisor` through the existing frontend helper.
- Select READY candidates first, preserving the Advisor response order.
- Fill remaining slots from CONFIRM candidates, preserving their response order.
- Stop at five candidates. If fewer than five exist, show the real count.
- Never fill from WAIT or AVOID and never create mock candidates.

## Frontend mapping

- Company: candidate `name`.
- Theme: candidate `labels`; fall back to report-level `theme` only when labels are absent.
- Why Selected: controlled copy derived from research state, theme overlap, and ordinal rank.
- Evidence Summary: controlled copy derived only from labels, `primary_label_count`, and candidate ranking score.
- Research Confidence: the ranking score, explicitly labeled as a candidate-ranking research confidence score rather than a probability.
- Risk Factors: controlled research-language translation derived from the existing risk/trigger category; raw trading-oriented prose is never rendered.

## UI and states

- Replace the current signal feed in place; retain section snap behavior and `RevealSection`.
- Keep the existing dark glass visual language and responsive layout.
- Provide honest loading, unavailable, and empty states.
- No filters, trade actions, target prices, position advice, stop-loss instructions, or mock content.

## Scope

Only the existing Signals section, frontend Advisor types/adapter, and focused frontend tests are changed. Backend and all Three.js/Hero files remain untouched.

## Verification

- Focused adapter tests cover ordering, five-item cap, insufficient candidates, fallbacks, and prohibited-language isolation.
- Run all existing focused tests and `tsc --noEmit`.
- Confirm the diff contains no backend, 3D, camera, or tooltip changes.
