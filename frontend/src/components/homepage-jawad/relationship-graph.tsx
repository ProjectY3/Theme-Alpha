"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import type { HomepageLocale } from '@/lib/research-dashboard/homepage-locale';
import { RELATIONSHIP_GRAPH_COPY, describeRelationshipGraphPresentation, formatRelationshipAmount, formatRelationshipValue, resolveRelationshipNeighborhoodState, type RelationshipGraphPresentation } from '@/lib/research-dashboard/relationship-graph';
import { RELATIONSHIP_DEMO } from '@/lib/research-dashboard/relationship-demo';
import { createRelationshipForce, type RelationshipForce, type ForceNode } from '@/lib/research-dashboard/relationship-force';
import { reconcileRelationshipFocus } from './relationship-graph-focus';
import { createGraphActivation, type GraphNavigation } from './relationship-graph-activation';
import type { GraphRestoreContext } from '@/lib/byod/provider-graph-history';
import styles from './jawad-homepage.module.css';
import graphStyles from './relationship-graph.module.css';
type Snapshot = {
    nodes: ForceNode[];
    visibleIds: Set<string>;
    visibleEdgeIds: Set<string>;
    edges: RelationshipGraphPresentation['edges'];
    centerId: string | null;
    history: readonly string[];
    width: number;
    height: number;
    alpha: number;
};
const EMPTY: Snapshot = { nodes: [], visibleIds: new Set(), visibleEdgeIds: new Set(), edges: [], centerId: null, history: [], width: 650, height: 460, alpha: 0 };
function snapshot(engine: RelationshipForce): Snapshot {
    return { nodes: engine.nodes.map(n => ({ ...n })), visibleIds: new Set(engine.visibleNodes.map(n => n.id)), visibleEdgeIds: new Set(engine.visibleEdges.map(e => e.id)), edges: engine.allEdges, centerId: engine.centerId, history: engine.history.slice(), ...engine.dimensions, alpha: engine.simulation.alpha() };
}
type Rect = {
    x: number;
    y: number;
    width: number;
    height: number;
};
function overlaps(a: Rect, b: Rect, gap = 6) { return Math.abs(a.x - b.x) < (a.width + b.width) / 2 + gap && Math.abs(a.y - b.y) < (a.height + b.height) / 2 + gap; }
function isGestureBackground(target: EventTarget | null): target is Element {
    return target instanceof Element && !target.closest('button,a,input,select,textarea,summary,[role="button"],[role="link"],[contenteditable="true"]');
}
function labelPosition(a: ForceNode, b: ForceNode, nodes: ForceNode[], labels: Rect[], width: number, height: number): Rect | null {
    const length = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    for (const t of [.5, .35, .65, .23, .77])
        for (const offset of [0, 18, -18, 32, -32]) {
            const rect = { x: a.x + (b.x - a.x) * t - (b.y - a.y) / length * offset, y: a.y + (b.y - a.y) * t + (b.x - a.x) / length * offset, width: 34, height: 19 };
            if (rect.x < 21 || rect.x > width - 21 || rect.y < 14 || rect.y > height - 14)
                continue;
            if (nodes.some(n => overlaps(rect, n, 8)) || labels.some(l => overlaps(rect, l, 5)))
                continue;
            return rect;
        }
    return null;
}
export function RelationshipGraph({ locale, presentation = RELATIONSHIP_DEMO, embedding, onInteractionChange, navigation, inspectionFooter, restoreContext }: Readonly<{
    locale: HomepageLocale;
    presentation?: RelationshipGraphPresentation;
    embedding?: Readonly<{ id: string; title: string; question: string }>;
    onInteractionChange?: (edgeId: string | null) => void;
    navigation?: GraphNavigation;
    restoreContext?: GraphRestoreContext | null;
    inspectionFooter?: (disclaimer: ReactNode) => ReactNode;
}>) {
    const copy = RELATIONSHIP_GRAPH_COPY[locale];
    const reducedMotion = useReducedMotion();
    const viewportRef = useRef<HTMLDivElement>(null);
    const engineRef = useRef<RelationshipForce | null>(null);
    const pendingFocus = useRef<string | null>(null);
    const pendingFocusSource = useRef<HTMLButtonElement | null>(null);
    const activation = useRef<ReturnType<typeof createGraphActivation> | null>(null);
    const restored = useRef<string | null>(null);
    const returnFocus = useRef<string | null>(null);
    const reducedRef = useRef(reducedMotion);
    const [frame, setFrame] = useState<Snapshot>(EMPTY);
    const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
    const [focusedNodeId, setFocusedNodeId] = useState<string | null>(null);
    const activeNodeId = [hoveredNodeId, focusedNodeId].find(id => id && frame.visibleIds.has(id)) ?? null;
    const truth = describeRelationshipGraphPresentation(presentation, locale);
    const graphId = embedding?.id ?? 'research-subjects';
    const titleId = embedding ? `${graphId}-title` : 'relationship-graph-title';
    const instructionsId = embedding ? `${graphId}-instructions` : 'relationship-instructions';
    const disclosure = presentation === RELATIONSHIP_DEMO || (embedding && presentation.prototype)
        ? { eyebrow: locale === 'zh' ? '原型 / 演示关系数据' : 'PROTOTYPE / DEMO RELATIONSHIP DATA', disclaimer: locale === 'zh' ? '关系与系数仅为交互演示，不代表真实研究结论。' : 'Relationships and coefficients are interaction examples, not real research conclusions.' }
        : truth;
    useLayoutEffect(() => {
        const viewport = viewportRef.current;
        if (!viewport)
            return;
        const dimensions = () => ({ width: Math.max(160, viewport.clientWidth), height: Math.max(160, viewport.clientHeight) });
        const engine = createRelationshipForce(presentation, dimensions());
        engineRef.current = engine;
        engine.settle();
        setFrame(snapshot(engine));
        const observer = new ResizeObserver(() => {
            const next = dimensions();
            if (next.width === engine.dimensions.width && next.height === engine.dimensions.height)
                return;
            engine.resize(next);
            if (reducedRef.current)
                engine.settle();
            setFrame(snapshot(engine));
        });
        observer.observe(viewport);
        return () => { observer.disconnect(); engine.dispose(); engineRef.current = null; };
    }, [presentation]);
    useLayoutEffect(() => {
        const engine = engineRef.current;
        if (!engine || !restoreContext || restored.current === restoreContext.key) return;
        restored.current = restoreContext.key;
        if (!engine.nodes.some(node => node.id === restoreContext.centerId)
            || !engine.nodes.some(node => node.id === restoreContext.focusId)) return;
        // Existing engine and stage own layout; only restore the validated inspection identity.
        engine.recenter(restoreContext.centerId);
        returnFocus.current = restoreContext.focusId;
        activation.current?.reset();
        setFrame(snapshot(engine));
    }, [presentation, restoreContext]);
    useLayoutEffect(() => {
        const viewport = viewportRef.current, id = returnFocus.current;
        if (!viewport || !id || !frame.visibleIds.has(id)) return;
        const target = Array.from(viewport.querySelectorAll<HTMLButtonElement>('button[data-node-id][data-visible="true"]'))
            .find(button => button.dataset.nodeId === id);
        if (!target) return;
        returnFocus.current = null;
        const active = document.activeElement;
        // A deliberate focus outside the graph while data loads wins over restoration.
        if (active && active !== document.body && !viewport.closest('[data-relationship-graph]')?.contains(active)) return;
        target.focus({ preventScroll: true });
    }, [frame.visibleIds]);
    useEffect(() => {
        reducedRef.current = reducedMotion;
        const engine = engineRef.current, viewport = viewportRef.current;
        if (!engine || !viewport)
            return;
        let intersecting = false, frameId = 0, cancelled = false, lastTime = 0;
        function draw(time: number) {
            frameId = 0;
            if (cancelled || navigation?.pending)
                return;
            if (time - lastTime >= 16) {
                if (engine!.advance(time))
                    setFrame(snapshot(engine!));
                lastTime = time;
            }
            if (!document.hidden && intersecting && !reducedMotion && !navigation?.pending)
                frameId = requestAnimationFrame(draw);
        }
        function sync() {
            cancelAnimationFrame(frameId);
            frameId = 0;
            const visible = intersecting && !document.hidden && !navigation?.pending;
            engine!.setActivity({ visible, reducedMotion });
            if (reducedMotion && !navigation?.pending) {
                engine!.settle();
                setFrame(snapshot(engine!));
            }
            else if (visible)
                frameId = requestAnimationFrame(draw);
        }
        const observer = new IntersectionObserver(entries => { intersecting = entries.some(e => e.isIntersecting); sync(); }, { threshold: .05 });
        observer.observe(viewport);
        document.addEventListener('visibilitychange', sync);
        sync();
        return () => { cancelled = true; cancelAnimationFrame(frameId); observer.disconnect(); document.removeEventListener('visibilitychange', sync); };
    }, [presentation, reducedMotion, navigation?.pending]);
    useLayoutEffect(() => {
        const viewport = viewportRef.current;
        if (!viewport) return;
        const next = reconcileRelationshipFocus(viewport, frame.visibleIds, frame.centerId, {
            hoveredNodeId, focusedNodeId, pendingFocusId: pendingFocus.current, pendingFocusSource: pendingFocusSource.current,
        });
        if (next.hoveredNodeId !== hoveredNodeId) setHoveredNodeId(next.hoveredNodeId);
        if (next.focusedNodeId !== focusedNodeId) setFocusedNodeId(next.focusedNodeId);
        pendingFocus.current = next.pendingFocusId;
        if (!next.pendingFocusId) pendingFocusSource.current = null;
    }, [frame.centerId, frame.visibleIds, hoveredNodeId, focusedNodeId]);
    const activate = useCallback((id?: string) => {
        if (!id) activation.current?.reset();
        const engine = engineRef.current;
        if (!engine)
            return;
        if (id && !engine.visibleNodes.some(node => node.id === id)) return;
        const changed = id ? engine.recenter(id) : engine.back();
        if (!changed)
            return;
        pendingFocus.current = engine.centerId;
        const activeButton = document.activeElement;
        pendingFocusSource.current = activeButton instanceof HTMLButtonElement
            && viewportRef.current?.closest('[data-relationship-graph]')?.contains(activeButton) ? activeButton : null;
        if (reducedMotion)
            engine.settle();
        setFrame(snapshot(engine));
    }, [reducedMotion]);
    useLayoutEffect(() => {
        activation.current = createGraphActivation(id => activate(id), navigation ? id => {
            if (navigation.pending) return;
            const href = navigation.destinations.get(id);
            if (href) navigation.open(href, id);
        } : undefined);
        return () => { activation.current = null; };
    }, [activate, navigation, presentation]);
    const visibleNodes = frame.nodes.filter(n => frame.visibleIds.has(n.id));
    const visiblePresentation = { ...presentation, nodes: visibleNodes.map(n => n.model), edges: frame.edges.filter(e => frame.visibleEdgeIds.has(e.id)) };
    const neighborhood = resolveRelationshipNeighborhoodState(visiblePresentation, activeNodeId);
    const neighbors = new Set(neighborhood.neighborNodeIds), activeEdges = new Set(neighborhood.activeEdgeIds);
    const selectedEdgeId = frame.edges.find(edge => frame.visibleEdgeIds.has(edge.id)
        && (activeNodeId ? edge.source === activeNodeId || edge.target === activeNodeId : edge.source === frame.centerId || edge.target === frame.centerId))?.id ?? null;
    useEffect(() => { onInteractionChange?.(selectedEdgeId); }, [selectedEdgeId, onInteractionChange]);
    const byId = new Map(frame.nodes.map(n => [n.id, n]));
    const inspectedNode = byId.get(activeNodeId ?? frame.centerId ?? '')?.model;
    const fullVisualLabel = inspectedNode?.visualLabel ? inspectedNode.label[locale] : null;
    const occupied: Rect[] = [];
    const edges = frame.edges.map(edge => {
        const a = byId.get(edge.source)!, b = byId.get(edge.target)!;
        const highlighted = activeEdges.has(edge.id), amount = formatRelationshipAmount(edge.value, locale);
        const placement = highlighted && amount ? labelPosition(a, b, visibleNodes, occupied, frame.width, frame.height) : null;
        if (placement)
            occupied.push(placement);
        return { edge, a, b, highlighted, amount, placement };
    });
    return <section id={graphId} aria-labelledby={titleId} className={`${styles.relationshipGraph} ${graphStyles.graph}`} data-relationship-graph data-center-node={frame.centerId} data-history-depth={frame.history.length} data-visible-node-count={visibleNodes.length} data-visible-edge-count={frame.visibleEdgeIds.size} data-layout-node-count={frame.nodes.length} data-interaction-blocked="false" data-reduced-motion={String(reducedMotion)} data-force-alpha={frame.alpha} data-active-node-id={activeNodeId ?? ''} data-visible-coefficient-count={edges.filter(e => e.placement).length} data-prototype={String(presentation.prototype)} data-capability={truth.capability}>
    <p className="sr-only" id={instructionsId}>{copy.graphInstructions}</p>
    <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">{frame.centerId ? `${copy.centerChanged}: ${byId.get(frame.centerId)?.model.label[locale] ?? ''}` : ''}</p>
    <header className={`${styles.relationshipGraphHeader} ${graphStyles.header}`}>
      <div><p className={styles.relationshipGraphEyebrow} data-relationship-prototype-disclosure>{disclosure.eyebrow}</p><h2 id={titleId} className={styles.relationshipGraphTitle}>{embedding?.title ?? copy.title}</h2><p className={`${styles.relationshipGraphQuestion} ${graphStyles.question}`}>{embedding?.question ?? copy.question}</p></div>
      <button type="button" className={styles.relationshipGraphBack} onClick={() => activate()} disabled={!frame.history.length}><span aria-hidden="true">←</span> {copy.back}</button>
    </header>
    <div ref={viewportRef} className={`${styles.relationshipGraphViewport} ${graphStyles.viewport}`} data-relationship-viewport
      onPointerDown={event => {
        if (isGestureBackground(event.target)) activation.current?.backgroundPointer(event.pointerType, {x: event.clientX, y: event.clientY});
        else if (event.target instanceof Element && !event.target.closest('[data-node-id]')) activation.current?.leave();
      }}
        onPointerLeave={event => {
          // Touch contact ends with leave before click; it is not a new navigation intent.
          if (event.pointerType === 'touch' && event.buttons === 0 && event.nativeEvent.relatedTarget === null) return;
          activation.current?.leave();
        }}
        onPointerCancel={() => activation.current?.leave()}
      onClick={event => {
        if (!isGestureBackground(event.target)) return;
        activation.current?.backgroundClick(event.detail);
      }}
      onDoubleClick={event => {
        if (!navigation || !isGestureBackground(event.target)) return;
        activation.current?.backgroundDoubleClick({x: event.clientX, y: event.clientY}, event.detail, event.isTrusted,
          id => frame.visibleIds.has(id) && !!navigation?.destinations.has(id));
      }}>
      <svg className={graphStyles.edges} width="100%" height="100%" aria-hidden="true">
        {edges.map(({ edge, a, b, highlighted, amount, placement }) => <g key={edge.id} data-edge-id={edge.id} data-visible={String(frame.visibleEdgeIds.has(edge.id))} data-relationship-edge-state={activeNodeId ? (highlighted ? 'active' : 'dim') : 'idle'} className={graphStyles.edge}>
          <line x1={a.x} y1={a.y} x2={b.x} y2={b.y}/>
          {placement ? <g data-relationship-edge-label data-relationship-coefficient-visible="true"><rect x={placement.x - 17} y={placement.y - 9.5} width="34" height="19" rx="7"/><text x={placement.x} y={placement.y} textAnchor="middle" dominantBaseline="central">{amount}</text></g> : null}
        </g>)}
      </svg>
      {frame.nodes.map(n => {
            const centered = n.id === frame.centerId, visible = frame.visibleIds.has(n.id);
            const visualState = activeNodeId ? (n.id === activeNodeId ? 'active' : neighbors.has(n.id) ? 'neighbor' : 'dim') : 'idle';
            const eligible = visible && n.model.type === 'stock' && !!navigation?.destinations.has(n.id);
            return <button key={n.id} type="button" data-node-id={n.id} data-relationship-action data-relationship-center-focus={centered ? 'true' : undefined} data-centered={String(centered)} data-visible={String(visible)} data-level={n.level} data-node-type={n.model.type} data-relationship-node-state={visualState} className={graphStyles.node} style={{ left: n.x, top: n.y, width: n.width, height: n.height }} tabIndex={visible ? 0 : -1} aria-hidden={!visible} aria-describedby={instructionsId} aria-label={`${n.model.label[locale]} · ${centered ? copy.center : copy.select}`} aria-pressed={centered}
              onPointerDown={event => activation.current?.pointer(event.pointerType, {x: event.clientX, y: event.clientY})}
              onClick={event => navigation ? activation.current?.click(n.id, eligible, event.detail, {x: event.clientX, y: event.clientY}, event.isTrusted) : activate(n.id)}
              onDoubleClick={event => { if (navigation && visible) activation.current?.doubleClick(n.id, eligible, {
                x: event.clientX, y: event.clientY, detail: event.detail, trusted: event.isTrusted,
                eligible: id => frame.visibleIds.has(id) && navigation.destinations.has(id),
              }); }}
              onKeyDown={event => { if (navigation && visible && activation.current?.key(n.id, eligible, event.key, event.repeat)) event.preventDefault(); }}
              onMouseEnter={() => setHoveredNodeId(n.id)} onMouseLeave={() => setHoveredNodeId(null)} onFocus={() => { setHoveredNodeId(null); setFocusedNodeId(n.id); }} onBlur={() => { activation.current?.leave(true); setFocusedNodeId(null); }}>
          <span className={graphStyles.dot} aria-hidden="true"/><strong>{(n.model.visualLabel ?? n.model.label)[locale]}</strong>
          {centered ? <small>{copy.center}</small> : null}
        </button>;
        })}
      <ul className="sr-only">{edges.filter(({ edge }) => frame.visibleEdgeIds.has(edge.id)).map(({ edge }) => <li key={edge.id}>{byId.get(edge.source)?.model.label[locale]} — {byId.get(edge.target)?.model.label[locale]}: {edge.provenance.label[locale]} · {formatRelationshipValue(edge.value, locale)}</li>)}</ul>
    </div>
    {inspectionFooter ? inspectionFooter(<>{fullVisualLabel ? <><span data-relationship-full-label>{fullVisualLabel}</span><br/></> : null}{disclosure.disclaimer}</>) : <p className={`${styles.relationshipGraphDisclaimer} ${graphStyles.disclaimer}`}>{fullVisualLabel ? <><span data-relationship-full-label>{fullVisualLabel}</span><br/></> : null}{disclosure.disclaimer}</p>}
  </section>;
}
