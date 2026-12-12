// =============================================================
// latih_cuaca.mjs — Pelatihan AI Prakiraan Cuaca lokal (PRD FR-17)
// Jalankan: node ml/latih_cuaca.mjs   (npm run latih:cuaca) → src/ai/model/cuaca.js
//
// 1) Bangkitkan observasi stasiun cuaca mini (tiap 10 mnt) dari ProsesCuaca twin:
//    musim hujan & kemarau, banyak seed, tanpa "masa tenang" demo.
// 2) Fitur = hitungFitur (observasi kini, 1 jam & 3 jam lalu) — sama persis dengan inferensi.
// 3) Target: hujan ≥ 0,5 mm/jam & deras ≥ 10 mm/jam pada jendela jam ke-h (h = 1,2,3,6,12,24),
//    kumulatif ≤ 3 jam (dasar peringatan dini), tutupan awan jam ke-h (regresi linear).
// 4) Regresi logistik (IRLS/Newton + L2) & kuadrat terkecil; klimatologi per jam per musim.
// 5) Validasi pada seed terpisah: Brier, skill vs klimatologi, ROC AUC, simulasi peringatan dini
//    (POD, false alarm, lead time) → pilih ambang peringatan.
// Semua acak memakai buatRng — deterministik.
// =============================================================
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { Cuaca } from '../src/sim/cuaca.js';
import { buatRng } from '../src/sim/acak.js';
import { T_MULAI } from '../src/sim/konstanta.js';
import {
  hitungFitur, HORIZON_JAM, NAMA_FITUR_CUACA, AMBANG_HUJAN_MM, AMBANG_DERAS_MM, sigmoid, logit,
} from '../src/ai/prakiraan.js';

const AKAR = join(dirname(fileURLToPath(import.meta.url)), '..');
const KELUAR = join(AKAR, 'src/ai/model/cuaca.js');
const SEED = 20261212;
const RUN_PER_MUSIM = 10;
const HARI_PER_RUN = 24;
const L2 = 1.0;
const JAM = 3600;
const PER_JAM = 6; // observasi tiap 10 menit

// ---------- 1. Bangkitkan observasi ----------
function bangkitkan(seed, musim) {
  const h = { t: T_MULAI };
  const nol = () => {};
  const ctx = { buatRng: (l) => buatRng(seed, l), waktu: () => h.t, notif: nol, mqtt: nol, log: nol, peristiwa: nol, sarankanKecepatan: nol };
  const c = new Cuaca(ctx, { musim, awalTenangJam: 0 });
  const obs = c.riwayat.map((e) => ({ t: e.t, f: { ...e._f }, maks: e.hujanMaks, awan: e._f.awan, suhu: e._f.suhuUdara }));
  let akhir = c.riwayat[c.riwayat.length - 1];
  for (let t = h.t + 60; t <= T_MULAI + HARI_PER_RUN * 86400; t += 60) {
    h.t = t;
    c.langkah(60, t);
    const e = c.riwayat[c.riwayat.length - 1];
    if (e !== akhir) { obs.push({ t: e.t, f: { ...e._f }, maks: e.hujanMaks, awan: e._f.awan, suhu: e._f.suhuUdara }); akhir = e; }
  }
  return obs;
}
const jamDari = (t) => ((((t % 86400) + 86400) % 86400) / JAM);

function sampel(obs, musim, run) {
  const out = [];
  const H24 = 24 * PER_JAM;
  for (let i = 3 * PER_JAM; i + H24 < obs.length; i++) {
    const t = obs[i].t;
    const x = hitungFitur(obs[i].f, obs[i - PER_JAM].f, obs[i - 3 * PER_JAM].f, jamDari(t), musim);
    const maksJendela = (a, b) => { let m = 0; for (let q = a + 1; q <= b; q++) m = Math.max(m, obs[q].maks); return m; };
    const hujan = []; const deras = []; const awan = [];
    for (const hh of HORIZON_JAM) {
      const m = maksJendela(i + (hh - 1) * PER_JAM, i + hh * PER_JAM);
      hujan.push(m >= AMBANG_HUJAN_MM ? 1 : 0);
      deras.push(m >= AMBANG_DERAS_MM ? 1 : 0);
      awan.push(obs[i + hh * PER_JAM].awan);
    }
    const m3 = maksJendela(i, i + 3 * PER_JAM);
    out.push({ run, musim, t, i, x, hujan, deras, awan, hujan3j: m3 >= AMBANG_HUJAN_MM ? 1 : 0, deras3j: m3 >= AMBANG_DERAS_MM ? 1 : 0, derasKini: obs[i].maks >= AMBANG_DERAS_MM });
  }
  return out;
}

const mulai = Date.now();
const latih = []; const uji = []; const deretUji = [];
let run = 0;
const statIntensitas = { ringan: [0, 0], deras: [0, 0] };
const klimAkum = { hujan: null, kemarau: null };
for (const musim of ['hujan', 'kemarau']) {
  const ka = { hujan: new Array(24).fill(0), deras: new Array(24).fill(0), n: new Array(24).fill(0), awan: new Array(24).fill(0), suhu: new Array(24).fill(0), nObs: new Array(24).fill(0) };
  for (let r = 0; r < RUN_PER_MUSIM; r++, run++) {
    const obs = bangkitkan(SEED + run * 7919, musim);
    const s = sampel(obs, musim, run);
    const isUji = r % 5 === 4;
    (isUji ? uji : latih).push(...s);
    if (isUji) deretUji.push({ musim, obs, s });
    else {
      for (const o of obs) {
        const hh = Math.floor(jamDari(o.t)) % 24;
        ka.awan[hh] += o.awan; ka.suhu[hh] += o.suhu; ka.nObs[hh]++;
        if (o.maks >= AMBANG_DERAS_MM) { statIntensitas.deras[0] += o.maks; statIntensitas.deras[1]++; } else if (o.maks >= AMBANG_HUJAN_MM) { statIntensitas.ringan[0] += o.maks; statIntensitas.ringan[1]++; }
      }
      for (const e of s) {
        const hh = Math.ceil(jamDari(e.t + JAM)) % 24; // jam sasaran jendela h = 1
        ka.hujan[hh] += e.hujan[0]; ka.deras[hh] += e.deras[0]; ka.n[hh]++;
      }
    }
  }
  klimAkum[musim] = ka;
}
console.log(`Data: latih ${latih.length} · uji ${uji.length} sampel (${((Date.now() - mulai) / 1000).toFixed(1)} dtk)`);

// ---------- 2. Normalisasi ----------
const NF = NAMA_FITUR_CUACA.length;
const mean = new Array(NF).fill(0); const std = new Array(NF).fill(0);
for (const e of latih) for (let j = 0; j < NF; j++) mean[j] += e.x[j] / latih.length;
for (const e of latih) for (let j = 0; j < NF; j++) std[j] += (e.x[j] - mean[j]) ** 2 / latih.length;
for (let j = 0; j < NF; j++) std[j] = Math.sqrt(std[j]) || 1;
const Z = (x) => x.map((v, j) => (v - mean[j]) / std[j]);
const ZL = latih.map((e) => Z(e.x));
const ZU = uji.map((e) => Z(e.x));

// ---------- 3. Solver ----------
function selesaikan(A, b) { // eliminasi Gauss dengan pivot
  const n = b.length; const M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]];
    const d = M[c][c] || 1e-12;
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / d; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => r[n] / (r[i] || 1e-12));
}
function loss(Zs, y, w) {
  let l = 0;
  for (let n = 0; n < Zs.length; n++) {
    let s = w[0]; for (let j = 0; j < NF; j++) s += w[j + 1] * Zs[n][j];
    l += y[n] ? Math.log1p(Math.exp(-s)) : Math.log1p(Math.exp(s));
  }
  for (let j = 1; j < w.length; j++) l += 0.5 * L2 * w[j] * w[j];
  return l;
}
function logistik(Zs, y) {
  const P = NF + 1;
  const w = new Array(P).fill(0);
  const pos = y.reduce((a, b) => a + b, 0) / y.length;
  w[0] = logit(Math.max(1e-4, Math.min(1 - 1e-4, pos)));
  for (let it = 0; it < 25; it++) {
    const H = Array.from({ length: P }, () => new Array(P).fill(0));
    const g = new Array(P).fill(0);
    for (let n = 0; n < Zs.length; n++) {
      const z = Zs[n];
      let s = w[0]; for (let j = 0; j < NF; j++) s += w[j + 1] * z[j];
      const p = sigmoid(s); const r = Math.max(1e-6, p * (1 - p)); const e = p - y[n];
      g[0] += e; H[0][0] += r;
      for (let j = 0; j < NF; j++) {
        const zj = z[j]; g[j + 1] += e * zj; H[0][j + 1] += r * zj;
        for (let k = j; k < NF; k++) H[j + 1][k + 1] += r * zj * z[k];
      }
    }
    for (let j = 0; j < P; j++) for (let k = 0; k < j; k++) H[j][k] = H[k][j];
    for (let j = 1; j < P; j++) { H[j][j] += L2; g[j] += L2 * w[j]; }
    const d = selesaikan(H, g);
    // Newton teredam: batasi langkah & line search pada loss ber-L2
    const besar = Math.max(...d.map(Math.abs));
    let eta = besar > 2 ? 2 / besar : 1;
    const l0 = loss(Zs, y, w);
    let wBaru = w.map((v, j) => v - eta * d[j]);
    for (let c = 0; c < 12 && loss(Zs, y, wBaru) > l0; c++) { eta /= 2; wBaru = w.map((v, j) => v - eta * d[j]); }
    for (let j = 0; j < P; j++) w[j] = wBaru[j];
    if (eta * besar < 1e-5) break;
  }
  return w.map((v) => Math.round(v * 1e5) / 1e5);
}
function linear(Zs, y) {
  const P = NF + 1;
  const A = Array.from({ length: P }, () => new Array(P).fill(0)); const b = new Array(P).fill(0);
  for (let n = 0; n < Zs.length; n++) {
    const z = [1, ...Zs[n]];
    for (let j = 0; j < P; j++) { b[j] += z[j] * y[n]; for (let k = j; k < P; k++) A[j][k] += z[j] * z[k]; }
  }
  for (let j = 0; j < P; j++) for (let k = 0; k < j; k++) A[j][k] = A[k][j];
  for (let j = 1; j < P; j++) A[j][j] += L2;
  return selesaikan(A, b).map((v) => Math.round(v * 1e5) / 1e5);
}

// ---------- 4. Latih ----------
const koef = { hujan: [], deras: [], awan: [] };
HORIZON_JAM.forEach((_, j) => {
  koef.hujan.push(logistik(ZL, latih.map((e) => e.hujan[j])));
  koef.deras.push(logistik(ZL, latih.map((e) => e.deras[j])));
  koef.awan.push(linear(ZL, latih.map((e) => e.awan[j])));
});
koef.hujan3j = logistik(ZL, latih.map((e) => e.hujan3j));
koef.deras3j = logistik(ZL, latih.map((e) => e.deras3j));
console.log(`Latih selesai (${((Date.now() - mulai) / 1000).toFixed(1)} dtk)`);

const klim = {};
for (const musim of ['hujan', 'kemarau']) {
  const ka = klimAkum[musim];
  const lg = (c, n) => Math.round(logit((c + 0.5) / (n + 1)) * 1e4) / 1e4;
  klim[musim] = {
    hujan: ka.hujan.map((c, i) => lg(c, ka.n[i])), deras: ka.deras.map((c, i) => lg(c, ka.n[i])),
    awan: ka.awan.map((s, i) => Math.round((s / Math.max(1, ka.nObs[i])) * 1e4) / 1e4),
    suhu: ka.suhu.map((s, i) => Math.round((s / Math.max(1, ka.nObs[i])) * 100) / 100),
  };
}

// ---------- 5. Validasi ----------
const skor = (w, z) => { let s = w[0]; for (let j = 0; j < NF; j++) s += w[j + 1] * z[j]; return s; };
function auc(p, y) {
  const idx = p.map((v, i) => [v, y[i]]).sort((a, b) => a[0] - b[0]);
  let sum = 0; let nP = 0;
  idx.forEach(([, l], i) => { if (l) { sum += i + 1; nP++; } });
  const nN = idx.length - nP;
  return nP && nN ? (sum - (nP * (nP + 1)) / 2) / (nP * nN) : null;
}
const brier = (p, y) => p.reduce((a, v, i) => a + (v - y[i]) ** 2, 0) / p.length;
const r4 = (v) => (v == null ? null : Math.round(v * 1e4) / 1e4);
const yH1 = uji.map((e) => e.hujan[0]);
const pH1 = ZU.map((z) => sigmoid(skor(koef.hujan[0], z)));
const yD3 = uji.map((e) => e.deras3j);
const pD3 = ZU.map((z) => sigmoid(skor(koef.deras3j, z)));
const baseH1 = yH1.reduce((a, b) => a + b, 0) / yH1.length;
const bKlim = brier(yH1.map(() => baseH1), yH1);
const bModel = brier(pH1, yH1);

// Simulasi peringatan dini pada deret uji (sesuai logika engine: terbit p ≥ ambang, batal bila < lepas 2× berturut)
function simulasiPeringatan(ambang) {
  const lepas = Math.round(ambang * 0.65 * 100) / 100;
  let kejadian = 0; let terdeteksi = 0; let terdeteksi60 = 0; let terbit = 0; let palsu = 0; const lead = [];
  for (const d of deretUji) {
    const p = d.s.map((e) => sigmoid(skor(koef.deras3j, Z(e.x))));
    let aktif = null; let turun = 0; let tDerasTerakhir = -Infinity;
    for (let n = 0; n < d.s.length; n++) {
      const e = d.s[n]; const t = e.t;
      const deras = e.derasKini;
      if (deras) {
        if (t - tDerasTerakhir > 3 * JAM) { // onset kejadian baru
          kejadian++;
          if (aktif) { terdeteksi++; const l = (t - aktif.t) / 60; lead.push(l); if (l >= 60) terdeteksi60++; aktif.terbukti = true; }
        }
        tDerasTerakhir = t;
        if (aktif) aktif.tAkhir = t;
        continue;
      }
      if (aktif) {
        if (aktif.terbukti && t - tDerasTerakhir >= 30 * 60) { aktif = null; continue; }
        if (!aktif.terbukti) {
          if (p[n] < lepas) { if (++turun >= 2) { palsu++; aktif = null; } } else turun = 0;
          if (aktif && t - aktif.t > 5 * JAM) { palsu++; aktif = null; }
        }
      } else if (p[n] >= ambang && t - tDerasTerakhir > 30 * 60) { aktif = { t, terbukti: false }; terbit++; turun = 0; }
    }
  }
  lead.sort((a, b) => a - b);
  return {
    ambang, lepas, kejadian, terdeteksi, pod: kejadian ? terdeteksi / kejadian : null, pod60: kejadian ? terdeteksi60 / kejadian : null,
    terbit, palsu, far: terbit ? palsu / terbit : null, leadMedianMnt: lead.length ? lead[Math.floor(lead.length / 2)] : null,
    leadRataMnt: lead.length ? lead.reduce((a, b) => a + b, 0) / lead.length : null,
  };
}
const kandidat = [];
for (let a = 0.2; a <= 0.81; a += 0.05) kandidat.push(simulasiPeringatan(Math.round(a * 100) / 100));
for (const k of kandidat) console.log(`ambang ${k.ambang.toFixed(2)} · POD ${r4(k.pod)} · POD≥60mnt ${r4(k.pod60)} · FAR ${r4(k.far)} · lead median ${k.leadMedianMnt?.toFixed(0)} mnt (${k.terdeteksi}/${k.kejadian}, palsu ${k.palsu}/${k.terbit})`);
const terpilih = kandidat.reduce((a, b) => ((b.pod60 ?? 0) * (1 - (b.far ?? 1)) > (a.pod60 ?? 0) * (1 - (a.far ?? 1)) ? b : a));
console.log('Ambang terpilih:', JSON.stringify(terpilih));

const metrik = {
  hujan1j: { brier: r4(bModel), brierKlimatologi: r4(bKlim), skill: r4(1 - bModel / bKlim), auc: r4(auc(pH1, yH1)) },
  deras3j: { brier: r4(brier(pD3, yD3)), auc: r4(auc(pD3, yD3)), positif: yD3.reduce((a, b) => a + b, 0), n: yD3.length },
  peringatan: {
    ambang: terpilih.ambang, pod: r4(terpilih.pod), pod60: r4(terpilih.pod60), far: r4(terpilih.far),
    leadMedianMnt: r4(terpilih.leadMedianMnt), leadRataMnt: r4(terpilih.leadRataMnt), kejadian: terpilih.kejadian, terbit: terpilih.terbit,
  },
};
const model = {
  versi: 1,
  nama: 'AI Prakiraan Cuaca lokal (regresi logistik)',
  algoritma: `Regresi logistik IRLS (L2 ${L2}) per horizon ${HORIZON_JAM.join('/')} jam + kumulatif ≤ 3 jam, regresi linear awan, klimatologi per jam per musim`,
  fitur: NAMA_FITUR_CUACA,
  horizon: HORIZON_JAM,
  normalisasi: { mean: mean.map((v) => Math.round(v * 1e5) / 1e5), std: std.map((v) => Math.round(v * 1e5) / 1e5) },
  koef,
  klim,
  suhu: { tauJam: 6, kAwan: -3, kHujan: -1.5 },
  intensitas: {
    ringan: Math.round((statIntensitas.ringan[0] / Math.max(1, statIntensitas.ringan[1])) * 10) / 10,
    deras: Math.round((statIntensitas.deras[0] / Math.max(1, statIntensitas.deras[1])) * 10) / 10,
  },
  ambang: { deras3j: terpilih.ambang, lepas: terpilih.lepas },
  metrik,
  data: { runLatih: latih.length, runUji: uji.length, musim: ['hujan', 'kemarau'], hariPerRun: HARI_PER_RUN, runPerMusim: RUN_PER_MUSIM, sumber: 'ProsesCuaca digital twin (observasi stasiun 10 mnt)' },
};
console.log('Metrik:', JSON.stringify(metrik));
writeFileSync(KELUAR, `// Dihasilkan oleh ml/latih_cuaca.mjs — jangan diedit manual.\n// ${model.algoritma}\nexport const MODEL_CUACA = ${JSON.stringify(model)};\n`);
console.log(`Tersimpan ${KELUAR} (${((Date.now() - mulai) / 1000).toFixed(1)} dtk)`);
