// =============================================================
// sensor.js — Akuisisi sensor node ESP32 & kalibrasi (PRD FR-01, FR-02, FR-07, Bab 6)
//  • Karakter perangkat keras tiap probe berbeda (slope/offset pH, gain TDS & DO) → wajib kalibrasi.
//  • Sequential Reading ON: TDS dimatikan (MOSFET) sebelum pH dibaca → pH bersih.
//    OFF: probe TDS & pH aktif bersamaan → ground loop → offset +0,3…0,6 pH berderau.
//  • Gangguan suntikan skenario: NULL (nilai null), EKSTREM (di luar rentang fisik),
//    DATAR (biofouling: respons beku, sinyal datar & drift pelan).
//  • Kalibrasi tersimpan per kolam (calibration.json): pH m,c (pH = m·V + c); TDS k; DO gain/offset.
// Derau memakai rng ber-seed milik engine (tanpa Math.random).
// =============================================================
import { gauss } from './acak.js';
import {
  PH_V_NETRAL, PH_SLOPE_PABRIK, KALIBRASI_PH_PABRIK, faktorNernst, regresiLinear,
  teganganDariPpm, ppmDariTegangan, kompensasiSuhuTds,
} from './kimia.js';

export const BUFFER_PH = [4.01, 6.86, 9.18]; // (PRD Bab 6)
export const STANDAR_TDS = [342, 500]; // (PRD Bab 6)
export const DO_MV_PER_MGL = 4.6; // (asumsi) keluaran probe DO galvanik ±4,6 mV per mg/L

/** Karakter fisik probe (tersembunyi) — beda tiap kolam. */
export function buatPerangkatKeras(rng) {
  return {
    ph: { slope: PH_SLOPE_PABRIK * (1 + 0.04 * gauss(rng)), offsetV: 0.028 * gauss(rng), driftV: 0, driftVPerHari: 0.0035 * (0.7 + 0.6 * rng()) },
    tds: { gain: 1 + 0.07 * gauss(rng) },
    do: { gain: 1 + 0.09 * gauss(rng), offset: 0.08 * gauss(rng) },
    suhu: { offset: 0.12 * gauss(rng) },
    level: { offsetCm: 0.4 * gauss(rng) },
    groundLoopPh: 0.3 + 0.3 * rng(), // besarnya offset bila Sequential Reading dimatikan
  };
}

/** Tegangan keluaran modul pH-4502C (V) pada pH & suhu tertentu. */
export function teganganPh(hw, ph, suhu) {
  return PH_V_NETRAL - hw.ph.slope * faktorNernst(suhu) * (ph - 7) + hw.ph.offsetV + hw.ph.driftV;
}

/** Tegangan mentah probe TDS (sebelum kompensasi suhu). */
export function teganganTds(hw, tdsPpm, suhu) {
  return teganganDariPpm(Math.max(0, tdsPpm)) * (1 + 0.02 * (suhu - 25)) * hw.tds.gain;
}

/** DO mentah (mg/L) dari probe sebelum kalibrasi. */
export function doMentah(hw, doSebenarnya) {
  return doSebenarnya * hw.do.gain + hw.do.offset;
}

/** Kalibrasi saat instalasi (3-point sempurna pada 25 °C) — titik awal demo. */
export function kalibrasiInstalasi(hw, suhu = 25) {
  const titik = BUFFER_PH.map((ph) => ({ x: teganganPh(hw, ph, suhu), y: ph }));
  const { m, c, r2 } = regresiLinear(titik);
  const v = teganganTds(hw, 500, 25);
  const k = 500 / Math.max(1, ppmDariTegangan(kompensasiSuhuTds(v, 25)));
  return {
    ph: { m, c, r2, titik: titik.map((p) => ({ v: p.x, ph: p.y })), t: null, sumber: 'instalasi', galat: 0 },
    tds: { k, standar: 500, t: null, sumber: 'instalasi' },
    do: { gain: 1 / hw.do.gain, offset: -hw.do.offset / hw.do.gain, t: null, sumber: 'instalasi', titik: 2 },
  };
}

export function kalibrasiPabrik() {
  return {
    ph: { m: KALIBRASI_PH_PABRIK.m, c: KALIBRASI_PH_PABRIK.c, r2: 1, titik: [], t: null, sumber: 'pabrik', galat: null },
    tds: { k: 1, standar: null, t: null, sumber: 'pabrik' },
    do: { gain: 1, offset: 0, t: null, sumber: 'pabrik', titik: 0 },
  };
}

const r = (x, n) => Math.round(x * 10 ** n) / 10 ** n;

/**
 * Baca semua sensor satu kolam (dipanggil tiap siklus publish 30 dtk).
 * @param {object} k kolam
 * @param {{rng:Function, sequential:boolean, adaDo:boolean}} o
 */
export function bacaSensor(k, o) {
  const a = k.air;
  const hw = k.hw;
  const kal = k.kalibrasi;
  const f = k.sensorFault;
  const rng = o.rng;
  const u = k.ukur;
  // Suhu (DS18B20)
  const suhuUkur = a.suhu + hw.suhu.offset + 0.04 * gauss(rng);
  // pH
  let ph;
  if (f.ph === 'NULL') ph = null;
  else if (f.ph === 'EKSTREM') ph = 15.2 + 0.1 * gauss(rng);
  else {
    let v;
    if (f.ph === 'DATAR') {
      // Membran berlumut: respons sangat lambat & hampir tanpa derau
      const vSejati = teganganPh(hw, a.ph, a.suhu);
      k._vDatar = k._vDatar == null ? vSejati : k._vDatar + (vSejati - k._vDatar) * (1 - Math.exp(-30 / (48 * 3600)));
      v = k._vDatar + 0.00005 * gauss(rng);
    } else {
      k._vDatar = null;
      v = teganganPh(hw, a.ph, a.suhu) + 0.0014 * gauss(rng);
    }
    if (!o.sequential) {
      // Ground loop: arus probe TDS mengalir lewat elektroda referensi pH
      k._gl = (k._gl ?? hw.groundLoopPh) * 0.9 + 0.1 * (hw.groundLoopPh + 0.08 * gauss(rng));
      v -= (k._gl + 0.06 * gauss(rng)) * hw.ph.slope;
    }
    u.vPh = r(v, 4);
    ph = kal.ph.m * v + kal.ph.c;
  }
  // TDS
  let tds;
  if (f.tds === 'NULL') tds = null;
  else if (f.tds === 'EKSTREM') tds = 9999;
  else {
    const vRaw = teganganTds(hw, a.tds, a.suhu) * (1 + 0.006 * gauss(rng)) * (o.sequential ? 1 : 1 + 0.03 * gauss(rng));
    u.vTds = r(vRaw, 4);
    tds = ppmDariTegangan(kompensasiSuhuTds(vRaw, suhuUkur)) * kal.tds.k;
  }
  // DO (hanya pasca-hibah)
  let dox = null;
  if (o.adaDo) {
    if (f.do === 'NULL') dox = null;
    else if (f.do === 'EKSTREM') dox = 25;
    else {
      const mentah = doMentah(hw, a.do) + 0.05 * gauss(rng);
      u.vDo = r(Math.max(0, mentah) * DO_MV_PER_MGL, 1);
      dox = Math.max(0, mentah * kal.do.gain + kal.do.offset);
    }
  }
  // Level (JSN-SR04T)
  const levelSejati = (a.volumeL / (k.geom.luasM2 * 1000)) * 100;
  let level = f.level === 'NULL' ? null : f.level === 'EKSTREM' ? 450 : levelSejati + hw.level.offsetCm + 0.3 * gauss(rng);
  if (f.suhu === 'NULL') u.suhu = null;
  else u.suhu = f.suhu === 'EKSTREM' ? 85 : r(suhuUkur, 2);
  u.ph = ph == null ? null : r(ph, 3);
  u.tds = tds == null ? null : r(tds, 1);
  u.do = dox == null ? null : r(dox, 2);
  u.levelCm = level == null ? null : r(level, 1);
}

/** Drift pelan elektroda pH (penuaan/biofilm) — dipanggil tiap langkah. */
export function majukanDrift(k, dt) {
  const hw = k.hw;
  const laju = k.sensorFault.ph === 'DATAR' ? 4 : 1;
  hw.ph.driftV += (hw.ph.driftVPerHari * laju * dt) / 86400;
}

/**
 * Bacaan larutan standar untuk wizard Guided Calibration (FR-07).
 * @param {'ph'|'tds'|'do'} jenis
 * @param {number} nilai nilai standar (pH buffer / ppm / DO mg/L; DO 'udara' = 100% saturasi)
 */
export function bacaStandar(k, jenis, nilai, suhu, rng) {
  const hw = k.hw;
  if (jenis === 'ph') {
    const v = teganganPh(hw, nilai, suhu) + 0.0008 * gauss(rng);
    const phSaatIni = k.kalibrasi.ph.m * v + k.kalibrasi.ph.c;
    return { jenis, standar: nilai, suhu, tegangan: r(v, 4), phTerbaca: r(phSaatIni, 3) };
  }
  if (jenis === 'tds') {
    const vRaw = teganganTds(hw, nilai, suhu) * (1 + 0.002 * gauss(rng));
    const vComp = kompensasiSuhuTds(vRaw, suhu);
    const ppmMentah = ppmDariTegangan(vComp);
    return { jenis, standar: nilai, suhu, teganganRaw: r(vRaw, 4), teganganComp: r(vComp, 4), ppmMentah: r(ppmMentah, 1), ppmTerbaca: r(ppmMentah * k.kalibrasi.tds.k, 1), kSaatIni: k.kalibrasi.tds.k };
  }
  if (jenis === 'do') {
    const mentah = Math.max(0, doMentah(hw, nilai) + 0.02 * gauss(rng));
    return { jenis, standar: nilai, suhu, doMentah: r(mentah, 3), doTerbaca: r(mentah * k.kalibrasi.do.gain + k.kalibrasi.do.offset, 2), mV: r(mentah * DO_MV_PER_MGL, 1) };
  }
  return null;
}

/** Hitung kalibrasi pH dari titik {v, ph} (regresi linear 2/3 titik). */
export function hitungKalibrasiPh(titik) {
  const { m, c, r2 } = regresiLinear(titik.map((p) => ({ x: p.v, y: p.ph })));
  let galat = 0;
  for (const p of titik) galat = Math.max(galat, Math.abs(m * p.v + c - p.ph));
  return { m, c, r2, galat };
}

/** Galat pH terukur vs sebenarnya pada kondisi kolam saat ini (tanpa derau) — validasi pasca-kalibrasi. */
export function galatPhSaatIni(k) {
  const v = teganganPh(k.hw, k.air.ph, k.air.suhu);
  return Math.abs(k.kalibrasi.ph.m * v + k.kalibrasi.ph.c - k.air.ph);
}

export { PH_SLOPE_PABRIK };
