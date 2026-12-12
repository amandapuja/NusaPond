// =============================================================
// evaluasi.js — Mesin Evaluasi AI Kualitas Air di MPU gateway (PRD FR-03, FR-04, FR-07)
// Berjalan tiap evaluasi (30 dtk simulasi) per kolam, memakai DATA TERUKUR sensor saja:
//  1. Validasi sensor kritis (null / di luar rentang fisik) → mode aman (porsi maks 50%)
//     memakai nilai valid terakhir.
//  2. Fitur model [ph, tds, suhu, ph_delta 30 mnt, jam, pakan_6j (beban pakan g/m³, bobot eksponensial τ 6 jam), do]
//     → prediksiRisiko (risiko.js) → porsi dinamis FR-04 (100% / 50% / 0%).
//  3. Prediksi pH +30 menit (regresi linear 30 menit terakhir).
//  4. Pola harian pH dipelajari (regresi harmonik berbobot eksponensial) untuk membedakan
//     fluktuasi siang–malam normal dengan pengasaman/kenaikan abnormal (anomali tren).
//  5. Deteksi data datar (biofouling): sisa regresi 60 menit < 0,005 pH.
//  6. hitungDosis: durasi tetesan proporsional menuju targetPh + feed-forward prediksi
//     (RECOVERY maks 4 dtk/siklus — PRD FR-03; TRIM semi-otomatis maks 1,5 dtk).
// Semua fungsi murni/deterministik (tanpa Math.random), state disimpan di objek memori per kolam.
// =============================================================
import { NAMA_FITUR, prediksiRisiko } from './risiko.js';
import { PORSI, AKTUATOR } from '../sim/konstanta.js';
import { regresiLinear } from '../sim/kimia.js';

export { NAMA_FITUR };

export const JENDELA_DELTA_DTK = 1800; // ph_delta & prediksi: 30 menit
export const JENDELA_DATAR_DTK = 3600; // deteksi data datar: 60 menit
export const JENDELA_PAKAN_DTK = 6 * 3600; // pakan_6j
export const TAU_RISIKO_DTK = 300; // penghalusan risiko untuk FSM
const BUFFER_MAKS_DTK = 3900;
const TAU_POLA_DTK = 36 * 3600; // memori regresi harmonik pola harian (asumsi)
const TAU_RATA_DTK = 6 * 3600; // EWMA rata-rata harian ter-deseasonalisasi (asumsi)
const SAMPEL_POLA_MIN = 1440; // ≥ 12 jam data (30 dtk) sebelum pola hasil belajar dipakai
const OMEGA = (2 * Math.PI) / 24; // rad per jam
export const AMBANG_ANOMALI_PH = 0.15; // simpangan Δ30 mnt dari pola harian (asumsi)
export const AMBANG_DATAR = 0.005; // simpangan pH (PRD §9 / SPEC §5 fault DATAR)

/** Rentang fisik sensor (sama dengan fault detection FR-12). */
export const RENTANG_FISIK = { ph: [0, 14], tds: [0, 3000], suhu: [0, 45], do: [0, 20] };

/** Pola harian awal (prior) sebelum cukup data: amplitudo ±0,2 pH, puncak ±15.00 (asumsi). */
export const POLA_PRIOR = { amplitudo: 0.2, jamPuncak: 15 };

const aman = (x, d = 0) => (Number.isFinite(x) ? x : d);
const bulat = (x, n = 3) => Math.round(aman(x) * 10 ** n) / 10 ** n;

/** Memori AI per kolam (disimpan engine di kolam.memAi). */
export function buatMemoriAi() {
  return {
    buf: [], // [{t, ph}] pH valid tiap evaluasi (≤ 65 menit)
    harm: { s: new Array(9).fill(0), b: [0, 0, 0], n: 0, t: null }, // regresi harmonik EW
    rata: null, // EWMA pH ter-deseasonalisasi (estimasi rata-rata harian)
    tRata: null,
    nilaiValid: { ph: null, tds: null, suhu: null, do: null, t: null }, // nilai valid terakhir (mode aman)
  };
}

/** Apakah nilai sensor `jenis` valid (bukan null & di dalam rentang fisik)? */
export function sensorValid(jenis, nilai) {
  if (nilai === null || nilai === undefined || typeof nilai !== 'number' || !Number.isFinite(nilai)) return false;
  const r = RENTANG_FISIK[jenis];
  return r ? nilai >= r[0] && nilai <= r[1] : true;
}

// ---------- Pola harian (regresi harmonik berbobot eksponensial) ----------
function harmonikX(jam) {
  return [1, Math.sin(OMEGA * jam), Math.cos(OMEGA * jam)];
}

function selesaikan3(s, b) {
  // Eliminasi Gauss 3×3 sederhana; null bila singular.
  const m = [
    [s[0], s[1], s[2], b[0]],
    [s[3], s[4], s[5], b[1]],
    [s[6], s[7], s[8], b[2]],
  ];
  for (let i = 0; i < 3; i++) {
    let p = i;
    for (let r = i + 1; r < 3; r++) if (Math.abs(m[r][i]) > Math.abs(m[p][i])) p = r;
    if (Math.abs(m[p][i]) < 1e-9) return null;
    if (p !== i) [m[p], m[i]] = [m[i], m[p]];
    for (let r = i + 1; r < 3; r++) {
      const f = m[r][i] / m[i][i];
      for (let c = i; c < 4; c++) m[r][c] -= f * m[i][c];
    }
  }
  const x = [0, 0, 0];
  for (let i = 2; i >= 0; i--) {
    let v = m[i][3];
    for (let c = i + 1; c < 3; c++) v -= m[i][c] * x[c];
    x[i] = v / m[i][i];
  }
  return x.every(Number.isFinite) ? x : null;
}

/** Pola harian pH yang dipakai AI: {rata, s1, c1, amplitudo, jamPuncak, bobotBelajar, nilai(jam)}. */
export function polaHarian(mem) {
  const p0 = POLA_PRIOR;
  const sPrior = p0.amplitudo * Math.sin(OMEGA * p0.jamPuncak);
  const cPrior = p0.amplitudo * Math.cos(OMEGA * p0.jamPuncak);
  let s1 = sPrior;
  let c1 = cPrior;
  let w = 0;
  const h = mem.harm;
  if (h.n > SAMPEL_POLA_MIN) {
    const th = selesaikan3(h.s, h.b);
    if (th) {
      w = Math.min(1, (h.n - SAMPEL_POLA_MIN) / SAMPEL_POLA_MIN);
      // amplitudo hasil belajar dibatasi agar lonjakan sesaat (hujan/bloom) tidak merusak pola
      const amp = Math.hypot(th[1], th[2]);
      const skala = amp > 0.6 ? 0.6 / amp : 1;
      s1 = w * th[1] * skala + (1 - w) * sPrior;
      c1 = w * th[2] * skala + (1 - w) * cPrior;
    }
  }
  const amplitudo = Math.hypot(s1, c1);
  let jamPuncak = (Math.atan2(s1, c1) / OMEGA) % 24;
  if (jamPuncak < 0) jamPuncak += 24;
  return {
    s1, c1, amplitudo, jamPuncak, bobotBelajar: w,
    nilai: (jam) => s1 * Math.sin(OMEGA * jam) + c1 * Math.cos(OMEGA * jam),
  };
}

function perbaruiHarmonik(mem, t, jam, ph) {
  const h = mem.harm;
  const lambda = h.t == null ? 1 : Math.exp(-Math.max(0, t - h.t) / TAU_POLA_DTK);
  const x = harmonikX(jam);
  for (let i = 0; i < 3; i++) {
    h.b[i] = lambda * h.b[i] + x[i] * ph;
    for (let j = 0; j < 3; j++) h.s[i * 3 + j] = lambda * h.s[i * 3 + j] + x[i] * x[j];
  }
  h.n = lambda * h.n + 1;
  h.t = t;
}

/**
 * Catat pembacaan sensor terbaru ke memori (dipanggil tiap evaluasi sebelum evaluasiKolam).
 * @returns {{valid:Record<string,boolean>, tidakValid:string[]}}
 */
export function perbaruiMemori(mem, t, jam, ukur, adaDo) {
  const valid = {
    ph: sensorValid('ph', ukur.ph),
    tds: sensorValid('tds', ukur.tds),
    suhu: sensorValid('suhu', ukur.suhu),
    do: adaDo ? sensorValid('do', ukur.do) : true,
  };
  const nv = mem.nilaiValid;
  if (valid.ph) nv.ph = ukur.ph;
  if (valid.tds) nv.tds = ukur.tds;
  if (valid.suhu) nv.suhu = ukur.suhu;
  if (adaDo && valid.do) nv.do = ukur.do;
  if (valid.ph && valid.tds && valid.suhu && valid.do) nv.t = t;
  if (valid.ph) {
    mem.buf.push({ t, ph: ukur.ph });
    while (mem.buf.length && mem.buf[0].t < t - BUFFER_MAKS_DTK) mem.buf.shift();
    perbaruiHarmonik(mem, t, jam, ukur.ph);
    const pola = polaHarian(mem);
    const des = ukur.ph - pola.nilai(jam);
    if (mem.rata == null) mem.rata = des;
    else mem.rata += (des - mem.rata) * (1 - Math.exp(-Math.max(0, t - mem.tRata) / TAU_RATA_DTK));
    mem.tRata = t;
  }
  const tidakValid = Object.keys(valid).filter((k) => !valid[k]);
  return { valid, tidakValid };
}

// ---------- Komponen fitur ----------
/** Rata-rata pH buffer pada [t0 − lebar, t0 + lebar]. */
function rataSekitar(buf, t0, lebar = 45) {
  let s = 0;
  let n = 0;
  for (let i = buf.length - 1; i >= 0; i--) {
    const e = buf[i];
    if (e.t < t0 - lebar) break;
    if (e.t <= t0 + lebar) { s += e.ph; n++; }
  }
  return n ? s / n : null;
}

/** ph_delta: perubahan pH 30 menit terakhir (rata-rata 3 sampel di tiap ujung untuk meredam derau). */
export function phDelta30(mem, t) {
  const buf = mem.buf;
  if (buf.length < 4 || buf[0].t > t - JENDELA_DELTA_DTK + 60) return 0;
  const kini = rataSekitar(buf, t, 45);
  const lalu = rataSekitar(buf, t - JENDELA_DELTA_DTK, 45);
  return kini == null || lalu == null ? 0 : kini - lalu;
}

/** Prediksi pH +30 menit: regresi linear 30 menit terakhir → {phPred, slopePerJam, phFit, n}. */
export function prediksiPh30(mem, t) {
  const titik = [];
  for (let i = mem.buf.length - 1; i >= 0; i--) {
    const e = mem.buf[i];
    if (e.t < t - JENDELA_DELTA_DTK) break;
    titik.push({ x: (e.t - t) / 3600, y: e.ph });
  }
  if (titik.length < 6) {
    const ph = mem.buf.length ? mem.buf[mem.buf.length - 1].ph : null;
    return { phPred: ph, slopePerJam: 0, phFit: ph, n: titik.length };
  }
  const { m, c } = regresiLinear(titik);
  const slope = Math.max(-2, Math.min(2, aman(m))); // pH/jam, dibatasi agar derau tidak meledak
  return { phPred: c + slope * 0.5, slopePerJam: slope, phFit: c, n: titik.length };
}

/** Data datar (probe berlumut): sisa regresi 60 menit < 0,005 pH dengan ≥ 100 sampel. */
export function deteksiDatar(mem, t) {
  const titik = [];
  let tAwal = Infinity;
  for (let i = mem.buf.length - 1; i >= 0; i--) {
    const e = mem.buf[i];
    if (e.t < t - JENDELA_DATAR_DTK) break;
    titik.push({ x: (e.t - t) / 3600, y: e.ph });
    tAwal = e.t;
  }
  if (titik.length < 100 || t - tAwal < JENDELA_DATAR_DTK - 300) return { datar: false, sisaStd: null };
  const { m, c } = regresiLinear(titik);
  let ss = 0;
  for (const p of titik) ss += (p.y - (m * p.x + c)) ** 2;
  const sisaStd = Math.sqrt(ss / titik.length);
  return { datar: sisaStd < AMBANG_DATAR, sisaStd };
}

/** Pakan yang dijatuhkan servo 6 jam terakhir (% biomassa) dari log servo [{t, kg}]. */
/**
 * Beban pakan "6 jam" (gram pakan per m³ air kolam): jumlah pakan dari log servo berbobot
 * eksponensial exp(−Δt / 6 jam). Pada pemberian rutin nilainya sama dengan total 6 jam terakhir,
 * tetapi overfeeding tidak "hilang" mendadak setelah 6 jam — sisa pakan & TAN-nya memang masih ada.
 * Satuan per volume (bukan % biomassa) karena produksi TAN sebanding massa pakan per volume air.
 */
export function pakan6Jam(logPakan, t, volumeM3) {
  let kg = 0;
  for (let i = logPakan.length - 1; i >= 0; i--) {
    const e = logPakan[i];
    if (e.t < t - 6 * JENDELA_PAKAN_DTK) break;
    if (e.t <= t) kg += e.kg * Math.exp(-(t - e.t) / JENDELA_PAKAN_DTK);
  }
  return volumeM3 > 0 ? (1000 * kg) / volumeM3 : 0;
}

/** Klasifikasi tren pH terhadap pola harian: 'POLA_HARIAN' | 'TURUN_ABNORMAL' | 'NAIK_ABNORMAL'. */
export function klasifikasiTren(phDelta, ekspektasiDelta) {
  const s = phDelta - ekspektasiDelta;
  if (s < -AMBANG_ANOMALI_PH) return 'TURUN_ABNORMAL';
  if (s > AMBANG_ANOMALI_PH) return 'NAIK_ABNORMAL';
  return 'POLA_HARIAN';
}

/**
 * Porsi dinamis PRD FR-04 (+ DO bila sensor terpasang, + mode aman sensor).
 * @returns {{porsi:{kode,faktor,label}, alasan:string}}
 */
export function tentukanPorsi({ risiko, suhu, doUkur = null, ambang, adaDo = false, modeAman = false }) {
  const A = ambang;
  if (risiko >= A.RISIKO_LOCK) return { porsi: PORSI.KUNCI, alasan: `Risiko NH₃ ${fmt2(risiko)} ≥ ${fmt2(A.RISIKO_LOCK)}` };
  if (adaDo && doUkur != null && doUkur < A.DO_KRITIS) return { porsi: PORSI.KUNCI, alasan: `DO ${fmt1(doUkur)} mg/L < kritis ${fmt1(A.DO_KRITIS)}` };
  if (risiko >= A.RISIKO_KURANG) return { porsi: PORSI.KURANG, alasan: `Risiko NH₃ sedang ${fmt2(risiko)}` };
  if (suhu < A.SUHU_DINGIN) return { porsi: PORSI.KURANG, alasan: `Suhu ${fmt1(suhu)} °C < ${A.SUHU_DINGIN} °C` };
  if (adaDo && doUkur != null && doUkur < A.DO_WASPADA) return { porsi: PORSI.KURANG, alasan: `DO ${fmt1(doUkur)} mg/L < waspada ${fmt1(A.DO_WASPADA)}` };
  if (modeAman) return { porsi: PORSI.KURANG, alasan: 'Mode aman sensor (data tidak valid/datar)' };
  return { porsi: PORSI.PENUH, alasan: 'Air optimal' };
}

const FMT1 = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const FMT2 = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
function fmt1(x) { return FMT1.format(aman(x)); }
function fmt2(x) { return FMT2.format(aman(x)); }

/** Susun vektor fitur sesuai NAMA_FITUR (DO = NaN bila sensor DO belum terpasang). */
export function hitungFitur({ ph, tds, suhu, phDelta, jam, pakan6j, doUkur = null, adaDo = false }) {
  return [
    bulat(ph, 3), bulat(tds, 1), bulat(suhu, 2), bulat(phDelta, 3), bulat(jam, 3), bulat(pakan6j, 3),
    adaDo && Number.isFinite(doUkur) ? bulat(doUkur, 2) : NaN,
  ];
}

/**
 * Evaluasi AI satu kolam. Panggil perbaruiMemori() lebih dulu pada t yang sama.
 * @param {object} kolam objek kolam engine (dibaca: ukur, profil.ambang, biota.biomassaKg, logPakan)
 * @param {object} mem memori AI kolam
 * @param {{t:number, jam:number, adaDo:boolean, tidakValid:string[], datarSensor?:boolean}} o
 * @returns ai objek publik kolam.ai
 */
export function evaluasiKolam(kolam, mem, o) {
  const { t, jam, adaDo } = o;
  const A = kolam.profil.ambang;
  const nv = mem.nilaiValid;
  const u = kolam.ukur;
  // Nilai efektif: terukur bila valid, selain itu nilai valid terakhir (mode aman)
  const ph = sensorValid('ph', u.ph) ? u.ph : aman(nv.ph, A.PH_TARGET_DEFAULT);
  const tds = sensorValid('tds', u.tds) ? u.tds : aman(nv.tds, 400);
  const suhu = sensorValid('suhu', u.suhu) ? u.suhu : aman(nv.suhu, 28);
  const doUkur = adaDo ? (sensorValid('do', u.do) ? u.do : (Number.isFinite(nv.do) ? nv.do : null)) : null;
  const dataTidakValid = o.tidakValid.length > 0;

  const phDelta = phDelta30(mem, t);
  const pakan6j = pakan6Jam(kolam.logPakan || [], t, (kolam.geom?.V0 ?? 25000) / 1000);
  const fitur = hitungFitur({ ph, tds, suhu, phDelta, jam, pakan6j, doUkur, adaDo });
  // o.prediksi: pengganti model (hanya skrip ml/ — mis. oracle saat membangkitkan dataset)
  let risikoMentah = aman((o.prediksi || prediksiRisiko)(fitur, kolam), 0);
  risikoMentah = Math.min(1, Math.max(0, risikoMentah));
  // Penghalusan EWMA (τ 5 mnt) agar keputusan FSM tidak berkedip karena derau sensor
  const dtR = mem.tRisiko != null ? t - mem.tRisiko : null;
  if (dtR == null || dtR <= 0 || dtR > 900 || mem.risikoHalus == null) mem.risikoHalus = risikoMentah;
  else mem.risikoHalus += (1 - Math.exp(-dtR / TAU_RISIKO_DTK)) * (risikoMentah - mem.risikoHalus);
  mem.tRisiko = t;
  const risiko = mem.risikoHalus;

  const pred = prediksiPh30(mem, t);
  const pola = polaHarian(mem);
  const ekspektasiDelta = pola.nilai(jam) - pola.nilai(jam - 0.5);
  const anomali = klasifikasiTren(phDelta, ekspektasiDelta);
  const datar = deteksiDatar(mem, t);
  const dataDatar = datar.datar;
  const modeAman = dataTidakValid || dataDatar;
  const { porsi, alasan } = tentukanPorsi({ risiko, suhu, doUkur, ambang: A, adaDo, modeAman });

  return {
    risiko: bulat(risiko, 3),
    risikoMentah: bulat(risikoMentah, 3),
    porsi,
    alasanPorsi: alasan,
    phPred: bulat(aman(pred.phPred, ph), 3),
    phTrenPerJam: bulat(pred.slopePerJam, 3),
    phDelta: bulat(phDelta, 3),
    anomali,
    ekspektasiDelta: bulat(ekspektasiDelta, 3),
    phRataHarian: bulat(aman(mem.rata, ph), 3),
    polaHarian: { amplitudo: bulat(pola.amplitudo, 3), jamPuncak: bulat(pola.jamPuncak, 2), bobotBelajar: bulat(pola.bobotBelajar, 2) },
    dataDatar,
    sisaStdPh: datar.sisaStd == null ? null : bulat(datar.sisaStd, 4),
    dataTidakValid,
    sensorTidakValid: [...o.tidakValid],
    modeAman,
    nilaiEfektif: { ph: bulat(ph, 3), tds: bulat(tds, 1), suhu: bulat(suhu, 2), do: doUkur == null ? null : bulat(doUkur, 2) },
    fitur,
    t,
  };
}

/**
 * Durasi tetesan dosing pump (PRD FR-03): proporsional selisih ke target dengan feed-forward
 * prediksi 30 menit, dikali 0,8 agar tidak overshoot.
 * @param {{ph:number, phPred?:number, target:number, mode?:'RECOVERY'|'TRIM', gainPhPerDtk?:number, toleransi?:number}} p
 * @returns {{arah:'UP'|'DOWN'|null, durasiDtk:number, target:number, acuan:number, selisih:number, mode:string, maksDtk:number}}
 */
export function hitungDosis({ ph, phPred = null, target, mode = 'RECOVERY', gainPhPerDtk = AKTUATOR.DOSING_GAIN_PH_PER_DTK, toleransi = 0.02 }) {
  const maks = mode === 'TRIM' ? AKTUATOR.DOSING_TRIM_MAKS_DTK : AKTUATOR.DOSING_MAKS_DTK;
  const p = aman(ph, target);
  const pr = Number.isFinite(phPred) ? phPred : p;
  // Feed-forward: separuh perubahan yang diprediksi 30 menit ke depan ikut diperhitungkan
  const acuan = p + 0.5 * (pr - p);
  const selisih = target - acuan;
  const gain = Math.max(1e-3, aman(gainPhPerDtk, AKTUATOR.DOSING_GAIN_PH_PER_DTK));
  if (Math.abs(selisih) < toleransi) {
    return { arah: null, durasiDtk: 0, target, acuan: bulat(acuan), selisih: bulat(selisih), mode, maksDtk: maks };
  }
  const durasi = Math.min(maks, Math.max(0.3, (Math.abs(selisih) / gain) * 0.8));
  return {
    arah: selisih > 0 ? 'UP' : 'DOWN',
    durasiDtk: Math.round(durasi * 10) / 10,
    target,
    acuan: bulat(acuan),
    selisih: bulat(selisih),
    mode,
    maksDtk: maks,
  };
}
