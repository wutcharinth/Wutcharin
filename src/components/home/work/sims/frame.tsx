import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { easing } from 'maath';
import { useTheme } from '../../../../lib/theme';
import { DARK, LIGHT, PaletteContext, usePalette, type SimProps } from './kit';

/**
 * The cinema-grade studio frame every flagship 3D simulation sits in:
 * ACESFilmic tone mapping, soft PCF shadows, seamless background depth fog,
 * 3-point monochrome studio lighting, atmospheric studio light-motes, and an
 * interactive drag-to-orbit cinema camera rig with smooth spring return.
 */

type CameraPose = { position: [number, number, number]; target: [number, number, number]; fov?: number };

/** Keeps ACESFilmic exposure calibrated whenever the user switches dark/light themes. */
function Exposure({ light }: { light: boolean }) {
    useFrame((state) => {
        const target = light ? 1.04 : 1.18;
        if (state.gl.toneMappingExposure !== target) {
            state.gl.toneMappingExposure = target;
        }
    });
    return null;
}

/** 40 subtle monochrome studio motes floating in the 3-point lighting volume. */
function StudioMotes({ light }: { light: boolean }) {
    const p = usePalette();
    const ref = useRef<THREE.Points>(null);

    const geo = useMemo(() => {
        const count = 40;
        const pos = new Float32Array(count * 3);
        let seed = 42019;
        const rand = () => {
            seed = (seed * 1664525 + 1013904223) >>> 0;
            return seed / 4294967296;
        };
        for (let i = 0; i < count; i++) {
            pos[i * 3] = (rand() - 0.5) * 14;
            pos[i * 3 + 1] = 0.4 + rand() * 5.8;
            pos[i * 3 + 2] = (rand() - 0.5) * 12;
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        return g;
    }, []);

    useEffect(() => () => geo.dispose(), [geo]);

    useFrame(({ clock }) => {
        if (!ref.current) return;
        ref.current.rotation.y = clock.elapsedTime * 0.022;
        ref.current.position.y = Math.sin(clock.elapsedTime * 0.35) * 0.08;
    });

    return (
        <points ref={ref} geometry={geo}>
            <pointsMaterial
                color={p.ink}
                size={0.045}
                sizeAttenuation
                transparent
                opacity={light ? 0.16 : 0.24}
                depthWrite={false}
            />
        </points>
    );
}

/**
 * Cinema camera rig: combines gentle pointer parallax, organic micro-breathing,
 * and interactive click-drag orbital inspection around `pose.target` with
 * silky maath damping and spring return on release.
 */
function Rig({
    pose,
    sway,
    stepOrbit,
}: {
    pose: CameraPose;
    sway: number;
    stepOrbit: (dt: number) => { az: number; el: number; dragging: boolean };
}) {
    const { camera } = useThree();
    const look = useMemo(() => new THREE.Vector3(...pose.target), [pose.target]);
    const baseOffset = useMemo(
        () =>
            new THREE.Vector3(
                pose.position[0] - pose.target[0],
                pose.position[1] - pose.target[1],
                pose.position[2] - pose.target[2],
            ),
        [pose.position, pose.target],
    );
    const sph = useMemo(() => new THREE.Spherical().setFromVector3(baseOffset), [baseOffset]);
    const curSph = useRef(new THREE.Spherical());
    const goal = useRef(new THREE.Vector3());

    useFrame((state, rawDt) => {
        const dt = Math.min(rawDt, 1 / 20);
        const o = stepOrbit(dt);

        const t = state.clock.elapsedTime;
        const breathAz = Math.sin(t * 0.24) * 0.022;
        const breathEl = Math.cos(t * 0.19) * 0.012;

        const c = curSph.current;
        c.radius = sph.radius;
        c.theta = sph.theta + o.az + state.pointer.x * sway * 0.085 + breathAz;
        c.phi = THREE.MathUtils.clamp(
            sph.phi + o.el - state.pointer.y * sway * 0.045 + breathEl,
            0.22,
            Math.PI * 0.48,
        );

        goal.current.setFromSpherical(c).add(look);
        easing.damp3(camera.position, goal.current, o.dragging ? 0.16 : 0.52, dt);
        camera.lookAt(look);
    });
    return null;
}

export function SimFrame({
    running,
    compact,
    pose,
    sway,
    fog = [17, 34],
    label,
    hud,
    children,
}: SimProps & {
    pose: CameraPose;
    sway?: number;
    fog?: [number, number] | false;
    label: string;
    hud: ReactNode;
    children: ReactNode;
}) {
    const light = useTheme() === 'light';
    const palette = light ? LIGHT : DARK;
    const [dragging, setDragging] = useState(false);
    const orbit = useRef({ az: 0, el: 0, dragging: false });
    const last = useRef({ x: 0, y: 0 });

    const stepOrbit = (dt: number) => {
        const o = orbit.current;
        if (!o.dragging) {
            o.az = THREE.MathUtils.damp(o.az, 0, 3.2, dt);
            o.el = THREE.MathUtils.damp(o.el, 0, 3.2, dt);
        }
        return o;
    };

    const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
        if ((e.target as HTMLElement).closest('button, a, input, select')) return;
        orbit.current.dragging = true;
        last.current = { x: e.clientX, y: e.clientY };
        setDragging(true);
    };

    const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
        if (!orbit.current.dragging) return;
        const dx = e.clientX - last.current.x;
        const dy = e.clientY - last.current.y;
        last.current = { x: e.clientX, y: e.clientY };
        orbit.current.az = THREE.MathUtils.clamp(orbit.current.az - dx * 0.0055, -0.55, 0.55);
        orbit.current.el = THREE.MathUtils.clamp(orbit.current.el - dy * 0.0038, -0.24, 0.24);
    };

    const onPointerUp = () => {
        if (!orbit.current.dragging) return;
        orbit.current.dragging = false;
        setDragging(false);
    };

    return (
        <PaletteContext.Provider value={palette}>
            <div
                data-cursor="play"
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
                onPointerLeave={onPointerUp}
                className={`frame-ticks relative h-full w-full select-none overflow-hidden rounded-lg border border-hairline bg-bg transition-colors duration-300 hover:border-hairline-strong ${
                    dragging ? 'cursor-grabbing' : 'cursor-grab'
                }`}
            >
                <Canvas
                    shadows
                    frameloop={running ? 'always' : 'never'}
                    dpr={[1, compact ? 1.5 : 1.75]}
                    gl={{
                        antialias: true,
                        alpha: true,
                        powerPreference: 'high-performance',
                        toneMapping: THREE.ACESFilmicToneMapping,
                        toneMappingExposure: light ? 1.04 : 1.18,
                    }}
                    camera={{ fov: pose.fov ?? 36, position: pose.position, near: 0.1, far: 80 }}
                    style={{ touchAction: 'pan-y' }}
                    aria-hidden="true"
                >
                    <PaletteContext.Provider value={palette}>
                        <Exposure light={light} />
                        {fog && <fog attach="fog" args={[palette.bg, fog[0], fog[1]]} />}
                        <Rig pose={pose} sway={sway ?? (compact ? 0.3 : 0.72)} stepOrbit={stepOrbit} />
                        <StudioMotes light={light} />

                        {/* 3-point monochrome studio lighting with soft grounded key shadows */}
                        <hemisphereLight args={[light ? '#ffffff' : '#d8d8e0', light ? '#c8c8cc' : '#08080c', light ? 1.0 : 0.65]} />
                        <directionalLight
                            castShadow
                            position={[5.5, 11, 6.5]}
                            intensity={light ? 1.45 : 2.1}
                            color="#ffffff"
                            shadow-mapSize-width={1024}
                            shadow-mapSize-height={1024}
                            shadow-camera-near={1}
                            shadow-camera-far={30}
                            shadow-camera-left={-9}
                            shadow-camera-right={9}
                            shadow-camera-top={9}
                            shadow-camera-bottom={-9}
                            shadow-bias={-0.0004}
                            shadow-radius={3}
                        />
                        <directionalLight position={[-7, 5, -5]} intensity={light ? 0.45 : 0.75} color="#e5e5ee" />
                        <directionalLight position={[0, 3, -9]} intensity={light ? 0.25 : 0.45} color="#ffffff" />

                        {children}
                    </PaletteContext.Provider>
                </Canvas>
                {/* Above the in-scene labels (drei Html sits at z 0 to 10). */}
                <div className="pointer-events-none absolute inset-0 z-20">{hud}</div>
                <span className="pointer-events-none absolute left-3 top-3 z-20 flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.24em] text-text-mute">
                    <span className="h-1 w-1 animate-pulse rounded-full bg-signal" aria-hidden="true" />
                    {label}
                </span>
            </div>
        </PaletteContext.Provider>
    );
}

/** HUD building blocks, in the site's own type. */
export function HudButton({
    children,
    onClick,
    primary = false,
    disabled = false,
    className = '',
}: {
    children: ReactNode;
    onClick: () => void;
    primary?: boolean;
    disabled?: boolean;
    className?: string;
}) {
    return (
        <button
            type="button"
            onClick={onClick}
            disabled={disabled}
            data-cursor=""
            className={`pointer-events-auto rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-40 ${
                primary ? 'bg-text-strong text-bg hover:bg-text' : 'border border-hairline-strong bg-veil text-text-strong hover:border-signal'
            } ${className}`}
        >
            {children}
        </button>
    );
}

export function HudLabel({ children, className = '' }: { children: ReactNode; className?: string }) {
    return <p className={`font-mono text-[10px] uppercase tracking-[0.2em] text-text-mute ${className}`}>{children}</p>;
}
