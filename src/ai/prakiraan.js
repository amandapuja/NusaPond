// =============================================================
// prakiraan.js — Inferensi AI Prakiraan Cuaca lokal (PRD FR-17)
//
// Model hemat biaya yang berjalan di gateway/browser (Edge AI, tanpa API
// berbayar & tanpa internet):
//  • Regresi logistik per horizon h ∈ {1, 2, 3, 6, 12, 24} jam:
//      P(hujan ≥ 0,5 mm/jam) dan P(hujan deras ≥ 10 mm/jam) pada jendela
//      jam ke-h, yaitu (t + h − 1, t + h] jam.
//  • Regresi logistik kumulatif "hujan deras dalam ≤ 3 jam" & "hujan dalam
//    ≤ 3 jam" → dasar peringatan dini HUJAN_DERAS.
//  • Regresi linear tutupan awan per horizon.
//  • Suhu udara = pola klimatologis + peluruhan anomali + koreksi awan/hujan.
// Jam di antara horizon (4, 5, 7–11, 13–23) diinterpolasi pada ruang logit
// sebagai ANOMALI terhadap klimatologi per jam, sehingga bentuk siklus harian
// (hujan konvektif siang–sore) tetap terjaga.
// Fitur hanya dari observasi stasiun cuaca mini gateway saat ini & masa lalu
// (tidak pernah membaca "kebenaran" masa depan simulasi).
// Koefisien dilatih oleh ml/latih_cuaca.mjs → src/ai/model/cuaca.js.
// Biaya inferensi ±400 operasi aritmetika tiap 10 menit (≈ 0 ms, Rp0).
// =============================================================
import { MODEL_CUACA } from './model/cuaca.js';

export const KATEGORI_CUACA = ['CERAH', 'BERAWAN', 'MENDUNG', 'HUJAN_RINGAN', 'HUJAN_DERAS'];
export const INFO_KATEGORI_CUACA = {
  CERAH: { label: 'Cerah', ikon: '☀️', nada: 'normal' },
  BERAWAN: { label: 'Berawan', ikon: '⛅', nada: 'netral' },
  MENDUNG: { label: 'Mendung', ikon: '☁️', nada: 'netral' },
  HUJAN_RINGAN: { label: 'Hujan ringan', ikon: '🌦️', nada: 'limbah' },
  HUJAN_DERAS: { label: 'Hujan deras', ikon: '⛈️', nada: 'aerasi' },
};

// (asumsi) "ada hujan" bila penakar hujan tipping-bucket mencatat ≥ 0,5 mm/jam.
export const AMBANG_HUJAN_MM = 0.5;
// Hujan deras ≥ 10 mm/jam (kelas intensitas per jam BMKG: lebat 10–20, sangat lebat > 20 mm/jam).
export const AMBANG_DERAS_MM = 10;
// Batas kategori dari tutupan awan (asumsi)
export const AMBANG_AWAN_MENDUNG = 0.7;
export const AMBANG_AWAN_BERAWAN = 0.33;

export const HORIZON_JAM = [1, 2, 3, 6, 12, 24];
export const JUMLAH_JAM_PRAKIRAAN = 24;

export const NAMA_FITUR_CUACA = [
  'tekanan', 'dTekanan3j', 'kelembapan', 'dKelembapan1j', 'suhuUdara', 'awan', 'dAwan1j',
  'sinJam', 'cosJam', 'sin2Jam', 'cos2Jam', 'hujanKini', 'musim',
];
export const LABEL_FITUR_CUACA = {
  tekanan: 'Tekanan udara (hPa)',
  dTekanan3j: 'Δ tekanan 3 jam (hPa)',
  kelembapan: 'Kelembapan relatif (%)',
  dKelembapan1j: 'Δ kelembapan 1 jam (%)',
  suhuUdara: 'Suhu udara (°C)',
  awan: 'Tutupan awan (0–1)',
  dAwan1j: 'Δ tutupan awan 1 jam',
  sinJam: 'sin(jam) — siklus harian',
  cosJam: 'cos(jam) — siklus harian',
  sin2Jam: 'sin(2·jam) — pasang surut atmosfer',
  cos2Jam: 'cos(2·jam) — pasang surut atmosfer',
  hujanKini: 'Hujan saat ini, ln(1 + mm/jam)',
  musim: 'Musim (1 = hujan, 0 = kemarau)',
};

// ---------- Utilitas numerik ----------
export function sigmoid(z) {
  if (!Number.isFinite(z)) return z > 0 ? 1 : 0;
  return z >= 0 ? 1 / (1 + Math.exp(-z)) : Math.exp(z) / (1 + Math.exp(z));
}
export function logit(p) {
  const q = Math.min(1 - 1e-6, Math.max(1e-6, Number.isFinite(p) ? p : 0.5));
  return Math.log(q / (1 - q));
}
const batas = (x, a, b) => (x < a ? a : x > b ? b : x);
const angka = (x, cadangan = 0) => (Number.isFinite(x) ? x : cadangan);

/** Nilai tabel 24 jam (indeks = jam jam-an) pada jam pecahan, siklik & linear. */
export function nilaiSiklik(tabel, jam) {
  const x = ((jam % 24) + 24) % 24;
  const i = Math.floor(x);
  const f = x - i;
  return tabel[i % 24] * (1 - f) + tabel[(i + 1) % 24] * f;
}

/** Bobot siang 0..1 (0 malam, 1 tengah hari) — dipakai koreksi suhu prakiraan. */
export function bobotSiang(jam) {
  const x = ((jam % 24) + 24) % 24;
  return x > 6 && x < 18 ? Math.sin((Math.PI * (x - 6)) / 12) : 0;
}

/** Kategori cuaca dari intensitas hujan (mm/jam) & tutupan awan (0..1). */
export function kategoriDariNilai(hujanMmJam, awan) {
  if (hujanMmJam >= AMBANG_DERAS_MM) return 'HUJAN_DERAS';
  if (hujanMmJam >= AMBANG_HUJAN_MM) return 'HUJAN_RINGAN';
  if (awan >= AMBANG_AWAN_MENDUNG) return 'MENDUNG';
  if (awan >= AMBANG_AWAN_BERAWAN) return 'BERAWAN';
  return 'CERAH';
}

/** Kategori jam prakiraan dari peluang & awan prakiraan. */
export function kategoriPrakiraan(peluangHujan, peluangDeras, awan) {
  if (peluangDeras >= 0.5) return 'HUJAN_DERAS';
  if (peluangHujan >= 0.5) return 'HUJAN_RINGAN';
  if (awan >= AMBANG_AWAN_MENDUNG) return 'MENDUNG';
  if (awan >= AMBANG_AWAN_BERAWAN) return 'BERAWAN';
  return 'CERAH';
}

/**
 * Vektor fitur (urutan = NAMA_FITUR_CUACA) dari observasi stasiun cuaca mini.
 * @param {{tekananHpa:number, kelembapan:number, suhuUdara:number, awan:number, hujanMmJam:number}} kini  observasi saat ini
 * @param {object} lalu1j observasi ±1 jam lalu   @param {object} lalu3j observasi ±3 jam lalu
 * @param {number} jam jam lokal (0..24, pecahan)  @param {'hujan'|'kemarau'} musim
 */
export function hitungFitur(kini, lalu1j, lalu3j, jam, musim) {
  const a = lalu1j || kini;
  const b = lalu3j || a;
  const sudut = (2 * Math.PI * jam) / 24;
  const p = angka(kini.tekananHpa, 1010);
  const rh = angka(kini.kelembapan, 80);
  const aw = angka(kini.awan, 0.4);
  return [
    p,
    p - angka(b.tekananHpa, p),
    rh,
    rh - angka(a.kelembapan, rh),
    angka(kini.suhuUdara, 28),
    aw,
    aw - angka(a.awan, aw),
    Math.sin(sudut),
    Math.cos(sudut),
    Math.sin(2 * sudut),
    Math.cos(2 * sudut),
    Math.log1p(Math.max(0, angka(kini.hujanMmJam, 0))),
    musim === 'kemarau' ? 0 : 1,
  ];
}

/** Standarisasi fitur dengan rata-rata & simpangan baku data latih. */
export function standarkan(model, x) {
  const { mean, std } = model.normalisasi;
  const z = new Array(x.length);
  for (let i = 0; i < x.length; i++) z[i] = (x[i] - mean[i]) / (std[i] || 1);
  return z;
}

/** z = b0 + Σ w_i · x_i (x sudah distandarkan). */
export function skorLinear(koef, z) {
  let s = koef[0];
  for (let i = 0; i < z.length; i++) s += koef[i + 1] * z[i];
  return s;
}

// ---------- Model cadangan (dipakai hanya bila model hasil latih belum ada) ----------
// Bobot heuristik sederhana pada ruang fitur terstandarkan (asumsi) — tetap
// lokal & deterministik agar simulasi jalan sebelum `npm run latih:cuaca`.
function buatModelCadangan() {
  const mean = [1009.5, -0.3, 80, 0, 28, 0.5, 0, 0, 0, 0, 0, 0.1, 1];
  const std = [1.5, 1.2, 10, 4, 2.5, 0.3, 0.15, 0.7, 0.7, 0.7, 0.7, 0.4, 0.5];
  // urutan bobot: [b0, tekanan, dTek3j, rh, dRh1j, suhu, awan, dAwan1j, sin, cos, sin2, cos2, hujanKini, musim]
  const hujan = HORIZON_JAM.map((h) => {
    const p = Math.exp(-(h - 1) / 3);
    return [-2.2, -0.2 * p, -0.9 * p, 0.6 * p, 0.4 * p, -0.2 * p, 0.8 * p, 0.5 * p, -0.3, -0.4, 0, 0, 1.4 * p, 0.6];
  });
  const deras = HORIZON_JAM.map((h) => {
    const p = Math.exp(-(h - 1) / 2.5);
    return [-4.2, -0.3 * p, -1.3 * p, 0.6 * p, 0.6 * p, -0.2 * p, 0.8 * p, 0.6 * p, -0.4, -0.5, 0, 0, 1.0 * p, 0.8];
  });
  const awan = HORIZON_JAM.map((h) => {
    const p = Math.exp(-h / 4);
    return [0.5, 0, -0.03 * p, 0.03 * p, 0, 0.25 * p, 0.05 * p, 0, 0, 0, 0, 0.03 * p, 0.05];
  });
  const klim = (nilai) => Array.from({ length: 24 }, () => nilai);
  return {
    versi: 0,
    nama: 'AI Prakiraan Cuaca (model cadangan — belum dilatih)',
    algoritma: 'Heuristik bobot tetap (jalankan npm run latih:cuaca)',
    fitur: NAMA_FITUR_CUACA,
    horizon: HORIZON_JAM,
    normalisasi: { mean, std },
    koef: { hujan, deras, awan, hujan3j: hujan[1], deras3j: deras[1] },
    klim: {
      hujan: { hujan: klim(logit(0.06)), deras: klim(logit(0.015)), awan: klim(0.5), suhu: klim(28.5) },
      kemarau: { hujan: klim(logit(0.02)), deras: klim(logit(0.004)), awan: klim(0.35), suhu: klim(28.5) },
    },
    suhu: { tauJam: 6, kAwan: -3, kHujan: -1.5 },
    intensitas: { ringan: 2.8, deras: 22 },
    ambang: { deras3j: 0.55, lepas: 0.35 },
    metrik: null,
    data: null,
  };
}

/** Model aktif: hasil latih bila ada, selain itu cadangan heuristik. */
export const MODEL_AKTIF = MODEL_CUACA && MODEL_CUACA.koef ? MODEL_CUACA : buatModelCadangan();

/** Ringkasan model untuk UI (this.model di Cuaca). */
export const INFO_MODEL_CUACA = {
  nama: MODEL_AKTIF.nama,
  algoritma: MODEL_AKTIF.algoritma,
  dilatih: Boolean(MODEL_CUACA && MODEL_CUACA.koef),
  fitur: NAMA_FITUR_CUACA.slice(),
  labelFitur: { ...LABEL_FITUR_CUACA },
  horizonJam: HORIZON_JAM.slice(),
  target: {
    hujan: `Hujan ≥ ${String(AMBANG_HUJAN_MM).replace('.', ',')} mm/jam pada jendela jam ke-h`,
    deras: `Hujan deras ≥ ${AMBANG_DERAS_MM} mm/jam pada jendela jam ke-h`,
    deras3j: `Hujan deras ≥ ${AMBANG_DERAS_MM} mm/jam dalam ≤ 3 jam (dasar peringatan dini)`,
  },
  ambang: { ...(MODEL_AKTIF.ambang || { deras3j: 0.55, lepas: 0.35 }) },
  jumlahParameter: hitungParameter(MODEL_AKTIF),
  metrik: MODEL_AKTIF.metrik || null,
  data: MODEL_AKTIF.data || null,
  biaya: 'Rp0 per prakiraan — inferensi lokal di gateway tiap 10 menit, tanpa API AI berbayar & tanpa internet',
};

function hitungParameter(m) {
  let n = 0;
  const k = m.koef || {};
  for (const kunci of ['hujan', 'deras', 'awan']) for (const v of k[kunci] || []) n += v.length;
  for (const kunci of ['hujan3j', 'deras3j']) n += (k[kunci] || []).length;
  return n + 3; // + parameter suhu (tau, kAwan, kHujan)
}

/**
 * Prakiraan 24 jam dari satu vektor fitur.
 * @param {number[]} x fitur mentah (hitungFitur)
 * @param {{t:number, jam:number, musim:'hujan'|'kemarau', suhuKini:number, awanKini?:number}} info
 * @param {object} [model] default MODEL_AKTIF
 * @returns {{jam:Array<{jamKe:number,tAbs:number,kategori:string,peluangHujan:number,peluangHujanDeras:number,hujanMmJam:number,suhuUdara:number,awan:number}>,
 *            peluangHujan3j:number, peluangDeras3j:number, horizon:{hujan:number[],deras:number[],awan:number[]}}}
 */
export function prakirakan(x, info, model = MODEL_AKTIF) {
  const z = standarkan(model, x);
  const k = model.koef;
  const musim = info.musim === 'kemarau' ? 'kemarau' : 'hujan';
  const klim = model.klim[musim];
  const jam0 = angka(info.jam, 12);
  const H = model.horizon || HORIZON_JAM;

  // Skor per horizon & anomalinya terhadap klimatologi jam sasaran
  const nH = H.length;
  const aHujan = new Array(nH);
  const aDeras = new Array(nH);
  const aAwan = new Array(nH);
  const pHujanH = new Array(nH);
  const pDerasH = new Array(nH);
  const awanH = new Array(nH);
  for (let j = 0; j < nH; j++) {
    const jamSasaran = jam0 + H[j];
    const zh = skorLinear(k.hujan[j], z);
    const zd = skorLinear(k.deras[j], z);
    const aw = batas(skorLinear(k.awan[j], z), 0, 1);
    pHujanH[j] = sigmoid(zh);
    pDerasH[j] = Math.min(sigmoid(zd), pHujanH[j]);
    awanH[j] = aw;
    aHujan[j] = zh - nilaiSiklik(klim.hujan, jamSasaran);
    aDeras[j] = zd - nilaiSiklik(klim.deras, jamSasaran);
    aAwan[j] = aw - nilaiSiklik(klim.awan, jamSasaran);
  }

  const sp = model.suhu || { tauJam: 6, kAwan: -3, kHujan: -1.5 };
  const intens = model.intensitas || { ringan: 2.8, deras: 22 };
  const suhuKini = angka(info.suhuKini, nilaiSiklik(klim.suhu, jam0));
  const anomaliSuhu = suhuKini - nilaiSiklik(klim.suhu, jam0);
  const t0 = angka(info.t, 0);

  const keluaran = new Array(JUMLAH_JAM_PRAKIRAAN);
  let j = 0;
  for (let jamKe = 1; jamKe <= JUMLAH_JAM_PRAKIRAAN; jamKe++) {
    while (j < nH - 2 && jamKe > H[j + 1]) j++;
    const h0 = H[j];
    const h1 = H[j + 1];
    const w = batas((jamKe - h0) / (h1 - h0), 0, 1);
    const jamSasaran = jam0 + jamKe;
    const zh = nilaiSiklik(klim.hujan, jamSasaran) + aHujan[j] * (1 - w) + aHujan[j + 1] * w;
    const zd = nilaiSiklik(klim.deras, jamSasaran) + aDeras[j] * (1 - w) + aDeras[j + 1] * w;
    const awanKlim = nilaiSiklik(klim.awan, jamSasaran);
    const awan = batas(awanKlim + aAwan[j] * (1 - w) + aAwan[j + 1] * w, 0, 1);
    const pHujan = sigmoid(zh);
    const pDeras = Math.min(sigmoid(zd), pHujan);
    const pHujanKlim = sigmoid(nilaiSiklik(klim.hujan, jamSasaran));
    const suhu = nilaiSiklik(klim.suhu, jamSasaran)
      + anomaliSuhu * Math.exp(-jamKe / Math.max(0.5, sp.tauJam))
      + sp.kAwan * (awan - awanKlim) * bobotSiang(jamSasaran)
      + sp.kHujan * (pHujan - pHujanKlim);
    const hujanMm = (pHujan - pDeras) * intens.ringan + pDeras * intens.deras;
    keluaran[jamKe - 1] = {
      jamKe,
      tAbs: t0 + jamKe * 3600,
      kategori: kategoriPrakiraan(pHujan, pDeras, awan),
      peluangHujan: angka(pHujan, 0),
      peluangHujanDeras: angka(pDeras, 0),
      hujanMmJam: angka(hujanMm, 0),
      suhuUdara: angka(suhu, suhuKini),
      awan: angka(awan, 0.5),
    };
  }

  // Peluang kumulatif ≤ 3 jam (model khusus), dijaga konsisten dengan peluang per jam
  let maksDeras3 = 0;
  let maksHujan3 = 0;
  for (let i = 0; i < 3; i++) {
    maksDeras3 = Math.max(maksDeras3, keluaran[i].peluangHujanDeras);
    maksHujan3 = Math.max(maksHujan3, keluaran[i].peluangHujan);
  }
  const pDeras3j = Math.max(sigmoid(skorLinear(k.deras3j, z)), maksDeras3);
  const pHujan3j = Math.max(sigmoid(skorLinear(k.hujan3j, z)), maksHujan3, pDeras3j);

  return {
    jam: keluaran,
    peluangHujan3j: angka(pHujan3j, 0),
    peluangDeras3j: angka(pDeras3j, 0),
    horizon: { jam: H.slice(), hujan: pHujanH, deras: pDerasH, awan: awanH },
  };
}

// ---------- Metrik verifikasi (dipakai pelatihan, uji, & akurasi bergulir) ----------
/** Brier score = rata-rata (p − o)². */
export function skorBrier(p, y) {
  let s = 0;
  for (let i = 0; i < p.length; i++) s += (p[i] - y[i]) ** 2;
  return p.length ? s / p.length : null;
}

/** ROC-AUC via statistik Mann–Whitney (rank rata-rata untuk nilai seri). */
export function rocAuc(skor, label) {
  const n = skor.length;
  const idx = Array.from({ length: n }, (_, i) => i).sort((a, b) => skor[a] - skor[b]);
  let nPos = 0;
  for (let i = 0; i < n; i++) if (label[i]) nPos++;
  const nNeg = n - nPos;
  if (!nPos || !nNeg) return null;
  let jumlahRank = 0;
  let i = 0;
  while (i < n) {
    let j = i;
    while (j + 1 < n && skor[idx[j + 1]] === skor[idx[i]]) j++;
    const rank = (i + j) / 2 + 1;
    for (let q = i; q <= j; q++) if (label[idx[q]]) jumlahRank += rank;
    i = j + 1;
  }
  return (jumlahRank - (nPos * (nPos + 1)) / 2) / (nPos * nNeg);
}

/** Tabel kontingensi pada ambang → hit rate (POD), false alarm ratio (FAR), POFD, CSI. */
export function tabelKontingensi(p, y, ambang) {
  let hit = 0, meleset = 0, alarmPalsu = 0, benarNegatif = 0;
  for (let i = 0; i < p.length; i++) {
    const ramal = p[i] >= ambang;
    if (ramal && y[i]) hit++;
    else if (ramal) alarmPalsu++;
    else if (y[i]) meleset++;
    else benarNegatif++;
  }
  return {
    hit, meleset, alarmPalsu, benarNegatif,
    hitRate: hit + meleset ? hit / (hit + meleset) : null,
    falseAlarm: hit + alarmPalsu ? alarmPalsu / (hit + alarmPalsu) : null,
    pofd: alarmPalsu + benarNegatif ? alarmPalsu / (alarmPalsu + benarNegatif) : null,
    csi: hit + meleset + alarmPalsu ? hit / (hit + meleset + alarmPalsu) : null,
  };
}
