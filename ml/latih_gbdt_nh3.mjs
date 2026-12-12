// =============================================================
// latih_gbdt_nh3.mjs — Pelatihan model risiko NH₃ (PRD FR-04) gaya XGBoost, murni JS
// Jalankan: node ml/latih_gbdt_nh3.mjs   (npm run latih:nh3)
// Masukan : ml/data/nh3.csv (npm run dataset:nh3)
// Keluaran: src/ai/model/nh3.js — pohon + metrik uji + kepentingan fitur
//
// Algoritma: gradient boosting pohon regresi pada loss logistik (gradien g = p − y,
// hessian h = p(1 − p)), gain XGBoost ½[G_L²/(H_L+λ) + G_R²/(H_R+λ) − G²/(H+λ)] − γ,
// split berbasis histogram kuantil (≤ 64 bin/fitur), arah nilai hilang dipelajari
// (DO tanpa sensor), subsampel baris, learning rate tetap. Deterministik per seed.
// =============================================================
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { buatRng } from '../src/sim/acak.js';
import { NAMA_FITUR } from '../src/ai/risiko.js';
import { probaGbdt } from '../src/ai/gbdt.js';

const AKAR = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA = join(AKAR, 'ml/data/nh3.csv');
const KELUAR = join(AKAR, 'src/ai/model/nh3.js');

const P = { nPohon: 160, kedalaman: 5, eta: 0.15, lambda: 1, gamma: 0.05, minH: 2, subsampel: 0.8, nBin: 64, seed: 20261212, ambang: 0.5 };
// Penyetelan cepat: node ml/latih_gbdt_nh3.mjs '{"kedalaman":4,"minH":10}'
if (process.argv[2]) Object.assign(P, JSON.parse(process.argv[2]));
const NF = NAMA_FITUR.length;
const H_LABEL = Number((readFileSync(join(AKAR, 'ml/buat_dataset_nh3.mjs'), 'utf8').match(/H_LABEL_JAM = (\d+)/) || [])[1]) || 3;

// ---------- Baca CSV ----------
const teks = readFileSync(DATA, 'utf8').trim().split('\n');
const kepala = teks[0].split(',');
const iF = NAMA_FITUR.map((n) => kepala.indexOf(n));
const iLabel = kepala.indexOf('label');
const iUji = kepala.indexOf('uji');
const latih = { X: [], y: [], run: [] };
const uji = { X: [], y: [], run: [] };
for (let r = 1; r < teks.length; r++) {
  const c = teks[r].split(',');
  const x = iF.map((i) => (c[i] === '' ? NaN : Number(c[i])));
  const d = c[iUji] === '1' ? uji : latih;
  d.X.push(x);
  d.y.push(Number(c[iLabel]));
  d.run.push(c[0]);
}
const N = latih.X.length;
console.log(`Data latih ${N} baris (${latih.y.filter(Boolean).length} positif) · uji ${uji.X.length} baris (${uji.y.filter(Boolean).length} positif)`);

// ---------- Bin kuantil ----------
const HILANG = 255;
const tepi = []; // per fitur: batas atas bin (x ≤ tepi[b] → bin ≤ b)
for (let f = 0; f < NF; f++) {
  const v = latih.X.map((x) => x[f]).filter((z) => !Number.isNaN(z)).sort((a, b) => a - b);
  const e = [];
  for (let b = 1; b < P.nBin; b++) {
    const q = v[Math.min(v.length - 1, Math.floor((b * v.length) / P.nBin))];
    if (!e.length || q > e[e.length - 1]) e.push(q);
  }
  tepi.push(e);
}
const binOf = (f, z) => {
  if (Number.isNaN(z)) return HILANG;
  const e = tepi[f];
  let lo = 0; let hi = e.length; // bin = jumlah tepi < z
  while (lo < hi) { const m = (lo + hi) >> 1; if (e[m] < z) lo = m + 1; else hi = m; }
  return lo;
};
const B = new Uint8Array(N * NF);
for (let i = 0; i < N; i++) for (let f = 0; f < NF; f++) B[i * NF + f] = binOf(f, latih.X[i][f]);
const nBinF = tepi.map((e) => e.length + 1);

// ---------- Boosting ----------
const y = Float64Array.from(latih.y);
const pos = y.reduce((a, b) => a + b, 0) / N;
const dasar = Math.log(pos / (1 - pos));
const F = new Float64Array(N).fill(dasar);
const g = new Float64Array(N);
const h = new Float64Array(N);
const rng = buatRng(P.seed, 'gbdt-nh3');
const gainFitur = new Array(NF).fill(0);
const pohon = [];

function latihPohon(baris) {
  const f = []; const t = []; const ki = []; const ka = []; const hl = []; const v = [];
  const simpul = (idx, G, H, d) => {
    const id = f.length;
    f.push(-1); t.push(0); ki.push(-1); ka.push(-1); hl.push(0); v.push((-G / (H + P.lambda)) * P.eta);
    if (d >= P.kedalaman || H < 2 * P.minH || idx.length < 20) return id;
    // Histogram G/H per bin per fitur
    let terbaik = null;
    const skorInduk = (G * G) / (H + P.lambda);
    for (let ff = 0; ff < NF; ff++) {
      const nb = nBinF[ff];
      const hg = new Float64Array(nb); const hh = new Float64Array(nb);
      let gm = 0; let hm = 0;
      for (const i of idx) {
        const b = B[i * NF + ff];
        if (b === HILANG) { gm += g[i]; hm += h[i]; } else { hg[b] += g[i]; hh[b] += h[i]; }
      }
      let gl = 0; let hlh = 0;
      const gTot = G - gm; const hTot = H - hm;
      for (let b = 0; b < nb - 1; b++) {
        gl += hg[b]; hlh += hh[b];
        const gr = gTot - gl; const hr = hTot - hlh;
        for (const kiri of [1, 0]) { // nilai hilang ke kiri / kanan
          const GL = gl + (kiri ? gm : 0); const HL = hlh + (kiri ? hm : 0);
          const GR = gr + (kiri ? 0 : gm); const HR = hr + (kiri ? 0 : hm);
          if (HL < P.minH || HR < P.minH) continue;
          const gain = 0.5 * ((GL * GL) / (HL + P.lambda) + (GR * GR) / (HR + P.lambda) - skorInduk) - P.gamma;
          if (gain > 0 && (!terbaik || gain > terbaik.gain)) terbaik = { gain, ff, b, kiri, GL, HL, GR, HR };
        }
      }
    }
    if (!terbaik) return id;
    const { ff, b, kiri } = terbaik;
    const kiriIdx = []; const kananIdx = [];
    for (const i of idx) {
      const bb = B[i * NF + ff];
      if (bb === HILANG ? kiri : bb <= b) kiriIdx.push(i); else kananIdx.push(i);
    }
    gainFitur[ff] += terbaik.gain;
    f[id] = ff; t[id] = tepi[ff][b]; hl[id] = kiri;
    ki[id] = simpul(kiriIdx, terbaik.GL, terbaik.HL, d + 1);
    ka[id] = simpul(kananIdx, terbaik.GR, terbaik.HR, d + 1);
    return id;
  };
  let G = 0; let H = 0;
  for (const i of baris) { G += g[i]; H += h[i]; }
  simpul(baris, G, H, 0);
  return { f, t, ki, ka, h: hl, v };
}

const daunLatih = (p, i) => {
  let s = 0;
  while (p.f[s] >= 0) {
    const bb = B[i * NF + p.f[s]];
    s = bb === HILANG ? (p.h[s] ? p.ki[s] : p.ka[s]) : latih.X[i][p.f[s]] <= p.t[s] ? p.ki[s] : p.ka[s];
  }
  return p.v[s];
};

const mulai = Date.now();
for (let m = 0; m < P.nPohon; m++) {
  for (let i = 0; i < N; i++) { const p = 1 / (1 + Math.exp(-F[i])); g[i] = p - y[i]; h[i] = Math.max(1e-6, p * (1 - p)); }
  const baris = [];
  for (let i = 0; i < N; i++) if (rng() < P.subsampel) baris.push(i);
  const p = latihPohon(baris);
  pohon.push(p);
  for (let i = 0; i < N; i++) F[i] += daunLatih(p, i);
  if ((m + 1) % 20 === 0) {
    let ll = 0;
    for (let i = 0; i < N; i++) { const q = 1 / (1 + Math.exp(-F[i])); ll -= y[i] ? Math.log(q + 1e-12) : Math.log(1 - q + 1e-12); }
    console.log(`pohon ${m + 1}/${P.nPohon} · logloss latih ${(ll / N).toFixed(4)} · ${((Date.now() - mulai) / 1000).toFixed(1)} dtk`);
  }
}

// ---------- Evaluasi data uji ----------
const r4 = (z) => Math.round(z * 1e4) / 1e4;
const model = { dasar: r4(dasar), pohon: pohon.map((p) => ({ f: p.f, t: p.t.map((z) => Math.round(z * 1e4) / 1e4), ki: p.ki, ka: p.ka, h: p.h, v: p.v.map((z) => Math.round(z * 1e5) / 1e5) })) };
function metrik(X, Y, saring = () => true) {
  let tp = 0; let fp = 0; let tn = 0; let fn = 0;
  const skor = [];
  X.forEach((x, i) => {
    if (!saring(x)) return;
    const p = probaGbdt(model, x);
    skor.push([p, Y[i]]);
    const yh = p >= P.ambang ? 1 : 0;
    if (yh && Y[i]) tp++; else if (yh) fp++; else if (Y[i]) fn++; else tn++;
  });
  const precision = tp / Math.max(1, tp + fp);
  const recall = tp / Math.max(1, tp + fn);
  // ROC AUC (Mann–Whitney)
  skor.sort((a, b) => a[0] - b[0]);
  let rank = 0; let sumPos = 0; let nPos = 0;
  for (let i = 0; i < skor.length; i++) { rank = i + 1; if (skor[i][1]) { sumPos += rank; nPos++; } }
  const nNeg = skor.length - nPos;
  const auc = nPos && nNeg ? (sumPos - (nPos * (nPos + 1)) / 2) / (nPos * nNeg) : null;
  return {
    f1: r4((2 * precision * recall) / Math.max(1e-9, precision + recall)), precision: r4(precision), recall: r4(recall),
    accuracy: r4((tp + tn) / Math.max(1, tp + tn + fp + fn)), auc: auc == null ? null : r4(auc),
    confusion: [[tn, fp], [fn, tp]], n: tp + tn + fp + fn, positif: tp + fn,
  };
}
const mUji = metrik(uji.X, uji.y);
const mDenganDo = metrik(uji.X, uji.y, (x) => !Number.isNaN(x[6]));
const mTanpaDo = metrik(uji.X, uji.y, (x) => Number.isNaN(x[6]));
const mLatih = metrik(latih.X, latih.y);
const totalGain = gainFitur.reduce((a, b) => a + b, 0);
const kepentingan = Object.fromEntries(NAMA_FITUR.map((n, i) => [n, r4(gainFitur[i] / totalGain)]));
console.log('Uji      :', JSON.stringify(mUji));
console.log('Dengan DO:', JSON.stringify({ f1: mDenganDo.f1, precision: mDenganDo.precision, recall: mDenganDo.recall, n: mDenganDo.n }));
console.log('Tanpa DO :', JSON.stringify({ f1: mTanpaDo.f1, precision: mTanpaDo.precision, recall: mTanpaDo.recall, n: mTanpaDo.n }));
console.log('Latih F1 :', mLatih.f1, '· kepentingan', JSON.stringify(kepentingan));

const info = {
  nama: 'GBDT risiko NH₃ (gaya XGBoost)',
  algoritma: `Gradient boosting ${P.nPohon} pohon, kedalaman ≤ ${P.kedalaman}, η ${P.eta}, λ ${P.lambda}, histogram ${P.nBin} bin, arah nilai hilang dipelajari`,
  label: `NH₃ bebas > 0,05 mg/L saat ini atau ≤ ${H_LABEL} jam ke depan (Emerson et al., 1975)`,
  ambangKlasifikasi: P.ambang,
  metrik: {
    f1: mUji.f1, precision: mUji.precision, recall: mUji.recall, accuracy: mUji.accuracy, auc: mUji.auc, confusion: mUji.confusion,
    n_latih: N, n_uji: mUji.n, positif_uji: mUji.positif,
    denganDo: { f1: mDenganDo.f1, precision: mDenganDo.precision, recall: mDenganDo.recall, n: mDenganDo.n },
    tanpaDo: { f1: mTanpaDo.f1, precision: mTanpaDo.precision, recall: mTanpaDo.recall, n: mTanpaDo.n },
    f1_latih: mLatih.f1,
  },
  kepentingan,
  data: `Digital twin: ${new Set(latih.run).size + new Set(uji.run).size} run × 72 jam × 4 kolam (pengendali oracle / on-policy / tanpa kendali), sampel tiap 5 mnt; split per run (80/20); DO dihapus pada ±30% baris`,
  dilatih: 'ml/latih_gbdt_nh3.mjs',
};
writeFileSync(KELUAR, `// Dihasilkan oleh ml/latih_gbdt_nh3.mjs — jangan diedit manual.\n// ${info.algoritma}\n// F1 uji ${mUji.f1} · presisi ${mUji.precision} · recall ${mUji.recall} · AUC ${mUji.auc}\nexport const MODEL_NH3 = ${JSON.stringify({ ...model, fitur: NAMA_FITUR, info })};\n`);
console.log(`Tersimpan ${KELUAR}`);
