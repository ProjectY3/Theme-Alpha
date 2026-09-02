"use client";
import { useState, type SyntheticEvent } from "react";
import type { ScoreEvidence } from "@/lib/research-evidence/contract";
import { mobileDisclosureModel, resolveResponsiveDisclosure } from "@/lib/research-evidence/responsive-presentation";
import { useDesktopDisclosure } from "@/lib/research-evidence/use-desktop-disclosure";
import { ScoreContributionVisual } from "./score-contribution-visual";

function ScoreFactor({ factor, defaultOpen }: { factor: ScoreEvidence["factors"][number]; defaultOpen: boolean }) {
  const isDesktop = useDesktopDisclosure();
  const [mobileOpen, setMobileOpen] = useState(defaultOpen);
  const neutral = factor.calculation_state === "NEUTRAL_FALLBACK";
  const open = resolveResponsiveDisclosure(isDesktop, mobileOpen);
  const onToggle = (event: SyntheticEvent<HTMLDetailsElement>) => { if (!isDesktop) setMobileOpen(event.currentTarget.open); };
  return <details open={open} onToggle={onToggle} className="border border-slate-200 bg-white p-4">
    <summary tabIndex={isDesktop ? -1 : 0} onClick={(event) => { if (isDesktop) event.preventDefault(); }} onKeyDown={(event) => { if (isDesktop) event.preventDefault(); }} className="flex min-h-11 cursor-pointer list-none items-start justify-between gap-3 focus-visible:outline-2 md:cursor-default"><div><h3 className="font-semibold capitalize">{factor.label}</h3><p className="mt-1 text-xs text-slate-500">{factor.availability} · {factor.calculation_state.replaceAll("_", " ")}</p></div><p className="font-mono text-lg font-semibold">{factor.display_score === null ? "—" : factor.display_score.toFixed(2)}</p></summary>
    <div>{neutral && <p className="mt-3 border-l-2 border-amber-400 pl-3 text-sm font-semibold text-amber-900">Unavailable / Neutral Fallback</p>}{factor.fallback_reason && <p className="mt-2 text-xs text-slate-600">{factor.fallback_reason}</p>}<p className="mt-3 text-xs text-slate-600">Weight {factor.weight.toFixed(2)} · Contribution {factor.contribution?.toFixed(3) ?? "—"}</p><details className="mt-3 text-xs"><summary className="min-h-11 cursor-pointer py-3 font-semibold focus-visible:outline-2">Audit explanation</summary><dl className="grid grid-cols-2 gap-2 text-slate-600"><div><dt>Stored</dt><dd>{factor.stored_score ?? "—"}</dd></div><div><dt>Effective</dt><dd>{factor.effective_score ?? "—"}</dd></div></dl><ul className="mt-3 space-y-2">{factor.inputs.map((input, itemIndex) => <li key={`${input.name}-${itemIndex}`}><span className="font-semibold">{input.name}</span>: {input.value ?? "Unavailable"} {input.unit ?? ""}<span className="block text-slate-500">Source date {input.source_date ?? "unavailable"} · {input.availability}</span></li>)}</ul></details></div>
  </details>;
}

export function ScoreDecomposition({ score }: { score: ScoreEvidence | null }) {
  if (!score) return <p className="text-sm text-slate-600">Persisted score evidence is unavailable for this company and date.</p>;
  const disclosures = mobileDisclosureModel(score.factors.map((factor) => factor.id));
  return <><ScoreContributionVisual score={score}/><div className="grid gap-3 md:grid-cols-2">{score.factors.map((factor, index) => <ScoreFactor key={factor.id} factor={factor} defaultOpen={disclosures.factors[index]?.open ?? false}/>)}</div></>;
}
