// =============================================================
// buat_dataset_nh3.mjs — Dataset model risiko NH₃ (PRD FR-04) dari digital twin
// Jalankan: node ml/buat_dataset_nh3.mjs   (npm run dataset:nh3) → ml/data/nh3.csv
//
// • Puluhan run simulasi 72 jam (seed, umur budidaya/DOC, cuaca & kejadian berbeda).
// • Fitur = vektor yang SAMA dengan yang dilihat model di lapangan (sensor terkalibrasi):
//   [ph, tds, suhu, ph_delta, jam, pakan_6j, do] — tanpa sensor amonia.
// • Label = NH₃ bebas SEBENARNYA (dari kimia twin, Emerson) melewati 0,05 mg/L
//   pada saat ini atau dalam ≤ H_LABEL jam ke depan bila tanpa intervensi → risiko prediktif.
// • Sepertiga run TANPA kendali risiko (prediksi = 0) agar masa depan "tanpa intervensi" teramati;
//   sepertiga memakai pengendali oracle (NH₃ sebenarnya) dan sepertiga memakai model GBDT saat ini
//   (on-policy, gaya DAgger) agar keadaan pasca-CLEANING yang dialami sistem nyata ikut terwakili. DO dihapus (NaN) pada ±30% baris → model tetap jalan tanpa Sensor DO (pra-hibah).
// • Pembagian latih/uji per RUN (bukan per baris) → tidak ada kebocoran deret waktu.
// Semua acak memakai buatRng (deterministik).
// =============================================================
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { Simulator } from '../src/sim/engine.js';
import { buatRng } from '../src/sim/acak.js';
import { NAMA_FITUR } from '../src/ai/risiko.js';

const AKAR = join(dirname(fileURLToPath(import.meta.url)), '..');
const BERKAS = join(AKAR, 'ml/data/nh3.csv');
const SEED = 20261212;
const N_RUN = Number(process.argv[2]) || 72;
const TANPA_ONPOLICY = process.argv.includes('--tanpa-onpolicy');
const JAM_RUN = 72;
export const H_LABEL_JAM = 3; // horizon prediksi label
export const NH3_TOKSIK = 0.05; // mg/L NH₃ bebas
const SAMPEL_DTK = 300;
const LANGKAH = H_LABEL_JAM * 3600 / SAMPEL_DTK;
const P_TANPA_DO = 0.3;
const uji = (run) => run % 5 === 4; // 20% run untuk data uji

const sigmoid = (z) => 1 / (1 + Math.exp(-z));
const oracle = (_x, kolam) => sigmoid((kolam.nh3 - 0.045) / 0.005);

function jadwal(r) {
  const ev = [];
  const nPakan = Math.floor(r() * 4); // 0–3 overfeeding
  for (let i = 0; i < nPakan; i++) {
    ev.push({ t: (2 + r() * 58) * 3600, jenis: 'pakanBerlebih', kolam: 1 + Math.floor(r() * 4), faktor: [1.3, 1.8, 2.2, 2.5, 3, 4][Math.floor(r() * 6)] });
  }
  if (r() < 0.45) ev.push({ t: r() * 40 * 3600, jenis: 'bloomAlga', kolam: 1 + Math.floor(r() * 4) });
  if (r() < 0.3) { const t = r() * 60 * 3600; const k = 1 + Math.floor(r() * 4); ev.push({ t, jenis: 'aeratorMati', kolam: k }, { t: t + (2 + r() * 5) * 3600, jenis: 'aeratorMati', kolam: k }); }
  if (r() < 0.4) ev.push({ t: r() * 60 * 3600, jenis: 'hujanDeras' });
  if (r() < 0.4) ev.push({ t: r() * 60 * 3600, jenis: 'mendungPanjang' });
  return ev.sort((a, b) => a.t - b.t);
}

const baris = [];
let positif = 0;
let dibuang = 0;
const t0 = Date.now();
for (let run = 0; run < N_RUN; run++) {
  const r = buatRng(SEED, `run-${run}`);
  // Pengendali: 0 = oracle (NH₃ sebenarnya), 1 = model GBDT saat ini (on-policy, gaya DAgger), 2 = tanpa kendali risiko
  const jenisKendali = run % 3;
  // --tanpa-onpolicy: pakai oracle untuk run on-policy (iterasi pertama setelah fitur berubah)
  const prediksi = jenisKendali === 0 || (jenisKendali === 1 && TANPA_ONPOLICY) ? oracle : jenisKendali === 1 ? null : () => 0.02;
  const sim = new Simulator({ seed: 1000 + run, docAwal: Math.round(15 + r() * 85), prediksi });
  const ev = jadwal(r);
  const mulai = sim.t;
  const seri = sim.kolam.map(() => []);
  let iEv = 0;
  const n = (JAM_RUN * 3600) / SAMPEL_DTK;
  for (let i = 0; i < n; i++) {
    while (iEv < ev.length && ev[iEv].t <= sim.t - mulai) { const e = ev[iEv++]; sim.skenario(e.jenis, e.kolam ?? null, { faktor: e.faktor }); }
    sim.maju(SAMPEL_DTK);
    sim.kolam.forEach((k, j) => {
      const valid = !k.ai.dataTidakValid && !k.terisolasi && Array.isArray(k.ai.fitur);
      seri[j].push({ x: valid ? [...k.ai.fitur] : null, nh3: k.nh3, t: sim.t - mulai });
    });
  }
  sim.kolam.forEach((k, j) => {
    const s = seri[j];
    // Kejadian baru yang memengaruhi kolam ini (kolamnya sendiri atau cuaca global)
    const evK = ev.filter((e) => e.kolam == null || e.kolam === k.id);
    const tKej = evK.map((e) => e.t);
    for (let i = 0; i + LANGKAH < s.length; i++) {
      if (!s[i].x) continue;
      // Jendela label dipotong pada kejadian berikutnya: masa depan yang belum punya jejak di fitur
      // (mis. overfeeding 5 jam lagi) bukan bagian dari risiko keadaan SAAT INI.
      const tBerikut = tKej.find((te) => te >= s[i].t);
      let maks = 0; let terpotong = false;
      for (let q = i; q <= i + LANGKAH; q++) {
        if (tBerikut != null && s[q].t > tBerikut) { terpotong = true; break; }
        maks = Math.max(maks, s[q].nh3);
      }
      const label = maks > NH3_TOKSIK ? 1 : 0;
      if (!label && terpotong) { dibuang++; continue; } // negatif tak pasti → buang
      const x = s[i].x;
      if (r() < P_TANPA_DO) x[6] = NaN;
      positif += label;
      const kejLalu = evK.filter((e) => e.t < s[i].t).pop();
      baris.push([run, k.id, s[i].t, ...x, s[i].nh3.toFixed(5), label, uji(run) ? 1 : 0, kejLalu ? kejLalu.jenis : '', kejLalu ? ((s[i].t - kejLalu.t) / 3600).toFixed(2) : '']);
    }
  });
  if (run % 8 === 7) console.log(`run ${run + 1}/${N_RUN} · ${baris.length} baris · ${(100 * positif / baris.length).toFixed(1)}% positif · ${((Date.now() - t0) / 1000).toFixed(0)} dtk`);
}

mkdirSync(dirname(BERKAS), { recursive: true });
const kepala = ['run', 'kolam', 't', ...NAMA_FITUR, 'nh3', 'label', 'uji', 'kejadian', 'jam_sejak'].join(',');
writeFileSync(BERKAS, `${kepala}\n${baris.map((b) => b.map((v) => (Number.isNaN(v) ? '' : v)).join(',')).join('\n')}\n`);
console.log(`Tersimpan ${BERKAS}: ${baris.length} baris (${dibuang} negatif tak pasti dibuang), ${positif} positif (${(100 * positif / baris.length).toFixed(1)}%), horizon label ${H_LABEL_JAM} jam, NH₃ > ${NH3_TOKSIK} mg/L.`);
