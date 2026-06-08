import { Badge } from "@/components/ui/badge";

const ratingStyles: Record<string, string> = {
  AAA: "bg-gradient-to-r from-red-500 to-rose-600 text-white border-0",
  AA: "bg-gradient-to-r from-orange-500 to-amber-600 text-white border-0",
  A: "bg-gradient-to-r from-yellow-500 to-orange-500 text-white border-0",
  B: "bg-gradient-to-r from-blue-500 to-cyan-500 text-white border-0",
  C: "bg-slate-200 text-slate-600 border-0",
};

export function RatingBadge({ rating }: { rating: string }) {
  return (
    <Badge className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${ratingStyles[rating] || "bg-slate-200 text-slate-600"}`}>
      {rating}
    </Badge>
  );
}
