# PERFORMANCE_BENCHMARK

Mesin: PC lab (Ryzen 5700X / RTX 4060), Chrome headless=new, SwiftShader (software GL).
Metode: `bench2.mjs` — 7 s warmup, 10 s ukur, hitung rAF delta + counter draw call (patch WebGL2RenderingContext).

| Metrik | Baseline f482c18 | Sesudah |
|---|---|---|
Desktop 1600×900, dpr 1 | 60,1 FPS, p50 16,7 ms, 1% low 59,5 | 60,1 FPS, p50 16,7, 1% low 59,5 |
Mobile 390×844 dpr 3, CPU throttle 4× | 48,5 FPS, p95 49,9 ms, 1% low 15,0 | **57,0 FPS**, p95 33,3 ms, 1% low **29,9** |
Draw call/frame | 418 | **374** |
Ukuran dist (single-file) | 2.998,93 kB (gzip 1.053,91) | 3.023,91 kB (gzip ±1.063) |

Catatan kejujuran:
- Angka mobile diukur pada **software renderer headless dengan CPU throttle 4×**, bukan perangkat fisik. Arah perbaikan valid; nilai absolut tidak mewakili HP nyata.
- Draw call turun karena instancing tiang (64→4) dan penggantian air CPU→GPU; environment baru menambah ±20 draw call.
- Baseline dan sesudah memakai mesin, viewport, dan skrip yang sama.
