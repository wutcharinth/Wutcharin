import {
    AdditiveBlending, BufferAttribute, BufferGeometry, DynamicDrawUsage, Group, LineBasicMaterial,
    LineSegments, Points, Scene, OrthographicCamera, ShaderMaterial, Vector3, WebGLRenderer,
} from 'three';
import { advance, stride, type Step } from './flow';
import { height, hubs, width } from './layout';

const tau = Math.PI * 2;
const vertexShader = `
    attribute vec2 style;
    uniform float scale;
    uniform float gain;
    varying float intensity;
    void main() {
        vec4 p = modelViewMatrix * vec4(position, 1.);
        float front = clamp((p.z + 500.) / 155. + .5, 0., 1.);
        intensity = gain * style.y * (.36 + .8 * front);
        gl_PointSize = max(1., style.x * scale * (.76 + .46 * front));
        gl_Position = projectionMatrix * p;
    }`;
const fragmentShader = `
    varying float intensity;
    void main() {
        vec2 p = gl_PointCoord - .5;
        float r = dot(p,p);
        float a = exp(-22. * r) * intensity;
        gl_FragColor = vec4(1.,1.,1.,a);
    }`;

// One batched point cloud per capability, with its own topology and depth.
class Cloud {
    xyz: number[] = [];
    style: number[] = [];
    add(p: Vector3, size: number, intensity: number) {
        this.xyz.push(p.x, p.y, p.z);
        this.style.push(size, intensity);
    }
    build() {
        const geo = new BufferGeometry();
        geo.setAttribute('position', new BufferAttribute(new Float32Array(this.xyz), 3));
        geo.setAttribute('style', new BufferAttribute(new Float32Array(this.style), 2));
        return new Points(geo, new ShaderMaterial({
            uniforms: { scale: { value: 1 }, gain: { value: 1 } },
            vertexShader, fragmentShader, blending: AdditiveBlending,
            transparent: true, depthTest: false, depthWrite: false,
        }));
    }
}

function sculpture(index: number, random: () => number) {
    const cloud = new Cloud();
    const lines: number[] = [];
    function connect(a: Vector3, b: Vector3) {
        lines.push(a.x, a.y, a.z, b.x, b.y, b.z);
    }
    function beacon(p: Vector3) {
        cloud.add(p, 7, 1.7);
        cloud.add(p, 27, .22);
    }
    if (index === 0) {
        // A connected neural mesh, densest near its core.
        const nodes = Array.from({ length: 96 }, (_, i) => {
            const y = 1 - 2 * (i + .5) / 96;
            const r = Math.sqrt(1 - y * y), a = i * 2.39996;
            const p = new Vector3(r * Math.cos(a), y, r * Math.sin(a)).multiplyScalar(52 + random() * 28);
            beacon(p);
            return p;
        });
        for (const [i, p] of nodes.entries()) {
            for (const q of nodes.slice(i + 1)) if (p.distanceTo(q) < 47) connect(p, q);
        }
        for (let i = 0; i < 3100; i++) {
            const a = random() * tau, y = 2 * random() - 1, r = Math.sqrt(1 - y * y);
            const v = new Vector3(r * Math.cos(a), y, r * Math.sin(a));
            cloud.add(v.multiplyScalar(76 * Math.pow(random(), .35)), 1 + random() * 2.65, .1 + random() * .5);
        }
    } else {
        // A sampled surface for analytics and a closed, braided orbit for automation.
        const rows = index === 1 ? 39 : 27;
        const columns = index === 1 ? 100 : 240;
        for (let j = 0; j < rows; j++) {
            const v = j / (rows - 1) - .5;
            let last: Vector3 | undefined;
            for (let i = 0; i <= columns; i++) {
                const u = i / columns - .5;
                const t = tau * u, b = 3 * t + v * tau;
                const r = 60 + 19 * Math.cos(b);
                const p = index === 1
                    ? new Vector3(u * 151, 24 * Math.sin(7 * u + 4 * v) + 10 * Math.cos(8 * v - 6 * u), 135 * v)
                    : new Vector3(r * Math.cos(t), r * Math.sin(t), 25 * Math.sin(b) + 16 * Math.cos(t * 2));
                cloud.add(p, 2.25, .18 + .52 * Math.pow(Math.cos(10 * v + u * 4), 2));
                if (last && j % 3 === 0) connect(last, p);
                if (j % 8 === 0 && i % 31 === 0) beacon(p);
                last = p;
            }
        }
    }
    const group = new Group();
    const stars = cloud.build();
    const edges = new LineSegments(new BufferGeometry(), new LineBasicMaterial({
        color: 0xffffff, transparent: true, opacity: .16, blending: AdditiveBlending, depthWrite: false,
    }));
    edges.geometry.setAttribute('position', new BufferAttribute(new Float32Array(lines), 3));
    group.add(stars, edges);
    return { group, stars, edges };
}

// This constructor is shared by the interactive hero and the isolated measurement page.
export function createNetwork(canvas: HTMLCanvasElement, gl: WebGL2RenderingContext, compact: boolean,
    makeStep: (paths: Float32Array, positions: Float32Array) => Step = () => advance) {
    const renderer = new WebGLRenderer({ canvas, context: gl });
    const scene = new Scene();
    const camera = new OrthographicCamera(-width / 2, width / 2, height / 2, -height / 2, 1, 1000);
    camera.position.z = 500;
    let seed = 402;
    const random = () => ((seed = Math.imul(seed, 1664525) + 1013904223 >>> 0) / 4294967296);
    const systems = hubs.map(([x, y], i) => {
        const shape = sculpture(i, random);
        shape.group.position.set(x - width / 2, height / 2 - y, 0);
        scene.add(shape.group);
        return shape;
    });
    const paths: number[] = [];
    const stream = new Cloud();
    const origin = new Vector3();
    const particles = compact ? 540 : 1080;
    for (let i = 0; i < systems.length; i++) {
        const from = systems[i].group.position, to = systems[(i + 1) % 3].group.position;
        const normal = new Vector3(to.y - from.y, from.x - to.x, 0).normalize();
        for (let j = 0; j < particles; j++) {
            const lane = Math.floor(random() * 14) - 7;
            const bend = (i === 1 ? 42 : 73) + lane * 6 + random() * 4;
            const a = from.clone().lerp(to, .26).addScaledVector(normal, bend);
            const b = from.clone().lerp(to, .74).addScaledVector(normal, bend - lane * 10);
            a.z = lane * 7; b.z = -a.z;
            paths.push(...from.toArray(), ...a.toArray(), ...b.toArray(), ...to.toArray(), random(), .056 + random() * .075);
            const spark = j % 49 === 0;
            stream.add(origin, spark ? 5 : 1.6 + random() * 1.8, spark ? 1.25 : .23 + .48 * random());
        }
    }
    const flow = stream.build();
    flow.frustumCulled = false;
    const pos = flow.geometry.getAttribute('position') as BufferAttribute;
    pos.setUsage(DynamicDrawUsage);
    const coords = pos.array as Float32Array;
    const seeds = new Float32Array(paths);
    const step = makeStep(seeds, coords);
    scene.add(flow);

    return {
        count: seeds.length / stride,
        resize(w: number, dpr: number) {
            renderer.setSize(Math.round(w * dpr), Math.round(w * dpr * height / width), false);
            const scale = w / width * dpr;
            for (const { stars } of systems) stars.material.uniforms.scale.value = scale;
            flow.material.uniforms.scale.value = scale;
        },
        draw(time: number, active: number, x: number, y: number) {
            step(seeds, coords, time);
            pos.needsUpdate = true;
            systems.forEach(({ group, stars, edges }, i) => {
                const gain = stars.material.uniforms.gain;
                gain.value += ((i === active ? 1.32 : .86) - gain.value) * .1;
                edges.material.opacity = .19 * gain.value;
                group.rotation.set([.2, .62, .85][i] + Math.cos(time * .32) * .13 + y * .28,
                    (i === 0 ? time * .13 : Math.sin(time * .3 + i) * .36) + x * .36,
                    i === 2 ? -.54 + time * .12 : -.12);
            });
            renderer.render(scene, camera);
        },
        dispose() {
            for (const obj of [flow, ...systems.flatMap(s => [s.stars, s.edges])]) {
                obj.geometry.dispose();
                obj.material.dispose();
            }
            renderer.dispose();
        },
    };
}
