// =============================================================
// acak.js — Utilitas acak ber-seed (hasil simulasi bisa diulang)
// Dipakai bersama oleh engine, keamanan, limbah, cuaca, dan skrip ml/.
// =============================================================

// PRNG mulberry32: cepat, cukup acak untuk simulasi, deterministik per seed.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rng() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Hash string → uint32 (FNV-1a) untuk menurunkan seed per modul.
export function hashTeks(teks) {
  let h = 0x811c9dc5;
  for (let i = 0; i < teks.length; i++) {
    h ^= teks.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

// Aliran acak independen per label, mis. buatRng(seed, 'keamanan').
export function buatRng(seed, label = '') {
  return mulberry32((seed ^ hashTeks(label)) >>> 0);
}

// Distribusi normal standar (Box–Muller) dari rng [0,1).
export function gauss(rng) {
  const u = Math.max(1e-12, rng());
  const v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

export function antara(rng, min, maks) {
  return min + (maks - min) * rng();
}

export function pilih(rng, daftar) {
  return daftar[Math.floor(rng() * daftar.length) % daftar.length];
}

export function batas(x, min, maks) {
  return x < min ? min : x > maks ? maks : x;
}

// Heksadesimal acak (mis. hash firmware / MAC) dari rng.
export function heksAcak(rng, panjang) {
  let s = '';
  for (let i = 0; i < panjang; i++) s += Math.floor(rng() * 16).toString(16);
  return s;
}
