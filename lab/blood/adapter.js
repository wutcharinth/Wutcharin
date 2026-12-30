// One instance per run. Both arrays stay allocated until the instance is discarded.
export function setup(module, paths, positions) {
    const api = new WebAssembly.Instance(module).exports;
    api.__wasm_call_ctors();
    const input = api.blood_alloc(paths.byteLength, 16);
    const output = api.blood_alloc(positions.byteLength, 16);
    if (!input || !output) throw new Error('WASM allocation failed');
    new Float32Array(api.memory.buffer, input, paths.length).set(paths);
    const result = new Float32Array(api.memory.buffer, output, positions.length);
    return (_, coords, time) => {
        api.advance(input, paths.length, output, positions.length, time);
        coords.set(result);
    };
}
