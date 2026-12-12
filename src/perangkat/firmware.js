// =============================================================
// firmware.js — Emulator firmware ESP32 Node + Master Gateway UNO Q 4GB
// Mendukung 2 sumber data (Keputusan A1):
//   1. 'sim'   — Sinkron live dengan kolam terpilih di Simulator utama NusaPond
//                (FSM 6 status PRD §7, Security Gateway, Unit Limbah, Dual Online/Offline)
//   2. 'bench' — Mode Bench / HIL mandiri dengan slider pH, TDS, Suhu, DO, Level
//                untuk menguji loop firmware & Sequential Reading secara terisolasi.
// =============================================================
import {
  AKTUATOR,
  KOMODITAS_DEFAULT,
  STATE,
  STATE_LIMBAH,
  ambilKomoditas,
} from '../sim/konstanta.js';
import { PALET, STATUS, warnaState as warnaStateTok } from '../ui/warna.js';

// Pemetaan GPIO ESP32 DevKit V1 sesuai firmware/node-esp32/sketch.ino (BOM Tabel 8.2)
export const PIN = {
  SDA: 21,           // I2C ADS1115 16-bit (0x48: A0=pH, A1=TDS, A2=DO)
  SCL: 22,
  TDS_MOSFET: 25,    // Pemutus daya probe TDS (Sequential Reading FR-02)
  TEMP_DS18B20: 4,   // 1-Wire DS18B20 waterproof (Wokwi: DHT22)
  TRIG: 5,           // Ultrasonik waterproof JSN-SR04T (Wokwi: HC-SR04)
  ECHO: 18,
  SERVO: 13,         // Servo Auto-Feeder MG996R
  RELAY_AERATOR: 14, // Pompa udara + batu aerator (FR-06)
  LED_FAILSAFE: 23,  // LED status lokal failsafe feed_lock redundan (FR-05)
  RELAY_DRAIN: 26,   // Motorized Ball Valve 12V → Unit Corong Pemisah Limbah
  RELAY_INLET: 27,   // Solenoid Valve 12V air bersih
  RELAY_PH_UP: 32,   // Pompa dosing peristaltik pH-Up (maks 4 dtk/siklus)
  RELAY_PH_DOWN: 33, // Pompa dosing peristaltik pH-Down (maks 4 dtk/siklus)
};

export function buatAmbangNode(profil) {
  const A = (profil || ambilKomoditas(KOMODITAS_DEFAULT)).ambang;
  return {
    tds: A.TDS_MAX,
    phMin: A.PH_MIN,
    phMax: A.PH_MAX,
    phTarget: A.PH_TARGET_DEFAULT,
    doWaspada: A.DO_WASPADA,
    doKritis: A.DO_KRITIS,
    levelAman: 45,
    suhuDingin: A.SUHU_DINGIN,
    tdsPorsi: 480,
    risikoLock: A.RISIKO_LOCK,
    risikoKurang: A.RISIKO_KURANG,
  };
}

export const AMBANG_NODE = buatAmbangNode(ambilKomoditas(KOMODITAS_DEFAULT));

export function presetNormalUntuk(profil) {
  const A = (profil || ambilKomoditas(KOMODITAS_DEFAULT)).ambang;
  return {
    ph: A.PH_TARGET_DEFAULT,
    tdsRaw: 375,
    temp: profil?.jenis === 'udang' ? 28.5 : 27.5,
    doVal: profil?.jenis === 'udang' ? 6.2 : 5.8,
    distCm: 30,
  };
}

// Geometri kolam bench & unit pemisah limbah (skala prototipe 5×5 m / klaster Ø6 m)
export const GEOM = {
  tinggiSensorCm: 130,     // JSN-SR04T 130 cm di atas dasar kolam cekung
  tinggiDindingCm: 120,
  luasM2: 28.27,           // ~Ø6 m operasional
  kapasitasCorongL: 300,
  kapasitasPocL: 1000,     // IBC tank default
  tdsAirBaru: 180,
};

// Warna state FSM dari sistem token warna.js (PRD §7 + BOOTING memakai Deep Blue)
export function warnaStatePerangkat(state) {
  if (state === 'BOOTING') return PALET.biru;
  return warnaStateTok(state);
}

export const WARNA_STATE = {
  NORMAL: STATUS.normal.solid,
  AERATION_ALERT: STATUS.aerasi.solid,
  CLEANING: STATUS.cleaning.solid,
  PH_RECOVERY: STATUS.ph.solid,
  SECURITY_ISOLATION: STATUS.keamanan.solid,
  BOOTING: PALET.biru,
};

const LAJU = {
  drainCmS: 1.4,
  inletCmS: 1.6,
  dosingPhS: 0.05,
  dosingMlS: 4,
  filtrasiLS: 8,
};

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
// ADS1115 16-bit (0..32767 langkah presisi)
const adc16 = (v, skala) => Math.round((clamp(v, 0, skala) / skala) * 32767) * (skala / 32767);

export function levelAirCm(distCm) {
  return clamp(GEOM.tinggiSensorCm - distCm, 0, GEOM.tinggiDindingCm);
}

export class NodeFirmware {
  constructor(komoditasId = KOMODITAS_DEFAULT) {
    this.komoditas = ambilKomoditas(komoditasId);
    this.ambang = buatAmbangNode(this.komoditas);
    this.sumberMode = 'sim'; // 'sim' (Live Sinkron Klaster) | 'bench' (Bench/HIL Slider)
    this.kolamId = 1;
    this.kolamNama = 'Kolam 1';
    this.adaDo = true;
    this.reset();
  }

  reset() {
    const pr = presetNormalUntuk(this.komoditas);
    const tdsKomp = pr.tdsRaw / (1.0 + 0.02 * (pr.temp - 25.0));
    this.t = 0;
    this.input = { ...pr };
    this.fisika = true;
    this.booting = null;
    this.state = STATE.NORMAL;
    this.feedLocked = false;
    this.feedPortion = 100;
    this.risikoNh3 = 0.08;
    this.terisolasi = false;
    this.baca = {
      ph: pr.ph,
      tdsRaw: pr.tdsRaw,
      tds: tdsKomp,
      temp: pr.temp,
      doVal: pr.doVal,
      distCm: pr.distCm,
      fault: null,
    };
    this.out = {
      drain: false,
      inlet: false,
      up: false,
      down: false,
      aerator: 'NORMAL', // 'MATI' | 'NORMAL' | 'MAKS'
      ledLock: false,
    };
    this.ledGw = {
      normal: true,
      warning: false,
      lockout: false,
      security: false,
    };
    this.limbah = {
      state: STATE_LIMBAH.SIAGA,
      corongL: 0,
      corongKapL: GEOM.kapasitasCorongL,
      stirrer: false,
      katupBuka: false,
      debitLpm: 0,
      siklus: 0,
      maksSiklus: 3,
      pocL: 0,
      pocKapL: GEOM.kapasitasPocL,
      padatKg: 0,
    };
    this.kolamRingkas = [
      { id: 1, state: STATE.NORMAL, ph: pr.ph, tds: tdsKomp, temp: pr.temp, doVal: pr.doVal, risiko: 0.08, terkunci: false },
    ];
    this.internetOnline = true;
    this.mbpsWan = 18.4;
    this.cloudAntrean = 0;
    this.layarId = '5';
    this.drainDtk = 0;
    this.mosfetSampai = 0;
    this.buzzerSampai = 0;
    this.servoMulai = -9;
    this.servoSampai = -9;
    this.pingMulai = -9;
    this.i2cSampai = 0;
    this.mqttSampai = 0;
    this.rpcSampai = 0;
    this.uartSampai = 0;
    this.mpuHang = false;
    this.integrasiMode = 'mqtt'; // 'mqtt' | 'uart'
    this.mqttRx = 0;
    this.mqttTx = 0;
    this.rpcCount = 0;
    this.tombolDitekan = false;
    this.tombolVisualSampai = 0;
    this.loopBerikut = 0.05;
    this.loopKe = 0;
    this.serial = [];
    this.nSerial = 0;
    this.integrasiLog = [];
    this.nIntegrasi = 0;
    this.event = null;
    this.nEvent = 0;
    this.dosisMl = { up: 0, down: 0 };
    this.stat = { feedOk: 0, feedBlok: 0, kurasL: 0 };
    this.riwayat = [];
    this._lastSimMqttId = 0;
    this._lastSimRpcId = 0;
    this._lastBuzzerCount = 0;
    this.tulisIntegrasi('BRIDGE', 'MPU↔STM32', 'arduino-router aktif · Bridge.provide("set_feed_lock", "set_status_leds", "update_tft_display")', 'ok');
    this.tulisIntegrasi('MQTT', 'ESP32→UNOQ', 'Wi-Fi Local AP 192.168.50.1 · Mosquitto QoS 1 + Security Proxy siap', 'data');
  }

  aturSumberMode(mode) {
    this.sumberMode = mode === 'bench' ? 'bench' : 'sim';
    if (this.sumberMode === 'bench') {
      // Salin bacaan terakhir sebagai titik awal bench slider yang mulus
      this.input = {
        ph: clamp(this.baca.ph ?? 7.8, 4.0, 10.0),
        tdsRaw: clamp(this.baca.tdsRaw ?? 380, 100, 950),
        temp: clamp(this.baca.temp ?? 28.5, 20, 34),
        doVal: clamp(this.baca.doVal ?? 6.2, 1.5, 9.5),
        distCm: clamp(this.baca.distCm ?? 30, 15, 85),
      };
      this.tulisIntegrasi('BENCH', 'HIL', 'Mode Bench / HIL aktif — slider sensor & uji isolasi firmware dapat diubah manual', 'ok');
    } else {
      this.tulisIntegrasi('SIM', 'LIVE', `Mode Live Sinkron aktif — mengikuti ${this.kolamNama} di simulator utama`, 'ok');
    }
  }

  // Sinkronisasi satu sumber kebenaran dari Simulator utama NusaPond (Mode 'sim')
  sinkronSim(sim, kolamId) {
    if (!sim || this.sumberMode !== 'sim') return;
    const k = sim.cariKolam(kolamId) || sim.kolam[0];
    if (!k) return;

    this.kolamId = k.id;
    this.kolamNama = k.nama;
    this.komoditas = k.profil;
    this.ambang = buatAmbangNode(k.profil);
    this.adaDo = sim.adaDo;
    this.booting = sim.booting && sim.booting.kolamId === k.id ? sim.booting : null;

    const terkunci = sim.terkunci(k);
    const porsi = sim.porsiEfektif(k);
    this.state = this.booting ? 'BOOTING' : k.fsm.state;
    this.feedLocked = terkunci;
    this.feedPortion = Math.round((porsi?.faktor ?? 0) * 100);
    this.risikoNh3 = k.ai?.risiko ?? 0;
    this.terisolasi = Boolean(k.terisolasi);
    this.mpuHang = !sim.mpuOk;
    this.internetOnline = Boolean(sim.gateway?.internet?.online);
    this.mbpsWan = sim.gateway?.internet?.mbpsWan ?? 0;
    this.cloudAntrean = sim.gateway?.cloud?.antrean ?? 0;
    this.layarId = sim.gateway?.layarId || '5';
    this.drainDtk = k.akt?.drainDtk ?? 0;

    const u = k.ukur || {};
    const temp = Number.isFinite(u.suhu) ? u.suhu : 28.0;
    const tds = Number.isFinite(u.tds) ? u.tds : 0;
    const tdsRaw = tds * (1.0 + 0.02 * (temp - 25.0));
    const levelCm = Number.isFinite(u.levelCm) ? u.levelCm : 95;
    const distCm = clamp(GEOM.tinggiSensorCm - levelCm, 10, 125);
    const faultAktif = Object.entries(k.sensorFault || {}).find(([, v]) => v);

    this.baca = {
      ph: Number.isFinite(u.ph) ? u.ph : (k.air?.ph ?? 7.8),
      tdsRaw,
      tds,
      temp,
      doVal: sim.adaDo ? (Number.isFinite(u.do) ? u.do : 0) : null,
      distCm,
      fault: faultAktif ? `${faultAktif[0].toUpperCase()}:${faultAktif[1]}` : null,
    };

    // Sinkronisasi input agar tampilan potensio/knop 3D bergerak akurat
    this.input = {
      ph: clamp(this.baca.ph, 4, 10),
      tdsRaw: clamp(tdsRaw, 100, 950),
      temp: clamp(temp, 20, 34),
      doVal: clamp(this.baca.doVal ?? 6.0, 1.5, 9.5),
      distCm,
    };

    this.out = {
      drain: Boolean(k.akt?.drain),
      inlet: Boolean(k.akt?.inlet),
      up: Boolean(k.akt?.pompaUp),
      down: Boolean(k.akt?.pompaDown),
      aerator: k.akt?.aeratorAktual || k.akt?.aerator || 'NORMAL',
      ledLock: terkunci,
    };

    const gLed = sim.gateway?.led || {};
    this.ledGw = {
      normal: Boolean(gLed.normal),
      warning: Boolean(gLed.peringatan),
      lockout: Boolean(gLed.lockout || terkunci),
      security: Boolean(gLed.keamanan || this.terisolasi),
    };

    // Sinkronisasi Unit Pemisah Limbah (FR-19..FR-21)
    const L = sim.limbah;
    if (L) {
      this.limbah = {
        state: L.state,
        corongL: L.corong?.volumeL ?? 0,
        corongKapL: L.corong?.kapasitasL ?? GEOM.kapasitasCorongL,
        stirrer: Boolean(L.pengaduk?.aktif),
        katupBuka: Boolean(L.katupBawah?.terbuka),
        debitLpm: L.debit?.lpm ?? 0,
        siklus: L.siklus?.hitung ?? 0,
        maksSiklus: L.siklus?.maks ?? 3,
        pocL: L.tangkiPoc?.isiL ?? 0,
        pocKapL: L.tangkiPoc?.kapasitasL ?? GEOM.kapasitasPocL,
        padatKg: L.pupukPadat?.tersediaKg ?? 0,
      };
    }

    // Ringkasan semua kolam untuk Layar TFT 3,5–5" Master Gateway
    this.kolamRingkas = sim.kolam.map((c) => ({
      id: c.id,
      state: sim.booting && sim.booting.kolamId === c.id ? 'BOOTING' : c.fsm.state,
      ph: c.ukur?.ph,
      tds: c.ukur?.tds,
      temp: c.ukur?.suhu,
      doVal: sim.adaDo ? c.ukur?.do : null,
      risiko: c.ai?.risiko ?? 0,
      terkunci: sim.terkunci(c),
    }));

    // Deteksi servo aktif dari sim
    if (k.akt?.servo && this.t >= this.servoSampai) {
      this.servoMulai = this.t;
      this.servoSampai = this.t + 1.0;
    }

    // Deteksi buzzer baru dari sim
    const bCount = sim.gateway?.buzzer?.hitung ?? 0;
    if (bCount > this._lastBuzzerCount) {
      this._lastBuzzerCount = bCount;
      this.buzzerSampai = this.t + 0.35;
    }

    // Salin paket MQTT & RPC terbaru ke counter + integrasiLog
    const mTop = sim.mqtt?.[0];
    if (mTop && mTop.id !== this._lastSimMqttId) {
      this._lastSimMqttId = mTop.id;
      this.mqttRx = sim.mqtt.filter((x) => String(x.arah).startsWith('node')).length;
      this.mqttTx = sim.mqtt.filter((x) => !String(x.arah).startsWith('node')).length;
      this.mqttSampai = this.t + 0.4;
      this.tulisIntegrasi('MQTT', mTop.arah, `${mTop.topik} ${JSON.stringify(mTop.payload).slice(0, 72)}`, mTop.topik.includes('event') ? 'blok' : 'data');
    }
    const rTop = sim.rpc?.[0];
    if (rTop && rTop.id !== this._lastSimRpcId) {
      this._lastSimRpcId = rTop.id;
      this.rpcCount = sim.rpc.length;
      this.rpcSampai = this.t + 0.35;
      this.tulisIntegrasi('BRIDGE', rTop.arah, `${rTop.metode}(${JSON.stringify(rTop.data).slice(0, 68)})`, rTop.data?.lock ? 'blok' : 'ok');
    }

    this.stat.feedOk = k.stat?.manualDiterima ?? 0;
    this.stat.feedBlok = k.stat?.tolakManual ?? 0;
    this.stat.kurasL = k.stat?.volumeKurasL ?? 0;
  }

  tulisIntegrasi(jalur, arah, teks, jenis = 'data') {
    this.nIntegrasi += 1;
    this.integrasiLog.push({ id: this.nIntegrasi, t: this.t, jalur, arah, teks, jenis });
    if (this.integrasiLog.length > 50) this.integrasiLog.shift();
  }

  setMpuHang(aktif) {
    const baru = Boolean(aktif);
    if (baru === this.mpuHang) return;
    this.mpuHang = baru;
    if (baru) {
      this.feedLocked = true;
      this.feedPortion = 0;
      this.out = { ...this.out, ledLock: true };
      this.ledGw = { normal: false, warning: false, lockout: true, security: this.terisolasi };
      this.tulisSerial('{"event":"MPU_LINUX_HANG","stm32_failsafe":true,"feed_lock":true}', 'blok');
      this.tulisIntegrasi('STM32', 'FAILSAFE', 'MPU QRB2210 timeout! STM32U585 menahan feed_lock=true & LED Lockout D8 ON', 'blok');
    } else {
      this.tulisSerial('{"event":"MPU_LINUX_RECOVERED","bridge":"reconnected"}', 'ok');
      this.tulisIntegrasi('BRIDGE', 'MPU→STM32', 'MPU Debian Linux pulih · sinkronisasi ulang Bridge.call("set_feed_lock")', 'ok');
      if (this.sumberMode === 'bench') this.jalankanLoop();
    }
  }

  setTerisolasiBench(aktif) {
    this.terisolasi = Boolean(aktif);
    if (this.sumberMode === 'bench') {
      this.tulisIntegrasi('SEC', 'GATEWAY', this.terisolasi ? 'AI Anomaly Detection → isolasi VLAN node ESP32' : 'Node ESP32 dipulihkan ke jaringan utama', this.terisolasi ? 'blok' : 'ok');
      this.jalankanLoop();
    }
  }

  setIntegrasiMode(mode) {
    this.integrasiMode = mode === 'uart' ? 'uart' : 'mqtt';
    this.tulisIntegrasi(
      this.integrasiMode === 'uart' ? 'UART' : 'MQTT',
      'ESP32↔UNOQ',
      this.integrasiMode === 'uart'
        ? 'Mode bench-test UART 3.3V aktif (ESP32 GPIO16/17 ↔ UNO Q D0/D1 · 115200 baud)'
        : 'Mode produksi Wi-Fi 5 AP Lokal + MQTT Mosquitto (192.168.50.1:1883, QoS 1) aktif',
      'ok',
    );
  }

  // ---------- Sinyal turunan (dibaca adegan 3D pada 60fps) ----------
  get mosfet() { return this.t < this.mosfetSampai; }
  get buzzer() { return this.t < this.buzzerSampai; }
  get servoBuka() { return this.t >= this.servoMulai && this.t < this.servoSampai; }
  get servoSudut() { return this.servoBuka ? 90 : 0; }
  get tombolTertekan() { return this.tombolDitekan || this.t < this.tombolVisualSampai; }
  get levelCm() { return levelAirCm(this.baca.distCm); }
  get pocL() { return this.limbah.pocL; }

  // Level logika tiap GPIO ESP32 (untuk animasi kabel 3D & peta pin)
  levelPin(pin) {
    switch (pin) {
      case PIN.TDS_MOSFET: return this.mosfet;
      case PIN.LED_FAILSAFE: return this.out.ledLock;
      case PIN.RELAY_AERATOR: return this.out.aerator !== 'MATI';
      case PIN.RELAY_DRAIN: return this.out.drain;
      case PIN.RELAY_INLET: return this.out.inlet;
      case PIN.RELAY_PH_UP: return this.out.up;
      case PIN.RELAY_PH_DOWN: return this.out.down;
      case PIN.SERVO: return this.servoBuka;
      case PIN.TRIG:
      case PIN.ECHO:
        return this.t - this.pingMulai < 0.14;
      case PIN.SDA:
      case PIN.SCL:
        return this.t < this.i2cSampai;
      case PIN.TEMP_DS18B20:
        return this.t >= this.mosfetSampai + 0.05 && this.t < this.mosfetSampai + 0.16;
      default:
        return false;
    }
  }

  tekanFeed() {
    this.tombolDitekan = true;
    this.tombolVisualSampai = this.t + 0.28;
  }

  // Dipanggil saat tombol Manual Feed di mode 'sim' (hasil diteruskan dari sim.tekanPakanManual)
  catatHasilFeedSim(res) {
    this.tombolVisualSampai = this.t + 0.28;
    this.nEvent += 1;
    if (res.diterima) {
      const dur = this.feedPortion === 100 ? 1.2 : 0.7;
      this.servoMulai = this.t;
      this.servoSampai = this.t + dur;
      this.event = { id: this.nEvent, jenis: 'FEED_OK', portion: this.feedPortion, latensiMs: res.latensiMs, t: this.t };
      this.tulisSerial(`{"event":"FEED_OK","kolam":${this.kolamId},"portion":${this.feedPortion},"gram":${res.gram}}`, 'ok');
    } else {
      this.buzzerSampai = this.t + 0.35;
      this.event = { id: this.nEvent, jenis: 'FEED_BLOCKED', state: this.mpuHang ? 'MPU_HANG' : this.state, latensiMs: res.latensiMs, alasan: res.alasan, t: this.t };
      this.tulisSerial(`{"event":"FEED_BLOCKED","kolam":${this.kolamId},"state":"${this.state}","latensi_ms":${res.latensiMs ?? 4}}`, 'blok');
    }
  }

  kosongkanPoc() {
    this.limbah.pocL = 0;
    this.limbah.padatKg = 0;
    this.limbah.corongL = 0;
    this.limbah.siklus = 0;
    this.limbah.state = STATE_LIMBAH.SIAGA;
    this.limbah.stirrer = false;
    this.limbah.katupBuka = false;
  }

  maju(dt) {
    let sisa = Math.min(dt, 2);
    while (sisa > 1e-6) {
      const h = Math.min(0.05, sisa);
      sisa -= h;
      if (this.sumberMode === 'bench' && this.fisika) this.fisikaBench(h);
      this.t += h;
      if (this.t >= this.loopBerikut) {
        if (this.sumberMode === 'bench') this.jalankanLoop();
        else this.denyutLive();
      }
    }
  }

  // Siklus pulsa perangkat keras (Sequential Reading + ADS1115 I2C + JSN-SR04T) saat mode 'sim'
  denyutLive() {
    const t0 = this.t;
    this.loopKe += 1;
    this.mosfetSampai = t0 + 0.15; // FR-02: MOSFET TDS 150 ms → jeda 100 ms → baca pH via ADS1115
    this.pingMulai = t0 + 0.25;
    this.i2cSampai = t0 + 0.36;
    if (!this.mpuHang) {
      this.uartSampai = t0 + 0.32;
    }
    const b = (v) => (v ? 1 : 0);
    const doStr = this.adaDo && this.baca.doVal != null ? this.baca.doVal.toFixed(2) : 'null';
    this.tulisSerial(
      `{"topic":"tambak/kolam${this.kolamId}/sensor","ph":${this.baca.ph.toFixed(2)},"tds":${this.baca.tds.toFixed(1)},"temp":${this.baca.temp.toFixed(1)},"do":${doStr},"dist_cm":${this.baca.distCm.toFixed(1)},"state":"${this.state}","feed_lock":${this.feedLocked},"portion":${this.feedPortion},"aerator":"${this.out.aerator}","drain":${b(this.out.drain)},"inlet":${b(this.out.inlet)}}`,
    );
    this.loopBerikut = t0 + 0.9;
  }

  // Model fisika ringan khusus mode Bench / HIL (termasuk Unit Corong Pemisah Limbah)
  fisikaBench(h) {
    const inp = this.input;
    const L = this.limbah;
    if (this.out.drain) {
      this.drainDtk += h;
      const dh = LAJU.drainCmS * h;
      if (levelAirCm(inp.distCm) > 10 && this.drainDtk < AKTUATOR.WATCHDOG_DRAIN_DTK) {
        inp.distCm = clamp(inp.distCm + dh, 10, 120);
        const liter = dh * GEOM.luasM2 * 0.6;
        L.corongL = Math.min(L.corongKapL, L.corongL + liter);
        this.stat.kurasL += liter;
      }
    } else {
      this.drainDtk = 0;
    }
    if (this.out.inlet) {
      const dh = LAJU.inletCmS * h;
      const lv = Math.max(1, levelAirCm(inp.distCm));
      inp.tdsRaw = (inp.tdsRaw * lv + GEOM.tdsAirBaru * dh) / (lv + dh);
      inp.distCm = clamp(inp.distCm - dh, 10, 120);
    }
    if (this.out.up) { inp.ph = clamp(inp.ph + LAJU.dosingPhS * h, 0, 14); this.dosisMl.up += LAJU.dosingMlS * h; }
    if (this.out.down) { inp.ph = clamp(inp.ph - LAJU.dosingPhS * h, 0, 14); this.dosisMl.down += LAJU.dosingMlS * h; }
    if (this.out.aerator === 'MAKS' && inp.doVal < 6.0) {
      inp.doVal = clamp(inp.doVal + 0.08 * h, 1.5, 9.5);
    }

    // Siklus Unit Corong Pemisah Limbah sederhana di mode Bench
    if (L.corongL > 5) {
      const mampet = L.corongL > 90 && L.siklus < L.maksSiklus && Math.floor(this.t / 4) % 2 === 1;
      if (mampet) {
        L.state = STATE_LIMBAH.WASTE_ANTI_CLOGGING;
        L.katupBuka = false;
        L.stirrer = true;
        L.debitLpm = 0.2;
      } else {
        L.state = STATE_LIMBAH.FILTRASI;
        L.katupBuka = true;
        L.stirrer = false;
        const keluar = Math.min(L.corongL, LAJU.filtrasiLS * h);
        L.corongL -= keluar;
        L.pocL = Math.min(L.pocKapL, L.pocL + keluar * 0.96);
        L.padatKg += keluar * 0.004;
        L.debitLpm = 14.5;
        if (L.corongL <= 5 && L.padatKg > 0.2) {
          L.state = STATE_LIMBAH.SLUDGE_HARVEST_READY;
          L.katupBuka = false;
          L.debitLpm = 0;
          L.siklus = L.maksSiklus;
        }
      }
    } else if (L.state !== STATE_LIMBAH.SLUDGE_HARVEST_READY) {
      L.state = STATE_LIMBAH.SIAGA;
      L.katupBuka = false;
      L.stirrer = false;
      L.debitLpm = 0;
    }
  }

  tulisSerial(teks, jenis = 'data') {
    this.nSerial += 1;
    this.serial.push({ id: this.nSerial, t: this.t, teks, jenis });
    if (this.serial.length > 60) this.serial.shift();
  }

  // Loop penuh firmware ESP32 + evaluasi Gateway (khusus mode Bench / HIL)
  jalankanLoop() {
    const t0 = this.t;
    const inp = this.input;
    this.loopKe += 1;

    // 1. Sequential Reading (FR-02): MOSFET TDS 150 ms → baca TDS (ADS1115 A1) → OFF 100 ms → baca pH (A0), DS18B20, JSN-SR04T, DO (A2)
    this.mosfetSampai = t0 + 0.15;
    const tdsRaw = adc16(inp.tdsRaw, 1000);
    const ph = adc16(inp.ph, 14);
    const doVal = this.adaDo ? adc16(inp.doVal, 12) : null;
    const temp = Math.round(inp.temp * 10) / 10;
    const tds = tdsRaw / (1.0 + 0.02 * (temp - 25.0));

    // 2. Ultrasonik JSN-SR04T
    this.pingMulai = t0 + 0.25;
    const distCm = inp.distCm;

    // Estimasi risiko NH3 analitik ringan di mode Bench
    const pka = 0.09018 + 2729.92 / (temp + 273.15);
    const fraksi = 1 / (1 + 10 ** (pka - ph));
    const tanEst = Math.max(0, (tds - 250) / 480) + 0.15;
    this.risikoNh3 = clamp((tanEst * fraksi) / 0.075, 0, 1);

    // 3. Prioritas FSM PRD §7: SECURITY_ISOLATION > CLEANING > PH_RECOVERY > AERATION_ALERT > NORMAL
    const stateSebelum = this.state;
    const lockSebelum = this.feedLocked;
    const A = this.ambang;
    let drainOn = false, inletOn = false, upOn = false, downOn = false;
    let aerator = 'NORMAL';

    if (this.booting) {
      this.state = 'BOOTING';
      this.feedLocked = true;
      this.feedPortion = 0;
    } else if (this.terisolasi) {
      this.state = STATE.SECURITY_ISOLATION;
      this.feedLocked = true;
      this.feedPortion = 0;
    } else if (this.mpuHang) {
      this.state = tds > A.tds ? STATE.CLEANING : (ph < A.phMin || ph > A.phMax) ? STATE.PH_RECOVERY : STATE.NORMAL;
      this.feedLocked = true;
      this.feedPortion = 0;
    } else if (tds > A.tds || this.risikoNh3 >= A.risikoLock) {
      this.state = STATE.CLEANING;
      this.feedLocked = true;
      this.feedPortion = 0;
      drainOn = distCm < A.levelAman && this.drainDtk < AKTUATOR.WATCHDOG_DRAIN_DTK;
      inletOn = distCm >= A.levelAman;
    } else if (ph < A.phMin || ph > A.phMax) {
      this.state = STATE.PH_RECOVERY;
      this.feedLocked = true;
      this.feedPortion = 0;
      upOn = ph < A.phMin;
      downOn = ph > A.phMax;
    } else if (this.adaDo && doVal != null && doVal < A.doWaspada) {
      this.state = STATE.AERATION_ALERT;
      aerator = 'MAKS';
      this.feedLocked = doVal < A.doKritis;
      this.feedPortion = this.feedLocked ? 0 : 50;
    } else {
      this.state = STATE.NORMAL;
      this.feedLocked = false;
      this.feedPortion = temp < A.suhuDingin || tds > A.tdsPorsi || this.risikoNh3 >= A.risikoKurang ? 50 : 100;
    }

    this.out = { drain: drainOn, inlet: inletOn, up: upOn, down: downOn, aerator, ledLock: this.feedLocked };
    this.ledGw = {
      normal: this.state === STATE.NORMAL && !this.feedLocked && !this.mpuHang,
      warning: this.state === STATE.AERATION_ALERT,
      lockout: this.feedLocked || this.mpuHang,
      security: this.state === STATE.SECURITY_ISOLATION || this.terisolasi,
    };
    this.baca = { ph, tdsRaw, tds, temp, doVal, distCm, fault: null };
    this.kolamRingkas = [
      { id: this.kolamId, state: this.state, ph, tds, temp, doVal, risiko: this.risikoNh3, terkunci: this.feedLocked },
    ];

    // 4. Tombol Manual Feed pada Master Gateway STM32 D4 + Hard Safety Interlock (< 200 ms)
    let tunda = 0.25;
    if (this.tombolDitekan) {
      this.tombolDitekan = false;
      const tTombol = t0 + 0.25;
      if (this.feedLocked || this.mpuHang) {
        const stBlok = this.mpuHang ? 'MPU_HANG' : this.state;
        this.buzzerSampai = tTombol + 0.35;
        this.stat.feedBlok += 1;
        this.tulisSerial(`{"event":"FEED_BLOCKED","state":"${stBlok}","latensi_ms":4.2}`, 'blok');
        this.tulisIntegrasi(
          'STM32',
          this.mpuHang ? 'FAILSAFE' : 'STM32→MPU',
          `Tombol D4 ditekan → DITOLAK 4,2 ms (${stBlok}) · Buzzer D5 1200 Hz · LED Lockout D8 ON`,
          'blok',
        );
        this.nEvent += 1;
        this.event = { id: this.nEvent, jenis: 'FEED_BLOCKED', state: stBlok, latensiMs: 4.2, t: t0 };
      } else {
        const dur = this.feedPortion === 100 ? 1.2 : 0.6;
        this.servoMulai = tTombol;
        this.servoSampai = tTombol + dur;
        tunda += dur;
        this.stat.feedOk += 1;
        this.tulisSerial(`{"event":"FEED_OK","portion":${this.feedPortion}}`, 'ok');
        this.tulisIntegrasi(
          'BRIDGE',
          'STM32→ESP32',
          `Bridge.notify("manual_feed_request", ${this.feedPortion}) → MQTT tambak/kolam${this.kolamId}/cmd`,
          'ok',
        );
        this.nEvent += 1;
        this.event = { id: this.nEvent, jenis: 'FEED_OK', portion: this.feedPortion, latensiMs: 5.1, t: t0 };
      }
      tunda += 0.3;
    }

    if (!this.mpuHang) {
      this.mqttRx += 1;
      this.mqttTx += 1;
      this.rpcCount += 1;
      this.mqttSampai = t0 + 0.35;
      this.rpcSampai = t0 + 0.3;
      this.uartSampai = t0 + 0.35;
      const berubah = stateSebelum !== this.state || lockSebelum !== this.feedLocked;
      if (berubah || this.loopKe % 4 === 1) {
        const jalur = this.integrasiMode === 'uart' ? 'UART' : 'MQTT';
        const topik = this.integrasiMode === 'uart' ? 'Serial1 115200' : `tambak/kolam${this.kolamId}/sensor`;
        this.tulisIntegrasi(jalur, 'ESP32→UNOQ', `${topik} {"ph":${ph.toFixed(2)},"tds":${tds.toFixed(0)},"do":${doVal != null ? doVal.toFixed(1) : 'null'}}`);
        this.tulisIntegrasi(
          'BRIDGE',
          'MPU→STM32',
          `Bridge.call("set_feed_lock", ${this.feedLocked}, "${this.state}", ${this.feedPortion})`,
          this.feedLocked ? 'blok' : 'ok',
        );
      }
    }

    this.i2cSampai = t0 + tunda + 0.08;
    const b = (v) => (v ? 1 : 0);
    const doStr = doVal != null ? doVal.toFixed(2) : 'null';
    this.tulisSerial(
      `{"mode":"bench","ph":${ph.toFixed(2)},"tds":${tds.toFixed(1)},"temp":${temp.toFixed(1)},"do":${doStr},"dist_cm":${distCm.toFixed(1)},"state":"${this.state}","feed_lock":${this.feedLocked},"portion":${this.feedPortion},"aerator":"${aerator}","drain":${b(drainOn)},"inlet":${b(inletOn)},"ph_up":${b(upOn)},"ph_down":${b(downOn)}}`,
    );
    this.riwayat.push({ t: t0, ph, tds, doVal, state: this.state });
    if (this.riwayat.length > 90) this.riwayat.shift();
    this.loopBerikut = t0 + tunda + 0.55;
  }
}
