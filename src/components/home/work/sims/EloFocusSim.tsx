import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { HudButton, SimFrame } from './frame';
import { usePalette, type SimProps } from './kit';

const exercises = [
    {
        en: ['A price rises by 20%, then falls by 20%. What is the net change?', 'Start at 100. The price rises to 120, then falls by 24 to 96.'],
        th: ['ราคาขึ้น 20% แล้วลดลง 20% ราคาสุทธิเปลี่ยนไปเท่าไร', 'เริ่มที่ 100 เพิ่มเป็น 120 แล้วลดลง 24 เหลือ 96'],
        choices: ['−4%', '0%', '+4%'], correct: 0,
    },
    {
        en: ['A price falls from 80 to 60. By what percentage did it fall?', 'The drop is 20 out of the original 80. Divide 20 by 80 to get 25%.'],
        th: ['ราคาลดจาก 80 เหลือ 60 คิดเป็นกี่เปอร์เซ็นต์', 'ราคาลดลง 20 จากราคาเดิม 80 ดังนั้น 20 หาร 80 เท่ากับ 25%'],
        choices: ['20%', '25%', '30%'], correct: 1,
    },
    {
        en: ['After a 20% discount, an item costs 120. What was its original price?', '120 represents 80% of the original price. Divide 120 by 0.8 to get 150.'],
        th: ['หลังลดราคา 20% สินค้าราคา 120 ราคาเดิมคือเท่าไร', '120 คือ 80% ของราคาเดิม ดังนั้น 120 หาร 0.8 เท่ากับ 150'],
        choices: ['140', '144', '150'], correct: 2,
    },
];

// Model EloFocus’s study trail as a relief map. The trail and its markers
// sample the same surface as the mesh, so they stay attached as it rotates.
function height(x: number, z: number) {
    const peak = (a: number, b: number, width: number) => Math.exp(-Math.hypot(x - a, z - b) / width);
    const ridge = 1 + 0.11 * Math.sin(x * 5 + z * 2) * Math.cos(4 * z) + 0.04 * Math.cos(11 * x - 7 * z);
    const slope = 2.95 * peak(1.2, -0.65, 1.35) + 1.9 * peak(-1.25, -0.95, 1.1) + 1.05 * peak(-2.3, 0.15, 0.8);
    return ridge * slope * Math.min(1, Math.max(0, 4.2 - Math.hypot(x, z * 1.35)));
}

function trail(t: number) {
    const x = -2.55 + 3.75 * t + Math.sin(t * Math.PI * 5) * 0.26;
    const z = 1.45 - 2.1 * t + Math.sin(t * Math.PI * 4) * 0.35;
    return new THREE.Vector3(x, height(x, z) + 0.09, z);
}

function Mountain({ completed }: { completed: number }) {
    const p = usePalette();
    const progress = useRef(0);
    const beacon = useRef<THREE.Group>(null);
    const route = useRef<THREE.TubeGeometry>(null);
    const surface = useMemo(() => {
        const geometry = new THREE.PlaneGeometry(9, 6.5, 156, 120);
        geometry.rotateX(-Math.PI / 2);
        const pos = geometry.attributes.position;
        for (let i = 0; i < pos.count; i++) pos.setY(i, height(pos.getX(i), pos.getZ(i)));
        geometry.computeVertexNormals();
        return geometry;
    }, []);
    const path = useMemo(() => new THREE.CatmullRomCurve3(Array.from({ length: 121 }, (_, i) => trail(i / 120))), []);
    const lengths = useMemo(() => path.getLengths(240), [path]);
    useFrame(({ clock }, dt) => {
        progress.current = THREE.MathUtils.damp(progress.current, completed / exercises.length, 5, dt);
        const fraction = progress.current;
        if (beacon.current) {
            path.getPoint(fraction, beacon.current.position);
            beacon.current.scale.setScalar(1 + 0.15 * Math.sin(clock.elapsedTime * 3));
        }
        // TubeGeometry samples by arc length, whereas the checkpoints use curve parameters.
        const distance = lengths[Math.round(fraction * 240)] / lengths[240];
        route.current?.setDrawRange(0, Math.round(distance * 180) * 6 * 6);
    });
    return (
        <group position={[0, 0.27, 0]} scale={0.84}>
            <mesh geometry={surface}>
                <shaderMaterial
                    uniforms={{ ink: { value: new THREE.Color(p.ink) }, paper: { value: new THREE.Color(p.bg) }, contrast: { value: p.light ? 2.3 : 1 } }}
                    vertexShader={`
                        varying vec3 point;
                        varying vec3 slope;
                        void main() {
                            point = position;
                            slope = normal;
                            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
                        }`}
                    fragmentShader={`
                        uniform vec3 ink, paper;
                        uniform float contrast;
                        varying vec3 point, slope;
                        void main() {
                            float h = point.y;
                            float level = h * 12.;
                            float edge = abs(fract(level + .5) - .5);
                            float contour = 1. - smoothstep(0., max(.02, fwidth(level)), edge);
                            float key = max(0., dot(normalize(slope), normalize(vec3(-.6,.85,.25))));
                            float mask = smoothstep(.015,.22,h);
                            float body = (.006 + .046 * key * key + .04 * h / 3.);
                            float line = (.075 + .21 * key) * contour;
                            vec3 col = mix(paper, ink, (body + line) * mask * contrast);
                            gl_FragColor = vec4(col, 1.);
                            #include <colorspace_fragment>
                        }`}
                />
            </mesh>
            <mesh>
                <tubeGeometry args={[path, 180, 0.038, 6, false]} ref={route} />
                <meshBasicMaterial color={p.ink} />
            </mesh>
            {Array.from({ length: 48 }, (_, i) => (
                <mesh key={i} position={trail(i / 48)}>
                    <sphereGeometry args={[i % 16 === 0 ? 0.095 : 0.035, 10, 8]} />
                    <meshBasicMaterial color={p.ink} />
                </mesh>
            ))}
            <group ref={beacon}>
                <mesh><sphereGeometry args={[0.11]} /><meshBasicMaterial color={p.ink} /></mesh>
                <mesh><sphereGeometry args={[0.21]} /><meshBasicMaterial color={p.ink} transparent opacity={0.18} /></mesh>
            </group>
            <group position={trail(1)}>
                <mesh position={[0, 0.32, 0]}>
                    <cylinderGeometry args={[0.014, 0.014, 0.78]} />
                    <meshBasicMaterial color={p.ink} />
                </mesh>
                <mesh position={[0.2, 0.58, 0]}>
                    <planeGeometry args={[0.4, 0.25]} />
                    <meshBasicMaterial color={p.ink} side={THREE.DoubleSide} />
                </mesh>
            </group>
        </group>
    );
}

// The same peaks and checkpoints drawn without a GL context or animation.
function StillTrail({ completed }: { completed: number }) {
    const rows = useMemo(() => Array.from({ length: 46 }, (_, i) => {
        const z = (i - 23) / 8;
        const width = Math.sqrt(4.2 ** 2 - (z * 1.35) ** 2);
        return Array.from({ length: 121 }, (_, j) => {
            const x = width * (j / 60 - 1);
            return [220 + x * 48, 153 + z * 18 - height(x, z) * 35].join(',');
        }).join(' ');
    }), []);
    return (
        <svg viewBox="0 0 440 230" className="absolute inset-x-0 top-[10%] h-[57%] w-full" aria-hidden="true">
            {rows.map((points, i) => (
                <polyline key={i} points={points} fill="var(--color-bg)" stroke="currentColor" strokeWidth="0.8" strokeOpacity="0.48" />
            ))}
            {Array.from({ length: 49 }, (_, i) => {
                const v = trail(i / 48);
                return <circle key={i} cx={220 + v.x * 48} cy={153 + v.z * 18 - v.y * 35}
                    r={i === completed * 16 ? 6 : i % 16 === 0 ? 3 : 1.4} fill="currentColor" opacity={i <= completed * 16 ? 1 : 0.55} />;
            })}
        </svg>
    );
}

export default function EloFocusSim({ running, compact, still }: SimProps) {
    const [lang, setLang] = useState<'en' | 'th'>('en');
    const [step, setStep] = useState(0);
    const [picked, setPicked] = useState<number | null>(null);
    const q = exercises[step];
    const correct = picked === q.correct;
    const done = correct && step === exercises.length - 1;
    const th = lang === 'th';
    const completed = step + Number(correct);
    const controls = useRef<HTMLDivElement>(null);
    const restoreFocus = useRef(false);
    const choose = (choice: number | null) => {
        restoreFocus.current = !!controls.current?.contains(document.activeElement);
        if (choice === null) setStep(done ? 0 : step + 1);
        setPicked(choice);
    };
    useLayoutEffect(() => {
        if (restoreFocus.current) controls.current?.querySelector('button')?.focus({ preventScroll: true });
        restoreFocus.current = false;
    }, [correct]);

    const hud = (
        <div lang={lang}>
            <HudButton onClick={() => setLang(th ? 'en' : 'th')} className="absolute right-3 top-2 min-h-9">
                {th ? 'English' : 'ไทย'}
            </HudButton>
            <div data-cursor="" className="pointer-events-auto absolute inset-x-0 bottom-0 bg-gradient-to-t from-bg via-bg/95 to-transparent px-4 pb-4 pt-10 sm:px-6 sm:pb-6">
                <div aria-live="polite" aria-atomic="true">
                    <p className="text-xs font-medium text-text-mute">
                        {done ? (th ? 'ถึงยอดเขาแล้ว' : 'Summit reached') : correct ? (th ? 'ถูกต้อง' : 'Correct') :
                            picked !== null ? (th ? 'ลองอีกครั้ง' : 'Try again') : (th ? 'โจทย์' : 'Question') + ' ' + (step + 1) + ' / ' + exercises.length}
                    </p>
                    <p className="mt-1 max-w-lg text-pretty text-[15px] font-medium leading-snug text-text-strong sm:text-lg">
                        {q[lang][correct ? 1 : 0]}
                    </p>
                </div>
                <div ref={controls} className="mt-3 flex gap-2">
                    {correct ? (
                        <HudButton primary className="min-h-10" onClick={() => choose(null)}>
                            {done ? (th ? 'เริ่มใหม่' : 'Try again') : (th ? 'ข้อถัดไป' : 'Next question')} →
                        </HudButton>
                    ) : q.choices.map((answer, i) => (
                        <HudButton key={i} className={`min-h-10 min-w-16 flex-1 sm:max-w-28 ${picked === i ? 'line-through opacity-60' : ''}`} onClick={() => choose(i)}>
                            {answer}
                        </HudButton>
                    ))}
                </div>
            </div>
        </div>
    );
    if (still) {
        return (
            <div className="frame-ticks relative h-full overflow-hidden rounded-lg border border-hairline bg-bg">
                <span className="absolute left-3 top-3 font-mono text-[10px] uppercase tracking-[0.24em] text-text-mute">GMAT · Sample</span>
                <StillTrail completed={completed} />
                {hud}
            </div>
        );
    }
    return (
        <SimFrame running={running} compact={compact} label="GMAT · Sample" hud={hud}
            pose={{ position: [1.25, 6.8, compact ? 13.4 : 10.8], target: [0, 0.48, 0], fov: 36 }}>
            <Mountain completed={completed} />
        </SimFrame>
    );
}
