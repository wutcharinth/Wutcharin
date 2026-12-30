// Each particle follows a cubic path from one capability to another.
// Four xyz control points, phase and cycles per second, all in one buffer.
export const stride = 14;
export type Step = (paths: Float32Array, positions: Float32Array, seconds: number) => void;

export const advance: Step = (paths, positions, seconds) => {
    for (let i = 0, j = 0; i < paths.length; i += stride, j += 3) {
        const t = (paths[i + 12] + seconds * paths[i + 13]) % 1;
        const u = 1 - t;
        const a = u * u * u, b = 3 * t * u * u, c = 3 * t * t * u, d = t * t * t;
        for (let k = 0; k < 3; k++) {
            positions[j + k] = a * paths[i + k] + b * paths[i + k + 3] + c * paths[i + k + 6] + d * paths[i + k + 9];
        }
    }
};
