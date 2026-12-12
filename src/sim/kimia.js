// =============================================================
// kimia.js — Rumus kimia air & sensor (PRD Bab 6)
// Fungsi murni tanpa state; dipakai engine, AI, kalibrasi, dan ml/.
// =============================================================

// ---------- Amonia bebas (NH3) ----------
// Emerson et al. (1975): pKa = 0,09018 + 2729,92 / T(K); fraksi = 1 / (10^(pKa − pH) + 1)
export function fraksiNH3(ph, suhuC) {
  const pKa = 0.09018 + 2729.92 / (suhuC + 273.15);
  return 1 / (10 ** (pKa - ph) + 1);
}

// ---------- Oksigen terlarut jenuh ----------
// Pendekatan polinomial air tawar (mg/L) dengan koreksi salinitas linear (asumsi).
export function doJenuh(suhuC, salinitasPpt = 0) {
  const t = suhuC;
  const tawar = 14.652 - 0.41022 * t + 0.007991 * t * t - 0.000077774 * t * t * t;
  return Math.max(0, tawar * (1 - 0.0053 * salinitasPpt));
}

// ---------- Geometri kolam ----------
export function luasKolamM2(geom) {
  return geom.bentuk === 'persegi' ? geom.sisiM * geom.sisiM : Math.PI * (geom.diameterM / 2) ** 2;
}
export function volumeKolamL(geom) {
  return luasKolamM2(geom) * geom.kedalamanM * 1000;
}

// ---------- Sensor pH (pH-4502C via ADS1115 16-bit) ----------
// Netral 2,5 V pada pH 7; kemiringan pabrik ≈ 0,18 V/pH (V turun saat pH naik).
export const PH_V_NETRAL = 2.5;
export const PH_SLOPE_PABRIK = 0.18;
export const KALIBRASI_PH_PABRIK = { m: -1 / PH_SLOPE_PABRIK, c: 7 + PH_V_NETRAL / PH_SLOPE_PABRIK };

// Regresi linear kuadrat terkecil: titik [{x, y}] → {m, c, r2}
export function regresiLinear(titik) {
  const n = titik.length;
  if (n < 2) return { m: 0, c: n ? titik[0].y : 0, r2: 0 };
  let sx = 0, sy = 0, sxx = 0, sxy = 0;
  for (const p of titik) { sx += p.x; sy += p.y; sxx += p.x * p.x; sxy += p.x * p.y; }
  const pembagi = n * sxx - sx * sx || 1e-12;
  const m = (n * sxy - sx * sy) / pembagi;
  const c = (sy - m * sx) / n;
  const rata = sy / n;
  let ssTot = 0, ssRes = 0;
  for (const p of titik) { ssTot += (p.y - rata) ** 2; ssRes += (p.y - (m * p.x + c)) ** 2; }
  return { m, c, r2: ssTot === 0 ? 1 : 1 - ssRes / ssTot };
}

// ---------- Sensor TDS ----------
// Kompensasi suhu 2%/°C terhadap 25 °C (PRD Bab 6)
export function kompensasiSuhuTds(vRaw, suhuC) {
  return vRaw / (1 + 0.02 * (suhuC - 25));
}
// Konversi tegangan terkompensasi → ppm (kurva modul TDS analog umum)
export function ppmDariTegangan(v) {
  return (133.42 * v ** 3 - 255.86 * v ** 2 + 857.39 * v) * 0.5;
}
// Kebalikan (hanya untuk simulator membangkitkan tegangan mentah)
export function teganganDariPpm(ppm) {
  let v = Math.max(0.01, ppm / 430);
  for (let i = 0; i < 25; i++) {
    const f = ppmDariTegangan(v) - ppm;
    const df = (3 * 133.42 * v * v - 2 * 255.86 * v + 857.39) * 0.5;
    v -= f / df;
  }
  return v;
}

// ---------- Sensor waterflow (PRD Bab 6): Q (L/menit) = F_pulsa / K_flow ----------
export function debitDariFrekuensi(frekuensiHz, kFlow) {
  return kFlow > 0 ? frekuensiHz / kFlow : 0;
}

// =============================================================
// Tambahan mesin simulasi (Agen A): sistem karbonat & salinitas.
// pH kolam diturunkan dari DIC (karbon anorganik terlarut, mmol/L) dan alkalinitas (meq/L):
// fotosintesis menyerap DIC (pH naik siang), respirasi & dekomposisi lumpur menambah DIC (pH turun malam),
// aerasi melepas CO₂ ke udara, hujan mengencerkan/mengasamkan alkalinitas, dosing pH-Up/Down mengubah alkalinitas.
// Konstanta disosiasi air tawar (pendekatan linear sekitar 25 °C — asumsi simulasi).
// =============================================================

/** pK1, pK2 asam karbonat & pKw air tawar terhadap suhu (°C). */
export function pKaKarbonat(suhuC) {
  const d = suhuC - 25;
  return { pK1: 6.35 - 0.005 * d, pK2: 10.33 - 0.009 * d, pKw: 14.0 - 0.034 * d };
}

/** Fraksi spesies karbonat {a0: CO₂*, a1: HCO₃⁻, a2: CO₃²⁻} pada pH & suhu tertentu. */
export function fraksiKarbonat(ph, suhuC) {
  const { pK1, pK2 } = pKaKarbonat(suhuC);
  const h = 10 ** -ph;
  const k1 = 10 ** -pK1;
  const k2 = 10 ** -pK2;
  const pembagi = h * h + k1 * h + k1 * k2;
  return { a0: (h * h) / pembagi, a1: (k1 * h) / pembagi, a2: (k1 * k2) / pembagi };
}

/** Alkalinitas (meq/L) dari pH & DIC (mmol/L): HCO₃⁻ + 2CO₃²⁻ + OH⁻ − H⁺. */
export function alkDariPh(ph, dic, suhuC) {
  const { pKw } = pKaKarbonat(suhuC);
  const { a1, a2 } = fraksiKarbonat(ph, suhuC);
  const h = 10 ** -ph;
  const oh = 10 ** (ph - pKw);
  return dic * (a1 + 2 * a2) + (oh - h) * 1000;
}

/** DIC (mmol/L) yang menghasilkan pH tertentu pada alkalinitas tertentu (untuk inisialisasi). */
export function dicDariPh(ph, alk, suhuC) {
  const { pKw } = pKaKarbonat(suhuC);
  const { a1, a2 } = fraksiKarbonat(ph, suhuC);
  const h = 10 ** -ph;
  const oh = 10 ** (ph - pKw);
  return Math.max(1e-6, (alk - (oh - h) * 1000) / Math.max(1e-9, a1 + 2 * a2));
}

/**
 * pH dari DIC (mmol/L) & alkalinitas (meq/L) — Newton dengan pengaman bisection (2,5–12,5).
 * `tebakan` = pH langkah sebelumnya (warm start, biasanya konvergen 2–3 iterasi).
 */
export function phDariKarbonat(dic, alk, suhuC, tebakan = 8) {
  const d = Number.isFinite(dic) && dic > 1e-6 ? dic : 1e-6;
  const a = Number.isFinite(alk) ? alk : 0;
  const f = (ph) => alkDariPh(ph, d, suhuC) - a; // naik monoton terhadap pH
  let lo = 2.5;
  let hi = 12.5;
  let x = Number.isFinite(tebakan) ? Math.min(hi - 1e-3, Math.max(lo + 1e-3, tebakan)) : 8;
  for (let i = 0; i < 40; i++) {
    const fx = f(x);
    if (Math.abs(fx) < 1e-7) break;
    if (fx > 0) hi = x; else lo = x;
    const turunan = (f(x + 1e-4) - fx) / 1e-4;
    let xb = turunan > 0 ? x - fx / turunan : (lo + hi) / 2;
    if (!(xb > lo && xb < hi)) xb = (lo + hi) / 2;
    if (Math.abs(xb - x) < 1e-7) { x = xb; break; }
    x = xb;
  }
  return x;
}

/** CO₂ terlarut jenuh terhadap udara (mmol/L), pCO₂ ≈ 420 µatm, Henry air tawar (Weiss 1974). */
export function co2Jenuh(suhuC, pco2Atm = 420e-6) {
  const tk = suhuC + 273.15;
  const lnK0 = -58.0931 + 90.5069 * (100 / tk) + 22.294 * Math.log(tk / 100);
  return Math.exp(lnK0) * pco2Atm * 1000;
}

/** Perkiraan salinitas (ppt) dari TDS (ppm) untuk koreksi DO jenuh (asumsi: 1 ppt ≈ 1.000 ppm). */
export function salinitasDariTds(tdsPpm) {
  return Math.max(0, (Number(tdsPpm) || 0) / 1000);
}

/** Faktor Nernst kemiringan elektroda pH terhadap 25 °C. */
export function faktorNernst(suhuC) {
  return (suhuC + 273.15) / 298.15;
}
