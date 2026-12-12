// =============================================================
// latih_anomali.mjs — Pelatihan Isolation Forest anomali jaringan (PRD FR-09)
// Jalankan: node ml/latih_anomali.mjs        (npm run latih:anomali)
//           node ml/latih_anomali.mjs --cek  (latih + validasi, TANPA menulis model)
//
// 1) Bangkitkan jendela lalu lintas NORMAL 5 dtk dari generator GerbangKeamanan sendiri
//    (seed tetap; variasi: klaster 4 kolam & prototipe 1 kolam, siang/malam, internet putus,
//    node offline lalu sambung ulang (LWT), unit limbah sedang memproses).
// 2) Latih Isolation Forest (100 pohon, ψ = 256 sampel) — murni JS, deterministik per seed.
// 3) Validasi pada seed lain:
//    • data normal tak terlihat  → false positive per jendela & "isolasi palsu" (2 jendela beruntun ≥ ambang)
//    • 7 jenis serangan sintetis × beberapa ulangan → laju deteksi per jendela berbahaya,
//      latensi deteksi AI saja / aturan transparan saja / gabungan, ROC AUC.
// 4) Ekspor pohon + metadata + metrik ke src/ai/model/anomali.js (dipakai keamanan.js & UI).
// Semua acak memakai buatRng (src/sim/acak.js) — tanpa Math.random.
// =============================================================
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { buatRng } from '../src/sim/acak.js';
import { T_MULAI, JARINGAN, INTERVAL } from '../src/sim/konstanta.js';
import { GerbangKeamanan, NAMA_FITUR_ANOMALI, LABEL_FITUR_ANOMALI, DAFTAR_JENIS_SERANGAN, DINILAI_AI } from '../src/sim/keamanan.js';
import { latihIsolationForest, muatModel, skorIsolationForest, hitungAUC } from '../src/ai/isolationForest.js';

const AKAR = join(dirname(fileURLToPath(import.meta.url)), '..');
const BERKAS_MODEL = join(AKAR, 'src/ai/model/anomali.js');
const HANYA_CEK = process.argv.includes('--cek');

const DT = INTERVAL.JENDELA_KEAMANAN_DTK || 5;
const SEED_LATIH = 20261211;
const N_POHON = 100;
const PSI = 256;
const AMBANG = JARINGAN.AMBANG_ANOMALI; // 0,62 (asumsi, konstanta bersama)
const DEBOUNCE = JARINGAN.DEBOUNCE_JENDELA; // 2 jendela
// Model memprofilkan perangkat IoT mesin-ke-mesin (node ESP32 kolam & unit limbah); gateway & tablet diawasi DNA + aturan.
const JENIS_LATIH = new Set(['node-kolam', 'node-limbah']);

// ---------- Harness simulasi tanpa UI ----------
function buatHarness(seed, kolamIds, pengamat, tAwal = T_MULAI) {
  const h = { t: tAwal };
  const ctx = {
    buatRng: (label) => buatRng(seed, label),
    waktu: () => h.t,
    notif: () => {}, mqtt: () => {}, log: () => {}, peristiwa: () => {}, sarankanKecepatan: () => {},
  };
  h.g = new GerbangKeamanan(ctx, { kolamIds, adaUnitLimbah: true, tanpaModel: true, pengamat });
  h.kolam = kolamIds.map((id) => ({ id, online: true, terisolasi: false }));
  return h;
}

/** Jadwal kejadian operasional normal (asumsi variasi lapangan) selama `hari`. */
function jadwalAcak(seed, kolamIds, hari) {
  const r = buatRng(seed, 'jadwal-latih');
  const internet = [];
  const node = new Map();
  const limbahAktif = [];
  const limbahOff = [];
  for (let d = 0; d < hari; d++) {
    if (r() < 0.6) { const m = d * 86400 + r() * 86400; internet.push([m, m + 600 + r() * 9000]); } // putus 10 mnt–2,7 jam
    const n = Math.floor(r() * 4); // 0–3 proses kuras → unit limbah memproses 15–60 mnt
    for (let k = 0; k < n; k++) { const m = d * 86400 + r() * 86400; limbahAktif.push([m, m + 900 + r() * 2700]); }
    if (r() < 0.15) { const m = d * 86400 + r() * 86400; limbahOff.push([m, m + 120 + r() * 1200]); }
  }
  for (const id of kolamIds) {
    const arr = [];
    for (let d = 0; d < hari; d++) if (r() < 0.3) { const m = d * 86400 + r() * 86400; arr.push([m, m + 60 + r() * 2400]); }
    node.set(id, arr);
  }
  return { internet, node, limbahAktif, limbahOff };
}
const dalam = (arr, u) => {
  for (const [a, b] of arr) if (u >= a && u < b) return true;
  return false;
};

/** Jalankan `detik` simulasi; aksi(t, h) opsional dipanggil sebelum tiap langkah. */
function jalankan(h, detik, jadwal, aksi = null) {
  const t0 = h.t;
  const langkah = Math.round(detik / DT);
  for (let i = 0; i < langkah; i++) {
    if (aksi) aksi(h.t, h);
    h.t += DT;
    const u = h.t - t0;
    for (const k of h.kolam) k.online = !(jadwal && dalam(jadwal.node.get(k.id) || [], u));
    h.g.langkah(DT, {
      t: h.t,
      internetOnline: !(jadwal && dalam(jadwal.internet, u)),
      kolam: h.kolam,
      limbahOnline: !(jadwal && dalam(jadwal.limbahOff, u)),
      limbahAktif: Boolean(jadwal && dalam(jadwal.limbahAktif, u)),
    });
  }
}

// ---------- 1) Data normal ----------
// Jendela masa tenggang (sesi baru / ganti mode, jendela geser belum terisi) tidak dipakai AI → tidak dilatih.
const profilTeramati = new Map(); // `${jenis}/${mode}` → akumulasi agregat 30 dtk (kalibrasi PROFIL)
function dataNormal(seed, kolamIds, hari, offsetJam = 0) {
  const baris = [];
  const perPerangkat = new Map(); // id → [{t, x}] untuk analisis isolasi palsu
  const h = buatHarness(seed, kolamIds, (o) => {
    if (!JENIS_LATIH.has(o.jenis) || o.jahat || o.jenisSerangan || o.tenggang) {
      if (!o.tenggang && (o.jenis === 'gateway' || o.jenis === 'klien')) catatProfil(o);
      return;
    }
    catatProfil(o);
    baris.push(o.fitur);
    let a = perPerangkat.get(o.perangkatId);
    if (!a) { a = []; perPerangkat.set(o.perangkatId, a); }
    a.push({ t: o.t, x: o.fitur });
  }, T_MULAI + offsetJam * 3600);
  jalankan(h, hari * 86400, jadwalAcak(seed, kolamIds, hari));
  return { baris, perPerangkat };
}
function catatProfil(o) {
  const a = o.agregat;
  if (!a || a.durasiDtk < 30) return;
  const k = `${o.jenis}/${o.mode ?? '-'}`;
  let p = profilTeramati.get(k);
  if (!p) { p = { n: 0, pps: 0, kbps: 0, paket: 0, byte: 0 }; profilTeramati.set(k, p); }
  p.n++; p.pps += a.pps; p.kbps += a.kbps; p.paket += a.paket; p.byte += a.byte;
}

// ---------- 2) Data serangan sintetis ----------
function dataSerangan(jenis, ulangan, seedDasar) {
  const meta = DAFTAR_JENIS_SERANGAN.find((m) => m.id === jenis);
  const hasil = [];
  for (let u = 0; u < ulangan; u++) {
    const seed = seedDasar + u;
    const r = buatRng(seed, 'serangan-validasi');
    const kolamIds = u % 4 === 3 ? [1] : [1, 2, 3, 4];
    const target = meta.target === 'node' ? kolamIds[Math.floor(r() * kolamIds.length)] : null;
    const jendela = []; // jendela perangkat penyerang (node target / perangkat asing)
    let idPenyerang = null;
    const h = buatHarness(seed, kolamIds, (o) => {
      if (o.perangkatId === idPenyerang) jendela.push(o);
    }, T_MULAI + Math.floor(r() * 24) * 3600);
    jalankan(h, 600 + Math.floor(r() * 30) * 60, null); // pemanasan 10–40 mnt normal
    const s = h.g.serang(jenis, target);
    if (!s.ok) throw new Error(`serang(${jenis}) gagal: ${s.alasan}`);
    idPenyerang = meta.target === 'node' && jenis !== 'perangkatAsing' ? s.targetId : s.penyerangId;
    jalankan(h, s.selesaiT - h.t + 30, null);
    hasil.push({ jenis, seed, jahatMulaiT: s.jahatMulaiT, mulaiT: s.mulaiT, jendela });
  }
  return hasil;
}

// ---------- Statistik ----------
function kuantil(arr, q) {
  if (!arr.length) return null;
  const a = Float64Array.from(arr).sort();
  const i = Math.min(a.length - 1, Math.max(0, Math.round(q * (a.length - 1))));
  return a[i];
}
const r3 = (x) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 1000) / 1000);
const r1 = (x) => (x == null || !Number.isFinite(x) ? null : Math.round(x * 10) / 10);
function medianMad(baris) {
  const nF = baris[0].length;
  const median = [];
  const mad = [];
  for (let f = 0; f < nF; f++) {
    const kol = baris.map((b) => b[f]);
    const m = kuantil(kol, 0.5);
    median.push(r3(m));
    mad.push(r3(kuantil(kol.map((v) => Math.abs(v - m)), 0.5)));
  }
  return { median, mad };
}

/** Jumlah "isolasi palsu": DEBOUNCE jendela beruntun ≥ ambang pada perangkat yang sama. */
function hitungIsolasiPalsu(perPerangkat, skorFn, ambang) {
  let n = 0;
  const contoh = [];
  for (const [id, arr] of perPerangkat) {
    let beruntun = 0;
    let prevT = null;
    for (const e of arr) {
      if (prevT != null && e.t - prevT > DT) beruntun = 0; // jeda (offline) memutus urutan
      prevT = e.t;
      if (skorFn(e.x) >= ambang) {
        beruntun++;
        if (beruntun === DEBOUNCE) { n++; if (contoh.length < 5) contoh.push({ id, t: e.t, x: e.x }); }
      } else beruntun = 0;
    }
  }
  return { n, contoh };
}

// =============================================================
const mulai = performance.now();
console.log('== Pelatihan Isolation Forest anomali jaringan (FR-09) ==');

// Data latih: 3 seed × (klaster 4 hari + prototipe 2 hari)
const latih = [];
const cfgLatih = [
  { seed: SEED_LATIH, kolamIds: [1, 2, 3, 4], hari: 4, jam: 0 },
  { seed: SEED_LATIH + 1, kolamIds: [1, 2, 3, 4], hari: 3, jam: 7 },
  { seed: SEED_LATIH + 2, kolamIds: [1], hari: 2, jam: 13 },
];
for (const c of cfgLatih) {
  const d = dataNormal(c.seed, c.kolamIds, c.hari, c.jam);
  for (const b of d.baris) latih.push(b);
}
console.log(`Data latih normal: ${latih.length.toLocaleString('id-ID')} jendela 5 dtk (${NAMA_FITUR_ANOMALI.length} fitur)`);
console.log('Profil teramati (rata-rata jendela geser 30 dtk) → kalibrasi PROFIL di keamanan.js:');
for (const [k, p] of [...profilTeramati].sort()) {
  console.log(`  ${k.padEnd(26)} n=${String(p.n).padStart(7)} pps ${(p.pps / p.n).toFixed(3)} · kbps ${(p.kbps / p.n).toFixed(3)} · B/paket ${(p.byte / Math.max(1, p.paket)).toFixed(0)}`);
}

const model = latihIsolationForest(latih, { nPohon: N_POHON, ukuranSampel: PSI, rng: buatRng(SEED_LATIH, 'iforest') });
const mk = muatModel(model);
const skor = (x) => skorIsolationForest(mk, x);
console.log(`Model: ${model.nPohon} pohon, ψ = ${model.ukuranSampel}, tinggi maks ${model.tinggiMaks}, c(ψ) = ${model.cPsi.toFixed(3)}`);

// Validasi normal (seed tak terlihat): klaster 2 hari + prototipe 1 hari
const val = [
  dataNormal(SEED_LATIH + 101, [1, 2, 3, 4], 2, 3),
  dataNormal(SEED_LATIH + 102, [1], 1, 18),
];
const skorNormal = [];
let fpJendela = 0;
let jamValidasi = 0;
const perPerangkatVal = new Map();
val.forEach((d, i) => {
  for (const b of d.baris) { const s = skor(b); skorNormal.push(s); if (s >= AMBANG) fpJendela++; }
  for (const [id, arr] of d.perPerangkat) perPerangkatVal.set(`${i}:${id}`, arr);
});
jamValidasi = 2 * 24 + 1 * 24;
const palsu = hitungIsolasiPalsu(perPerangkatVal, skor, AMBANG);

// Ambang disarankan: skor debounce maksimum (min dua jendela beruntun) pada data normal validasi + margin
let maksDebounce = 0;
for (const arr of perPerangkatVal.values()) {
  let prev = null;
  for (const e of arr) {
    const s = skor(e.x);
    if (prev != null && e.t - prev.t <= DT) maksDebounce = Math.max(maksDebounce, Math.min(s, prev.s));
    prev = { t: e.t, s };
  }
}

// Validasi serangan
const ULANGAN = 12;
const perJenis = {};
const skorSerangan = [];
let nJendelaSerangan = 0;
let nJendelaTerdeteksi = 0;
let nRun = 0;
let nRunAi = 0;
let nRunGabungan = 0;
DAFTAR_JENIS_SERANGAN.forEach((meta, j) => {
  const runs = dataSerangan(meta.id, ULANGAN, 7000 + 100 * j);
  const skorJ = [];
  let terdeteksiJ = 0;
  const latAi = [];
  const latAturan = [];
  const latGab = [];
  for (const run of runs) {
    let beruntun = 0;
    let tAi = null;
    let tAturan = null;
    let prevT = null;
    for (const o of run.jendela) {
      const s = skor(o.fitur);
      if (prevT != null && o.t - prevT > DT) beruntun = 0;
      prevT = o.t;
      beruntun = s >= AMBANG ? beruntun + 1 : 0;
      if (tAi == null && beruntun >= DEBOUNCE) tAi = o.t;
      if (tAturan == null && o.aturan.length) tAturan = o.t;
      if (o.paketJahat > 0) {
        skorJ.push(s);
        skorSerangan.push(s);
        nJendelaSerangan++;
        if (s >= AMBANG) { terdeteksiJ++; nJendelaTerdeteksi++; }
      }
    }
    const lat = (tt) => (tt == null ? null : Math.max(0, tt - run.jahatMulaiT));
    const lA = lat(tAi);
    const lR = lat(tAturan);
    const lG = [lA, lR].filter((v) => v != null).reduce((a, b) => Math.min(a, b), Infinity);
    nRun++;
    if (lA != null && lA <= 30) { nRunAi++; latAi.push(lA); }
    if (lR != null && lR <= 30) latAturan.push(lR);
    if (Number.isFinite(lG) && lG <= 30) { nRunGabungan++; latGab.push(lG); }
  }
  const rata = (a) => (a.length ? r1(a.reduce((x, y) => x + y, 0) / a.length) : null);
  perJenis[meta.id] = {
    label: meta.label,
    ulangan: runs.length,
    jendelaBerbahaya: skorJ.length,
    deteksiJendelaPersen: skorJ.length ? r1((100 * terdeteksiJ) / skorJ.length) : null,
    skorMedian: r3(kuantil(skorJ, 0.5)),
    deteksiAiPersen: r1((100 * latAi.length) / runs.length),
    latensiAiDtk: rata(latAi),
    deteksiAturanPersen: r1((100 * latAturan.length) / runs.length),
    latensiAturanDtk: rata(latAturan),
    deteksiGabunganPersen: r1((100 * latGab.length) / runs.length),
    latensiGabunganDtk: rata(latGab),
  };
});

const auc = hitungAUC(skorSerangan, skorNormal);
const metrik = {
  ambang: AMBANG,
  debounceJendela: DEBOUNCE,
  nLatih: latih.length,
  nValidasiNormal: skorNormal.length,
  jamValidasiNormal: jamValidasi,
  nJendelaSerangan,
  ulanganPerJenis: ULANGAN,
  deteksiJendelaPersen: r1((100 * nJendelaTerdeteksi) / Math.max(1, nJendelaSerangan)),
  falsePositiveJendelaPersen: r3((100 * fpJendela) / Math.max(1, skorNormal.length)),
  isolasiPalsu: palsu.n,
  isolasiPalsuPer48Jam: r3((palsu.n * 48) / jamValidasi),
  deteksiSeranganAiPersen: r1((100 * nRunAi) / Math.max(1, nRun)),
  deteksiSeranganGabunganPersen: r1((100 * nRunGabungan) / Math.max(1, nRun)),
  auc: r3(auc),
  skorNormal: { p50: r3(kuantil(skorNormal, 0.5)), p99: r3(kuantil(skorNormal, 0.99)), p999: r3(kuantil(skorNormal, 0.999)), maks: r3(kuantil(skorNormal, 1)), maksDebounce: r3(maksDebounce) },
  skorSerangan: { p10: r3(kuantil(skorSerangan, 0.1)), p50: r3(kuantil(skorSerangan, 0.5)) },
  perJenis,
};
const ambangDisarankan = Math.max(0.55, Math.ceil((maksDebounce + 0.02) * 100) / 100);

console.log('\n-- Validasi data normal (seed tak terlihat) --');
console.log(`  ${skorNormal.length.toLocaleString('id-ID')} jendela (${jamValidasi} jam perangkat-klaster), skor p50 ${metrik.skorNormal.p50} · p99 ${metrik.skorNormal.p99} · p99,9 ${metrik.skorNormal.p999} · maks ${metrik.skorNormal.maks}`);
console.log(`  false positive per jendela @${AMBANG}: ${metrik.falsePositiveJendelaPersen}% · isolasi palsu (${DEBOUNCE} jendela beruntun): ${palsu.n}`);
if (palsu.contoh.length) console.log('  contoh:', JSON.stringify(palsu.contoh));
console.log(`  skor debounce maks ${metrik.skorNormal.maksDebounce} → ambang disarankan ${ambangDisarankan}`);
console.log('\n-- Validasi serangan sintetis --');
for (const [id, m] of Object.entries(perJenis)) {
  console.log(`  ${id.padEnd(17)} jendela ${String(m.jendelaBerbahaya).padStart(4)} · deteksi/jendela ${String(m.deteksiJendelaPersen).padStart(5)}% · skor med ${m.skorMedian} · AI ≤30 dtk ${m.deteksiAiPersen}% (${m.latensiAiDtk ?? '–'} dtk) · aturan ${m.deteksiAturanPersen}% (${m.latensiAturanDtk ?? '–'} dtk) · gabungan ${m.deteksiGabunganPersen}% (${m.latensiGabunganDtk ?? '–'} dtk)`);
}
console.log(`  TOTAL deteksi per jendela berbahaya ${metrik.deteksiJendelaPersen}% · AUC ${metrik.auc} · serangan terdeteksi AI ${metrik.deteksiSeranganAiPersen}% · gabungan ${metrik.deteksiSeranganGabunganPersen}%`);

if (!HANYA_CEK) {
  const stat = medianMad(latih);
  const meta = {
    nama: 'Isolation Forest — anomali trafik LAN tambak',
    algoritma: 'Isolation Forest (Liu, Ting & Zhou, 2008) — murni JS',
    versi: '1.0.0',
    dilatih: 'ml/latih_anomali.mjs',
    seed: SEED_LATIH,
    nPohon: model.nPohon,
    ukuranSampel: model.ukuranSampel,
    tinggiMaks: model.tinggiMaks,
    nFitur: model.nFitur,
    cPsi: Math.round(model.cPsi * 1e6) / 1e6,
    fitur: NAMA_FITUR_ANOMALI,
    labelFitur: NAMA_FITUR_ANOMALI.map((f) => LABEL_FITUR_ANOMALI[f]),
    jendelaDtk: DT,
    ambangDisarankan,
    data: `Jendela 5 dtk NORMAL dari generator lalu lintas GerbangKeamanan (seed ${SEED_LATIH}..${SEED_LATIH + 2}; klaster & prototipe; internet putus, node offline/LWT, unit limbah aktif). Validasi: seed tak terlihat + 7 serangan sintetis × ${ULANGAN} ulangan.`,
    metrik,
    statistikFitur: stat,
  };
  const isi = `// =============================================================
// anomali.js — Model Isolation Forest anomali trafik jaringan (PRD FR-09)
// DIHASILKAN OTOMATIS oleh \`node ml/latih_anomali.mjs\` — JANGAN diedit manual.
// Pohon dikodekan pre-order: "f:v" = simpul (kiri bila x[f] < v), "n" = daun berisi n sampel latih.
// Skor: s(x) = 2^(−E[h(x)] / c(ψ)); s ≥ ambang selama ${DEBOUNCE} jendela → isolasi otomatis.
// =============================================================
export const MODEL_ANOMALI = {
${Object.entries(meta).map(([k, v]) => `  ${k}: ${JSON.stringify(v)},`).join('\n')}
  pohon: [
${model.pohon.map((p) => `    '${p}',`).join('\n')}
  ],
};
`;
  writeFileSync(BERKAS_MODEL, isi);
  console.log(`\nModel ditulis: ${BERKAS_MODEL} (${(isi.length / 1024).toFixed(1)} KB)`);
}
console.log(`Selesai dalam ${((performance.now() - mulai) / 1000).toFixed(1)} dtk.`);
