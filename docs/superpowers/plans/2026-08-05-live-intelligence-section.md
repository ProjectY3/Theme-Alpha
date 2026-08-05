# Live Intelligence Section Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Upgrade the existing `ReportSection` content to show truthful, read-only Theme Alpha system activity without changing its layout architecture or exposing trading-terminal language.

**Architecture:** Keep `ReportSection` as the client-side owner of its existing loading and card UI. Extend the existing API and market helpers with only the advisor response, advisor-to-research count mapping, and market history total needed by the section; reuse the assistant GET helpers and remove the current empty-state POST fallback. Preserve the page snap structure, `RevealSection`, and current Tailwind card language.

**Tech Stack:** Next.js 16 App Router, React 19 client components, TypeScript, Tailwind CSS, existing Node test runner.

---

## File map

- Modify `frontend/src/lib/api.ts`: add the typed advisor GET helper and research-state count adapter beside existing API helpers.
- Modify `frontend/src/lib/market-overview.ts`: retain the API history total so `ReportSection` can show an API-proven market record count.
- Modify `frontend/src/components/sections/report-section.tsx`: replace trading-oriented report content with Live Intelligence content while retaining the component, loading skeleton, `RevealSection`, and card styles.
- Modify `frontend/src/components/sections/assistant-section.tsx`: remove only the automatic POST generation fallback so page load remains read-only.
- Modify `frontend/tsconfig.market-overview-test.json`: compile the extended existing API helper into the current test build.
- Modify `frontend/tests/market-overview.test.mjs`: add focused advisor and record-count tests without creating a second test harness.
- Modify `frontend/tests/assistant-messages.test.mjs`: make the existing assistant fetch test explicitly verify GET-only behavior.

No backend, page, snap, 3D, camera, tooltip, or unrelated component file is changed.

### Task 1: Extend existing read-only data helpers

**Files:**
- Modify: `frontend/tests/market-overview.test.mjs`
- Modify: `frontend/tsconfig.market-overview-test.json`
- Modify: `frontend/src/lib/api.ts`
- Modify: `frontend/src/lib/market-overview.ts`

- [ ] **Step 1: Add failing tests for advisor mapping, GET behavior, and market record totals**

Extend `frontend/tsconfig.market-overview-test.json` so `include` is:

```json
"include": ["src/lib/market-overview.ts", "src/lib/api.ts"]
```

Add this import and tests to `frontend/tests/market-overview.test.mjs`:

```js
import api from "../.test-build/api.js";

const { buildResearchStateCounts, fetchAdvisorReport } = api;

test("buildResearchStateCounts maps advisor states to research language", () => {
  assert.deepEqual(
    buildResearchStateCounts({
      intraday: {
        ready: [{ code: "1" }, { code: "2" }],
        confirm: [{ code: "3" }],
        wait: [],
        avoid: [{ code: "4" }, { code: "5" }, { code: "6" }],
      },
    }),
    [
      { key: "ready", label: "Ready Evidence", count: 2 },
      { key: "confirm", label: "Needs Confirmation", count: 1 },
      { key: "wait", label: "Monitoring", count: 0 },
      { key: "avoid", label: "Risk Flagged", count: 3 },
    ],
  );
});

test("buildResearchStateCounts treats missing advisor arrays as empty", () => {
  assert.deepEqual(
    buildResearchStateCounts({ intraday: {} }),
    [
      { key: "ready", label: "Ready Evidence", count: 0 },
      { key: "confirm", label: "Needs Confirmation", count: 0 },
      { key: "wait", label: "Monitoring", count: 0 },
      { key: "avoid", label: "Risk Flagged", count: 0 },
    ],
  );
});

test("fetchAdvisorReport uses the configured base URL and GET semantics", async () => {
  const calls = [];
  const result = await fetchAdvisorReport({
    baseUrl: "http://api.test/",
    theme: "AI",
    fetcher: async (url, init) => {
      calls.push([url, init]);
      return {
        ok: true,
        json: async () => ({ date: "2026-08-03", intraday: { ready: [] } }),
      };
    },
  });

  assert.deepEqual(calls, [["http://api.test/daily-report/advisor?theme=AI", undefined]]);
  assert.equal(result.date, "2026-08-03");
});
```

Update the existing market history test response total to `27`, then assert:

```js
assert.equal(overview.recordCount, 27);
```

Update the unavailable-history test to assert:

```js
assert.equal(overview.recordCount, null);
```

- [ ] **Step 2: Run the focused test and verify RED**

Run from `frontend`:

```powershell
npm run test:market-overview
```

Expected: FAIL because `buildResearchStateCounts`, `fetchAdvisorReport`, and `recordCount` do not exist yet.

- [ ] **Step 3: Add the minimal advisor helper and research mapping to `api.ts`**

Append these types and functions to `frontend/src/lib/api.ts`, reusing its existing `API_BASE`:

```ts
export type AdvisorResearchState = "ready" | "confirm" | "wait" | "avoid";

export interface AdvisorReport {
  date?: string | null;
  theme?: string;
  confidence?: string;
  summary?: string;
  intraday?: Partial<Record<AdvisorResearchState, unknown[]>>;
}

export interface ResearchStateCount {
  key: AdvisorResearchState;
  label: "Ready Evidence" | "Needs Confirmation" | "Monitoring" | "Risk Flagged";
  count: number;
}

interface FetchAdvisorReportOptions {
  baseUrl?: string;
  theme?: string;
  fetcher?: (
    url: string,
    init?: RequestInit,
  ) => Promise<{ ok: boolean; status?: number; json: () => Promise<unknown> }>;
}

const RESEARCH_STATE_LABELS: Array<Pick<ResearchStateCount, "key" | "label">> = [
  { key: "ready", label: "Ready Evidence" },
  { key: "confirm", label: "Needs Confirmation" },
  { key: "wait", label: "Monitoring" },
  { key: "avoid", label: "Risk Flagged" },
];

export function buildResearchStateCounts(report: AdvisorReport | null): ResearchStateCount[] {
  return RESEARCH_STATE_LABELS.map(({ key, label }) => ({
    key,
    label,
    count: report?.intraday?.[key]?.length ?? 0,
  }));
}

export async function fetchAdvisorReport(
  options: FetchAdvisorReportOptions = {},
): Promise<AdvisorReport> {
  const baseUrl = (options.baseUrl ?? API_BASE).replace(/\/$/, "");
  const fetcher = options.fetcher ?? fetch;
  const params = new URLSearchParams({ theme: options.theme ?? "AI" });
  const url = `${baseUrl}/daily-report/advisor?${params.toString()}`;
  const response = await fetcher(url);
  if (!response.ok) {
    throw new Error(`Advisor request failed (${response.status ?? "unknown"}): ${url}`);
  }
  return response.json() as Promise<AdvisorReport>;
}
```

- [ ] **Step 4: Preserve market history availability and total in `market-overview.ts`**

Add to `MarketOverview`:

```ts
recordCount: number | null;
```

Change `buildMarketOverview` to accept the optional total and return it:

```ts
export function buildMarketOverview(
  rawStatus: RawMarketStatus | null | undefined,
  rawHistory: RawMarketStatus[] = [],
  recordCount: number | null = rawHistory.length,
): MarketOverview {
  // existing normalization remains unchanged
  return {
    // existing fields remain unchanged
    recordCount,
  };
}
```

Change only the history portion of `fetchMarketOverview` so failure remains distinguishable from zero records:

```ts
const history = await requestJson<MarketHistoryResponse>(
  fetcher,
  `${baseUrl}/market/history?days=${encodeURIComponent(String(historyDays))}`,
).catch(() => null);

return buildMarketOverview(status, history?.data ?? [], history?.total ?? null);
```

- [ ] **Step 5: Run the focused test and verify GREEN**

Run from `frontend`:

```powershell
npm run test:market-overview
```

Expected: all market overview and advisor helper tests PASS.

### Task 2: Upgrade `ReportSection` content and make assistant reads pure GET

**Files:**
- Modify: `frontend/src/components/sections/report-section.tsx`
- Modify: `frontend/src/components/sections/assistant-section.tsx`
- Modify: `frontend/tests/assistant-messages.test.mjs`

- [ ] **Step 1: Strengthen the existing assistant GET test**

In the existing `fetchAssistantMessages applies filters and returns messages` test, change the fetcher to record `init` and assert it is absent:

```js
const fetcher = async (url, init) => {
  calls.push([url, init]);
  return {
    ok: true,
    json: async () => ({
      messages: [
        {
          id: 1,
          date: "2026-06-05",
          theme: "AI",
          session: "intraday",
          priority: "critical",
          title: "Persisted research alert",
          body: "Evidence changed.",
          action: "Review the evidence.",
          reason: "Persisted system record.",
          code: "000001",
          name: "Research subject",
          source: "alert",
          status: "new",
          created_at: "2026-06-05 10:00:00",
        },
      ],
      total: 1,
    }),
  };
};

assert.deepEqual(calls, [
  ["http://api.test/assistant/messages?theme=AI&session=intraday&limit=20", undefined],
]);
assert.equal(result.total, 1);
assert.equal(result.messages[0].title, "Persisted research alert");
```

- [ ] **Step 2: Run the assistant test before the component edit**

Run from `frontend`:

```powershell
npm run test:assistant-messages
```

Expected: PASS, proving the existing reusable helper already performs a GET request and needs no duplicate fetch implementation.

- [ ] **Step 3: Remove the automatic assistant POST fallback**

In `frontend/src/components/sections/assistant-section.tsx`:

- Remove `generateAssistantMessages` from the import list.
- Replace the nested generation branch inside `useEffect` with a single assignment:

```ts
fetchAssistantMessages({ theme: "AI", limit: 20 })
  .then((res) => {
    if (!cancelled) setMessages(res.messages);
  })
  .catch(() => {
    if (!cancelled) setMessages([]);
  })
  .finally(() => {
    if (!cancelled) setLoading(false);
  });
```

- Change its empty-state text to:

```tsx
No assistant records available
```

Do not change the component name, card markup, or surrounding section.

- [ ] **Step 4: Adapt the existing `ReportSection` data load without introducing a replacement component**

Keep `ReportSection`, `RevealSection`, the loading skeleton, and current card class names. Replace the hard-coded daily-report request and trading-derived analysis with concurrent calls to these existing helpers:

```ts
fetchMarketOverview({ historyDays: 3650 })
fetchSignals({ days: 3650 })
fetchAdvisorReport({ theme: "AI" })
fetchAssistantSummary({ theme: "AI" })
fetchAssistantMessages({ theme: "AI", limit: 3 })
```

Use these imports, state values, and `Promise.allSettled` flow; store `null` for failed sources so valid evidence survives when another endpoint is unavailable:

```ts
import {
  AdvisorReport,
  buildResearchStateCounts,
  fetchAdvisorReport,
  fetchSignals,
} from "@/lib/api";
import {
  AssistantMessage,
  AssistantSummaryResponse,
  fetchAssistantMessages,
  fetchAssistantSummary,
} from "@/lib/assistant-messages";
import { fetchMarketOverview, MarketOverview } from "@/lib/market-overview";
import { RevealSection } from "./reveal-section";

const [overview, setOverview] = useState<MarketOverview | null>(null);
const [advisor, setAdvisor] = useState<AdvisorReport | null>(null);
const [signalTotal, setSignalTotal] = useState<number | null>(null);
const [assistantSummary, setAssistantSummary] = useState<AssistantSummaryResponse | null>(null);
const [assistantMessages, setAssistantMessages] = useState<AssistantMessage[] | null>(null);
const [loading, setLoading] = useState(true);

useEffect(() => {
  let cancelled = false;
  Promise.allSettled([
    fetchMarketOverview({ historyDays: 3650 }),
    fetchSignals({ days: 3650 }),
    fetchAdvisorReport({ theme: "AI" }),
    fetchAssistantSummary({ theme: "AI" }),
    fetchAssistantMessages({ theme: "AI", limit: 3 }),
  ]).then(([marketResult, signalResult, advisorResult, summaryResult, messagesResult]) => {
    if (cancelled) return;
    setOverview(marketResult.status === "fulfilled" ? marketResult.value : null);
    setSignalTotal(
      signalResult.status === "fulfilled" && typeof signalResult.value.total === "number"
        ? signalResult.value.total
        : null,
    );
    setAdvisor(advisorResult.status === "fulfilled" ? advisorResult.value : null);
    setAssistantSummary(summaryResult.status === "fulfilled" ? summaryResult.value : null);
    setAssistantMessages(messagesResult.status === "fulfilled" ? messagesResult.value.messages : null);
    setLoading(false);
  });
  return () => {
    cancelled = true;
  };
}, []);

const researchStates = buildResearchStateCounts(advisor);
```

Keep the existing outer wrapper and header structure, changing the title to `Live Intelligence` and subtitle to `Read-only system activity from persisted research data`. Render these existing-style cards inside `RevealSection`:

```tsx
<div className="rounded-2xl ring-1 ring-white/10 p-6 backdrop-blur-xl mb-5" style={{ backgroundColor: "rgba(7, 11, 22, 0.94)" }}>
  <div className="flex flex-wrap items-center justify-between gap-3">
    <div>
      <div className="text-sm text-white/40">Market Status</div>
      <div className="mt-2 text-2xl font-bold text-white">
        {overview?.status ?? "Unavailable"}
      </div>
    </div>
    <div className="text-right font-mono text-xs text-white/40">
      Latest data<br />{advisor?.date ?? overview?.date ?? "Unavailable"}
    </div>
  </div>
  <p className="mt-4 border-t border-white/10 pt-4 text-sm leading-6 text-white/70">
    {advisor?.summary || "Advisor output unavailable"}
  </p>
</div>
```

```tsx
<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 mb-5">
  {researchStates.map((state) => (
    <div key={state.key} className="rounded-2xl ring-1 ring-white/10 p-4 backdrop-blur-xl bg-white/[0.04]">
      <div className="text-xs text-white/40">{state.label}</div>
      <div className="mt-2 font-mono text-2xl font-semibold text-white">
        {advisor ? state.count : "—"}
      </div>
    </div>
  ))}
</div>
```

```tsx
<div className="grid gap-3 sm:grid-cols-3 mb-5">
  {[
    { label: "Market Records", value: overview?.recordCount ?? "Unavailable" },
    { label: "Signal Records", value: signalTotal ?? "Unavailable" },
    { label: "Research Outputs", value: "Not exposed by current API" },
  ].map((item) => (
    <div key={item.label} className="rounded-2xl ring-1 ring-white/10 p-4 backdrop-blur-xl bg-white/[0.04]">
      <div className="text-xs text-white/40">{item.label}</div>
      <div className="mt-2 text-sm font-medium text-white/80">{item.value}</div>
    </div>
  ))}
</div>
```

```tsx
<div className="rounded-2xl ring-1 ring-white/10 p-5 backdrop-blur-xl" style={{ backgroundColor: "rgba(7, 11, 22, 0.94)" }}>
  <div className="flex items-center justify-between gap-3">
    <h3 className="text-base font-semibold">Assistant Records</h3>
    <span className="font-mono text-xs text-white/40">
      {assistantSummary ? `${assistantSummary.total} persisted` : "Unavailable"}
    </span>
  </div>
  {assistantMessages === null ? (
    <p className="mt-3 text-sm text-white/40">Assistant records unavailable</p>
  ) : assistantMessages.length === 0 ? (
    <p className="mt-3 text-sm text-white/40">No assistant records available</p>
  ) : (
    <div className="mt-3 space-y-2">
      {assistantMessages.map((message, index) => (
        <div key={message.id ?? `${message.title}-${index}`} className="border-t border-white/10 pt-3 first:border-0 first:pt-0">
          <div className="text-sm font-medium text-white/80">{message.title}</div>
          <div className="mt-1 text-xs text-white/40">{message.source} · {message.status}</div>
        </div>
      ))}
    </div>
  )}
</div>
```

Delete the local `DailyReport` type, `THEME_DISPLAY`, `generateAnalysis`, position color map, position advice rendering, theme-strength ranking, and any displayed buy/sell/position/rating language. Do not alter any unrelated component.

- [ ] **Step 5: Run focused tests and TypeScript verification**

Run from `frontend`:

```powershell
npm run test:market-overview
npm run test:assistant-messages
npx tsc --noEmit
```

Expected: all focused tests PASS and TypeScript exits with code 0 and no diagnostics.

### Task 3: Verify scope and handoff evidence

**Files:**
- Verify only; do not modify additional files.

- [ ] **Step 1: Confirm forbidden paths and backend are untouched**

Run from repository root:

```powershell
git diff --name-only -- frontend/src/components/scene-3d api database engines
```

Expected: no output attributable to this implementation. Existing user changes in those paths must remain untouched.

- [ ] **Step 2: Inspect the scoped diff**

Run:

```powershell
git diff -- frontend/src/lib/api.ts frontend/src/lib/market-overview.ts frontend/src/components/sections/report-section.tsx frontend/src/components/sections/assistant-section.tsx frontend/tests/market-overview.test.mjs frontend/tests/assistant-messages.test.mjs frontend/tsconfig.market-overview-test.json
```

Expected: only the read-only helper extensions, `ReportSection` content upgrade, assistant POST removal, and focused tests described above.

- [ ] **Step 3: Check the rendered text for prohibited trading language**

Inspect `report-section.tsx` and confirm it contains no user-facing labels for `买入`, `卖出`, `仓位`, `止损`, `评级`, `Buy`, `Sell`, `Position`, `Stop Loss`, or `Rating`. Internal backend source-state keys such as `ready` and `avoid` are allowed only in the typed adapter.

- [ ] **Step 4: Commit only the scoped implementation files**

```powershell
git add -- frontend/src/lib/api.ts frontend/src/lib/market-overview.ts frontend/src/components/sections/report-section.tsx frontend/src/components/sections/assistant-section.tsx frontend/tests/market-overview.test.mjs frontend/tests/assistant-messages.test.mjs frontend/tsconfig.market-overview-test.json
git commit -m "feat: connect live intelligence evidence"
```

- [ ] **Step 5: Produce the requested handoff**

Report exactly:

1. Modified file list.
2. API data source mapping table.
3. Removed or converted trading-language list.
4. Exact `npx tsc --noEmit` result.
