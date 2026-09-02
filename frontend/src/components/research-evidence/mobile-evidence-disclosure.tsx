"use client";
import { useState, type ReactNode, type SyntheticEvent } from "react";
import { resolveResponsiveDisclosure } from "@/lib/research-evidence/responsive-presentation";
import { useDesktopDisclosure } from "@/lib/research-evidence/use-desktop-disclosure";

export function MobileEvidenceDisclosure({ title, summary, children, headingId, defaultOpen = false }: { title: string; summary: string; children: ReactNode; headingId?: string; defaultOpen?: boolean }) {
  const isDesktop = useDesktopDisclosure();
  const [mobileOpen, setMobileOpen] = useState(defaultOpen);
  const open = resolveResponsiveDisclosure(isDesktop, mobileOpen);
  const onToggle = (event: SyntheticEvent<HTMLDetailsElement>) => { if (!isDesktop) setMobileOpen(event.currentTarget.open); };
  return <details open={open} onToggle={onToggle}>
    <summary tabIndex={isDesktop ? -1 : 0} aria-hidden={isDesktop || undefined} onClick={(event) => { if (isDesktop) event.preventDefault(); }} className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 py-3 font-semibold focus-visible:outline-2 md:hidden"><span>{title}</span><span className="text-xs font-normal text-slate-500">{summary}</span></summary>
    <h2 id={headingId} className="mb-4 hidden text-lg font-semibold md:block">{title}</h2>
    <div className="pb-2">{children}</div>
  </details>;
}
