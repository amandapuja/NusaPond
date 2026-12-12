// =============================================================
// risiko.js — Mesin Evaluasi AI Kualitas Air (PRD FR-04)
// Fitur: [ph, tds, suhu, ph_delta, jam, pakan_6j, do]
//   ph_delta = perubahan pH 30 menit terakhir
//   pakan_6j = beban pakan ±6 jam terakhir (gram per m³ air) dari log servo, bobot eksponensial τ 6 jam
//   do       = oksigen terlarut (NaN bila Sensor DO belum terpasang / pra-hibah)
// Model: GBDT gaya XGBoost (src/ai/model/nh3.js, dilatih ml/latih_gbdt_nh3.mjs) — pengganti
// sensor amonia (~Rp5 juta). Bila model belum dilatih → cadangan analitik (Emerson).
// =============================================================
import { fraksiNH3 } from '../sim/kimia.js';
import { MODEL_NH3 } from './model/nh3.js';
import { probaGbdt, kontribusiGbdt } from './gbdt.js';

export const NAMA_FITUR = ['ph', 'tds', 'suhu', 'ph_delta', 'jam', 'pakan_6j', 'do'];

export const LABEL_FITUR = {
  ph: { label: 'pH', satuan: '', min: 6, maks: 9.5, langkah: 0.05 },
  tds: { label: 'TDS', satuan: 'ppm', min: 150, maks: 900, langkah: 5 },
  suhu: { label: 'Suhu air', satuan: '°C', min: 20, maks: 35, langkah: 0.1 },
  ph_delta: { label: 'Δ pH 30 mnt', satuan: '', min: -0.6, maks: 0.6, langkah: 0.01 },
  jam: { label: 'Jam harian', satuan: 'jam', min: 0, maks: 23.9, langkah: 0.1 },
  pakan_6j: { label: 'Beban pakan 6 jam', satuan: 'g/m³', min: 0, maks: 200, langkah: 1 },
  do: { label: 'DO', satuan: 'mg/L', min: 0, maks: 10, langkah: 0.05 },
};

const CADANGAN = {
  nama: 'Cadangan analitik (model belum dilatih)',
  algoritma: 'Perkiraan TAN dari TDS & pakan × fraksi NH₃ Emerson',
  metrik: null,
  kepentingan: null,
  label: 'NH₃ bebas > 0,05 mg/L (Emerson et al., 1975)',
};

/** Info model untuk UI: {nama, algoritma, label, metrik:{f1, precision, recall, accuracy, auc, confusion, n_latih, n_uji, positif_uji, denganDo, tanpaDo}, kepentingan} */
export const INFO_MODEL = MODEL_NH3 ? { ...MODEL_NH3.info, nPohon: MODEL_NH3.pohon.length } : CADANGAN;

const sigmoid = (z) => 1 / (1 + Math.exp(-z));

function cadangan(x) {
  const [ph, tds, suhu, , , pakan6j] = x;
  const tanPerkiraan = Math.max(0, (tds - 260) / 520) + 0.004 * pakan6j;
  return sigmoid((tanPerkiraan * fraksiNH3(ph, suhu) - 0.05) / 0.012);
}

/** @param {number[]} x fitur sesuai NAMA_FITUR → probabilitas risiko toksisitas NH₃ (0..1) */
export function prediksiRisiko(x) {
  return MODEL_NH3 ? probaGbdt(MODEL_NH3, x) : cadangan(x);
}

/**
 * Penjelasan prediksi: kontribusi tiap fitur dalam log-odds (atribusi jalur pohon).
 * @returns {{risiko:number, dasar:number, rincian:{fitur,label,nilai,kontribusi}[]}} rincian urut |kontribusi| menurun
 */
export function jelaskanRisiko(x) {
  const risiko = prediksiRisiko(x);
  if (!MODEL_NH3) return { risiko, dasar: 0, rincian: [] };
  const { dasar, kontribusi } = kontribusiGbdt(MODEL_NH3, x, NAMA_FITUR.length);
  const rincian = NAMA_FITUR.map((f, i) => ({ fitur: f, label: LABEL_FITUR[f].label, nilai: x[i], kontribusi: kontribusi[i] }))
    .sort((a, b) => Math.abs(b.kontribusi) - Math.abs(a.kontribusi));
  return { risiko, dasar, rincian };
}

/**
 * Kurva "bagaimana jika": risiko saat satu fitur divariasikan, fitur lain tetap.
 * @returns {{nilai:number, risiko:number}[]}
 */
export function kurvaRisiko(x, fitur = 'ph', dari = null, sampai = null, n = 41) {
  const i = NAMA_FITUR.indexOf(fitur);
  if (i < 0) return [];
  const info = LABEL_FITUR[fitur];
  const a = dari ?? info.min;
  const b = sampai ?? info.maks;
  const out = [];
  for (let s = 0; s < n; s++) {
    const v = a + ((b - a) * s) / (n - 1);
    const xx = [...x];
    xx[i] = v;
    out.push({ nilai: Math.round(v * 1000) / 1000, risiko: prediksiRisiko(xx) });
  }
  return out;
}
