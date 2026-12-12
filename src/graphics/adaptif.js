// =============================================================
// adaptif.js — Adaptive Graphics otomatis (tanpa pengaturan manual).
// Mengukur frame time (EMA + 1% low), lalu menyesuaikan beban render
// bertahap dengan hysteresis + cooldown agar tidak berkedip.
//
// Tingkatan (tier) 0..3:
//   0 = paling ringan (dpr 0.65, partikel 0.35, vegetasi 0.35)
//   1 = ringan      (dpr 0.8,  partikel 0.6,  vegetasi 0.65)
//   2 = normal      (dpr 1.0,  partikel 1.0,  vegetasi 1.0)
//   3 = tinggi      (dpr min(dPR,2), partikel 1.25, vegetasi 1.0)
//
// Kontrak: hanya menurunkan detail NON-esensial. Objek utama (4 kolam,
// biota, sensor, feeder, gateway, limbah) tidak boleh hilang.
// =============================================================
import { useEffect, useRef, useSyncExternalStore } from 'react';
import { useFrame, useThree } from '@react-three/fiber';

const TIER = [
  { dpr: 0.65, partikel: 0.35, vegetasi: 0.35, awan: 0.5, gelembung: 0.4, airSeg: 24 },
  { dpr: 0.8, partikel: 0.6, vegetasi: 0.65, awan: 0.75, gelembung: 0.7, airSeg: 40 },
  { dpr: 1.0, partikel: 1.0, vegetasi: 1.0, awan: 1.0, gelembung: 1.0, airSeg: 56 },
  { dpr: 1.6, partikel: 1.25, vegetasi: 1.0, awan: 1.0, gelembung: 1.15, airSeg: 72 },
];

const BUDGET_MS = 16.7 * 1.06; // toleransi kecil di atas 60 Hz

// store minimal tanpa dependency
const state = {
  tier: 2,
  ft: 16.7,
  fps: 60,
  low: 60,
  diterapkan: false,
  alasan: 'init',
};
const listeners = new Set();

function emit() {
  for (const l of listeners) l();
}

function setTier(t, alasan) {
  if (t === state.tier) return;
  state.tier = Math.max(0, Math.min(TIER.length - 1, t));
  state.alasan = alasan;
  emit();
}

export function snapshotAdaptif() {
  return state;
}

export function langganAdaptif(cb) {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

export function pakaiAdaptif() {
  return useSyncExternalStore(langganAdaptif, snapshotAdaptif, snapshotAdaptif);
}

export function kualitasSaatIni() {
  return TIER[state.tier];
}

/**
 * Komponen di dalam <Canvas>. Mengukur frame time tiap frame (biaya ~nol),
 * mengevaluasi tiap 400 ms, dan menerapkan DPR ke renderer.
 */
export function PenyesuaiAdaptif({ debug = false }) {
  const { gl, size, viewport } = useThree();
  const acc = useRef({ n: 0, sum: 0, burst: 0, cepat: 0, lambat: 0, terakhir: 0, mulai: 0 });
  const dprRef = useRef(1);

  useEffect(() => {
    dprRef.current = Math.min(window.devicePixelRatio || 1, 2);
  }, []);

  useEffect(() => {
    const a = acc.current;
    a.mulai = performance.now();
    a.terakhir = a.mulai;
    a.n = 0; a.sum = 0; a.burst = 0; a.cepat = 0; a.lambat = 0;
  }, [size.width, size.height]);

  useFrame(() => {
    const a = acc.current;
    const now = performance.now();
    if (document.hidden) { a.terakhir = now; return; }
    const dt = now - a.terakhir;
    a.terakhir = now;
    if (dt <= 0 || dt > 500) return; // abaikan jeda tab/sleep
    a.n += 1; a.sum += dt;
    if (dt > BUDGET_MS * 1.9) a.burst += 1;
    if (now - a.mulai < 400) return;

    const ft = a.sum / a.n;
    const fps = 1000 / ft;
    state.ft = +ft.toFixed(2);
    state.fps = +fps.toFixed(1);
    a.n = 0; a.sum = 0; a.mulai = now;

    const berat = ft > BUDGET_MS * 1.22;
    const ringan = ft < BUDGET_MS * 0.86;

    a.lambat = berat ? a.lambat + 1 : 0;
    a.cepat = ringan && a.burst === 0 ? a.cepat + 1 : 0;
    a.burst = Math.max(0, a.burst - 1);

    // turun setelah 3 jendela berat berturut-turut (~1.2 s)
    if (a.lambat >= 3 && state.tier > 0) {
      setTier(state.tier - 1, `frame ${ft.toFixed(1)}ms`);
      a.lambat = 0; a.cepat = 0; a.burst = 0;
      return;
    }
    // naik setelah 8 jendela ringan berturut-turut (~3.2 s)
    if (a.cepat >= 8 && state.tier < TIER.length - 1) {
      setTier(state.tier + 1, `headroom ${ft.toFixed(1)}ms`);
      a.cepat = 0; a.lambat = 0;
    }
  });

  useEffect(() => {
    const k = TIER[state.tier];
    // dpr di sini adalah rasio terhadap CSS pixel, BUKAN pengali devicePixelRatio.
    // Di perangkat DPR 3, tier 0 harus benar-benar menurunkan resolusi render.
    const asli = Math.min(window.devicePixelRatio || 1, 2);
    const final = Math.max(0.55, Math.min(asli, k.dpr));
    try {
      gl.setPixelRatio(final);
      gl.setSize(size.width, size.height, false);
      state.diterapkan = true;
    } catch { /* renderer belum siap */ }
    if (debug) console.info('[adaptif]', state.tier, k, 'dpr→', final.toFixed(2), state.alasan);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.tier, size.width, size.height, viewport.dpr, gl, debug]);

  return null;
}

export const TINGKAT = TIER;
