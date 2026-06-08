# Phase I-B AI Assistant Message Layer Design

## Goal

Build a Hermes-like trading assistant layer for Theme Alpha. It turns existing Market, Advisor, and Alert outputs into plain-language assistant messages for pre-market planning, intraday reminders, and after-close review.

## Non-Goals

- No automated trade execution.
- No LLM dependency in Phase I-B; the first version is deterministic and testable.

## Product Shape

The user experience is a message stream, not a report. Each message should answer one practical question:

- What is happening?
- Why does it matter?
- What should I watch next?
- What invalidates the idea?

Language should be short and direct, like: "先看大盘能不能稳住，再看主线掉不掉队，最后看个股能不能站回关键位。"

## Message Sessions

- `pre_market`: before the open. Summarizes market state, active mainlines, watchlist names, and discipline.
- `intraday`: during market hours. Converts alert events into actionable reminders.
- `post_market`: after the close. Summarizes what worked, what failed, and what to watch tomorrow.

## Message Contract

Each assistant message contains:

- `date`
- `theme`
- `session`: `pre_market`, `intraday`, or `post_market`
- `priority`: `critical`, `warning`, or `info`
- `title`
- `body`
- `action`
- `reason`
- optional `code` and `name`
- `source`: `market`, `advisor`, `alert`, or `system`
- `dedupe_key`
- `payload`
- `status`: default `new`

## Architecture

Add `engines/assistant.py` as a translation layer over existing outputs. It does not invent stocks. It consumes `build_advisor_report()` and `query_alert_events()`, generates normalized assistant message dictionaries, persists them in `assistant_messages`, and exposes them through a new `/assistant/messages` API.

The frontend adds an assistant section to the home flow. It shows session filters and a compact message feed with priority, title, body, action, and invalidation/reason text.

## Error Handling

If Advisor data is missing, the assistant returns a conservative system message: market data is insufficient, keep position small, and wait for clearer signals. If no alerts exist during intraday, it returns a quiet "no fresh trigger" message instead of an empty panel.

## Testing

Backend tests use synthetic Advisor reports and alert rows. They verify:

- messages are generated for all three sessions;
- no invented stock appears;
- critical/warning priority maps from alert severity;
- persistence is deduplicated by `dedupe_key`;
- missing data returns a safe low-confidence message.

Frontend verification uses TypeScript, targeted lint, and production build.
