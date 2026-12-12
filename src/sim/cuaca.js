// =============================================================
// cuaca.js — Proses cuaca lingkungan tambak + AI Prakiraan Cuaca (PRD FR-17)
//
// Dua lapis:
//  1. ProsesCuaca — "kebenaran" fisik simulasi. Rantai Markov per jam
//     (CERAH, BERAWAN, MENDUNG, HUJAN_RINGAN, HUJAN_DERAS) dengan siklus harian
//     (musim hujan: hujan konvektif paling sering siang–sore), musim, dan rezim
//     sinoptik (normal/basah). Garis waktu 72 jam ke depan dibangkitkan bergulir
//     (lookahead); tiap kejadian hujan disimpan sebagai profil intensitas kontinu.
//     Observabel stasiun cuaca mini gateway diturunkan dari garis waktu + derau:
//     suhu udara, kelembapan, tekanan (TURUN 1–3 jam SEBELUM hujan — indikator
//     dini), hembusan angin sebelum badai, tutupan awan, radiasi, curah hujan.
//     Kelas yang SAMA dipakai ml/latih_cuaca.mjs untuk membangkitkan data latih
//     (seed berbeda) → model belajar dari fisika yang sama dengan demo.
//  2. Cuaca — modul simulasi (kontrak SPEC §4.3) yang dipanggil engine:
//     menjalankan AI Prakiraan (src/ai/prakiraan.js) tiap INTERVAL.PRAKIRAAN_DTK,
//     menerbitkan peringatan dini HUJAN_DERAS / MENDUNG_EKSTREM / SUHU_DINGIN
//     (memicu AERATION_ALERT di engine bila mulai ≤ 2 jam), menghitung akurasi
//     bergulir, mencatat riwayat 10 menit, notifikasi kategori 'cuaca', dan
//     MQTT tambak/sistem/cuaca. AI HANYA melihat observasi kini & masa lalu —
//     tidak pernah membaca garis waktu kebenaran masa depan.
// Semua acak memakai ctx.buatRng (deterministik per seed) — tanpa Math.random.
// =============================================================
import { INTERVAL, T_MULAI } from './konstanta.js';
import { buatRng, gauss, batas } from './acak.js';
import {
  AMBANG_HUJAN_MM, AMBANG_DERAS_MM, INFO_KATEGORI_CUACA, KATEGORI_CUACA, INFO_MODEL_CUACA, MODEL_AKTIF,
  hitungFitur, prakirakan, kategoriDariNilai,
} from '../ai/prakiraan.js';

export { KATEGORI_CUACA, INFO_KATEGORI_CUACA, AMBANG_HUJAN_MM, AMBANG_DERAS_MM };

const MENIT = 60;
const JAM = 3600;
const HARI = 86400;
/** Indeks state rantai Markov (urutan = KATEGORI_CUACA). */
export const KODE_CUACA = { CERAH: 0, BERAWAN: 1, MENDUNG: 2, HUJAN_RINGAN: 3, HUJAN_DERAS: 4 };
const K = KODE_CUACA;

/** Parameter proses cuaca — SEMUA asumsi simulasi (pesisir utara Jawa Barat, wajib divalidasi data stasiun). */
export const ASUMSI_CUACA = {
  LOOKAHEAD_JAM: 72, // garis waktu kebenaran dibangkitkan 72 jam ke depan (bergulir)
  SIMPAN_LALU_JAM: 12, // slot masa lalu yang disimpan
  PEMANASAN_JAM: 6, // (asumsi) stasiun sudah merekam 6 jam sebelum demo dimulai (fitur Δ 3 jam siap)
  AWAL_TENANG_JAM: 60, // (asumsi demo) 60 jam pertama tanpa hujan deras/mendung ekstrem ALAMI → baseline 48 jam bersih; kejadian ekstrem didemokan via skenario
  BLEND_CEPAT_DTK: 12 * MENIT, // (asumsi) observabel menyesuaikan perubahan garis waktu (skenario) dalam ±12 menit
  BLEND_LAMBAT_DTK: 6 * JAM, // (asumsi) penyesuaian klimatologi saat ganti musim
  RIWAYAT_DTK: 600, // observasi tersimpan tiap 10 menit
  RIWAYAT_MAKS: 1008, // 7 hari
  JENDELA_NOTIF_DTK: 6 * JAM,
  MUSIM: {
    hujan: {
      label: 'Musim hujan',
      suhuMin: 24.8, // (asumsi) °C menjelang subuh, langit cerah
      suhuMaks: 33.0, // (asumsi) °C siang cerah
      titikEmbun: 24.0, // (asumsi) °C
      tekanan: 1009.4, // (asumsi) hPa permukaan laut rata-rata
      anginDasar: 1.2, // (asumsi) m/s malam
      anginBayu: 2.6, // (asumsi) m/s tambahan angin laut siang
      faktorKonveksi: 1, // pengali transisi menuju hujan
      pBasah: 0.2, // (asumsi) peluang harian masuk rezim basah (fase monsun aktif)
      pKeluarBasah: 0.45, // (asumsi) peluang harian keluar rezim basah
    },
    kemarau: {
      label: 'Musim kemarau',
      suhuMin: 23.6, // (asumsi) malam lebih dingin ("bediding")
      suhuMaks: 33.8,
      titikEmbun: 20.8,
      tekanan: 1011.2,
      anginDasar: 2.0, // (asumsi) monsun timur lebih kencang
      anginBayu: 3.0,
      faktorKonveksi: 0.28,
      pBasah: 0.05,
      pKeluarBasah: 0.6,
    },
  },
  // Kejadian hujan
  HUJAN_RINGAN_MM: [0.8, 5.8], // (asumsi) rentang intensitas slot hujan ringan–sedang (mm/jam)
  HUJAN_DERAS_MM: [12, 38], // (asumsi) rentang intensitas slot hujan lebat (mm/jam)
  // Skenario
  SKENARIO_TUNDA_MNT: 90, // hujan deras mulai ±90 menit setelah skenario dipicu
  SKENARIO_DURASI_MNT: 120, // ±2 jam hujan deras
  SKENARIO_EKOR_MNT: 35, // ekor hujan ringan setelah deras
  SKENARIO_PUNCAK_MM: [26, 32], // (asumsi) intensitas dasar skenario (puncak ±1,15×)
  MENDUNG_JAM: 6,
  CERAH_JAM: 12,
};

// ---------- Utilitas ----------
const angka = (x, cadangan = 0) => (Number.isFinite(x) ? x : cadangan);
export function jamDari(t) {
  return ((((t % HARI) + HARI) % HARI) / JAM);
}
function ou(x, a, s, rng) {
  // Proses Ornstein–Uhlenbeck diskret eksak: a = e^(−dt/τ), s = σ·√(1 − a²)
  return x * a + s * gauss(rng);
}
// Faktor siklus harian 0..1
function konveksi(jam) {
  // hujan konvektif siang–sore (puncak ±15.00) + sekunder malam (±20.00)
  return Math.exp(-(((jam - 15) / 2.6) ** 2)) + 0.3 * Math.exp(-(((jam - 20) / 1.8) ** 2));
}
function pertumbuhanKumulus(jam) {
  return Math.exp(-(((jam - 11) / 3) ** 2));
}
function pembukaanMalam(jam) {
  if (jam >= 19 || jam < 6) return 1;
  if (jam >= 17) return (jam - 17) / 2;
  return 0;
}
/** Kurva pemanasan harian 0 (05.30) → 1 (13.30) → meluruh sampai subuh. */
export function kurvaHarian(jam) {
  if (jam >= 5.5 && jam < 13.5) return 0.5 - 0.5 * Math.cos((Math.PI * (jam - 5.5)) / 8);
  const x = jam >= 13.5 ? jam - 13.5 : jam + 10.5;
  const e = Math.exp(-x / 4.5);
  const eAkhir = Math.exp(-16 / 4.5);
  return Math.max(0, (e - eAkhir) / (1 - eAkhir));
}
/** sin elevasi matahari kira-kira (6° LS): terbit ±05.48, terbenam ±18.00. */
function elevasi(jam) {
  return jam > 5.8 && jam < 18 ? Math.sin((Math.PI * (jam - 5.8)) / 12.2) : 0;
}
/** Angin laut (sea breeze) siang 0..1, puncak ±14.00. */
function bayu(jam) {
  return jam > 9 && jam < 19 ? Math.sin((Math.PI * (jam - 9)) / 10) ** 1.2 : 0;
}
/** Pasang surut atmosfer tropis (hPa): komponen 12 jam (maks ±10.00 & 22.00) + 24 jam. */
function pasangSurut(jam) {
  return 1.0 * Math.cos((2 * Math.PI * (jam - 10)) / 12) + 0.35 * Math.cos((2 * Math.PI * (jam - 7)) / 24);
}

/**
 * Peluang transisi Markov per jam (asumsi; disetel agar musim hujan ±0,5–0,7
 * kejadian hujan/hari, hujan deras ±1 per 4–5 hari, dominan siang–sore).
 * @returns {number[]} 5 peluang state berikutnya
 */
export function barisTransisi(kode, jam, musim, basah, tenang) {
  const m = ASUMSI_CUACA.MUSIM[musim] || ASUMSI_CUACA.MUSIM.hujan;
  const h = jam + 0.5;
  const kv = konveksi(h) * m.faktorKonveksi * (basah ? 1.7 : 1);
  const ku = pertumbuhanKumulus(h);
  const ce = pembukaanMalam(h) * (musim === 'kemarau' ? 1.5 : 1) * (basah ? 0.6 : 1);
  const p = [0, 0, 0, 0, 0];
  switch (kode) {
    case K.CERAH:
      p[K.BERAWAN] = (0.05 + 0.3 * ku) * (musim === 'kemarau' ? 0.7 : 1) + 0.1 * kv;
      p[K.MENDUNG] = 0.005 + 0.03 * kv;
      break;
    case K.BERAWAN:
      p[K.CERAH] = 0.04 + 0.2 * ce;
      p[K.MENDUNG] = 0.04 + 0.22 * kv + 0.04 * ku + (basah ? 0.06 : 0);
      p[K.HUJAN_RINGAN] = 0.005 + 0.05 * kv;
      p[K.HUJAN_DERAS] = 0.012 * kv;
      break;
    case K.MENDUNG:
      p[K.CERAH] = 0.02 * ce;
      p[K.BERAWAN] = (0.12 + 0.15 * ce) * (basah ? 0.6 : 1);
      p[K.HUJAN_RINGAN] = 0.04 + 0.2 * kv;
      p[K.HUJAN_DERAS] = 0.005 + 0.12 * kv;
      break;
    case K.HUJAN_RINGAN:
      p[K.BERAWAN] = 0.06;
      p[K.MENDUNG] = 0.3;
      p[K.HUJAN_DERAS] = 0.02 + 0.12 * kv;
      break;
    default: // HUJAN_DERAS
      p[K.BERAWAN] = 0.02;
      p[K.MENDUNG] = 0.08;
      p[K.HUJAN_RINGAN] = 0.4;
  }
  if (tenang) {
    // Fase awal demo: hujan deras alami tidak terjadi, hujan ringan cepat reda
    p[K.HUJAN_DERAS] = 0;
    if (kode === K.MENDUNG) p[K.HUJAN_RINGAN] *= 0.5;
    if (kode === K.HUJAN_RINGAN) p[K.MENDUNG] += 0.25;
  }
  let s = 0;
  for (let i = 0; i < 5; i++) if (i !== kode) s += p[i];
  if (s > 0.95) {
    const f = 0.95 / s;
    for (let i = 0; i < 5; i++) if (i !== kode) p[i] *= f;
    s = 0.95;
  }
  p[kode] = 1 - s;
  return p;
}

function sampelIndeks(p, u) {
  let c = 0;
  for (let i = 0; i < p.length; i++) {
    c += p[i];
    if (u < c) return i;
  }
  return p.length - 1;
}
function sampelAwan(kode, u, tenang) {
  switch (kode) {
    case K.CERAH: return 0.05 + 0.2 * u;
    case K.BERAWAN: return 0.35 + 0.3 * u;
    case K.MENDUNG: return tenang ? 0.72 + 0.12 * u : 0.72 + 0.2 * u;
    case K.HUJAN_RINGAN: return 0.88 + 0.07 * u;
    default: return 0.96 + 0.04 * u;
  }
}
function sampelIntensitas(kode, u) {
  const [r0, r1] = ASUMSI_CUACA.HUJAN_RINGAN_MM;
  const [d0, d1] = ASUMSI_CUACA.HUJAN_DERAS_MM;
  if (kode === K.HUJAN_RINGAN) return r0 + (r1 - r0) * u ** 1.5;
  if (kode === K.HUJAN_DERAS) return d0 + (d1 - d0) * u ** 1.3;
  return 0;
}
/** Intensitas (mm/jam) pada profil linear sepotong-sepotong [[t, mm], ...]. */
function intensitasPada(titik, t) {
  for (let i = 1; i < titik.length; i++) {
    const b = titik[i];
    if (t <= b[0]) {
      const a = titik[i - 1];
      const rentang = b[0] - a[0];
      return rentang > 0 ? a[1] + ((b[1] - a[1]) * (t - a[0])) / rentang : b[1];
    }
  }
  return 0;
}

// =============================================================
// ProsesCuaca — generator kebenaran (juga dipakai pelatihan model)
// =============================================================
export class ProsesCuaca {
  /**
   * @param {{rng:()=>number, rngDerau?:()=>number, musim?:'hujan'|'kemarau', tAwal?:number, tenangSampai?:number}} o
   */
  constructor(o = {}) {
    this.rng = o.rng || buatRng(1, 'cuaca');
    this.rngDerau = o.rngDerau || buatRng(1, 'cuaca-derau');
    this.musim = o.musim === 'kemarau' ? 'kemarau' : 'hujan';
    this.tenangSampai = Number.isFinite(o.tenangSampai) ? o.tenangSampai : -Infinity;
    const tAwal = angka(o.tAwal, 0);
    this.t = tAwal;
    /** Slot per jam: {t, kode, awan, hujan, rz} */
    this.slot = [];
    /** Kejadian hujan (urut menurut mulai): {id, sumber, mulai, akhir, titik, puncak, totalMm, anchor, durasiDeras, A, B, G, acak} */
    this.kejadian = [];
    this._run = [];
    this._nomor = 0;
    this._tSlotBerikut = Math.floor(tAwal / JAM) * JAM;
    const jam0 = jamDari(this._tSlotBerikut);
    this._kodeAkhir = (jam0 >= 19 || jam0 < 6) && this.rng() < 0.6 ? K.CERAH : K.BERAWAN;
    this._rezim = 0;
    this._iDekat = 0;
    const r = this.rngDerau;
    this._ouTekanan = 0.8 * gauss(r);
    this._ouTd = 0.6 * gauss(r);
    this._ouSuhu = 0.5 * gauss(r);
    this._ouAwan = 0.04 * gauss(r);
    this._ouAngin = 0.45 * gauss(r);
    this._nP = 0; this._nT = 0; this._nRh = 0; this._nW = 0;
    this._akumLambat = 60;
    this._basah = 0;
    this._ofs = { awan: 0, tekanan: 0, td: 0, angin: 0 };
    this._ofsL = { tekanan: 0, td: 0, angin: 0 };
    this._k = { awanDasar: 0, rz: 0, hujan: 0, dP: 0, dTd: 0, hembusan: 0, awanMin: 0 };
    this._dtCache = -1;
    this._f = {};
    this.nilai = {
      t: tAwal, kategori: 'BERAWAN', hujanMmJam: 0, awan: 0.4, suhuUdara: 27, kelembapan: 80, tekananHpa: 1010,
      anginMs: 1.5, hembusanMs: 2.5, radiasi: 0, siang: false, faktorCahaya: 0, titikEmbun: 23, basah: 0,
    };
    this._pastikanLookahead(tAwal);
    this._komponen(tAwal, this._k);
    const m = this._iklim();
    const awan0 = Math.max(this._k.awanDasar, this._k.awanMin);
    const D = kurvaHarian(jamDari(tAwal));
    this._suhu = m.suhuMin + (m.suhuMaks - m.suhuMin) * D * (1 - 0.55 * awan0) + 0.9 * awan0 * (1 - D) + this._ouSuhu;
    this.maju(1, tAwal + 1e-3);
  }

  _iklim() {
    return ASUMSI_CUACA.MUSIM[this.musim] || ASUMSI_CUACA.MUSIM.hujan;
  }

  // ---------- Garis waktu ----------
  _pastikanLookahead(t) {
    const batasDepan = t + ASUMSI_CUACA.LOOKAHEAD_JAM * JAM;
    while (this._tSlotBerikut < batasDepan) this._tambahSlot();
    const batasLalu = t - ASUMSI_CUACA.SIMPAN_LALU_JAM * JAM;
    while (this.slot.length > 2 && this.slot[1].t < batasLalu) this.slot.shift();
    while (this.kejadian.length && this.kejadian[0].akhir + 8 * JAM < t) {
      this.kejadian.shift();
      this._iDekat = Math.max(0, this._iDekat - 1);
    }
  }

  _tambahSlot() {
    const t = this._tSlotBerikut;
    const jam = Math.floor(jamDari(t) + 1e-6) % 24;
    const tenang = t < this.tenangSampai;
    const m = this._iklim();
    if (jam === 6) {
      // Rezim sinoptik dievaluasi sekali sehari (fase monsun aktif/basah vs normal)
      const u = this.rng();
      if (tenang) this._rezim = 0;
      else if (this._rezim) { if (u < m.pKeluarBasah) this._rezim = 0; }
      else if (u < m.pBasah) this._rezim = 1;
    }
    const p = barisTransisi(this._kodeAkhir, jam, this.musim, this._rezim, tenang);
    const kode = sampelIndeks(p, this.rng());
    const slot = { t, kode, awan: sampelAwan(kode, this.rng(), tenang), hujan: sampelIntensitas(kode, this.rng()), rz: this._rezim };
    this.slot.push(slot);
    if (kode >= K.HUJAN_RINGAN) this._run.push(slot);
    else if (this._run.length) this._tutupRun();
    this._kodeAkhir = kode;
    this._tSlotBerikut = t + JAM;
  }

  /** Deretan slot hujan berturutan → satu kejadian dengan profil intensitas kontinu. */
  _tutupRun() {
    const run = this._run;
    this._run = [];
    const rng = this.rng;
    const s0 = run[0];
    const sN = run[run.length - 1];
    const mulai = s0.t + rng() * 0.45 * JAM;
    let akhir = sN.t + (0.45 + 0.55 * rng()) * JAM;
    if (akhir < mulai + 25 * MENIT) akhir = mulai + 25 * MENIT;
    const titik = [[mulai, 0]];
    for (let j = 0; j < run.length; j++) {
      const s = run[j];
      const a = j === 0 ? mulai : s.t;
      const b = j === run.length - 1 ? akhir : s.t + JAM;
      const naik = j === 0 ? 8 * MENIT : 5 * MENIT;
      const turun = j === run.length - 1 ? 12 * MENIT : 5 * MENIT;
      titik.push([a + naik, s.hujan]);
      titik.push([(a + naik + b - turun) / 2, s.hujan * (0.8 + 0.4 * rng())]);
      titik.push([b - turun, s.hujan]);
    }
    titik.push([akhir, 0]);
    this._sisipKejadian(this._kejadianDariTitik(titik, 'alam', [rng(), rng(), rng()]));
  }

  _kejadianDariTitik(titik, sumber, acak) {
    const D = AMBANG_DERAS_MM;
    const mulai = titik[0][0];
    const akhir = titik[titik.length - 1][0];
    let puncak = 0;
    let totalMm = 0;
    let anchor = null;
    let durasiDeras = 0;
    for (let i = 1; i < titik.length; i++) {
      const [t0, a] = titik[i - 1];
      const [t1, b] = titik[i];
      const dt = t1 - t0;
      if (a > puncak) puncak = a;
      if (b > puncak) puncak = b;
      totalMm += (((a + b) / 2) * dt) / JAM;
      if (a >= D && b >= D) {
        durasiDeras += dt;
        if (anchor === null) anchor = t0;
      } else if (a >= D || b >= D) {
        const tc = t0 + ((D - a) / (b - a)) * dt;
        durasiDeras += a >= D ? tc - t0 : t1 - tc;
        if (anchor === null) anchor = a >= D ? t0 : tc;
      }
    }
    const [g1, g2, g3] = acak;
    return {
      id: `KJ-${++this._nomor}`,
      sumber,
      mulai,
      akhir,
      titik,
      puncak,
      totalMm,
      anchor: anchor === null ? mulai : anchor,
      durasiDeras,
      // Amplitudo prekursor (asumsi): turun tekanan, naik titik embun, hembusan
      A: (0.7 + 0.085 * puncak) * (0.75 + 0.5 * g1),
      B: (0.5 + 0.045 * puncak) * (0.75 + 0.5 * g2),
      G: (1.2 + 0.2 * puncak) * (0.7 + 0.6 * g3),
      acak,
    };
  }

  _sisipKejadian(e) {
    const ev = this.kejadian;
    let i = ev.length;
    while (i > 0 && ev[i - 1].mulai > e.mulai) i--;
    ev.splice(i, 0, e);
    if (i < this._iDekat) this._iDekat = i;
  }

  _awanSlot(t) {
    const sl = this.slot;
    const x = (t - sl[0].t) / JAM - 0.5;
    const i = Math.floor(x);
    if (i < 0) return sl[0].awan;
    if (i >= sl.length - 1) return sl[sl.length - 1].awan;
    const s = (1 - Math.cos(Math.PI * (x - i))) / 2;
    return sl[i].awan + (sl[i + 1].awan - sl[i].awan) * s;
  }

  _indeksSlot(t) {
    const i = Math.floor((t - this.slot[0].t) / JAM);
    return batas(i, 0, this.slot.length - 1);
  }

  /** Komponen deterministik dari garis waktu pada waktu t (tanpa derau). */
  _komponen(t, out) {
    out.awanDasar = this._awanSlot(t);
    out.rz = this.slot[this._indeksSlot(t)].rz;
    let hujan = 0;
    let dP = 0;
    let dTd = 0;
    let hemb = 0;
    let awanMin = 0;
    const ev = this.kejadian;
    let i = this._iDekat;
    while (i < ev.length && ev[i].akhir + 6 * JAM < t) i++;
    this._iDekat = i;
    for (; i < ev.length; i++) {
      const e = ev[i];
      if (e.mulai - 3 * JAM > t) break;
      if (t >= e.mulai && t < e.akhir) {
        const v = intensitasPada(e.titik, t);
        if (v > hujan) hujan = v;
      }
      // Tekanan: turun ±3 jam sebelum inti hujan, lonjakan "mesohigh" saat hujan, pulih setelahnya
      const u = (t - e.anchor) / JAM;
      if (u >= -3) {
        if (u < 0) dP -= e.A * ((u + 3) / 3) ** 1.4;
        else {
          const pasca = t > e.akhir ? Math.exp(-(t - e.akhir) / JAM) : 1;
          dP += -e.A * Math.exp(-u / 0.2) + 0.45 * e.A * (1 - Math.exp(-u / 0.15)) * pasca;
        }
      }
      // Titik embun naik 2 jam sebelum hujan (aliran udara lembap), meluruh setelahnya
      const v = (t - e.mulai) / JAM;
      if (v >= -2) {
        if (v < 0) dTd += (e.B * (v + 2)) / 2;
        else if (t <= e.akhir) dTd += e.B;
        else dTd += e.B * Math.exp(-(t - e.akhir) / (2 * JAM));
      }
      // Hembusan angin (gust front) ±6 menit sebelum inti hujan
      if (u > -0.8 && u < 0.6) hemb += e.G * Math.exp(-(((u + 0.1) / 0.22) ** 2));
      // Awan: menebal 2 jam sebelum hujan, tebal saat hujan, menipis setelahnya
      let a = 0;
      if (v >= -2 && v < 0) a = 0.5 + 0.45 * (1 + v / 2);
      else if (v >= 0 && t <= e.akhir) a = e.puncak >= AMBANG_DERAS_MM ? 0.96 : 0.9;
      else if (t > e.akhir && t < e.akhir + JAM) a = 0.85 - (0.3 * (t - e.akhir)) / JAM;
      if (a > awanMin) awanMin = a;
    }
    out.hujan = hujan;
    out.dP = dP;
    out.dTd = dTd;
    out.hembusan = hemb;
    out.awanMin = awanMin;
    return out;
  }

  _faktor(dt) {
    if (dt === this._dtCache) return this._f;
    const f = this._f;
    const aAwan = Math.exp(-dt / (40 * MENIT));
    const aAngin = Math.exp(-dt / (20 * MENIT));
    f.aAwan = aAwan; f.sAwan = 0.04 * Math.sqrt(1 - aAwan * aAwan);
    f.aAngin = aAngin; f.sAngin = 0.45 * Math.sqrt(1 - aAngin * aAngin);
    f.basah = 1 - Math.exp(-dt / (6 * JAM));
    f.cepat = Math.exp(-dt / ASUMSI_CUACA.BLEND_CEPAT_DTK);
    f.lambat = Math.exp(-dt / ASUMSI_CUACA.BLEND_LAMBAT_DTK);
    f.suhuKering = 1 - Math.exp(-dt / (50 * MENIT));
    f.suhuHujan = 1 - Math.exp(-dt / (25 * MENIT));
    this._dtCache = dt;
    return f;
  }

  /**
   * Maju dt detik sampai waktu t; mengembalikan observabel stasiun cuaca (objek dipakai ulang).
   * @returns {{t:number, kategori:string, hujanMmJam:number, awan:number, suhuUdara:number, kelembapan:number, tekananHpa:number,
   *            anginMs:number, hembusanMs:number, radiasi:number, siang:boolean, faktorCahaya:number, titikEmbun:number, basah:number}}
   */
  maju(dt, t) {
    if (!(dt > 0) || !Number.isFinite(t)) return this.nilai;
    this.t = t;
    this._pastikanLookahead(t);
    const m = this._iklim();
    const jam = jamDari(t);
    const k = this._komponen(t, this._k);
    const f = this._faktor(dt);
    const r = this.rngDerau;

    this._basah += (k.rz - this._basah) * f.basah;
    const o = this._ofs;
    o.awan *= f.cepat; o.tekanan *= f.cepat; o.td *= f.cepat; o.angin *= f.cepat;
    const ol = this._ofsL;
    ol.tekanan *= f.lambat; ol.td *= f.lambat; ol.angin *= f.lambat;

    this._ouAwan = ou(this._ouAwan, f.aAwan, f.sAwan, r);
    this._ouAngin = ou(this._ouAngin, f.aAngin, f.sAngin, r);
    this._akumLambat += dt;
    if (this._akumLambat >= 60) {
      // Proses lambat & derau sensor diperbarui per menit (sample-and-hold)
      const d = this._akumLambat;
      this._akumLambat = 0;
      const aP = Math.exp(-d / (30 * JAM));
      const aTd = Math.exp(-d / (12 * JAM));
      const aT = Math.exp(-d / (24 * JAM));
      this._ouTekanan = ou(this._ouTekanan, aP, 0.8 * Math.sqrt(1 - aP * aP), r);
      this._ouTd = ou(this._ouTd, aTd, 0.6 * Math.sqrt(1 - aTd * aTd), r);
      this._ouSuhu = ou(this._ouSuhu, aT, 0.5 * Math.sqrt(1 - aT * aT), r);
      this._nP = 0.05 * gauss(r); // (asumsi) derau barometer ±0,05 hPa
      this._nT = 0.06 * gauss(r); // (asumsi) derau termometer ±0,06 °C
      this._nRh = 0.5 * gauss(r); // (asumsi) derau higrometer ±0,5 %
      this._nW = 0.15 * gauss(r); // (asumsi) derau anemometer ±0,15 m/s
    }

    const awan = batas(Math.max(k.awanDasar, k.awanMin) + this._ouAwan + o.awan, 0, 1);
    const hujan = k.hujan;
    const el = elevasi(jam);
    const radiasi = el > 0 ? 1000 * el ** 1.2 * (1 - 0.75 * awan ** 1.4) * (1 - 0.3 * Math.min(1, hujan / 10)) : 0;

    let td = m.titikEmbun + this._ouTd + 0.7 * this._basah + k.dTd + o.td + ol.td;
    const D = kurvaHarian(jam);
    const tKering = m.suhuMin + (m.suhuMaks - m.suhuMin) * D * (1 - 0.55 * awan) + 0.9 * awan * (1 - D) + this._ouSuhu;
    let teq = tKering;
    if (hujan > 0.05) {
      // Hujan mendinginkan udara menuju suhu bola basah + aliran turun (downdraft)
      const w = Math.min(1, hujan / 8);
      teq -= w * (0.6 * Math.max(0, tKering - td) + 0.8);
    }
    this._suhu += (teq - this._suhu) * (hujan >= AMBANG_HUJAN_MM ? f.suhuHujan : f.suhuKering);
    if (hujan > 0.05) {
      const w = Math.min(1, hujan / 3);
      td += w * Math.max(0, this._suhu - 0.4 - td); // udara mendekati jenuh saat hujan
    }
    td = Math.min(td, this._suhu - 0.2);
    const rh = 100 * Math.exp((17.625 * td) / (243.04 + td) - (17.625 * this._suhu) / (243.04 + this._suhu));
    const p = m.tekanan + pasangSurut(jam) + this._ouTekanan - 1.4 * this._basah + k.dP + o.tekanan + ol.tekanan;
    const angin = m.anginDasar + m.anginBayu * bayu(jam) + 0.6 * this._basah + this._ouAngin + k.hembusan + 0.08 * hujan + o.angin + ol.angin;

    const n = this.nilai;
    n.t = t;
    n.hujanMmJam = hujan;
    n.awan = awan;
    n.suhuUdara = angka(this._suhu + this._nT, 28);
    n.kelembapan = batas(angka(rh + this._nRh, 80), 30, 100);
    n.tekananHpa = angka(p + this._nP, 1010);
    n.anginMs = Math.max(0, angka(angin + this._nW, 1.5));
    n.hembusanMs = n.anginMs * 1.45 + 0.4 + 0.5 * k.hembusan;
    n.radiasi = angka(radiasi, 0);
    n.siang = el > 0;
    n.faktorCahaya = batas(n.radiasi / 1000, 0, 1);
    n.titikEmbun = angka(td, 23);
    n.kategori = kategoriDariNilai(hujan, awan);
    n.basah = this._basah;
    return n;
  }

  // ---------- Modifikasi garis waktu (skenario & musim) ----------
  _cuplik(t) {
    const k = this._komponen(t, {});
    return { awan: Math.max(k.awanDasar, k.awanMin), dP: k.dP, dTd: k.dTd, hemb: k.hembusan };
  }

  /** Observabel tetap kontinu: selisih sebelum/sesudah perubahan disimpan sebagai offset yang meluruh. */
  _sambung(a, b) {
    const o = this._ofs;
    o.awan += a.awan - b.awan;
    o.tekanan += a.dP - b.dP;
    o.td += a.dTd - b.dTd;
    o.angin += a.hemb - b.hemb;
  }

  /** Kejadian yang sedang/akan berlangsung diakhiri paling lambat tStop (turun bertahap 10 menit). */
  _akhiriKejadian(e, tKini, tStop) {
    const tTurun = Math.max(tKini, tStop - 10 * MENIT);
    if (tTurun <= e.mulai) return null;
    if (e.akhir <= tStop) return e;
    const iTurun = intensitasPada(e.titik, tTurun);
    const titik = e.titik.filter((p) => p[0] < tTurun);
    titik.push([tTurun, iTurun], [Math.max(tStop, tTurun + 60), 0]);
    const baru = this._kejadianDariTitik(titik, e.sumber, e.acak);
    baru.id = e.id;
    return baru;
  }

  /**
   * Bersihkan kejadian: yang berlangsung di tKini diakhiri ≤ tStop, yang mulai ≥ tKini dihapus
   * kecuali yang berakhir sebelum tSimpanSampai (dipertahankan apa adanya).
   */
  _bersihkanKejadian(tKini, tStop, tSimpanSampai = -Infinity) {
    const hasil = [];
    for (const e of this.kejadian) {
      if (e.akhir <= tKini) hasil.push(e);
      else if (e.mulai < tKini) {
        const b = this._akhiriKejadian(e, tKini, tStop);
        if (b) hasil.push(b);
      } else if (e.akhir <= tSimpanSampai) hasil.push(e);
    }
    this.kejadian = hasil;
    this._iDekat = 0;
  }

  _potongSlotSetelah(i) {
    this.slot.length = i + 1;
    this._tSlotBerikut = this.slot[i].t + JAM;
    this._run = [];
  }

  _dorongSlot(kode, awan, hujan, rz) {
    this.slot.push({ t: this._tSlotBerikut, kode, awan, hujan, rz });
    this._tSlotBerikut += JAM;
  }

  /**
   * Skenario hujan deras: inti hujan mulai ±90 menit lagi selama ±2 jam, dengan prekursor fisik
   * (tekanan turun, kelembapan & awan naik) yang mulai berkembang SEKARANG.
   */
  sisipkanHujanDeras(t, rng, o = {}) {
    const A = ASUMSI_CUACA;
    const sebelum = this._cuplik(t);
    const tOn = t + angka(o.tundaMnt, A.SKENARIO_TUNDA_MNT) * MENIT;
    const tOff = tOn + angka(o.durasiMnt, A.SKENARIO_DURASI_MNT) * MENIT;
    const tSelesai = tOff + A.SKENARIO_EKOR_MNT * MENIT;
    const [i0, i1] = A.SKENARIO_PUNCAK_MM;
    const I = angka(o.intensitasMm, i0 + (i1 - i0) * rng());
    const titik = [
      [tOn - 4 * MENIT, 0], [tOn + 4 * MENIT, 0.75 * I], [tOn + 15 * MENIT, I], [tOn + 55 * MENIT, 1.15 * I],
      [tOff - 20 * MENIT, I], [tOff - 5 * MENIT, 0.6 * I], [tOff + 3 * MENIT, 6], [tOff + 15 * MENIT, 3],
      [tSelesai - 8 * MENIT, 1.5], [tSelesai, 0],
    ];
    // Hujan yang sedang turun reda ≤ 20 menit; kejadian lain di depan dihapus (dibangkitkan ulang)
    this._bersihkanKejadian(t, Math.min(t + 20 * MENIT, tOn - 30 * MENIT));
    const i = this._indeksSlot(t);
    const sk = this.slot[i];
    if (sk.kode < K.HUJAN_RINGAN) { sk.kode = K.MENDUNG; sk.awan = Math.max(sk.awan, 0.75); }
    this._potongSlotSetelah(i);
    while (this._tSlotBerikut < tSelesai) {
      const a = this._tSlotBerikut;
      const b = a + JAM;
      const deras = a < tOff && b > tOn;
      const ringan = !deras && a < tSelesai && b > tOn - 5 * MENIT;
      if (deras) this._dorongSlot(K.HUJAN_DERAS, 0.97, I, 1);
      else if (ringan) this._dorongSlot(K.HUJAN_RINGAN, 0.92, 3, 1);
      else this._dorongSlot(K.MENDUNG, 0.86 + 0.04 * rng(), 0, 1);
    }
    const e = this._kejadianDariTitik(titik, 'skenario', [0.6 + 0.4 * rng(), 0.6 + 0.4 * rng(), 0.6 + 0.4 * rng()]);
    this._sisipKejadian(e);
    this._kodeAkhir = K.MENDUNG;
    this._pastikanLookahead(t);
    this._sambung(sebelum, this._cuplik(t));
    return {
      tMulaiHujan: e.mulai, tMulaiDeras: e.anchor, tSelesaiDeras: e.anchor + e.durasiDeras, tSelesai: e.akhir,
      puncakMm: e.puncak, totalMm: e.totalMm, durasiDerasJam: e.durasiDeras / JAM,
    };
  }

  /** Skenario mendung tebal ±6 jam siang (mulai ±15 menit lagi bila masih pagi–siang, selain itu besok 08.00). */
  sisipkanMendung(t, rng, o = {}) {
    const durasi = angka(o.durasiJam, ASUMSI_CUACA.MENDUNG_JAM) * JAM;
    const jam = jamDari(t);
    let tA;
    if (jam >= 5.5 && jam <= 12.25) tA = t + 15 * MENIT;
    else tA = Math.floor(t / HARI) * HARI + 8 * JAM + (jam > 8 ? HARI : 0);
    const tB = tA + durasi;
    const sebelum = this._cuplik(t);
    // Kejadian sebelum jendela (−1 jam) dipertahankan; yang menyentuh jendela & setelahnya dihapus
    this._bersihkanKejadian(t, Math.min(tA, t + 20 * MENIT), tA - JAM);
    const iA = this._indeksSlot(Math.max(t, tA));
    this._potongSlotSetelah(iA);
    const sA = this.slot[iA];
    if (tA - sA.t < 0.5 * JAM) { sA.kode = K.MENDUNG; sA.awan = 0.93 + 0.04 * rng(); sA.rz = 1; }
    while (this._tSlotBerikut < tB) this._dorongSlot(K.MENDUNG, 0.93 + 0.04 * rng(), 0, 1);
    this._kodeAkhir = K.MENDUNG;
    this._pastikanLookahead(t);
    this._sambung(sebelum, this._cuplik(t));
    return { tMulai: tA, tSelesai: tB };
  }

  /** Skenario cerah: hujan yang sedang turun reda ±15 menit, lalu cerah ±12 jam. */
  sisipkanCerah(t, rng, o = {}) {
    const durasi = angka(o.durasiJam, ASUMSI_CUACA.CERAH_JAM) * JAM;
    const sebelum = this._cuplik(t);
    this._bersihkanKejadian(t, t + 15 * MENIT);
    const i = this._indeksSlot(t);
    const s = this.slot[i];
    s.kode = K.CERAH; s.awan = 0.1 + 0.08 * rng(); s.rz = 0;
    this._potongSlotSetelah(i);
    while (this._tSlotBerikut < t + durasi) this._dorongSlot(K.CERAH, 0.06 + 0.12 * rng(), 0, 0);
    this._kodeAkhir = K.CERAH;
    this._rezim = 0;
    this._pastikanLookahead(t);
    this._sambung(sebelum, this._cuplik(t));
    return { tMulai: t, tSelesai: t + durasi };
  }

  /** Ganti musim: garis waktu setelah ±3 jam dibangkitkan ulang dengan statistik musim baru. */
  aturMusim(musim, t) {
    const baru = musim === 'kemarau' ? 'kemarau' : 'hujan';
    if (baru === this.musim) return false;
    const mLama = this._iklim();
    let potong = t + 3 * JAM;
    for (const e of this.kejadian) if (e.mulai < potong && e.akhir > potong) potong = e.akhir;
    const i = this._indeksSlot(potong);
    this.kejadian = this.kejadian.filter((e) => e.mulai < this.slot[i].t + JAM);
    this._iDekat = 0;
    this._potongSlotSetelah(i);
    this._kodeAkhir = this.slot[i].kode >= K.HUJAN_RINGAN ? K.MENDUNG : this.slot[i].kode;
    this.musim = baru;
    const mBaru = this._iklim();
    const jam = jamDari(t);
    const ol = this._ofsL;
    ol.tekanan += mLama.tekanan - mBaru.tekanan;
    ol.td += mLama.titikEmbun - mBaru.titikEmbun;
    ol.angin += mLama.anginDasar + mLama.anginBayu * bayu(jam) - (mBaru.anginDasar + mBaru.anginBayu * bayu(jam));
    this._pastikanLookahead(t);
    return true;
  }
}

// =============================================================
// Format teks (id-ID)
// =============================================================
function fmt(x, d = 1) {
  if (!Number.isFinite(x)) return '–';
  const s = Math.abs(x).toFixed(d).replace('.', ',');
  return x < 0 && Number(s.replace(',', '.')) !== 0 ? `−${s}` : s;
}
function fmtTanda(x, d = 1) {
  if (!Number.isFinite(x)) return '–';
  return `${x < 0 ? '−' : '+'}${Math.abs(x).toFixed(d).replace('.', ',')}`;
}
function persen(p) {
  return `${Math.round(angka(p, 0) * 100)}%`;
}
/** "14.30" (dibulatkan ke 10 menit); "besok 08.00" bila beda hari. */
function jamMenit(tAbs, tKini) {
  const tb = Math.round(tAbs / 600) * 600;
  const j = jamDari(tb);
  const h = Math.floor(j + 1e-9) % 24;
  const m = Math.round((j - Math.floor(j + 1e-9)) * 60) % 60;
  const selisihHari = Math.floor(tb / HARI) - Math.floor(tKini / HARI);
  const awalan = selisihHari === 1 ? 'besok ' : selisihHari > 1 ? `H+${selisihHari} ` : '';
  return `${awalan}${String(h).padStart(2, '0')}.${String(m).padStart(2, '0')}`;
}

// =============================================================
// Dampak & rekomendasi (estimasi generik untuk UI/operator — bukan fisika engine)
// =============================================================
const LABEL_PERINGATAN = {
  HUJAN_DERAS: 'Hujan deras',
  MENDUNG_EKSTREM: 'Mendung ekstrem berkepanjangan',
  SUHU_DINGIN: 'Suhu udara dingin',
};
const PRIORITAS = { HUJAN_DERAS: 0, MENDUNG_EKSTREM: 1, SUHU_DINGIN: 2 };
const r2 = (x) => Math.round(angka(x, 0) * 100) / 100;

/** (asumsi) hujan deras 2 jam ≈ 40–50 mm: ΔpH −0,4…−0,9, Δsuhu −2…−4 °C, ΔDO −0,5…−1,5 mg/L. */
export function dampakHujanDeras(intensitasMm, durasiJam) {
  const R = Math.max(0, angka(intensitasMm, 20)) * Math.max(0.25, angka(durasiJam, 1.5));
  return {
    dPh: r2(-batas(0.25 + 0.012 * R, 0.3, 1.0)),
    dSuhu: r2(-batas(1.2 + 0.045 * R, 1.5, 4.5)),
    dDo: r2(-batas(0.3 + 0.018 * R, 0.4, 1.8)),
    curahMm: Math.round(R),
  };
}
/** (asumsi) mendung tebal: fotosintesis turun → DO & pH siang lebih rendah, pemanasan berkurang. */
export function dampakMendung(durasiJam) {
  const d = Math.max(1, angka(durasiJam, 4));
  return { dPh: r2(-batas(0.1 + 0.03 * d, 0.15, 0.4)), dSuhu: r2(-batas(0.5 + 0.15 * d, 0.8, 1.8)), dDo: r2(-batas(0.6 + 0.15 * d, 0.8, 1.8)) };
}
/** (asumsi) udara < 24 °C: air kolam mendingin, kelarutan O₂ naik sedikit. */
export function dampakDingin(suhuMin) {
  const s = angka(suhuMin, 23.5);
  return { dPh: -0.05, dSuhu: r2(-batas(0.4 * (26.5 - s), 0.6, 2.5)), dDo: 0.2 };
}

// =============================================================
// Cuaca — modul simulasi (kontrak SPEC §4.3)
// =============================================================
/**
 * ctx = { buatRng(label), waktu(), notif(obj), mqtt(topik, arah, payload, retain), log(level, teks, sumber),
 *         peristiwa(nama, data), sarankanKecepatan(nilai, alasan), selesaikanNotif?(kunci, catatan) }
 */
export class Cuaca {
  constructor(ctx, opsi = {}) {
    this.ctx = ctx || {};
    const buat = typeof this.ctx.buatRng === 'function' ? (l) => this.ctx.buatRng(l) : (l) => buatRng(20261211, l);
    this.rng = buat('cuaca');
    this.opsi = {
      musim: 'hujan',
      lokasi: 'Kawasan Tambak Pantura Jawa Barat (contoh)',
      awalTenangJam: ASUMSI_CUACA.AWAL_TENANG_JAM,
      pemanasanJam: ASUMSI_CUACA.PEMANASAN_JAM,
      ambangDeras: angka(INFO_MODEL_CUACA.ambang?.deras3j, 0.55), // peringatan hujan deras bila P(deras ≤ 3 jam) ≥ ambang
      ambangLepas: angka(INFO_MODEL_CUACA.ambang?.lepas, 0.35), // histeresis pembatalan
      jamAerasi: 2, // engine: AERATION_ALERT bila peringatan mulai ≤ 2 jam
      ...opsi,
    };
    this.opsi.musim = this.opsi.musim === 'kemarau' ? 'kemarau' : 'hujan';
    const t0 = angka(typeof this.ctx.waktu === 'function' ? this.ctx.waktu() : NaN, T_MULAI);
    const tAwal = t0 - Math.max(3.5, angka(this.opsi.pemanasanJam, 6)) * JAM;
    this.proses = new ProsesCuaca({
      rng: this.rng, rngDerau: buat('cuaca-derau'), musim: this.opsi.musim, tAwal,
      tenangSampai: t0 + angka(this.opsi.awalTenangJam, 0) * JAM,
    });
    this.rngSkenario = buat('cuaca-skenario');

    /** Kondisi saat ini (kebenaran simulasi yang juga "terukur" stasiun cuaca mini gateway) */
    this.kondisi = {
      kategori: 'CERAH', label: 'Cerah', ikon: '☀️',
      hujanMmJam: 0, awan: 0.2, suhuUdara: 29, kelembapan: 72, tekananHpa: 1009, anginMs: 2.5, hembusanMs: 3.5,
      radiasi: 400, siang: true, faktorCahaya: 0.4, titikEmbun: 23, trenTekanan3j: 0, curahHariIniMm: 0,
    };
    /** Prakiraan 24 jam ke depan per jam (diperbarui tiap INTERVAL.PRAKIRAAN_DTK) */
    this.prakiraan = Array.from({ length: 24 }, (_, i) => ({
      jamKe: i + 1, tAbs: t0 + (i + 1) * JAM, kategori: 'CERAH', peluangHujan: 0.1, peluangHujanDeras: 0.03, hujanMmJam: 0, suhuUdara: 29, awan: 0.2,
    }));
    this.ringkasPrakiraan = {
      tDiperbarui: null, peluangHujan3j: 0, peluangDeras3j: 0, suhuMin: null, suhuMaks: null, totalHujanMm: 0, jamHujanPertama: null,
    };
    /**
     * Peringatan utama (memicu AERATION_ALERT di engine bila HUJAN_DERAS/MENDUNG_EKSTREM & mulaiDalamJam ≤ 2):
     * null | { id, jenis:'HUJAN_DERAS'|'MENDUNG_EKSTREM'|'SUHU_DINGIN', status:'DIPRAKIRAKAN'|'BERLANGSUNG', label,
     *          mulaiDalamJam, durasiJam, keyakinan:0..1, dampak:{dPh, dSuhu, dDo}, rekomendasi:string[],
     *          tTerbit, tMulai, tSelesaiPerkiraan, judul, ringkas, sumber }
     */
    this.peringatan = null;
    /** Semua peringatan aktif (urut: paling mendesak dulu) */
    this.peringatanDaftar = [];
    /** Riwayat peringatan yang sudah berakhir (maks 50, terbaru di depan) */
    this.peringatanSelesai = [];
    /** Evaluasi akurasi prakiraan peluang hujan 1 jam terhadap kejadian aktual (bergulir) */
    this.akurasi = {
      brier: null, hitRate: null, falseAlarm: null, n: 0, pofd: null, csi: null, ambang: 0.5, kejadian: 0, brierKlim: null, skill: null,
      peringatan: { dikeluarkan: 0, terbukti: 0, palsu: 0, terlewat: 0, leadRataMnt: null, leadMinMnt: null },
    };
    /** Riwayat observasi tiap 10 menit (maks 1008 = 7 hari) */
    this.riwayat = [];
    this.model = {
      ...INFO_MODEL_CUACA,
      fitur: INFO_MODEL_CUACA.fitur.slice(),
      intervalDtk: INTERVAL.PRAKIRAAN_DTK || 600,
      lokasi: this.opsi.lokasi,
    };
    this.skenarioAktif = null;
    this.versi = 0;

    // Internal
    this._t = tAwal;
    this._senyap = true;
    this._maksBucket = 0;
    this._hariCurah = Math.floor(tAwal / HARI);
    this._aktif = { HUJAN_DERAS: null, MENDUNG_EKSTREM: null, SUHU_DINGIN: null };
    this._tAkhirTerakhir = { HUJAN_DERAS: -Infinity, MENDUNG_EKSTREM: -Infinity, SUHU_DINGIN: -Infinity };
    this._tDerasTerakhir = -Infinity;
    this._tHujanTerakhir = -Infinity;
    this._nomor = 0;
    this._pending = [];
    this._ak = { n: 0, sse: 0, o: 0, hit: 0, meleset: 0, palsu: 0, benar: 0 };
    this._lead = [];
    this._prakiraanTerakhir = null;

    // Pemanasan: stasiun merekam beberapa jam sebelum demo (tanpa notifikasi)
    const langkahP = 60;
    for (let t = tAwal + langkahP; t <= t0 + 1e-9; t += langkahP) this.langkah(langkahP, t);
    if (this._t < t0) this.langkah(t0 - this._t, t0);
    this._senyap = false;
    for (const w of this.peringatanDaftar) this._umumkan(w, 'BARU');
  }

  get musim() {
    return this.opsi.musim;
  }

  // ---------- Langkah simulasi ----------
  langkah(dt, t) {
    if (!(dt > 0) || !Number.isFinite(t) || t <= this._t) return;
    const tLama = this._t;
    this._t = t;
    const n = this.proses.maju(dt, t);
    this._salinKondisi(n, dt, t);
    if (n.hujanMmJam > this._maksBucket) this._maksBucket = n.hujanMmJam;
    this._cekHujanTeramati(t, n);
    const RIW = ASUMSI_CUACA.RIWAYAT_DTK;
    const PRK = INTERVAL.PRAKIRAAN_DTK || 600;
    if (Math.floor(t / RIW) > Math.floor(tLama / RIW)) this._catatObservasi(t);
    if (Math.floor(t / PRK) > Math.floor(tLama / PRK)) this._perbaruiPrakiraan(t);
    this._hitungMundur(t);
    if (Math.floor(t / JAM) > Math.floor(tLama / JAM)) this._ringkasanJam(t);
  }

  _salinKondisi(n, dt, t) {
    const k = this.kondisi;
    k.kategori = n.kategori;
    const info = INFO_KATEGORI_CUACA[n.kategori];
    k.label = info.label;
    k.ikon = info.ikon;
    k.hujanMmJam = n.hujanMmJam;
    k.awan = n.awan;
    k.suhuUdara = n.suhuUdara;
    k.kelembapan = n.kelembapan;
    k.tekananHpa = n.tekananHpa;
    k.anginMs = n.anginMs;
    k.hembusanMs = n.hembusanMs;
    k.radiasi = n.radiasi;
    k.siang = n.siang;
    k.faktorCahaya = n.faktorCahaya;
    k.titikEmbun = n.titikEmbun;
    const hari = Math.floor(t / HARI);
    if (hari !== this._hariCurah) { this._hariCurah = hari; k.curahHariIniMm = 0; }
    k.curahHariIniMm += (n.hujanMmJam * dt) / JAM;
  }

  /** Pengaruh cuaca ke fisika kolam (dipakai engine tiap langkah) */
  pengaruhKolam() {
    const k = this.kondisi;
    return {
      faktorCahaya: k.faktorCahaya, // 0..1 = elevasi matahari × atenuasi awan/hujan (fotosintesis → DO & pH siang)
      hujanEfektif: batas(k.hujanMmJam / 20, 0, 1), // 0..1 (pengenceran, pH turun, suhu turun)
      suhuUdara: k.suhuUdara,
      anginMs: k.anginMs, // pertukaran gas permukaan
      hujanMmJam: k.hujanMmJam,
      awan: k.awan,
      siang: k.siang,
    };
  }

  /** true bila ada peringatan HUJAN_DERAS/MENDUNG_EKSTREM yang mulai ≤ jamMaks (dasar AERATION_ALERT PRD §7). */
  perluAerasiAntisipatif(jamMaks = this.opsi.jamAerasi) {
    for (const w of this.peringatanDaftar) {
      if ((w.jenis === 'HUJAN_DERAS' || w.jenis === 'MENDUNG_EKSTREM') && w.mulaiDalamJam <= jamMaks) return true;
    }
    return false;
  }

  // ---------- Observasi 10 menit & akurasi ----------
  _catatObservasi(t) {
    const k = this.kondisi;
    const lalu3 = this._cariRiwayat(t - 3 * JAM);
    const e = {
      t, kategori: k.kategori, hujanMmJam: r2(k.hujanMmJam), suhuUdara: r2(k.suhuUdara), tekananHpa: r2(k.tekananHpa),
      kelembapan: r2(k.kelembapan), awan: r2(k.awan), anginMs: r2(k.anginMs), hujanMaks: r2(this._maksBucket),
      siang: k.siang, peluang1j: null, peluangDeras3j: null,
    };
    // Nilai fitur memakai presisi penuh (bukan versi bulat untuk tampilan)
    e._f = { tekananHpa: k.tekananHpa, kelembapan: k.kelembapan, suhuUdara: k.suhuUdara, awan: k.awan, hujanMmJam: k.hujanMmJam };
    this.riwayat.push(e);
    if (this.riwayat.length > ASUMSI_CUACA.RIWAYAT_MAKS) this.riwayat.shift();
    this._maksBucket = 0;
    k.trenTekanan3j = lalu3 ? r2(k.tekananHpa - lalu3._f.tekananHpa) : 0;
  }

  /** Entri riwayat terdekat dengan waktu tSasaran (null bila belum ada). */
  _cariRiwayat(tSasaran) {
    const r = this.riwayat;
    if (!r.length) return null;
    let lo = 0;
    let hi = r.length - 1;
    if (tSasaran <= r[0].t) return r[0];
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (r[mid].t <= tSasaran) lo = mid; else hi = mid - 1;
    }
    const a = r[lo];
    const b = r[lo + 1];
    return b && Math.abs(b.t - tSasaran) < Math.abs(a.t - tSasaran) ? b : a;
  }

  _perbaruiPrakiraan(t) {
    const r = this.riwayat;
    if (!r.length) return;
    const kini = r[r.length - 1];
    const lalu1 = this._cariRiwayat(t - JAM);
    const lalu3 = this._cariRiwayat(t - 3 * JAM);
    const jam = jamDari(t);
    const x = hitungFitur(kini._f, lalu1._f, lalu3._f, jam, this.opsi.musim);
    const f = prakirakan(x, { t, jam, musim: this.opsi.musim, suhuKini: kini._f.suhuUdara }, MODEL_AKTIF);
    this._prakiraanTerakhir = f;
    this.prakiraan = f.jam;
    let sMin = Infinity;
    let sMaks = -Infinity;
    let total = 0;
    let pertama = null;
    for (const e of f.jam) {
      if (e.suhuUdara < sMin) sMin = e.suhuUdara;
      if (e.suhuUdara > sMaks) sMaks = e.suhuUdara;
      total += e.hujanMmJam;
      if (pertama === null && e.peluangHujan >= 0.5) pertama = e.jamKe;
    }
    this.ringkasPrakiraan = {
      tDiperbarui: t, peluangHujan3j: f.peluangHujan3j, peluangDeras3j: f.peluangDeras3j,
      suhuMin: r2(sMin), suhuMaks: r2(sMaks), totalHujanMm: r2(total), jamHujanPertama: pertama,
    };
    if (kini.t === t || t - kini.t < 600) {
      kini.peluang1j = r2(f.jam[0].peluangHujan);
      kini.peluangDeras3j = r2(f.peluangDeras3j);
    }
    this._pending.push({ t, p: f.jam[0].peluangHujan });
    this._evaluasiAkurasi(t);
    this._evaluasiPeringatan(t, f);
    this.versi++;
  }

  /** Bandingkan prakiraan peluang hujan 1 jam (dibuat 1 jam lalu) dengan kejadian aktual. */
  _evaluasiAkurasi(t) {
    const r = this.riwayat;
    const ak = this._ak;
    while (this._pending.length && this._pending[0].t + JAM <= t + 1e-6) {
      const rec = this._pending.shift();
      let o = 0;
      for (let i = r.length - 1; i >= 0 && r[i].t > rec.t; i--) {
        if (r[i].t <= rec.t + JAM + 1e-6 && r[i].hujanMaks >= AMBANG_HUJAN_MM) { o = 1; break; }
      }
      ak.n++;
      ak.sse += (rec.p - o) ** 2;
      ak.o += o;
      const ramal = rec.p >= 0.5;
      if (ramal && o) ak.hit++;
      else if (ramal) ak.palsu++;
      else if (o) ak.meleset++;
      else ak.benar++;
    }
    if (!ak.n) return;
    const a = this.akurasi;
    const ob = ak.o / ak.n;
    a.n = ak.n;
    a.kejadian = ak.o;
    a.brier = r2(ak.sse / ak.n * 100) / 100;
    a.brierKlim = Math.round(ob * (1 - ob) * 1e4) / 1e4;
    a.skill = a.brierKlim > 0 ? r2(1 - ak.sse / ak.n / (ob * (1 - ob))) : null;
    a.hitRate = ak.hit + ak.meleset ? r2(ak.hit / (ak.hit + ak.meleset)) : null;
    a.falseAlarm = ak.hit + ak.palsu ? r2(ak.palsu / (ak.hit + ak.palsu)) : null;
    a.pofd = ak.palsu + ak.benar ? r2(ak.palsu / (ak.palsu + ak.benar)) : null;
    a.csi = ak.hit + ak.meleset + ak.palsu ? r2(ak.hit / (ak.hit + ak.meleset + ak.palsu)) : null;
  }

  // ---------- Peringatan dini ----------
  /** Hujan deras teramati (tiap langkah): peringatan → BERLANGSUNG, atau nowcast bila tidak terprakirakan. */
  _cekHujanTeramati(t, n) {
    if (n.hujanMmJam >= AMBANG_HUJAN_MM) this._tHujanTerakhir = t;
    if (n.hujanMmJam < AMBANG_DERAS_MM) return;
    this._tDerasTerakhir = t;
    const w = this._aktif.HUJAN_DERAS;
    const s = this.akurasi.peringatan;
    if (!w) {
      s.terlewat++;
      const durasi = 1.5;
      const d = dampakHujanDeras(n.hujanMmJam, durasi);
      this._terbitkan('HUJAN_DERAS', t, {
        status: 'BERLANGSUNG', tMulai: t, durasiJam: durasi, keyakinan: 1, dampak: d, nowcast: true,
        rekomendasi: this._rekomendasiDeras(t, t, d, true),
      });
      return;
    }
    if (w.status === 'DIPRAKIRAKAN') {
      w.status = 'BERLANGSUNG';
      w.tMulaiAktual = t;
      w.tMulai = t;
      w.mulaiDalamJam = 0;
      const leadMnt = (t - w.tTerbit) / MENIT;
      w.leadMnt = Math.round(leadMnt);
      s.terbukti++;
      this._lead.push(leadMnt);
      s.leadRataMnt = Math.round(this._lead.reduce((a, b) => a + b, 0) / this._lead.length);
      s.leadMinMnt = Math.round(Math.min(...this._lead));
      w.rekomendasi = this._rekomendasiDeras(t, t, w.dampak, true);
      this._log('peringatan', `Hujan deras mulai turun — sesuai peringatan dini ${w.id} (diterbitkan ${w.leadMnt} menit sebelumnya). Aerasi maksimal dipertahankan.`);
      this._mqttPeringatan(w);
      this._peristiwa(w, 'BERLANGSUNG');
      this.versi++;
    }
  }

  _estimasiDeras(t, f) {
    const p = f.jam.slice(0, 6).map((e) => e.peluangHujanDeras);
    let surv = 1;
    let num = 0;
    let den = 0;
    for (let k = 0; k < 4; k++) {
      const w = p[k] * surv;
      num += (k + 0.5) * w;
      den += w;
      surv *= 1 - p[k];
    }
    const mulaiJam = batas(den > 0 ? num / den : 1.5, 0.15, 3);
    const k0 = Math.min(3, Math.floor(mulaiJam));
    const pm = Math.max(p[0], p[1], p[2], p[3]) || 1e-6;
    let dur = 0;
    for (let k = k0; k < 6 && p[k] >= 0.45 * pm; k++) dur++;
    const durasiJam = batas(dur, 1.5, 4);
    const intensitas = angka(MODEL_AKTIF.intensitas?.deras, 22);
    return { tMulai: t + mulaiJam * JAM, durasiJam, intensitas };
  }

  _rekomendasiDeras(t, tMulai, dampak, berlangsung) {
    if (berlangsung) {
      return [
        'Aerasi maksimal aktif selama hujan',
        'Porsi pakan 50% — tunda jadwal pakan hingga hujan reda',
        `Pantau pH tiap 30 menit; siapkan dosing pH-Up (estimasi ΔpH ${fmtTanda(dampak.dPh, 1)})`,
        'Tunda kuras dasar selama hujan',
      ];
    }
    const tAerasi = Math.max(t, tMulai - 30 * MENIT);
    return [
      tAerasi - t <= 10 * MENIT ? 'Aerasi maksimal mulai sekarang' : `Aerasi maksimal mulai ${jamMenit(tAerasi, t)}`,
      'Turunkan porsi pakan ke 50% & tunda jadwal pakan saat hujan',
      `Siapkan larutan pH-Up (kapur dolomit) — estimasi ΔpH ${fmtTanda(dampak.dPh, 1)}`,
      'Tunda kuras dasar selama hujan',
      'Pastikan saluran pelimpas kolam & tutup tangki POC aman dari air hujan',
    ];
  }

  _evaluasiPeringatan(t, f) {
    const L = this.opsi.ambangLepas;
    const A = this.opsi.ambangDeras;

    // --- HUJAN_DERAS ---
    const pD3 = f.peluangDeras3j;
    let w = this._aktif.HUJAN_DERAS;
    if (w) {
      if (w.status === 'DIPRAKIRAKAN') {
        if (pD3 >= L) {
          w.turun = 0;
          const est = this._estimasiDeras(t, f);
          w.tMulai = est.tMulai;
          w.durasiJam = est.durasiJam;
          w.keyakinan = r2(pD3);
          w.dampak = dampakHujanDeras(est.intensitas, est.durasiJam);
          w.rekomendasi = this._rekomendasiDeras(t, w.tMulai, w.dampak, false);
          w.tSelesaiPerkiraan = w.tMulai + w.durasiJam * JAM;
        } else if (++w.turun >= 2) this._akhiri(w, t, 'BATAL');
        if (this._aktif.HUJAN_DERAS === w && t - w.tTerbit > 5 * JAM) this._akhiri(w, t, 'KEDALUWARSA');
      } else if (t - this._tDerasTerakhir >= 30 * MENIT && pD3 < A) {
        this._akhiri(w, t, 'SELESAI');
      } else {
        w.durasiJam = r2(Math.max(w.durasiJam, (t - w.tMulai) / JAM + 0.5));
        w.keyakinan = 1;
        w.tSelesaiPerkiraan = w.tMulai + w.durasiJam * JAM;
      }
    } else if (pD3 >= A && (t - this._tAkhirTerakhir.HUJAN_DERAS >= 30 * MENIT || pD3 >= A + 0.15)) {
      const est = this._estimasiDeras(t, f);
      const d = dampakHujanDeras(est.intensitas, est.durasiJam);
      this.akurasi.peringatan.dikeluarkan++;
      this._terbitkan('HUJAN_DERAS', t, {
        status: 'DIPRAKIRAKAN', tMulai: est.tMulai, durasiJam: est.durasiJam, keyakinan: r2(pD3), dampak: d,
        rekomendasi: this._rekomendasiDeras(t, est.tMulai, d, false),
      });
    }

    // --- MENDUNG_EKSTREM (awan > 0,85 ≥ 4 jam siang; termasuk durasi yang sudah teramati) ---
    const r = this.riwayat;
    let obsJam = 0;
    for (let i = r.length - 1; i >= 0; i--) {
      const e = r[i];
      if (e.awan > 0.85 && e.siang && e.hujanMaks < AMBANG_HUJAN_MM) obsJam += ASUMSI_CUACA.RIWAYAT_DTK / JAM;
      else break;
    }
    let lanjut = 0;
    for (let k = 0; k < 12; k++) {
      const e = f.jam[k];
      const jamS = jamDari(e.tAbs - 1800);
      if (e.awan > 0.82 && jamS >= 6 && jamS < 18 && e.peluangHujanDeras < 0.5) lanjut++;
      else break;
    }
    let runMulai = -1;
    let runPanjang = 0;
    let terbaik = { mulai: -1, panjang: 0 };
    for (let k = 0; k < 24; k++) {
      const e = f.jam[k];
      const jamS = jamDari(e.tAbs - 1800);
      if (e.awan > 0.85 && jamS >= 6 && jamS < 18) {
        if (runMulai < 0) runMulai = k;
        runPanjang++;
        if (runPanjang > terbaik.panjang) terbaik = { mulai: runMulai, panjang: runPanjang };
      } else { runMulai = -1; runPanjang = 0; }
    }
    const hujanKini = t - this._tHujanTerakhir < 20 * MENIT;
    const derasAktif = Boolean(this._aktif.HUJAN_DERAS);
    const syarat1 = obsJam >= 0.5 && obsJam + lanjut >= 4;
    const syarat2 = terbaik.panjang >= 4;
    w = this._aktif.MENDUNG_EKSTREM;
    if (w) {
      if (syarat1 || syarat2) {
        const dur = syarat1 ? obsJam + lanjut : terbaik.panjang;
        w.durasiJam = r2(Math.max(w.status === 'BERLANGSUNG' ? obsJam : 0, dur));
        w.dampak = dampakMendung(w.durasiJam);
        if (syarat1 && w.status !== 'BERLANGSUNG') { w.status = 'BERLANGSUNG'; w.tMulai = t - obsJam * JAM; }
        w.tSelesaiPerkiraan = w.tMulai + w.durasiJam * JAM;
        w.keyakinan = r2(syarat1 ? Math.min(0.95, 0.6 + 0.08 * obsJam) : 0.6);
      } else if (!this.kondisi.siang || this.kondisi.awan < 0.8 || hujanKini || derasAktif) {
        this._akhiri(w, t, 'SELESAI');
      }
    } else if ((syarat1 || syarat2) && !hujanKini && !derasAktif) {
      const berlangsung = syarat1;
      const dur = berlangsung ? obsJam + lanjut : terbaik.panjang;
      const tMulai = berlangsung ? t - obsJam * JAM : t + terbaik.mulai * JAM;
      const d = dampakMendung(dur);
      this._terbitkan('MENDUNG_EKSTREM', t, {
        status: berlangsung ? 'BERLANGSUNG' : 'DIPRAKIRAKAN', tMulai, durasiJam: r2(dur),
        keyakinan: r2(berlangsung ? Math.min(0.95, 0.6 + 0.08 * obsJam) : 0.6), dampak: d,
        rekomendasi: [
          berlangsung || tMulai - t < 30 * MENIT ? 'Aerasi maksimal sekarang (fotosintesis plankton turun)' : `Aerasi maksimal mulai ${jamMenit(tMulai - 30 * MENIT, t)}`,
          'Turunkan porsi pakan ke 50% selama mendung',
          `Pantau DO tiap 30 menit (estimasi ΔDO ${fmtTanda(d.dDo, 1)} mg/L sore hari)`,
          'Tunda pemupukan & penambahan probiotik sampai cerah',
        ],
      });
    }

    // --- SUHU_DINGIN (udara < 24 °C) ---
    let minT = Infinity;
    let kPertama = -1;
    let jumlah = 0;
    for (let k = 0; k < 12; k++) {
      const T = f.jam[k].suhuUdara;
      if (T < minT) minT = T;
      if (T < 24) { jumlah++; if (kPertama < 0) kPertama = k; }
    }
    const obsDingin = this.kondisi.suhuUdara < 24;
    w = this._aktif.SUHU_DINGIN;
    if (w) {
      if (minT >= 24.3 && this.kondisi.suhuUdara >= 24.3) this._akhiri(w, t, 'SELESAI');
      else {
        w.dampak = dampakDingin(Math.min(minT, this.kondisi.suhuUdara));
        w.durasiJam = Math.max(1, jumlah);
        if (obsDingin && w.status !== 'BERLANGSUNG') { w.status = 'BERLANGSUNG'; w.tMulai = t; }
        else if (!obsDingin && w.status === 'DIPRAKIRAKAN' && kPertama >= 0) w.tMulai = f.jam[kPertama].tAbs - 1800;
        w.tSelesaiPerkiraan = w.tMulai + w.durasiJam * JAM;
      }
    } else if ((minT < 24 || obsDingin) && t - this._tAkhirTerakhir.SUHU_DINGIN >= 30 * MENIT) {
      const tMulai = obsDingin || kPertama < 0 ? t : f.jam[kPertama].tAbs - 1800;
      this._terbitkan('SUHU_DINGIN', t, {
        status: obsDingin ? 'BERLANGSUNG' : 'DIPRAKIRAKAN', tMulai, durasiJam: Math.max(1, jumlah),
        keyakinan: r2(batas(0.55 + (24 - Math.min(minT, this.kondisi.suhuUdara)) / 2, 0.55, 0.95)),
        dampak: dampakDingin(Math.min(minT, this.kondisi.suhuUdara)),
        rekomendasi: [
          'Porsi pakan 50% selama suhu air < 24 °C (aturan FR-04)',
          `Geser pakan dini hari ke setelah ${jamMenit(Math.max(t, tMulai) + Math.max(1, jumlah) * JAM, t)} saat suhu naik`,
          'Aerasi normal; pantau suhu air kolam (DS18B20)',
        ],
      });
    }

    this._pilihUtama();
  }

  _terbitkan(jenis, t, data) {
    const w = {
      id: `CW-${String(++this._nomor).padStart(3, '0')}`,
      jenis,
      label: LABEL_PERINGATAN[jenis],
      status: data.status,
      mulaiDalamJam: data.status === 'BERLANGSUNG' ? 0 : r2(Math.max(0, (data.tMulai - t) / JAM)),
      durasiJam: r2(data.durasiJam),
      keyakinan: r2(data.keyakinan),
      dampak: data.dampak,
      rekomendasi: data.rekomendasi,
      tTerbit: t,
      tMulai: data.tMulai,
      tSelesaiPerkiraan: data.tMulai + data.durasiJam * JAM,
      nowcast: Boolean(data.nowcast),
      skenario: this.skenarioAktif && t <= this.skenarioAktif.tSelesai ? this.skenarioAktif.nama : null,
      sumber: data.nowcast ? 'Stasiun cuaca gateway (teramati)' : 'AI Prakiraan Cuaca (lokal)',
      turun: 0,
      judul: '',
      ringkas: '',
    };
    this._teksPeringatan(w, t);
    this._aktif[jenis] = w;
    this._pilihUtama();
    if (!this._senyap) this._umumkan(w, 'BARU');
    this.versi++;
    return w;
  }

  _teksPeringatan(w, t) {
    const d = w.dampak;
    const efek = `pH ${fmtTanda(d.dPh, 1)}, suhu air ${fmtTanda(d.dSuhu, 1)} °C, DO ${fmtTanda(d.dDo, 1)} mg/L`;
    if (w.jenis === 'HUJAN_DERAS') {
      if (w.nowcast) {
        w.judul = 'Hujan deras terdeteksi (tidak terprakirakan)';
        w.ringkas = `Stasiun cuaca gateway mencatat hujan ≥ ${AMBANG_DERAS_MM} mm/jam. Estimasi dampak: ${efek}.`;
      } else {
        w.judul = `Peringatan dini: hujan deras ±${fmt(w.mulaiDalamJam, 1)} jam lagi`;
        w.ringkas = `AI Prakiraan Cuaca: peluang hujan deras ≤ 3 jam ${persen(w.keyakinan)}, perkiraan mulai ±${jamMenit(w.tMulai, t)} selama ±${fmt(w.durasiJam, 1)} jam. Estimasi dampak ke kolam: ${efek}.`;
      }
    } else if (w.jenis === 'MENDUNG_EKSTREM') {
      w.judul = w.status === 'BERLANGSUNG' ? 'Mendung ekstrem berkepanjangan' : `Peringatan dini: mendung ekstrem mulai ±${jamMenit(w.tMulai, t)}`;
      w.ringkas = `Tutupan awan > 85% diperkirakan ±${fmt(w.durasiJam, 1)} jam pada siang hari — fotosintesis turun. Estimasi dampak: ${efek}.`;
    } else {
      w.judul = w.status === 'BERLANGSUNG' ? 'Suhu udara di bawah 24 °C' : `Prakiraan suhu udara < 24 °C mulai ±${jamMenit(w.tMulai, t)}`;
      w.ringkas = `Udara dingin ±${fmt(w.durasiJam, 0)} jam — nafsu makan udang turun. Estimasi dampak: ${efek}.`;
    }
  }

  _akhiri(w, t, alasan) {
    if (this._aktif[w.jenis] !== w) return;
    this._aktif[w.jenis] = null;
    this._tAkhirTerakhir[w.jenis] = t;
    w.statusAkhir = alasan;
    w.tBerakhir = t;
    if (w.jenis === 'HUJAN_DERAS' && !w.nowcast && !w.tMulaiAktual && (alasan === 'BATAL' || alasan === 'KEDALUWARSA')) {
      this.akurasi.peringatan.palsu++;
    }
    this.peringatanSelesai.unshift({
      id: w.id, jenis: w.jenis, label: w.label, statusAkhir: alasan, tTerbit: w.tTerbit, tMulai: w.tMulai,
      tBerakhir: t, keyakinan: w.keyakinan, nowcast: w.nowcast, leadMnt: w.leadMnt ?? null, skenario: w.skenario,
    });
    if (this.peringatanSelesai.length > 50) this.peringatanSelesai.pop();
    this._pilihUtama();
    if (!this._senyap) this._umumkan(w, alasan);
    this.versi++;
  }

  _pilihUtama() {
    const daftar = [];
    for (const j of ['HUJAN_DERAS', 'MENDUNG_EKSTREM', 'SUHU_DINGIN']) if (this._aktif[j]) daftar.push(this._aktif[j]);
    const jm = this.opsi.jamAerasi;
    daftar.sort((a, b) => {
      const ia = a.mulaiDalamJam <= jm ? 0 : 1;
      const ib = b.mulaiDalamJam <= jm ? 0 : 1;
      if (ia !== ib) return ia - ib;
      if (PRIORITAS[a.jenis] !== PRIORITAS[b.jenis]) return PRIORITAS[a.jenis] - PRIORITAS[b.jenis];
      return a.mulaiDalamJam - b.mulaiDalamJam;
    });
    this.peringatanDaftar = daftar;
    this.peringatan = daftar[0] || null;
  }

  _hitungMundur(t) {
    for (const w of this.peringatanDaftar) {
      w.mulaiDalamJam = w.status === 'BERLANGSUNG' ? 0 : Math.max(0, Math.round(((w.tMulai - t) / JAM) * 100) / 100);
    }
  }

  /** Notifikasi + log + MQTT + peristiwa untuk peringatan baru / berakhir (dedupe via kunci). */
  _umumkan(w, status) {
    const kunci = `cuaca-${w.jenis}`;
    if (status === 'BARU') {
      this._teksPeringatan(w, this._t);
      const isi = `${w.ringkas} Rekomendasi: ${w.rekomendasi.join('; ')}.`;
      w._notif = this.ctx.notif?.({
        kategori: 'cuaca', level: w.jenis === 'SUHU_DINGIN' ? 'info' : 'peringatan', judul: w.judul, isi,
        sumber: w.sumber, kunci, jendelaDtk: ASUMSI_CUACA.JENDELA_NOTIF_DTK, aksi: { id: 'ai', label: 'Lihat AI Prakiraan Cuaca' },
      }) || null;
      this._log(w.jenis === 'SUHU_DINGIN' ? 'info' : 'peringatan', `${w.id} ${w.judul} — ${w.ringkas}`);
      this._mqttPeringatan(w);
      this._peristiwa(w, 'BARU');
      return;
    }
    // Berakhir: tandai notifikasi asal selesai, kirim notifikasi penutup (dedupe 1 jam)
    if (typeof this.ctx.selesaikanNotif === 'function') this.ctx.selesaikanNotif(kunci, `Berakhir (${status})`);
    else if (w._notif && !w._notif.selesai) {
      w._notif.selesai = true;
      w._notif.tSelesai = this._t;
      w._notif.catatanSelesai = `Berakhir (${status})`;
    }
    const batal = status === 'BATAL' || status === 'KEDALUWARSA';
    const judul = batal
      ? `Peringatan ${w.label.toLowerCase()} dibatalkan`
      : `${w.label} berakhir`;
    const isi = batal
      ? `Prakiraan terbaru tidak lagi mendukung ${w.label.toLowerCase()} (${w.id}). Aerasi & porsi pakan kembali mengikuti kondisi air.`
      : `${w.id} selesai. Pantau pemulihan pH, suhu, dan DO kolam; aerasi & porsi pakan kembali mengikuti kondisi air.`;
    this.ctx.notif?.({
      kategori: 'cuaca', level: batal ? 'info' : 'aman', judul, isi, sumber: 'AI Prakiraan Cuaca (lokal)',
      kunci: `${kunci}-akhir`, jendelaDtk: JAM, aksi: { id: 'ai', label: 'Lihat AI Prakiraan Cuaca' },
    });
    this._log(batal ? 'info' : 'aman', `${w.id} ${judul}.`);
    this._mqttPeringatan(w, status);
    this._peristiwa(w, status);
  }

  _mqttPeringatan(w, statusAkhir = null) {
    if (this._senyap) return;
    this.ctx.mqtt?.('tambak/sistem/cuaca/peringatan', 'gateway→dashboard', {
      id: w.id, jenis: w.jenis, status: statusAkhir || w.status, mulai_dalam_jam: r2(w.mulaiDalamJam), durasi_jam: r2(w.durasiJam),
      keyakinan: r2(w.keyakinan), dampak: { d_ph: w.dampak.dPh, d_suhu: w.dampak.dSuhu, d_do: w.dampak.dDo },
      sumber: w.nowcast ? 'stasiun' : 'ai_lokal',
    }, true);
  }

  _peristiwa(w, status) {
    if (this._senyap) return;
    this.ctx.peristiwa?.('CUACA_PERINGATAN', { peringatan: this._salinPeringatan(w), status });
  }

  _salinPeringatan(w) {
    const { _notif, turun, ...salinan } = w;
    return { ...salinan, dampak: { ...w.dampak }, rekomendasi: w.rekomendasi.slice() };
  }

  _log(level, teks) {
    if (this._senyap) return;
    this.ctx.log?.(level, teks, 'cuaca');
  }

  _ringkasanJam(t) {
    if (this._senyap) return;
    const k = this.kondisi;
    const rp = this.ringkasPrakiraan;
    this.ctx.mqtt?.('tambak/sistem/cuaca', 'gateway→dashboard', {
      jam: jamMenit(t, t), kategori: k.kategori, suhu_udara: r2(k.suhuUdara), kelembapan: r2(k.kelembapan),
      tekanan_hpa: r2(k.tekananHpa), tren_tekanan_3j: k.trenTekanan3j, angin_ms: r2(k.anginMs), awan: r2(k.awan),
      hujan_mm_jam: r2(k.hujanMmJam), curah_hari_ini_mm: r2(k.curahHariIniMm),
      peluang_hujan_1j: r2(this.prakiraan[0]?.peluangHujan), peluang_hujan_3j: r2(rp.peluangHujan3j), peluang_deras_3j: r2(rp.peluangDeras3j),
      peringatan: this.peringatan ? this.peringatan.jenis : null, model: 'regresi-logistik-lokal', biaya_api_rp: 0,
    }, true);
  }

  // ---------- Skenario & musim ----------
  /**
   * skenario: 'hujanDeras' (inti hujan ±90 menit lagi selama ±2 jam, prekursor fisik mulai sekarang)
   *         | 'mendungPanjang' (mendung tebal ±6 jam siang) | 'cuacaCerah' / 'cerah' (cerah ±12 jam)
   * @returns {{ok:boolean, pesan:string, tMulai?:number, tSelesai?:number}}
   */
  skenario(nama, opsi = {}) {
    const t = this._t;
    const o = opsi || {};
    if (nama === 'hujanDeras') {
      const h = this.proses.sisipkanHujanDeras(t, this.rngSkenario, o);
      this.skenarioAktif = { nama, tMulai: t, tSelesai: h.tSelesai, tMulaiHujan: h.tMulaiHujan, tMulaiDeras: h.tMulaiDeras, tSelesaiDeras: h.tSelesaiDeras, puncakMm: r2(h.puncakMm), totalMm: r2(h.totalMm) };
      const pesan = `Sel konvektif berkembang: hujan deras ±${fmt(h.puncakMm, 0)} mm/jam diperkirakan mulai ±${jamMenit(h.tMulaiDeras, t)} selama ±${fmt(h.durasiDerasJam, 1)} jam. Prekursor (tekanan turun, kelembapan & awan naik) mulai terukur — amati AI Prakiraan memberi peringatan dini.`;
      this._log('peringatan', `Skenario cuaca: ${pesan}`);
      this.ctx.sarankanKecepatan?.(600, 'Skenario hujan deras — diperlambat agar peringatan dini & aerasi antisipatif terlihat');
      this.versi++;
      return { ok: true, pesan, tMulai: h.tMulaiDeras, tSelesai: h.tSelesai };
    }
    if (nama === 'mendungPanjang') {
      const h = this.proses.sisipkanMendung(t, this.rngSkenario, o);
      this.skenarioAktif = { nama, tMulai: h.tMulai, tSelesai: h.tSelesai };
      const pesan = `Mendung tebal (awan > 90%) ±${fmt((h.tSelesai - h.tMulai) / JAM, 0)} jam mulai ${jamMenit(h.tMulai, t)} — fotosintesis turun, DO siang berisiko rendah.`;
      this._log('peringatan', `Skenario cuaca: ${pesan}`);
      if (h.tMulai - t < JAM) this.ctx.sarankanKecepatan?.(600, 'Skenario mendung panjang — diperlambat agar dampak DO terlihat');
      this.versi++;
      return { ok: true, pesan, tMulai: h.tMulai, tSelesai: h.tSelesai };
    }
    if (nama === 'cuacaCerah' || nama === 'cerah') {
      const h = this.proses.sisipkanCerah(t, this.rngSkenario, o);
      this.skenarioAktif = { nama: 'cuacaCerah', tMulai: h.tMulai, tSelesai: h.tSelesai };
      const pesan = `Cuaca dipulihkan: hujan (bila ada) reda ±15 menit, lalu cerah ±${fmt((h.tSelesai - h.tMulai) / JAM, 0)} jam.`;
      this._log('aman', `Skenario cuaca: ${pesan}`);
      this.versi++;
      return { ok: true, pesan, tMulai: h.tMulai, tSelesai: h.tSelesai };
    }
    return { ok: false, pesan: `Skenario cuaca tidak dikenal: ${nama}` };
  }

  /** @param {'hujan'|'kemarau'} musim */
  aturMusim(musim) {
    const baru = musim === 'kemarau' ? 'kemarau' : musim === 'hujan' ? 'hujan' : null;
    if (!baru) return { ok: false, pesan: `Musim tidak dikenal: ${musim}` };
    const berubah = this.proses.aturMusim(baru, this._t);
    this.opsi.musim = baru;
    const pesan = berubah
      ? `${ASUMSI_CUACA.MUSIM[baru].label} diterapkan — pola cuaca mulai ±3 jam ke depan mengikuti statistik musim baru.`
      : `${ASUMSI_CUACA.MUSIM[baru].label} sudah aktif.`;
    if (berubah) this._log('info', pesan);
    this.versi++;
    return { ok: true, pesan };
  }

  /** Ringkasan teks (id-ID) untuk chip header & chatbot. */
  ringkasan() {
    const k = this.kondisi;
    const rp = this.ringkasPrakiraan;
    const w = this.peringatan;
    const teksW = w
      ? ` Peringatan: ${w.label.toLowerCase()}${w.status === 'BERLANGSUNG' ? ' (berlangsung)' : ` ±${fmt(w.mulaiDalamJam, 1)} jam lagi`}.`
      : ' Tidak ada peringatan cuaca.';
    return {
      kategori: k.kategori, label: k.label, ikon: k.ikon, suhuUdara: r2(k.suhuUdara), hujanMmJam: r2(k.hujanMmJam),
      peluangHujan3j: r2(rp.peluangHujan3j), peluangDeras3j: r2(rp.peluangDeras3j), peringatan: w ? w.jenis : null,
      teks: `${k.label}, ${fmt(k.suhuUdara, 1)} °C, kelembapan ${fmt(k.kelembapan, 0)}%, tekanan ${fmt(k.tekananHpa, 1)} hPa`
        + ` (${fmtTanda(k.trenTekanan3j, 1)} hPa/3 jam). Peluang hujan 3 jam ke depan ${persen(rp.peluangHujan3j)}`
        + ` (deras ${persen(rp.peluangDeras3j)}).${teksW}`,
    };
  }
}
