import { useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, type ThreeEvent } from '@react-three/fiber';
import { Html } from '@react-three/drei';
import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import * as THREE from 'three';
import { useTheme } from '../../../lib/theme';
import { DARK, LIGHT, PaletteContext, usePalette } from '../work/sims/kit';
import { AGENT_COUNT, DOMAINS } from '../agents';

/**
 * Fig. 00, the hero: the team's 20 production agents as an interactive,
 * drag-to-orbit 3D astrolabe constellation. Curved geodesic Bezier threads,
 * sculpted counter-rotating gyroscopic domain hubs, 3-segment comet traffic
 * trails, calibrated equatorial meridian rings, and domain focus choreography.
 */

type Node = {
    name: string;
    summary: string;
    link?: string;
    domain: string;
    domainId: string;
    pos: THREE.Vector3;
    hub: boolean;
    domainIndex: number;
    agentOrdinal: number;
};

type Edge = {
    from: number;
    to: number;
    kind: 'spoke' | 'ring' | 'cross';
    ctrl: THREE.Vector3;
    length: number;
};

function prng(seed: number) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** Evaluates a quadratic Bezier curve at parameter t in [0, 1] into `out`. */
function evalQuad(a: THREE.Vector3, c: THREE.Vector3, b: THREE.Vector3, t: number, out: THREE.Vector3) {
    const it = 1 - t;
    const w0 = it * it;
    const w1 = 2 * it * t;
    const w2 = t * t;
    out.set(
        a.x * w0 + c.x * w1 + b.x * w2,
        a.y * w0 + c.y * w1 + b.y * w2,
        a.z * w0 + c.z * w1 + b.z * w2,
    );
    return out;
}

function makeEdge(nodes: Node[], from: number, to: number, kind: Edge['kind']): Edge {
    const a = nodes[from].pos;
    const b = nodes[to].pos;
    const mid = a.clone().add(b).multiplyScalar(0.5);
    const dist = a.distanceTo(b);
    const bow = kind === 'ring' ? dist * 0.22 : kind === 'cross' ? dist * 0.28 : dist * 0.1;
    const outward = mid.lengthSq() > 0.001 ? mid.clone().normalize() : new THREE.Vector3(0, 1, 0);
    const ctrl = mid.addScaledVector(outward, bow);
    return { from, to, kind, ctrl, length: Math.max(0.45, dist * (1 + bow * 0.35)) };
}

/** Hubs on a tetrahedron, agents on a golden-spiral shell around their hub. */
function layout() {
    const rand = prng(20261115);
    const corners = [
        new THREE.Vector3(0.0, 1.0, 0.35),
        new THREE.Vector3(-1.05, -0.45, 0.55),
        new THREE.Vector3(1.05, -0.4, 0.45),
        new THREE.Vector3(0.05, -0.2, -1.1),
    ];
    const nodes: Node[] = [];
    const edges: Edge[] = [];
    const hubIndex: number[] = [];
    let ordinal = 0;

    DOMAINS.forEach((d, di) => {
        const hub = corners[di % corners.length].clone().multiplyScalar(1.06);
        hubIndex.push(nodes.length);
        nodes.push({
            name: d.name,
            summary: `${d.agents.length} agents running in production.`,
            domain: d.name,
            domainId: d.id,
            pos: hub,
            hub: true,
            domainIndex: di,
            agentOrdinal: 0,
        });
        const n = d.agents.length;
        d.agents.forEach((agent, k) => {
            const y = 1 - (2 * (k + 0.5)) / n;
            const r = Math.sqrt(1 - y * y);
            const phi = k * 2.399963 + di;
            const dir = new THREE.Vector3(Math.cos(phi) * r, y, Math.sin(phi) * r);
            dir.add(hub.clone().normalize().multiplyScalar(0.9)).normalize();
            const pos = hub.clone().add(dir.multiplyScalar(0.54 + rand() * 0.26));
            const i = nodes.length;
            ordinal += 1;
            nodes.push({
                name: agent.name,
                summary: agent.summary,
                link: agent.link,
                domain: d.name,
                domainId: d.id,
                pos,
                hub: false,
                domainIndex: di,
                agentOrdinal: ordinal,
            });
            edges.push(makeEdge(nodes, hubIndex[di], i, 'spoke'));
        });
    });

    for (let a = 0; a < hubIndex.length; a++) {
        for (let b = a + 1; b < hubIndex.length; b++) {
            edges.push(makeEdge(nodes, hubIndex[a], hubIndex[b], 'ring'));
        }
    }

    const agents = nodes.map((n, i) => (n.hub ? -1 : i)).filter((i) => i >= 0);
    let guard = 0;
    let made = 0;
    while (made < 10 && guard++ < 450) {
        const a = agents[Math.floor(rand() * agents.length)];
        const b = agents[Math.floor(rand() * agents.length)];
        if (nodes[a].domainIndex === nodes[b].domainIndex) continue;
        if (nodes[a].pos.distanceTo(nodes[b].pos) > 2.15) continue;
        if (edges.some((e) => (e.from === a && e.to === b) || (e.from === b && e.to === a))) continue;
        edges.push(makeEdge(nodes, a, b, 'cross'));
        made++;
    }
    return { nodes, edges, hubIndex };
}

const { nodes: NODES, edges: EDGES, hubIndex: HUB_INDICES } = layout();

const NODE_EDGES: Array<Array<{ edgeIdx: number; other: number; forward: boolean }>> = NODES.map((_, i) =>
    EDGES.reduce<Array<{ edgeIdx: number; other: number; forward: boolean }>>((acc, e, edgeIdx) => {
        if (e.from === i) acc.push({ edgeIdx, other: e.to, forward: true });
        else if (e.to === i) acc.push({ edgeIdx, other: e.from, forward: false });
        return acc;
    }, []),
);

const AGENTS = NODES.map((n, i) => (n.hub ? -1 : i)).filter((i) => i >= 0);
const PULSES = 30;
const TRAIL_SEGMENTS = 3;
const ARC_STEPS = 12;

function buildCurvedGeometry(edges: Edge[]) {
    const pts: number[] = [];
    const p0 = new THREE.Vector3();
    const p1 = new THREE.Vector3();
    for (const e of edges) {
        const a = NODES[e.from].pos;
        const b = NODES[e.to].pos;
        const steps = e.kind === 'spoke' ? 6 : ARC_STEPS;
        for (let s = 0; s < steps; s++) {
            evalQuad(a, e.ctrl, b, s / steps, p0);
            evalQuad(a, e.ctrl, b, (s + 1) / steps, p1);
            pts.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z);
        }
    }
    return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
}

/** Soft optical radial sprite drawn once and disposed on unmount. */
function useGlowTexture() {
    const tex = useMemo(() => {
        const c = document.createElement('canvas');
        c.width = c.height = 64;
        const g = c.getContext('2d');
        if (g) {
            const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
            grad.addColorStop(0, 'rgba(255,255,255,1)');
            grad.addColorStop(0.22, 'rgba(255,255,255,0.52)');
            grad.addColorStop(0.55, 'rgba(255,255,255,0.12)');
            grad.addColorStop(1, 'rgba(255,255,255,0)');
            g.fillStyle = grad;
            g.fillRect(0, 0, 64, 64);
        }
        const t = new THREE.CanvasTexture(c);
        t.colorSpace = THREE.SRGBColorSpace;
        return t;
    }, []);
    useEffect(() => () => tex.dispose(), [tex]);
    return tex;
}

/** Calibrated equatorial & meridian astrolabe rings surrounding the constellation. */
function AstrolabeCage({ light }: { light: boolean }) {
    const p = usePalette();
    const outerRef = useRef<THREE.Group>(null);
    const innerRef = useRef<THREE.Group>(null);

    const tickGeo = useMemo(() => {
        const pts: number[] = [];
        const R = 2.18;
        const count = 48;
        for (let i = 0; i < count; i++) {
            const a = (i / count) * Math.PI * 2;
            const len = i % 6 === 0 ? 0.11 : 0.045;
            pts.push(Math.cos(a) * R, 0, Math.sin(a) * R);
            pts.push(Math.cos(a) * (R + len), 0, Math.sin(a) * (R + len));
        }
        return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    }, []);

    useEffect(() => () => tickGeo.dispose(), [tickGeo]);

    useFrame((_, dt) => {
        if (outerRef.current) outerRef.current.rotation.y += dt * 0.035;
        if (innerRef.current) innerRef.current.rotation.z -= dt * 0.028;
    });

    const ringOpacity = light ? 0.18 : 0.14;

    return (
        <group>
            {/* Equatorial calibrated dial */}
            <group ref={outerRef} rotation={[0.24, 0, -0.08]}>
                <mesh rotation={[-Math.PI / 2, 0, 0]}>
                    <ringGeometry args={[2.17, 2.185, 128]} />
                    <meshBasicMaterial color={p.ink} transparent opacity={ringOpacity} side={THREE.DoubleSide} depthWrite={false} />
                </mesh>
                <lineSegments geometry={tickGeo}>
                    <lineBasicMaterial color={p.ink} transparent opacity={ringOpacity * 1.4} depthWrite={false} />
                </lineSegments>
            </group>

            {/* Meridian orbital track */}
            <group ref={innerRef} rotation={[Math.PI / 2.2, 0.55, 0]}>
                <mesh>
                    <ringGeometry args={[2.32, 2.332, 128]} />
                    <meshBasicMaterial color={p.ink} transparent opacity={ringOpacity * 0.7} side={THREE.DoubleSide} depthWrite={false} />
                </mesh>
            </group>
        </group>
    );
}

/** Keeps ACESFilmic tone-mapping exposure calibrated across dark/light themes. */
function Exposure({ light }: { light: boolean }) {
    useFrame((state) => {
        const target = light ? 1.04 : 1.18;
        if (state.gl.toneMappingExposure !== target) {
            state.gl.toneMappingExposure = target;
        }
    });
    return null;
}

function Network({
    active,
    domainFilter,
    onHover,
    onSelect,
    onSelectDomain,
    stepDrag,
    wasDragged,
    light,
    compact,
}: {
    active: number | null;
    domainFilter: string | null;
    onHover: (i: number | null) => void;
    onSelect: (i: number) => void;
    onSelectDomain: (id: string | null) => void;
    stepDrag: (dt: number, focusYaw: number | null) => { yaw: number; pitch: number };
    wasDragged: () => boolean;
    light: boolean;
    compact: boolean;
}) {
    const p = usePalette();
    const group = useRef<THREE.Group>(null);
    const nodeRefs = useRef<Array<THREE.Mesh | null>>([]);
    const glowRefs = useRef<Array<THREE.Sprite | null>>([]);
    const hubRingARefs = useRef<Array<THREE.Mesh | null>>([]);
    const hubRingBRefs = useRef<Array<THREE.Mesh | null>>([]);
    const hubSonarRefs = useRef<Array<THREE.Mesh | null>>([]);
    const pulses = useRef<THREE.InstancedMesh>(null);
    const flash = useRef(new Float32Array(NODES.length));
    const sonar = useRef(new Float32Array(NODES.length));
    const glow = useGlowTexture();
    const blending = light ? THREE.NormalBlending : THREE.AdditiveBlending;

    const lines = useMemo(
        () => ({
            spokes: buildCurvedGeometry(EDGES.filter((e) => e.kind === 'spoke')),
            ring: buildCurvedGeometry(EDGES.filter((e) => e.kind === 'ring')),
            cross: buildCurvedGeometry(EDGES.filter((e) => e.kind === 'cross')),
        }),
        [],
    );

    useEffect(
        () => () => {
            lines.spokes.dispose();
            lines.ring.dispose();
            lines.cross.dispose();
        },
        [lines],
    );

    const domainLines = useMemo(() => {
        if (!domainFilter) return null;
        return buildCurvedGeometry(
            EDGES.filter(
                (e) =>
                    e.kind === 'spoke' &&
                    NODES[e.from].domainId === domainFilter &&
                    NODES[e.to].domainId === domainFilter,
            ),
        );
    }, [domainFilter]);

    useEffect(() => () => domainLines?.dispose(), [domainLines]);

    const lit = useMemo(() => {
        if (active === null) return null;
        return buildCurvedGeometry(EDGES.filter((e) => e.from === active || e.to === active));
    }, [active]);

    useEffect(() => () => lit?.dispose(), [lit]);

    // Target yaw that pivots the selected domain hub toward the viewer.
    const focusYaw = useMemo(() => {
        if (!domainFilter) return null;
        const hubIdx = HUB_INDICES.find((i) => NODES[i].domainId === domainFilter);
        if (hubIdx === undefined) return null;
        const pos = NODES[hubIdx].pos;
        return -Math.atan2(pos.x, pos.z);
    }, [domainFilter]);

    const walk = useMemo(() => {
        const rand = prng(7);
        return Array.from({ length: PULSES }, () => {
            const edgeIdx = Math.floor(rand() * EDGES.length);
            return {
                edgeIdx,
                forward: rand() > 0.5,
                t: rand(),
                speed: 0.38 + rand() * 0.48,
            };
        });
    }, []);

    const tmp = useMemo(() => ({ m: new THREE.Object3D(), v: new THREE.Vector3() }), []);

    useFrame((state, rawDt) => {
        const dt = Math.min(rawDt, 1 / 20);
        const elapsed = state.clock.elapsedTime;
        const g = group.current;

        if (g) {
            const { yaw, pitch } = stepDrag(dt, focusYaw);
            g.rotation.y = THREE.MathUtils.damp(g.rotation.y, yaw + state.pointer.x * 0.14, 6, dt);
            g.rotation.x = THREE.MathUtils.damp(g.rotation.x, 0.14 + pitch - state.pointer.y * 0.18, 5, dt);
            g.position.y = (compact ? 0.05 : 0.14) + Math.sin(elapsed * 0.65) * 0.045;
        }

        const f = flash.current;
        const sArr = sonar.current;
        const pm = pulses.current;

        walk.forEach((w, i) => {
            const e = EDGES[w.edgeIdx];
            w.t += (dt * w.speed) / e.length;
            if (w.t >= 1) {
                const arrived = w.forward ? e.to : e.from;
                f[arrived] = 1;
                if (NODES[arrived].hub) sArr[arrived] = 1;
                const nextList = NODE_EDGES[arrived];
                const pick = nextList[Math.floor(Math.random() * nextList.length)];
                w.edgeIdx = pick.edgeIdx;
                w.forward = pick.forward;
                w.t = 0;
            }
            if (pm) {
                const edge = EDGES[w.edgeIdx];
                const a = NODES[edge.from].pos;
                const b = NODES[edge.to].pos;
                const visible =
                    !domainFilter ||
                    NODES[edge.from].domainId === domainFilter ||
                    NODES[edge.to].domainId === domainFilter;
                const visScale = visible ? 1 : 0.28;

                for (let seg = 0; seg < TRAIL_SEGMENTS; seg++) {
                    const tSeg = Math.max(0, w.t - seg * 0.048);
                    const u = w.forward ? tSeg : 1 - tSeg;
                    evalQuad(a, edge.ctrl, b, u, tmp.v);
                    tmp.m.position.copy(tmp.v);
                    const taper = seg === 0 ? 1.05 : seg === 1 ? 0.68 : 0.4;
                    tmp.m.scale.setScalar(taper * visScale * (tSeg <= 0.01 ? 0.001 : 1));
                    tmp.m.updateMatrix();
                    pm.setMatrixAt(i * TRAIL_SEGMENTS + seg, tmp.m.matrix);
                }
            }
        });
        if (pm) pm.instanceMatrix.needsUpdate = true;

        NODES.forEach((n, i) => {
            f[i] = Math.max(0, f[i] - dt * 2.1);
            sArr[i] = Math.max(0, sArr[i] - dt * 1.15);

            const on = i === active ? 1 : 0;
            const inDomain = !domainFilter || n.domainId === domainFilter;
            const s = (inDomain ? 1 : 0.55) + f[i] * 0.34 + on * 0.72;
            nodeRefs.current[i]?.scale.setScalar(s);

            const gl = glowRefs.current[i];
            if (gl) {
                const base = n.hub ? 0.48 : 0.24;
                gl.scale.setScalar((n.hub ? 0.52 : 0.25) * (1 + f[i] * 0.6 + on * 1.35) * (inDomain ? 1 : 0.4));
                const dim = inDomain ? 1 : 0.2;
                (gl.material as THREE.SpriteMaterial).opacity =
                    Math.min(1, base + f[i] * 0.45 + on * 0.55) * (light ? 0.45 : 1) * dim;
            }

            if (n.hub) {
                const rA = hubRingARefs.current[i];
                const rB = hubRingBRefs.current[i];
                if (rA) {
                    rA.rotation.z = elapsed * (0.55 + n.domainIndex * 0.12);
                    rA.rotation.x = Math.PI / 3 + Math.sin(elapsed * 0.4 + n.domainIndex) * 0.2;
                }
                if (rB) {
                    rB.rotation.y = -elapsed * (0.7 + n.domainIndex * 0.1);
                    rB.rotation.x = -Math.PI / 4;
                }
                const sr = hubSonarRefs.current[i];
                if (sr) {
                    const pWave = 1 - sArr[i];
                    sr.visible = sArr[i] > 0.02;
                    sr.scale.setScalar(1 + pWave * 2.1);
                    (sr.material as THREE.MeshBasicMaterial).opacity = sArr[i] * (light ? 0.45 : 0.65) * (inDomain ? 1 : 0.2);
                }
            }
        });
    });

    const dimFactor = domainFilter ? 0.32 : 1;

    return (
        <group ref={group} scale={0.78} position={[0, compact ? 0.05 : 0.14, 0]}>
            <AstrolabeCage light={light} />

            {/* Curved Geodesic Edges */}
            <lineSegments geometry={lines.spokes}>
                <lineBasicMaterial color={p.ink} transparent opacity={(light ? 0.26 : 0.22) * dimFactor} depthWrite={false} />
            </lineSegments>
            <lineSegments geometry={lines.ring}>
                <lineBasicMaterial color={p.ink} transparent opacity={(light ? 0.4 : 0.34) * dimFactor} depthWrite={false} />
            </lineSegments>
            <lineSegments geometry={lines.cross}>
                <lineBasicMaterial color={p.ink} transparent opacity={(light ? 0.16 : 0.12) * dimFactor} depthWrite={false} />
            </lineSegments>

            {domainLines && (
                <lineSegments geometry={domainLines}>
                    <lineBasicMaterial color={p.ink} transparent opacity={light ? 0.7 : 0.62} depthWrite={false} />
                </lineSegments>
            )}
            {lit && (
                <lineSegments geometry={lit}>
                    <lineBasicMaterial color={p.ink} transparent opacity={0.95} depthWrite={false} />
                </lineSegments>
            )}

            {/* 3-Segment Comet Data Pulses */}
            <instancedMesh ref={pulses} args={[undefined, undefined, PULSES * TRAIL_SEGMENTS]} frustumCulled={false}>
                <sphereGeometry args={[0.024, 10, 10]} />
                <meshBasicMaterial color={p.ink} toneMapped={false} />
            </instancedMesh>

            {/* Nodes & Sculpted Gyroscopic Hubs */}
            {NODES.map((n, i) => {
                const inDomain = !domainFilter || n.domainId === domainFilter;
                const isLit = n.hub || i === active;
                return (
                    <group key={i} position={n.pos}>
                        <mesh
                            ref={(m) => {
                                nodeRefs.current[i] = m;
                            }}
                        >
                            <sphereGeometry args={[n.hub ? 0.092 : 0.048, 24, 24]} />
                            <meshStandardMaterial
                                color={light ? (isLit ? p.ink : '#404040') : (isLit ? p.paper : p.soft)}
                                emissive={light ? '#000000' : p.ink}
                                emissiveIntensity={light ? 0 : n.hub ? 0.55 : i === active ? 0.85 : 0.08}
                                metalness={n.hub ? 0.55 : 0.35}
                                roughness={n.hub ? 0.22 : 0.34}
                                transparent={!inDomain}
                                opacity={inDomain ? 1 : 0.28}
                            />
                        </mesh>

                        {n.hub && (
                            <>
                                <mesh
                                    ref={(m) => {
                                        hubRingARefs.current[i] = m;
                                    }}
                                >
                                    <torusGeometry args={[0.165, 0.006, 8, 48]} />
                                    <meshBasicMaterial color={p.ink} transparent opacity={inDomain ? 0.52 : 0.12} depthWrite={false} />
                                </mesh>
                                <mesh
                                    ref={(m) => {
                                        hubRingBRefs.current[i] = m;
                                    }}
                                >
                                    <torusGeometry args={[0.21, 0.0045, 8, 48]} />
                                    <meshBasicMaterial color={p.ink} transparent opacity={inDomain ? 0.32 : 0.08} depthWrite={false} />
                                </mesh>
                                <mesh
                                    ref={(m) => {
                                        hubSonarRefs.current[i] = m;
                                    }}
                                    rotation={[-Math.PI / 2, 0, 0]}
                                    visible={false}
                                >
                                    <ringGeometry args={[0.15, 0.165, 48]} />
                                    <meshBasicMaterial color={p.ink} transparent opacity={0} side={THREE.DoubleSide} depthWrite={false} />
                                </mesh>
                            </>
                        )}

                        <sprite
                            ref={(s) => {
                                glowRefs.current[i] = s;
                            }}
                        >
                            <spriteMaterial map={glow} color={p.ink} transparent depthWrite={false} blending={blending} />
                        </sprite>

                        {/* Invisible generous hit sphere */}
                        <mesh
                            visible={false}
                            onPointerOver={(e: ThreeEvent<PointerEvent>) => {
                                e.stopPropagation();
                                if (!n.hub) onHover(i);
                                document.body.style.cursor = 'pointer';
                            }}
                            onPointerOut={() => {
                                if (!n.hub) onHover(null);
                                document.body.style.cursor = '';
                            }}
                            onClick={(e: ThreeEvent<MouseEvent>) => {
                                e.stopPropagation();
                                if (wasDragged()) return;
                                if (n.hub) {
                                    onSelectDomain(domainFilter === n.domainId ? null : n.domainId);
                                } else {
                                    onSelect(i);
                                }
                            }}
                        >
                            <sphereGeometry args={[n.hub ? 0.24 : 0.17, 8, 8]} />
                        </mesh>

                        {n.hub && !compact && (
                            <Html center position={[0, 0.28, 0]} pointerEvents="none" zIndexRange={[20, 0]}>
                                <span
                                    className={`whitespace-nowrap font-mono text-[9px] uppercase tracking-[0.24em] transition-opacity duration-300 ${
                                        inDomain ? 'text-text-mute opacity-100' : 'text-text-mute opacity-25'
                                    }`}
                                >
                                    {n.name}
                                </span>
                            </Html>
                        )}
                    </group>
                );
            })}
        </group>
    );
}

export default function Constellation({ running }: { running: boolean }) {
    const light = useTheme() === 'light';
    const [compact] = useState(() => window.matchMedia('(max-width: 767px)').matches);
    const [domainFilter, setDomainFilter] = useState<string | null>(null);
    const [hovered, setHovered] = useState<number | null>(null);
    const [pinned, setPinned] = useState<number | null>(null);
    const [auto, setAuto] = useState(0);
    const [isDragging, setIsDragging] = useState(false);

    const dragState = useRef({ yaw: 0, pitch: 0, velX: 0, velY: 0, dragging: false, moved: 0 });
    const lastPointer = useRef({ x: 0, y: 0 });

    const eligible = useMemo(
        () => (domainFilter ? AGENTS.filter((i) => NODES[i].domainId === domainFilter) : AGENTS),
        [domainFilter],
    );

    useEffect(() => {
        if (!running || hovered !== null || pinned !== null) return;
        const id = window.setInterval(() => setAuto((a) => a + 1), 3200);
        return () => window.clearInterval(id);
    }, [running, hovered, pinned]);

    const handleDomainChange = (id: string | null) => {
        setDomainFilter(id);
        setPinned(null);
        setHovered(null);
        setAuto(0);
    };

    const active =
        hovered ??
        pinned ??
        eligible[(auto * (domainFilter ? 1 : 7)) % Math.max(1, eligible.length)] ??
        AGENTS[0];
    const activeNode = NODES[active];

    const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
        if ((e.target as HTMLElement).closest('button, a')) return;
        dragState.current.dragging = true;
        dragState.current.moved = 0;
        lastPointer.current = { x: e.clientX, y: e.clientY };
        setIsDragging(true);
    };

    const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
        if (!dragState.current.dragging) return;
        const dx = e.clientX - lastPointer.current.x;
        const dy = e.clientY - lastPointer.current.y;
        lastPointer.current = { x: e.clientX, y: e.clientY };
        dragState.current.moved += Math.hypot(dx, dy);
        dragState.current.yaw += dx * 0.0075;
        dragState.current.pitch = THREE.MathUtils.clamp(dragState.current.pitch + dy * 0.005, -0.58, 0.58);
        dragState.current.velX = dx * 0.0045;
        dragState.current.velY = dy * 0.0025;
    };

    const onPointerUp = () => {
        if (!dragState.current.dragging) return;
        dragState.current.dragging = false;
        setIsDragging(false);
    };

    const stepDrag = (dt: number, focusYaw: number | null) => {
        const drag = dragState.current;
        if (!drag.dragging) {
            drag.yaw += drag.velX;
            drag.pitch = THREE.MathUtils.clamp(drag.pitch + drag.velY, -0.58, 0.58);
            drag.velX *= Math.pow(0.06, dt);
            drag.velY *= Math.pow(0.06, dt);

            if (focusYaw !== null) {
                const diff = Math.atan2(Math.sin(focusYaw - drag.yaw), Math.cos(focusYaw - drag.yaw));
                drag.yaw += diff * Math.min(1, dt * 2.8);
            } else {
                drag.yaw += dt * 0.068;
            }
        }
        return { yaw: drag.yaw, pitch: drag.pitch };
    };

    const wasDragged = () => dragState.current.moved > 6;

    return (
        <div
            className={`relative h-full w-full select-none ${isDragging ? 'cursor-grabbing' : 'cursor-grab'}`}
            data-cursor="explore"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onPointerLeave={onPointerUp}
        >
            <Canvas
                frameloop={running ? 'always' : 'never'}
                dpr={[1, 2]}
                gl={{
                    antialias: true,
                    alpha: true,
                    toneMapping: THREE.ACESFilmicToneMapping,
                    toneMappingExposure: light ? 1.04 : 1.18,
                }}
                camera={{ fov: 38, position: [0, 0.08, 5.75], near: 0.1, far: 40 }}
                style={{ touchAction: 'pan-y', overflow: 'visible' }}
                onPointerMissed={() => {
                    if (dragState.current.moved <= 6) setPinned(null);
                }}
                aria-hidden="true"
            >
                <PaletteContext.Provider value={light ? LIGHT : DARK}>
                    <Exposure light={light} />
                    <hemisphereLight args={[light ? '#ffffff' : '#dce2ec', light ? '#cfcfd4' : '#0c0c10', light ? 1.15 : 0.75]} />
                    <directionalLight position={[4, 6, 5]} intensity={light ? 1.35 : 2.1} color="#ffffff" />
                    <directionalLight position={[-5, -3, -4]} intensity={light ? 0.5 : 0.9} color="#dbe4f0" />
                    <Network
                        active={active}
                        domainFilter={domainFilter}
                        onHover={setHovered}
                        onSelect={(i) => setPinned((cur) => (cur === i ? null : i))}
                        onSelectDomain={handleDomainChange}
                        stepDrag={stepDrag}
                        wasDragged={wasDragged}
                        light={light}
                        compact={compact}
                    />
                </PaletteContext.Provider>
            </Canvas>

            {/* Anchored Fig. 00 Telemetry HUD on desktop */}
            {!compact && activeNode && (
                <div className="pointer-events-none absolute inset-x-0 bottom-2 z-30 flex flex-col items-end gap-2.5 px-2">
                    <div className="pointer-events-auto w-full max-w-sm rounded-lg border border-hairline bg-veil px-4 py-3 backdrop-blur-sm transition-colors hover:border-hairline-strong">
                        <div className="flex items-center justify-between gap-3 font-mono text-[10px] uppercase tracking-[0.22em] text-text-mute">
                            <span className="flex items-center gap-2">
                                <span className="h-1.5 w-1.5 rounded-full bg-signal" aria-hidden="true" />
                                {activeNode.domain}
                            </span>
                            <span className="tabular-nums">
                                {String(activeNode.agentOrdinal).padStart(2, '0')} / {String(AGENT_COUNT).padStart(2, '0')} · DRAG 3D
                            </span>
                        </div>
                        <div className="mt-1.5 flex items-baseline justify-between gap-3">
                            <p className="font-display text-base font-medium tracking-[-0.01em] text-text-strong">
                                {activeNode.name}
                            </p>
                            {activeNode.link && (
                                <Link
                                    to={activeNode.link}
                                    data-cursor="open"
                                    className="inline-flex shrink-0 items-center gap-1 font-mono text-[10px] uppercase tracking-[0.2em] text-signal transition-opacity hover:opacity-75"
                                >
                                    Try demo
                                    <ArrowUpRight className="h-3 w-3" aria-hidden="true" />
                                </Link>
                            )}
                        </div>
                        <p className="mt-1 text-xs font-light leading-relaxed text-text-mute">{activeNode.summary}</p>
                    </div>

                    <div
                        className="pointer-events-auto flex flex-wrap justify-end gap-1.5"
                        role="radiogroup"
                        aria-label="Filter agent domains"
                    >
                        <button
                            type="button"
                            role="radio"
                            aria-checked={domainFilter === null}
                            onClick={() => handleDomainChange(null)}
                            data-cursor=""
                            className={`rounded-full border px-2 py-1.5 font-mono text-[10px] uppercase tracking-[0.08em] transition-colors xl:px-2.5 xl:tracking-[0.16em] ${
                                domainFilter === null
                                    ? 'border-signal/50 bg-signal/10 text-text-strong'
                                    : 'border-hairline bg-veil text-text-mute hover:border-hairline-strong hover:text-text-strong'
                            }`}
                        >
                            All {AGENT_COUNT}
                        </button>
                        {DOMAINS.map((d) => {
                            const on = domainFilter === d.id;
                            return (
                                <button
                                    key={d.id}
                                    type="button"
                                    role="radio"
                                    aria-checked={on}
                                    onClick={() => handleDomainChange(on ? null : d.id)}
                                    data-cursor=""
                                    className={`rounded-full border px-2 py-1.5 font-mono text-[10px] uppercase tracking-[0.08em] transition-colors xl:px-2.5 xl:tracking-[0.16em] ${
                                        on
                                            ? 'border-signal/50 bg-signal/10 text-text-strong'
                                            : 'border-hairline bg-veil text-text-mute hover:border-hairline-strong hover:text-text-strong'
                                    }`}
                                >
                                    {d.name}
                                </button>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* Mobile top caption */}
            {compact && activeNode && (
                <p className="pointer-events-none absolute inset-x-0 top-1 text-center" aria-hidden="true">
                    <span className="text-[11px] font-medium text-text-strong">{activeNode.name}</span>
                    <span className="ml-2 font-mono text-[9px] uppercase tracking-[0.18em] text-text-mute">{activeNode.domain}</span>
                </p>
            )}
        </div>
    );
}
