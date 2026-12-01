import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { sceneBus } from './sceneBus';
import { bakeFormation, isProcedural, type FormationKey } from './formations';
import { getSampledProvider } from './sampled';
import { particleVertex, particleFragment } from './shaders';

const MODE_OPACITY = { full: 1.0, ambient: 0.4, hidden: 0 } as const;
const MODE_DENSITY = { full: 1, ambient: 0.18, hidden: 0.18 } as const;
const MODE_TIMESCALE = { full: 1, ambient: 0.45, hidden: 0 } as const;
const MORPH_SECONDS = 1.25;

const COMPACT_SIZE = 0.55;

const GLOW_DEFAULT = 2.5;
const GLOW = (() => {
    if (typeof window === 'undefined') return GLOW_DEFAULT;
    const raw = parseFloat(new URLSearchParams(window.location.search).get('glow') ?? '');
    return Number.isFinite(raw) ? Math.min(4, Math.max(0.2, raw)) : GLOW_DEFAULT;
})();

function makeTexture(data: Float32Array, size: number) {
    const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat, THREE.FloatType);
    tex.minFilter = THREE.NearestFilter;
    tex.magFilter = THREE.NearestFilter;
    tex.needsUpdate = true;
    return tex;
}

export default function ParticleField({ texSize, pointSize, light = false }: { texSize: number; pointSize: number; light?: boolean }) {
    const { camera } = useThree();
    const material = useRef<THREE.ShaderMaterial>(null);

    const cache = useMemo(() => new Map<FormationKey, THREE.DataTexture>(), []);
    const getTexture = (id: FormationKey): THREE.DataTexture => {
        let tex = cache.get(id);
        if (tex) return tex;
        if (isProcedural(id)) {
            tex = makeTexture(bakeFormation(id, texSize), texSize);
        } else {
            const provider = getSampledProvider(id);
            if (!provider) return getTexture('noise');
            tex = makeTexture(provider(texSize * texSize), texSize);
        }
        cache.set(id, tex);
        return tex;
    };

    const { geometry, uniforms } = useMemo(() => {
        const count = texSize * texSize;
        const geometry = new THREE.BufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(count * 3), 3));
        const seeds = new Float32Array(count * 2);
        for (let i = 0; i < texSize; i++) {
            for (let j = 0; j < texSize; j++) {
                const o = (i * texSize + j) * 2;
                seeds[o] = (j + 0.5) / texSize;
                seeds[o + 1] = (i + 0.5) / texSize;
            }
        }
        geometry.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 2));
        geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 30);

        const noise = getTexture('noise');
        const initial = getTexture(sceneBus.targets.formation);
        const uniforms = {
            uTexA: { value: noise },
            uTexB: { value: initial },
            uMorph: { value: initial === noise ? 1 : 0 },
            uChaos: { value: sceneBus.targets.chaos },
            uTime: { value: 0 },
            uSize: { value: pointSize * (texSize < 112 && window.matchMedia('(max-width: 767px)').matches ? COMPACT_SIZE : 1) },
            uDensity: { value: 1 },
            uPointerWorld: { value: new THREE.Vector3(0, 0, -50) },
            uRepel: { value: 0 },
            uWaveOrigin: { value: new THREE.Vector3(0, 0, 0) },
            uWaveAge: { value: 10 },
            uScrollVel: { value: 0 },
            uColorBase: { value: new THREE.Color('#a3a3a3').multiplyScalar(0.55) },
            uAccent: { value: new THREE.Color(sceneBus.targets.accent) },
            uOpacity: { value: 0 },
            uGlow: { value: GLOW },
            uLight: { value: light ? 1 : 0 },
        };
        return { geometry, uniforms };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [texSize, pointSize]);

    const local = useRef({
        revision: sceneBus.revision,
        pulseSeq: sceneBus.pulse.seq,
        chaosPulse: 0,
        accent: new THREE.Color(sceneBus.targets.accent),
        accentTarget: new THREE.Color(sceneBus.targets.accent),
        accentHex: sceneBus.targets.accent,
        pointer: new THREE.Vector3(0, 0, -50),
        ray: new THREE.Vector3(),
        waveTarget: new THREE.Vector3(),
    });

    useEffect(() => {
        const m = material.current;
        if (!m) return;
        m.blending = light ? THREE.NormalBlending : THREE.AdditiveBlending;
        m.needsUpdate = true;
        uniforms.uLight.value = light ? 1 : 0;
    }, [light, uniforms]);

    useFrame((_, rawDelta) => {
        const u = uniforms;
        const t = sceneBus.targets;
        const l = local.current;
        const delta = Math.min(rawDelta, 1 / 20);

        // Formation retarget — fire a subtle centered shockwave pulse as the vortex morph begins.
        if (l.revision !== sceneBus.revision) {
            l.revision = sceneBus.revision;
            if (u.uMorph.value < 1) {
                u.uTexA.value = u.uTexB.value;
                l.chaosPulse = Math.max(l.chaosPulse, 0.5);
            } else {
                u.uTexA.value = u.uTexB.value;
            }
            u.uTexB.value = getTexture(t.formation);
            u.uMorph.value = 0;
            l.chaosPulse = Math.max(l.chaosPulse, 0.32);
            (u.uWaveOrigin.value as THREE.Vector3).set(0, 0, 0);
            u.uWaveAge.value = 0;
        }

        // Interactive pointer click shockwave
        if (l.pulseSeq !== sceneBus.pulse.seq) {
            l.pulseSeq = sceneBus.pulse.seq;
            l.ray.set(sceneBus.pulse.x, sceneBus.pulse.y, 0.5).unproject(camera).sub(camera.position).normalize();
            const reach = -camera.position.z / (l.ray.z || -1);
            if (reach > 0) {
                l.waveTarget.copy(camera.position).addScaledVector(l.ray, reach);
                (u.uWaveOrigin.value as THREE.Vector3).copy(l.waveTarget);
                u.uWaveAge.value = 0;
            }
        }

        u.uWaveAge.value = Math.min(10, u.uWaveAge.value + delta);

        // Smooth decay for scroll-velocity shear
        sceneBus.scrollVel *= Math.max(0, 1 - delta * 6.5);
        u.uScrollVel.value += (sceneBus.scrollVel - u.uScrollVel.value) * Math.min(1, delta * 9);

        u.uMorph.value = Math.min(1, u.uMorph.value + delta / MORPH_SECONDS);
        l.chaosPulse = Math.max(0, l.chaosPulse - delta * 0.7);

        const chaosTarget = Math.min(1.2, t.chaos + l.chaosPulse);
        u.uChaos.value += (chaosTarget - u.uChaos.value) * Math.min(1, delta * 4);

        u.uTime.value += delta * MODE_TIMESCALE[t.mode];

        const opacityTarget = MODE_OPACITY[t.mode];
        u.uOpacity.value += (opacityTarget - u.uOpacity.value) * Math.min(1, delta * 3);

        const densityTarget = MODE_DENSITY[t.mode];
        u.uDensity.value += (densityTarget - u.uDensity.value) * Math.min(1, delta * 3);

        if (l.accentHex !== t.accent) {
            l.accentHex = t.accent;
            l.accentTarget.set(t.accent);
        }
        l.accent.lerp(l.accentTarget, Math.min(1, delta * 3.5));
        (u.uAccent.value as THREE.Color).copy(l.accent);

        // Project pointer onto z=0 plane for magnetic repulsion + swirl.
        l.ray.set(sceneBus.pointer.x, sceneBus.pointer.y, 0.5).unproject(camera).sub(camera.position).normalize();
        const reach = -camera.position.z / (l.ray.z || -1);
        if (reach > 0) {
            l.pointer.copy(camera.position).addScaledVector(l.ray, reach);
        }
        (u.uPointerWorld.value as THREE.Vector3).lerp(l.pointer, Math.min(1, delta * 6.5));
        const repelTarget = t.mode === 'full' ? 1.65 * t.repel : 0;
        u.uRepel.value += (repelTarget - u.uRepel.value) * Math.min(1, delta * 3);
    });

    return (
        <points geometry={geometry} frustumCulled={false}>
            <shaderMaterial
                ref={material}
                vertexShader={particleVertex}
                fragmentShader={particleFragment}
                uniforms={uniforms}
                transparent
                depthWrite={false}
                blending={light ? THREE.NormalBlending : THREE.AdditiveBlending}
            />
        </points>
    );
}
