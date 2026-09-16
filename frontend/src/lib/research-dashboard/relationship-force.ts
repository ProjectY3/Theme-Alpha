import { forceSimulation, forceLink, forceManyBody, forceCollide, forceX, forceY, type SimulationNodeDatum } from 'd3-force';
import { projectRelationshipGraph, type RelationshipGraphPresentation, type RelationshipNode } from './relationship-graph';
export type ForceNode = SimulationNodeDatum & {
    id: string;
    x: number;
    y: number;
    vx: number;
    vy: number;
    width: number;
    height: number;
    level: number;
    model: RelationshipNode;
};
export type GraphDimensions = Readonly<{
    width: number;
    height: number;
}>;
/** A single stopped D3 simulation. Its owner schedules frames; D3 never owns a second timer. */
export function createRelationshipForce(presentation: RelationshipGraphPresentation, initialDimensions: GraphDimensions) {
    const projection = projectRelationshipGraph(presentation, presentation.initialCenterId);
    const nodes: ForceNode[] = projection.nodes.map(model => ({ id: model.id, model, x: NaN, y: NaN, vx: 0, vy: 0, width: 90, height: 44, level: 'level' in model ? Number(model.level) : 1 }));
    let dimensions = initialDimensions, centerId = projection.centerId;
    const history: string[] = [];
    let visible = true, reducedMotion = false, disposed = false;
    let active: ForceNode[] = nodes, activeEdges = projection.edges.slice();
    const entering = new Map<string, number>();
    const retiring = new Map<string, number>();
    let physical: ForceNode[] = nodes;
    const link = forceLink<ForceNode, {
        source: string | ForceNode;
        target: string | ForceNode;
    }>().id(n => n.id).strength(.12);
    const x = forceX<ForceNode>().strength(n => n.id === centerId ? .4 : .028);
    const y = forceY<ForceNode>().strength(n => n.id === centerId ? .4 : .028);
    const boundaryX = forceX<ForceNode>().strength(1.2);
    const boundaryY = forceY<ForceNode>().strength(1.2);
    const charge = forceManyBody<ForceNode>().strength(-150).distanceMax(450);
    const collision = forceCollide<ForceNode>().radius(n => Math.hypot(n.width, n.height) / 2 + 7).iterations(5).strength(1);
    const simulation = forceSimulation<ForceNode>(nodes).stop().alphaDecay(.065).velocityDecay(.42)
        .force('link', link).force('charge', charge)
        .force('center-x', x).force('center-y', y)
        .force('boundary-x', boundaryX).force('boundary-y', boundaryY).force('collision', collision);
    simulation.force('viewport', () => {
        // Collision can add outward velocity after the soft boundary force.
        // Bound the final step before D3 integrates it; retain node identities,
        // dimensions, topology and the single simulation owner.
        const damping = 1 - simulation.velocityDecay();
        for (const n of physical) {
            const nextX = n.x + n.vx * damping, nextY = n.y + n.vy * damping;
            const minX = n.width / 2 + 8, minY = n.height / 2 + 8;
            n.vx = (Math.max(minX, Math.min(dimensions.width - minX, nextX)) - n.x) / damping;
            n.vy = (Math.max(minY, Math.min(dimensions.height - minY, nextY)) - n.y) / damping;
        }
    });
    function configure() {
        const limit = dimensions.width < 400 ? 4 : dimensions.height < 300 ? 7 : nodes.length;
        const selected = new Set<string>();
        // Keep the actual Back destination in the mobile context. Reserve the
        // connecting path, not a fixed display slot or a coordinate trajectory.
        const paths = centerId ? [[centerId]] : [];
        const visited = new Set<string>();
        let retainedPath = centerId ? [centerId] : [];
        while (paths.length) {
            const path = paths.shift()!;
            const end = path[path.length - 1]!;
            if (end === history.at(-1)) { retainedPath = path; break; }
            if (visited.has(end)) continue;
            visited.add(end);
            for (const edge of projection.edges) {
                const next = edge.source === end ? edge.target : edge.target === end ? edge.source : null;
                if (next && !visited.has(next)) paths.push([...path, next]);
            }
        }
        const queue = retainedPath.slice();
        while (queue.length && selected.size < limit) {
            const id = queue.shift()!;
            if (selected.has(id))
                continue;
            selected.add(id);
            for (const edge of projection.edges) {
                if (edge.source === id && !selected.has(edge.target))
                    queue.push(edge.target);
                if (edge.target === id && !selected.has(edge.source))
                    queue.push(edge.source);
            }
        }
        const priorIds = new Set(active.map(n => n.id));
        for (const n of active) if (!selected.has(n.id) && !entering.has(n.id)) retiring.set(n.id, 14);
        active = nodes.filter(n => selected.has(n.id));
        for (const n of active) {
            if (!priorIds.has(n.id) && !retiring.has(n.id)) entering.set(n.id, 6);
            retiring.delete(n.id);
        }
        for (const id of entering.keys()) if (!selected.has(id)) entering.delete(id);
        activeEdges = projection.edges.filter(e => selected.has(e.source) && selected.has(e.target));
        // Membership changes first finish their short outgoing fade at the current
        // positions. Only then reheat the same simulation for the new neighborhood.
        // This avoids forcing old and new mobile neighborhoods into compact space.
        if (!retiring.size) beginLayout();
    }
    function beginLayout() {
        physical = active;
        const small = dimensions.width < 400;
        for (const n of nodes) {
            const company = n.model.type === 'stock' || n.model.type === 'company';
            n.width = n.id === centerId ? (small ? 90 : 112) : n.level === 2 ? (small ? 70 : 82) : company ? (small ? 70 : 92) : (small ? 76 : 104);
            n.height = n.id === centerId ? 56 : 44;
        }
        // links mutate their endpoints; never hand the immutable domain edges to D3.
        link.links([]);
        simulation.nodes(physical);
        link.links(activeEdges.map(e => ({ source: e.source, target: e.target })));
        link.distance(edge => {
            const a = edge.source as ForceNode, b = edge.target as ForceNode;
            return (small ? 100 : 138) + Math.max(a.level, b.level) * 12;
        });
        collision.radius(n => Math.hypot(n.width, n.height) / 2 + 7);
        charge.strength(small ? -60 : -150);
        simulation.velocityDecay(small ? .58 : .42);
        x.x(dimensions.width / 2).strength(n => n.id === centerId ? (small ? .24 : .4) : .028);
        y.y(dimensions.height / 2).strength(n => n.id === centerId ? (small ? .24 : .4) : .028);
        simulation.alpha(.8);
    }
    function refreshBoundaryTargets() {
        // D3 positional forces engage before the actual viewport edge. Collision
        // precedes the final pre-integration viewport velocity constraint.
        const strength = .85 / Math.max(.001, simulation.alpha());
        boundaryX.strength(strength).x(n => Math.max(40 + n.width / 2, Math.min(dimensions.width - 40 - n.width / 2, n.x)));
        boundaryY.strength(strength).y(n => Math.max(40 + n.height / 2, Math.min(dimensions.height - 40 - n.height / 2, n.y)));
    }
    function tick(count = 1) {
        if (disposed)
            return;
        for (let i = 0; i < count; i++) {
            if (retiring.size) {
                for (const [id, remaining] of retiring) {
                    if (remaining <= 1) retiring.delete(id);
                    else retiring.set(id, remaining - 1);
                }
                if (retiring.size) continue;
                beginLayout();
            }
            refreshBoundaryTargets();
            simulation.tick();
            // Membership changes are solved by D3 while incoming nodes are transparent.
            // Wait for outgoing fades, then reveal only safely separated entrants.
            for (const [id, remaining] of entering) {
                const node = active.find(n => n.id === id)!;
                const blocked = node.x < node.width / 2 + 8 || node.y < node.height / 2 + 8
                    || node.x > dimensions.width - node.width / 2 - 8 || node.y > dimensions.height - node.height / 2 - 8
                    || physical.some(other => other !== node
                    && Math.abs(node.x - other.x) < (node.width + other.width) / 2 + 6
                    && Math.abs(node.y - other.y) < (node.height + other.height) / 2 + 6);
                if (remaining <= 1 && !blocked) entering.delete(id);
                else entering.set(id, Math.max(0, remaining - 1));
            }
        }
    }
    configure();
    return {
        nodes, simulation,
        get allEdges() { return projection.edges; },
        get centerId() { return centerId; }, get history() { return history as readonly string[]; },
        get visibleNodes() { return active.filter(n => !entering.has(n.id)); },
        get drawableNodes() { return physical.filter(n => !entering.has(n.id)); },
        get visibleEdges() { return activeEdges.filter(edge => !entering.has(edge.source) && !entering.has(edge.target)); },
        get dimensions() { return dimensions; },
        recenter(id: string) {
            if (disposed || id === centerId || !nodes.some(n => n.id === id))
                return false;
            if (centerId)
                history.push(centerId);
            centerId = id;
            configure();
            return true;
        },
        back() {
            if (disposed || !history.length)
                return false;
            centerId = history.pop()!;
            configure();
            return true;
        },
        resize(next: GraphDimensions) { if (disposed)
            return; dimensions = next; configure(); },
        tick,
        settle() { tick(240); simulation.alpha(0); },
        setActivity(activity: {
            visible: boolean;
            reducedMotion: boolean;
        }) { visible = activity.visible; reducedMotion = activity.reducedMotion; },
        advance(time: number) {
            if (disposed || !visible || reducedMotion)
                return false;
            // Tiny changes to attraction (not positions) keep the settled network gently alive.
            const amplitude = dimensions.width < 400 ? .35 : 1.25;
            x.x(dimensions.width / 2 + Math.sin(time / 2200) * amplitude);
            y.y(dimensions.height / 2 + Math.cos(time / 2700) * amplitude);
            simulation.alpha(Math.max(.018, simulation.alpha()));
            tick();
            return true;
        },
        dispose() { disposed = true; simulation.stop(); },
    };
}
export type RelationshipForce = ReturnType<typeof createRelationshipForce>;
