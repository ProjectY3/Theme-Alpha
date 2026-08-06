# Homepage Research Workflow IA Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 将 Theme Alpha 首页从五个独立全屏展示模块收敛为 Hero 3D、Live Intelligence、Daily Research Workspace 三层 Research Dashboard，同时保留既有真实数据口径。

**Architecture:** Hero 3D 保持原样并继续作为主题探索入口。Live Intelligence 只重排现有 GET 数据的视觉优先级；Daily Research Workspace 作为唯一数据编排父组件，使用现有 helpers 和 adapters 获取同一份 Advisor、signals、market 数据，再把同序 Watchlist 与 Evidence Chain 传给两个受控展示面板。SnapScroll 只负责 Hero 到 Dashboard 入口的单次吸附，Dashboard 内使用自然滚动。

**Tech Stack:** Next.js 16、React 19、TypeScript、Tailwind CSS 4、现有 shadcn Card/Badge、现有 RevealSection、Node test runner。

---

## Scope Lock

允许修改：

- `frontend/src/app/page.tsx`
- `frontend/src/components/sections/snap-scroll.tsx`
- `frontend/src/components/sections/report-section.tsx`
- `frontend/src/components/sections/signals-section.tsx`
- `frontend/src/components/sections/evidence-chain-section.tsx`
- `frontend/package.json`

允许新增：

- `frontend/src/components/sections/research-workspace-section.tsx`
- `frontend/tests/homepage-information-architecture.test.mjs`
- `frontend/src/components/sections/snap-scroll-controller.mjs`
- `frontend/src/components/sections/live-intelligence-view-model.mjs`

明确不修改：

- `frontend/src/components/scene-3d/**`
- `frontend/src/components/sections/assistant-section.tsx`
- `frontend/src/lib/api.ts`
- `frontend/src/lib/evidence-chain.ts`
- `frontend/src/lib/market-overview.ts`
- `frontend/src/lib/assistant-messages.ts`
- backend、数据库、API 接口与数据 adapter

不新增依赖，不新增接口，不改变 Watchlist 和 Evidence Chain 的筛选、排序、匹配或缺失值规则。

## Target Page Structure

```tsx
<section id="section-themes">
  <Hero3D />
</section>

<main id="research-dashboard">
  <section id="section-report">
    <ReportSection />
  </section>

  <section id="section-workspace">
    <ResearchWorkspaceSection />
  </section>
</main>
```

信息链路固定为：

```text
系统正在运行
  -> AI 今天关注什么
  -> 为什么关注这些候选
```

---

### Task 1: 锁定首页 IA 与 Hero 到 Dashboard 的滚动契约

**Files:**

- Create: `frontend/tests/homepage-information-architecture.test.mjs`
- Create: `frontend/src/components/sections/research-workspace-section.tsx`
- Modify: `frontend/src/app/page.tsx`
- Modify: `frontend/src/components/sections/snap-scroll.tsx`
- Create: `frontend/src/components/sections/snap-scroll-controller.mjs`
- Modify: `frontend/package.json`

- [ ] **Step 1: 写入失败的首页结构测试**

使用 Node 内置测试读取源码，不安装 React Testing Library。测试必须验证三个一级 section 的顺序、Assistant 不再挂载、旧 signals/evidence 一级 section 不再存在、SnapScroll 不再管理 Dashboard 内部 section。

```js
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const page = await readFile(new URL("../src/app/page.tsx", import.meta.url), "utf8");
const snap = await readFile(
  new URL("../src/components/sections/snap-scroll.tsx", import.meta.url),
  "utf8",
);

test("homepage exposes the approved research workflow in order", () => {
  const hero = page.indexOf('id="section-themes"');
  const live = page.indexOf('id="section-report"');
  const workspace = page.indexOf('id="section-workspace"');

  assert.ok(hero >= 0 && live > hero && workspace > live);
  assert.equal(page.includes('id="section-assistant"'), false);
  assert.equal(page.includes('id="section-signals"'), false);
  assert.equal(page.includes('id="section-evidence-chain"'), false);
});

test("snap scroll only owns the transition into the dashboard", () => {
  assert.match(snap, /section-themes/);
  assert.match(snap, /section-report/);
  assert.doesNotMatch(snap, /section-assistant|section-signals|section-evidence-chain|section-workspace/);
});
```

- [ ] **Step 2: 运行测试并确认 RED**

Run:

```powershell
node --test tests/homepage-information-architecture.test.mjs
```

Expected: FAIL，因为当前页面仍挂载 `section-assistant`、`section-signals`、`section-evidence-chain`，SnapScroll 仍包含旧 ID。

- [ ] **Step 3: 建立最小 ResearchWorkspaceSection 外壳**

先只组合现有两个稳定组件，使页面骨架能独立工作；详细合并在 Task 3 完成。

```tsx
import { SignalsSection } from "./signals-section";
import { EvidenceChainSection } from "./evidence-chain-section";

export function ResearchWorkspaceSection() {
  return (
    <div className="w-full max-w-6xl mx-auto px-6 py-20 text-white">
      <SignalsSection />
      <EvidenceChainSection />
    </div>
  );
}
```

- [ ] **Step 4: 将 page.tsx 收敛为三个一级 section**

删除 `AssistantSection`、`SignalsSection`、`EvidenceChainSection` 的页面 import 和挂载，只 import `ResearchWorkspaceSection`。Hero section 保持不变。

```tsx
<section id="section-themes" className="min-h-screen">
  <ThemeFadeOut>
    <Hero3D themes={themes ?? []} />
  </ThemeFadeOut>
</section>

<main id="research-dashboard" className="relative z-10">
  <section id="section-report" className="min-h-[100dvh] flex items-center">
    <ReportSection />
  </section>
  <section id="section-workspace" className="min-h-[100dvh]">
    <ResearchWorkspaceSection />
  </section>
</main>
```

- [ ] **Step 5: 将 SnapScroll 缩减为单次入口吸附**

保留现有 CameraRig 滚轮冒泡前提与清理逻辑。只计算 `section-themes` 到 `section-report` 的进度；滚动位置达到 `section-report` 后立即返回，不再吸附 Live Intelligence 与 Workspace。

```tsx
const HERO_ID = "section-themes";
const DASHBOARD_ENTRY_ID = "section-report";

const snapToDashboardEntry = () => {
  if (isSnapping || Date.now() - lastWheelTime < 100) return;

  const hero = document.getElementById(HERO_ID);
  const entry = document.getElementById(DASHBOARD_ENTRY_ID);
  if (!hero || !entry) return;

  const y = window.scrollY;
  const start = hero.offsetTop;
  const end = entry.offsetTop;
  if (y < start || y >= end || end <= start) return;

  if ((y - start) / (end - start) > 0.4) {
    isSnapping = true;
    window.scrollTo({ top: end, behavior: "smooth" });
    window.setTimeout(() => {
      isSnapping = false;
    }, 650);
  }
};
```

- [ ] **Step 6: 增加测试脚本并确认 GREEN**

在 `frontend/package.json` 增加：

```json
"test:homepage-ia": "node --test tests/homepage-information-architecture.test.mjs"
```

Run:

```powershell
npm.cmd run test:homepage-ia
npm.cmd exec -- tsc --noEmit --incremental false
```

Expected: IA tests PASS，TypeScript exit 0。

- [ ] **Step 7: 小提交**

```powershell
git add frontend/src/app/page.tsx frontend/src/components/sections/snap-scroll.tsx frontend/src/components/sections/research-workspace-section.tsx frontend/tests/homepage-information-architecture.test.mjs frontend/package.json
git commit -m "refactor: establish homepage research workflow"
```

---

### Task 2: 将 Live Intelligence 重构为主状态加次级活动

**Files:**

- Modify: `frontend/src/components/sections/report-section.tsx`
- Modify: `frontend/tests/homepage-information-architecture.test.mjs`
- Create: `frontend/src/components/sections/live-intelligence-view-model.mjs`

- [ ] **Step 1: 保留现有 GET 数据流并删除视觉重复**

必须原样保留 `Promise.allSettled` 中的五个 GET helper，不新增 POST，不修改 adapter。删除当前四卡状态网格、三卡 record 网格和独立大 Assistant Records 卡的 DOM 结构。

- [ ] **Step 2: 建立两层信息布局**

第一层为单个 Primary Research Status 面板：

```tsx
<div className="grid gap-6 lg:grid-cols-[1.35fr_0.65fr]">
  <section className="rounded-2xl bg-[rgba(7,11,22,0.94)] p-6 ring-1 ring-white/10">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div>
        <FieldLabel>Market Status</FieldLabel>
        <div className="mt-2 text-3xl font-semibold">{marketStatus}</div>
      </div>
      <div className="font-mono text-xs text-white/40">{latestDate}</div>
    </div>
    <div className="mt-6 max-w-2xl text-sm leading-6 text-white/70">
      {researchStateSummary}
    </div>
    <div className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-white/8 pt-5 sm:grid-cols-4">
      {researchStates.map(renderCompactState)}
    </div>
  </section>
  <SystemActivityPanel />
</div>
```

第二层 `SystemActivityPanel` 只保留三行真实运行信息：

- Market Records
- Signal Records
- Assistant Records

Assistant 没有记录时显示既有 `No assistant records available` 文案；存在记录时最多显示两条记录的 session 与 recorded time，不显示生成按钮或消息正文。

- [ ] **Step 3: 调整视觉权重**

- Market Status 与 Advisor Summary 使用主文本层级。
- READY / CONFIRM / WAIT / AVOID 使用数字加标签，不再各自套 Card。
- Record counts 使用较小 mono 数字。
- 删除 `Research Outputs: Not exposed by current API` 大卡片。
- 只使用青色作为强调，其他状态使用白色透明度，不新增红绿交易色。
- `RevealSection` 只包裹两列主布局一次。

- [ ] **Step 4: 运行类型和现有数据回归**

```powershell
npm.cmd exec -- tsc --noEmit --incremental false
npm.cmd run test:market-overview
npm.cmd run test:assistant-messages
```

Expected: TypeScript exit 0；Market Overview 11 tests PASS；Assistant Messages 10 tests PASS。

- [ ] **Step 5: 小提交**

```powershell
git add frontend/src/components/sections/report-section.tsx
git commit -m "refactor: clarify live intelligence hierarchy"
```

---

### Task 3: 将 Watchlist 与 Evidence Chain 合并为同一 Research Workspace

**Files:**

- Modify: `frontend/src/components/sections/research-workspace-section.tsx`
- Modify: `frontend/src/components/sections/signals-section.tsx`
- Modify: `frontend/src/components/sections/evidence-chain-section.tsx`
- Modify: `frontend/tests/homepage-information-architecture.test.mjs`

- [ ] **Step 1: 扩展 IA 测试以锁定单一数据编排责任**

增加源码契约测试：父组件必须使用五个既有函数；两个子面板不得再自行 fetch。

```js
const workspace = await readFile(
  new URL("../src/components/sections/research-workspace-section.tsx", import.meta.url),
  "utf8",
);
const watchlist = await readFile(
  new URL("../src/components/sections/signals-section.tsx", import.meta.url),
  "utf8",
);
const evidence = await readFile(
  new URL("../src/components/sections/evidence-chain-section.tsx", import.meta.url),
  "utf8",
);

test("workspace owns existing research data orchestration", () => {
  for (const name of [
    "fetchAdvisorReport",
    "fetchSignals",
    "fetchMarketOverview",
    "buildDailyResearchWatchlist",
    "buildEvidenceChains",
  ]) assert.match(workspace, new RegExp(name));

  assert.doesNotMatch(watchlist, /fetchAdvisorReport|fetchSignals|fetchMarketOverview/);
  assert.doesNotMatch(evidence, /fetchAdvisorReport|fetchSignals|fetchMarketOverview/);
});
```

- [ ] **Step 2: 运行测试并确认 RED**

```powershell
npm.cmd run test:homepage-ia
```

Expected: FAIL，因为两个现有 section 仍各自请求数据，Workspace 仍只是外壳。

- [ ] **Step 3: 将 signals-section.tsx 收缩为受控 Watchlist 面板**

移除内部 `useEffect`、Advisor state 和 fetch。导出以下接口：

```tsx
interface DailyResearchWatchlistPanelProps {
  candidates: ResearchWatchlistCandidate[];
  selectedIndex: number;
  onSelect: (index: number) => void;
}

export function DailyResearchWatchlistPanel(props: DailyResearchWatchlistPanelProps) {
  // 渲染最多五个受控候选按钮
}
```

每个候选仅显示：rank、company、code、themes、READY/CONFIRM、candidate ranking score、一句话 Why Selected。删除 Watchlist 内完整 Evidence Summary 和 Risk Factors。候选按钮保留 `type="button"`、`aria-pressed`、focus-visible；桌面纵向，移动端横向滚动。

- [ ] **Step 4: 将 evidence-chain-section.tsx 收缩为选中候选详情面板**

移除内部 fetch、chains state、selectedIndex 和候选 rail。保留现有 Evidence Inspector 的字段和非因果 footer 数据，但 footer 交给父 Workspace 统一渲染。

```tsx
interface EvidenceChainPanelProps {
  chain: EvidenceChain | null;
}

export function EvidenceChainPanel({ chain }: EvidenceChainPanelProps) {
  if (!chain) {
    return <EmptyState title="Evidence unavailable" description="Unavailable" />;
  }
  return <EvidenceInspector chain={chain} />;
}
```

内部视觉分为：

1. Evidence Layer：Evidence Observations、Supporting Context。
2. Research Assessment：Research Interpretation、Risk / Invalid Condition。

不得显示 raw reason、trigger、risk、content、extra，不修改 footer 文案。

- [ ] **Step 5: 让 ResearchWorkspaceSection 成为唯一 client 数据编排层**

父组件使用现有 GET helpers 和 adapters：

```tsx
const [advisor, setAdvisor] = useState<AdvisorReport | null>(null);
const [signals, setSignals] = useState<Signal[]>([]);
const [market, setMarket] = useState<MarketOverview | null>(null);
const [selectedIndex, setSelectedIndex] = useState(0);

const candidates = buildDailyResearchWatchlist(advisor);
const chains = buildEvidenceChains(advisor, signals, market);
const safeIndex = candidates[selectedIndex] ? selectedIndex : 0;
const selectedChain = chains[safeIndex] ?? null;
```

在一个 `Promise.allSettled` 中调用：

```tsx
fetchAdvisorReport({ theme: "AI" })
fetchSignals({ theme: "AI", days: 3650 })
fetchMarketOverview({ historyDays: 3650 })
```

规则：

- Advisor 失败时整个 Workspace 显示固定 unavailable，不创建候选。
- Signals 失败或 payload 非数组时传 `[]`，Evidence Observations 如实为 Unavailable。
- Market 失败时传 `null`，exact-date market context 如实为 Unavailable。
- 不自行筛选、排序、补候选或匹配 evidence。
- candidate 与 chain 始终用同一安全索引。
- 数据变化导致索引越界时回到 0。
- effect 必须包含 cancelled cleanup，loading 必须在 finally 结束。

- [ ] **Step 6: 建立最终 Workspace 布局**

```tsx
<div className="w-full max-w-6xl mx-auto px-6 py-20 text-white">
  <WorkspaceHeader date={advisor?.date ?? "Unavailable"} />
  <RevealSection>
    <div className="grid gap-4 lg:grid-cols-[19rem_minmax(0,1fr)]">
      <DailyResearchWatchlistPanel
        candidates={candidates}
        selectedIndex={safeIndex}
        onSelect={setSelectedIndex}
      />
      <EvidenceChainPanel chain={selectedChain} />
    </div>
  </RevealSection>
  <p>{EVIDENCE_CHAIN_FOOTER}</p>
</div>
```

Workspace 只保留一个一级标题 `Daily Research Workspace`。`Daily Research Watchlist` 与 `Evidence Chain` 作为左右子标题，不再各自重复产品定位 eyebrow。

- [ ] **Step 7: 确认 GREEN 与数据回归**

```powershell
npm.cmd run test:homepage-ia
npm.cmd run test:daily-research-watchlist
npm.cmd run test:evidence-chain
npm.cmd exec -- tsc --noEmit --incremental false
```

Expected: Homepage IA tests PASS；Watchlist 2 tests PASS；Evidence Chain 7 tests PASS；TypeScript exit 0。

- [ ] **Step 8: 小提交**

```powershell
git add frontend/src/components/sections/research-workspace-section.tsx frontend/src/components/sections/signals-section.tsx frontend/src/components/sections/evidence-chain-section.tsx frontend/tests/homepage-information-architecture.test.mjs
git commit -m "refactor: unite watchlist and evidence workspace"
```

---

### Task 4: Assistant 首页移除验证与整体交付检查

**Files:**

- Verify only: `frontend/src/components/sections/assistant-section.tsx`
- Verify only: all files in Scope Lock

- [ ] **Step 1: 确认 AssistantSection 只从首页移除，不删除实现**

检查：

```powershell
Select-String -Path src\app\page.tsx -Pattern "AssistantSection|section-assistant"
Test-Path src\components\sections\assistant-section.tsx
```

Expected: 第一条无匹配；第二条返回 `True`。这确保首页不再触发 AssistantSection 内现有 POST 行为，同时保留文件便于回滚或其他页面使用。

- [ ] **Step 2: 运行完整前端验证**

```powershell
npm.cmd run test:homepage-ia
npm.cmd run test:daily-research-watchlist
npm.cmd run test:evidence-chain
npm.cmd run test:market-overview
npm.cmd run test:assistant-messages
npm.cmd exec -- tsc --noEmit --incremental false
npm.cmd exec -- eslint src/app/page.tsx src/components/sections/snap-scroll.tsx src/components/sections/report-section.tsx src/components/sections/research-workspace-section.tsx src/components/sections/signals-section.tsx src/components/sections/evidence-chain-section.tsx
git diff --check
```

Expected: 所有测试 PASS；TypeScript exit 0；ESLint exit 0；diff check 无 whitespace error。

- [ ] **Step 3: 浏览器视觉验收**

桌面宽度检查：

- Hero 3D 行为、Camera、Tooltip 与原状态一致。
- Hero 下滚超过阈值只吸附到 Live Intelligence 一次。
- Live Intelligence 到 Workspace 自然连续滚动，没有强制吸附。
- Live 主状态明显高于 record counts。
- Workspace 左侧 Watchlist 与右侧 Evidence 对应同一候选和顺序。
- 页面只出现一个 Evidence 非因果 footer。

移动宽度检查：

- Watchlist 横向滚动，不挤压 Evidence 内容。
- Evidence 纵向排列，无横向页面溢出。
- 所有候选按钮可键盘聚焦，选中状态可读。
- loading、empty、unavailable 状态不产生布局跳变。

- [ ] **Step 4: 最终范围审计**

```powershell
git status --short
git diff --name-only
```

Expected: 本阶段增量只包含 Scope Lock 中列出的 10 个文件，不出现 backend、scene-3d、API adapter 或 AssistantSection 修改。

---

## Risks and Mitigations

### 1. Hero Camera 与 SnapScroll 争用滚轮

风险：过早吸附会中断 Hero 3D 的 Camera 操作。

缓解：保留现有事件冒泡前提、350ms 停止判断、40% 阈值和 650ms snapping guard；只减少吸附目标，不改变 CameraRig。

回滚：单独 revert `refactor: establish homepage research workflow`，恢复原 `SECTION_IDS` 与 page sections。

### 2. Workspace 合并后候选与 Evidence 错位

风险：两个数组长度变化或异步更新可能导致索引越界。

缓解：两者使用同一 Advisor report 和既有 adapters；父组件统一持有 selectedIndex，并使用 safeIndex；adapter 测试继续验证同序 Top 5。

回滚：revert `refactor: unite watchlist and evidence workspace`，恢复两个独立 section，数据逻辑不受影响。

### 3. Dashboard 内容高度超过视口

风险：继续使用 `flex items-center` 或逐屏吸附会截断 Workspace。

缓解：Workspace 使用自然高度与顶部 padding；SnapScroll 不管理 Workspace；移动端显式单列。

回滚：仅恢复 page section class，不触及组件数据。

### 4. Assistant 行为丢失

风险：用户误以为功能被删除。

缓解：只从 homepage import/render 中移除，`assistant-section.tsx`、helper、backend 全部保留；Live Intelligence 继续以纯 GET 展示 Assistant Records。

回滚：重新加入 page import 和原 section 即可。

### 5. Live 与 Workspace 仍是两次独立 GET

风险：报告恰好在两次请求间更新时，日期可能短暂不同。

缓解：本阶段不新增全局 provider，不改变 API 数据逻辑；两个 section 都显式显示自身 report date。若实际监测到日期漂移，再单独设计共享 snapshot 层，不在本 PR 扩展。

### 6. 当前工作树包含前序阶段变更

风险：IA PR 混入未提交 Watchlist 或 Evidence 变更。

缓解：执行前记录基线 status；每个 Task 只 stage 明确文件；最终按文件列表审计 diff，不 reset 或覆盖用户已有改动。

## Rollback Strategy

- 每个 Task 一个小提交，优先使用 `git revert <commit>`，不使用 `git reset --hard`。
- Task 1 可独立回滚 page 与 SnapScroll。
- Task 2 可独立回滚 Live Intelligence 视觉层级。
- Task 3 可独立回滚 Workspace 合并，现有 adapters 和 API 不受影响。
- AssistantSection 文件不删除，因此恢复入口不需要重建代码。
- 整个阶段不执行数据库迁移、不改变接口契约，不存在 backend rollback。
