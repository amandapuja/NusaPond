// =============================================================
// format.js — Pemformat angka, uang, dan waktu simulasi (id-ID).
// Koma desimal, titik ribuan; jam ditulis "06.00" (gaya Indonesia).
// Semua fungsi TAHAN nilai kosong: null/undefined/NaN/Infinity → "—".
// Waktu simulasi `t` = detik sejak Hari 1 pukul 00.00 (sim.t, mulai 06.00).
// =============================================================

const KOSONG = '—';
const cacheFormat = new Map();

/** Formatter Intl id-ID dengan jumlah desimal tetap (di-cache). */
function formatter(des, tanda) {
  const kunci = `${des}|${tanda ? 1 : 0}`;
  let f = cacheFormat.get(kunci);
  if (!f) {
    f = new Intl.NumberFormat('id-ID', {
      minimumFractionDigits: des,
      maximumFractionDigits: des,
      signDisplay: tanda ? 'exceptZero' : 'auto',
    });
    cacheFormat.set(kunci, f);
  }
  return f;
}

/** true bila x angka berhingga (bukan NaN/Infinity/null). */
export function terhingga(x) {
  return typeof x === 'number' && Number.isFinite(x);
}

/** Kembalikan x bila angka berhingga, selain itu `cadangan`. */
export function aman(x, cadangan = null) {
  return terhingga(x) ? x : cadangan;
}

/** Pembulatan numerik (bukan teks). bulat(3.14159, 2) → 3.14 */
export function bulat(x, des = 0) {
  if (!terhingga(x)) return x;
  const p = 10 ** des;
  return Math.round(x * p) / p;
}

/**
 * Angka id-ID. angka(1234.5, 1) → "1.234,5"
 * @param {number} x
 * @param {number} [des=0] jumlah desimal tetap
 * @param {{tanda?:boolean, kosong?:string}} [opsi] tanda=true menampilkan "+" untuk positif
 */
export function angka(x, des = 0, { tanda = false, kosong = KOSONG } = {}) {
  if (!terhingga(x)) return kosong;
  const d = Math.max(0, Math.min(6, des | 0));
  // Hindari "-0" setelah pembulatan
  const v = Math.abs(x) < 0.5 * 10 ** -d ? 0 : x;
  return formatter(d, tanda).format(v);
}

/** Angka ringkas: 1.250 → "1.250"; 12.500 → "12,5 rb"; 3.400.000 → "3,4 jt"; 2,1 M; 1 T. */
export function angkaRingkas(x, des = 1) {
  if (!terhingga(x)) return KOSONG;
  const a = Math.abs(x);
  if (a >= 1e12) return `${angka(x / 1e12, des)} T`;
  if (a >= 1e9) return `${angka(x / 1e9, des)} M`;
  if (a >= 1e6) return `${angka(x / 1e6, des)} jt`;
  if (a >= 1e4) return `${angka(x / 1e3, des)} rb`;
  return angka(x, a < 10 && x % 1 !== 0 ? des : 0);
}

/**
 * Rupiah (PUEBI: tanpa spasi). rupiah(1250000) → "Rp1.250.000"
 * @param {number} x
 * @param {{ringkas?:boolean, des?:number}} [opsi] ringkas=true → "Rp1,3 jt"
 */
export function rupiah(x, { ringkas = false, des = 0 } = {}) {
  if (!terhingga(x)) return KOSONG;
  const tanda = x < 0 ? '−' : '';
  const isi = ringkas ? angkaRingkas(Math.abs(x), 1) : angka(Math.abs(x), des);
  return `${tanda}Rp${isi}`;
}

/** Persen dari nilai yang SUDAH dalam satuan persen. persen(12.5, 1) → "12,5%" */
export function persen(x, des = 0, opsi) {
  if (!terhingga(x)) return KOSONG;
  return `${angka(x, des, opsi)}%`;
}

/** Persen dari pecahan 0–1. persenDari(0.125, 1) → "12,5%" */
export function persenDari(fraksi, des = 0, opsi) {
  if (!terhingga(fraksi)) return KOSONG;
  return persen(fraksi * 100, des, opsi);
}

/** Nilai + satuan dengan spasi tak-putus. nilaiSatuan(6.2, 1, 'mg/L') → "6,2 mg/L" */
export function nilaiSatuan(x, des, satuan) {
  if (!terhingga(x)) return KOSONG;
  return satuan ? `${angka(x, des)} ${satuan}` : angka(x, des);
}

/** Latensi milidetik: ms(4.2) → "4,2 ms"; ms(140) → "140 ms" */
export function ms(x) {
  if (!terhingga(x)) return KOSONG;
  return `${angka(x, Math.abs(x) < 10 ? 1 : 0)} ms`;
}

const dua = (n) => String(n).padStart(2, '0');

/** Detik dalam hari (0..86399) dari t simulasi. */
function detikHari(t) {
  return ((Math.floor(t) % 86400) + 86400) % 86400;
}

/** Jam:menit gaya Indonesia dari t simulasi. jamMenit(21600) → "06.00" */
export function jamMenit(t) {
  if (!terhingga(t)) return '--.--';
  const d = detikHari(t);
  return `${dua(Math.floor(d / 3600))}.${dua(Math.floor((d % 3600) / 60))}`;
}

/** Jam:menit:detik. jamMenitDetik(21605) → "06.00.05" */
export function jamMenitDetik(t) {
  if (!terhingga(t)) return '--.--.--';
  const d = detikHari(t);
  return `${jamMenit(t)}.${dua(d % 60)}`;
}

/** Nomor hari simulasi (Hari 1 = t 0..86399). */
export function hariKe(t) {
  if (!terhingga(t)) return 1;
  return Math.floor(t / 86400) + 1;
}

/** "Hari 2 · 14.30" */
export function hariJam(t) {
  if (!terhingga(t)) return KOSONG;
  const h = hariKe(t);
  return h < 1 ? `Pra-simulasi · ${jamMenit(t)}` : `Hari ${h} · ${jamMenit(t)}`;
}

/** Jam desimal (0..24) dari t. */
export function jamDesimal(t) {
  if (!terhingga(t)) return 0;
  return detikHari(t) / 3600;
}

/** true bila malam (18.00–05.59) — untuk ikon bulan/matahari. */
export function malamHari(t) {
  const j = jamDesimal(t);
  return j >= 18 || j < 6;
}

/**
 * Durasi manusiawi dari detik.
 * durasi(45) → "45 dtk"; durasi(200) → "3 mnt 20 dtk"; durasi(7500) → "2 jam 5 mnt"; durasi(97200) → "1 hari 3 jam"
 * @param {number} dtk
 * @param {{ringkas?:boolean}} [opsi] ringkas=true → hanya satuan terbesar ("3 mnt")
 */
export function durasi(dtk, { ringkas = false } = {}) {
  if (!terhingga(dtk)) return KOSONG;
  const s = Math.max(0, Math.round(Math.abs(dtk)));
  if (s < 1) return '< 1 dtk';
  if (s < 60) return `${s} dtk`;
  const hari = Math.floor(s / 86400);
  const jam = Math.floor((s % 86400) / 3600);
  const mnt = Math.floor((s % 3600) / 60);
  const det = s % 60;
  if (hari > 0) return ringkas || jam === 0 ? `${hari} hari` : `${hari} hari ${jam} jam`;
  if (jam > 0) return ringkas || mnt === 0 ? `${jam} jam` : `${jam} jam ${mnt} mnt`;
  return ringkas || det === 0 || mnt >= 10 ? `${mnt} mnt` : `${mnt} mnt ${det} dtk`;
}

/**
 * Waktu relatif terhadap waktu simulasi kini.
 * waktuRelatif(t, tKini) → "baru saja" | "5 mnt lalu" | "2 jam lalu" | "Hari 1 · 14.20" | "dalam 30 mnt"
 */
export function waktuRelatif(t, tKini) {
  if (!terhingga(t) || !terhingga(tKini)) return KOSONG;
  const selisih = tKini - t;
  if (selisih < -30) return `dalam ${durasi(-selisih, { ringkas: true })}`;
  if (selisih < 60) return 'baru saja';
  if (selisih < 3600) return `${Math.floor(selisih / 60)} mnt lalu`;
  if (selisih < 6 * 3600) {
    const j = Math.floor(selisih / 3600);
    const m = Math.floor((selisih % 3600) / 60);
    return m >= 5 ? `${j} jam ${m} mnt lalu` : `${j} jam lalu`;
  }
  if (selisih < 86400 && hariKe(t) === hariKe(tKini)) return `${Math.floor(selisih / 3600)} jam lalu`;
  return hariJam(t);
}

/** Label waktu ringkas untuk sumbu grafik lintas hari: "06.00" atau "H2 00.00". */
export function labelSumbuWaktu(t, lintasHari = false) {
  if (!terhingga(t)) return '';
  if (lintasHari && detikHari(t) < 60) return `H${hariKe(t)}`;
  return jamMenit(t);
}
