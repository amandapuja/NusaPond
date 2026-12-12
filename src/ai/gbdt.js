// =============================================================
// gbdt.js — Inferensi Gradient-Boosted Decision Trees (gaya XGBoost) murni JS
// Format model (dihasilkan ml/latih_gbdt_nh3.mjs → src/ai/model/nh3.js):
//   { dasar: logit awal, pohon: [{ f, t, ki, ka, h, v }] }
//   per pohon array datar per simpul: f = indeks fitur (-1 = daun), t = ambang (x ≤ t → kiri),
//   ki/ka = indeks anak, h = 1 bila nilai hilang (NaN) ke kiri, v = nilai simpul (sudah × learning rate).
// Nilai hilang (mis. DO tanpa sensor) mengikuti arah default yang dipelajari saat latih.
// =============================================================

function daun(p, x) {
  let i = 0;
  while (p.f[i] >= 0) {
    const nilai = x[p.f[i]];
    if (nilai == null || Number.isNaN(nilai)) i = p.h[i] ? p.ki[i] : p.ka[i];
    else i = nilai <= p.t[i] ? p.ki[i] : p.ka[i];
  }
  return i;
}

/** Skor logit (log-odds) model untuk vektor fitur x. */
export function logitGbdt(model, x) {
  let z = model.dasar;
  for (const p of model.pohon) z += p.v[daun(p, x)];
  return z;
}

/** Probabilitas kelas positif 0..1. */
export function probaGbdt(model, x) {
  return 1 / (1 + Math.exp(-logitGbdt(model, x)));
}

/**
 * Kontribusi tiap fitur terhadap logit (atribusi jalur Saabas):
 * setiap percabangan menyumbang (nilai anak − nilai simpul) ke fitur pemisahnya.
 * logit = dasar + Σ akar + Σ kontribusi.
 * @returns {{dasar:number, kontribusi:number[]}}
 */
export function kontribusiGbdt(model, x, nFitur) {
  const c = new Array(nFitur).fill(0);
  let dasar = model.dasar;
  for (const p of model.pohon) {
    let i = 0;
    dasar += p.v[0];
    while (p.f[i] >= 0) {
      const nilai = x[p.f[i]];
      const hilang = nilai == null || Number.isNaN(nilai);
      const j = hilang ? (p.h[i] ? p.ki[i] : p.ka[i]) : nilai <= p.t[i] ? p.ki[i] : p.ka[i];
      c[p.f[i]] += p.v[j] - p.v[i];
      i = j;
    }
  }
  return { dasar, kontribusi: c };
}
