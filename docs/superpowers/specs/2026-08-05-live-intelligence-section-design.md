# Live Intelligence Section Design

## Goal

Upgrade the content of the existing `ReportSection` into a truthful, read-only view of the running Theme Alpha research system. This is a content-layer change, not a UI rewrite. This phase changes only the Live Intelligence section and its frontend data adapters.

## Scope

The section will combine existing GET endpoints:

- `/market/status` and `/market/history` for the latest market state and accessible market record count.
- `/signals` for accessible signal records.
- `/assistant/summary` and `/assistant/messages` for persisted assistant activity.
- `/daily-report/advisor` for the current READY, CONFIRM, WAIT, and AVOID research state.

The implementation may modify the existing `ReportSection`, frontend-only types or read-only fetch helpers, and focused tests. It must not replace the section with a large new component hierarchy. It must not modify the Python backend, `scene-3d`, camera, tooltip behavior, Three.js data, or unrelated sections.

## Research Language

Advisor states remain the canonical source but will be presented as research workflow states:

| Source state | Display meaning |
| --- | --- |
| READY | Ready Evidence |
| CONFIRM | Needs Confirmation |
| WAIT | Monitoring |
| AVOID | Risk Flagged |

The UI must not expose buy, sell, position sizing, stop-loss, rating, or trade-execution fields. Existing trading-terminal language is converted to research language. Advisor items may contribute aggregate counts and research-oriented summaries only.

## Layout

The existing `ReportSection` layout is adapted into four compact content areas:

1. A header with the latest available data date and market status.
2. Four research-state counters derived from the advisor response.
3. A system-scale row for market records, signal records, and research outputs.
4. An assistant-status panel showing persisted GET results only.

The current section snap structure, `RevealSection`, Tailwind/shadcn usage, and card visual language remain in place. No new animation is added and existing reveal behavior is not expanded.

## Data Truthfulness

- Market and signal counts use totals returned by existing APIs within an explicitly requested history window.
- The current API does not expose the database-wide `execution_signals` count. The research-output metric therefore displays `Not exposed by current API`, not the locally audited count and not a fabricated estimate.
- The advisor response supplies the current research-state counts; these are not labeled as the database-wide execution total.
- Assistant data is fetched with GET only. The section never calls `/assistant/generate` or `/assistant/run`.
- When no assistant records exist, the exact empty state is `No assistant records available`.
- Failed or unavailable requests render an explicit unavailable state. They do not fall back to demo content.

## Data Flow

On mount, the section requests the independent read-only sources concurrently. Each result retains its own availability state so one failed endpoint does not erase valid evidence from the others. A frontend adapter normalizes advisor arrays and API totals into a small view model consumed by the section.

The implementation must use the configured `NEXT_PUBLIC_API_URL` base rather than a hard-coded API URL.

## Testing and Acceptance

Focused tests must prove:

- Advisor READY, CONFIRM, WAIT, and AVOID arrays map to the four research labels and correct counts.
- Missing advisor arrays produce zero counts without invented records.
- Assistant loading is GET-only and an empty response produces `No assistant records available`.
- The research-output scale metric is unavailable when no API field exists.
- API failures remain visibly unavailable while successful sources remain usable.

The phase is accepted when `tsc --noEmit` and the focused frontend tests pass, no forbidden files are modified, no backend file is modified, and the rendered section contains no prohibited trading language.

The final handoff must contain:

1. The modified file list.
2. An API-to-UI data source mapping table.
3. The list of removed or converted trading terms.
4. The exact `tsc --noEmit` result.
