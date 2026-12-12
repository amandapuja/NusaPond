// =============================================================
// limbah.js — Unit Pemisah Limbah Otomatis (PRD FR-19..21, §5.5, §7, §9; Gambar 3)
//
// Alur kerja persis Gambar 3 / FR-20 langkah 1–6:
//  1. Limbah dasar kolam cekung masuk corong → PENGENDAPAN gravitasi di atas
//     saringan stainless (katup bawah TUTUP; timer di-reset tiap ada aliran masuk).
//  2. FILTRASI: motorized ball valve BUKA → fraksi cair tersaring ke tangki POC.
//  3. Sensor waterflow (Q = F / K_flow, PRD §6) memantau debit keluaran.
//  4. Debit turun drastis → WASTE_ANTI_CLOGGING: TUTUP_KATUP → ADUK → BUKA_KATUP
//     → kembali FILTRASI (closed-loop).
//  5. Max Cycle Detection: bila setelah siklus.maks (2–3) pengadukan debit tetap
//     ~0 → SLUDGE_HARVEST_READY (stop, katup tutup, notifikasi dashboard & layar
//     gateway "Pupuk Padat Siap Dipanen / Dikosongkan").
//  6. Output terpisah: fraksi padat (removable filter basket → pupuk padat siap
//     pakai tanpa pengering) & fraksi cair (bahan baku POC, dijual mentah B2B).
//
// PENTING: controller unit TIDAK punya sensor level corong (sesuai PRD), jadi
// beda "saringan mampet" vs "air corong habis" hanya lewat Max Cycle Detection.
// Field `corong.isiL`, padatan, dan `debit.lpmAktual` adalah KEBENARAN fisik
// digital twin (untuk animasi/penjelasan), bukan masukan controller.
//
// Model fisika ringkas (semua angka di ASUMSI_LIMBAH = asumsi simulasi):
//  • Padatan masuk dibagi kasar / halus. Kasar cepat mengendap ke keranjang
//    (lapisan endapan berpori); halus tetap melayang, terbawa aliran, lalu
//    tersangkut di pori mesh → lapisan penyumbat.
//  • Debit = Q_nominal × f(head corong) × f(bukaan katup) / (1 + R),
//    R = hambatan lapisan pori + hambatan endapan (∝ isi keranjang³);
//    sumbatan = R / (1 + R) (model filtrasi kue / Darcy seri).
//  • Pengaduk mengangkat lapisan pori (sebagian menggumpal jadi flok yang lebih
//    permeabel) dan meresuspensi endapan selama masih ada cairan bebas.
// =============================================================
import { LIMBAH, STATE_LIMBAH, INFO_STATE, INTERVAL, AKTUATOR } from './konstanta.js';
import { gauss } from './acak.js';
import { debitDariFrekuensi } from './kimia.js';

const S = STATE_LIMBAH;

/** Sub-langkah siklus anti-mampet (FR-20 langkah 3–5). */
export const SUB_LIMBAH = { TUTUP_KATUP: 'TUTUP_KATUP', ADUK: 'ADUK', BUKA_KATUP: 'BUKA_KATUP' };
export const LABEL_SUB_LIMBAH = {
  TUTUP_KATUP: 'Menutup katup bawah (motorized ball valve)',
  ADUK: 'Pengaduk (stirrer) mengangkat endapan dari saringan',
  BUKA_KATUP: 'Membuka kembali katup bawah',
};

/** Parameter fisika & kendali unit limbah — SEMUA asumsi simulasi (wajib divalidasi di prototipe). */
export const ASUMSI_LIMBAH = {
  // --- Komposisi & pengendapan padatan ---
  FRAKSI_HALUS: 0.4, // (asumsi) porsi partikel halus (feses/flok mikro) dalam lumpur dasar kolam
  FRAKSI_HALUS_MAMPET: 0.85, // (asumsi) lumpur sangat halus pada skenario mampetParah
  K_ENDAP_KASAR: 1 / 30, // (asumsi) 1/dtk — sisa pakan & partikel kasar cepat mengendap
  K_ENDAP_FLOK: 1 / 150, // (asumsi) 1/dtk — flok hasil pengadukan
  K_ENDAP_HALUS: 1 / 1500, // (asumsi) 1/dtk — partikel halus nyaris tetap melayang
  ENDAP_HALUS_KE_PORI: 0.3, // (asumsi) porsi partikel halus terendap yang langsung menutup pori
  // --- Filtrasi (model kue/Darcy seri) ---
  A_PORI: 8, // (asumsi) hambatan per kg partikel halus yang tersangkut di pori mesh
  FLOK_KE_PORI: 0.25, // (asumsi) flok yang terbawa aliran hanya 25% menyumbat pori
  R_ENDAPAN_PENUH: 4, // (asumsi) hambatan lapisan endapan saat keranjang penuh (∝ isi³)
  LOLOS_HALUS: 0.04, // (asumsi) porsi partikel halus yang lolos mesh ke tangki POC
  EKSPONEN_KATUP: 1.5, // (asumsi) karakteristik aliran ball valve terhadap bukaan
  // --- Pengaduk ---
  K_ANGKAT: 0.06, // (asumsi) 1/dtk — laju stirrer mengangkat lapisan penyumbat pori
  FLOKULASI: 0.6, // (asumsi) porsi partikel halus terangkat yang menggumpal jadi flok
  K_RESUSPENSI: 0.03, // (asumsi) 1/dtk — laju endapan teraduk kembali melayang
  SUSPENSI_MAKS_KG_PER_L: 0.03, // (asumsi) batas padatan yang mampu diangkat pengaduk per liter cairan
  RPM_ADUK: 60, // (asumsi) motor DC 12 V bergigi
  DAYA_ADUK_W: 40, // (asumsi)
  // --- Sensor waterflow ---
  Q_MIN_SENSOR_LPM: 0.8, // (asumsi) turbin berhenti berputar di bawah debit ini (tidak ada pulsa)
  DERAU_SENSOR: 0.015, // (asumsi) simpangan relatif frekuensi pulsa
  TOLERANSI_K: 0.04, // (asumsi) K_flow sensor fisik menyimpang ±4% dari datasheet → perlu kalibrasi
  DERAU_PROSES: 0.02, // (asumsi) fluktuasi debit (turbulensi/gelembung)
  // --- Logika kendali ---
  STABIL_DTK: 4, // (asumsi) jeda setelah katup terbuka penuh sebelum debit dinilai
  DEBOUNCE_DTK: 10, // (asumsi) debit rendah harus bertahan ≥ 10 dtk sebelum diputuskan
  NILAI_PULIH_DTK: 5, // (asumsi) debit ≥ ambang selama 5 dtk → pengadukan dinilai berhasil
  RESET_NORMAL_DTK: 15, // (asumsi) debit normal ≥ 15 dtk berturut-turut → penghitung siklus direset
  BATAS_LAMBAT_DTK: 2700, // (asumsi) filtrasi lambat maksimum setelah jatah siklus habis (45 mnt)
  // --- Batas & lain-lain ---
  SISA_CAIRAN_L: 2, // (asumsi) cairan < 2 L dianggap terikat di lumpur (bukan cairan bebas)
  MAMPET_NYATA_L: 20, // (asumsi, statistik twin) mampet "sungguhan" bila cairan bebas ≥ 20 L
  CAIRAN_MAMPET_BERAT_L: 30, // (asumsi) siap panen dgn ≥ 30 L cairan tertahan = mampet berat → tolak kuras
  RUANG_MIN_L: 10, // (asumsi) ruang minimum = 1 langkah drain (120 L/mnt × 5 dtk)
  POC_HAMPIR_FRAKSI: 0.8, // (asumsi) peringatan dini tangki POC
  FLOAT_LEPAS_FRAKSI: 0.94, // (asumsi) histeresis mekanis float switch (aktif di FLOAT_PENUH_FRAKSI)
  KERANJANG_HAMPIR_PERSEN: 85, // (asumsi) peringatan dini keranjang saringan
  ISI_POC_AWAL_L: 80, // (asumsi) sisa POC di tangki saat simulasi mulai
  NPK_AWAL: { n: 70, p: 18, k: 40 }, // (asumsi) mg/L
  // Estimasi kasar nutrien filtrat (mg/L) = dasar + kemiringan × beban padatan batch (g/L)
  NPK_DASAR: { n: 30, p: 8, k: 20 }, // (asumsi)
  NPK_PER_GL: { n: 14, p: 4, k: 7 }, // (asumsi)
  // --- Skenario ---
  MAMPET_INJEKSI_L: 220, // (asumsi) lumpur halus yang dialirkan bila corong kosong
  MAMPET_INJEKSI_KG: 2.6, // (asumsi)
  MAMPET_SUNTIK_KG: 1.2, // (asumsi) endapan halus disuntikkan bila corong berisi
  MAMPET_HALUS_DTK: 7200, // (asumsi) kuras berikutnya selama 2 jam membawa lumpur sangat halus
  // --- Resolusi & riwayat ---
  SUB_DTK: 1, // resolusi internal unit (dtk) di dalam langkah engine 5 dtk
  RIWAYAT_DTK: 10,
  RIWAYAT_MAKS: 2160,
  SIKLUS_LOG_MAKS: 60,
};
const A = ASUMSI_LIMBAH;

// ---------- Utilitas ----------
function angka(x, cadangan = 0) {
  const n = Number(x);
  return Number.isFinite(n) ? n : cadangan;
}
function bulat(x, d = 2) {
  const f = 10 ** d;
  return Math.round(angka(x) * f) / f;
}
const _formatAngka = new Map();
/** Format angka id-ID (koma desimal, titik ribuan) untuk teks yang tampil ke pengguna. */
function fmt(x, d = 1) {
  let f = _formatAngka.get(d);
  if (!f) {
    f = new Intl.NumberFormat('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d });
    _formatAngka.set(d, f);
  }
  return f.format(angka(x));
}
function rupiah(x) {
  return `Rp${fmt(Math.round(angka(x)), 0)}`;
}
function batasSiklus(n) {
  const v = Math.round(angka(n, LIMBAH.MAKS_SIKLUS));
  return Math.max(2, Math.min(3, v));
}
function cariTangki(id) {
  return LIMBAH.TANGKI_POC.find((p) => p.id === id)
    || LIMBAH.TANGKI_POC.find((p) => p.id === LIMBAH.TANGKI_POC_DEFAULT)
    || LIMBAH.TANGKI_POC[0];
}
const KUNCI_JAGA = ['_sHalus', '_sKasar', '_sFlok', '_bed', '_pori', '_derau'];
const JENDELA_PERSISTEN = 7 * 86400; // notifikasi kondisi bertahan sampai diselesaikan

/**
 * ctx = { buatRng(label), waktu(), notif(obj), mqtt(topik, arah, payload, retain), log(level, teks, sumber),
 *         peristiwa(nama, data), sarankanKecepatan(x), selesaikanNotif?(kunci, catatan) }
 * Peristiwa ke engine: 'LIMBAH_SIAP_TERIMA' {ruangL, sebelumnya}, 'LIMBAH_SIAP_PANEN' {...},
 *                      'LIMBAH_FAULT_SENSOR' {sensor, jenis, ...} (opsional untuk engine).
 */
export class UnitLimbah {
  constructor(ctx, opsi = {}) {
    this.ctx = ctx;
    this.rng = ctx.buatRng('limbah');
    // RNG terpisah untuk uji kalibrasi dari UI agar aksi pengguna tidak menggeser deret acak simulasi
    this.rngUji = ctx.buatRng('limbah-uji-flow');
    const tipe = cariTangki(opsi.tangkiPocId || LIMBAH.TANGKI_POC_DEFAULT);
    const t0 = this._t();

    /** @type {'SIAGA'|'PENGENDAPAN'|'FILTRASI'|'WASTE_ANTI_CLOGGING'|'SLUDGE_HARVEST_READY'} */
    this.state = S.SIAGA;
    /** sub-langkah anti-mampet: 'TUTUP_KATUP' | 'ADUK' | 'BUKA_KATUP' | null */
    this.sub = null;
    this.timer = 0; // detik di state/sub saat ini (PENGENDAPAN: detik sejak aliran masuk terakhir)
    this.corong = {
      kapasitasL: LIMBAH.CORONG_KAPASITAS_L,
      isiL: 0, // volume cairan bebas di corong (kebenaran twin)
      isiPersen: 0,
      padatanTersuspensiKg: 0, // padatan melayang di cairan corong
      padatanSaringanKg: 0, // padatan tertahan di keranjang/saringan (endapan + lapisan pori)
      padatanTotalKg: 0, // total padatan tertahan di unit (akan masuk keranjang)
      sumbatan: 0, // 0..1 tingkat penyumbatan saringan = R/(1+R)
      keranjangPersen: 0, // 0..100 total padatan tertahan vs kapasitas removable filter basket
      kapasitasKeranjangKg: LIMBAH.KERANJANG_KAPASITAS_KG,
    };
    /** motorized ball valve keluaran cairan: buka = perintah, posisi = aktual 0..1 */
    this.katupBawah = { buka: false, posisi: 0, bergerak: false, gerakDtk: LIMBAH.KATUP_GERAK_DTK };
    this.pengaduk = { aktif: false, rpm: 0, nyalaDtk: 0, nyalaTerlamaDtk: 0, totalDtk: 0, energiWh: 0 };
    // K_flow sebenarnya dari sensor fisik (toleransi pabrik) — controller memakai debit.kFlow (datasheet/kalibrasi)
    this._kSejati = LIMBAH.K_FLOW * (1 + (2 * this.rng() - 1) * A.TOLERANSI_K);
    this.debit = {
      lpm: 0, // Q terukur = F / K_flow (rata-rata jendela langkah)
      frekuensiHz: 0, // F pulsa sensor
      kFlow: LIMBAH.K_FLOW,
      ambangMampetLpm: LIMBAH.AMBANG_MAMPET_LPM,
      ambangNolLpm: LIMBAH.AMBANG_NOL_LPM,
      ambangMampetHz: bulat(LIMBAH.AMBANG_MAMPET_LPM * LIMBAH.K_FLOW, 2),
      lpmAktual: 0, // debit fisik sebenarnya (twin)
      volumeTerukurL: 0, // totalizer dari pulsa
      sensorOk: true,
      kalibrasi: null, // {t, pulsa, liter, detik, F, Q, kFlow, kLama}
    };
    this.siklus = { hitung: 0, maks: batasSiklus(opsi.maksSiklus ?? LIMBAH.MAKS_SIKLUS) };
    const isiAwal = Math.min(tipe.kapasitasL, Math.max(0, angka(opsi.isiPocAwalL, A.ISI_POC_AWAL_L)));
    this.tangkiPoc = {
      id: tipe.id, nama: tipe.nama, kapasitasL: tipe.kapasitasL, isiL: isiAwal, persen: 0,
      floatPenuh: false, terjualL: 0, pendapatanRp: 0, transaksi: 0,
      npk: { ...A.NPK_AWAL }, // estimasi kasar mg/L (asumsi)
      padatanLolosKg: 0, tssMgL: 0, // padatan halus yang lolos mesh (indikator kejernihan POC)
    };
    this.pupukPadat = { wadahKg: 0, dipanenKg: 0, pendapatanRp: 0, siapPanen: false, estimasiKg: 0, panenTerakhir: null };
    this.statistik = {
      batch: 0, siklusAntiMampetTotal: 0, panenKali: 0, limbahMasukL: 0, cairanKePocL: 0, padatanMasukKg: 0, kurasDitolak: 0,
      kurasDitahan: 0, // penahanan karena ruang corong (normal, bukan penolakan)
      mampetSungguhan: 0, // siklus dipicu saat cairan masih banyak (kebenaran twin)
      siklusNol: 0, // pengadukan yang diikuti debit tetap ~0
      siapPanenKali: 0, luapanL: 0, luapPocL: 0, padatanLolosKg: 0, jualPocKali: 0,
    };
    /** Batch berjalan (dari limbah pertama masuk sampai SLUDGE_HARVEST_READY / panen) */
    this.batch = { no: 0, aktif: false, mulaiT: null, selesaiT: null, masukL: 0, padatanKg: 0, keluarL: 0, kolam: [], mampet: 0, aduk: 0 };
    /** Log siklus anti-mampet terbaru: {no, batch, t, ke, maks, debitPemicu, isiL, sumbatan, penyebab, hasil, debitSesudah} */
    this.siklusLog = [];
    this.tahan = { aktif: false, alasan: '' }; // filtrasi ditahan (tangki POC penuh)
    this.gangguan = { flowMacet: false, halusEkstraSampai: 0 };
    this.riwayat = []; // [{t, lpm, isiL, sumbatan, state, sub, hz, pocL, katup, aduk, keranjang}] tiap 10 dtk, maks 2160
    this.alasanTolak = '';
    this.sumberTerakhir = null;

    // ---- state internal (pool padatan & kendali) ----
    this._sHalus = 0; // kg partikel halus melayang
    this._sKasar = 0; // kg partikel kasar melayang
    this._sFlok = 0; // kg flok melayang
    this._bed = 0; // kg endapan di keranjang (berpori)
    this._pori = 0; // kg partikel halus tersangkut di pori mesh (penyumbat utama)
    this._katupTarget = 0;
    this._derau = 0;
    this._dtkBuka = 0; this._dtkRendah = 0; this._akumRendah = 0; this._dtkNormal = 0; this._akumNormal = 0;
    this._lambat = false; this._dtkLambat = 0;
    this._siklusAktif = null;
    this._noSiklus = 0;
    this._tolak = null; // episode penolakan {kode, rencanaL, sejak}
    this._notifAktif = {};
    this._pocHampir = false; this._keranjangHampir = false; this._keranjangPenuh = false;
    this._isiSejakFiltrasi = 0; this._isiFillL = 0; this._pulsaSejakFill = 0;
    this._injeksi = null;
    this._pulsaLangkah = 0; this._volLangkah = 0;
    this._tRiwayat = t0 - A.RIWAYAT_DTK;
    this._tTelemetri = t0 - INTERVAL.EVAL_AI_DTK;
    this._lapRusak = false;
    this._perbaruiTurunan();
    this._cekFloat(t0);
  }

  // =============================================================
  // API untuk engine
  // =============================================================

  /**
   * Cek penerimaan TANPA efek samping (aman dipanggil UI).
   * @returns {{ok:boolean, kode:'OK'|'POC_PENUH'|'KERANJANG_PENUH'|'MAMPET_BERAT'|'CORONG_PENUH', alasan:string, ruangL:number}}
   */
  cekTerima(rencanaL = 0) {
    const r = Math.max(0, angka(rencanaL));
    const ruangL = Math.floor(Math.max(0, this.corong.kapasitasL - this.corong.isiL) * 100) / 100;
    if (this.tangkiPoc.floatPenuh) {
      return { ok: false, kode: 'POC_PENUH', alasan: 'Tangki POC penuh (float switch) — kosongkan/jual ke mitra B2B', ruangL };
    }
    if (this._padatanTotal() >= LIMBAH.KERANJANG_KAPASITAS_KG) {
      return { ok: false, kode: 'KERANJANG_PENUH', alasan: 'Keranjang saringan penuh — panen pupuk padat dulu', ruangL };
    }
    if (this.state === S.SLUDGE_HARVEST_READY && this.corong.isiL > A.CAIRAN_MAMPET_BERAT_L) {
      return { ok: false, kode: 'MAMPET_BERAT', alasan: 'Saringan mampet berat (cairan tertahan) — panen keranjang dulu', ruangL };
    }
    const perlu = r > 0 ? r : A.RUANG_MIN_L;
    if (ruangL + 1e-6 < perlu) {
      return { ok: false, kode: 'CORONG_PENUH', alasan: `Ruang corong tinggal ${fmt(ruangL, 0)} L — kuras ditahan/dikecilkan`, ruangL };
    }
    return { ok: true, kode: 'OK', alasan: '', ruangL };
  }

  /**
   * Dipanggil engine sebelum/selama kuras. Sama dengan cekTerima + pencatatan episode penolakan
   * (statistik, notifikasi, MQTT). Engine boleh mengecilkan volume bukaan ke `ruangL`.
   */
  bisaTerima(rencanaL = 0) {
    const h = this.cekTerima(rencanaL);
    const t = this._t();
    if (h.ok) {
      if (this._tolak) this._akhiriTolak(t);
      return h;
    }
    if (!this._tolak || this._tolak.kode !== h.kode) {
      this._tolak = { kode: h.kode, rencanaL: Math.max(0, angka(rencanaL)), sejak: t };
      if (h.kode === 'CORONG_PENUH') {
        this.statistik.kurasDitahan++;
      } else {
        this.statistik.kurasDitolak++;
        this._notifTolak(h);
        this._log('kritis', `Kuras kolam DITUNDA oleh unit limbah: ${h.alasan}. Kunci pakan kolam tetap aktif.`);
        this._mqtt('tambak/limbah/event', { event: 'KURAS_DITOLAK', kode: h.kode, alasan: h.alasan, ruang_l: h.ruangL });
      }
    } else {
      this._tolak.rencanaL = Math.max(0, angka(rencanaL));
    }
    this.alasanTolak = h.alasan;
    return h;
  }

  /**
   * Dipanggil engine tiap langkah selama katup drain kolam terbuka.
   * @returns {{diterimaL:number, luapL:number, padatanLuapKg:number, ruangL:number}}
   */
  terimaLimbah(liter, padatanKg = 0, kolamId = null) {
    const l = Math.max(0, angka(liter));
    const kg = Math.max(0, angka(padatanKg));
    const c = this.corong;
    if (l <= 0 && kg <= 0) return { diterimaL: 0, luapL: 0, padatanLuapKg: 0, ruangL: bulat(Math.max(0, c.kapasitasL - c.isiL), 2) };
    const ruang = Math.max(0, c.kapasitasL - c.isiL);
    const masuk = Math.min(l, ruang);
    const luap = l - masuk;
    const kgMasuk = l > 0 ? (kg * masuk) / l : kg;
    if (masuk > 0 || kgMasuk > 0) this._masuk(masuk, kgMasuk, kolamId, this._fraksiHalus());
    if (luap > 1e-9) {
      this.statistik.luapanL += luap;
      this._notif('limbah-luap', {
        level: 'kritis',
        judul: 'Corong Pemisah Limbah Meluap',
        isi: `${fmt(luap, 1)} L limbah tidak tertampung (corong ${fmt(c.kapasitasL, 0)} L penuh). Kuras harus ditahan sampai corong tersaring.`,
        kolamId: kolamId ?? null,
        jendelaDtk: 900,
      });
      this._log('kritis', `Corong meluap ${fmt(luap, 1)} L — kuras dari Kolam ${kolamId ?? '?'} melebihi ruang corong.`);
    }
    this._perbaruiTurunan();
    return {
      diterimaL: bulat(masuk, 3),
      luapL: bulat(luap, 3),
      padatanLuapKg: bulat(kg - kgMasuk, 4),
      ruangL: bulat(Math.max(0, c.kapasitasL - c.isiL), 2),
    };
  }

  /** Langkah simulasi (dt detik, umumnya 5). Resolusi internal 1 dtk. */
  langkah(dt) {
    const d = angka(dt);
    if (!(d > 0)) return;
    const tAkhir = this._t();
    const tAwal = tAkhir - d;
    this._pulsaLangkah = 0;
    this._volLangkah = 0;

    if (this._diam()) {
      // Jalur cepat: unit menganggur (tanpa cairan, katup tertutup, pengaduk mati)
      this.timer += d;
      this.pengaduk.nyalaDtk = 0;
    } else {
      const n = Math.min(600, Math.max(1, Math.ceil(d / A.SUB_DTK - 1e-9)));
      const h = d / n;
      for (let i = 0; i < n; i++) this._subLangkah(h, tAwal + (i + 1) * h);
    }

    // Publikasi sensor: rata-rata jendela langkah (seperti penghitung pulsa ESP32)
    const db = this.debit;
    const fRata = this._pulsaLangkah / d;
    db.frekuensiHz = bulat(fRata, 2);
    db.lpm = bulat(debitDariFrekuensi(fRata, db.kFlow), 3);
    db.lpmAktual = bulat((this._volLangkah / d) * 60, 3);
    db.volumeTerukurL = bulat(db.volumeTerukurL + (db.lpm * d) / 60, 3);
    this.pengaduk.rpm = this.pengaduk.aktif ? A.RPM_ADUK : 0;

    this._cekKeranjang(tAkhir);
    if (this._tolak && this.cekTerima(this._tolak.rencanaL).ok) this._akhiriTolak(tAkhir);
    this._perbaruiTurunan();
    this._jaga();

    if (tAkhir - this._tRiwayat >= A.RIWAYAT_DTK - 1e-6) {
      this._tRiwayat = tAkhir;
      this.riwayat.push({
        t: tAkhir, lpm: db.lpm, isiL: bulat(this.corong.isiL, 1), sumbatan: this.corong.sumbatan,
        state: this.state, sub: this.sub, hz: db.frekuensiHz, pocL: bulat(this.tangkiPoc.isiL, 1),
        katup: bulat(this.katupBawah.posisi, 2), aduk: this.pengaduk.aktif, keranjang: this.corong.keranjangPersen,
      });
      if (this.riwayat.length > A.RIWAYAT_MAKS) this.riwayat.shift();
    }
    const aktif = this.state === S.PENGENDAPAN || this.state === S.FILTRASI || this.state === S.WASTE_ANTI_CLOGGING;
    if (aktif && tAkhir - this._tTelemetri >= INTERVAL.EVAL_AI_DTK - 1e-6) {
      this._tTelemetri = tAkhir;
      this._mqtt('tambak/limbah/sensor', {
        debit_lpm: db.lpm, f_hz: db.frekuensiHz, k_flow: bulat(db.kFlow, 3), katup: bulat(this.katupBawah.posisi, 2),
        aduk: this.pengaduk.aktif, float_poc: this.tangkiPoc.floatPenuh, siklus: this.siklus.hitung,
      });
    }
  }

  // =============================================================
  // API untuk UI / chatbot
  // =============================================================

  /** Angkat removable filter basket (tanpa membongkar saringan) → pupuk padat siap pakai. */
  panenPadat() {
    const t = this._t();
    const c = this.corong;
    const kosong = c.isiL <= A.SISA_CAIRAN_L;
    let kg = this._bed + this._pori;
    // Tanpa cairan bebas, padatan "melayang" sebenarnya sudah menjadi lumpur di keranjang
    if (kosong) kg += this._sHalus + this._sKasar + this._sFlok;
    if (kg < 0.05) {
      return { ok: false, kg: 0, rp: 0, alasan: 'Keranjang saringan masih kosong — belum ada pupuk padat untuk dipanen', state: this.state };
    }
    const persenSebelum = c.keranjangPersen;
    // Operator menghentikan pengaduk & memastikan katup bawah tertutup sebelum mengangkat keranjang
    this.pengaduk.aktif = false;
    this._katupTarget = 0;
    this.katupBawah.posisi = 0;
    this.katupBawah.buka = false;
    this.katupBawah.bergerak = false;
    this._bed = 0;
    this._pori = 0;
    if (kosong) {
      this._sHalus = 0; this._sKasar = 0; this._sFlok = 0;
      c.isiL = 0;
    }
    kg = bulat(kg, 3);
    const rp = Math.round(kg * LIMBAH.HARGA_PUPUK_PADAT_PER_KG);
    const pp = this.pupukPadat;
    pp.dipanenKg = bulat(pp.dipanenKg + kg, 3);
    pp.wadahKg = bulat(pp.wadahKg + kg, 3);
    pp.pendapatanRp += rp;
    pp.panenTerakhir = { t, kg, rp };
    pp.siapPanen = false;
    this.statistik.panenKali++;
    const catatan = `Dipanen ${fmt(kg, 1)} kg pupuk padat basah`;
    for (const k of ['limbah-siap-panen', 'limbah-keranjang-penuh', 'limbah-keranjang-hampir', 'limbah-mampet-berat']) this._selesaikan(k, catatan);
    this._keranjangPenuh = false;
    this._keranjangHampir = false;
    this.siklus.hitung = 0;
    this._lambat = false;
    this._siklusAktif = null;
    this._resetEvaluasi();
    if (c.isiL > A.SISA_CAIRAN_L) {
      this._pindah(S.PENGENDAPAN, null, 'keranjang bersih dipasang kembali — lanjut pengendapan', t);
    } else {
      if (this.batch.aktif) { this.batch.aktif = false; this.batch.selesaiT = t; }
      this._pindah(S.SIAGA, null, 'panen pupuk padat selesai', t);
    }
    this._perbaruiTurunan();
    this._log('aman', `Panen pupuk padat: ${fmt(kg, 1)} kg basah diangkat lewat removable filter basket (≈ ${rupiah(rp)}, asumsi harga). Saringan bersih kembali.`);
    this._mqtt('tambak/limbah/event', { event: 'PANEN_PADAT', kg, rp, keranjang_persen_sebelum: bulat(persenSebelum, 1) });
    if (this._tolak && this.cekTerima(this._tolak.rencanaL).ok) this._akhiriTolak(t);
    return { ok: true, kg, rp, keranjangPersenSebelum: bulat(persenSebelum, 1), cairanTersisaL: bulat(c.isiL, 1), state: this.state };
  }

  /** Jual bahan baku POC mentah ke mitra B2B (liter null = seluruh isi tangki). */
  jualPoc(liter = null) {
    const t = this._t();
    const tp = this.tangkiPoc;
    const isi = tp.isiL;
    const l = liter == null ? isi : Math.min(Math.max(0, angka(liter)), isi);
    if (!(l > 0.01)) return { ok: false, liter: 0, rp: 0, alasan: 'Tangki POC kosong', sisaL: bulat(isi, 1) };
    tp.padatanLolosKg = isi > 0 ? tp.padatanLolosKg * (1 - l / isi) : 0;
    tp.isiL = isi - l < 0.01 ? 0 : isi - l;
    const rp = Math.round(l * LIMBAH.HARGA_POC_PER_L);
    tp.terjualL = bulat(tp.terjualL + l, 3);
    tp.pendapatanRp += rp;
    tp.transaksi++;
    this.statistik.jualPocKali++;
    const npk = { n: bulat(tp.npk.n, 0), p: bulat(tp.npk.p, 0), k: bulat(tp.npk.k, 0) };
    this._cekFloat(t);
    this._perbaruiTurunan();
    this._log('aman', `Jual ${fmt(l, 0)} L bahan baku POC ke mitra B2B (≈ ${rupiah(rp)}, asumsi; estimasi N-P-K ${npk.n}-${npk.p}-${npk.k} mg/L).`);
    this._mqtt('tambak/limbah/event', { event: 'JUAL_POC', liter: bulat(l, 1), rp, sisa_l: bulat(tp.isiL, 1) });
    if (this._tolak && this.cekTerima(this._tolak.rencanaL).ok) this._akhiriTolak(t);
    return { ok: true, liter: bulat(l, 3), rp, npk, sisaL: bulat(tp.isiL, 1) };
  }

  /** Ganti tipe tangki POC: 'ibc' (1.000 L) | 'drum' (200 L). */
  aturTangki(id) {
    const tipe = LIMBAH.TANGKI_POC.find((p) => p.id === id);
    if (!tipe) return { ok: false, alasan: `Tipe tangki tidak dikenal: ${id}` };
    const t = this._t();
    const tp = this.tangkiPoc;
    const lebih = Math.max(0, tp.isiL - tipe.kapasitasL);
    Object.assign(tp, { id: tipe.id, nama: tipe.nama, kapasitasL: tipe.kapasitasL });
    if (lebih > 0) {
      tp.padatanLolosKg *= tipe.kapasitasL / tp.isiL;
      tp.isiL = tipe.kapasitasL;
      this._log('peringatan', `Ganti tangki: ${fmt(lebih, 0)} L POC melebihi kapasitas ${tipe.nama} dipindahkan ke wadah lain.`);
    }
    this._cekFloat(t);
    this._perbaruiTurunan();
    this._log('info', `Tangki bahan baku POC diganti: ${tipe.nama}.`);
    this._mqtt('tambak/limbah/cmd', { cmd: 'set_tangki_poc', id: tipe.id, kapasitas_l: tipe.kapasitasL }, true, 'master→node');
    return { ok: true, tangki: { id: tp.id, nama: tp.nama, kapasitasL: tp.kapasitasL, isiL: bulat(tp.isiL, 1) } };
  }

  /** Batas Max Cycle Detection (PRD: 2–3 siklus pengadukan). */
  aturMaksSiklus(n) {
    const m = batasSiklus(n);
    if (m !== this.siklus.maks) {
      this.siklus.maks = m;
      this._log('info', `Max Cycle Detection diatur ke ${m}× pengadukan.`);
      this._mqtt('tambak/limbah/cmd', { cmd: 'set_max_cycle', nilai: m }, true, 'master→node');
    }
    return this.siklus.maks;
  }

  /**
   * Kalibrasi sensor waterflow (PRD §6): uji volume terukur (mis. 1 L).
   * F = pulsa/detik (Hz), Q = liter/(detik/60) (L/mnt) → K_flow = F/Q (= pulsa / (60 × liter)).
   * Ambang pemicu anti-mampet dalam Hz ikut diperbarui.
   */
  kalibrasiFlow(pulsa, liter, detik) {
    const p = angka(pulsa, NaN);
    const l = angka(liter, NaN);
    const d = angka(detik, NaN);
    const db = this.debit;
    if (!(p > 0) || !(l > 0) || !(d > 0)) {
      return { ok: false, alasan: p === 0 ? 'Tidak ada pulsa — sensor macet/putus' : 'Masukan pulsa, liter, dan detik harus > 0', kFlow: db.kFlow, F: 0, Q: 0 };
    }
    const F = p / d;
    const Q = l / (d / 60);
    const k = F / Q;
    if (!(k >= 1 && k <= 50)) {
      return { ok: false, alasan: `K_flow ${fmt(k, 2)} di luar rentang wajar (1–50 Hz per L/mnt) — ulangi uji`, kFlow: db.kFlow, F: bulat(F, 3), Q: bulat(Q, 3) };
    }
    const kLama = db.kFlow;
    db.kFlow = bulat(k, 4);
    db.ambangMampetHz = bulat(db.ambangMampetLpm * db.kFlow, 2);
    const galatSebelumPersen = bulat((db.kFlow / kLama - 1) * 100, 2);
    db.kalibrasi = { t: this._t(), pulsa: p, liter: l, detik: d, F: bulat(F, 3), Q: bulat(Q, 3), kFlow: db.kFlow, kLama, galatSebelumPersen };
    this._log('aman', `Kalibrasi waterflow: ${fmt(p, 0)} pulsa / ${fmt(l, 2)} L dalam ${fmt(d, 1)} dtk → F ${fmt(F, 1)} Hz, Q ${fmt(Q, 2)} L/mnt, K_flow ${fmt(db.kFlow, 3)} (sebelumnya ${fmt(kLama, 3)}). Ambang mampet ${fmt(db.ambangMampetHz, 1)} Hz.`);
    this._mqtt('tambak/limbah/cmd', { cmd: 'set_k_flow', k_flow: db.kFlow, ambang_mampet_hz: db.ambangMampetHz }, true, 'master→node');
    return {
      ok: true, kFlow: db.kFlow, F: bulat(F, 3), Q: bulat(Q, 3), pulsaPerLiter: bulat(p / l, 2),
      kLama, galatSebelumPersen, ambangMampetHz: db.ambangMampetHz,
    };
  }

  /**
   * Bantuan wizard Kalibrasi: simulasikan uji volume terukur pada sensor fisik (K sejati + derau kecil).
   * Hasilnya diteruskan UI ke kalibrasiFlow(pulsa, liter, detik).
   */
  ujiVolumeFlow(liter = 1, detik = 6) {
    const l = Math.max(0.1, angka(liter, 1));
    const d = Math.max(1, angka(detik, 6));
    const Q = l / (d / 60);
    if (this.gangguan.flowMacet) return { pulsa: 0, liter: l, detik: d, F: 0, Q: bulat(Q, 3), catatan: 'Sensor tidak mengeluarkan pulsa (macet/putus)' };
    const F = Q * this._kSejati * (1 + 0.004 * gauss(this.rngUji));
    const pulsa = Math.max(0, Math.round(F * d));
    return { pulsa, liter: l, detik: d, F: bulat(pulsa / d, 3), Q: bulat(Q, 3), catatan: '' };
  }

  /**
   * Skenario: 'mampetParah' | 'tangkiPocPenuh' | 'sensorFlowMacet' (toggle, opsi.aktif) | 'pulihkanLimbah'.
   * mampetParah: bila corong kosong, mengalirkan lumpur sangat halus (opsi.injeksi === false untuk mematikan).
   * @returns {{ok:boolean, pesan:string, aktif?:boolean}}
   */
  skenario(nama, opsi = {}) {
    const t = this._t();
    const o = opsi || {};
    if (nama === 'mampetParah') {
      this.gangguan.halusEkstraSampai = t + A.MAMPET_HALUS_DTK;
      const cek = this.cekTerima(0);
      let pesan;
      if (this.corong.isiL >= 30) {
        this._suntikPadatan(A.MAMPET_SUNTIK_KG, 0.15);
        pesan = `Endapan sangat halus ±${fmt(A.MAMPET_SUNTIK_KG + 0.15, 2)} kg masuk corong — pori saringan cepat tertutup.`;
      } else if (o.injeksi !== false && cek.ok) {
        const L = Math.min(A.MAMPET_INJEKSI_L, cek.ruangL);
        this._suntikPadatan(0, 0.1);
        this._injeksi = { sisaL: L, lpm: AKTUATOR.DEBIT_DRAIN_LPM, kgPerL: A.MAMPET_INJEKSI_KG / A.MAMPET_INJEKSI_L, fraksiHalus: A.FRAKSI_HALUS_MAMPET };
        pesan = `Lumpur sangat halus ±${fmt(L, 0)} L dialirkan ke corong (simulasi) — amati siklus anti-mampet closed-loop.`;
      } else {
        this._suntikPadatan(0, 0.15);
        pesan = 'Pori saringan tertutup endapan halus — efek terlihat pada kuras berikutnya.';
      }
      this._perbaruiTurunan();
      this._log('peringatan', `Skenario saringan mampet parah: ${pesan}`);
      this._mqtt('tambak/limbah/event', { event: 'SKENARIO', nama });
      return { ok: true, pesan };
    }
    if (nama === 'tangkiPocPenuh') {
      const tp = this.tangkiPoc;
      tp.isiL = Math.max(tp.isiL, tp.kapasitasL * 0.97);
      this._cekFloat(t);
      this._perbaruiTurunan();
      const pesan = `${tp.nama} terisi ${fmt(tp.persen, 0)}% (${fmt(tp.isiL, 0)} L) — float switch aktif, kuras otomatis akan ditunda.`;
      this._log('peringatan', `Skenario tangki POC penuh: ${pesan}`);
      this._mqtt('tambak/limbah/event', { event: 'SKENARIO', nama });
      return { ok: true, pesan };
    }
    if (nama === 'sensorFlowMacet') {
      const aktif = o.aktif == null ? !this.gangguan.flowMacet : Boolean(o.aktif);
      this.gangguan.flowMacet = aktif;
      if (!aktif) {
        this.debit.sensorOk = true;
        this._selesaikan('limbah-flow-fault', 'Sensor waterflow dipulihkan');
      }
      const pesan = aktif
        ? 'Turbin sensor waterflow macet (tidak ada pulsa) — Max Cycle Detection tetap membatasi pengaduk.'
        : 'Sensor waterflow kembali normal.';
      this._log(aktif ? 'peringatan' : 'aman', `Skenario sensor waterflow: ${pesan}`);
      this._mqtt('tambak/limbah/event', { event: 'SKENARIO', nama, aktif });
      return { ok: true, aktif, pesan };
    }
    if (nama === 'pulihkanLimbah') {
      this.gangguan.flowMacet = false;
      this.gangguan.halusEkstraSampai = 0;
      this._injeksi = null;
      this.debit.sensorOk = true;
      this._selesaikan('limbah-flow-fault', 'Gangguan skenario dipulihkan');
      this._log('aman', 'Gangguan skenario unit limbah dipulihkan.');
      return { ok: true, pesan: 'Gangguan skenario unit limbah dipulihkan.' };
    }
    return { ok: false, pesan: `Skenario limbah tidak dikenal: ${nama}` };
  }

  /** Ringkasan untuk layar gateway 3,5–5", chip status, dan chatbot. */
  ringkasan() {
    const info = INFO_STATE[this.state] || {};
    const cek = this.cekTerima(0);
    const tp = this.tangkiPoc;
    return {
      state: this.state,
      sub: this.sub,
      subLabel: this.sub ? LABEL_SUB_LIMBAH[this.sub] : '',
      label: info.label || this.state,
      nada: info.nada || 'netral',
      layar: this._teksLayar(),
      debitLpm: bulat(this.debit.lpm, 2),
      frekuensiHz: bulat(this.debit.frekuensiHz, 1),
      kFlow: this.debit.kFlow,
      siklus: this.siklus.hitung,
      maksSiklus: this.siklus.maks,
      pocPersen: bulat((100 * tp.isiL) / tp.kapasitasL, 1),
      pocL: bulat(tp.isiL, 1),
      pocKapasitasL: tp.kapasitasL,
      floatPenuh: tp.floatPenuh,
      keranjangPersen: bulat(this.corong.keranjangPersen, 1),
      padatanKg: bulat(this.corong.padatanTotalKg, 2),
      siapPanen: this.state === S.SLUDGE_HARVEST_READY || this.pupukPadat.siapPanen,
      katupPosisi: bulat(this.katupBawah.posisi, 2),
      katupBuka: this.katupBawah.buka,
      pengadukAktif: this.pengaduk.aktif,
      isiCorongPersen: bulat(this.corong.isiPersen, 1),
      tahan: this.tahan.aktif,
      bisaTerima: cek.ok,
      alasanTolak: cek.ok ? '' : cek.alasan,
      sensorOk: this.debit.sensorOk,
    };
  }

  // =============================================================
  // Inti simulasi (internal)
  // =============================================================

  _subLangkah(h, t) {
    if (this._injeksi) this._prosesInjeksi(h);
    this._gerakKatup(h);
    const q = this._fisika(h);
    const lpmUkur = this._sensor(q, h);
    this._kendali(h, lpmUkur, t);
    this._cekFloat(t);
  }

  /** Unit menganggur penuh → tidak ada yang perlu dihitung. */
  _diam() {
    return (this.state === S.SIAGA || this.state === S.SLUDGE_HARVEST_READY)
      && this.corong.isiL === 0 && this.katupBawah.posisi === 0 && this._katupTarget === 0
      && !this.pengaduk.aktif && !this._injeksi;
  }

  _gerakKatup(h) {
    const kb = this.katupBawah;
    const target = this._katupTarget;
    const v = h / Math.max(0.1, LIMBAH.KATUP_GERAK_DTK);
    let p = kb.posisi;
    if (p < target) p = Math.min(target, p + v);
    else if (p > target) p = Math.max(target, p - v);
    kb.posisi = p;
    kb.buka = target > 0.5;
    kb.bergerak = p !== target;
  }

  /** Fisika corong satu sub-langkah; mengembalikan debit fisik sebenarnya (L/mnt). */
  _fisika(h) {
    const c = this.corong;
    const pg = this.pengaduk;
    const aduk = pg.aktif;

    // 1) Pengendapan gravitasi (terganggu saat diaduk)
    if (!aduk && c.isiL > 0) {
      const dK = this._sKasar * (1 - Math.exp(-A.K_ENDAP_KASAR * h));
      const dF = this._sFlok * (1 - Math.exp(-A.K_ENDAP_FLOK * h));
      const dH = this._sHalus * (1 - Math.exp(-A.K_ENDAP_HALUS * h));
      this._sKasar -= dK;
      this._sFlok -= dF;
      this._sHalus -= dH;
      this._bed += dK + dF + dH * (1 - A.ENDAP_HALUS_KE_PORI);
      this._pori += dH * A.ENDAP_HALUS_KE_PORI;
    }

    // 2) Aliran melewati saringan + motorized ball valve
    let q = 0;
    const pos = this.katupBawah.posisi;
    if (pos > 0 && c.isiL > 0) {
      const head = Math.pow(Math.min(1, c.isiL / c.kapasitasL), 1 / 6); // corong kerucut: h ∝ V^(1/3), Q ∝ √h
      const katup = Math.pow(pos, A.EKSPONEN_KATUP);
      // derau proses AR(1), simpangan stasioner ≈ DERAU_PROSES
      this._derau = 0.9 * this._derau + 0.436 * A.DERAU_PROSES * gauss(this.rng);
      q = Math.max(0, ((LIMBAH.DEBIT_NOMINAL_LPM * head * katup) / (1 + this._hambatan())) * (1 + this._derau));
      let vol = (q * h) / 60;
      if (vol > c.isiL) vol = c.isiL;
      q = (vol / h) * 60;
      if (vol > 0) {
        const f = vol / c.isiL;
        const tH = this._sHalus * f;
        const tF = this._sFlok * f;
        const tK = this._sKasar * f;
        this._sHalus -= tH;
        this._sFlok -= tF;
        this._sKasar -= tK;
        const lolos = tH * A.LOLOS_HALUS;
        this._pori += tH - lolos + tF * A.FLOK_KE_PORI;
        this._bed += tF * (1 - A.FLOK_KE_PORI) + tK;
        c.isiL -= vol;
        if (c.isiL < 1e-9) c.isiL = 0;
        this.statistik.padatanLolosKg += lolos;
        this._kePoc(vol, lolos);
        this._volLangkah += vol;
        this.batch.keluarL += vol;
      }
    }

    // 3) Pengadukan: angkat lapisan pori & resuspensi endapan (bila ada cairan bebas)
    if (aduk) {
      const angkat = this._pori * (1 - Math.exp(-A.K_ANGKAT * h));
      this._pori -= angkat;
      if (c.isiL > A.SISA_CAIRAN_L) {
        this._sFlok += angkat * A.FLOKULASI;
        this._sHalus += angkat * (1 - A.FLOKULASI);
        const susp = this._sHalus + this._sKasar + this._sFlok;
        const ruangSusp = Math.max(0, A.SUSPENSI_MAKS_KG_PER_L * c.isiL - susp);
        const r = Math.min(ruangSusp, this._bed * (1 - Math.exp(-A.K_RESUSPENSI * h)));
        this._bed -= r;
        this._sKasar += r;
      } else {
        this._bed += angkat; // tanpa cairan bebas, kerak terangkat hanya berpindah ke tumpukan lumpur
      }
      pg.nyalaDtk += h;
      pg.totalDtk += h;
      pg.energiWh += (A.DAYA_ADUK_W * h) / 3600;
      if (pg.nyalaDtk > pg.nyalaTerlamaDtk) pg.nyalaTerlamaDtk = pg.nyalaDtk;
    } else {
      pg.nyalaDtk = 0;
    }

    // 4) Corong kosong: padatan yang masih "melayang" ikut menjadi lumpur di keranjang
    if (c.isiL === 0 && (this._sHalus > 0 || this._sKasar > 0 || this._sFlok > 0)) {
      this._bed += this._sHalus + this._sKasar + this._sFlok;
      this._sHalus = 0;
      this._sKasar = 0;
      this._sFlok = 0;
    }
    return q;
  }

  /** Sensor waterflow tipe turbin: F = Q × K (+derau, pulsa diskret). Kembalikan Q terukur = F / K_flow. */
  _sensor(q, h) {
    let pulsa = 0;
    if (!this.gangguan.flowMacet && q >= A.Q_MIN_SENSOR_LPM) {
      const f = q * this._kSejati * (1 + A.DERAU_SENSOR * gauss(this.rng));
      pulsa = Math.max(0, Math.floor(f * h + this.rng()));
    }
    this._pulsaLangkah += pulsa;
    this._pulsaSejakFill += pulsa;
    return debitDariFrekuensi(pulsa / h, this.debit.kFlow);
  }

  /** Controller lokal unit limbah (FSM Gambar 3). */
  _kendali(h, lpm, t) {
    this.timer += h;
    const floatPenuh = this.tangkiPoc.floatPenuh;
    switch (this.state) {
      case S.PENGENDAPAN:
        this._katupTarget = 0;
        this.pengaduk.aktif = false;
        if (this.timer >= LIMBAH.PENGENDAPAN_DTK) {
          if (floatPenuh) {
            this._aturTahan(true);
          } else {
            this._aturTahan(false);
            this._isiFillL = this._isiSejakFiltrasi;
            this._isiSejakFiltrasi = 0;
            this._pulsaSejakFill = 0;
            this._pindah(S.FILTRASI, null, 'pengendapan selesai — katup bawah dibuka', t);
            this._resetEvaluasi();
          }
        }
        break;
      case S.FILTRASI:
        this.pengaduk.aktif = false;
        if (floatPenuh) {
          this._katupTarget = 0;
          this._aturTahan(true);
          this._resetEvaluasi();
          break;
        }
        if (this.tahan.aktif) this._aturTahan(false);
        this._katupTarget = 1;
        this._evaluasiDebit(h, lpm, t);
        break;
      case S.WASTE_ANTI_CLOGGING:
        this._langkahAntiMampet(t, floatPenuh);
        break;
      default: // SIAGA & SLUDGE_HARVEST_READY: katup tertutup, pengaduk mati
        this._katupTarget = 0;
        this.pengaduk.aktif = false;
        break;
    }
  }

  /** FR-20 langkah 3–5: tutup katup → aduk → buka katup. */
  _langkahAntiMampet(t, floatPenuh) {
    if (this.sub === SUB_LIMBAH.TUTUP_KATUP) {
      this._katupTarget = 0;
      this.pengaduk.aktif = false;
      if (this.katupBawah.posisi <= 0) {
        this.sub = SUB_LIMBAH.ADUK;
        this.timer = 0;
        this.pengaduk.aktif = true;
        this.siklus.hitung++;
        this.statistik.siklusAntiMampetTotal++;
        this.batch.aduk++;
        if (this._siklusAktif) this._siklusAktif.ke = this.siklus.hitung;
        this._mqttStatus(`pengaduk aktif (siklus ${this.siklus.hitung}/${this.siklus.maks})`);
      }
    } else if (this.sub === SUB_LIMBAH.ADUK) {
      this._katupTarget = 0;
      this.pengaduk.aktif = true;
      if (this.timer >= LIMBAH.ADUK_DTK - 1e-9) {
        this.pengaduk.aktif = false;
        this.sub = SUB_LIMBAH.BUKA_KATUP;
        this.timer = 0;
        this._mqttStatus('pengadukan selesai — katup bawah dibuka kembali');
      }
    } else {
      this.pengaduk.aktif = false;
      if (floatPenuh) {
        this._pindah(S.FILTRASI, null, 'tangki POC penuh — filtrasi ditahan', t);
        this._aturTahan(true);
        this._resetEvaluasi();
        return;
      }
      this._katupTarget = 1;
      if (this.katupBawah.posisi >= 1) {
        this._pindah(S.FILTRASI, null, 'katup terbuka — evaluasi debit pasca-pengadukan', t);
        this._resetEvaluasi();
      }
    }
  }

  /** FR-20 langkah 2 & 6: nilai debit waterflow → lanjut / anti-mampet / Max Cycle Detection. */
  _evaluasiDebit(h, lpm, t) {
    if (this.katupBawah.posisi < 1) {
      this._resetEvaluasi();
      return;
    }
    this._dtkBuka += h;
    if (this._dtkBuka < A.STABIL_DTK) return;
    const db = this.debit;
    const sk = this._siklusAktif;
    if (lpm >= db.ambangMampetLpm) {
      this._dtkRendah = 0;
      this._akumRendah = 0;
      this._dtkNormal += h;
      this._akumNormal += lpm * h;
      if (sk && !sk.dinilai && this._dtkNormal >= A.NILAI_PULIH_DTK) this._nilaiSiklus(sk, 'PULIH', this._akumNormal / this._dtkNormal, t);
      if (this._dtkNormal >= A.RESET_NORMAL_DTK && (this.siklus.hitung > 0 || this._lambat)) {
        this.siklus.hitung = 0;
        if (this._lambat) {
          this._lambat = false;
          this._selesaikan('limbah-mampet-berat', 'Debit kembali normal');
        }
        this._mqttStatus('debit normal kembali — penghitung siklus direset');
      }
      return;
    }
    this._dtkNormal = 0;
    this._akumNormal = 0;
    this._dtkRendah += h;
    this._akumRendah += lpm * h;
    if (this._lambat) this._dtkLambat += h;
    if (this._dtkRendah < A.DEBOUNCE_DTK) return;

    // Debit rendah terkonfirmasi (rata-rata jendela debounce)
    const rata = this._akumRendah / this._dtkRendah;
    this._dtkRendah = 0;
    this._akumRendah = 0;
    this._cekSensorMacet(t);
    if (sk && !sk.dinilai) this._nilaiSiklus(sk, rata <= db.ambangNolLpm ? 'TETAP_NOL' : 'TETAP_RENDAH', rata, t);
    if (this.siklus.hitung < this.siklus.maks) {
      this._mulaiAntiMampet(rata, t);
      return;
    }
    if (rata <= db.ambangNolLpm) {
      this._siapPanen(rata, t, 'MAX_CYCLE');
      return;
    }
    // Jatah siklus habis tetapi cairan masih menetes: filtrasi lambat TANPA mengaduk lagi
    if (!this._lambat) {
      this._lambat = true;
      this._dtkLambat = 0;
      this._notif('limbah-mampet-berat', {
        level: 'peringatan',
        judul: 'Saringan Mampet Berulang — Filtrasi Lambat',
        isi: `Debit hanya ${fmt(rata, 1)} L/mnt setelah ${this.siklus.hitung}× pengadukan. Pengaduk dihentikan (Max Cycle), cairan disaring perlahan. Pertimbangkan panen keranjang saringan.`,
        aksi: { id: 'panenPadat', label: 'Panen pupuk padat' },
      });
      this._log('peringatan', `Mampet berulang: debit ${fmt(rata, 1)} L/mnt setelah ${this.siklus.hitung}× pengadukan — lanjut filtrasi lambat tanpa pengadukan.`);
    }
    if (this._dtkLambat >= A.BATAS_LAMBAT_DTK) this._siapPanen(rata, t, 'BATAS_LAMBAT');
  }

  _mulaiAntiMampet(rata, t) {
    const c = this.corong;
    const R = this._hambatan();
    const nyata = c.isiL >= A.MAMPET_NYATA_L; // kebenaran twin — controller tidak mengetahuinya
    const sk = {
      no: ++this._noSiklus, batch: this.batch.no, t: bulat(t, 0), ke: this.siklus.hitung + 1, maks: this.siklus.maks,
      debitPemicu: bulat(rata, 2), isiL: bulat(c.isiL, 1), sumbatan: bulat(R / (1 + R), 3),
      penyebab: nyata ? 'MAMPET' : 'AIR_HABIS', hasil: null, debitSesudah: null, dinilai: false,
    };
    this._siklusAktif = sk;
    this.siklusLog.push(sk);
    if (this.siklusLog.length > A.SIKLUS_LOG_MAKS) this.siklusLog.shift();
    if (nyata) {
      this.statistik.mampetSungguhan++;
      this.batch.mampet++;
    }
    const awalUrutan = this.siklus.hitung === 0;
    this._pindah(S.WASTE_ANTI_CLOGGING, SUB_LIMBAH.TUTUP_KATUP, `debit ${fmt(rata, 1)} L/mnt < ambang ${fmt(this.debit.ambangMampetLpm, 0)} L/mnt`, t);
    this._resetEvaluasi();
    this._log('info', `Anti-mampet ${sk.ke}/${sk.maks}: debit waterflow ${fmt(rata, 1)} L/mnt di bawah ambang ${fmt(this.debit.ambangMampetLpm, 0)} L/mnt → tutup katup → aduk ${LIMBAH.ADUK_DTK} dtk → buka katup.`);
    this._mqtt('tambak/limbah/event', { event: 'ANTI_CLOG_START', siklus: sk.ke, maks: sk.maks, debit_lpm: bulat(rata, 2) });
    if (awalUrutan) {
      this._notif(`limbah-antimampet-b${this.batch.no}`, {
        level: 'info',
        judul: 'Debit Turun — Siklus Anti-Mampet Otomatis',
        isi: `Batch #${this.batch.no}: debit waterflow turun ke ${fmt(rata, 1)} L/mnt (ambang ${fmt(this.debit.ambangMampetLpm, 0)} L/mnt). Katup bawah ditutup, pengaduk aktif ${LIMBAH.ADUK_DTK} dtk, lalu katup dibuka kembali (closed-loop FR-20).`,
        jendelaDtk: 6 * 3600,
      });
    }
  }

  _nilaiSiklus(sk, hasil, debit, t) {
    sk.hasil = hasil;
    sk.debitSesudah = bulat(debit, 2);
    sk.dinilai = true;
    sk.tNilai = bulat(t, 0);
    if (hasil === 'PULIH') {
      this._log('aman', `Debit pulih ${fmt(debit, 1)} L/mnt setelah pengadukan ${sk.ke} — filtrasi lanjut.`);
      this._mqtt('tambak/limbah/event', { event: 'ANTI_CLOG_PULIH', siklus: sk.ke, debit_lpm: bulat(debit, 2) });
    } else if (hasil === 'TETAP_NOL') {
      this.statistik.siklusNol++;
      this._log('info', `Debit tetap ~0 (${fmt(debit, 2)} L/mnt) setelah pengadukan ${sk.ke}/${this.siklus.maks}.`);
    } else if (hasil === 'TETAP_RENDAH') {
      this._log('info', `Debit masih rendah ${fmt(debit, 1)} L/mnt setelah pengadukan ${sk.ke}/${this.siklus.maks}.`);
    }
  }

  /** FR-20 langkah 6: hentikan siklus, katup TUTUP, notifikasi dashboard & layar gateway. */
  _siapPanen(rata, t, alasan) {
    this._katupTarget = 0;
    this.pengaduk.aktif = false;
    this._lambat = false;
    this._pindah(S.SLUDGE_HARVEST_READY, null, alasan === 'BATAS_LAMBAT' ? 'filtrasi lambat melewati batas waktu' : `Max Cycle Detection: debit ~0 setelah ${this.siklus.hitung}× pengadukan`, t);
    this._resetEvaluasi();
    this.statistik.siapPanenKali++;
    this.pupukPadat.siapPanen = true;
    const b = this.batch;
    b.aktif = false;
    b.selesaiT = bulat(t, 0);
    this._selesaikan(`limbah-antimampet-b${b.no}`, 'Batch selesai (Max Cycle Detection)');
    this._selesaikan('limbah-mampet-berat', 'Unit berhenti — menunggu panen');
    this._perbaruiTurunan();
    const kg = this.corong.padatanTotalKg;
    const pct = this.corong.keranjangPersen;
    const cair = this.corong.isiL;
    const pembuka = alasan === 'BATAS_LAMBAT'
      ? `Filtrasi lambat melewati ${fmt(A.BATAS_LAMBAT_DTK / 60, 0)} menit setelah ${this.siklus.hitung}× pengadukan — siklus dihentikan & katup bawah ditutup.`
      : `Max Cycle Detection: debit tetap ~0 (${fmt(rata, 2)} L/mnt) setelah ${this.siklus.hitung}× pengadukan — siklus dihentikan & katup bawah ditutup.`;
    const catatanTwin = cair > A.CAIRAN_MAMPET_BERAT_L
      ? ` Digital twin: ±${fmt(cair, 0)} L cairan masih tertahan (saringan mampet berat) — kuras berikutnya ditunda sampai keranjang dipanen.`
      : '';
    this._notif('limbah-siap-panen', {
      level: 'peringatan',
      judul: 'Pupuk Padat Siap Dipanen / Dikosongkan',
      isi: `${pembuka} Endapan ±${fmt(kg, 1)} kg basah (keranjang ${fmt(pct, 0)}%, ≈ ${rupiah(kg * LIMBAH.HARGA_PUPUK_PADAT_PER_KG)} asumsi). Angkat removable filter basket tanpa membongkar saringan.${catatanTwin}`,
      aksi: { id: 'panenPadat', label: 'Panen pupuk padat' },
    });
    this._log('peringatan', `SLUDGE_HARVEST_READY — Pupuk Padat Siap Dipanen/Dikosongkan: endapan ±${fmt(kg, 1)} kg (keranjang ${fmt(pct, 0)}%), ${this.siklus.hitung}× pengadukan, debit ${fmt(rata, 2)} L/mnt.`);
    this._mqtt('tambak/limbah/event', {
      event: 'SLUDGE_HARVEST_READY', alasan, siklus: this.siklus.hitung, maks: this.siklus.maks, debit_lpm: bulat(rata, 2),
      padatan_kg: kg, keranjang_persen: pct, layar: 'NOTIF: Pupuk Padat Siap Dipanen',
    });
    this._peristiwa('LIMBAH_SIAP_PANEN', { padatanKg: kg, keranjangPersen: pct, siklus: this.siklus.hitung, cairanTertahanL: bulat(cair, 1), alasan });
  }

  /** Sensor macet: corong baru terisi tetapi tidak ada satu pulsa pun sejak katup dibuka. */
  _cekSensorMacet(t) {
    if (this._pulsaSejakFill > 0) {
      if (!this.debit.sensorOk) {
        this.debit.sensorOk = true;
        this._selesaikan('limbah-flow-fault', 'Pulsa sensor waterflow terdeteksi kembali');
      }
      return;
    }
    if (this._isiFillL < 30 || !this.debit.sensorOk) return;
    this.debit.sensorOk = false;
    this.ctx.notif?.({
      kategori: 'perangkat', level: 'peringatan', sumber: 'Unit Pemisah Limbah', kunci: 'limbah-flow-fault', jendelaDtk: JENDELA_PERSISTEN,
      judul: 'Sensor Waterflow Unit Limbah Diduga Macet',
      isi: `Tidak ada pulsa padahal ±${fmt(this._isiFillL, 0)} L limbah baru masuk corong. Kemungkinan turbin macet/kabel putus atau saringan tersumbat total. Max Cycle Detection tetap membatasi pengaduk (${this.siklus.maks}×). Periksa sensor lalu kalibrasi ulang (uji 1 L).`,
    });
    this._log('peringatan', `Fault sensor waterflow unit limbah: 0 pulsa setelah ${fmt(this._isiFillL, 0)} L masuk corong.`);
    this._mqtt('tambak/limbah/event', { event: 'FLOW_FAULT', isi_l: bulat(this._isiFillL, 1) });
    this._peristiwa('LIMBAH_FAULT_SENSOR', { sensor: 'waterflow', jenis: 'TANPA_PULSA', perangkatId: 'esp32-limbah', t });
  }

  _resetEvaluasi() {
    this._dtkBuka = 0;
    this._dtkRendah = 0;
    this._akumRendah = 0;
    this._dtkNormal = 0;
    this._akumNormal = 0;
  }

  _pindah(state, sub, alasan, t) {
    this.state = state;
    this.sub = sub;
    this.timer = 0;
    this._mqttStatus(alasan, t);
  }

  _aturTahan(aktif) {
    if (aktif === this.tahan.aktif) return;
    this.tahan.aktif = aktif;
    this.tahan.alasan = aktif ? 'Tangki POC penuh (float switch) — katup bawah ditutup, filtrasi ditahan' : '';
    this._mqttStatus(aktif ? 'filtrasi ditahan: tangki POC penuh' : 'filtrasi dilanjutkan');
    this._log(aktif ? 'peringatan' : 'info', aktif
      ? 'Filtrasi ditahan: float switch tangki POC aktif, katup bawah corong ditutup.'
      : 'Float switch normal — filtrasi fraksi cair dilanjutkan.');
  }

  /** Masukkan limbah ke corong (dari engine atau injeksi skenario). */
  _masuk(liter, kg, kolamId, fraksiHalus) {
    const t = this._t();
    const c = this.corong;
    c.isiL += liter;
    this._sHalus += kg * fraksiHalus;
    this._sKasar += kg * (1 - fraksiHalus);
    this.statistik.limbahMasukL += liter;
    this.statistik.padatanMasukKg += kg;
    if (kolamId != null) this.sumberTerakhir = kolamId;
    if (this.state === S.SIAGA || this.state === S.SLUDGE_HARVEST_READY) {
      this.statistik.batch++;
      this.batch = { no: this.statistik.batch, aktif: true, mulaiT: bulat(t, 0), selesaiT: null, masukL: 0, padatanKg: 0, keluarL: 0, kolam: [], mampet: 0, aduk: 0 };
      this._pindah(S.PENGENDAPAN, null, 'limbah dasar kolam masuk corong — pengendapan gravitasi', t);
      this._log('info', `Batch limbah #${this.batch.no} dimulai${kolamId != null ? ` (Kolam ${kolamId})` : ''}: limbah dasar masuk corong → pengendapan gravitasi di atas saringan stainless.`);
    } else if (this.state !== S.PENGENDAPAN) {
      if (this._siklusAktif && !this._siklusAktif.dinilai) this._nilaiSiklus(this._siklusAktif, 'DIBATALKAN', 0, t);
      this.pengaduk.aktif = false;
      this._pindah(S.PENGENDAPAN, null, 'limbah tambahan masuk — katup ditutup untuk pengendapan', t);
    } else {
      this.timer = 0; // timer pengendapan di-reset tiap ada aliran masuk
    }
    this.siklus.hitung = 0; // ada cairan baru → hipotesis "air habis" gugur
    this._lambat = false;
    this._resetEvaluasi();
    const b = this.batch;
    b.masukL += liter;
    b.padatanKg += kg;
    if (kolamId != null && !b.kolam.includes(kolamId)) b.kolam.push(kolamId);
    this._isiSejakFiltrasi += liter;
  }

  _prosesInjeksi(h) {
    const inj = this._injeksi;
    const vol = Math.min(inj.sisaL, (inj.lpm * h) / 60);
    const ruang = Math.max(0, this.corong.kapasitasL - this.corong.isiL);
    const masuk = Math.min(vol, ruang);
    if (masuk > 0) this._masuk(masuk, masuk * inj.kgPerL, null, inj.fraksiHalus);
    inj.sisaL -= vol;
    if (inj.sisaL <= 1e-6 || ruang <= 0) this._injeksi = null;
  }

  _suntikPadatan(kgHalus, kgPori) {
    this._sHalus += kgHalus;
    this._pori += kgPori;
    this.statistik.padatanMasukKg += kgHalus + kgPori;
    this.batch.padatanKg += kgHalus + kgPori;
  }

  _fraksiHalus() {
    return this._t() < this.gangguan.halusEkstraSampai ? A.FRAKSI_HALUS_MAMPET : A.FRAKSI_HALUS;
  }

  /** Filtrat masuk tangki POC + estimasi nutrien kasar. */
  _kePoc(vol, lolosKg) {
    const tp = this.tangkiPoc;
    const masuk = Math.min(vol, Math.max(0, tp.kapasitasL - tp.isiL));
    if (vol > masuk) this.statistik.luapPocL += vol - masuk;
    if (masuk <= 0) return;
    const gL = Math.min(30, (this.batch.padatanKg * 1000) / Math.max(1, this.batch.masukL));
    const baru = tp.isiL + masuk;
    const n = A.NPK_DASAR.n + A.NPK_PER_GL.n * gL;
    const p = A.NPK_DASAR.p + A.NPK_PER_GL.p * gL;
    const k = A.NPK_DASAR.k + A.NPK_PER_GL.k * gL;
    tp.npk.n = (tp.npk.n * tp.isiL + n * masuk) / baru;
    tp.npk.p = (tp.npk.p * tp.isiL + p * masuk) / baru;
    tp.npk.k = (tp.npk.k * tp.isiL + k * masuk) / baru;
    tp.isiL = baru;
    tp.padatanLolosKg += (lolosKg * masuk) / vol;
    this.statistik.cairanKePocL += masuk;
  }

  /** Float switch tangki POC (+ peringatan dini). */
  _cekFloat(t) {
    const tp = this.tangkiPoc;
    const fr = tp.isiL / tp.kapasitasL;
    if (!tp.floatPenuh && fr >= LIMBAH.FLOAT_PENUH_FRAKSI) {
      tp.floatPenuh = true;
      if (this._pocHampir) this._selesaikan('limbah-poc-hampir', 'Digantikan notifikasi tangki penuh');
      this._notif('limbah-poc-penuh', {
        level: 'peringatan',
        judul: 'Tangki POC Penuh (Float Switch)',
        isi: `${tp.nama} terisi ${fmt(fr * 100, 0)}% (${fmt(tp.isiL, 0)} L). Katup bawah corong ditutup & kuras kolam otomatis ditunda (kunci pakan tetap aktif). Kosongkan/jual bahan baku POC ke mitra B2B (≈ ${rupiah(tp.isiL * LIMBAH.HARGA_POC_PER_L)}, asumsi).`,
        aksi: { id: 'jualPoc', label: 'Jual POC ke mitra B2B' },
      });
      this._log('peringatan', `Float switch tangki POC aktif (${fmt(fr * 100, 0)}%) — filtrasi ditahan, kuras otomatis ditunda.`);
      this._mqtt('tambak/limbah/event', { event: 'FLOAT_PENUH', poc_l: bulat(tp.isiL, 1), persen: bulat(fr * 100, 1) });
    } else if (tp.floatPenuh && fr < A.FLOAT_LEPAS_FRAKSI) {
      tp.floatPenuh = false;
      this._selesaikan('limbah-poc-penuh', `Tangki POC dikosongkan (${fmt(fr * 100, 0)}%)`);
      this._log('aman', `Float switch tangki POC normal kembali (${fmt(fr * 100, 0)}%).`);
      this._mqtt('tambak/limbah/event', { event: 'FLOAT_NORMAL', poc_l: bulat(tp.isiL, 1), persen: bulat(fr * 100, 1) });
    }
    if (!this._pocHampir && !tp.floatPenuh && fr >= A.POC_HAMPIR_FRAKSI) {
      this._pocHampir = true;
      this._notif('limbah-poc-hampir', {
        level: 'info',
        judul: 'Tangki POC Hampir Penuh',
        isi: `${tp.nama} terisi ${fmt(fr * 100, 0)}% (${fmt(tp.isiL, 0)} L). Jadwalkan pengambilan bahan baku POC oleh mitra B2B sebelum float switch menunda kuras.`,
        aksi: { id: 'jualPoc', label: 'Jual POC ke mitra B2B' },
      });
    } else if (this._pocHampir && fr < A.POC_HAMPIR_FRAKSI - 0.1) {
      this._pocHampir = false;
      this._selesaikan('limbah-poc-hampir', 'Tangki POC sudah dikosongkan');
    }
  }

  /** Keranjang saringan (removable filter basket): peringatan dini & penuh. */
  _cekKeranjang() {
    const pct = (100 * this._padatanTotal()) / LIMBAH.KERANJANG_KAPASITAS_KG;
    if (!this._keranjangHampir && pct >= A.KERANJANG_HAMPIR_PERSEN && pct < 100) {
      this._keranjangHampir = true;
      this._notif('limbah-keranjang-hampir', {
        level: 'info',
        judul: 'Keranjang Saringan Hampir Penuh',
        isi: `Endapan ±${fmt(this._padatanTotal(), 1)} kg (${fmt(pct, 0)}% dari ${fmt(LIMBAH.KERANJANG_KAPASITAS_KG, 0)} kg). Siapkan panen pupuk padat.`,
        aksi: { id: 'panenPadat', label: 'Panen pupuk padat' },
      });
    } else if (this._keranjangHampir && pct < A.KERANJANG_HAMPIR_PERSEN - 10) {
      this._keranjangHampir = false;
      this._selesaikan('limbah-keranjang-hampir', 'Keranjang sudah dikosongkan');
    }
    if (!this._keranjangPenuh && pct >= 100) {
      this._keranjangPenuh = true;
      this._notif('limbah-keranjang-penuh', {
        level: 'peringatan',
        judul: 'Keranjang Saringan Penuh',
        isi: `Endapan ±${fmt(this._padatanTotal(), 1)} kg mencapai kapasitas keranjang ${fmt(LIMBAH.KERANJANG_KAPASITAS_KG, 0)} kg. Kuras kolam berikutnya ditunda sampai pupuk padat dipanen.`,
        aksi: { id: 'panenPadat', label: 'Panen pupuk padat' },
      });
      this._log('peringatan', 'Keranjang saringan penuh — kuras berikutnya ditunda sampai panen pupuk padat.');
      this._mqtt('tambak/limbah/event', { event: 'KERANJANG_PENUH', padatan_kg: bulat(this._padatanTotal(), 2) });
    } else if (this._keranjangPenuh && pct < 100) {
      this._keranjangPenuh = false;
      this._selesaikan('limbah-keranjang-penuh', 'Keranjang sudah dikosongkan');
    }
  }

  /** Notifikasi saat kuras benar-benar ditolak (digabung dgn kunci kondisi → level naik ke kritis). */
  _notifTolak(h) {
    const tp = this.tangkiPoc;
    if (h.kode === 'POC_PENUH') {
      this._notif('limbah-poc-penuh', {
        level: 'kritis',
        judul: 'Tangki POC Penuh — Kuras Kolam Ditunda',
        isi: `Float switch ${tp.nama} aktif (${fmt((100 * tp.isiL) / tp.kapasitasL, 0)}%). Kuras otomatis ditunda, kunci pakan kolam tetap aktif. Kosongkan/jual ${fmt(tp.isiL, 0)} L bahan baku POC ke mitra B2B (≈ ${rupiah(tp.isiL * LIMBAH.HARGA_POC_PER_L)}, asumsi).`,
        aksi: { id: 'jualPoc', label: 'Jual POC ke mitra B2B' },
      });
    } else if (h.kode === 'KERANJANG_PENUH') {
      this._notif('limbah-keranjang-penuh', {
        level: 'kritis',
        judul: 'Keranjang Saringan Penuh — Kuras Kolam Ditunda',
        isi: `Endapan ±${fmt(this._padatanTotal(), 1)} kg memenuhi keranjang. Kuras otomatis ditunda, kunci pakan kolam tetap aktif. Panen pupuk padat untuk melanjutkan.`,
        aksi: { id: 'panenPadat', label: 'Panen pupuk padat' },
      });
    } else if (h.kode === 'MAMPET_BERAT') {
      this._notif('limbah-siap-panen', {
        level: 'kritis',
        judul: 'Saringan Mampet Berat — Kuras Kolam Ditunda',
        isi: `±${fmt(this.corong.isiL, 0)} L cairan tertahan di corong karena saringan mampet berat. Kuras otomatis ditunda, kunci pakan kolam tetap aktif. Panen keranjang saringan untuk melanjutkan.`,
        aksi: { id: 'panenPadat', label: 'Panen pupuk padat' },
      });
    }
  }

  _akhiriTolak(t) {
    const tl = this._tolak;
    this._tolak = null;
    this.alasanTolak = '';
    const ruangL = bulat(Math.max(0, this.corong.kapasitasL - this.corong.isiL), 1);
    if (tl && tl.kode !== 'CORONG_PENUH') {
      this._log('aman', 'Unit limbah siap menerima kuras kembali.');
      this._mqtt('tambak/limbah/event', { event: 'SIAP_TERIMA', ruang_l: ruangL, sebelumnya: tl.kode });
    }
    this._peristiwa('LIMBAH_SIAP_TERIMA', { ruangL, sebelumnya: tl ? tl.kode : null, t });
  }

  _teksLayar() {
    const info = INFO_STATE[this.state] || {};
    const dasar = info.layar || `LIMBAH: ${this.state}`;
    if (this.state === S.WASTE_ANTI_CLOGGING) return `${dasar} (${this.siklus.hitung}/${this.siklus.maks})`;
    if (this.tahan.aktif && (this.state === S.PENGENDAPAN || this.state === S.FILTRASI)) return 'LIMBAH: Filtrasi Ditahan — Tangki POC Penuh';
    return dasar;
  }

  _padatanTotal() {
    return this._sHalus + this._sKasar + this._sFlok + this._bed + this._pori;
  }

  _hambatan() {
    const isi = Math.min(1.5, (this._bed + this._pori) / LIMBAH.KERANJANG_KAPASITAS_KG);
    return A.A_PORI * this._pori + A.R_ENDAPAN_PENUH * isi * isi * isi;
  }

  _perbaruiTurunan() {
    const c = this.corong;
    const total = this._padatanTotal();
    c.padatanTersuspensiKg = bulat(this._sHalus + this._sKasar + this._sFlok, 4);
    c.padatanSaringanKg = bulat(this._bed + this._pori, 4);
    c.padatanTotalKg = bulat(total, 4);
    const R = this._hambatan();
    c.sumbatan = bulat(Math.min(0.999, R / (1 + R)), 4);
    c.keranjangPersen = bulat(Math.min(100, (100 * total) / c.kapasitasKeranjangKg), 2);
    c.isiPersen = bulat((100 * c.isiL) / c.kapasitasL, 2);
    const tp = this.tangkiPoc;
    tp.persen = bulat((100 * tp.isiL) / tp.kapasitasL, 2);
    tp.tssMgL = tp.isiL > 1 ? bulat((tp.padatanLolosKg * 1e6) / tp.isiL, 1) : 0;
    this.pupukPadat.estimasiKg = c.padatanTotalKg;
  }

  /** Penjaga: tidak boleh ada NaN/Infinity/negatif di state fisika. */
  _jaga() {
    let rusak = false;
    for (const k of KUNCI_JAGA) {
      if (!Number.isFinite(this[k])) { this[k] = 0; rusak = true; } else if (this[k] < 0 && k !== '_derau') this[k] = 0;
    }
    const c = this.corong;
    if (!Number.isFinite(c.isiL) || c.isiL < 0) { rusak = rusak || !Number.isFinite(c.isiL); c.isiL = 0; }
    const tp = this.tangkiPoc;
    if (!Number.isFinite(tp.isiL) || tp.isiL < 0) { rusak = true; tp.isiL = 0; }
    for (const u of ['n', 'p', 'k']) if (!Number.isFinite(tp.npk[u])) { tp.npk[u] = A.NPK_AWAL[u]; rusak = true; }
    if (!Number.isFinite(this.katupBawah.posisi)) { this.katupBawah.posisi = 0; rusak = true; }
    const db = this.debit;
    for (const k of ['lpm', 'frekuensiHz', 'lpmAktual', 'volumeTerukurL']) if (!Number.isFinite(db[k])) { db[k] = 0; rusak = true; }
    if (rusak) {
      this._perbaruiTurunan();
      if (!this._lapRusak) {
        this._lapRusak = true;
        this._log('kritis', 'Nilai fisika tidak valid di unit limbah — direset ke 0 (periksa masukan engine).');
      }
    }
  }

  // ---------- Utilitas konteks ----------
  _t() {
    return angka(typeof this.ctx.waktu === 'function' ? this.ctx.waktu() : 0);
  }

  _log(level, teks) {
    this.ctx.log?.(level, teks, 'limbah');
  }

  _mqtt(topik, payload, retain = false, arah = 'node→master') {
    this.ctx.mqtt?.(topik, arah, payload, retain);
  }

  _mqttStatus(alasan = '') {
    const tp = this.tangkiPoc;
    this._mqtt('tambak/limbah/status', {
      state: this.state, sub: this.sub, alasan,
      debit_lpm: bulat(this.debit.lpm, 2), f_hz: bulat(this.debit.frekuensiHz, 1),
      katup: bulat(this.katupBawah.posisi, 2), aduk: this.pengaduk.aktif,
      siklus: this.siklus.hitung, maks_siklus: this.siklus.maks,
      poc_persen: bulat((100 * tp.isiL) / tp.kapasitasL, 1), float_poc: tp.floatPenuh,
      keranjang_persen: bulat(this.corong.keranjangPersen, 1),
    }, true);
  }

  _peristiwa(nama, data) {
    this.ctx.peristiwa?.(nama, data);
  }

  _notif(kunci, n) {
    const obj = this.ctx.notif?.({ kategori: 'limbah', sumber: 'Unit Pemisah Limbah', kunci, jendelaDtk: JENDELA_PERSISTEN, ...n }) || null;
    if (kunci && obj) this._notifAktif[kunci] = obj;
    return obj;
  }

  /** Tandai notifikasi kondisi selesai (pakai ctx.selesaikanNotif bila engine menyediakannya). */
  _selesaikan(kunci, catatan) {
    if (typeof this.ctx.selesaikanNotif === 'function') {
      this.ctx.selesaikanNotif(kunci, catatan);
    } else {
      const obj = this._notifAktif[kunci];
      if (obj && !obj.selesai) {
        obj.selesai = true;
        obj.tSelesai = this._t();
        if (catatan) obj.catatanSelesai = catatan;
      }
    }
    delete this._notifAktif[kunci];
  }
}
