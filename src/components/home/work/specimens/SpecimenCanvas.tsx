import { useEffect, useMemo, useRef, useState, type ComponentType } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useTheme } from '../../../../lib/theme';
import { DARK, LIGHT, PaletteContext, usePalette, useSurfaceMaps } from '../sims/kit';
import * as M from './models';

/**
 * The studio-grade 3D window used both in SubPageHero stages and the Work
 * Index hover card. Features ACESFilmic tone mapping, soft PCF shadows,
 * procedural anodized drafting plinth with radial degree ticks, floating
 * studio dust motes, and interactive drag-to-orbit inspection.
 */

const MODELS: Record<string, ComponentType> = {
    thaiciv: M.ThaiCiv,
    'onchain-daily': M.OnchainDaily,
    'risk-guard': M.RiskGuard,
    'project-flow': M.ProjectFlow,
    'review-flow': M.ReviewFlow,
    'query-flow': M.QueryFlow,
    collections: M.Collections,
    'slip-verify': M.SlipVerify,
    'karpathy-deep-dive': M.Karpathy,
    'human-edge': M.HumanEdge,
    'agentic-ai': M.AgenticLoop,
    'ai-evolution': M.AIEvolution,
    'future-of-work': M.FutureOfWork,
    flowaios: M.FlowAIOS,
    'resume-builder': M.ResumeBuilder,
    'gemini-ocr': M.GeminiOCR,
};

/** Keeps ACESFilmic exposure calibrated across dark/light theme flips. */
function Exposure({ light }: { light: boolean }) {
    useFrame((state) => {
        const target = light ? 1.04 : 1.18;
        if (state.gl.toneMappingExposure !== target) {
            state.gl.toneMappingExposure = target;
        }
    });
    return null;
}

/** 28 subtle floating monochrome studio dust motes inside the specimen volume. */
function SpecimenMotes({ light }: { light: boolean }) {
    const p = usePalette();
    const ref = useRef<THREE.Points>(null);

    const geo = useMemo(() => {
        const count = 28;
        const pos = new Float32Array(count * 3);
        let seed = 918273;
        const rand = () => {
            seed = (seed * 1664525 + 1013904223) >>> 0;
            return seed / 4294967296;
        };
        for (let i = 0; i < count; i++) {
            const a = rand() * Math.PI * 2;
            const r = 0.7 + rand() * 1.6;
            pos[i * 3] = Math.cos(a) * r;
            pos[i * 3 + 1] = 0.15 + rand() * 1.9;
            pos[i * 3 + 2] = Math.sin(a) * r;
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        return g;
    }, []);

    useEffect(() => () => geo.dispose(), [geo]);

    useFrame(({ clock }) => {
        if (!ref.current) return;
        ref.current.rotation.y = clock.elapsedTime * 0.06;
        ref.current.position.y = Math.sin(clock.elapsedTime * 0.5) * 0.04;
    });

    return (
        <points ref={ref} geometry={geo}>
            <pointsMaterial
                color={p.ink}
                size={0.025}
                sizeAttenuation
                transparent
                opacity={light ? 0.28 : 0.36}
                depthWrite={false}
            />
        </points>
    );
}

/** Architectural drafting turntable plinth with beveled collar and 36 degree ticks. */
function TurntablePlinth({ light }: { light: boolean }) {
    const p = usePalette();
    const { map, roughnessMap } = useSurfaceMaps('drafting', light, [2, 2]);

    const tickGeo = useMemo(() => {
        const pts: number[] = [];
        const count = 36;
        const rIn = 1.97;
        for (let i = 0; i < count; i++) {
            const a = (i / count) * Math.PI * 2;
            const rOut = i % 3 === 0 ? 2.09 : 2.03;
            pts.push(Math.cos(a) * rIn, 0.002, Math.sin(a) * rIn);
            pts.push(Math.cos(a) * rOut, 0.002, Math.sin(a) * rOut);
        }
        return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    }, []);

    useEffect(() => () => tickGeo.dispose(), [tickGeo]);

    return (
        <group>
            {/* Primary drafting platter receiving crisp PCF shadows */}
            <mesh position={[0, -0.025, 0]} receiveShadow>
                <cylinderGeometry args={[1.95, 1.99, 0.05, 64]} />
                <meshStandardMaterial
                    map={map}
                    roughnessMap={roughnessMap}
                    roughness={0.72}
                    metalness={0.18}
                />
            </mesh>
            {/* Recessed anodized pedestal collar */}
            <mesh position={[0, -0.075, 0]}>
                <cylinderGeometry args={[1.82, 1.88, 0.05, 64]} />
                <meshStandardMaterial color={p.fill} roughness={0.42} metalness={0.5} />
            </mesh>
            {/* Outer precision bezel ring */}
            <mesh position={[0, 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <ringGeometry args={[1.93, 1.96, 96]} />
                <meshBasicMaterial color={p.mid} transparent opacity={0.62} />
            </mesh>
            {/* Subtle inner registration circle */}
            <mesh position={[0, 0.002, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <ringGeometry args={[1.42, 1.432, 96]} />
                <meshBasicMaterial color={p.mid} transparent opacity={0.28} />
            </mesh>
            {/* 36 radial degree calibration ticks */}
            <lineSegments geometry={tickGeo}>
                <lineBasicMaterial color={p.mid} transparent opacity={0.48} />
            </lineSegments>
        </group>
    );
}

/** Specimen arrives with spring scale-in and supports interactive drag-to-orbit + pointer tilt. */
function Stand({
    id,
    light,
    stepDrag,
}: {
    id: string;
    light: boolean;
    stepDrag: (dt: number) => { yaw: number; pitch: number };
}) {
    const g = useRef<THREE.Group>(null);
    useFrame((state, rawDt) => {
        const dt = Math.min(rawDt, 1 / 20);
        const grp = g.current;
        if (!grp) return;

        grp.scale.setScalar(THREE.MathUtils.damp(grp.scale.x, 1, 8, dt));

        const { yaw, pitch } = stepDrag(dt);
        const idleSway = Math.sin(state.clock.elapsedTime * 0.45) * 0.24;
        const targetY = yaw + idleSway + state.pointer.x * 0.16;
        const targetX = pitch - state.pointer.y * 0.08;

        grp.rotation.y = THREE.MathUtils.damp(grp.rotation.y, targetY, 6, dt);
        grp.rotation.x = THREE.MathUtils.damp(grp.rotation.x, targetX, 6, dt);
    });

    const Model = MODELS[id];
    return (
        <group ref={g} scale={0.62}>
            <TurntablePlinth light={light} />
            <SpecimenMotes light={light} />
            {Model && <Model />}
        </group>
    );
}

export default function SpecimenCanvas({ id, running }: { id: string; running: boolean }) {
    const light = useTheme() === 'light';
    const palette = light ? LIGHT : DARK;
    const [dragging, setDragging] = useState(false);
    const drag = useRef({ yaw: 0, pitch: 0, velX: 0, dragging: false });
    const last = useRef({ x: 0, y: 0 });

    const stepDrag = (dt: number) => {
        const d = drag.current;
        if (!d.dragging) {
            d.yaw += d.velX;
            d.velX *= Math.pow(0.05, dt);
            d.pitch = THREE.MathUtils.damp(d.pitch, 0, 4, dt);
        }
        return { yaw: d.yaw, pitch: d.pitch };
    };

    const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
        drag.current.dragging = true;
        last.current = { x: e.clientX, y: e.clientY };
        setDragging(true);
    };

    const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
        if (!drag.current.dragging) return;
        const dx = e.clientX - last.current.x;
        const dy = e.clientY - last.current.y;
        last.current = { x: e.clientX, y: e.clientY };
        drag.current.yaw += dx * 0.011;
        drag.current.velX = dx * 0.006;
        drag.current.pitch = THREE.MathUtils.clamp(drag.current.pitch + dy * 0.005, -0.25, 0.25);
    };

    const onPointerUp = () => {
        if (!drag.current.dragging) return;
        drag.current.dragging = false;
        setDragging(false);
    };

    return (
        <div
            className={`h-full w-full select-none ${dragging ? 'cursor-grabbing' : 'cursor-grab'}`}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onPointerLeave={onPointerUp}
        >
            <Canvas
                shadows
                frameloop={running ? 'always' : 'never'}
                dpr={[1, 2]}
                gl={{
                    antialias: true,
                    alpha: true,
                    toneMapping: THREE.ACESFilmicToneMapping,
                    toneMappingExposure: light ? 1.04 : 1.18,
                }}
                camera={{ fov: 30, position: [0, 2.35, 5.3], near: 0.1, far: 40 }}
                onCreated={({ camera }) => camera.lookAt(0, 0.68, 0)}
                style={{ touchAction: 'pan-y' }}
                aria-hidden="true"
            >
                <PaletteContext.Provider value={palette}>
                    <Exposure light={light} />
                    <hemisphereLight args={[light ? '#ffffff' : '#dce2ec', light ? '#cfcfd4' : '#0c0c10', light ? 1.15 : 0.72]} />
                    <directionalLight
                        castShadow
                        position={[4.2, 7.5, 5.2]}
                        intensity={light ? 1.45 : 2.15}
                        color="#ffffff"
                        shadow-mapSize-width={1024}
                        shadow-mapSize-height={1024}
                        shadow-camera-near={1}
                        shadow-camera-far={20}
                        shadow-camera-left={-3}
                        shadow-camera-right={3}
                        shadow-camera-top={3}
                        shadow-camera-bottom={-3}
                        shadow-bias={-0.0005}
                        shadow-radius={3}
                    />
                    <directionalLight position={[-5, 4, -3]} intensity={light ? 0.5 : 0.9} color="#e2e8f0" />
                    <directionalLight position={[0, 3, -6]} intensity={light ? 0.3 : 0.65} />
                    <Stand key={id} id={id} light={light} stepDrag={stepDrag} />
                </PaletteContext.Provider>
            </Canvas>
        </div>
    );
}
