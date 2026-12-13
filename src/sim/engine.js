// =============================================================
// engine.js — Simulator klaster Akuakultur Cerdas (inti; kontrak di docs/SPEC.md §4–§5)
// Menyusun: fisika air & biota (fisika.js), sensor & kalibrasi (sensor.js), AI kualitas air
// (ai/evaluasi.js), FSM PRD §7 + Safety Interlock redundan MPU+STM32+ESP32 (FR-03..06),
// Master Gateway (MPU hang, watchdog, Dual Online/Offline, LED, buzzer, RPC) (FR-13..15),
// unit pemisah limbah (limbah.js), Smart Security Gateway (keamanan.js), cuaca + prakiraan AI
// (cuaca.js), notifikasi terpadu (notifikasi.js), dan kembaran konvensional pembanding.
// Deterministik per seed (buatRng) — tanpa Math.random.
// =============================================================
import {
  SKALA, SKALA_DEFAULT, KONFIGURASI, KONFIGURASI_DEFAULT, KOMODITAS_PER_KOLAM, DURASI_BOOTING_DTK, ambilKomoditas,
  bobotMenurutDoc, rasioPakanMenurutBobot, STATE, INFO_STATE, PORSI, INTERVAL, T_MULAI, GATEWAY, LIMBAH,
  AKTUATOR, DAFTAR_SKENARIO, PEMBANDING, FISIKA, JARINGAN,
} from './konstanta.js';
import { buatRng, gauss } from './acak.js';
import { luasKolamM2, volumeKolamL } from './kimia.js';
import { NotifikasiHub } from './notifikasi.js';
import { UnitLimbah } from './limbah.js';
import { GerbangKeamanan } from './keamanan.js';
import { Cuaca, kurvaHarian } from './cuaca.js';
import {
  buatAir, langkahAir, langkahBiota, keluarkanAir, tambahAir, komposisiInlet, ransumPerMakan, dosing,
} from './fisika.js';
import {
  buatPerangkatKeras, kalibrasiInstalasi, bacaSensor, majukanDrift, bacaStandar, galatPhSaatIni,
} from './sensor.js';
import { buatMemoriAi, perbaruiMemori, evaluasiKolam, hitungDosis } from '../ai/evaluasi.js';
import { INFO_MODEL } from '../ai/risiko.js';

const SUB = {
  CEK_UNIT_LIMBAH: 'CEK_UNIT_LIMBAH', KURAS: 'KURAS', TAHAN: 'TAHAN', DITUNDA: 'DITUNDA', ISI_ULANG: 'ISI_ULANG',
  ENDAPKAN: 'ENDAPKAN', EVALUASI: 'EVALUASI', PANTAU: 'PANTAU', HITUNG_DOSIS: 'HITUNG_DOSIS', DOSING: 'DOSING',
  HOMOGENISASI: 'HOMOGENISASI',
};
export const LABEL_SUB = {
  CEK_UNIT_LIMBAH: 'Cek kesiapan unit limbah', KURAS: 'Kuras dasar → corong pemisah', TAHAN: 'Tahan — corong sedang menyaring',
  DITUNDA: 'Ditunda — unit limbah menolak', ISI_ULANG: 'Isi ulang air bersih (inlet)', ENDAPKAN: 'Endapkan 5 menit',
  EVALUASI: 'Evaluasi ulang AI', PANTAU: 'Pantau — batas kuras 15–20% tercapai', HITUNG_DOSIS: 'AI hitung durasi dosing',
  DOSING: 'Dosing pump aktif', HOMOGENISASI: 'Homogenisasi 10 menit',
};
const PRIORITAS = { SECURITY_ISOLATION: 4, CLEANING: 3, PH_RECOVERY: 2, AERATION_ALERT: 1, NORMAL: 0 };
const TOGGLE = new Set(['aeratorMati', 'sequentialOff', 'sensorNull', 'sensorEkstrem', 'biofouling', 'nodeOffline', 'internetPutus']);
const ENV_IDEAL = { faktorCahaya: 0, hujanMmJam: 0, hujanEfektif: 0, suhuUdara: 28, anginMs: 2 };
const FMT = [0, 1, 2, 3].map((d) => new Intl.NumberFormat('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d }));
const fmt = (x, d = 1) => (Number.isFinite(x) ? FMT[d].format(x) : '–');
const jamTeks = (t) => {
  const s = ((t % 86400) + 86400) % 86400;
  return `${String(Math.floor(s / 3600)).padStart(2, '0')}.${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}`;
};
const perf = () => (globalThis.performance && typeof globalThis.performance.now === 'function' ? globalThis.performance.now() : Date.now());

function buatKolam(idx, skala, komoditasId, docAwal, kontrol, rngHw) {
  const profil = ambilKomoditas(komoditasId);
  const geom = skala.bentuk === 'persegi'
    ? { bentuk: 'persegi', sisiM: skala.sisiM, kedalamanM: skala.kedalamanM }
    : { bentuk: 'bundar', diameterM: skala.diameterM, kedalamanM: skala.kedalamanM };
  geom.luasM2 = luasKolamM2(geom);
  geom.V0 = volumeKolamL(geom);
  const phAwal = profil.ambang.PH_TARGET_DEFAULT;
  const hw = buatPerangkatKeras(rngHw);
  const k = {
    id: idx + 1,
    nama: `Kolam ${idx + 1}`,
    kontrol, // true = dikendalikan sistem; false = kembaran konvensional
    komoditasId: profil.id,
    profil,
    geom,
    air: buatAir(geom, phAwal, 27.5),
    nh3: 0.01,
    biota: null,
    ukur: { ph: phAwal, tds: 360, suhu: 27.5, do: 6, levelCm: skala.kedalamanM * 100, vPh: 2.36, vTds: 0.78, vDo: 27 },
    sensorFault: { ph: null, tds: null, suhu: null, do: null, level: null },
    ai: { risiko: 0.05, porsi: PORSI.PENUH, alasanPorsi: 'Air optimal', phPred: phAwal, phDelta: 0, anomali: 'POLA_HARIAN', dataDatar: false, dataTidakValid: false, sensorTidakValid: [], modeAman: false, nilaiEfektif: { ph: phAwal, tds: 360, suhu: 27.5, do: 6 }, phRataHarian: phAwal, fitur: [], t: 0 },
    fsm: { state: STATE.NORMAL, sub: null, alasan: 'Air sehat', masukT: T_MULAI, siklus: 0, timer: 0, subT: T_MULAI, calon: null },
    akt: { servo: false, aerator: 'NORMAL', aeratorAktual: 'NORMAL', drain: false, inlet: false, pompaUp: false, pompaDown: false, drainDtk: 0, servoSisaG: 0, dosingSampai: 0 },
    kunci: { mpu: false, stm32: false, node: false },
    targetPh: phAwal,
    trimPhAktif: true,
    online: true,
    terisolasi: false,
    stat: {
      pakanJadwalKg: 0, pakanDiberiKg: 0, pakanTermakanKg: 0, pakanTerbuangKg: 0, kurasKali: 0, volumeKurasL: 0,
      kurasHarianL: 0, dosingKali: 0, tolakManual: 0, jadwalDilewati: 0, menitNh3Toksik: 0, menitDoKritis: 0,
      menitPhLuar: 0, mortalitasEkor: 0, energiAeratorKwh: 0, limbahKeUnitL: 0, limbahKeSelokanL: 0, manualDiterima: 0,
      trimKali: 0, bukaanDrain: 0, watchdogTutup: 0, luapanHujanL: 0,
    },
    riwayat: [],
    // ---- internal ----
    hw,
    kalibrasi: kalibrasiInstalasi(hw),
    memAi: buatMemoriAi(),
    logPakan: [], // [{t, kg, sumber}]
    dosingLog: [], // [{t, arah, dtk, ph, target, mode}] terbaru di depan
    kurasLog: [], // [{t, aksi, liter, oleh}] terbaru di depan
    skn: { aeratorRusak: false, bloomSampai: 0 },
    pakanAirKg: 0,
    kuras: { kejadian: null, putaranL: 0, rencanaPutaranL: 0, bukaan: null, levelAwalCm: null },
    trimT: -Infinity,
  };
  k.biota = buatBiota(profil, geom, docAwal);
  return k;
}

function buatBiota(profil, geom, doc) {
  const jumlah = Math.round(profil.tebar.padatPerM2 * geom.luasM2);
  const bobotG = bobotMenurutDoc(profil, doc);
  return {
    jumlah, hidup: jumlah, bobotG, biomassaKg: (jumlah * bobotG) / 1000, biomassaAwalKg: (jumlah * bobotG) / 1000,
    isiPerutKg: 0, rasioPakan: rasioPakanMenurutBobot(profil, bobotG), mortalitasPersen: 0, nafsu: 1, matiStresEkor: 0, stres: 0,
  };
}

/** true bila jadwal jam `jam` terlewati pada selang (tLama, t]. */
function lewatJam(tLama, t, jam) {
  const tj = Math.floor((t - jam * 3600) / 86400) * 86400 + jam * 3600;
  return tj > tLama && tj <= t;
}

const HISTERESIS_RISIKO = 0.15; // (asumsi) cegah keluar-masuk CLEANING saat risiko berosilasi di sekitar ambang

export class Simulator {
  /**
   * @param {{seed?:number, skala?:'klaster'|'prototipe', konfigurasi?:'pascaHibah'|'praHibah', tangkiPocId?:string,
   *          docAwal?:number, prediksi?:Function, tanpaPemanasan?:boolean}} opsi
   *   prediksi: pengganti model risiko (hanya skrip ml/)
   */
  constructor(opsi = {}) {
    this.opsi = {
      seed: 20261211, skala: SKALA_DEFAULT, konfigurasi: KONFIGURASI_DEFAULT, tangkiPocId: LIMBAH.TANGKI_POC_DEFAULT,
      docAwal: 45, prediksi: null, tanpaPemanasan: false, ...opsi,
    };
    this.skala = SKALA[this.opsi.skala] || SKALA[SKALA_DEFAULT];
    this.konfigurasi = KONFIGURASI[this.opsi.konfigurasi] || KONFIGURASI[KONFIGURASI_DEFAULT];
    this.t = T_MULAI;
    this.versi = 0;
    this.opsiSistem = { sequentialReading: true, autoLambat: true };
    this.booting = null; // null | { kolamId, kolamNama, targetId, targetNama, dariId, totalDtk, sisaDtk }
    this.saranKecepatan = null;
    this.mqtt = [];
    this.log = [];
    this.rpc = [];
    this.nomor = 0;
    this.toggle = {}; // skenario toggle aktif: {'aeratorMati:2': true, internetPutus: true, ...}
    this.latensiInterlock = []; // sampel penolakan Manual Feed (ms)
    this.riwayatManual = []; // [{t, kolam, sumber, diterima, latensiMs, alasan}] terbaru di depan
    this.statOffline = { evalHarus: 0, evalJalan: 0, detikOffline: 0 };
    this._rng = buatRng(this.opsi.seed, 'engine');
    this._rngSensor = buatRng(this.opsi.seed, 'sensor');
    this._rngLatensi = buatRng(this.opsi.seed, 'latensi');
    this._rngUi = buatRng(this.opsi.seed, 'ui-kalibrasi');
    this._sisa = 0;
    this.notif = new NotifikasiHub(() => this.t);

    const ctx = {
      buatRng: (label) => buatRng(this.opsi.seed, label),
      waktu: () => this.t,
      notif: (n) => this.notif.tambah(n),
      mqtt: (topik, arah, payload, retain = false) => this.kirimMqtt(topik, arah, payload, retain),
      log: (level, teks, sumber = null) => this.catat(level, teks, sumber),
      peristiwa: (nama, data) => this.terimaPeristiwa(nama, data),
      sarankanKecepatan: (nilai, alasan = '') => { this.saranKecepatan = { nilai, alasan }; },
    };
    this.ctx = ctx;
    const komoditas = KOMODITAS_PER_KOLAM[this.skala.id];
    const rngHw = buatRng(this.opsi.seed, 'perangkat-keras');
    this.kolam = komoditas.map((kid, i) => buatKolam(i, this.skala, kid, this.opsi.docAwal, true, rngHw));
    this.pembanding = komoditas.map((kid, i) => buatKolam(i, this.skala, kid, this.opsi.docAwal, false, rngHw));
    for (const p of this.pembanding) { p.nama = `${p.nama} (konvensional)`; p.trimPhAktif = false; }
    this.gateway = {
      mpu: { status: 'OK', hangSampai: 0, hangMulai: 0, reboot: 0 },
      stm32: { status: 'OK', kunciDipegang: [] },
      internet: { online: true, mbpsWan: 18.4, mbpsLan: 0.12, latensiMs: 42 },
      cloud: { antrean: 0, terkirim: 0, terakhirSinkronT: T_MULAI, platform: 'Vercel', status: 'TERSINKRON' },
      led: { normal: true, peringatan: false, lockout: false, keamanan: false },
      buzzer: { aktif: false, bisu: false, hitung: 0, alasan: '', bunyiSampai: 0 },
      layarId: GATEWAY.LAYAR_DEFAULT,
    };
    if (!this.opsi.tanpaPemanasan) this._pemanasan();
    this.cuaca = new Cuaca(ctx, {});
    this.limbah = new UnitLimbah(ctx, { tangkiPocId: this.opsi.tangkiPocId });
    this.keamanan = new GerbangKeamanan(ctx, { kolamIds: this.kolam.map((k) => k.id), adaUnitLimbah: true, adaDo: this.adaDo });
    for (const k of this.kolam) this._kirimStatus(k);
    this.catat('info', `Sistem menyala: ${this.skala.nama} (${this.skala.ringkas}), konfigurasi ${this.konfigurasi.nama} (${this.konfigurasi.ringkas}).`);
    this.kirimRpc('MPU→STM32', 'sinkron_awal', { kolam: this.kolam.map((k) => k.id), feed_lock: false });
  }

  // ---------- Waktu ----------
  get jam() { return (((this.t % 86400) + 86400) % 86400) / 3600; }
  get hari() { return Math.floor(this.t / 86400) + 1; }
  get doc() { return this.opsi.docAwal + this.hari - 1; }
  get docPecahan() { return this.opsi.docAwal + (this.t - T_MULAI) / 86400; }
  get adaDo() { return this.konfigurasi.adaDo; }
  get mpuOk() { return this.gateway.mpu.status === 'OK'; }

  // ---------- Log, MQTT, RPC ----------
  catat(level, teks, sumber = null) {
    this.log.unshift({ id: ++this.nomor, t: this.t, level, teks, sumber });
    if (this.log.length > 300) this.log.pop();
  }
  kirimMqtt(topik, arah, payload, retain = false) {
    this.mqtt.unshift({ id: ++this.nomor, t: this.t, topik, arah, qos: 1, retain, payload });
    if (this.mqtt.length > 150) this.mqtt.pop();
  }
  kirimRpc(arah, metode, data) {
    this.rpc.unshift({ id: ++this.nomor, t: this.t, arah, metode, data });
    if (this.rpc.length > 100) this.rpc.pop();
  }
  cariKolam(id) { return this.kolam.find((x) => x.id === Number(id)) || null; }

  terimaPeristiwa(nama, data) {
    const k = data && data.kolamId != null ? this.cariKolam(data.kolamId) : null;
    if (nama === 'ISOLASI_NODE' && k) {
      k.terisolasi = true;
      this._masukState(k, STATE.SECURITY_ISOLATION, `Node diisolasi: ${data.alasan || 'aktivitas mencurigakan'}`);
      this._aturKunci(k, true, 'Isolasi keamanan — failsafe lokal');
      this.saranKecepatan = this.saranKecepatan || { nilai: 10, alasan: 'Insiden keamanan — diperlambat agar isolasi terlihat' };
    } else if (nama === 'PULIH_NODE' && k) {
      k.terisolasi = false;
      if (k.fsm.state === STATE.SECURITY_ISOLATION) this._masukState(k, STATE.NORMAL, 'Node dipulihkan admin — kembali ke jaringan produksi');
      this._evaluasiFsm(k, true);
    } else if (nama === 'CUACA_PERINGATAN') {
      // dicatat oleh modul cuaca; FSM membaca sim.cuaca langsung tiap evaluasi
    }
    this.versi++;
  }

  // =========================================================
  // Loop utama
  // =========================================================
  maju(detik) {
    const dt = INTERVAL.LANGKAH_DTK;
    this._sisa += Math.max(0, detik);
    let n = 0;
    // Anggaran waktu: pada kecepatan timelapse (7200x/36000x) satu panggilan
    // bisa >1 s dan membekukan UI. Sisa langkah TIDAK dibuang: tetap di
    // _sisa dan dilanjutkan pada panggilan berikutnya, urutan langkah sama
    // sehingga hasil deterministik tidak berubah.
    const t0 = (typeof performance !== 'undefined' ? performance.now() : Date.now());
    const ANGGARAN_MS = 12;
    while (this._sisa >= dt) {
      this.langkah(dt);
      this._sisa -= dt;
      n++;
      const kini = (typeof performance !== 'undefined' ? performance.now() : Date.now());
      if (kini - t0 >= ANGGARAN_MS) break;
    }
    if (n) this.versi++;
  }

  langkah(dt) {
    const tLama = this.t;
    this.t += dt;
    const t = this.t;
    this.cuaca.langkah(dt, t);
    const env = this.cuaca.pengaruhKolam();
    this._langkahGateway(dt);
    for (const k of this.kolam) this._langkahKolam(k, dt, env, tLama);
    for (const k of this.pembanding) this._langkahPembanding(k, dt, env, tLama);
    this.limbah.langkah(dt);
    if (this.mpuOk) {
      this.keamanan.langkah(dt, {
        t, internetOnline: this.gateway.internet.online, kolam: this.kolam, limbahOnline: true,
        limbahAktif: this.limbah.state !== 'SIAGA', adaDo: this.adaDo,
      });
    }
    if (Math.floor(t / INTERVAL.EVAL_AI_DTK) > Math.floor(tLama / INTERVAL.EVAL_AI_DTK)) this._evaluasiSemua();
    if (Math.floor(t / INTERVAL.SINKRON_CLOUD_DTK) > Math.floor(tLama / INTERVAL.SINKRON_CLOUD_DTK)) this._sinkronCloud();
    if (Math.floor(t / INTERVAL.RIWAYAT_DTK) > Math.floor(tLama / INTERVAL.RIWAYAT_DTK)) this._catatRiwayat();
    if (Math.floor(t / 86400) > Math.floor(tLama / 86400)) for (const k of [...this.kolam, ...this.pembanding]) k.stat.kurasHarianL = 0;
    this._perbaruiIndikator();
  }

  // ---------- Kolam terkendali ----------
  _langkahKolam(k, dt, env, tLama) {
    const t = this.t;
    for (const jam of k.profil.pakan.jadwalJam) if (lewatJam(tLama, t, jam)) this._jadwalPakan(k);
    this._servo(k, dt);
    this._aliranKatup(k, dt);
    if (this.mpuOk && k.online) this._subLangkah(k, dt);
    if (t >= k.akt.dosingSampai) { k.akt.pompaUp = false; k.akt.pompaDown = false; }
    k.akt.aeratorAktual = k.skn.aeratorRusak ? 'MATI' : k.akt.aerator;
    const cerna = langkahBiota(k, dt, this.docPecahan);
    langkahAir(k, dt, env, { modeAerator: k.akt.aeratorAktual, cerna, t });
    majukanDrift(k, dt);
    this._statKolam(k, dt);
  }

  _statKolam(k, dt) {
    const A = k.profil.ambang;
    const m = dt / 60;
    if (k.nh3 > A.NH3_TOKSIK) k.stat.menitNh3Toksik += m;
    if (k.air.do < A.DO_KRITIS) k.stat.menitDoKritis += m;
    if (k.air.ph < A.PH_MIN || k.air.ph > A.PH_MAX) k.stat.menitPhLuar += m;
    k.stat.energiAeratorKwh += ((AKTUATOR.AERATOR_DAYA_W[k.akt.aeratorAktual] || 0) * dt) / 3.6e6;
  }

  _servo(k, dt) {
    if (k.akt.servoSisaG > 0) {
      const g = Math.min(k.akt.servoSisaG, AKTUATOR.SERVO_G_PER_DTK * dt);
      k.akt.servoSisaG -= g;
      k.pakanAirKg += g / 1000;
      k.akt.servo = k.akt.servoSisaG > 1e-6;
    } else k.akt.servo = false;
  }

  _jadwalPakan(k) {
    const ransum = ransumPerMakan(k);
    k.stat.pakanJadwalKg += ransum;
    const jam = jamTeks(this.t);
    let alasan = '';
    if (!this.mpuOk) alasan = 'MPU reboot — jadwal ditahan STM32 (kunci fisik dipegang)';
    else if (!k.online) alasan = 'Node ESP32 offline — failsafe lokal mengunci pakan';
    else if (this.terkunci(k)) alasan = this.alasanKunci(k);
    if (alasan) {
      k.stat.jadwalDilewati++;
      this.catat('peringatan', `${k.nama}: jadwal pakan ${jam} dilewati — ${alasan}.`, `kolam${k.id}`);
      this.notif.tambah({ kategori: 'pakan', level: 'peringatan', judul: `${k.nama}: jadwal pakan dilewati`, isi: `Jadwal ${jam} (${fmt(ransum, 2)} kg) tidak dijatuhkan: ${alasan}.`, kolamId: k.id, kunci: `jadwal-lewat-${k.id}`, jendelaDtk: 6 * 3600, aksi: { id: 'budidaya', label: 'Lihat interlock' } });
      return;
    }
    const porsi = this.porsiEfektif(k);
    const kg = ransum * porsi.faktor;
    if (kg <= 0.0005) return;
    k.akt.servoSisaG += kg * 1000;
    k.akt.servo = true;
    k.logPakan.push({ t: this.t, kg, sumber: 'jadwal' });
    if (k.logPakan.length > 400) k.logPakan.splice(0, k.logPakan.length - 400);
    k.stat.pakanDiberiKg += kg;
    this.kirimMqtt(`tambak/kolam${k.id}/cmd`, 'master→node', { aktuator: 'servo_pakan', aksi: 'BUKA', gram: Math.round(kg * 1000), porsi: porsi.kode, durasi_s: Math.round((kg * 1000) / AKTUATOR.SERVO_G_PER_DTK) });
    if (porsi.faktor < 1) this.catat('info', `${k.nama}: pakan ${jam} porsi AI ${porsi.label} (${fmt(kg, 2)} kg) — ${k.ai.alasanPorsi || ''}.`, `kolam${k.id}`);
  }

  // Aliran fisik katup drain & inlet (berjalan walau MPU hang — watchdog ESP32 jadi cadangan)
  _aliranKatup(k, dt) {
    const akt = k.akt;
    if (akt.drain) {
      const b = k.kuras.bukaan;
      let l = (AKTUATOR.DEBIT_DRAIN_LPM * dt) / 60;
      if (this.mpuOk && b) l = Math.min(l, Math.max(0, b.sisaL));
      if (l > 0) {
        const res = keluarkanAir(k.air, l);
        const r = this.limbah.terimaLimbah(res.liter, res.padatanKg, k.id);
        k.stat.volumeKurasL += res.liter;
        k.stat.kurasHarianL += res.liter;
        k.stat.limbahKeUnitL += r.diterimaL;
        k.stat.limbahKeSelokanL += r.luapL;
        if (b) { b.sisaL -= res.liter; b.liter += res.liter; b.padatanKg += res.padatanKg; }
        if (k.kuras.kejadian) k.kuras.kejadian.totalL += res.liter;
        k.kuras.putaranL += res.liter;
      }
      akt.drainDtk += dt;
      if (this.mpuOk && (!b || b.sisaL <= 1e-6 || akt.drainDtk >= AKTUATOR.KURAS_PER_BUKAAN_DTK)) this._tutupDrain(k, 'master');
      else if (akt.drainDtk >= AKTUATOR.WATCHDOG_DRAIN_DTK) this._tutupDrain(k, 'watchdog');
    }
    if (akt.inlet) {
      const kurang = k.geom.V0 - k.air.volumeL;
      const l = Math.min((AKTUATOR.DEBIT_INLET_LPM * dt) / 60, Math.max(0, kurang));
      if (l > 0) tambahAir(k.air, l, komposisiInlet());
      if (k.geom.V0 - k.air.volumeL <= 1) {
        akt.inlet = false;
        this.kirimMqtt(`tambak/kolam${k.id}/cmd`, 'node→master', { aktuator: 'inlet', aksi: 'TUTUP', alasan: 'level normal (JSN-SR04T)' });
      }
    }
  }

  _bukaDrain(k, targetL) {
    k.akt.drain = true;
    k.akt.drainDtk = 0;
    k.kuras.bukaan = { mulaiT: this.t, targetL, sisaL: targetL, liter: 0, padatanKg: 0 };
    k.stat.bukaanDrain++;
    this.kirimMqtt(`tambak/kolam${k.id}/cmd`, 'master→node', { aktuator: 'drain', aksi: 'BUKA', target_l: Math.round(targetL), maks_s: AKTUATOR.KURAS_PER_BUKAAN_DTK, watchdog_s: AKTUATOR.WATCHDOG_DRAIN_DTK });
  }

  _tutupDrain(k, oleh) {
    const b = k.kuras.bukaan;
    k.akt.drain = false;
    const durasi = k.akt.drainDtk;
    k.kurasLog.unshift({ t: this.t, aksi: 'TUTUP', oleh, liter: b ? Math.round(b.liter) : 0, padatanKg: b ? b.padatanKg : 0, durasiDtk: durasi });
    if (k.kurasLog.length > 60) k.kurasLog.pop();
    k.kuras.bukaan = null;
    k.akt.drainDtk = 0;
    if (oleh === 'watchdog') {
      k.stat.watchdogTutup++;
      this.catat('kritis', `${k.nama}: WATCHDOG ESP32 menutup katup drain setelah ${fmt(durasi, 0)} dtk (MPU tidak merespons).`, `esp32-kolam${k.id}`);
      this.notif.tambah({ kategori: 'sistem', level: 'kritis', judul: `Watchdog menutup drain ${k.nama}`, isi: `Katup bottom drain ditutup otomatis oleh watchdog ESP32 (${fmt(durasi, 0)} dtk ≤ 180 dtk) karena MPU tidak merespons. Volume kuras tetap aman.`, kolamId: k.id, kunci: `watchdog-${k.id}` });
      this.kirimMqtt(`tambak/kolam${k.id}/event`, 'node→master', { event: 'WATCHDOG_DRAIN', durasi_s: Math.round(durasi) });
    } else {
      this.kirimMqtt(`tambak/kolam${k.id}/cmd`, 'master→node', { aktuator: 'drain', aksi: 'TUTUP', liter: b ? Math.round(b.liter) : 0 });
    }
  }

  // ---------- FSM sub-langkah (dijalankan MPU tiap langkah) ----------
  _subLangkah(k, dt) {
    const f = k.fsm;
    const S = f.state;
    f.timer += dt;
    if (S === STATE.CLEANING) this._subCleaning(k, dt);
    else if (S === STATE.PH_RECOVERY) this._subPh(k, dt);
    else if (S === STATE.NORMAL || S === STATE.AERATION_ALERT) this._rawatRutin(k);
  }

  _pindahSub(k, sub, alasan = null) {
    k.fsm.sub = sub;
    k.fsm.subT = this.t;
    k.fsm.timer = 0;
    if (alasan) k.fsm.alasan = alasan;
    this._kirimStatus(k);
  }

  _subCleaning(k) {
    const f = k.fsm;
    const kr = k.kuras;
    const A = AKTUATOR;
    switch (f.sub) {
      case SUB.CEK_UNIT_LIMBAH: {
        const cek = this.limbah.bisaTerima(Math.min(kr.rencanaPutaranL - kr.putaranL, A.KURAS_RUANG_MIN_L));
        if (cek.ok) this._pindahSub(k, SUB.KURAS);
        else if (cek.kode === 'CORONG_PENUH') this._pindahSub(k, SUB.TAHAN, `Corong sedang menyaring (${cek.alasan})`);
        else this._tunda(k, cek);
        break;
      }
      case SUB.KURAS: {
        if (k.akt.drain) break;
        const sisa = kr.rencanaPutaranL - kr.putaranL;
        const batasL = A.KURAS_MAKS_FRAKSI * k.geom.V0 - (kr.kejadian ? kr.kejadian.totalL : 0);
        const turunCm = kr.levelAwalCm != null && k.ukur.levelCm != null ? kr.levelAwalCm - k.ukur.levelCm : 0;
        const batasCm = A.KURAS_MAKS_FRAKSI * k.geom.kedalamanM * 100;
        if (sisa <= 5 || batasL <= 5 || turunCm >= batasCm) {
          if (turunCm >= batasCm) this.catat('peringatan', `${k.nama}: JSN-SR04T — level turun ${fmt(turunCm, 1)} cm (batas ${fmt(batasCm, 0)} cm), kuras dihentikan.`, `kolam${k.id}`);
          k.akt.inlet = true;
          this.kirimMqtt(`tambak/kolam${k.id}/cmd`, 'master→node', { aktuator: 'inlet', aksi: 'BUKA', target: 'level normal' });
          this._pindahSub(k, SUB.ISI_ULANG, 'Tutup drain → buka inlet air bersih');
          break;
        }
        const cek = this.limbah.bisaTerima(Math.min(sisa, A.KURAS_RUANG_MIN_L));
        if (cek.ok) {
          const target = Math.min(sisa, batasL, cek.ruangL - 5, (A.DEBIT_DRAIN_LPM * A.KURAS_PER_BUKAAN_DTK) / 60);
          this._bukaDrain(k, Math.max(10, target));
          f.alasan = `Bukaan drain ke-${k.stat.bukaanDrain} → corong (${fmt(target, 0)} L)`;
        } else if (!cek.ok && cek.kode !== 'CORONG_PENUH') this._tunda(k, cek);
        else this._pindahSub(k, SUB.TAHAN, 'Tahan — menunggu ruang corong (filtrasi berjalan)');
        break;
      }
      case SUB.TAHAN: {
        const cek = this.limbah.cekTerima(A.KURAS_RUANG_MIN_L);
        if (cek.ok) this._pindahSub(k, SUB.KURAS, 'Ruang corong tersedia — kuras dilanjutkan');
        else if (cek.kode !== 'CORONG_PENUH') this._tunda(k, this.limbah.bisaTerima(A.KURAS_RUANG_MIN_L));
        break;
      }
      case SUB.DITUNDA: {
        if (f.timer < 60) break;
        f.timer = 0;
        const cek = this.limbah.bisaTerima(A.KURAS_RUANG_MIN_L);
        if (cek.ok) {
          this.notif.selesaikan(`kuras-tunda-${k.id}`, 'Unit limbah siap menerima');
          this._pindahSub(k, SUB.KURAS, 'Unit limbah siap — kuras dilanjutkan');
        }
        break;
      }
      case SUB.ISI_ULANG: {
        if (!k.akt.inlet) this._pindahSub(k, SUB.ENDAPKAN, 'Level normal — endapkan 5 menit');
        break;
      }
      case SUB.ENDAPKAN: {
        if (f.timer >= A.ENDAPKAN_DTK) this._pindahSub(k, SUB.EVALUASI, 'Evaluasi ulang kualitas air oleh AI');
        break;
      }
      default: break; // EVALUASI & PANTAU diputuskan di _evaluasiFsm (butuh hasil AI terbaru)
    }
  }

  _tunda(k, cek) {
    if (k.fsm.sub !== SUB.DITUNDA) {
      this._pindahSub(k, SUB.DITUNDA, `Kuras DITUNDA: ${cek.alasan} (kunci pakan tetap aktif)`);
      this.notif.tambah({ kategori: 'limbah', level: 'kritis', judul: `${k.nama}: kuras ditunda`, isi: `${cek.alasan}. Kunci pakan tetap aktif sampai kuras selesai.`, kolamId: k.id, kunci: `kuras-tunda-${k.id}`, aksi: { id: 'limbah', label: 'Buka unit limbah' } });
    }
  }

  _subPh(k) {
    const f = k.fsm;
    switch (f.sub) {
      case SUB.HITUNG_DOSIS: {
        const A = k.profil.ambang;
        const tujuan = Math.min(A.PH_KELUAR_MAX - 0.1, Math.max(A.PH_KELUAR_MIN + 0.1, k.targetPh));
        const d = hitungDosis({ ph: k.ai.nilaiEfektif.ph, phPred: k.ai.phPred, target: tujuan, mode: 'RECOVERY' });
        if (!d.arah) { this._pindahSub(k, SUB.EVALUASI, 'pH mendekati target — evaluasi'); break; }
        this._dosing(k, d);
        this._pindahSub(k, SUB.DOSING, `Dosing ${d.arah === 'UP' ? 'pH-Up' : 'pH-Down'} ${fmt(d.durasiDtk, 1)} dtk (maks 4 dtk) → target ${fmt(tujuan, 2)}`);
        f.siklus++;
        break;
      }
      case SUB.DOSING: {
        if (this.t >= k.akt.dosingSampai) this._pindahSub(k, SUB.HOMOGENISASI, 'Tunggu homogenisasi 10 menit');
        break;
      }
      case SUB.HOMOGENISASI: {
        if (f.timer >= AKTUATOR.HOMOGENISASI_DTK) this._pindahSub(k, SUB.EVALUASI, 'Evaluasi ulang pH');
        break;
      }
      default: break;
    }
  }

  _dosing(k, d) {
    dosing(k.air, d.arah, d.durasiDtk, k.geom.V0, AKTUATOR.DOSING_ALK_MEQ_PER_DTK);
    if (d.arah === 'UP') k.akt.pompaUp = true; else k.akt.pompaDown = true;
    k.akt.dosingSampai = this.t + d.durasiDtk;
    k.stat.dosingKali++;
    if (d.mode === 'TRIM') k.stat.trimKali++;
    k.dosingLog.unshift({ t: this.t, arah: d.arah, dtk: d.durasiDtk, ph: k.ai.nilaiEfektif.ph, target: d.target, mode: d.mode, selisih: d.selisih });
    if (k.dosingLog.length > 80) k.dosingLog.pop();
    this.kirimMqtt(`tambak/kolam${k.id}/cmd`, 'master→node', { aktuator: d.arah === 'UP' ? 'pompa_ph_up' : 'pompa_ph_down', durasi_s: d.durasiDtk, mode: d.mode, target_ph: d.target });
    this.catat('info', `${k.nama}: dosing ${d.arah === 'UP' ? 'pH-Up' : 'pH-Down'} ${fmt(d.durasiDtk, 1)} dtk (${d.mode === 'TRIM' ? 'trim semi-otomatis' : 'PH_RECOVERY'}), pH ${fmt(k.ai.nilaiEfektif.ph, 2)} → target ${fmt(d.target, 2)}.`, `kolam${k.id}`);
  }

  // Perawatan rutin saat NORMAL/AERATION_ALERT: trim pH semi-otomatis (FR-03) & isi ulang evaporasi
  _rawatRutin(k) {
    const A = k.profil.ambang;
    const t = this.t;
    // Trim memakai rata-rata harian ter-deseasonalisasi (bukan fluktuasi siang–malam) → butuh pola harian terpelajari
    const polaSiap = k.ai.polaHarian && k.ai.polaHarian.bobotBelajar >= 0.5;
    if (k.trimPhAktif && polaSiap && k.fsm.state === STATE.NORMAL && t - k.trimT >= AKTUATOR.DOSING_TRIM_JEDA_DTK && !k.ai.modeAman && k.ai.t > 0) {
      const rata = k.ai.phRataHarian;
      if (Number.isFinite(rata) && Math.abs(rata - k.targetPh) > A.PH_TOLERANSI / 2) {
        const d = hitungDosis({ ph: rata, phPred: rata, target: k.targetPh, mode: 'TRIM' });
        if (d.arah) { this._dosing(k, d); k.trimT = t; }
      }
    }
    if (!k.akt.inlet && !k.akt.drain && k.ukur.levelCm != null && k.ukur.levelCm < k.geom.kedalamanM * 100 - AKTUATOR.TOPUP_CM) {
      k.akt.inlet = true;
      this.kirimMqtt(`tambak/kolam${k.id}/cmd`, 'master→node', { aktuator: 'inlet', aksi: 'BUKA', alasan: 'isi ulang evaporasi' });
    }
  }

  // =========================================================
  // Evaluasi AI & FSM (tiap 30 dtk)
  // =========================================================
  _evaluasiSemua() {
    const t = this.t;
    const jam = this.jam;
    const offline = !this.gateway.internet.online;
    for (const k of this.kolam) {
      if (offline) this.statOffline.evalHarus++;
      if (!k.online) {
        if (this.mpuOk) this.keamanan.periksaSensor(k, t);
        if (offline && this.mpuOk) this.statOffline.evalJalan++;
        continue;
      }
      bacaSensor(k, { rng: this._rngSensor, sequential: this.opsiSistem.sequentialReading, adaDo: this.adaDo });
      const u = k.ukur;
      this.kirimMqtt(`tambak/kolam${k.id}/sensor`, 'node→master', { ph: u.ph, tds: u.tds, suhu: u.suhu, do: u.do, level_cm: u.levelCm, seq: this.opsiSistem.sequentialReading });
      if (!this.mpuOk) {
        // ESP32: heartbeat broker hilang > 60 dtk → kunci pakan lokal
        if (t - this.gateway.mpu.hangMulai >= INTERVAL.HEARTBEAT_TIMEOUT_DTK && !k.kunci.node) {
          k.kunci.node = true;
          this.catat('peringatan', `ESP32 ${k.nama}: heartbeat master hilang > 60 dtk — feed_lock lokal AKTIF.`, `esp32-kolam${k.id}`);
        }
        continue;
      }
      if (offline) this.statOffline.evalJalan++;
      this.keamanan.periksaSensor(k, t);
      const { tidakValid } = perbaruiMemori(k.memAi, t, jam, u, this.adaDo);
      const lama = k.ai;
      k.ai = evaluasiKolam(k, k.memAi, { t, jam, adaDo: this.adaDo, tidakValid, prediksi: this.opsi.prediksi });
      if (lama.porsi.kode !== k.ai.porsi.kode || Math.floor(t / 300) !== Math.floor(lama.t / 300)) {
        this.kirimMqtt(`tambak/kolam${k.id}/ai`, 'master→dashboard', { risiko_nh3: k.ai.risiko, porsi: k.ai.porsi.kode, ph_pred_30m: k.ai.phPred, tren: k.ai.anomali, mode_aman: k.ai.modeAman });
      }
      this._evaluasiFsm(k);
      this._perintahAerator(k);
    }
    for (const p of this.pembanding) {
      const a = p.air;
      p.ukur.ph = a.ph; p.ukur.tds = a.tds; p.ukur.suhu = a.suhu; p.ukur.do = a.do;
      p.ukur.levelCm = (a.volumeL / (p.geom.luasM2 * 1000)) * 100;
    }
  }

  /** Kondisi pemicu FSM dari nilai efektif AI (PRD §7). */
  _kondisi(k) {
    const A = k.profil.ambang;
    const ai = k.ai;
    const ne = ai.nilaiEfektif;
    const adaDo = this.adaDo && ne.do != null;
    // Histeresis keluar CLEANING: risiko harus turun di bawah ambang − 0,15 (TDS − 20 ppm)
    const diCleaning = k.fsm.state === STATE.CLEANING;
    const tdsTinggi = ne.tds > A.TDS_MAX - (diCleaning ? 20 : 0);
    const risikoTinggi = ai.risiko >= A.RISIKO_LOCK - (diCleaning ? HISTERESIS_RISIKO : 0);
    const phTinggi = ne.ph > A.PH_MAX;
    const phRendah = ne.ph < A.PH_MIN;
    const cuacaAlert = this.cuaca.perluAerasiAntisipatif(2) || Boolean(this.cuaca.peringatan && this.cuaca.peringatan.status === 'BERLANGSUNG' && this.cuaca.peringatan.jenis !== 'SUHU_DINGIN');
    const doRendah = adaDo && ne.do < A.DO_WASPADA;
    const doKritis = adaDo && ne.do < A.DO_KRITIS;
    const bersih = tdsTinggi || (risikoTinggi && !(phTinggi && !tdsTinggi));
    let alasanBersih = '';
    if (tdsTinggi) alasanBersih = `TDS ${fmt(ne.tds, 0)} ppm > ${A.TDS_MAX} ppm`;
    else if (risikoTinggi) alasanBersih = `Risiko NH₃ ${fmt(ai.risiko, 2)} ≥ ${fmt(A.RISIKO_LOCK, 2)}`;
    const alasanPh = phTinggi ? `pH ${fmt(ne.ph, 2)} > ${fmt(A.PH_MAX, 1)}` : phRendah ? `pH ${fmt(ne.ph, 2)} < ${fmt(A.PH_MIN, 1)}` : '';
    let alasanAerasi = '';
    if (doRendah) alasanAerasi = `DO ${fmt(ne.do, 1)} mg/L < ${fmt(A.DO_WASPADA, 1)}${doKritis ? ' (kritis)' : ''}`;
    else if (cuacaAlert && this.cuaca.peringatan) alasanAerasi = `Peringatan AI cuaca: ${this.cuaca.peringatan.label}`;
    else if (cuacaAlert) alasanAerasi = 'Peringatan AI cuaca ekstrem';
    let calon = STATE.NORMAL;
    let alasan = 'Air sehat';
    if (k.terisolasi) { calon = STATE.SECURITY_ISOLATION; alasan = 'Node terisolasi'; }
    else if (bersih) { calon = STATE.CLEANING; alasan = alasanBersih; }
    else if (phTinggi || phRendah) { calon = STATE.PH_RECOVERY; alasan = alasanPh; }
    else if (doRendah || cuacaAlert) { calon = STATE.AERATION_ALERT; alasan = alasanAerasi; }
    return { calon, alasan, bersih, alasanBersih, phTinggi, phRendah, alasanPh, cuacaAlert, doRendah, doKritis, alasanAerasi, doPulih: !adaDo || ne.do >= A.DO_PULIH };
  }

  _debounce(k, calon) {
    const f = k.fsm;
    if (f.calon && f.calon.state === calon) f.calon.n++;
    else f.calon = { state: calon, n: 1 };
    return f.calon.n >= k.profil.ambang.DEBOUNCE_EVAL;
  }

  _evaluasiFsm(k, paksa = false) {
    if (!this.mpuOk) return;
    if (this.booting && this.booting.kolamId === k.id) {
      this._aturKunci(k, true, `Booting patokan ${this.booting.targetNama}`);
      return;
    }
    const f = k.fsm;
    const S = f.state;
    const w = this._kondisi(k);
    k.fsm.doKritis = w.doKritis;
    if (S === STATE.SECURITY_ISOLATION) { this._aturKunci(k, true, 'Isolasi keamanan'); return; }
    if (w.calon === STATE.SECURITY_ISOLATION) { this._masukState(k, STATE.SECURITY_ISOLATION, 'Node terisolasi'); return; }

    if (S === STATE.CLEANING) {
      if (f.sub === SUB.EVALUASI && k.ai.t > f.subT) this._keputusanCleaning(k, w);
      else if (f.sub === SUB.PANTAU) {
        const kej = k.kuras.kejadian;
        const lanjutSop = kej && kej.putaran < AKTUATOR.KURAS_PUTARAN_MAKS && k.ai.risiko >= k.profil.ambang.RISIKO_KURANG;
        if (!w.bersih && !lanjutSop) this._keputusanCleaning(k, w);
        else if (w.bersih && kej && this.t - kej.mulaiT >= AKTUATOR.KEJADIAN_KURAS_RESET_DTK) this._mulaiPutaran(k, true);
        else if (kej && kej.putaran < AKTUATOR.KURAS_PUTARAN_MAKS && this.t - kej.tPutaran >= AKTUATOR.KURAS_JEDA_PUTARAN_DTK) this._mulaiPutaran(k, false);
      }
      this._aturKunci(k, true, `CLEANING: ${f.alasan}`);
      return;
    }
    if (S === STATE.PH_RECOVERY) {
      if (w.bersih && this._debounce(k, STATE.CLEANING)) { this._masukState(k, STATE.CLEANING, w.alasanBersih); return; }
      if (f.sub === SUB.EVALUASI && k.ai.t > f.subT) {
        const A = k.profil.ambang;
        const ph = k.ai.nilaiEfektif.ph;
        if (ph >= A.PH_KELUAR_MIN && ph <= A.PH_KELUAR_MAX) {
          this.notif.selesaikan(`ph-${k.id}`, `pH pulih ${fmt(ph, 2)}`);
          this._masukState(k, w.calon === STATE.AERATION_ALERT ? STATE.AERATION_ALERT : STATE.NORMAL, w.calon === STATE.AERATION_ALERT ? w.alasan : `pH stabil ${fmt(ph, 2)} — pakan dibuka kembali`);
        } else this._pindahSub(k, SUB.HITUNG_DOSIS, `pH ${fmt(ph, 2)} masih di luar ${fmt(A.PH_KELUAR_MIN, 1)}–${fmt(A.PH_KELUAR_MAX, 1)} — siklus dosing berikutnya`);
      }
      this._aturKunci(k, true, `PH_RECOVERY: ${f.alasan}`);
      return;
    }
    if (S === STATE.AERATION_ALERT) {
      if (w.calon === STATE.CLEANING || w.calon === STATE.PH_RECOVERY) {
        if (this._debounce(k, w.calon) || paksa) this._masukState(k, w.calon, w.alasan);
      } else if (w.calon === STATE.NORMAL && w.doPulih && !w.cuacaAlert) {
        if (this._debounce(k, STATE.NORMAL) || paksa) {
          this.notif.selesaikan(`aerasi-${k.id}`, 'DO & cuaca aman');
          this._masukState(k, STATE.NORMAL, 'DO pulih & tidak ada peringatan cuaca — aerasi normal');
        }
      } else {
        f.calon = null;
        f.alasan = w.alasanAerasi || f.alasan;
      }
      this._aturKunci(k, w.doKritis || k.ai.porsi.faktor === 0, w.doKritis ? `DO kritis: ${w.alasanAerasi}` : k.ai.alasanPorsi);
      return;
    }
    // NORMAL
    if (w.calon !== STATE.NORMAL) {
      if (this._debounce(k, w.calon) || paksa) this._masukState(k, w.calon, w.alasan);
    } else f.calon = null;
    if (k.fsm.state === STATE.NORMAL) this._aturKunci(k, k.ai.porsi.faktor === 0, k.ai.alasanPorsi);
  }

  _keputusanCleaning(k, w) {
    const kej = k.kuras.kejadian;
    // SOP kuras: putaran yang direncanakan dituntaskan selama risiko belum turun ke zona aman (< RISIKO_KURANG)
    const tuntaskan = !w.bersih && kej && kej.putaran < AKTUATOR.KURAS_PUTARAN_MAKS && k.ai.risiko >= k.profil.ambang.RISIKO_KURANG;
    if (w.bersih || tuntaskan) {
      const sisa = AKTUATOR.KURAS_MAKS_FRAKSI * k.geom.V0 - (kej ? kej.totalL : 0);
      const putaran = kej ? kej.putaran : 0;
      const jeda = kej && kej.tPutaran != null ? this.t - kej.tPutaran : Infinity;
      if (sisa > 50 && putaran < AKTUATOR.KURAS_PUTARAN_MAKS && jeda >= AKTUATOR.KURAS_JEDA_PUTARAN_DTK) this._mulaiPutaran(k, false);
      else if (sisa > 50 && putaran < AKTUATOR.KURAS_PUTARAN_MAKS) {
        if (k.fsm.sub !== SUB.PANTAU) this._pindahSub(k, SUB.PANTAU, `Putaran ${putaran} selesai — tunggu endapan terkumpul di titik drain (${fmt((AKTUATOR.KURAS_JEDA_PUTARAN_DTK - jeda) / 60, 0)} mnt), kunci pakan tetap`);
      } else if (k.fsm.sub !== SUB.PANTAU) {
        const sebab = sisa > 50 ? `${putaran} putaran kuras selesai (batas per kejadian)` : `Batas kuras ${Math.round(AKTUATOR.KURAS_MAKS_FRAKSI * 100)}% volume tercapai`;
        this._pindahSub(k, SUB.PANTAU, `${sebab} — pantau (${w.alasanBersih}), kunci pakan tetap`);
      }
      return;
    }
    this.notif.selesaikan(`cleaning-${k.id}`, 'Kualitas air pulih');
    k.stat.kurasKali++;
    const total = kej ? kej.totalL : 0;
    this.catat('aman', `${k.nama}: CLEANING selesai — ${fmt(total, 0)} L (${fmt((100 * total) / k.geom.V0, 1)}% volume) dialirkan ke unit pemisah limbah.`, `kolam${k.id}`);
    if (w.phTinggi || w.phRendah) this._masukState(k, STATE.PH_RECOVERY, w.alasanPh);
    else if (w.calon === STATE.AERATION_ALERT) this._masukState(k, STATE.AERATION_ALERT, w.alasan);
    else this._masukState(k, STATE.NORMAL, 'Air pulih setelah kuras — pakan dibuka kembali');
  }

  _mulaiPutaran(k, kejadianBaru) {
    const kr = k.kuras;
    const t = this.t;
    if (kejadianBaru || !kr.kejadian || t - kr.kejadian.mulaiT >= AKTUATOR.KEJADIAN_KURAS_RESET_DTK) {
      kr.kejadian = { mulaiT: t, totalL: 0, putaran: 0 };
      kr.levelAwalCm = k.ukur.levelCm ?? k.geom.kedalamanM * 100;
    }
    const sisa = AKTUATOR.KURAS_MAKS_FRAKSI * k.geom.V0 - kr.kejadian.totalL;
    if (sisa <= 50 || kr.kejadian.putaran >= AKTUATOR.KURAS_PUTARAN_MAKS) {
      // Jatah kuras kejadian ini habis (masuk ulang CLEANING < 6 jam) → pantau saja, kunci tetap
      if (k.fsm.sub !== SUB.PANTAU) this._pindahSub(k, SUB.PANTAU, `Jatah kuras kejadian ini sudah dipakai (${kr.kejadian.putaran} putaran, ${fmt(kr.kejadian.totalL, 0)} L) — pantau, kunci pakan tetap`);
      return;
    }
    kr.rencanaPutaranL = Math.max(0, Math.min(AKTUATOR.KURAS_PUTARAN_FRAKSI * k.geom.V0, sisa));
    kr.putaranL = 0;
    kr.kejadian.putaran++;
    kr.kejadian.tPutaran = t;
    k.fsm.siklus = kr.kejadian.putaran;
    this._pindahSub(k, SUB.CEK_UNIT_LIMBAH, `Putaran kuras ${kr.kejadian.putaran}: rencana ${fmt(kr.rencanaPutaranL, 0)} L (${fmt((100 * kr.rencanaPutaranL) / k.geom.V0, 0)}% V0)`);
  }

  _masukState(k, state, alasan) {
    const f = k.fsm;
    const lama = f.state;
    if (lama === state && state !== STATE.CLEANING) { f.alasan = alasan; return; }
    // Keluar state lama: tutup aktuator yang tidak relevan
    if (lama === STATE.CLEANING || state === STATE.SECURITY_ISOLATION) {
      if (k.akt.drain) this._tutupDrain(k, 'master');
      if (state === STATE.SECURITY_ISOLATION) k.akt.inlet = false;
    }
    if (state === STATE.SECURITY_ISOLATION) { k.akt.pompaUp = false; k.akt.pompaDown = false; k.akt.dosingSampai = 0; }
    f.state = state;
    f.alasan = alasan;
    f.masukT = this.t;
    f.subT = this.t;
    f.timer = 0;
    f.siklus = 0;
    f.calon = null;
    f.sub = null;
    const A = k.profil.ambang;
    if (state === STATE.CLEANING) {
      this._mulaiPutaran(k, false);
      f.alasan = alasan;
      this._aturKunci(k, true, `CLEANING: ${alasan}`);
      this.notif.tambah({ kategori: 'air', level: 'kritis', judul: `${k.nama}: LOCKOUT — kuras dasar`, isi: `${alasan}. Kunci pakan aktif, bottom drain → unit pemisah limbah (maks ${Math.round(AKTUATOR.KURAS_MAKS_FRAKSI * 100)}% volume).`, kolamId: k.id, kunci: `cleaning-${k.id}`, aksi: { id: 'budidaya', label: 'Lihat FSM' } });
    } else if (state === STATE.PH_RECOVERY) {
      f.sub = SUB.HITUNG_DOSIS;
      this._aturKunci(k, true, `PH_RECOVERY: ${alasan}`);
      this.notif.tambah({ kategori: 'air', level: 'peringatan', judul: `${k.nama}: stabilisasi pH`, isi: `${alasan} (rentang aman ${fmt(A.PH_MIN, 1)}–${fmt(A.PH_MAX, 1)}). Dosing pump dihitung AI (maks 4 dtk/siklus), pakan dikunci.`, kolamId: k.id, kunci: `ph-${k.id}`, aksi: { id: 'budidaya', label: 'Lihat dosing' } });
    } else if (state === STATE.AERATION_ALERT) {
      this.notif.tambah({ kategori: alasan.includes('cuaca') ? 'cuaca' : 'air', level: 'peringatan', judul: `${k.nama}: aerasi maksimal`, isi: `${alasan}. Aerator MAKS, porsi pakan 50% (dikunci bila DO kritis).`, kolamId: k.id, kunci: `aerasi-${k.id}`, aksi: { id: 'budidaya', label: 'Pantau DO' } });
    } else if (state === STATE.NORMAL) {
      this._aturKunci(k, k.ai.porsi.faktor === 0, k.ai.alasanPorsi);
    }
    this._perintahAerator(k);
    this.catat(state === STATE.NORMAL ? 'aman' : state === STATE.AERATION_ALERT || state === STATE.PH_RECOVERY ? 'peringatan' : 'kritis', `${k.nama}: ${lama} → ${state} — ${alasan}.`, `kolam${k.id}`);
    this._kirimStatus(k);
    if (state === STATE.CLEANING || state === STATE.PH_RECOVERY) this._bunyikan(`${k.nama}: ${INFO_STATE[state].layar}`);
  }

  _perintahAerator(k) {
    const A = k.profil.ambang;
    let mode = 'NORMAL';
    if (k.fsm.state === STATE.SECURITY_ISOLATION) mode = 'NORMAL';
    else {
      const doUkur = this.adaDo ? k.ai.nilaiEfektif.do : null;
      const darurat = k.fsm.state === STATE.AERATION_ALERT || (doUkur != null && doUkur < A.DO_WASPADA);
      // Histeresis aerator: tahan MAKS ≥ 60 mnt dan sampai DO ≥ DO_PULIH + 0,5 → cegah siklus hidup–mati
      const tahan = k.akt.aerator === 'MAKS' && (this.t - (k.akt.aeratorMaksT ?? -Infinity) < 3600 || (doUkur != null && doUkur < A.DO_PULIH + 0.5));
      if (darurat || tahan) mode = 'MAKS';
      if (darurat && k.akt.aerator !== 'MAKS') k.akt.aeratorMaksT = this.t;
    }
    if (mode !== k.akt.aerator) {
      k.akt.aerator = mode;
      this.kirimMqtt(`tambak/kolam${k.id}/cmd`, 'master→node', { aktuator: 'aerator', mode });
    }
  }

  _kirimStatus(k) {
    this.kirimMqtt(`tambak/kolam${k.id}/status`, 'master→node', { state: k.fsm.state, sub: k.fsm.sub, feed_lock: this.terkunci(k), porsi: this.porsiEfektif(k).kode }, true);
  }

  /** Sinkronkan feed_lock redundan MPU → STM32 (RPC) → ESP32 (MQTT). */
  _aturKunci(k, kunci, alasan) {
    const ku = k.kunci;
    const nodeTarget = kunci || !k.online;
    if (ku.mpu === kunci && ku.stm32 === kunci && ku.node === nodeTarget) return;
    ku.mpu = kunci;
    ku.stm32 = kunci;
    ku.node = nodeTarget;
    const dip = this.gateway.stm32.kunciDipegang;
    const i = dip.indexOf(k.id);
    if (kunci && i < 0) dip.push(k.id);
    if (!kunci && i >= 0) dip.splice(i, 1);
    this.kirimRpc('MPU→STM32', 'set_feed_lock', { kolam: k.id, lock: kunci, alasan: String(alasan || '').slice(0, 80) });
    this.kirimMqtt(`tambak/kolam${k.id}/cmd`, 'master→node', { aktuator: 'feed_lock', nilai: kunci }, true);
  }

  // =========================================================
  // Interlock & aksi pengguna (SPEC §4.4)
  // =========================================================
  terkunci(k) {
    if (!k) return true;
    const S = k.fsm.state;
    return (this.booting && this.booting.kolamId === k.id)
      || k.kunci.mpu || k.kunci.stm32 || k.kunci.node || !k.online || !this.mpuOk || k.terisolasi
      || S === STATE.CLEANING || S === STATE.PH_RECOVERY || S === STATE.SECURITY_ISOLATION
      || (S === STATE.AERATION_ALERT && k.fsm.doKritis) || k.ai.porsi.faktor === 0;
  }

  alasanKunci(k) {
    if (!k) return 'Kolam tidak ditemukan';
    if (this.booting && this.booting.kolamId === k.id) {
      return `Booting patokan ${this.booting.targetNama} (${Math.ceil(this.booting.sisaDtk)} dtk) — pakan & aktuator ditahan`;
    }
    const S = k.fsm.state;
    if (!this.mpuOk) return 'MPU Linux reboot — STM32 memegang kunci fisik';
    if (!k.online) return 'Node ESP32 offline (LWT) — failsafe lokal mengunci pakan';
    if (S === STATE.SECURITY_ISOLATION || k.terisolasi) return INFO_STATE.SECURITY_ISOLATION.layar;
    if (S === STATE.CLEANING) return `${INFO_STATE.CLEANING.layar} (${k.fsm.alasan})`;
    if (S === STATE.PH_RECOVERY) return `${INFO_STATE.PH_RECOVERY.layar} (${k.fsm.alasan})`;
    if (S === STATE.AERATION_ALERT && k.fsm.doKritis) return `DO di bawah batas kritis — ${k.fsm.alasan}`;
    if (k.ai.porsi.faktor === 0) return `AI LOCKOUT_0% — ${k.ai.alasanPorsi}`;
    if (k.kunci.node) return 'Kunci lokal ESP32 aktif (menunggu sinkron master)';
    return this.terkunci(k) ? 'Kunci pakan aktif' : '';
  }

  porsiEfektif(k) {
    if (this.terkunci(k)) return PORSI.KUNCI;
    if (k.fsm.state === STATE.AERATION_ALERT) return PORSI.KURANG;
    return k.ai.porsi;
  }

  /** Teks layar gateway 3,5–5" per kolam (PRD §7). */
  teksLayar(k) {
    const info = INFO_STATE[k.fsm.state] || INFO_STATE.NORMAL;
    return info.layar.replace('{porsi}', this.porsiEfektif(k).label);
  }

  /** @returns {{diterima:boolean, latensiMs:number|null, alasan:string, gram:number, kolam:number, jalur:string, sumber:string}} */
  tekanPakanManual(idKolam, sumber = 'fisik') {
    const t0 = perf();
    const k = this.cariKolam(idKolam);
    const jalur = ['fisik', 'dashboard', 'cloud'].includes(sumber) ? sumber : 'dashboard';
    const r = this._rngLatensi();
    const dasarMs = jalur === 'fisik' ? 2 + 6 * r : jalur === 'dashboard' ? 25 + 45 * r : 90 + 90 * r;
    const hasil = (diterima, alasan, gram = 0, interlock = true) => {
      const latensiMs = Math.round((dasarMs + (perf() - t0)) * 10) / 10;
      const o = { diterima, latensiMs: interlock || diterima ? latensiMs : null, alasan, gram, kolam: k ? k.id : idKolam, jalur, sumber: jalur };
      this.riwayatManual.unshift({ t: this.t, ...o });
      if (this.riwayatManual.length > 60) this.riwayatManual.pop();
      if (!diterima && k && interlock) {
        k.stat.tolakManual++;
        this.latensiInterlock.push(latensiMs);
        if (this.latensiInterlock.length > 500) this.latensiInterlock.shift();
        this._bunyikan(`Manual Feed ${k.nama} ditolak`);
        this.kirimMqtt(`tambak/kolam${k.id}/event`, jalur === 'fisik' ? 'gateway' : 'master→dashboard', { event: 'MANUAL_FEED_DITOLAK', jalur, latensi_ms: latensiMs, alasan: alasan.slice(0, 90) });
        if (jalur === 'fisik') this.kirimRpc('STM32→MPU', 'tombol_manual', { kolam: k.id, hasil: 'DITOLAK', latensi_ms: latensiMs });
        this.notif.tambah({ kategori: 'pakan', level: 'peringatan', judul: `Manual Feed ${k.nama} ditolak (${fmt(latensiMs, 0)} ms)`, isi: `Jalur ${jalur}: ${alasan}. Servo diam, buzzer berbunyi.`, kolamId: k.id, kunci: `tolak-${k.id}`, jendelaDtk: 1800, aksi: { id: 'budidaya', label: 'Lihat interlock' } });
        this.catat('peringatan', `Manual Feed ${k.nama} via ${jalur} DITOLAK dalam ${fmt(latensiMs, 1)} ms — ${alasan}.`, jalur === 'fisik' ? 'stm32' : 'mpu');
      }
      this.versi++;
      return o;
    };
    if (!k) return hasil(false, 'Kolam tidak ditemukan', 0, false);
    if (jalur === 'cloud' && !this.gateway.internet.online) return hasil(false, 'Internet terputus — perintah cloud tidak sampai ke gateway (pakai dashboard lokal / tombol fisik)', 0, false);
    if (!this.mpuOk && jalur !== 'fisik') return hasil(false, 'MPU Linux reboot — dashboard/cloud tidak tersedia; STM32 memegang kunci', 0, false);
    const izin = this.keamanan.izinkanPerintah(jalur, k.id);
    if (!izin.ok) return hasil(false, izin.alasan);
    if (k.terisolasi || k.fsm.state === STATE.SECURITY_ISOLATION) {
      // Kanal karantina terverifikasi: hanya tombol fisik & hanya bila kualitas air aman
      const w = this._kondisi(k);
      const aman = !w.bersih && !w.phTinggi && !w.phRendah && !w.doKritis && k.ai.porsi.faktor > 0;
      if (jalur !== 'fisik' || !aman) return hasil(false, jalur === 'fisik' ? `Kanal karantina: kualitas air belum terverifikasi aman (${w.alasan})` : INFO_STATE.SECURITY_ISOLATION.pakan);
    } else if (this.terkunci(k)) return hasil(false, this.alasanKunci(k));
    const faktor = k.terisolasi ? 0.5 : this.porsiEfektif(k).faktor || 0.5;
    const gram = Math.round(AKTUATOR.TAKARAN_MANUAL_G * faktor);
    k.akt.servoSisaG += gram;
    k.akt.servo = true;
    k.logPakan.push({ t: this.t, kg: gram / 1000, sumber: `manual-${jalur}` });
    k.stat.pakanDiberiKg += gram / 1000;
    k.stat.manualDiterima++;
    this.kirimMqtt(`tambak/kolam${k.id}/cmd`, 'master→node', { aktuator: 'servo_pakan', aksi: 'BUKA', gram, sumber: `manual_${jalur}` });
    if (jalur === 'fisik') this.kirimRpc('STM32→MPU', 'tombol_manual', { kolam: k.id, hasil: 'DIIZINKAN', gram });
    this.catat('info', `Manual Feed ${k.nama} via ${jalur} DIIZINKAN — ${gram} g (porsi ${this.porsiEfektif(k).label}).`, jalur === 'fisik' ? 'stm32' : 'mpu');
    return hasil(true, `Servo membuka ${gram} g sesuai porsi AI`, gram);
  }

  aturTargetPh(idKolam, nilai) {
    const k = this.cariKolam(idKolam);
    if (!k) return { ok: false, alasan: 'Kolam tidak ditemukan' };
    const A = k.profil.ambang;
    const v = Math.min(A.PH_TARGET_MAX, Math.max(A.PH_TARGET_MIN, Number(nilai)));
    if (!Number.isFinite(v)) return { ok: false, alasan: 'Nilai tidak valid' };
    k.targetPh = Math.round(v * 100) / 100;
    k.trimT = -Infinity;
    this.kirimMqtt(`tambak/kolam${k.id}/cmd`, 'dashboard→master', { setel: 'target_ph', nilai: k.targetPh }, true);
    this.catat('info', `${k.nama}: target pH semi-otomatis diatur ke ${fmt(k.targetPh, 2)} (rentang ${fmt(A.PH_TARGET_MIN, 1)}–${fmt(A.PH_TARGET_MAX, 1)}).`, 'dashboard');
    this.versi++;
    return { ok: true, nilai: k.targetPh };
  }

  aturTrimPh(idKolam, aktif) {
    const k = this.cariKolam(idKolam);
    if (k) { k.trimPhAktif = Boolean(aktif); k.trimT = -Infinity; this.catat('info', `${k.nama}: trim pH semi-otomatis ${aktif ? 'AKTIF' : 'NONAKTIF'}.`, 'dashboard'); }
    this.versi++;
  }

  aturKomoditas(idKolam, komoditasId) {
    const k = this.cariKolam(idKolam);
    if (!k) return;
    const profil = ambilKomoditas(komoditasId);
    for (const x of [k, this.pembanding.find((p) => p.id === k.id)]) {
      if (!x) continue;
      x.profil = profil;
      x.komoditasId = profil.id;
      x.biota = buatBiota(profil, x.geom, this.docPecahan);
      x.targetPh = profil.ambang.PH_TARGET_DEFAULT;
      x.logPakan = [];
    }
    this.catat('info', `${k.nama}: komoditas diganti ke ${profil.nama} (tebar ulang, ambang & jadwal pakan mengikuti profil).`, 'dashboard');
    this.versi++;
  }

  mulaiBootingKomoditas(idKolam, komoditasId, totalDtk = DURASI_BOOTING_DTK) {
    const k = this.cariKolam(idKolam);
    if (!k) return null;
    const target = ambilKomoditas(komoditasId);
    this.booting = {
      kolamId: k.id,
      kolamNama: k.nama,
      targetId: target.id,
      targetNama: target.nama,
      dariId: k.komoditasId,
      totalDtk,
      sisaDtk: totalDtk,
    };
    this._aturKunci(k, true, `Booting patokan ${target.nama} (${totalDtk} dtk)`);
    this.kirimMqtt('tambak/sistem/profile', 'master→node', { kolam: k.id, status: 'BOOTING', target: target.id, durasi_dtk: totalDtk }, true);
    this.kirimRpc('MPU→STM32', 'booting_profil', { kolam: k.id, target: target.id, durasi_dtk: totalDtk });
    this.catat('info', `${k.nama}: memulai booting patokan ${target.nama} (${totalDtk} dtk) — pakan & aktuator ditahan sementara.`, 'gateway');
    this.versi++;
    return this.booting;
  }

  perbaruiBootingKomoditas(sisaDtk) {
    if (!this.booting) return;
    this.booting = { ...this.booting, sisaDtk: Math.max(0, sisaDtk) };
  }

  selesaikanBootingKomoditas(dilewati = false) {
    const b = this.booting;
    if (!b) return null;
    this.booting = null;
    this.aturKomoditas(b.kolamId, b.targetId);
    const k = this.cariKolam(b.kolamId);
    if (k) {
      this._aturKunci(k, false, `Booting ${b.targetNama} selesai`);
      this._evaluasiFsm(k, true);
    }
    this.kirimMqtt('tambak/sistem/profile', 'master→node', { kolam: b.kolamId, status: 'AKTIF', target: b.targetId, dilewati }, true);
    this.kirimRpc('MPU→STM32', 'profil_aktif', { kolam: b.kolamId, target: b.targetId, dilewati });
    this.catat('aman', `${b.kolamNama}: patokan ${b.targetNama} aktif${dilewati ? ' (Skip Booting)' : ''}.`, 'gateway');
    this.versi++;
    return b;
  }

  aturInternet(online) {
    const on = Boolean(online);
    const net = this.gateway.internet;
    if (net.online === on) return;
    net.online = on;
    this.toggle.internetPutus = !on;
    if (!on) {
      net.mbpsWan = 0;
      net.latensiMs = null;
      this.gateway.cloud.status = 'MENGANTRE';
      this.catat('peringatan', 'Internet terputus — Mode OFFLINE: FSM, interlock, pH, aerasi, limbah & keamanan tetap berjalan lokal; data mengantre.', 'gateway');
      this.notif.tambah({ kategori: 'koneksi', level: 'peringatan', judul: 'Gateway OFFLINE — mode lokal aktif', isi: 'Koneksi internet terputus. 100% fungsi esensial tetap berjalan di gateway; telemetri disimpan di SQLite & mengantre untuk sinkron cloud.', kunci: 'internet', aksi: { id: 'gateway', label: 'Buka gateway' } });
    } else {
      net.mbpsWan = 12 + 6 * this._rng();
      net.latensiMs = 45;
      this.notif.selesaikan('internet', 'Online kembali');
      this.catat('aman', `Internet tersambung kembali — mengirim ${this.gateway.cloud.antrean} rekaman antrean ke cloud.`, 'gateway');
      this.notif.tambah({ kategori: 'koneksi', level: 'aman', judul: 'Gateway ONLINE kembali', isi: `Sinkronisasi ${this.gateway.cloud.antrean} rekaman antrean ke ${this.gateway.cloud.platform} berjalan bertahap.`, kunci: 'internet-pulih', jendelaDtk: 600 });
    }
    this.kirimRpc('MPU→STM32', 'status_koneksi', { online: on });
    this.kirimMqtt('tambak/sistem/gateway', 'master→dashboard', { internet: on ? 'ONLINE' : 'OFFLINE', mbps: Math.round(net.mbpsWan * 10) / 10 }, true);
    this.versi++;
  }

  aturLayar(id) { if (GATEWAY.LAYAR.some((l) => l.id === id)) { this.gateway.layarId = id; this.kirimRpc('MPU→STM32', 'set_layar', { ukuran: id }); } this.versi++; }
  aturBisu(bisu) { this.gateway.buzzer.bisu = Boolean(bisu); this.kirimRpc('STM32→MPU', 'buzzer_mute', { mute: Boolean(bisu) }); this.versi++; }
  aturSequentialReading(aktif) {
    this.opsiSistem.sequentialReading = Boolean(aktif);
    this.toggle.sequentialOff = !aktif;
    this.catat(aktif ? 'aman' : 'peringatan', aktif ? 'Sequential Reading AKTIF — MOSFET memutus VCC TDS sebelum pH dibaca.' : 'Sequential Reading DIMATIKAN — probe TDS & pH aktif bersamaan (ground loop).', 'esp32');
    for (const k of this.kolam) this.kirimMqtt(`tambak/kolam${k.id}/cmd`, 'master→node', { setel: 'sequential_reading', nilai: Boolean(aktif) }, true);
    this.versi++;
  }

  panenPupukPadat() { const r = this.limbah.panenPadat(); this.versi++; return r; }
  jualPoc(liter = null) { const r = this.limbah.jualPoc(liter); this.versi++; return r; }
  pulihkanNode(perangkatId) { const r = this.keamanan.pulihkan(perangkatId); this.versi++; return r; }

  /** Status toggle skenario (untuk UI). */
  skenarioAktif(nama, idKolam = null) {
    if (nama === 'internetPutus') return !this.gateway.internet.online;
    if (nama === 'sequentialOff') return !this.opsiSistem.sequentialReading;
    return Boolean(this.toggle[`${nama}:${idKolam}`]);
  }

  // =========================================================
  // Skenario (SPEC §4.4; daftar di DAFTAR_SKENARIO)
  // =========================================================
  skenario(nama, idKolam = null, opsi = {}) {
    const def = DAFTAR_SKENARIO.find((s) => s.id === nama);
    if (!def) return { ok: false, pesan: `Skenario tidak dikenal: ${nama}` };
    let id = idKolam == null ? (this.kolam.length >= 2 ? 2 : 1) : Number(idKolam);
    if (!this.cariKolam(id)) id = this.kolam[0].id;
    let hasil;
    if (def.modul === 'cuaca') hasil = this.cuaca.skenario(nama);
    else if (def.modul === 'limbah') hasil = this.limbah.skenario(nama);
    else if (def.modul === 'keamanan') {
      const r = this.keamanan.serang(nama, def.target === 'kolam' ? id : null);
      hasil = { ok: r.ok !== false, pesan: r.pesan || r.alasan || `${def.label} disimulasikan` };
    } else hasil = this._skenarioEngine(nama, id, def, opsi);
    if (hasil && hasil.ok) this.catat('peringatan', `Skenario: ${def.label}${def.target === 'kolam' ? ` (Kolam ${id})` : ''} — ${hasil.pesan || def.ringkas}`, 'skenario');
    this.versi++;
    return { ok: Boolean(hasil && hasil.ok), pesan: (hasil && hasil.pesan) || def.ringkas, aktif: hasil ? hasil.aktif : undefined, kolam: def.target === 'kolam' ? id : null };
  }

  _skenarioEngine(nama, id, def, opsi = {}) {
    const k = this.cariKolam(id);
    const p = this.pembanding.find((x) => x.id === id);
    const kunci = `${nama}:${id}`;
    const balik = TOGGLE.has(nama) ? !this.toggle[kunci] : true;
    switch (nama) {
      case 'pakanBerlebih': {
        const faktor = opsi.faktor ?? 2.5; // opsi.faktor hanya dipakai skrip ml/ (variasi dataset)
        const kg = faktor * k.biota.biomassaKg * k.biota.rasioPakan;
        for (const x of [k, p]) {
          x.pakanAirKg += kg;
          x.stat.pakanDiberiKg += kg;
          x.logPakan.push({ t: this.t, kg, sumber: 'operator' });
        }
        this.saranKecepatan = { nilai: 600, alasan: 'Skenario overfeeding — diperlambat agar CLEANING & unit limbah terlihat' };
        return { ok: true, pesan: `Operator menebar ${fmt(kg, 2)} kg pakan sekaligus (±${fmt(faktor, 1)}× ransum harian, tercatat di log pakan) — sisa pakan akan membusuk di dasar.` };
      }
      case 'bloomAlga': {
        for (const x of [k, p]) x.skn.bloomSampai = this.t + FISIKA.BLOOM_JAM * 3600;
        this.saranKecepatan = { nilai: 600, alasan: 'Skenario ledakan alga — pH siang naik bertahap' };
        return { ok: true, pesan: `Fitoplankton meledak ±${FISIKA.BLOOM_JAM} jam — fotosintesis menyerap CO₂ sehingga pH siang naik tajam.` };
      }
      case 'aeratorMati': {
        this.toggle[kunci] = balik;
        for (const x of [k, p]) x.skn.aeratorRusak = balik;
        if (balik) this.saranKecepatan = { nilai: 600, alasan: 'Pompa udara mati — DO turun bertahap' };
        this.notif.tambah({ kategori: 'perangkat', level: balik ? 'kritis' : 'aman', judul: `${k.nama}: pompa udara ${balik ? 'MATI' : 'pulih'}`, isi: balik ? 'Arus listrik pompa udara terputus. Tanpa Sensor DO kondisi ini baru terlihat dari kematian udang.' : 'Pompa udara kembali beroperasi.', kolamId: id, kunci: `aerator-rusak-${id}` });
        return { ok: true, aktif: balik, pesan: balik ? 'Pompa udara/batu aerator berhenti — DO akan turun, terutama malam hari.' : 'Pompa udara diperbaiki — aerasi kembali.' };
      }
      case 'sequentialOff': {
        this.aturSequentialReading(this.toggle.sequentialOff);
        return { ok: true, aktif: this.toggle.sequentialOff, pesan: this.toggle.sequentialOff ? 'TDS & pH dibaca bersamaan — ground loop menggeser pembacaan pH +0,3…0,6.' : 'Sequential Reading dipulihkan.' };
      }
      case 'sensorNull':
      case 'sensorEkstrem':
      case 'biofouling': {
        const sensor = nama === 'sensorEkstrem' ? 'tds' : 'ph';
        const jenis = nama === 'sensorNull' ? 'NULL' : nama === 'sensorEkstrem' ? 'EKSTREM' : 'DATAR';
        this.toggle[kunci] = balik;
        k.sensorFault[sensor] = balik ? jenis : null;
        if (!balik && nama === 'biofouling') k._vDatar = null;
        return { ok: true, aktif: balik, pesan: balik ? `${sensor.toUpperCase()} ${k.nama} mengirim data ${jenis} — fault detection & mode aman AI diuji.` : `Sensor ${sensor.toUpperCase()} ${k.nama} normal kembali.` };
      }
      case 'nodeOffline': {
        this.toggle[kunci] = balik;
        k.online = !balik;
        if (balik) {
          if (k.akt.drain) this._tutupDrain(k, 'watchdog');
          k.kunci.node = true;
          this.kirimMqtt(`tambak/kolam${k.id}/lwt`, 'broker', { status: 'offline', alasan: 'Last Will & Testament' }, true);
        } else {
          this.kirimMqtt(`tambak/kolam${k.id}/lwt`, 'node→master', { status: 'online' }, true);
          this._aturKunci(k, false, 'Node kembali online — status dievaluasi ulang AI');
        }
        return { ok: true, aktif: balik, pesan: balik ? `Node ESP32 ${k.nama} terputus (LWT) — pakan dikunci failsafe lokal.` : `Node ESP32 ${k.nama} tersambung kembali.` };
      }
      case 'internetPutus': {
        this.aturInternet(this.toggle.internetPutus === true);
        return { ok: true, aktif: !this.gateway.internet.online, pesan: this.gateway.internet.online ? 'Internet pulih — antrean dikirim bertahap.' : 'Internet putus — gateway beralih ke Mode Offline.' };
      }
      case 'mpuHang': {
        if (!this.mpuOk) return { ok: false, pesan: 'MPU sedang reboot.' };
        if (!k.akt.drain) {
          // Kuras dasar rutin dimulai tepat sebelum MPU hang (demo watchdog)
          this._bukaDrain(k, (AKTUATOR.DEBIT_DRAIN_LPM * AKTUATOR.KURAS_PER_BUKAAN_DTK) / 60);
          this.catat('info', `${k.nama}: kuras dasar rutin — drain dibuka MPU sebelum hang.`, 'mpu');
        }
        const g = this.gateway.mpu;
        g.status = 'HANG';
        g.hangMulai = this.t;
        g.hangSampai = this.t + GATEWAY.MPU_REBOOT_DTK;
        g.reboot++;
        g.drainSaatHang = { kolamId: k.id, mulaiT: k.kuras.bukaan ? k.kuras.bukaan.mulaiT : this.t };
        this.gateway.stm32.status = 'MEMEGANG_KUNCI';
        for (const x of this.kolam) { x.kunci.stm32 = true; if (!this.gateway.stm32.kunciDipegang.includes(x.id)) this.gateway.stm32.kunciDipegang.push(x.id); }
        this.kirimRpc('STM32→MPU', 'heartbeat_hilang', { aksi: 'pegang_feed_lock', kolam: this.kolam.map((x) => x.id) });
        this.notif.tambah({ kategori: 'sistem', level: 'kritis', judul: 'MPU Linux hang — reboot otomatis', isi: `AI, dashboard & sinkron cloud berhenti ±${Math.round(GATEWAY.MPU_REBOOT_DTK / 60)} menit. STM32 mempertahankan kunci pakan; watchdog ESP32 menutup drain ≤ 3 menit.`, kunci: 'mpu-hang' });
        this.saranKecepatan = { nilai: 10, alasan: 'MPU hang — diperlambat agar watchdog drain terlihat' };
        return { ok: true, pesan: 'MPU Linux berhenti merespons saat drain terbuka.' };
      }
      default:
        return { ok: false, pesan: `${def.label}: belum didukung` };
    }
  }

  // =========================================================
  // Gateway, cloud, indikator
  // =========================================================
  _langkahGateway(dt) {
    const g = this.gateway;
    const t = this.t;
    if (g.mpu.status === 'HANG' && t >= g.mpu.hangSampai) {
      g.mpu.status = 'OK';
      g.stm32.status = 'OK';
      this.notif.selesaikan('mpu-hang', 'MPU kembali online');
      this.catat('aman', 'MPU Linux selesai reboot — FSM, AI & keamanan disinkronkan ulang dengan STM32 & node.', 'mpu');
      this.notif.tambah({ kategori: 'sistem', level: 'aman', judul: 'MPU online kembali', isi: 'Gateway pulih dari reboot. Status kunci & aktuator disinkronkan ulang; drain tetap aman (ditutup watchdog).', kunci: 'mpu-pulih', jendelaDtk: 600 });
      this.kirimRpc('MPU→STM32', 'sinkron_ulang', { kolam: this.kolam.map((k) => ({ id: k.id, state: k.fsm.state })) });
      for (const k of this.kolam) {
        k.kunci.stm32 = k.kunci.mpu;
        const lock = k.fsm.state === STATE.CLEANING || k.fsm.state === STATE.PH_RECOVERY || k.fsm.state === STATE.SECURITY_ISOLATION;
        k.kunci.mpu = !lock; // paksa sinkron ulang pada evaluasi berikutnya
        this._aturKunci(k, lock, 'Sinkron ulang pasca-reboot');
      }
    }
    if (g.internet.online) {
      g.internet.mbpsWan = Math.min(GATEWAY.MBPS_WAN[1], Math.max(GATEWAY.MBPS_WAN[0], g.internet.mbpsWan + 0.35 * gauss(this._rng) * Math.sqrt(dt / 5)));
      g.internet.latensiMs = Math.round(Math.max(18, Math.min(140, (g.internet.latensiMs || 45) + 2 * gauss(this._rng))));
    } else this.statOffline.detikOffline += dt;
    g.internet.mbpsLan = this.keamanan ? this.keamanan.lalulintas.mbpsLan : 0.1;
    if (Math.floor(t / 600) > Math.floor((t - dt) / 600) && this.mpuOk) this.kirimRpc('MPU→STM32', 'heartbeat', { ok: true, kunci: g.stm32.kunciDipegang.slice() });
  }

  _sinkronCloud() {
    const c = this.gateway.cloud;
    if (!this.mpuOk) { c.status = 'MENGANTRE'; return; }
    const rekaman = this.kolam.length + 2;
    if (this.gateway.internet.online) {
      const ulang = Math.min(c.antrean, 40);
      c.antrean -= ulang;
      c.terkirim += rekaman + ulang;
      c.terakhirSinkronT = this.t;
      const baru = c.antrean > 0 ? 'MENGIRIM_ULANG' : 'TERSINKRON';
      if (ulang > 0 || c.status !== baru || Math.floor(this.t / 900) !== Math.floor((this.t - 60) / 900)) {
        this.kirimMqtt('tambak/sistem/cloud', 'master→cloud', { rekaman: rekaman + ulang, antrean: c.antrean, tujuan: `${c.platform} (HTTPS/WSS)` });
      }
      if (c.status === 'MENGIRIM_ULANG' && baru === 'TERSINKRON') this.catat('aman', `Sinkronisasi cloud selesai — antrean kosong (${c.terkirim} rekaman terkirim).`, 'gateway');
      c.status = baru;
    } else {
      c.antrean += rekaman;
      c.status = 'MENGANTRE';
    }
  }

  _bunyikan(alasan) {
    const b = this.gateway.buzzer;
    b.hitung++;
    b.alasan = alasan;
    b.bunyiSampai = this.t + 3;
    b.aktif = !b.bisu;
  }

  _perbaruiIndikator() {
    const g = this.gateway;
    let peringatan = !g.internet.online || !this.mpuOk;
    let lockout = false;
    let keamanan = false;
    for (const k of this.kolam) {
      if (k.fsm.state === STATE.AERATION_ALERT || k.ai.modeAman || !k.online) peringatan = true;
      if (this.terkunci(k)) lockout = true;
      if (k.terisolasi) keamanan = true;
    }
    const rk = this.keamanan.ringkasan;
    if (rk.insidenAktif > 0 || rk.terisolasi > 0) keamanan = true;
    if (rk.faultAktif > 0 || this.limbah.state === 'SLUDGE_HARVEST_READY' || this.limbah.tangkiPoc.floatPenuh) peringatan = true;
    const led = g.led;
    const baru = { normal: !peringatan && !lockout && !keamanan, peringatan, lockout, keamanan };
    if (baru.normal !== led.normal || baru.peringatan !== led.peringatan || baru.lockout !== led.lockout || baru.keamanan !== led.keamanan) {
      Object.assign(led, baru);
      this.kirimRpc('MPU→STM32', 'set_led', { ...baru });
    }
    g.buzzer.aktif = !g.buzzer.bisu && this.t < g.buzzer.bunyiSampai;
  }

  _catatRiwayat() {
    const t = this.t;
    for (const k of this.kolam) {
      const u = k.ukur;
      k.riwayat.push({ t, ph: u.ph, tds: u.tds, suhu: u.suhu, do: u.do, risiko: k.ai.risiko, nh3: k.nh3, state: k.fsm.state, levelCm: u.levelCm, porsi: this.porsiEfektif(k).faktor, phAsli: k.air.ph, doAsli: k.air.do });
      if (k.riwayat.length > INTERVAL.RIWAYAT_MAKS) k.riwayat.shift();
    }
    for (const p of this.pembanding) {
      const a = p.air;
      p.riwayat.push({ t, ph: a.ph, tds: a.tds, suhu: a.suhu, do: a.do, risiko: null, nh3: p.nh3, state: null, levelCm: (a.volumeL / (p.geom.luasM2 * 1000)) * 100, porsi: 1, phAsli: a.ph, doAsli: a.do });
      if (p.riwayat.length > INTERVAL.RIWAYAT_MAKS) p.riwayat.shift();
    }
  }

  // ---------- Kembaran konvensional ----------
  _langkahPembanding(p, dt, env, tLama) {
    const t = this.t;
    for (const jam of p.profil.pakan.jadwalJam) {
      if (lewatJam(tLama, t, jam)) {
        const ransum = ransumPerMakan(p);
        const kg = ransum * (1 + PEMBANDING.LEBIH_PAKAN);
        p.pakanAirKg += kg;
        p.stat.pakanJadwalKg += ransum;
        p.stat.pakanDiberiKg += kg;
        p.logPakan.push({ t, kg, sumber: 'timer' });
        if (p.logPakan.length > 400) p.logPakan.splice(0, p.logPakan.length - 400);
      }
    }
    if (lewatJam(tLama, t, PEMBANDING.GANTI_AIR_JAM)) {
      const res = keluarkanAir(p.air, PEMBANDING.GANTI_AIR_FRAKSI * p.geom.V0);
      p.stat.volumeKurasL += res.liter;
      p.stat.kurasHarianL += res.liter;
      p.stat.limbahKeSelokanL += res.liter;
      p.stat.kurasKali++;
      tambahAir(p.air, p.geom.V0 - p.air.volumeL, komposisiInlet());
    }
    p.akt.aerator = 'NORMAL';
    p.akt.aeratorAktual = p.skn.aeratorRusak ? 'MATI' : 'NORMAL';
    const cerna = langkahBiota(p, dt, this.docPecahan);
    langkahAir(p, dt, env, { modeAerator: p.akt.aeratorAktual, cerna, t });
    this._statKolam(p, dt);
  }

  // ---------- Pemanasan: 48 jam pola harian ideal agar kimia & riwayat sudah tunak ----------
  _pemanasan() {
    const tAwal = T_MULAI - 48 * 3600;
    const semua = [...this.kolam, ...this.pembanding];
    const env = { ...ENV_IDEAL };
    let dt = 60;
    for (let t = tAwal + dt; t <= T_MULAI; t += dt) {
      dt = t >= T_MULAI - 24 * 3600 ? INTERVAL.EVAL_AI_DTK : 60;
      const jam = (((t % 86400) + 86400) % 86400) / 3600;
      env.faktorCahaya = jam > 5.8 && jam < 18 ? 0.55 * Math.sin((Math.PI * (jam - 5.8)) / 12.2) : 0;
      env.suhuUdara = 24.8 + 8.2 * kurvaHarian(jam);
      for (const k of semua) {
        for (const j of k.profil.pakan.jadwalJam) if (lewatJam(t - dt, t, j)) k.pakanAirKg += ransumPerMakan(k) * (k.kontrol ? 1 : 1 + PEMBANDING.LEBIH_PAKAN);
        if (!k.kontrol && lewatJam(t - dt, t, PEMBANDING.GANTI_AIR_JAM)) {
          keluarkanAir(k.air, PEMBANDING.GANTI_AIR_FRAKSI * k.geom.V0);
          tambahAir(k.air, k.geom.V0 - k.air.volumeL, komposisiInlet());
        }
        if (k.air.volumeL < k.geom.V0 - 20) tambahAir(k.air, k.geom.V0 - k.air.volumeL, komposisiInlet());
        const cerna = langkahBiota(k, dt, this.opsi.docAwal);
        langkahAir(k, dt, env, { modeAerator: 'NORMAL', cerna, t });
        // 24 jam terakhir: sensor & memori AI ikut berjalan (riwayat grafik & pola harian siap)
        if (k.kontrol && t > T_MULAI - 24 * 3600 && t % INTERVAL.EVAL_AI_DTK === 0) {
          bacaSensor(k, { rng: this._rngSensor, sequential: true, adaDo: this.adaDo });
          perbaruiMemori(k.memAi, t, jam, k.ukur, this.adaDo);
          if (t % INTERVAL.RIWAYAT_DTK === 0) {
            const u = k.ukur;
            k.riwayat.push({ t, ph: u.ph, tds: u.tds, suhu: u.suhu, do: u.do, risiko: null, nh3: k.nh3, state: STATE.NORMAL, levelCm: u.levelCm, porsi: 1, phAsli: k.air.ph, doAsli: k.air.do });
          }
        }
        if (!k.kontrol && t > T_MULAI - 24 * 3600 && t % INTERVAL.RIWAYAT_DTK === 0) {
          const a = k.air;
          k.riwayat.push({ t, ph: a.ph, tds: a.tds, suhu: a.suhu, do: a.do, risiko: null, nh3: k.nh3, state: null, levelCm: (a.volumeL / (k.geom.luasM2 * 1000)) * 100, porsi: 1, phAsli: a.ph, doAsli: a.do });
        }
      }
    }
    // Statistik & populasi dimulai dari nol saat demo dimulai
    for (const k of semua) {
      for (const key of Object.keys(k.stat)) k.stat[key] = 0;
      k.biota = { ...buatBiota(k.profil, k.geom, this.opsi.docAwal), isiPerutKg: k.biota.isiPerutKg };
      k.logPakan = [];
      k.hw.ph.driftV = 0;
      k.ukur.levelCm = (k.air.volumeL / (k.geom.luasM2 * 1000)) * 100;
    }
  }

  // =========================================================
  // Kalibrasi (FR-07)
  // =========================================================
  /** Bacaan mentah larutan standar untuk wizard kalibrasi. */
  bacaLarutanStandar(idKolam, jenis, nilai, suhu = 25) {
    const k = this.cariKolam(idKolam);
    return k ? bacaStandar(k, jenis, Number(nilai), Number(suhu), this._rngUi) : null;
  }

  /**
   * Terapkan & simpan kalibrasi (calibration.json per kolam).
   * ph: {m, c, r2, titik:[{v,ph}], galat} · tds: {k, standar} · do: {gain, offset, titik} · flow: {pulsa, liter, detik}
   */
  terapkanKalibrasi(idKolam, jenis, data = {}) {
    const k = this.cariKolam(idKolam);
    if (!k) return { ok: false, alasan: 'Kolam tidak ditemukan' };
    const t = this.t;
    let ringkas = '';
    if (jenis === 'ph') {
      k.kalibrasi.ph = { m: data.m, c: data.c, r2: data.r2 ?? null, titik: data.titik || [], galat: data.galat ?? null, t, sumber: `${(data.titik || []).length}-point` };
      k.hw.ph.driftV = 0; // probe dibersihkan & dibilas akuades saat kalibrasi
      if (k.sensorFault.ph === 'DATAR') { k.sensorFault.ph = null; k._vDatar = null; this.toggle[`biofouling:${k.id}`] = false; }
      k.kalibrasi.ph.galatValidasi = galatPhSaatIni(k);
      ringkas = `pH m=${fmt(data.m, 3)}, c=${fmt(data.c, 3)}, R²=${fmt(data.r2, 4)}`;
    } else if (jenis === 'tds') {
      k.kalibrasi.tds = { k: data.k, standar: data.standar ?? null, t, sumber: 'standar' };
      ringkas = `TDS k=${fmt(data.k, 3)}`;
    } else if (jenis === 'do') {
      k.kalibrasi.do = { gain: data.gain, offset: data.offset ?? 0, titik: data.titik ?? 1, t, sumber: `${data.titik ?? 1}-point` };
      ringkas = `DO gain=${fmt(data.gain, 3)}, offset=${fmt(data.offset ?? 0, 2)}`;
    } else if (jenis === 'flow') {
      const r = this.limbah.kalibrasiFlow(data.pulsa, data.liter, data.detik);
      this.versi++;
      return r;
    } else return { ok: false, alasan: `Jenis kalibrasi tidak dikenal: ${jenis}` };
    this.kirimMqtt(`tambak/kolam${k.id}/cmd`, 'master→node', { setel: `kalibrasi_${jenis}`, ...this.kalibrasiJson(k.id)[jenis] }, true);
    this.catat('aman', `${k.nama}: kalibrasi ${jenis.toUpperCase()} disimpan ke calibration.json (${ringkas}).`, 'kalibrasi');
    this.notif.tambah({ kategori: 'perangkat', level: 'aman', judul: `Kalibrasi ${jenis.toUpperCase()} ${k.nama} tersimpan`, isi: ringkas, kolamId: k.id, kunci: `kal-${jenis}-${k.id}`, jendelaDtk: 300 });
    this.versi++;
    return { ok: true, kalibrasi: k.kalibrasi[jenis] };
  }

  /** Isi calibration.json untuk satu kolam. */
  kalibrasiJson(idKolam) {
    const k = this.cariKolam(idKolam);
    if (!k) return null;
    const c = k.kalibrasi;
    const r4 = (x) => (Number.isFinite(x) ? Math.round(x * 1e4) / 1e4 : null);
    return {
      node: `esp32-kolam${k.id}`,
      ph: { m: r4(c.ph.m), c: r4(c.ph.c), r2: r4(c.ph.r2), titik: (c.ph.titik || []).map((p) => ({ v: r4(p.v), ph: p.ph })), galat_maks: r4(c.ph.galat), t: c.ph.t, sumber: c.ph.sumber },
      tds: { k: r4(c.tds.k), standar_ppm: c.tds.standar, kompensasi: '2%/°C ref 25 °C', t: c.tds.t, sumber: c.tds.sumber },
      do: { gain: r4(c.do.gain), offset: r4(c.do.offset), titik: c.do.titik, t: c.do.t, sumber: c.do.sumber, terpasang: this.adaDo },
      flow: { k_flow: r4(this.limbah.debit.kFlow), rumus: 'Q (L/menit) = F_pulsa / K_flow' },
    };
  }

  // =========================================================
  // KPI langsung dari simulasi (PRD §3)
  // =========================================================
  kpi() {
    const jumlah = (arr, f) => arr.reduce((s, x) => s + f(x), 0);
    const pakanSis = jumlah(this.kolam, (k) => k.stat.pakanDiberiKg);
    const pakanPem = jumlah(this.pembanding, (k) => k.stat.pakanDiberiKg);
    const fcr = (arr) => {
      const pakan = jumlah(arr, (k) => k.stat.pakanDiberiKg);
      const tambah = jumlah(arr, (k) => k.biota.biomassaKg - k.biota.biomassaAwalKg);
      return tambah > 0.05 ? pakan / tambah : null;
    };
    const proyeksi = (arr) => {
      const alami = FISIKA.MORTALITAS_ALAMI_SIKLUS;
      const awal = jumlah(arr, (k) => k.biota.jumlah);
      const stres = jumlah(arr, (k) => k.biota.matiStresEkor || 0);
      const kejadian = awal > 0 ? stres / awal : 0;
      return 100 * (1 - (1 - alami) * (1 - kejadian));
    };
    const lat = this.latensiInterlock.slice().sort((a, b) => a - b);
    const n = lat.length;
    const keUnit = jumlah(this.kolam, (k) => k.stat.limbahKeUnitL);
    const keSelokan = jumlah(this.kolam, (k) => k.stat.limbahKeSelokanL);
    const galatKal = this.kolam.map((k) => k.kalibrasi.ph.galatValidasi).filter((x) => Number.isFinite(x));
    const galatKini = this.kolam.map((k) => galatPhSaatIni(k));
    const rk = this.keamanan.ringkasan;
    const L = this.limbah;
    const so = this.statOffline;
    return {
      penghematanPakanPersen: pakanPem > 0 ? (100 * (pakanPem - pakanSis)) / pakanPem : 0,
      pakanKg: { sistem: pakanSis, pembanding: pakanPem },
      pakanTerbuangKg: { sistem: jumlah(this.kolam, (k) => k.stat.pakanTerbuangKg), pembanding: jumlah(this.pembanding, (k) => k.stat.pakanTerbuangKg) },
      fcr: { sistem: fcr(this.kolam), pembanding: fcr(this.pembanding) },
      mortalitasProyeksiPersen: { sistem: proyeksi(this.kolam), pembanding: proyeksi(this.pembanding) },
      mortalitasTeramatiPersen: {
        sistem: (100 * jumlah(this.kolam, (k) => k.biota.jumlah - k.biota.hidup)) / Math.max(1, jumlah(this.kolam, (k) => k.biota.jumlah)),
        pembanding: (100 * jumlah(this.pembanding, (k) => k.biota.jumlah - k.biota.hidup)) / Math.max(1, jumlah(this.pembanding, (k) => k.biota.jumlah)),
      },
      interlock: {
        n, rataMs: n ? lat.reduce((s, x) => s + x, 0) / n : null, maksMs: n ? lat[n - 1] : null,
        p95Ms: n ? lat[Math.min(n - 1, Math.floor(0.95 * n))] : null, semuaDiBawah200: n ? lat[n - 1] < AKTUATOR.INTERLOCK_MAKS_MS : true,
      },
      f1Model: INFO_MODEL.metrik ? INFO_MODEL.metrik.f1 : null,
      cakupanDnaPersen: rk.cakupanDna,
      eksposurPublik: rk.eksposurPublik,
      faultTerdeteksi: rk.faultTotal,
      errorPhPascaKalibrasi: galatKal.length ? Math.max(...galatKal) : null,
      errorPhSaatIni: galatKini.length ? Math.max(...galatKini) : null,
      fungsiOfflinePersen: so.evalHarus > 0 ? (100 * so.evalJalan) / so.evalHarus : 100,
      detikOffline: so.detikOffline,
      limbahTeralihkanPersen: keUnit + keSelokan > 0 ? (100 * keUnit) / (keUnit + keSelokan) : 100,
      limbahKeUnitL: keUnit,
      limbahPembandingKeSelokanL: jumlah(this.pembanding, (k) => k.stat.limbahKeSelokanL),
      pocL: L.tangkiPoc.isiL + L.tangkiPoc.terjualL,
      pupukPadatKg: L.pupukPadat.wadahKg + L.pupukPadat.dipanenKg + L.corong.padatanTotalKg,
      pendapatanLimbahRp: L.tangkiPoc.pendapatanRp + L.pupukPadat.pendapatanRp,
      biayaCloudRp: 0,
      biayaApiAiRp: 0,
    };
  }
}

export { SUB };
