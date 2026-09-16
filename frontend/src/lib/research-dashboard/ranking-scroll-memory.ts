const FULL_RANKING_SCROLL_KEY = "__themeAlphaFullRankingScroll";

type HistoryState = Record<string, unknown>;

type FullRankingScrollMarker = {
  version: 1;
  route: string;
  scrollY: number;
  documentKey: string;
};

function isRecord(value: unknown): value is HistoryState {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isValidScrollY(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

export function mergeFullRankingScrollState(
  state: unknown,
  route: string,
  scrollY: number,
  documentKey: string,
): unknown {
  if (!isValidScrollY(scrollY) || route.length === 0 || documentKey.length === 0) return state;
  const current = isRecord(state) ? state : {};
  const marker: FullRankingScrollMarker = { version: 1, route, scrollY, documentKey };
  return { ...current, [FULL_RANKING_SCROLL_KEY]: marker };
}

export function resolveFullRankingScrollTarget(
  state: unknown,
  route: string,
  documentKey: string,
): number {
  if (!isRecord(state)) return 0;
  const marker = state[FULL_RANKING_SCROLL_KEY];
  if (!isRecord(marker)) return 0;
  if (
    marker.version !== 1
    || marker.route !== route
    || marker.documentKey !== documentKey
    || !isValidScrollY(marker.scrollY)
  ) return 0;
  return marker.scrollY;
}
