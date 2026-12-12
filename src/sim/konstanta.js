// =============================================================
// konstanta.js — Patokan simulasi bersama (sumber kebenaran tunggal)
// Mengikuti PRD KLIKSTART 4.0 "Akuakultur Cerdas" (Draft v1.0).
// Angka bertanda (PRD) diambil langsung dari dokumen; angka bertanda
// (asumsi) adalah ASUMSI SIMULASI yang wajib divalidasi di lapangan.
// Bagian FISIKA boleh disetel ulang oleh pengembang mesin simulasi.
// =============================================================

export const VERSI_SIM = '1.0.0';

// ---------- Skala kolam (PRD Bagian A §1 & Tabel 8.4) ----------
export const SKALA = {
  klaster: {
    id: 'klaster',
    nama: 'Klaster Operasional',
    ringkas: '4 kolam terpal cekung Ø6 m',
    jumlahKolam: 4, // (PRD) Tabel 8.4: 1 Master + 4 Node
    bentuk: 'bundar',
    diameterM: 6, // (PRD) rancangan skala operasional ~6 m
    kedalamanM: 0.9, // (asumsi) tinggi air rata-rata
  },
  prototipe: {
    id: 'prototipe',
    nama: 'Prototipe Uji Coba',
    ringkas: '1 kolam terpal cekung 5×5 m',
    jumlahKolam: 1, // (PRD) 1 Master + 1 Node + 1 Unit Pemisah
    bentuk: 'persegi',
    sisiM: 5, // (PRD) prototipe fisik 5×5 m
    kedalamanM: 0.8, // (asumsi)
  },
};
export const SKALA_DEFAULT = 'klaster';

// ---------- Konfigurasi pengadaan Sensor DO (PRD FR-01, BOM item 16*) ----------
export const KONFIGURASI = {
  pascaHibah: { id: 'pascaHibah', nama: 'Pasca-Hibah', ringkas: 'Dengan Sensor DO', adaDo: true },
  praHibah: { id: 'praHibah', nama: 'Pra-Hibah', ringkas: 'Tanpa Sensor DO', adaDo: false },
};
export const KONFIGURASI_DEFAULT = 'pascaHibah';

// ---------- Profil komoditas (Integrated Finfish & Shrimp) ----------
// Udang = komoditas utama (PRD). pH default PRD 6,5–8,2 "dikalibrasi ulang
// sesuai rentang udang" → profil udang memakai 7,0–8,5.
export const KOMODITAS = {
  vaname: {
    id: 'vaname',
    nama: 'Udang Vaname',
    jenis: 'udang',
    ikon: '🦐',
    utama: true,
    suhuOptimalTeks: '28–31 °C',
    ambang: {
      PH_MIN: 7.0, // (asumsi) rentang udang terkalibrasi
      PH_MAX: 8.5,
      PH_KELUAR_MIN: 7.3, // histeresis keluar PH_RECOVERY (asumsi)
      PH_KELUAR_MAX: 8.3,
      PH_TARGET_DEFAULT: 7.8, // FR-03 target pH semi-otomatis
      PH_TARGET_MIN: 7.4,
      PH_TARGET_MAX: 8.2,
      PH_TOLERANSI: 0.3, // trim semi-otomatis bila |pH − target| > toleransi
      TDS_MAX: 600, // (PRD) §7: TDS > 600 ppm → CLEANING
      RISIKO_LOCK: 0.7, // (PRD) FR-04 / §7
      RISIKO_KURANG: 0.4, // (PRD) FR-04 risiko sedang 0,40–0,69
      SUHU_DINGIN: 24, // (PRD) FR-04: suhu < 24 °C → porsi 50%
      DO_WASPADA: 4.0, // (asumsi) mg/L → AERATION_ALERT
      DO_KRITIS: 3.0, // (asumsi) mg/L → pakan dikunci
      DO_PULIH: 4.5, // (asumsi) histeresis keluar AERATION_ALERT
      NH3_TOKSIK: 0.05, // (asumsi) label bahaya NH3 bebas mg/L
      DEBOUNCE_EVAL: 2, // 2 evaluasi AI berturut-turut sebelum pindah state
    },
    tebar: {
      padatPerM2: 200, // (asumsi) ekor/m² kolam terpal intensif
      docDefault: 45, // Day of Culture awal simulasi
      siklusHari: 90, // (PRD) siklus panen 2,5–3 bulan
      // Bobot rata-rata (g) = maks / (1 + e^(−k·(DOC − tengah)))  (asumsi kurva tumbuh)
      bobotMaksG: 22,
      kTumbuh: 0.065,
      docTengah: 62,
    },
    pakan: {
      jadwalJam: [6, 10, 14, 18, 22], // (asumsi) 5× sehari untuk udang
      // Feeding rate (% biomassa/hari) menurut bobot rata-rata (asumsi tabel pakan)
      tabelRasio: [
        [1, 0.08],
        [3, 0.055],
        [6, 0.042],
        [10, 0.032],
        [14, 0.027],
        [20, 0.023],
      ],
    },
    hargaJualPerKg: 75000, // (asumsi) Rp/kg udang size 60–70
    respirasiGPerKgJam: 0.45, // (asumsi) konsumsi O2 g/kg biomassa/jam pada 28 °C
  },
  nila_salin: {
    id: 'nila_salin',
    nama: 'Nila Salin',
    jenis: 'ikan',
    ikon: '🐟',
    utama: false,
    suhuOptimalTeks: '25–30 °C',
    ambang: {
      PH_MIN: 6.5, // (PRD) default 6,5–8,2
      PH_MAX: 8.2,
      PH_KELUAR_MIN: 6.8,
      PH_KELUAR_MAX: 8.0,
      PH_TARGET_DEFAULT: 7.5,
      PH_TARGET_MIN: 7.0,
      PH_TARGET_MAX: 7.8,
      PH_TOLERANSI: 0.3,
      TDS_MAX: 600,
      RISIKO_LOCK: 0.7,
      RISIKO_KURANG: 0.4,
      SUHU_DINGIN: 24,
      DO_WASPADA: 3.5,
      DO_KRITIS: 2.5,
      DO_PULIH: 4.0,
      NH3_TOKSIK: 0.05,
      DEBOUNCE_EVAL: 2,
    },
    tebar: {
      padatPerM2: 20,
      docDefault: 45,
      siklusHari: 90,
      bobotMaksG: 320,
      kTumbuh: 0.05,
      docTengah: 60,
    },
    pakan: {
      jadwalJam: [7, 12, 17],
      tabelRasio: [
        [20, 0.05],
        [80, 0.035],
        [150, 0.03],
        [300, 0.022],
      ],
    },
    hargaJualPerKg: 32000, // (asumsi)
    respirasiGPerKgJam: 0.15, // (asumsi) konsumsi O2 g/kg biomassa/jam pada 28 °C
  },
  bandeng: {
    id: 'bandeng',
    nama: 'Bandeng',
    jenis: 'ikan',
    ikon: '🐠',
    utama: false,
    suhuOptimalTeks: '26–32 °C',
    ambang: {
      PH_MIN: 7.0,
      PH_MAX: 8.5,
      PH_KELUAR_MIN: 7.2,
      PH_KELUAR_MAX: 8.3,
      PH_TARGET_DEFAULT: 7.8,
      PH_TARGET_MIN: 7.4,
      PH_TARGET_MAX: 8.2,
      PH_TOLERANSI: 0.3,
      TDS_MAX: 600,
      RISIKO_LOCK: 0.7,
      RISIKO_KURANG: 0.4,
      SUHU_DINGIN: 24,
      DO_WASPADA: 3.5,
      DO_KRITIS: 2.5,
      DO_PULIH: 4.0,
      NH3_TOKSIK: 0.05,
      DEBOUNCE_EVAL: 2,
    },
    tebar: {
      padatPerM2: 15,
      docDefault: 45,
      siklusHari: 90,
      bobotMaksG: 300,
      kTumbuh: 0.05,
      docTengah: 60,
    },
    pakan: {
      jadwalJam: [7, 12, 17],
      tabelRasio: [
        [20, 0.05],
        [80, 0.035],
        [150, 0.03],
        [300, 0.022],
      ],
    },
    hargaJualPerKg: 30000, // (asumsi)
    respirasiGPerKgJam: 0.3, // (asumsi) konsumsi O2 g/kg biomassa/jam pada 28 °C
  },
};
export const DAFTAR_KOMODITAS = Object.values(KOMODITAS);
export const KOMODITAS_DEFAULT = 'vaname';
export const DURASI_BOOTING_DTK = 30; // jeda booting patokan saat ganti komoditas (keputusan integrasi)
// Penugasan awal komoditas per kolam (klaster terintegrasi udang & ikan)
export const KOMODITAS_PER_KOLAM = {
  klaster: ['vaname', 'vaname', 'vaname', 'nila_salin'],
  prototipe: ['vaname'],
};

export function ambilKomoditas(id) {
  return KOMODITAS[id] || KOMODITAS[KOMODITAS_DEFAULT];
}

// Bobot rata-rata (g) menurut Day of Culture
export function bobotMenurutDoc(profil, doc) {
  const t = profil.tebar;
  return t.bobotMaksG / (1 + Math.exp(-t.kTumbuh * (doc - t.docTengah)));
}

// Feeding rate (fraksi biomassa/hari) menurut bobot — interpolasi linear tabel
export function rasioPakanMenurutBobot(profil, bobotG) {
  const tb = profil.pakan.tabelRasio;
  if (bobotG <= tb[0][0]) return tb[0][1];
  for (let i = 1; i < tb.length; i++) {
    if (bobotG <= tb[i][0]) {
      const [b0, r0] = tb[i - 1];
      const [b1, r1] = tb[i];
      return r0 + ((r1 - r0) * (bobotG - b0)) / (b1 - b0);
    }
  }
  return tb[tb.length - 1][1];
}

// ---------- Status FSM (PRD §7) ----------
export const STATE = {
  NORMAL: 'NORMAL',
  AERATION_ALERT: 'AERATION_ALERT',
  CLEANING: 'CLEANING',
  PH_RECOVERY: 'PH_RECOVERY',
  SECURITY_ISOLATION: 'SECURITY_ISOLATION',
};
export const STATE_LIMBAH = {
  SIAGA: 'SIAGA',
  PENGENDAPAN: 'PENGENDAPAN',
  FILTRASI: 'FILTRASI',
  WASTE_ANTI_CLOGGING: 'WASTE_ANTI_CLOGGING',
  SLUDGE_HARVEST_READY: 'SLUDGE_HARVEST_READY',
};

// Metadata tampilan tiap state: label, nada warna (lihat tokens.css --st-*),
// dan teks layar 3,5–5" persis seperti matriks PRD §7.
export const INFO_STATE = {
  NORMAL: {
    label: 'NORMAL',
    nada: 'normal',
    warnaTeks: 'Hijau',
    layar: 'AIR SEHAT | DO & pH Aman | Porsi AI: {porsi}',
    pakan: 'DIIZINKAN: Servo membuka sesuai porsi rekomendasi AI.',
  },
  AERATION_ALERT: {
    label: 'AERATION ALERT',
    nada: 'aerasi',
    warnaTeks: 'Kuning/Oranye',
    layar: 'ALERT: DO Rendah / Cuaca Ekstrem — Aerasi Maksimal',
    pakan: 'TERBATAS (50%) / DITOLAK bila DO di bawah batas kritis.',
  },
  CLEANING: {
    label: 'CLEANING',
    nada: 'cleaning',
    warnaTeks: 'Merah',
    layar: 'LOCKOUT: Kuras Dasar ke Unit Pemisah Limbah',
    pakan: 'DITOLAK (LOCKED): Servo diam, buzzer alarm aktif, tombol dashboard nonaktif (< 200 ms).',
  },
  PH_RECOVERY: {
    label: 'PH RECOVERY',
    nada: 'ph',
    warnaTeks: 'Oranye',
    layar: 'LOCKOUT: Stabilisasi pH Aktif',
    pakan: 'DITOLAK (LOCKED): Servo diam, buzzer alarm aktif, tombol dashboard nonaktif.',
  },
  SECURITY_ISOLATION: {
    label: 'SECURITY ISOLATION',
    nada: 'keamanan',
    warnaTeks: 'Merah Berkedip',
    layar: 'SECURITY ALERT: Node Terisolasi — Cek Jaringan',
    pakan: 'DITOLAK dari jalur jarak jauh/jaringan; hanya kontrol fisik terverifikasi di gateway.',
    kedip: true,
  },
  WASTE_ANTI_CLOGGING: {
    label: 'ANTI-MAMPET',
    nada: 'limbah',
    warnaTeks: 'Biru',
    layar: 'LIMBAH: Siklus Anti-Mampet Aktif',
    pakan: 'Tidak memengaruhi interlock kolam secara langsung (independen di unit limbah).',
  },
  SLUDGE_HARVEST_READY: {
    label: 'SIAP PANEN',
    nada: 'panen',
    warnaTeks: 'Ungu',
    layar: 'NOTIF: Pupuk Padat Siap Dipanen',
    pakan: 'Tidak memengaruhi interlock kolam secara langsung (independen di unit limbah).',
  },
  SIAGA: { label: 'SIAGA', nada: 'netral', layar: 'LIMBAH: Siaga', pakan: '' },
  PENGENDAPAN: { label: 'PENGENDAPAN', nada: 'limbah', layar: 'LIMBAH: Pengendapan Gravitasi', pakan: '' },
  FILTRASI: { label: 'FILTRASI', nada: 'limbah', layar: 'LIMBAH: Filtrasi Fraksi Cair → Tangki POC', pakan: '' },
};

// ---------- Porsi pakan dinamis (PRD FR-04) ----------
export const PORSI = {
  PENUH: { kode: 'ALLOW_100%', faktor: 1, label: '100%' },
  KURANG: { kode: 'ALLOW_REDUCED_50%', faktor: 0.5, label: '50%' },
  KUNCI: { kode: 'LOCKOUT_0%', faktor: 0, label: '0%' },
};

// ---------- Aktuator kolam ----------
export const AKTUATOR = {
  DOSING_MAKS_DTK: 4, // (PRD) FR-03 maksimal 4 detik per siklus
  DOSING_TRIM_MAKS_DTK: 1.5, // (asumsi) trim semi-otomatis dalam rentang aman
  DOSING_TRIM_JEDA_DTK: 1800, // (asumsi) trim paling sering tiap 30 menit
  DOSING_GAIN_PH_PER_DTK: 0.05, // (asumsi) larutan pekat di titik injeksi arus aerasi
  HOMOGENISASI_DTK: 600, // (asumsi) tunggu 10 menit setelah dosing
  KURAS_TARGET_FRAKSI: 0.15, // (PRD) FR-19 batas aman 15–20% volume
  KURAS_MAKS_FRAKSI: 0.2,
  KURAS_PER_BUKAAN_DTK: 150, // (asumsi) master menutup drain ≤ 150 dtk per bukaan
  WATCHDOG_DRAIN_DTK: 180, // (PRD) §9: watchdog ESP32 maks 3 menit katup drain
  DEBIT_DRAIN_LPM: 90, // (asumsi) motorized ball valve ke corong; 180 dtk watchdog × 90 L/mnt = 270 L < corong 300 L
  DEBIT_INLET_LPM: 150, // (asumsi) solenoid inlet air bersih
  ENDAPKAN_DTK: 300, // (asumsi) jeda setelah isi ulang
  SERVO_G_PER_DTK: 50, // (asumsi) laju pelet auto-feeder MG996R
  TAKARAN_MANUAL_G: 150, // (asumsi) satu kali tekan Manual Feed
  INTERLOCK_MAKS_MS: 200, // (PRD) KPI respons Safety Interlock < 200 ms
  KURAS_PUTARAN_FRAKSI: 0.015, // (asumsi) satu putaran kuras dasar ±1,5% V0 (±380 L): lumpur terpusat di tengah kolam cekung, sedotan awal paling pekat
  KURAS_JEDA_PUTARAN_DTK: 45 * 60, // (asumsi) jeda antar putaran agar endapan terkumpul lagi di titik drain
  KURAS_PUTARAN_MAKS: 2, // (asumsi) maks putaran per kejadian 6 jam — dibatasi kapasitas tangki POC (IBC 1.000 L); batas keras tetap 15–20% V0 (FR-19)
  KURAS_RUANG_MIN_L: 120, // (asumsi) bukaan drain baru hanya bila ruang corong ≥ 120 L
  KEJADIAN_KURAS_RESET_DTK: 12 * 3600, // (asumsi) jatah putaran & batas 15–20% dihitung per kejadian 12 jam
  DOSING_ALK_MEQ_PER_DTK: 0.0042, // (asumsi) perubahan alkalinitas per detik pompa (kolam 25 m³)
  TAU_HOMOGEN_DTK: 150, // (asumsi) larutan dosing tercampur arus aerasi
  TOPUP_CM: 2, // (asumsi) isi ulang otomatis bila level turun > 2 cm (evaporasi)
  AERATOR_DAYA_W: { MATI: 0, NORMAL: 120, MAKS: 220 }, // (asumsi) pompa udara + batu aerator
};

// ---------- Fisika & biologi air (asumsi; boleh disetel mesin simulasi) ----------
export const FISIKA = {
  TAN_G_PER_KG_PAKAN: 30, // g TAN dari 1 kg pakan dicerna (protein ±35%)
  TAN_G_PER_KG_LUMPUR: 18, // g TAN dari 1 kg lumpur organik terurai
  K_SERAP_TAN_PER_JAM: 0.9, // penyerapan TAN oleh bioflok/nitrifikasi
  K_URAI_LUMPUR_PER_JAM: 0.04,
  FESES_PER_KG_PAKAN: 0.18, // kg lumpur dari tiap kg pakan termakan
  L_SEDOT_TENGAH: 250, // (asumsi) liter sedotan bottom drain yang mengangkat 63% endapan di titik tengah kolam cekung (FR-06)
  SISA_PAKAN_TENGAH_FRAKSI: 0.8, // (asumsi) pelet tak termakan menggelinding ke titik terendah kolam cekung
  KLA_PER_JAM: { MATI: 0.04, NORMAL: 0.55, MAKS: 1.1 }, // koefisien transfer O2 aerasi (pompa udara + batu aerator)
  // --- Sistem karbonat (pH dari DIC & alkalinitas, lihat kimia.js) ---
  ALK_AWAL_MEQ: 2.2, // alkalinitas awal air kolam (meq/L ≈ 100 mg/L CaCO3)
  RQ: 1.0, // rasio CO2 dilepas / O2 dikonsumsi
  RASIO_KCO2_KLA: 0.6, // gelembung batu aerator cepat jenuh CO2 (lebih larut dari O2) → pelepasan CO2 lebih lambat
  KLA_ANGIN_PER_MS: 0.015, // reaerasi permukaan oleh angin
  // --- Oksigen ---
  P_MAKS_MG_L_JAM: 1.5, // fotosintesis fitoplankton bersih pada cahaya penuh (alga = 1)
  R_BIOTA_G_O2_PER_KG_JAM: 0.45, // respirasi udang/ikan per kg biomassa
  R_KOLOM_MG_L_JAM: 0.35, // respirasi plankton + bakteri kolom air (alga = 1)
  O2_PER_KG_LUMPUR: 400, // g O2 per kg lumpur terurai
  O2_PER_KG_PAKAN_SISA: 500, // g O2 per kg sisa pakan terurai
  // --- Sisa pakan, TAN, lindi ---
  K_URAI_PAKAN_PER_JAM: 0.3, // sisa pelet di dasar terurai cepat
  RESIDU_PAKAN_KE_LUMPUR: 0.3, // fraksi sisa pakan yang menjadi lumpur stabil
  TAN_G_PER_KG_PAKAN_SISA: 50, // g TAN per kg sisa pakan terurai
  TAN_VMAKS_MG_L_JAM: 0.3, // kapasitas serap TAN (nitrifikasi + bioflok), Michaelis–Menten
  TAN_KS_MG_L: 0.5,
  LINDI_G_PER_KG_PAKAN_CERNA: 150, // padatan terlarut dari ekskresi
  LINDI_G_PER_KG_URAI: 500, // padatan terlarut dari dekomposisi
  K_LINDI_PER_JAM: 0.01, // mineralisasi/penyerapan zat terlarut organik
  TDS_PER_TAN: 5.6, // (asumsi) TAN hasil mineralisasi protein terlarut sebagai NH₄HCO₃: 79/14 ≈ 5,6 mg TDS per mg N
  // --- Suhu & air hujan ---
  TAU_SUHU_JAM: 6, // inersia termal kolam 0,8–0,9 m
  SURYA_C: 3.0, // pemanasan radiasi matahari penuh di atas suhu udara
  SUHU_OFFSET_C: 0.6, // selisih rata-rata air–udara (kolam terpal menyimpan panas)
  HUJAN_PENDINGIN_C_PER_JAM: 1.3, // pendinginan permukaan saat hujan deras (hujanEfektif = 1)
  HUJAN_CO2_MMOL_PER_MM: 0.0012, // pengadukan & CO2 terlarut dari hujan/limpasan (asam karbonat)
  HUJAN_ASAM_MEQ_PER_MM: 0.003, // keasaman air hujan + limpasan pematang
  EVAP_MM_HARI: 5,
  LUAP_FRAKSI: 1.05, // pipa luapan pada 105% volume normal
  // --- Alga ---
  ALGA_BLOOM: 2.6, // pengali biomassa fitoplankton saat ledakan alga
  BLOOM_JAM: 30,
  TAU_ALGA_NAIK_JAM: 3,
  TAU_ALGA_TURUN_JAM: 10,
  // --- Sebaran lumpur dasar kolam cekung (FR-06) ---
  TENGAH_TARGET_PERSEN: { MATI: 30, NORMAL: 72, MAKS: 82 },
  TAU_TENGAH_JAM: 4,
  // --- Makan & cerna ---
  K_MAKAN_PER_JAM: 4,
  K_TENGGELAM_PER_JAM: 0.9,
  KAPASITAS_PERUT_KALI_MAKAN: 1.3,
  K_CERNA_PER_JAM: 0.6,
  // --- Mortalitas (hazard per jam) ---
  MORTALITAS_ALAMI_SIKLUS: 0.05, // 5% per siklus 90 hari (asumsi) → hazard dasar
  H_NH3_PER_JAM: 0.0015, // × (NH3/NH3_TOKSIK − 1)
  H_DO_PER_JAM: 0.012, // × (DO_KRITIS − DO)/DO_KRITIS
  H_PH_PER_JAM: 0.002, // × |pH di luar rentang ± 0,3|
};

// ---------- Kembaran konvensional (pembanding tanpa sistem) — semua asumsi ----------
export const PEMBANDING = {
  LEBIH_PAKAN: 0.1, // kebiasaan menebar ±10% di atas tabel agar "aman"
  GANTI_AIR_FRAKSI: 0.1, // ganti air manual 10% per hari
  GANTI_AIR_JAM: 8,
};

// ---------- Siklus Sequential Reading ESP32 (PRD FR-02) — dtk per langkah (asumsi) ----------
export const SEQUENTIAL = [
  { id: 'tdsOn', label: 'Nyalakan VCC TDS (MOSFET ON)', dtk: 0.2 },
  { id: 'stabil', label: 'Stabilisasi probe TDS', dtk: 1.5 },
  { id: 'bacaTds', label: 'Baca TDS (ADS1115)', dtk: 0.5 },
  { id: 'tdsOff', label: 'Matikan VCC TDS total', dtk: 0.1 },
  { id: 'jeda', label: 'Jeda isolasi', dtk: 1.0 },
  { id: 'bacaPh', label: 'Baca pH (ADS1115 16-bit)', dtk: 0.6 },
  { id: 'bacaSuhu', label: 'Baca suhu DS18B20', dtk: 0.75 },
  { id: 'bacaLevelDo', label: 'Baca level JSN-SR04T & DO', dtk: 0.4 },
  { id: 'publish', label: 'Publish MQTT JSON (QoS 1)', dtk: 0.2 },
];

// Air sumber (tandon/inlet)
export const AIR_INLET = { tds: 180, ph: 7.6, suhu: 27, do: 6.5 };

// ---------- Unit pemisah limbah (PRD FR-19..21, Gambar 3) ----------
export const LIMBAH = {
  CORONG_KAPASITAS_L: 300, // (asumsi) wadah corong
  KERANJANG_KAPASITAS_KG: 12, // (asumsi) removable filter basket stainless
  DEBIT_NOMINAL_LPM: 45, // (asumsi) debit keluaran saringan bersih
  AMBANG_MAMPET_LPM: 12, // (asumsi) di bawah ini = debit turun drastis (FR-20 langkah 2)
  AMBANG_NOL_LPM: 1.0, // debit "mendekati nol" untuk Max Cycle Detection
  K_FLOW: 7.5, // (asumsi YF-S201) Q (L/menit) = F_pulsa / K_flow   (PRD §6)
  MAKS_SIKLUS: 3, // (PRD) 2–3 siklus pengadukan sebelum berhenti otomatis
  PENGENDAPAN_DTK: 60, // (asumsi) pengendapan gravitasi sebelum katup dibuka
  ADUK_DTK: 40, // (asumsi) durasi stirrer per siklus anti-mampet
  KATUP_GERAK_DTK: 6, // (asumsi) waktu buka/tutup motorized ball valve
  TANGKI_POC: [
    { id: 'ibc', nama: 'IBC Tank 1.000 L', kapasitasL: 1000 },
    { id: 'drum', nama: 'Drum HDPE 200 L', kapasitasL: 200 },
  ],
  TANGKI_POC_DEFAULT: 'ibc',
  FLOAT_PENUH_FRAKSI: 0.95, // float switch penuh
  HARGA_POC_PER_L: 1500, // (asumsi) harga bahan baku POC mentah B2B
  HARGA_PUPUK_PADAT_PER_KG: 2500, // (asumsi) pupuk padat siap pakai
};

// ---------- Jaringan & keamanan siber (PRD FR-08..12) ----------
export const JARINGAN = {
  SSID: 'TAMBAK-EDGE-AP',
  SUBNET: '192.168.50.0/24',
  IP_GATEWAY: '192.168.50.1',
  AMBANG_ANOMALI: 0.75, // skor Isolation Forest — ambang disarankan validasi ml/latih_anomali.mjs (0 isolasi palsu 48 jam)
  DEBOUNCE_JENDELA: 2, // jendela berturut-turut sebelum isolasi otomatis
  // Alamat publik contoh WAJIB dari blok dokumentasi RFC 5737
  IP_LUAR_CONTOH: ['203.0.113.45', '198.51.100.23', '192.0.2.77'],
  DECOY: [
    { port: 23, nama: 'Telnet', protokol: 'tcp' },
    { port: 8080, nama: 'HTTP Admin', protokol: 'tcp' },
    { port: 1884, nama: 'MQTT tanpa TLS', protokol: 'tcp' },
  ],
};

// ---------- Gateway lokal & mode Dual Online/Offline (PRD FR-13..15) ----------
export const GATEWAY = {
  LAYAR: [
    { id: '3.5', nama: 'TFT 3,5" (480×320)', w: 480, h: 320 },
    { id: '5', nama: 'TFT 5" (800×480)', w: 800, h: 480 },
  ],
  LAYAR_DEFAULT: '5',
  MPU_REBOOT_DTK: 360, // (asumsi) durasi skenario MPU hang/reboot
  MBPS_WAN: [8, 30], // (asumsi) kisaran kecepatan uplink saat online
};

// ---------- Interval kerja sistem (detik simulasi) ----------
export const INTERVAL = {
  LANGKAH_DTK: 5, // resolusi fisika
  EVAL_AI_DTK: 30, // ESP32 publish + evaluasi AI
  RIWAYAT_DTK: 60, // titik grafik tiap 1 menit
  RIWAYAT_MAKS: 4320, // 3 hari
  HEARTBEAT_TIMEOUT_DTK: 60,
  SINKRON_CLOUD_DTK: 60,
  JENDELA_KEAMANAN_DTK: 5,
  PRAKIRAAN_DTK: 600,
};

// Waktu mulai simulasi: Hari 1 pukul 06.00
export const T_MULAI = 6 * 3600;

// ---------- Notifikasi terpadu (PRD FR-18) ----------
export const KATEGORI_NOTIF = {
  air: { id: 'air', label: 'Kualitas Air' },
  pakan: { id: 'pakan', label: 'Pakan & Interlock' },
  koneksi: { id: 'koneksi', label: 'Koneksi Gateway' },
  keamanan: { id: 'keamanan', label: 'Keamanan Siber' },
  perangkat: { id: 'perangkat', label: 'Kerusakan Perangkat' },
  limbah: { id: 'limbah', label: 'Limbah & Panen' },
  cuaca: { id: 'cuaca', label: 'Cuaca' },
  sistem: { id: 'sistem', label: 'Sistem' },
};
export const LEVEL_NOTIF = ['info', 'aman', 'peringatan', 'kritis'];

// ---------- Kecepatan simulasi (dipakai App) ----------
export const KECEPATAN = [
  { v: 1, label: '1×' },
  { v: 10, label: '10×' },
  { v: 60, label: '1 mnt/dtk' },
  { v: 600, label: '10 mnt/dtk' },
  { v: 3600, label: '1 jam/dtk' },
];
export const KECEPATAN_DEFAULT = 60;

// ---------- Daftar skenario uji (dipakai engine.skenario, UI, chatbot, Demo Juri) ----------
// target: 'kolam' = butuh idKolam · 'global' = seluruh klaster · 'perangkat' = id perangkat opsional
// modul: siapa yang mengeksekusi (engine meneruskan ke modulnya)
export const DAFTAR_SKENARIO = [
  // Air & biologi (engine)
  { id: 'pakanBerlebih', label: 'Overfeeding manual', kategori: 'air', target: 'kolam', modul: 'engine', ringkas: 'Operator menebar pakan berlebih → sisa pakan jadi lumpur, TAN/TDS naik → CLEANING.' },
  { id: 'bloomAlga', label: 'Ledakan alga', kategori: 'air', target: 'kolam', modul: 'engine', ringkas: 'pH siang melonjak > ambang → PH_RECOVERY (pH-Down), fraksi NH₃ bebas naik.' },
  { id: 'aeratorMati', label: 'Pompa udara mati', kategori: 'air', target: 'kolam', modul: 'engine', ringkas: 'Aerator gagal → DO turun → AERATION_ALERT, pakan dikunci bila DO kritis (toggle).' },
  { id: 'sequentialOff', label: 'Matikan Sequential Reading', kategori: 'perangkat', target: 'global', modul: 'engine', ringkas: 'Probe TDS & pH aktif bersamaan → ground loop → pembacaan pH melenceng (toggle).' },
  { id: 'sensorNull', label: 'Sensor pH null', kategori: 'perangkat', target: 'kolam', modul: 'engine', ringkas: 'Sensor pH mengirim null → fault detection, AI mode aman sensor (toggle).' },
  { id: 'sensorEkstrem', label: 'Sensor TDS ekstrem', kategori: 'perangkat', target: 'kolam', modul: 'engine', ringkas: 'TDS terbaca di luar rentang fisik → fault detection (toggle).' },
  { id: 'biofouling', label: 'Probe pH berlumut', kategori: 'perangkat', target: 'kolam', modul: 'engine', ringkas: 'Sinyal pH datar & drift pelan → deteksi data datar → saran Guided Calibration.' },
  { id: 'nodeOffline', label: 'Node ESP32 offline (LWT)', kategori: 'perangkat', target: 'kolam', modul: 'engine', ringkas: 'LWT diterima → pakan kolam terkunci failsafe lokal (toggle).' },
  { id: 'mpuHang', label: 'MPU Linux hang saat kuras', kategori: 'sistem', target: 'kolam', modul: 'engine', ringkas: 'Watchdog ESP32 menutup drain ≤ 3 menit, STM32 memegang kunci pakan.' },
  { id: 'internetPutus', label: 'Internet putus', kategori: 'koneksi', target: 'global', modul: 'engine', ringkas: 'Mode Offline: fungsi esensial tetap jalan, data mengantre untuk sinkron cloud (toggle).' },
  // Cuaca
  { id: 'hujanDeras', label: 'Hujan deras (±90 mnt lagi)', kategori: 'cuaca', target: 'global', modul: 'cuaca', ringkas: 'AI Prakiraan Cuaca memberi peringatan dini → aerasi maksimal & porsi 50% sebelum hujan.' },
  { id: 'mendungPanjang', label: 'Mendung ekstrem berkepanjangan', kategori: 'cuaca', target: 'global', modul: 'cuaca', ringkas: 'Fotosintesis turun → DO siang rendah → AERATION_ALERT.' },
  { id: 'cuacaCerah', label: 'Pulihkan cuaca cerah', kategori: 'cuaca', target: 'global', modul: 'cuaca', ringkas: 'Kembalikan pola cuaca cerah normal.' },
  // Unit limbah
  { id: 'mampetParah', label: 'Saringan mampet parah', kategori: 'limbah', target: 'global', modul: 'limbah', ringkas: 'Endapan halus menutup pori saringan → siklus anti-mampet closed-loop.' },
  { id: 'tangkiPocPenuh', label: 'Tangki POC hampir penuh', kategori: 'limbah', target: 'global', modul: 'limbah', ringkas: 'Float switch penuh → kuras kolam ditunda (kunci pakan tetap aktif) + notifikasi pengosongan.' },
  // Keamanan siber
  { id: 'portScan', label: 'Pemindaian port', kategori: 'keamanan', target: 'global', modul: 'keamanan', ringkas: 'Perangkat asing memindai port LAN → menyentuh decoy → diisolasi.' },
  { id: 'perangkatAsing', label: 'Perangkat asing (MAC kloning)', kategori: 'keamanan', target: 'kolam', modul: 'keamanan', ringkas: 'Perangkat meniru MAC node kolam tetapi Device DNA tidak cocok → diblokir.' },
  { id: 'injeksiMqtt', label: 'Injeksi perintah MQTT', kategori: 'keamanan', target: 'kolam', modul: 'keamanan', ringkas: 'Node terkompromi publish ke topik cmd kolam lain (pelanggaran ACL) → SECURITY_ISOLATION.' },
  { id: 'banjirDos', label: 'Banjir paket (DoS)', kategori: 'keamanan', target: 'kolam', modul: 'keamanan', ringkas: 'Lonjakan paket abnormal ke broker → aturan laju paket + skor anomali AI → rate-limit dan isolasi otomatis.' },
  { id: 'eksfiltrasi', label: 'Kebocoran data ke IP publik', kategori: 'keamanan', target: 'kolam', modul: 'keamanan', ringkas: 'Node mencoba kirim data ke IP publik → diblokir egress (0 eksposur publik) → isolasi.' },
  { id: 'bruteForceDecoy', label: 'Brute-force ke decoy Telnet', kategori: 'keamanan', target: 'global', modul: 'keamanan', ringkas: 'Upaya login berulang ke layanan umpan → kredensial & IP penyerang tercatat.' },
  { id: 'firmwareTidakSah', label: 'Firmware tidak sah (OTA)', kategori: 'keamanan', target: 'kolam', modul: 'keamanan', ringkas: 'Hash firmware berubah tanpa izin → Device DNA tidak cocok → isolasi.' },
];
