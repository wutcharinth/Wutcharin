import { advance } from '../../src/components/home/network/flow.ts';
import { createNetwork } from '../../src/components/home/network/render.ts';
import { setup } from './adapter.js';

const canvas = document.querySelector('canvas');
const run = document.querySelector('button');
const output = document.querySelector('pre');
const compact = matchMedia('(max-width: 760px), (pointer: coarse)').matches;
const interval = 1000 / (compact ? 30 : 60);
const next = () => new Promise(resolve => requestAnimationFrame(resolve));

function summary(values) {
    values.sort((a, b) => a - b);
    const at = q => +values[Math.ceil(q * values.length) - 1].toFixed(4);
    return { median: at(.5), p95: at(.95) };
}

async function measure(module) {
    const gl = canvas.getContext('webgl2', { alpha: false });
    if (!gl) throw new Error('WebGL2 required for scene comparison');
    let paths, coords, step;
    const scene = createNetwork(canvas, gl, compact, (input, out) => {
        paths = input;
        coords = out;
        step = module ? setup(module, paths, coords) : advance;
        return step;
    });
    scene.resize(canvas.clientWidth, Math.min(devicePixelRatio, compact ? 1.6 : 1.5));
    const reference = new Float32Array(coords.length);
    let maxError = 0;
    for (let i = 0; i < 120; i++) {
        const t = i * .157;
        advance(paths, reference, t);
        step(paths, coords, t);
        for (let j = 0; j < coords.length; j++) maxError = Math.max(maxError, Math.abs(reference[j] - coords[j]));
    }
    const batches = [];
    for (let i = 0; i < 65; i++) {
        const start = performance.now();
        for (let j = 0; j < 80; j++) step(paths, coords, (i * 80 + j) / 60);
        if (i >= 5) batches.push((performance.now() - start) / 80);
    }

    let active = 0;
    const handle = () => { active = (active + 1) % 3; };
    canvas.addEventListener('pointerdown', handle);
    const frames = [], response = [];
    let prev = await next();
    for (let i = -15; i < 90; i++) {
        const probe = i >= 0 && i % 3 === 0;
        const start = performance.now();
        if (probe) canvas.dispatchEvent(new PointerEvent('pointerdown'));
        scene.draw((i + 15) * interval / 1000, active, 0, 0);
        let now;
        do { now = await next(); } while (now - prev < interval - 1);
        if (i >= 0) frames.push(now - prev);
        if (probe) response.push(performance.now() - start);
        prev = now;
    }
    canvas.removeEventListener('pointerdown', handle);
    scene.dispose();
    return { count: scene.count, maxError, kernelMs: summary(batches), frameMs: summary(frames), responseMs: summary(response) };
}

run.onclick = async () => {
    run.disabled = true;
    try {
        const module = await WebAssembly.compileStreaming(fetch('./flow.wasm'));
        const result = {};
        for (const engine of ['js', 'blood', 'blood', 'js']) {
            output.textContent = 'Running ' + engine;
            (result[engine] ??= []).push(await measure(engine === 'blood' ? module : null));
        }
        output.textContent = JSON.stringify(result, null, 2);
    } catch (error) {
        output.textContent = String(error);
    } finally {
        run.disabled = false;
    }
};
