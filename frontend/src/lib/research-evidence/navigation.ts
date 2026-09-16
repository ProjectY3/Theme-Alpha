import {
  STOCK_DETAIL_ANCHORS,
  STOCK_WORKSPACE_SEARCH_TARGET_ID,
  buildHomeSectionHref,
  buildStockDetailHref,
} from "../research-dashboard/navigation";
import { resolveStockDetailAnchor } from "../research-dashboard/stock-presentation";
import { EVIDENCE_ANCHORS, type EvidenceAnchor } from "./contract";

type RankingAnchor =
  | "ranking"
  | "market-context"
  | "evidence-summary"
  | "research-outputs";
type DetailAnchor = Exclude<EvidenceAnchor, "ranking"> | "price-activity" | "raw-evidence";

export const PAGE_ANCHORS = {
  ranking: ["ranking", "market-context", "evidence-summary", "research-outputs"],
  detail: STOCK_DETAIL_ANCHORS,
} as const;

export const STOCK_DETAIL_FOCUS_REQUEST_EVENT =
  "theme-alpha:stock-detail-focus-request";
export const STOCK_DETAIL_TARGET_READY_EVENT =
  "theme-alpha:stock-detail-target-ready";

type DetailFocusActivation = {
  href: string;
  currentUrl: string;
  button: number;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
};

export function requestSameHashDetailFocus(
  activation: DetailFocusActivation,
  emit: (hash: string) => void,
) {
  if (
    activation.button !== 0 ||
    activation.altKey ||
    activation.ctrlKey ||
    activation.metaKey ||
    activation.shiftKey
  ) {
    return false;
  }

  const current = new URL(activation.currentUrl);
  const target = new URL(activation.href, current);
  const targetId = target.hash.replace(/^#/, "");
  if (
    target.origin !== current.origin ||
    target.pathname !== current.pathname ||
    target.search !== current.search ||
    target.hash !== current.hash ||
    !(PAGE_ANCHORS.detail as readonly string[]).includes(targetId) &&
    targetId !== STOCK_WORKSPACE_SEARCH_TARGET_ID
  ) {
    return false;
  }

  emit(target.hash);
  return true;
}

export function buildEvidenceHref(
  input:
    | {
        page: "ranking";
        theme: string;
        date?: string;
        stock?: string;
        anchor?: RankingAnchor;
      }
    | {
        page: "detail";
        theme: string;
        code: string;
        date?: string;
        anchor?: DetailAnchor;
      },
) {
  const owned = PAGE_ANCHORS[input.page] as readonly string[];
  const legacyDetailAnchor = input.page === "detail" && input.anchor &&
    (EVIDENCE_ANCHORS as readonly string[]).includes(input.anchor);
  if (input.anchor && !owned.includes(input.anchor) && !legacyDetailAnchor) {
    throw new Error(`anchor is not owned by ${input.page}`);
  }

  if (input.page === "detail") {
    if (!input.date) throw new Error("date is required for a stock destination");
    if (input.anchor === "research-outputs") {
      return buildHomeSectionHref({
        theme: input.theme,
        date: input.date,
        section: "research-outputs",
      });
    }
    const candidate = input.anchor ?? "evidence-summary";
    const sharedAnchor = (STOCK_DETAIL_ANCHORS as readonly string[]).includes(candidate)
      ? (candidate as (typeof STOCK_DETAIL_ANCHORS)[number])
      : "evidence-summary";
    const href = buildStockDetailHref({
      code: input.code,
      theme: input.theme,
      date: input.date,
      anchor: sharedAnchor,
    });
    return input.anchor === undefined || input.anchor === sharedAnchor
      ? href
      : `${href.slice(0, href.indexOf("#"))}#${input.anchor}`;
  }

  const path = `/themes/${encodeURIComponent(input.theme)}/ranking`;
  const query = new URLSearchParams();
  if (input.date) query.set("date", input.date);
  if (input.stock) query.set("stock", input.stock);
  return `${path}${query.size ? `?${query}` : ""}${input.anchor ? `#${input.anchor}` : ""}`;
}

export function buildRankingItemHref(input: {
  theme: string;
  date: string;
  code: string;
}) {
  return buildStockDetailHref(input);
}

export function updateEvidenceLocation(
  current: string,
  update: { date?: string; stock?: string; anchor?: RankingAnchor },
) {
  const url = new URL(current, "https://local.invalid");
  if (update.date) url.searchParams.set("date", update.date);
  if (update.stock) url.searchParams.set("stock", update.stock);
  if (update.anchor) {
    if (!(PAGE_ANCHORS.ranking as readonly string[]).includes(update.anchor)) {
      throw new Error("anchor is not owned by ranking");
    }
    url.hash = update.anchor;
  }
  return `${url.pathname}${url.search}${url.hash}`;
}

export function detailFocusDecision(hash: string) {
  const decision = resolveStockDetailAnchor(hash);
  if ("homeSection" in decision) return decision;
  return {
    ...decision,
    scroll: decision.targetId !== "research-workspace-heading",
  } as const;
}

export function resolveDetailReadyFocus(readyHash: string, currentHash: string) {
  if (readyHash !== currentHash) return null;
  const decision = detailFocusDecision(readyHash);
  if ("homeSection" in decision || !decision.disclosureId || !decision.internalTargetId) {
    return null;
  }
  return readyHash;
}

export function resolveMountedDetailFocusTarget(
  decision: ReturnType<typeof detailFocusDecision>,
  internalTargetMounted: boolean,
) {
  if ("homeSection" in decision) return null;
  if (decision.internalTargetId) {
    return internalTargetMounted ? decision.internalTargetId : null;
  }
  return decision.targetId;
}

export function shouldApplyMountedDetailFocus(
  activeTargetId: string | null,
  focusTargetId: string,
) {
  return activeTargetId !== focusTargetId;
}

export function scheduleOwnedFocus(
  currentFrame: number | null,
  cancel: (frame: number) => void,
  schedule: (callback: () => void) => number,
  callback: () => void,
) {
  if (currentFrame !== null) cancel(currentFrame);
  return schedule(callback);
}
