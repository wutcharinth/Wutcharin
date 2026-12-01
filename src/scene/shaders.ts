/**
 * Particle shaders as template strings — keeps the build free of GLSL
 * plugins. One draw call: positions come from two formation textures mixed
 * by a swirling vortex arc morph, simplex curl drift, scroll-velocity shear,
 * and interactive concentric shockwave ripples.
 */

const SIMPLEX = /* glsl */ `
// Simplex 3D noise — Ashima Arts / Stefan Gustavson (MIT).
vec4 permute(vec4 x) { return mod(((x * 34.0) + 1.0) * x, 289.0); }
vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }

float snoise(vec3 v) {
    const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
    const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);

    vec3 i = floor(v + dot(v, C.yyy));
    vec3 x0 = v - i + dot(i, C.xxx);

    vec3 g = step(x0.yzx, x0.xyz);
    vec3 l = 1.0 - g;
    vec3 i1 = min(g.xyz, l.zxy);
    vec3 i2 = max(g.xyz, l.zxy);

    vec3 x1 = x0 - i1 + 1.0 * C.xxx;
    vec3 x2 = x0 - i2 + 2.0 * C.xxx;
    vec3 x3 = x0 - 1.0 + 3.0 * C.xxx;

    i = mod(i, 289.0);
    vec4 p = permute(permute(permute(
        i.z + vec4(0.0, i1.z, i2.z, 1.0))
        + i.y + vec4(0.0, i1.y, i2.y, 1.0))
        + i.x + vec4(0.0, i1.x, i2.x, 1.0));

    float n_ = 1.0 / 7.0;
    vec3 ns = n_ * D.wyz - D.xzx;

    vec4 j = p - 49.0 * floor(p * ns.z * ns.z);

    vec4 x_ = floor(j * ns.z);
    vec4 y_ = floor(j - 7.0 * x_);

    vec4 x = x_ * ns.x + ns.yyyy;
    vec4 y = y_ * ns.x + ns.yyyy;
    vec4 h = 1.0 - abs(x) - abs(y);

    vec4 b0 = vec4(x.xy, y.xy);
    vec4 b1 = vec4(x.zw, y.zw);

    vec4 s0 = floor(b0) * 2.0 + 1.0;
    vec4 s1 = floor(b1) * 2.0 + 1.0;
    vec4 sh = -step(h, vec4(0.0));

    vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
    vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;

    vec3 p0 = vec3(a0.xy, h.x);
    vec3 p1 = vec3(a0.zw, h.y);
    vec3 p2 = vec3(a1.xy, h.z);
    vec3 p3 = vec3(a1.zw, h.w);

    vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
    p0 *= norm.x;
    p1 *= norm.y;
    p2 *= norm.z;
    p3 *= norm.w;

    vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
    m = m * m;
    return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
}
`;

export const particleVertex = /* glsl */ `
uniform sampler2D uTexA;
uniform sampler2D uTexB;
uniform float uMorph;
uniform float uChaos;
uniform float uTime;
uniform float uSize;
uniform float uDensity;
uniform vec3 uPointerWorld;
uniform float uRepel;
uniform vec3 uWaveOrigin;
uniform float uWaveAge;
uniform float uScrollVel;

attribute vec2 aSeed;

varying float vRand;
varying float vFade;
varying float vEnergy;
varying float vTwinkle;

${SIMPLEX}

void main() {
    vec4 a = texture2D(uTexA, aSeed);
    vec4 b = texture2D(uTexB, aSeed);
    vRand = b.w;

    // Ambient mode thins the field: culled particles collapse to size 0.
    float keep = step(vRand, uDensity);

    // Staggered vortex morph — particles spiral along a gentle tangential arc
    // and lift slightly in Z at mid-flight instead of snapping linearly.
    float stag = fract(aSeed.x * 7.13 + aSeed.y * 3.71 + vRand);
    float m = clamp(uMorph * 1.65 - stag * 0.65, 0.0, 1.0);
    m = m * m * (3.0 - 2.0 * m);
    vec3 pos = mix(a.xyz, b.xyz, m);

    float arc = sin(m * 3.14159265);
    float energy = arc * 0.75;

    // Culled particles skip every expensive per-vertex op (noise + repulsion + wave).
    if (keep > 0.5) {
        if (arc > 0.002) {
            float angle = (vRand - 0.5) * 1.35 * arc;
            float cs = cos(angle);
            float sn = sin(angle);
            vec2 rotated = mat2(cs, -sn, sn, cs) * pos.xy;
            pos.xy = mix(pos.xy, rotated, 0.55);
            pos.z += arc * (0.45 + 0.85 * vRand) * sin(aSeed.x * 6.28318);
        }

        // Chaos drift — three simplex samples for organic fluid motion.
        float amp = uChaos * 2.2;
        if (amp > 0.001) {
            float t = uTime * 0.052;
            vec3 q = pos * 0.16;
            vec3 drift = vec3(
                snoise(q + vec3(0.0, 0.0, t)),
                snoise(q + vec3(31.4, 0.0, t)),
                snoise(q + vec3(0.0, 62.8, t))
            );
            pos += drift * amp * (0.5 + 0.8 * vRand);
        }

        // Scroll-velocity parallax shear — scrolling subtly wakes the depth planes.
        if (abs(uScrollVel) > 0.001) {
            pos.y += uScrollVel * (0.3 + 0.7 * vRand) * (1.0 + pos.z * 0.08);
            energy += min(0.55, abs(uScrollVel) * 0.45);
        }

        // Concentric interactive shockwave ripple on click or chapter transition.
        if (uWaveAge < 2.2) {
            vec3 fromWave = pos - uWaveOrigin;
            float dist = length(fromWave);
            float front = uWaveAge * 9.5;
            float ring = exp(-pow(dist - front, 2.0) * 0.65) * (1.0 - smoothstep(1.1, 2.2, uWaveAge));
            pos += normalize(fromWave + vec3(0.0, 0.0, 0.001)) * ring * 0.65;
            pos.z += ring * 0.45;
            energy += ring * 1.15;
        }

        // Pointer repulsion — magnetic swirl + push around cursor.
        vec3 away = pos - uPointerWorld;
        float force = exp(-dot(away, away) * 0.14) * uRepel;
        vec3 awayDir = normalize(away + vec3(0.0001));
        vec3 tangent = vec3(-awayDir.y, awayDir.x, 0.15);
        pos += (awayDir * 0.85 + tangent * 0.25) * force;
        energy += force * 0.35;
    }

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    float depth = -mvPosition.z;
    vFade = smoothstep(34.0, 9.5, depth);
    vEnergy = clamp(energy, 0.0, 1.5);
    vTwinkle = 0.86 + 0.14 * sin(uTime * 1.7 + vRand * 37.0 + aSeed.x * 11.0);

    gl_Position = projectionMatrix * mvPosition;
    // Crisp optical sprites with subtle swell on morph/shockwave energy.
    float size = keep * uSize * (0.7 + 0.72 * vRand + vEnergy * 0.28) * (42.0 / max(depth, 0.001));
    gl_PointSize = clamp(size, 0.0, 6.5);
}
`;

export const particleFragment = /* glsl */ `
precision highp float;

uniform vec3 uColorBase;
uniform vec3 uAccent;
uniform float uOpacity;
uniform float uGlow;
uniform float uLight;

varying float vRand;
varying float vFade;
varying float vEnergy;
varying float vTwinkle;

void main() {
    float d = length(gl_PointCoord - 0.5);
    float disc = smoothstep(0.5, 0.05, d);
    if (disc < 0.01) discard;

    // Dual-layer optical core + soft atmospheric bokeh halo
    float core = smoothstep(0.20, 0.0, d);
    float halo = smoothstep(0.50, 0.14, d) * 0.55;

    if (uLight > 0.5) {
        vec3 lc = mix(vec3(0.24, 0.24, 0.24), vec3(0.0, 0.0, 0.0), smoothstep(0.45, 0.92, vRand + vEnergy * 0.25));
        float a = (core * 0.65 + halo * 0.55) * uOpacity * (0.28 + 0.46 * vRand + vEnergy * 0.22) * (0.45 + 0.55 * vFade) * (uGlow * 0.4) * vTwinkle;
        gl_FragColor = vec4(lc, clamp(a, 0.0, 0.95));
        return;
    }

    vec3 col = mix(uColorBase, uAccent, smoothstep(0.52, 0.92, vRand + vEnergy * 0.35));
    col += core * (0.42 + vEnergy * 0.32);

    float alpha = (core * 0.55 + halo) * uOpacity * (0.3 + 0.6 * vFade) * (0.4 + 0.5 * vRand + vEnergy * 0.25) * vTwinkle;
    gl_FragColor = vec4(col * uGlow, clamp(alpha, 0.0, 1.0));
}
`;
