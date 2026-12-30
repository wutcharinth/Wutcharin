# Particle path experiment

Keep JavaScript on the homepage. Blood improved a small calculation by about 0.009 ms on desktop and 0.007 ms in phone emulation. Neither median frame time nor typical input response improved meaningfully. A pre-alpha toolchain, a second asset request and a second implementation would add maintenance cost. This lab has no production imports or routes.

## Reproduce

Use the [official Blood 0.0.27 release](https://github.com/anomalyco/blood/releases/tag/v0.0.27), compiler b574eb11. The tested Linux x86-64 release archive has SHA-256 `cf8ed8424b7a6bf28425c3464ba9f4d4c005bd0a3c424a14df612ece0e28878a`. The local build used LLVM/Clang and LLD 19. With that compiler on PATH and the site's development dependencies installed, run these commands from the repository root.

```sh
sh lab/blood/build.sh
npm run dev
```

Open `/lab/blood/` on the local Vite server. Click **Run benchmark** and keep the tab visible. The release build runs offline. The generated WASM file is ignored by Git. It imports no host functions. Its only job is to evaluate cubic particle paths from the same trusted, fixed-size buffers as the homepage.

## Method

The lab reuses the homepage renderer, seed, scene geometry, pixel ratio caps and animation time steps. The only swap is the particle update function. Blood reads paths copied once into linear memory. Each timed update includes copying output back to the Three.js buffer. Both use f64 arithmetic and f32 storage. The test compares all xyz coordinates at 120 times from 0 to 18.683 seconds. The maximum absolute difference was **0** in both profiles.

Chromium 156 on Linux used SwiftShader software WebGL2. Desktop used 1440 × 900 at DPR 1 with 3,240 moving particles. Phone emulation used 390 × 844, touch and DPR 2 capped to 1.6, with 1,620 moving particles. Both ran on the same host. These results cannot predict a particular phone's thermal behavior, GPU performance or battery life.

Each profile runs JS, Blood, Blood, JS in that order. Per run, 60 timed batches of 80 updates follow five warmup batches. Frame tests take 90 intervals after 15 warmup frames with a fixed resolution and a 60 or 30 fps cap. Every third frame dispatches a synthetic pointer event changing the active cluster immediately before drawing. Response measures time to the next eligible animation callback. It excludes real hardware input, screen presentation, React and page layout. Startup and module compilation are excluded. Treat tail timing differences cautiously with 30 input probes per run.

## Results

Each pair shows the first and second run, in milliseconds.

| Profile | Engine | Median update | Median frame | p95 frame | Median response | p95 response |
|---|---|---|---|---|---|---|
| Desktop | JS | 0.0512 / 0.0488 | 16.7 / 16.7 | 16.8 / 16.8 | 16.7 / 16.7 | 24.1 / 25.8 |
| Desktop | Blood | 0.0413 / 0.0413 | 16.7 / 16.7 | 16.8 / 16.7 | 16.6 / 16.7 | 16.8 / 18.9 |
| Phone emulation | JS | 0.0263 / 0.0262 | 33.3 / 33.3 | 50.0 / 33.4 | 33.2 / 33.3 | 46.7 / 35.7 |
| Phone emulation | Blood | 0.0187 / 0.0187 | 33.3 / 33.3 | 33.4 / 33.4 | 33.3 / 33.4 | 33.4 / 33.6 |

Incremental sizes exclude the common renderer, scene, shared dependencies and lab UI. JS files were bundled separately as minified ESM with esbuild 0.21.5. Gzip uses Node zlib defaults.

| File | Bytes | Gzip bytes |
|---|---:|---:|
| flow.ts | 235 | 189 |
| flow.wasm | 6,075 | 2,603 |
| adapter.js | 388 | 258 |
| WASM and adapter combined | 6,463 | 2,861 |
