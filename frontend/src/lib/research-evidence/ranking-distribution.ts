type Item = {
  rank: number;
  code: string;
  name: string;
  final_score: number;
  rating: string;
  href: string | null;
};
type Key = "ArrowLeft" | "ArrowRight" | "Home" | "End";

type RankingMarkDescriptionInput = {
  code: string;
  name: string;
  rank: number;
  score: number;
};

export function rankingMarkDescription(
  mark: RankingMarkDescriptionInput,
  universeSize: number,
) {
  return `${mark.name} ${mark.code}, rank ${mark.rank} of ${universeSize}, score ${mark.score.toFixed(3)}`;
}

export function moveDistributionFocus(current: number, key: Key, total: number) {
  if (total < 1) return -1;
  if (key === "Home") return 0;
  if (key === "End") return total - 1;
  return Math.max(
    0,
    Math.min(total - 1, current + (key === "ArrowRight" ? 1 : -1)),
  );
}

export function projectRankingDistribution(
  items: Item[],
  selectedCode: string | null,
) {
  if (!items.length) return { marks: [], selected: null };
  const ranks = new Set<number>();
  const marks = items.map((item) => {
    if (!Number.isFinite(item.final_score)) {
      throw new Error("ranking score must be finite");
    }
    if (ranks.has(item.rank)) throw new Error("duplicate rank");
    ranks.add(item.rank);
    return {
      code: item.code,
      name: item.name,
      rank: item.rank,
      score: item.final_score,
      rating: item.rating,
      selected: item.code === selectedCode,
      tabIndex: -1,
      href: item.href,
    };
  });
  const selected = marks.find((item) => item.selected) ?? null;
  if (selectedCode !== null && !selected) throw new Error("selected subject absent from ranking");
  const firstLinked = marks.find((item) => item.href !== null) ?? null;
  const selectedLinked = selected?.href ? selected : null;
  if (selectedLinked) selectedLinked.tabIndex = 0;
  else if (firstLinked) firstLinked.tabIndex = 0;
  return { marks, selected };
}
