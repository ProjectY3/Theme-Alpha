"use client";

import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer } from "recharts";

const COLORS: Record<string, string> = {
  AAA: "#ef4444",
  AA: "#f97316",
  A: "#eab308",
  B: "#3b82f6",
  C: "#9ca3af",
};

interface Props {
  stocks: { rating: string }[];
}

export function RatingPieChart({ stocks }: Props) {
  const counts: Record<string, number> = {};
  for (const s of stocks) {
    counts[s.rating] = (counts[s.rating] || 0) + 1;
  }

  const data = Object.entries(counts).map(([name, value]) => ({ name, value }));

  return (
    <ResponsiveContainer width="100%" height={200}>
      <PieChart>
        <Pie data={data} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={70} label>
          {data.map((entry) => (
            <Cell key={entry.name} fill={COLORS[entry.name] || "#9ca3af"} />
          ))}
        </Pie>
        <Tooltip />
      </PieChart>
    </ResponsiveContainer>
  );
}
