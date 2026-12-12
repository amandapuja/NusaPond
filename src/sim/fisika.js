// =============================================================
// fisika.js — "Kebenaran" fisik air & biota satu kolam (tersembunyi dari sistem)
// Dipakai engine untuk kolam terkendali maupun kembaran konvensional.
// Model ringkas (semua koefisien di FISIKA, konstanta.js = asumsi simulasi):
//  • Suhu: relaksasi orde-1 ke suhu udara + radiasi matahari − evaporasi; hujan mendinginkan.
//  • DO: fotosintesis (cahaya × alga) − respirasi (biota, kolom air, lumpur, sisa pakan)
//        + KLa(aerator) × (DO jenuh − DO).                                        (FR-01, FR-06)
//  • pH: sistem karbonat — DIC berubah oleh respirasi/fotosintesis & pertukaran CO2
//        (aerasi melepas CO2), alkalinitas oleh dosing pH-Up/Down & hujan; pH = f(DIC, alk, T).
//  • TAN dari pakan dicerna + sisa pakan & lumpur terurai, diserap nitrifikasi/bioflok
//        (Michaelis–Menten); NH3 bebas = TAN × fraksi Emerson (kimia.js).          (FR-04)
//  • TDS = mineral dasar + zat terlarut organik (lindi) + ion amonium.
//  • Lumpur digiring arus aerasi ke titik tengah dasar cekung (lumpurTengahPersen). (FR-06)
//  • Biota: nafsu makan turun saat dingin/DO rendah/NH3 tinggi/pH ekstrem; sisa pakan tenggelam;
//        mortalitas hazard (alami + NH3 + DO + pH).
// Semua fungsi deterministik (tanpa acak).
// =============================================================
import { FISIKA, AIR_INLET, bobotMenurutDoc, rasioPakanMenurutBobot } from './konstanta.js';
import {
  doJenuh, fraksiNH3, fraksiKarbonat, phDariKarbonat, dicDariPh, co2Jenuh, salinitasDariTds,
} from './kimia.js';

const F = FISIKA;
const batas = (x, a, b) => (x < a ? a : x > b ? b : x);

/** Air awal kolam dengan sistem karbonat konsisten. */
export function buatAir(geom, phAwal, suhuAwal = 28) {
  const alk = F.ALK_AWAL_MEQ;
  const dic = dicDariPh(phAwal, alk, suhuAwal);
  const air = {
    ph: phAwal, suhu: suhuAwal, do: 6, tan: 0.15, lumpurKg: 0.3, lumpurTengahPersen: 70,
    volumeL: geom.V0, tdsDasar: 330, alk, dic, co2: 0, lindi: 45, alga: 1, pakanSisaKg: 0, tds: 0,
    dosisTertunda: 0, // meq/L alkalinitas dosing yang belum tercampur (homogenisasi)
  };
  air.tds = tdsDari(air);
  air.co2 = dic * fraksiKarbonat(phAwal, suhuAwal).a0;
  return air;
}

export function tdsDari(air) {
  return air.tdsDasar + air.lindi + F.TDS_PER_TAN * air.tan;
}

// ---------- Neraca volume ----------
const POOL_KONSENTRASI = ['tdsDasar', 'lindi', 'tan', 'alk', 'dic'];

/** Tambah air (inlet / hujan) dengan pencampuran sempurna. */
export function tambahAir(air, liter, komposisi) {
  if (!(liter > 0)) return;
  const V = air.volumeL;
  const Vb = V + liter;
  const c = komposisi;
  air.tdsDasar = (air.tdsDasar * V + c.tds * liter) / Vb;
  air.lindi = (air.lindi * V) / Vb;
  air.tan = (air.tan * V) / Vb;
  air.alk = (air.alk * V + c.alk * liter) / Vb;
  air.dic = (air.dic * V + c.dic * liter) / Vb;
  air.suhu = (air.suhu * V + c.suhu * liter) / Vb;
  air.do = (air.do * V + c.do * liter) / Vb;
  air.volumeL = Vb;
}

/** Air sumber (tandon/inlet) sesuai AIR_INLET, karbonatnya dihitung dari pH sumber. */
export function komposisiInlet() {
  const alk = 1.8;
  return { tds: AIR_INLET.tds, alk, dic: dicDariPh(AIR_INLET.ph, alk, AIR_INLET.suhu), suhu: AIR_INLET.suhu, do: AIR_INLET.do };
}

/** Komposisi air hujan (lunak, sedikit asam, jenuh CO2 udara). */
export function komposisiHujan(suhuUdara) {
  const s = suhuUdara - 3;
  return { tds: 8, alk: 0.02, dic: co2Jenuh(s) * 1.2, suhu: s, do: doJenuh(s) };
}

/**
 * Keluarkan air dari dasar (drain / sifon). Lumpur & sisa pakan keluar sebanding konsentrasi
 * di titik tengah dasar cekung (fraksi tengah terangkat 1 − exp(−liter / FISIKA.L_SEDOT_TENGAH)).
 * @returns {{liter:number, padatanKg:number}}
 */
export function keluarkanAir(air, liter) {
  const l = Math.min(Math.max(0, liter), air.volumeL * 0.5);
  if (!(l > 0)) return { liter: 0, padatanKg: 0 };
  const tengah = air.lumpurTengahPersen / 100;
  // Endapan yang sudah terkumpul di titik drain tengah tersedot paling dulu (sedotan awal paling pekat):
  // fraksi terangkat = 1 − exp(−liter / L_SEDOT_TENGAH). Lumpur di luar tengah ikut terbawa sebanding volume.
  const angkat = 1 - Math.exp(-l / F.L_SEDOT_TENGAH);
  const luarFraksi = Math.min(1, l / air.volumeL);
  const lumpurKeluar = air.lumpurKg * (tengah * angkat + (1 - tengah) * luarFraksi);
  const tengahSisa = Math.max(tengah, F.SISA_PAKAN_TENGAH_FRAKSI); // pelet menggelinding ke dasar cekung
  const sisaKeluar = air.pakanSisaKg * (tengahSisa * angkat + (1 - tengahSisa) * luarFraksi);
  air.lumpurKg -= lumpurKeluar;
  air.pakanSisaKg -= sisaKeluar;
  // Porsi tengah ikut turun karena endapan tengah terambil
  const totalSebelum = air.lumpurKg + lumpurKeluar;
  if (totalSebelum > 1e-6) {
    const tengahKg = Math.max(0, totalSebelum * tengah - lumpurKeluar);
    air.lumpurTengahPersen = batas((100 * tengahKg) / Math.max(1e-6, air.lumpurKg), 0, 100);
  }
  air.volumeL -= l;
  return { liter: l, padatanKg: lumpurKeluar + sisaKeluar };
}

// ---------- Biota ----------
/** Faktor nafsu makan 0..1 dari kondisi air sebenarnya. */
export function nafsuMakan(k) {
  const a = k.air;
  const A = k.profil.ambang;
  let fT;
  if (a.suhu < 20) fT = 0.1;
  else if (a.suhu < 26) fT = 0.3 + (0.7 * (a.suhu - 20)) / 6;
  else if (a.suhu <= 32) fT = 1;
  else fT = Math.max(0.3, 1 - (a.suhu - 32) * 0.25);
  const fDo = batas((a.do - 2) / (A.DO_WASPADA + 0.5 - 2), 0.1, 1);
  const rN = k.nh3 / A.NH3_TOKSIK;
  const fN = rN <= 0.6 ? 1 : Math.max(0.35, 1 - 0.35 * (rN - 0.6));
  const fPh = a.ph < A.PH_MIN - 0.2 || a.ph > A.PH_MAX + 0.2 ? 0.6 : 1;
  return fT * fDo * fN * fPh;
}

/** Ransum per kali makan (kg) menurut tabel pakan & jadwal profil. */
export function ransumPerMakan(k) {
  return (k.biota.biomassaKg * k.biota.rasioPakan) / k.profil.pakan.jadwalJam.length;
}

/**
 * Makan, cerna, pertumbuhan & mortalitas. Mengembalikan laju cerna (kg/jam) untuk neraca TAN/feses.
 * @param {object} k kolam
 * @param {number} dt detik
 * @param {number} docPecahan Day of Culture saat ini (pecahan)
 */
export function langkahBiota(k, dt, docPecahan) {
  const h = dt / 3600;
  const b = k.biota;
  const a = k.air;
  const A = k.profil.ambang;
  const nafsu = nafsuMakan(k);
  b.nafsu = nafsu;
  const kapasitas = Math.max(0.01, ransumPerMakan(k) * F.KAPASITAS_PERUT_KALI_MAKAN);
  let cerna = 0;
  if (k.pakanAirKg > 1e-9 || b.isiPerutKg > 1e-9) {
    const lapar = Math.max(0, 1 - b.isiPerutKg / kapasitas);
    const makan = Math.min(k.pakanAirKg / h, F.K_MAKAN_PER_JAM * nafsu * k.pakanAirKg * lapar);
    const tenggelam = Math.min(k.pakanAirKg / h - makan, F.K_TENGGELAM_PER_JAM * k.pakanAirKg);
    k.pakanAirKg = Math.max(0, k.pakanAirKg - (makan + tenggelam) * h);
    b.isiPerutKg += makan * h;
    cerna = F.K_CERNA_PER_JAM * b.isiPerutKg;
    b.isiPerutKg = Math.max(0, b.isiPerutKg - cerna * h);
    k.stat.pakanTermakanKg += makan * h;
    k.stat.pakanTerbuangKg += tenggelam * h;
    a.pakanSisaKg += tenggelam * h;
  }
  // Pertumbuhan mengikuti kurva DOC (asumsi), biomassa = hidup × bobot
  b.bobotG = bobotMenurutDoc(k.profil, docPecahan);
  b.rasioPakan = rasioPakanMenurutBobot(k.profil, b.bobotG);
  // Mortalitas hazard per jam
  const hAlami = -Math.log(1 - F.MORTALITAS_ALAMI_SIKLUS) / (k.profil.tebar.siklusHari * 24);
  const rN = k.nh3 / A.NH3_TOKSIK;
  const hN = rN > 1 ? F.H_NH3_PER_JAM * (rN - 1) : 0;
  const hD = a.do < A.DO_KRITIS ? F.H_DO_PER_JAM * ((A.DO_KRITIS - a.do) / A.DO_KRITIS) * (a.do < 1 ? 4 : 1) : 0;
  const lo = A.PH_MIN - 0.3;
  const hi = A.PH_MAX + 0.3;
  const hP = a.ph < lo ? F.H_PH_PER_JAM * (lo - a.ph) * 10 : a.ph > hi ? F.H_PH_PER_JAM * (a.ph - hi) * 10 : 0;
  const hStres = hN + hD + hP;
  const mati = b.hidup * (1 - Math.exp(-(hAlami + hStres) * h));
  const matiStres = hAlami + hStres > 0 ? (mati * hStres) / (hAlami + hStres) : 0;
  b.hidup = Math.max(0, b.hidup - mati);
  b.matiStresEkor = (b.matiStresEkor || 0) + matiStres;
  b.mortalitasPersen = b.jumlah > 0 ? (100 * (b.jumlah - b.hidup)) / b.jumlah : 0;
  k.stat.mortalitasEkor = b.jumlah - b.hidup;
  b.biomassaKg = (b.hidup * b.bobotG) / 1000;
  b.stres = hStres;
  return cerna;
}

// ---------- Air ----------
/**
 * Satu langkah fisika air.
 * @param {object} k kolam
 * @param {number} dt detik
 * @param {{faktorCahaya:number, hujanMmJam:number, hujanEfektif:number, suhuUdara:number, anginMs:number}} env
 * @param {{modeAerator:'MATI'|'NORMAL'|'MAKS', cerna:number, t:number}} o
 */
export function langkahAir(k, dt, env, o) {
  const h = dt / 3600;
  const a = k.air;
  const V = a.volumeL;
  const luas = k.geom.luasM2;
  const T = a.suhu;
  const fT = 1.07 ** (T - 28);

  // --- Hujan & evaporasi ---
  if (env.hujanMmJam > 0) {
    const literHujan = env.hujanMmJam * luas * h; // 1 mm × 1 m² = 1 L
    tambahAir(a, literHujan, komposisiHujan(env.suhuUdara));
    a.alk = Math.max(0.2, a.alk - F.HUJAN_ASAM_MEQ_PER_MM * env.hujanMmJam * h);
    a.dic += F.HUJAN_CO2_MMOL_PER_MM * env.hujanMmJam * h;
  }
  const evapL = (F.EVAP_MM_HARI / 24) * luas * h * (1 - 0.8 * (env.hujanEfektif || 0));
  if (evapL > 0 && a.volumeL > evapL) {
    const f = a.volumeL / (a.volumeL - evapL);
    for (const p of POOL_KONSENTRASI) a[p] *= f;
    a.volumeL -= evapL;
  }
  const vMaks = k.geom.V0 * F.LUAP_FRAKSI;
  if (a.volumeL > vMaks) { k.stat.luapanHujanL = (k.stat.luapanHujanL || 0) + (a.volumeL - vMaks); a.volumeL = vMaks; }

  // --- Suhu ---
  const tEq = env.suhuUdara + F.SURYA_C * env.faktorCahaya + F.SUHU_OFFSET_C;
  a.suhu += ((tEq - a.suhu) / F.TAU_SUHU_JAM) * h - F.HUJAN_PENDINGIN_C_PER_JAM * (env.hujanEfektif || 0) * h;

  // --- Alga (ledakan alga = skenario) ---
  const targetAlga = k.skn && k.skn.bloomSampai > o.t ? F.ALGA_BLOOM : 1;
  const tauAlga = targetAlga > a.alga ? F.TAU_ALGA_NAIK_JAM : F.TAU_ALGA_TURUN_JAM;
  a.alga += ((targetAlga - a.alga) / tauAlga) * h;

  // --- Dekomposisi ---
  const uraiPakan = F.K_URAI_PAKAN_PER_JAM * a.pakanSisaKg * fT; // kg/jam
  const uraiLumpur = F.K_URAI_LUMPUR_PER_JAM * a.lumpurKg * fT;
  const cerna = o.cerna || 0;
  a.pakanSisaKg = Math.max(0, a.pakanSisaKg - uraiPakan * h);
  a.lumpurKg = Math.max(0, a.lumpurKg + (F.FESES_PER_KG_PAKAN * cerna + F.RESIDU_PAKAN_KE_LUMPUR * uraiPakan - uraiLumpur) * h);
  // Arus aerator menggiring endapan ke titik tengah dasar cekung (FR-06)
  const tTengah = F.TENGAH_TARGET_PERSEN[o.modeAerator] ?? 70;
  a.lumpurTengahPersen += ((tTengah - a.lumpurTengahPersen) / F.TAU_TENGAH_JAM) * h;

  // --- Oksigen terlarut ---
  const sal = salinitasDariTds(a.tds);
  const doSat = doJenuh(T, sal);
  const P = F.P_MAKS_MG_L_JAM * env.faktorCahaya * a.alga * Math.min(1.3, 1.04 ** (T - 28));
  const rBiota = ((k.profil.respirasiGPerKgJam ?? F.R_BIOTA_G_O2_PER_KG_JAM) * k.biota.biomassaKg * 1000 * fT) / V;
  const rKolom = F.R_KOLOM_MG_L_JAM * a.alga ** 0.6 * fT;
  const rSedimen = ((F.O2_PER_KG_LUMPUR * uraiLumpur + F.O2_PER_KG_PAKAN_SISA * uraiPakan) * 1000) / V;
  const fDoResp = a.do / (a.do + 0.5); // respirasi melambat saat O2 hampir habis
  const R = (rBiota + rKolom + rSedimen) * fDoResp;
  const kla = (F.KLA_PER_JAM[o.modeAerator] ?? F.KLA_PER_JAM.NORMAL) + F.KLA_ANGIN_PER_MS * (env.anginMs || 0);
  a.do = Math.max(0, a.do + (P - R + kla * (doSat - a.do)) * h);
  a.doJenuh = doSat;
  a.laju = { P, R, kla };

  // --- Karbonat & pH ---
  if (a.dosisTertunda) {
    const masuk = a.dosisTertunda * (1 - Math.exp(-dt / 150));
    a.alk = Math.max(0.2, a.alk + masuk);
    a.dosisTertunda -= masuk;
    if (Math.abs(a.dosisTertunda) < 1e-6) a.dosisTertunda = 0;
  }
  const fr = fraksiKarbonat(a.ph, T);
  const co2 = a.dic * fr.a0;
  const kco2 = F.RASIO_KCO2_KLA * kla;
  a.dic = Math.max(0.05, a.dic + (((R - P) / 32) * F.RQ - kco2 * (co2 - co2Jenuh(T))) * h);
  a.ph = phDariKarbonat(a.dic, a.alk, T, a.ph);
  a.co2 = a.dic * fraksiKarbonat(a.ph, T).a0;

  // --- TAN ---
  const tanMasuk = ((F.TAN_G_PER_KG_PAKAN * cerna + F.TAN_G_PER_KG_LUMPUR * uraiLumpur + F.TAN_G_PER_KG_PAKAN_SISA * uraiPakan) * 1000) / V;
  const serap = (F.TAN_VMAKS_MG_L_JAM * a.tan) / (F.TAN_KS_MG_L + a.tan) * fT * (a.do / (a.do + 1)) + 0.012 * P * (a.tan / (a.tan + 0.2));
  a.tan = Math.max(0, a.tan + (tanMasuk - serap) * h);

  // --- Zat terlarut & TDS ---
  const lindiMasuk = ((F.LINDI_G_PER_KG_PAKAN_CERNA * cerna + F.LINDI_G_PER_KG_URAI * (uraiPakan + uraiLumpur)) * 1000) / V;
  a.lindi = Math.max(0, a.lindi + (lindiMasuk - F.K_LINDI_PER_JAM * a.lindi) * h);
  a.tds = tdsDari(a);

  k.nh3 = a.tan * fraksiNH3(a.ph, a.suhu);
}

/** Tambahkan dosing pH-Up (+) / pH-Down (−) selama `dtk` detik (efek tercampur bertahap). */
export function dosing(air, arah, dtk, geomV0, gainAlk) {
  const skalaVol = 25000 / Math.max(1000, air.volumeL || geomV0);
  const d = (arah === 'UP' ? 1 : -1) * gainAlk * dtk * skalaVol;
  air.dosisTertunda = (air.dosisTertunda || 0) + d;
  return d;
}
