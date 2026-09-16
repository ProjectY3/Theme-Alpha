import type { RelationshipEdge, RelationshipGraphPresentation, RelationshipNode } from './relationship-graph';
export type DemoCategory = 'THEME' | 'SUPPLY_CHAIN' | 'TECHNOLOGY' | 'MARKET' | 'COMPANY';
export type DemoNode = RelationshipNode & Readonly<{
    category: DemoCategory;
    code?: string;
    tags: readonly string[];
    level: number;
    metadata: Readonly<{
        status: 'PROTOTYPE';
        disclosure: string;
    }>;
}>;
export type DemoEdge = RelationshipEdge & Readonly<{
    relationType: DemoCategory;
    coefficient: number;
    label: Readonly<{
        zh: string;
        en: string;
    }>;
    status: 'PROTOTYPE';
}>;
const node = (id: string, zh: string, en: string, category: DemoCategory, type: RelationshipNode['type'], level = 1): DemoNode => Object.freeze({
    id, label: Object.freeze({ zh, en }), category, type, level,
    prototype: true, capability: 'PROTOTYPE', tags: Object.freeze(['DEMO']),
    metadata: Object.freeze({ status: 'PROTOTYPE', disclosure: 'DEMO RELATIONSHIP DATA — interaction examples, not research conclusions' }),
});
const nodes = Object.freeze([
    node('unitree', '宇树科技', 'Unitree', 'COMPANY', 'company', 0),
    node('humanoid', '人形机器人', 'Humanoids', 'THEME', 'theme'),
    node('reducer', '减速器产业链', 'Reducers', 'SUPPLY_CHAIN', 'industry-chain'),
    node('sensing', '感知系统', 'Sensing', 'TECHNOLOGY', 'industry-chain'),
    node('zhongda', '中大力德', 'Zhongda', 'COMPANY', 'stock'),
    node('harmonic', '绿的谐波', 'Leaderdrive', 'COMPANY', 'stock'),
    node('moons', '鸣志电器', 'MOONS’', 'COMPANY', 'stock'),
    node('orbbec', '奥比中光', 'Orbbec', 'COMPANY', 'stock'),
    node('fii', '工业富联', 'FII', 'COMPANY', 'stock', 2),
    node('ai-hardware', 'AI 硬件', 'AI Hardware', 'TECHNOLOGY', 'theme', 2),
    node('applications', '机器人应用', 'Applications', 'MARKET', 'theme', 2),
]);
const edge = (source: string, target: string, coefficient: number): DemoEdge => Object.freeze({
    id: `demo-${source}-${target}`, source, target, relationship: 'high-related-stock',
    relationType: nodes.find(node => node.id === target)!.category, coefficient, status: 'PROTOTYPE',
    label: Object.freeze({ zh: '演示关联', en: 'Demo association' }),
    value: Object.freeze({ amount: coefficient, metric: 'coefficient', scale: 'coefficient', unit: '0–1', direction: 'undirected' }),
    provenance: Object.freeze({ status: 'PROTOTYPE', label: Object.freeze({ zh: '交互示例，非研究结论', en: 'Interaction example, not a research conclusion' }) }),
});
export const RELATIONSHIP_DEMO: RelationshipGraphPresentation & Readonly<{
    nodes: readonly DemoNode[];
    edges: readonly DemoEdge[];
}> = Object.freeze({
    nodes,
    edges: Object.freeze([
        edge('unitree', 'humanoid', .86), edge('unitree', 'reducer', .79), edge('unitree', 'sensing', .72),
        edge('unitree', 'zhongda', .68), edge('unitree', 'harmonic', .61), edge('unitree', 'moons', .72), edge('unitree', 'orbbec', .68),
        edge('humanoid', 'moons', .79), edge('humanoid', 'applications', .61), edge('reducer', 'harmonic', .86), edge('reducer', 'zhongda', .72),
        edge('sensing', 'orbbec', .79), edge('sensing', 'ai-hardware', .68), edge('ai-hardware', 'fii', .61), edge('applications', 'fii', .68),
    ]),
    initialCenterId: 'unitree', prototype: true, capability: 'PROTOTYPE',
    provenance: Object.freeze({ status: 'PROTOTYPE', label: Object.freeze({ zh: '原型关系数据 · 非真实研究结论', en: 'DEMO RELATIONSHIP DATA · not real research conclusions' }) }),
});
