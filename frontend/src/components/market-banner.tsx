"use client";

import { useEffect, useRef, useState } from "react";
import { buildMarketOverview, fetchMarketOverview, MarketOverview } from "@/lib/market-overview";
import { gsap, useGSAP } from "@/lib/gsap";

const STATUS_CONFIG: Record<string, { gradient: string; label: string }> = {
  GREEN: { gradient: "gradient-green", label: "市场健康" },
  YELLOW: { gradient: "gradient-yellow", label: "需关注" },
  ORANGE: { gradient: "gradient-orange", label: "高风险" },
  RED: { gradient: "gradient-red", label: "禁买预警" },
  UNKNOWN: { gradient: "bg-slate-400", label: "未评估" },
};

export function MarketBanner() {
  const [overview, setOverview] = useState<MarketOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const bannerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    fetchMarketOverview()
      .then(setOverview)
      .catch(() => setOverview(buildMarketOverview(null)))
      .finally(() => setLoading(false));
  }, []);

  useGSAP(
    () => {
      if (loading || !bannerRef.current) return;
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", () => {
        gsap.from(bannerRef.current!, {
          y: -15,
          autoAlpha: 0,
          duration: 0.5,
          ease: "power2.out",
        });
      });
    },
    { scope: bannerRef, dependencies: [loading] }
  );

  if (loading) {
    return (
      <div className="rounded-2xl bg-muted/50 px-6 py-5 mb-8 animate-pulse h-24" />
    );
  }

  if (!overview) {
    return (
      <div className="rounded-2xl bg-muted/50 px-6 py-5 mb-8 text-sm text-muted-foreground">
        无法获取市场状态
      </div>
    );
  }

  const cfg = STATUS_CONFIG[overview.status] || STATUS_CONFIG.UNKNOWN;
  const indices = overview.indices.filter((i) => i.changePct !== null);

  return (
    <div ref={bannerRef} className={`rounded-2xl p-6 mb-8 text-white ${cfg.gradient}`}>
      <div className="flex items-center justify-between mb-3">
        <span className="text-lg font-semibold">{cfg.label}</span>
        {overview.date && (
          <span className="text-sm text-white/70">{overview.date}</span>
        )}
      </div>
      {overview.message ? (
        <p className="text-sm text-white/80">{overview.message}</p>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
          {indices.map((i) => (
            <div key={i.key} className="rounded-xl bg-white/15 px-3 py-2 text-center">
              <div className="text-xs text-white/70">{i.label}</div>
              <div className="font-mono font-semibold text-sm">
                {i.changeLabel}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
