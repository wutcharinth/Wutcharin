import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame, type ThreeEvent } from '@react-three/fiber';
import * as THREE from 'three';
import { usePalette, type SimProps } from './kit';
import { HudButton, HudLabel, SimFrame } from './frame';

/**
 * Thailand Strategy Map, "the board": every 10 km hex of Thailand as a
 * monochrome prism, raised by real public data. Switch the lens and the
 * whole country re-forms; hover or tap a province to read it, then open
 * it in the full map. Data is a compact export of the map's own bundle.
 */

type Prov = { n: string; th: string; s: string; r: string; pop: number; pc: number; tour: number; farm: number; vis: number };
type Board = { km: number; h: Array<[number, number, number, number]>; p: Prov[] };
type LensId = 'pop' | 'pc' | 'tour' | 'farm';

const LENSES: Array<{ id: LensId; label: string; unit: string; fmt: (p: Prov) => string; caption: string }> = [
    { id: 'pop', label: 'People', unit: 'people', fmt: (p) => short(p.pop), caption: 'People per hex. Bangkok and its ring rise as a city-state.' },
    { id: 'pc', label: 'Income', unit: 'GPP per person', fmt: (p) => `฿${short(p.pc)}`, caption: 'Output per person. The Eastern Seaboard out-earns the capital.' },
    { id: 'tour', label: 'Tourism', unit: 'visitor ฿ per resident', fmt: (p) => `฿${short(p.tour)}`, caption: 'Visitor spending per resident, 2025. Phuket, Krabi and Phang Nga tower.' },
    { id: 'farm', label: 'Farm jobs', unit: 'of workers farm or fish', fmt: (p) => `${Math.round(p.farm)}%`, caption: 'Share of workers who farm or fish. The northeast is still a farm country.' },
];

const SCALE = 1 / 150; // km to scene units
const CYCLE_MS = 6500;

function short(v: number) {
    if (v >= 1e9) return `${(v / 1e9).toFixed(1)}B`;
    if (v >= 1e6) return `${(v / 1e6).toFixed(v >= 1e7 ? 0 : 2)}M`;
    if (v >= 1e3) return `${Math.round(v / 1e3)}K`;
    return `${Math.round(v)}`;
}

/** Per-hex 0..1 value for a lens. */
function lensValues(b: Board, lens: LensId) {
    const out = new Float32Array(b.h.length);
    if (lens === 'pop') {
        const sorted = b.h.map((h) => h[3]).sort((a, c) => a - c);
        const cap = sorted[Math.floor(sorted.length * 0.995)] || 1;
        b.h.forEach((h, i) => (out[i] = Math.sqrt(Math.min(1, h[3] / cap))));
        return out;
    }
    const pv = b.p.map((p) => p[lens]);
    const max = Math.max(...pv);
    const shape = lens === 'farm' ? 1 : lens === 'pc' ? 0.75 : 0.5;
    b.h.forEach((h, i) => (out[i] = Math.pow(pv[h[2]] / max, shape)));
    return out;
}

function BoardMesh({
    board,
    lens,
    focus,
    onHover,
    onPick,
}: {
    board: Board;
    lens: LensId;
    focus: number | null;
    onHover: (p: number | null) => void;
    onPick: (p: number) => void;
}) {
    const p = usePalette();
    const ref = useRef<THREE.InstancedMesh>(null);
    const n = board.h.length;
    const target = useMemo(() => lensValues(board, lens), [board, lens]);
    const cur = useRef(new Float32Array(n));
    const live = useRef(true);
    const dummy = useMemo(() => new THREE.Object3D(), []);
    const geo = useMemo(() => {
        const g = new THREE.CylinderGeometry(board.km * 0.5 * SCALE * 1.1, board.km * 0.5 * SCALE * 1.1, 1, 6);
        g.translate(0, 0.5, 0);
        return g;
    }, [board.km]);
    useEffect(() => () => geo.dispose(), [geo]);

    // Colours: taller is lighter; a focused province stays bright while the rest step back.
    const lo = useMemo(() => new THREE.Color(p.light ? '#9a9a9a' : '#262628'), [p.light]);
    const hi = useMemo(() => new THREE.Color(p.light ? '#141416' : '#f2f2f2'), [p.light]);
    const tmp = useMemo(() => new THREE.Color(), []);
    useEffect(() => {
        const m = ref.current;
        if (!m) return;
        for (let i = 0; i < n; i++) {
            const v = target[i];
            tmp.copy(lo).lerp(hi, 0.18 + 0.82 * v);
            if (focus !== null) {
                if (board.h[i][2] === focus) tmp.copy(hi);
                else tmp.lerp(p.light ? new THREE.Color('#f5f5f5') : new THREE.Color('#050505'), 0.45);
            }
            m.setColorAt(i, tmp);
        }
        if (m.instanceColor) m.instanceColor.needsUpdate = true;
        live.current = true;
    }, [target, focus, board, n, lo, hi, tmp, p.light]);

    useFrame((_, dt) => {
        const m = ref.current;
        if (!m || !live.current) return;
        const k = 1 - Math.exp(-Math.min(dt, 1 / 20) * 4.2);
        let moving = false;
        for (let i = 0; i < n; i++) {
            const want = 0.025 + target[i] * 1.55 + (focus !== null && board.h[i][2] === focus ? 0.08 : 0);
            const c = cur.current[i] + (want - cur.current[i]) * k;
            if (Math.abs(want - c) > 0.0008) moving = true;
            cur.current[i] = c;
            const h = board.h[i];
            dummy.position.set(h[0] * SCALE, 0, h[1] * SCALE);
            dummy.scale.set(1, Math.max(0.004, c), 1);
            dummy.updateMatrix();
            m.setMatrixAt(i, dummy.matrix);
        }
        m.instanceMatrix.needsUpdate = true;
        if (!moving) live.current = false;
    });
    useEffect(() => {
        live.current = true;
    }, [focus]);

    const prov = (e: ThreeEvent<PointerEvent | MouseEvent>) => (e.instanceId === undefined ? null : board.h[e.instanceId][2]);
    return (
        <instancedMesh
            ref={ref}
            args={[geo, undefined, n]}
            castShadow
            receiveShadow
            onPointerMove={(e) => {
                e.stopPropagation();
                onHover(prov(e));
            }}
            onPointerOut={() => onHover(null)}
            onClick={(e) => {
                e.stopPropagation();
                const q = prov(e);
                if (q !== null) onPick(q);
            }}
        >
            <meshStandardMaterial roughness={0.62} metalness={0.04} />
        </instancedMesh>
    );
}

function Slab() {
    const p = usePalette();
    return (
        <mesh position={[0, -0.06, 0]} receiveShadow>
            <boxGeometry args={[7.6, 0.12, 12.4]} />
            <meshStandardMaterial color={p.fill} roughness={0.9} />
        </mesh>
    );
}

export default function ThaiCivSim({ running, compact }: SimProps) {
    const [board, setBoard] = useState<Board | null>(null);
    const [lens, setLens] = useState<LensId>('pop');
    const [hover, setHover] = useState<number | null>(null);
    const [pick, setPick] = useState<number | null>(null);
    const touched = useRef(false);

    useEffect(() => {
        let alive = true;
        fetch('/thaiciv/board.json')
            .then((r) => r.json())
            .then((b: Board) => alive && setBoard(b))
            .catch(() => undefined);
        return () => {
            alive = false;
        };
    }, []);

    // The board cycles through its lenses until the visitor takes over.
    useEffect(() => {
        if (!running || !board) return;
        const id = window.setInterval(() => {
            if (touched.current) return;
            setLens((l) => LENSES[(LENSES.findIndex((x) => x.id === l) + 1) % LENSES.length].id);
        }, CYCLE_MS);
        return () => window.clearInterval(id);
    }, [running, board]);

    const L = LENSES.find((l) => l.id === lens)!;
    const focus = hover ?? pick;
    const fp = focus !== null && board ? board.p[focus] : null;
    const rank = useMemo(() => {
        if (!fp || !board) return 0;
        const v = (q: Prov) => (lens === 'pop' ? q.pop : q[lens]);
        return 1 + board.p.filter((q) => v(q) > v(fp)).length;
    }, [fp, board, lens]);

    const top3 = useMemo(() => {
        if (!board) return [] as Prov[];
        const v = (q: Prov) => (lens === 'pop' ? q.pop : q[lens]);
        return [...board.p].sort((a, c) => v(c) - v(a)).slice(0, 3);
    }, [board, lens]);

    const choose = (id: LensId) => {
        touched.current = true;
        setLens(id);
    };

    const hud = (
        <>
            {!compact && <div className="absolute right-3 top-3 flex items-center gap-4 rounded-md border border-hairline bg-veil px-3 py-1.5 font-mono text-[10px] uppercase tracking-[0.2em] text-text-mute">
                <span>
                    <b className="font-semibold text-text-strong">77</b> provinces
                </span>
                <span>
                    <b className="font-semibold text-text-strong">{board ? board.h.length.toLocaleString('en-US') : '6,017'}</b> hexes
                </span>
                <span className="text-text-strong">{L.label}</span>
            </div>}

            {fp ? (
                <div className={`pointer-events-auto absolute rounded-md border border-hairline-strong bg-veil p-3 ${compact ? 'inset-x-3 top-9' : 'right-3 top-14 w-64'}`}>
                    <HudLabel>
                        {fp.r} · #{rank} of 77
                    </HudLabel>
                    <p className="mt-1 text-lg font-medium leading-tight text-text-strong">{fp.n}</p>
                    <p className="text-xs text-text-mute">{fp.th}</p>
                    <p className="mt-2 font-mono text-sm tabular-nums text-text-strong">
                        {L.fmt(fp)} <span className="text-[10px] uppercase tracking-[0.16em] text-text-mute">{L.unit}</span>
                    </p>
                    <div className="mt-2.5 flex flex-wrap gap-2">
                        <a
                            href={`/thaiciv/#${fp.s}`}
                            data-cursor="open"
                            className="pointer-events-auto rounded-full bg-text-strong px-3.5 py-1.5 text-xs font-medium text-bg transition-colors hover:bg-text"
                        >
                            Open in the map ↗
                        </a>
                        {pick !== null && <HudButton onClick={() => setPick(null)}>Close</HudButton>}
                    </div>
                </div>
            ) : (
                <div className="absolute left-3 top-9 max-w-[17rem]">
                    <p className="text-xs leading-snug text-text-mute">{board ? `${L.caption} Hover or tap a province.` : 'Loading 6,017 hexes of real data.'}</p>
                    {top3.length > 0 && (
                        <ol className="mt-2 w-52 space-y-0.5 font-mono text-[10px] uppercase tracking-[0.16em] tabular-nums">
                            {top3.map((q, k) => (
                                <li key={q.s} className="flex justify-between gap-4 text-text-mute">
                                    <span>
                                        {k + 1}. <span className="text-text-strong">{q.n}</span>
                                    </span>
                                    <span className="text-text-strong">{L.fmt(q)}</span>
                                </li>
                            ))}
                        </ol>
                    )}
                </div>
            )}

            <div className={`pointer-events-auto absolute bottom-3 flex flex-wrap gap-1.5 ${compact ? 'inset-x-3' : 'left-3'}`}>
                {LENSES.map((l) => (
                    <HudButton key={l.id} primary={l.id === lens} onClick={() => choose(l.id)}>
                        {l.label}
                    </HudButton>
                ))}
            </div>
        </>
    );

    return (
        <SimFrame
            running={running}
            compact={compact}
            label="Live · real public data"
            fog={[16, 34]}
            pose={compact ? { position: [0.4, 12.5, 8.6], target: [0, 0, 0.4], fov: 50 } : { position: [2.6, 12.4, 10.6], target: [0.6, 0, 0.9], fov: 40 }}
            hud={hud}
        >
            <Slab />
            {board && (
                <>
                    <BoardMesh
                        board={board}
                        lens={lens}
                        focus={focus}
                        onHover={(q) => {
                            if (q !== null) touched.current = true;
                            setHover(q);
                        }}
                        onPick={(q) => {
                            touched.current = true;
                            setPick(q);
                        }}
                    />
                </>
            )}
        </SimFrame>
    );
}
