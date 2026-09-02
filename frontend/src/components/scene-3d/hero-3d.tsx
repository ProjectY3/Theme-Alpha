"use client";

import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { Canvas, useThree } from "@react-three/fiber";
import { EffectComposer, Bloom } from "@react-three/postprocessing";
import {
  HOMEPAGE_LINK_FOCUS_EVENT,
  announceHomepageLinkFocus,
  buildHeroHomeLinks,
} from "@/lib/research-dashboard/homepage";
import { buildHomeSectionHref } from "@/lib/research-dashboard/navigation";
import { useReducedMotion } from "@/hooks/use-reduced-motion";
import { AINode } from "./ai-node";
import { CameraRig } from "./camera-rig";
import { Connections, type ConnectionItem } from "./connections";
import {
  COMPACT_RESEARCH_NETWORK_TRANSFORM,
  DESKTOP_RESEARCH_NETWORK_TRANSFORM,
  RESEARCH_NETWORK_CONNECTIONS,
  RESEARCH_NETWORK_NODES,
  TALL_RESEARCH_NETWORK_TRANSFORM,
  type ResearchStage,
} from "./research-network";

interface Hero3DProps {
  theme: string;
  date?: string;
  proof: { label: string; items: string[] };
}

const INSIGHT_RAIL_ID = "research-stage-insight";
const DESKTOP_INSPECTION_QUERY = "(min-width: 768px)";

function subscribeDesktopInspection(onStoreChange: () => void): () => void {
  const mediaQuery = window.matchMedia(DESKTOP_INSPECTION_QUERY);
  mediaQuery.addEventListener("change", onStoreChange);
  return () => mediaQuery.removeEventListener("change", onStoreChange);
}

function getDesktopInspectionSnapshot(): boolean {
  return window.matchMedia(DESKTOP_INSPECTION_QUERY).matches;
}

function getDesktopInspectionServerSnapshot(): boolean {
  return false;
}

function useDesktopInspection(): boolean {
  return useSyncExternalStore(
    subscribeDesktopInspection,
    getDesktopInspectionSnapshot,
    getDesktopInspectionServerSnapshot,
  );
}

export function resolveActiveStage(
  focusedStage: ResearchStage | null,
  domHoveredStage: ResearchStage | null,
  canvasHoveredStage: ResearchStage | null,
): ResearchStage | null {
  return focusedStage ?? domHoveredStage ?? canvasHoveredStage;
}

export function resolveHoveredStage(
  currentStage: ResearchStage | null,
  stage: ResearchStage,
  hovered: boolean,
): ResearchStage | null {
  if (hovered) return stage;
  return currentStage === stage ? null : currentStage;
}

function stageNumber(stage: ResearchStage): string {
  const index = RESEARCH_NETWORK_NODES.findIndex((node) => node.stage === stage);
  return String(index + 1).padStart(2, "0");
}

interface ResearchNetworkProps {
  activeStage: ResearchStage | null;
  onStageHover: (stage: ResearchStage, hovered: boolean) => void;
  onStageClick: (stage: ResearchStage) => void;
}

function ResearchNetwork({ activeStage, onStageHover, onStageClick }: ResearchNetworkProps) {
  const { size } = useThree();
  const isNarrowViewport = size.width < 768;
  const networkTransform =
    size.width >= 768
      ? DESKTOP_RESEARCH_NETWORK_TRANSFORM
      : size.height < 826
        ? COMPACT_RESEARCH_NETWORK_TRANSFORM
        : TALL_RESEARCH_NETWORK_TRANSFORM;
  const selectedNodes = useMemo(
    () =>
      RESEARCH_NETWORK_NODES.map((node) => ({
        ...node,
        position: isNarrowViewport ? node.mobilePosition : node.desktopPosition,
      })),
    [isNarrowViewport],
  );
  const connections = useMemo<ConnectionItem[]>(
    () =>
      RESEARCH_NETWORK_CONNECTIONS.map(({ from: fromId, to: toId, primary }) => {
        const from = selectedNodes.find((node) => node.id === fromId);
        const to = selectedNodes.find((node) => node.id === toId);
        if (!from || !to) {
          throw new Error(`Invalid research network connection: ${fromId} -> ${toId}`);
        }
        return {
          fromStage: fromId,
          toStage: toId,
          from: from.position,
          to: to.position,
          intensity: 0.45,
          color: "#93c5fd",
          primary,
        };
      }),
    [selectedNodes],
  );

  return (
    <group position={networkTransform.position} scale={networkTransform.scale}>
      {selectedNodes.map((node) => (
        <AINode
          key={node.id}
          position={node.position}
          label={node.label}
          color={node.color}
          size={node.size}
          kind={node.core ? "core" : "stage"}
          active={activeStage === node.stage}
          onHoverChange={(hovered) => onStageHover(node.stage, hovered)}
          onClick={() => onStageClick(node.stage)}
        />
      ))}
      <Connections connections={connections} activeStage={activeStage} />
    </group>
  );
}

interface EvidenceCtaProps {
  href: string;
  compact?: boolean;
}

function announceHomeLinkFocus(href: string) {
  announceHomepageLinkFocus(href, window.location.href, (targetId) => {
    window.dispatchEvent(new CustomEvent(HOMEPAGE_LINK_FOCUS_EVENT, { detail: targetId }));
  });
}

function EvidenceCta({ href, compact = false }: EvidenceCtaProps) {
  return (
    <Link
      href={href}
      className="pointer-events-auto inline-flex min-h-11 touch-manipulation items-center gap-3 whitespace-nowrap border border-cyan-100/70 bg-cyan-200 px-5 py-3 text-sm font-semibold text-slate-950 shadow-[0_0_24px_rgba(103,232,249,0.12)] transition-colors after:font-mono after:text-base after:leading-none after:content-['→'] hover:bg-cyan-100 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-cyan-100 active:translate-y-px"
      data-compact={compact || undefined}
      onNavigate={() => announceHomeLinkFocus(href)}
    >
      查看研究证据
    </Link>
  );
}

interface ProofStripProps {
  "aria-label": string;
  items: string[];
  compact?: boolean;
}

function ProofStrip({ "aria-label": ariaLabel, items, compact = false }: ProofStripProps) {
  return (
    <ul
      aria-label={ariaLabel}
      className={
        compact
          ? "flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[0.58rem] tracking-[0.12em] text-sky-100/55"
          : "flex flex-wrap items-center gap-x-4 gap-y-2 font-mono text-[0.6rem] tracking-[0.14em] text-sky-100/55 md:text-[0.65rem]"
      }
    >
      {items.map((item) => <li key={item}>{item}</li>)}
    </ul>
  );
}

interface DesktopHeroNarrativeProps {
  activeStage: ResearchStage | null;
  activeNode: (typeof RESEARCH_NETWORK_NODES)[number] | null;
  activeStageNumber: string | null;
  onFocusStage: (stage: ResearchStage | null) => void;
  onHoverStage: (stage: ResearchStage, hovered: boolean) => void;
  onEscape: (event: React.KeyboardEvent<HTMLAnchorElement>) => void;
  links: ReturnType<typeof buildHeroHomeLinks>;
  ctaHref: string;
  proof: Hero3DProps["proof"];
}

function DesktopHeroNarrative({
  activeStage,
  activeNode,
  activeStageNumber,
  onFocusStage,
  onHoverStage,
  onEscape,
  links,
  ctaHref,
  proof,
}: DesktopHeroNarrativeProps) {
  return (
    <div className="pointer-events-none relative z-30 flex min-h-[800px] items-center px-12 pb-32 pt-20 lg:px-20">
      <section
        data-hero-desktop-panel
        className="w-[44vw] max-w-[620px] text-white [text-shadow:0_2px_24px_rgba(0,0,0,0.9)]"
      >
        <div className="mb-6 flex items-center gap-3 font-mono text-xs font-medium tracking-[0.2em] text-sky-100/70">
          <span
            aria-hidden="true"
            className="size-1.5 rounded-full bg-cyan-300 shadow-[0_0_10px_rgba(103,232,249,0.65)]"
          />
          <span>RESEARCH SYSTEM / VERIFIED RUNTIME</span>
        </div>
        <h1 id="research-workspace-heading" tabIndex={-1} className="max-w-2xl font-orbitron text-5xl font-semibold leading-[1.05] tracking-[-0.04em] lg:text-6xl">
          AI Research System
        </h1>
        <p data-hero-subtitle className="mt-5 max-w-xl text-lg leading-7 text-white/75">
          把多源市场数据转化为可验证、可追溯的研究结论。
        </p>
        <ol
          aria-label="Research workflow"
          className="mt-8 grid grid-cols-2 border-l border-t border-sky-200/20 bg-slate-950/15 text-sm font-medium text-white/75 backdrop-blur-[2px] md:grid-cols-4"
        >
          {RESEARCH_NETWORK_NODES.map((node, index) => (
            <li
              key={node.id}
              className={`pointer-events-auto min-h-[76px] border-b border-r ${activeStage === node.stage ? "border-cyan-200/60 bg-cyan-300/10" : "border-sky-200/20"}`}
            >
              <Link href={links[index].href} onNavigate={() => announceHomeLinkFocus(links[index].href)} aria-describedby={activeStage === node.stage ? INSIGHT_RAIL_ID : undefined} onFocus={() => onFocusStage(node.stage)} onBlur={() => onFocusStage(null)} onPointerEnter={() => onHoverStage(node.stage, true)} onPointerLeave={() => onHoverStage(node.stage, false)} onKeyDown={onEscape} className="block min-h-[76px] px-3 py-2.5 outline-none focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-cyan-200"><span className="block font-mono text-[0.65rem] tracking-[0.18em] text-cyan-200/55">{String(index + 1).padStart(2, "0")}</span><span className="mt-2 block leading-snug text-white/80">{node.label}</span></Link>
            </li>
          ))}
        </ol>
        <aside
          id={INSIGHT_RAIL_ID}
          className="pointer-events-none mt-3 hidden min-h-[76px] border-l border-cyan-200/35 bg-slate-950/35 px-3 py-2 md:block"
        >
          {activeNode && activeStageNumber ? (
            <div className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
              <span className="font-mono text-xs tracking-[0.18em] text-cyan-200/60">
                {activeStageNumber}
              </span>
              <div>
                <p className="text-sm font-semibold text-white/90">{activeNode.label}</p>
                <p className="mt-1 text-xs leading-5 text-white/60">{activeNode.responsibility}</p>
              </div>
              <span />
              <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 font-mono text-[0.65rem] leading-5 text-sky-100/55">
                <dt>Input</dt>
                <dd>{activeNode.input}</dd>
                <dt>Output</dt>
                <dd>{activeNode.output}</dd>
              </dl>
            </div>
          ) : (
            <p className="font-mono text-[0.65rem] tracking-[0.14em] text-sky-100/40">
              Inspect a workflow stage
            </p>
          )}
        </aside>
        <div className="mt-6 flex items-center gap-6">
          <EvidenceCta href={ctaHref} />
          <ProofStrip aria-label={proof.label} items={proof.items} />
        </div>
      </section>
    </div>
  );
}

function MobileHeroNarrative({ links, ctaHref, proof }: { links: ReturnType<typeof buildHeroHomeLinks>; ctaHref: string; proof: Hero3DProps["proof"] }) {
  return (
    <div className="pointer-events-none relative z-30 min-h-[720px] px-4 pb-[calc(7rem+env(safe-area-inset-bottom))] pt-[calc(4rem+env(safe-area-inset-top))] text-white sm:px-6">
      <div data-hero-mobile-network-stage aria-hidden="true" className="h-[210px]" />
      <h1 id="research-workspace-heading" tabIndex={-1} className="font-orbitron text-4xl font-semibold leading-[1.05] tracking-[-0.04em]">
        AI Research System
      </h1>
      <p data-hero-subtitle className="mt-4 text-base leading-7 text-white/75">
        把多源市场数据转化为可验证、可追溯的研究结论。
      </p>
      <div className="mt-5">
        <EvidenceCta href={ctaHref} compact />
      </div>
      <div className="mt-4">
        <ProofStrip aria-label={proof.label} items={proof.items} compact />
      </div>
      <ol
        aria-label="Research workflow"
        className="mt-5 grid grid-cols-2 border-l border-t border-sky-200/20 bg-slate-950/15 text-xs font-medium text-white/75 backdrop-blur-[2px]"
      >
        {RESEARCH_NETWORK_NODES.map((node, index) => (
          <li key={node.id} className="pointer-events-auto min-h-16 border-b border-r border-sky-200/20"><Link href={links[index].href} onNavigate={() => announceHomeLinkFocus(links[index].href)} className="block min-h-16 px-3 py-2.5 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-cyan-200"><span className="block font-mono text-[0.6rem] tracking-[0.16em] text-cyan-200/55">{String(index + 1).padStart(2, "0")}</span><span className="mt-1 block leading-snug text-white/80">{node.label}</span></Link></li>
        ))}
      </ol>
    </div>
  );
}

export function Hero3D({ theme, date, proof }: Hero3DProps) {
  const reducedMotion = useReducedMotion();
  const isDesktop = useDesktopInspection();
  const [focusedStage, setFocusedStage] = useState<ResearchStage | null>(null);
  const [domHoveredStage, setDomHoveredStage] = useState<ResearchStage | null>(null);
  const [canvasHoveredStage, setCanvasHoveredStage] = useState<ResearchStage | null>(null);
  const activeStage = isDesktop
    ? resolveActiveStage(focusedStage, domHoveredStage, canvasHoveredStage)
    : null;
  const activeNode = activeStage
    ? RESEARCH_NETWORK_NODES.find((node) => node.stage === activeStage) ?? null
    : null;
  const activeStageNumber = activeStage ? stageNumber(activeStage) : null;

  const handleCanvasStageHover = useCallback((stage: ResearchStage, hovered: boolean) => {
    setCanvasHoveredStage((currentStage) => resolveHoveredStage(currentStage, stage, hovered));
  }, []);
  const handleDomStageHover = useCallback((stage: ResearchStage, hovered: boolean) => {
    setDomHoveredStage((currentStage) => resolveHoveredStage(currentStage, stage, hovered));
  }, []);

  useEffect(() => {
    const mediaQuery = window.matchMedia(DESKTOP_INSPECTION_QUERY);
    const clearInspectionOnNarrow = (event: MediaQueryListEvent) => {
      if (!event.matches) {
        setFocusedStage(null);
        setDomHoveredStage(null);
        setCanvasHoveredStage(null);
      }
    };
    mediaQuery.addEventListener("change", clearInspectionOnNarrow);
    return () => mediaQuery.removeEventListener("change", clearInspectionOnNarrow);
  }, []);

  const links = useMemo(() => buildHeroHomeLinks({ theme, date }), [theme, date]);
  const ctaHref = useMemo(() => buildHomeSectionHref({ theme, date, section: "evidence-overview" }), [theme, date]);
  const clearStageOnEscape = (event: React.KeyboardEvent<HTMLAnchorElement>) => {
    if (event.key === "Escape") {
      setFocusedStage(null);
      setDomHoveredStage(null);
      setCanvasHoveredStage(null);
      event.currentTarget.blur();
    }
  };

  return (
    <div className="relative min-h-[720px] w-full md:min-h-[800px]">
      <div className="absolute inset-0 overflow-hidden">
        {!reducedMotion ? (
          <Canvas
            aria-hidden="true"
            camera={{ position: [0, 3, 12], fov: 60, near: 0.1, far: 300 }}
            dpr={[1, 1.5]}
            gl={{ antialias: false, alpha: true, powerPreference: "high-performance" }}
            performance={{ min: 0.5 }}
            style={{ background: "transparent" }}
          >
            <fogExp2 attach="fog" args={["#000000", 0.014]} />

            <ambientLight intensity={0.3} />
            <pointLight position={[0, 5, -10]} intensity={0.6} color="#ffffff" />

            <ResearchNetwork
              activeStage={activeStage}
              onStageHover={handleCanvasStageHover}
              onStageClick={(stage) => window.location.assign(links.find((link) => link.stage === stage)!.href)}
            />

            <CameraRig
              coreTarget={[1.5, -0.2, -0.2]}
              nearOffset={[0, 0.8, 8.5]}
              farOffset={[0, 2.2, 14.5]}
              initialZoomT={0.55}
            />

            <EffectComposer multisampling={0}>
              <Bloom intensity={0.35} luminanceThreshold={0.55} luminanceSmoothing={0.75} />
            </EffectComposer>
          </Canvas>
        ) : (
          <div
            aria-hidden="true"
            className="absolute inset-0"
            style={{
              background:
                "radial-gradient(ellipse at center, #07101f 0%, #020208 68%, #000000 100%)",
            }}
          />
        )}
      </div>

      {isDesktop ? (
        <DesktopHeroNarrative
          activeStage={activeStage}
          activeNode={activeNode}
          activeStageNumber={activeStageNumber}
          onFocusStage={setFocusedStage}
          onHoverStage={handleDomStageHover}
          onEscape={clearStageOnEscape}
          links={links}
          ctaHref={ctaHref}
          proof={proof}
        />
      ) : (
        <MobileHeroNarrative links={links} ctaHref={ctaHref} proof={proof} />
      )}
    </div>
  );
}
