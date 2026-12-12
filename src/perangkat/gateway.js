// =============================================================
// gateway.js — Spesifikasi Master Smart Security Gateway Arduino UNO Q 4GB
// & metadata integrasi ESP32 Node + Unit Limbah ↔ UNO Q ↔ Cloud Digital Twin
// Selaras 100% dengan PRD KLIKSTART 4.0 (BOM 8.1, §4, FR-08..FR-18).
// =============================================================
import { PALET, STATUS } from '../ui/warna.js';

export const UNO_Q_URL = 'https://store-usa.arduino.cc/products/uno-q-4gb';

export const SPEK_UNO_Q = [
  { label: 'MPU (Linux Debian)', nilai: 'Qualcomm Dragonwing™ QRB2210 · Quad-Core Cortex-A53 @ 2.0 GHz + Adreno 702 GPU' },
  { label: 'MCU (Real-Time)', nilai: 'STMicroelectronics STM32U585 · Arm Cortex-M33 @ 160 MHz · 2 MB Flash · 786 KB SRAM (Zephyr OS)' },
  { label: 'Memori & Penyimpanan', nilai: '4 GB LPDDR4X RAM + 32 GB eMMC onboard (database SQLite + model AI lokal)' },
  { label: 'Jaringan & Keamanan', nilai: 'Wi-Fi 5 AP Privat (192.168.50.0/24) · Mosquitto MQTT + Smart Security Gateway (0 IP publik)' },
  { label: 'IPC Dual-Brain', nilai: 'Arduino Router Bridge (daemon arduino-router · MessagePack-RPC · Bridge.call / Bridge.provide)' },
  { label: 'Antarmuka Lokal (FR-13)', nilai: 'Layar LCD/TFT 3,5–5 Inci (upgrade OLED 1,3") + 8×13 Blue LED Matrix + 4 LED FR-15 + Buzzer + Tombol D4' },
  { label: 'Header & Level Logika', nilai: 'Form-factor Arduino UNO (D0–D13, A0–A5, I2C D20/D21) · 3.3V Logic ONLY (tidak toleran 5V!)' },
  { label: 'Daya & Cloud Bridge', nilai: 'USB-C 5V/3A PD · Mode Dual Online/Offline ke Vercel/Railway (custom domain .my.id)' },
];

export const GRUP_GW = [
  { id: 'esp32', judul: 'Node ESP32 & Limbah', warna: PALET.toska },
  { id: 'link', judul: 'Link Privat & Security', warna: PALET.teal },
  { id: 'unoq', judul: 'Arduino UNO Q 4GB', warna: PALET.biru },
  { id: 'periferal', judul: 'TFT 3,5–5", LED & Cloud', warna: PALET.hijau },
];

export const MODUL_GW = {
  esp32_link: {
    grup: 'esp32',
    nama: 'ESP32 DevKit V1 (Node Kolam & Limbah)',
    peran: 'Edge Node Kolam 1–4 + Unit Pemisah Limbah · Subnet Privat',
    bus: 'Wi-Fi STA → AP UNO Q (192.168.50.0/24, MQTT 1883) · Opsional UART2 GPIO16/17',
    fungsi: 'Membaca sensor pH, TDS (MOSFET Sequential Reading), DS18B20, JSN-SR04T, dan DO via ADS1115 16-bit. Mengendalikan servo feeder, aerator, katup drain ke corong limbah, inlet, dan pompa dosing dengan watchdog drain 180 dtk.',
    nilai: (fw) => `loop #${fw.loopKe} · ${fw.state}`,
    kamera: 'esp32',
  },
  link_wifi_mqtt: {
    grup: 'link',
    nama: 'Wi-Fi Local AP + MQTT QoS 1 + Security Proxy',
    peran: 'Jalur Produksi Multi-Kolam (0 Eksposur IP Publik)',
    bus: '192.168.50.1:1883 · JSON QoS 1 + LWT · Device DNA & ACL Broker',
    fungsi: 'Seluruh node berada di jaringan lokal privat di belakang Smart Security Gateway. Jika Isolation Forest atau Decoy mendeteksi anomali, izin komunikasi node dikarantina otomatis (FR-08..FR-10).',
    nilai: (fw) => (fw.mpuHang ? 'TERHENTI (MPU hang)' : fw.terisolasi ? 'NODE DIKARANTINA' : `RX ${fw.mqttRx} · TX ${fw.mqttTx} pkt`),
    kamera: 'link',
  },
  link_uart_backup: {
    grup: 'link',
    nama: 'Kabel UART Serial1 3.3V (Bench-Test)',
    peran: 'Jalur Debug / Pengujian Meja Langsung',
    bus: 'ESP32 GPIO17 (TX2) → UNO Q D0 (RX) · GPIO16 (RX2) ← D1 (TX) · GND',
    fungsi: 'Opsi kabel langsung untuk pengujian meja tanpa Wi-Fi. Sama-sama berlevel logika 3.3V TTL tanpa perlu level shifter (jangan pernah hubungkan 5V ke header UNO Q).',
    nilai: (fw) => `115200 baud · 3.3V (${fw.integrasiMode === 'uart' ? 'AKTIF' : 'SIAGA'})`,
    kamera: 'link',
  },
  unoq_mpu: {
    grup: 'unoq',
    nama: 'Qualcomm Dragonwing™ QRB2210 (MPU)',
    peran: 'Edge AI + Smart Security Gateway · Debian Linux 4GB',
    bus: '4× Cortex-A53 @ 2.0 GHz · 4 GB LPDDR4X · 32 GB eMMC',
    fungsi: 'Menjalankan Mosquitto MQTT Broker, model AI GBDT/XGBoost (estimasi NH₃), Modul Keamanan Siber (Device DNA, traffic monitor, Isolation Forest, isolasi otomatis, decoy, Fault Detection), SQLite offline buffer, dan FastAPI.',
    nilai: (fw) => (fw.mpuHang ? 'HANG / REBOOT!' : 'Linux OK · Edge AI & Cyber aktif'),
    kamera: 'unoq',
  },
  unoq_bridge: {
    grup: 'unoq',
    nama: 'Arduino Router Bridge (Internal Bus)',
    peran: 'Jembatan Dual-Brain MPU ↔ MCU',
    bus: 'Daemon arduino-router · MessagePack-RPC (Bridge.call / Bridge.provide)',
    fungsi: 'Menyinkronkan keputusan AI, status keamanan, status koneksi Online/Offline, 4 LED FR-15, dan tampilan layar TFT ke MCU STM32U585 tanpa lag OS Linux.',
    nilai: (fw) => (fw.mpuHang ? 'TIMEOUT (failsafe STM32)' : `${fw.rpcCount}× RPC call`),
    kamera: 'bridge',
  },
  unoq_mcu: {
    grup: 'unoq',
    nama: 'STMicroelectronics STM32U585 (MCU)',
    peran: 'Real-Time Safety Controller · Zephyr OS 160 MHz',
    bus: 'Arm Cortex-M33 · 2 MB Flash · 786 KB SRAM · 3.3V I/O',
    fungsi: 'Menangani Hard Safety Interlock fisik (< 200 ms), tombol Manual Feed D4, buzzer 1200 Hz D5, 4 LED indikator FR-15 (D6–D9), 8×13 Matrix, dan Layar TFT 3,5–5" secara deterministik meski Linux reboot.',
    nilai: (fw) => (fw.mpuHang ? 'FAILSAFE AKTIF · LOCKED' : `Zephyr OK · ${fw.feedLocked ? 'LOCKED' : 'READY'}`),
    kamera: 'bridge',
  },
  unoq_wifi: {
    grup: 'unoq',
    nama: 'Modul Wi-Fi 5 & Uplink WAN (WCBN3536A)',
    peran: 'Local AP (LAN) + Dual Online/Offline Bridge (WAN)',
    bus: '802.11ac Dual-Band · LAN 192.168.50.0/24 · WAN HTTPS/WSS',
    fungsi: 'Melayani jaringan lokal privat node ESP32 sekaligus sinkronisasi aman ke Cloud Web Digital Twin (Vercel/Railway). Jika internet putus, antrean SQLite menjaga 100% operasi lokal tetap hidup.',
    nilai: (fw) => (fw.mpuHang ? 'Rebooting…' : fw.internetOnline ? `Online · ${fw.mbpsWan.toFixed(1)} Mbps` : `Offline · ${fw.cloudAntrean} antre`),
    kamera: 'unoq',
  },
  unoq_led_matrix: {
    grup: 'unoq',
    nama: '8×13 Blue LED Matrix Onboard',
    peran: 'Status Visual Instan di Papan UNO Q',
    bus: 'Dikendalikan langsung oleh STM32U585',
    fungsi: 'Menampilkan ikon status klaster langsung di PCB UNO Q: OK (Normal), AER (Aerasi), CLN (Cleaning), pH (Recovery), SEC (Security Alert), atau X (MPU Hang).',
    nilai: (fw) => (fw.mpuHang ? 'Pola: X (MPU HANG)' : `Pola: ${fw.state}`),
    kamera: 'unoq',
  },
  unoq_usbc: {
    grup: 'unoq',
    nama: 'USB-C 5V/3A PD & VIN 7–24V',
    peran: 'Catu Daya Utama Gateway (BOM 8.1)',
    bus: 'Adaptor USB-C 5V 3A · DisplayPort Alt-Mode',
    fungsi: 'Menyuplai daya stabil bagi dual-processor QRB2210 + STM32U585 serta mendukung tampilan lokal adaptif.',
    nilai: () => '5,0 V / 3 A PD · 3,3 V Logic',
    kamera: 'unoq',
  },
  gw_tft_display: {
    grup: 'periferal',
    nama: 'Layar LCD/TFT 3,5–5 Inci (FR-13..FR-15)',
    peran: 'Antarmuka Lokal Gateway (Upgrade dari OLED 1,3")',
    bus: 'SPI / MIPI / DP Lokal · UI Adaptif 480×320 / 800×480',
    fungsi: 'Menampilkan status multi-kolam, badge FSM PRD §7, status tangki limbah & pupuk padat, peringatan keamanan, status Online/Offline, dan kecepatan jaringan (Mbps) secara jelas di lapangan.',
    nilai: (fw) => `${fw.layarId.replace('.', ',')}" · ${fw.internetOnline ? `${fw.mbpsWan.toFixed(1)} Mbps` : 'OFFLINE'}`,
    kamera: 'periferal',
  },
  gw_btn_feed: {
    grup: 'periferal',
    nama: 'Tombol Fisik Manual Feed (D4 STM32)',
    peran: 'Kontrol Manual & Uji Hard Safety Interlock (< 200 ms)',
    bus: 'Header UNO D4 (3.3V INPUT_PULLUP) + GND',
    fungsi: 'Dipindahkan ke Master Gateway sesuai BOM 8.1. Jika air kritis, MPU hang, atau node terkunci, STM32 menolak instan (< 200 ms) + membunyikan buzzer sebelum perintah keluar ke servo.',
    nilai: (fw) => (fw.tombolTertekan ? 'LOW · ditekan' : fw.feedLocked || fw.mpuHang ? 'DIKUNCI STM32' : 'SIAP'),
    kamera: 'periferal',
  },
  gw_buzzer: {
    grup: 'periferal',
    nama: 'Buzzer Alarm Interlock (D5 STM32)',
    peran: 'Peringatan Penolakan Pakan & Insiden (1200 Hz)',
    bus: 'Header UNO D5 (3.3V PWM) + GND',
    fungsi: 'Berbunyi 1200 Hz (300 ms) setiap kali tombol Manual Feed ditekan pada kondisi terkunci atau saat peringatan kritis aktif.',
    nilai: (fw) => (fw.buzzer ? 'BUNYI 1200 Hz' : 'diam'),
    kamera: 'periferal',
  },
  gw_led_status: {
    grup: 'periferal',
    nama: '4 LED Indikator Status FR-15 (D6–D9)',
    peran: 'Normal · Warning · Lockout · Security Alert',
    bus: 'D6 Hijau · D7 Kuning · D8 Merah · D9 Merah Berkedip (3.3V + R 220 Ω)',
    fungsi: 'Memberi tanda status ekosistem secara cepat dari kejauhan: Normal (hijau), Warning/Aerasi (kuning), Lockout pakan (merah), dan Security Alert (merah berkedip).',
    nilai: (fw) => (fw.ledGw.security ? 'SECURITY ALERT!' : fw.ledGw.lockout ? 'LOCKOUT ON' : fw.ledGw.warning ? 'WARNING ON' : 'NORMAL ON'),
    kamera: 'periferal',
  },
  gw_cloud_twin: {
    grup: 'periferal',
    nama: 'Web Digital Twin Gratis & HP/Tablet Lokal',
    peran: 'Tanpa Langganan Cloud (Rp0/bln) · Dual Online/Offline',
    bus: 'LAN WebSocket Lokal (Utama di UNO Q) · Mirror Web Gratis Opsional (Vercel/Railway)',
    fungsi: 'Seluruh AI, MQTT, SQLite, dan kontrol berjalan 100% lokal di Arduino UNO Q 4GB tanpa biaya langganan cloud/API. Hosting web gratis (tier gratis Rp0/bln) opsional hanya untuk mirror pantauan jarak jauh saat internet aktif.',
    nilai: (fw) => (fw.mpuHang ? 'Menunggu MPU…' : fw.internetOnline ? 'Mirror Gratis · Rp0/bln' : `100% Lokal UNO Q (${fw.cloudAntrean} antre)`),
    kamera: 'overview',
  },
};

export const ALUR_INTEGRASI = [
  {
    no: 1,
    judul: 'Akuisisi Sensor 16-bit & Sequential Reading (ESP32)',
    jalur: 'BOM 8.2 · ADS1115 I²C (0x48) + MOSFET GPIO25',
    isi: 'GPIO25 menyalakan TDS 150 ms → baca ADS1115 A1 → matikan total + jeda 100 ms → baca pH (A0), DO (A2), DS18B20 (GPIO4), dan JSN-SR04T (GPIO5/18).',
  },
  {
    no: 2,
    judul: 'Transmisi Lokal Privat + Security Proxy (0 IP Publik)',
    jalur: 'Wi-Fi Local AP (192.168.50.0/24) · MQTT QoS 1 + LWT',
    isi: 'Node mengirim JSON ke tambak/kolam{n}/sensor di broker Mosquitto lokal. Device DNA, Isolation Forest, dan Decoy memeriksa tiap paket sebelum diteruskan.',
  },
  {
    no: 3,
    judul: 'Edge AI Kualitas Air, FSM & Unit Limbah di MPU Linux',
    jalur: 'Qualcomm Dragonwing™ QRB2210 (Debian Linux 4 GB)',
    isi: 'Menjalankan model GBDT risiko NH₃ (7 fitur), FSM 6 status PRD §7, Fault Detection (FR-12), koordinasi corong limbah anti-mampet, dan antrean SQLite.',
  },
  {
    no: 4,
    judul: 'Sinkronisasi Dual-Brain via Arduino Router Bridge',
    jalur: 'Internal Bus · MessagePack-RPC (MPU ↔ STM32U585)',
    isi: 'MPU memanggil set_feed_lock, set_status_leds, update_tft_display, dan set_network_status ke STM32U585 tanpa risiko lag dari OS Linux.',
  },
  {
    no: 5,
    judul: 'Hard Safety Interlock, TFT 3,5–5" & Dual Online/Offline',
    jalur: 'STM32U585 (D4–D9, TFT, Matrix 8×13) + Cloud Bridge',
    isi: 'Tombol D4 diuji < 200 ms langsung oleh STM32 (tetap mengunci saat MPU hang). Saat daring, data tersinkron ke Vercel/Railway; saat luring, 100% fungsi lokal tetap jalan.',
  },
];

export const TOPIK_MQTT_GW = [
  { topik: 'tambak/kolam{n}/sensor', arah: 'ESP32 → UNO Q', qos: 'QoS 1', isi: 'pH, TDS komp., suhu, DO, level_cm via ADS1115' },
  { topik: 'tambak/kolam{n}/cmd', arah: 'UNO Q → ESP32', qos: 'QoS 1', isi: 'state, feed_lock, porsi, aerator, drain, inlet, dosing' },
  { topik: 'tambak/kolam{n}/event', arah: 'Dua arah', qos: 'QoS 1', isi: 'MANUAL_FEED_DITOLAK, WATCHDOG_DRAIN, FAULT_SENSOR' },
  { topik: 'tambak/kolam{n}/status', arah: 'Broker (LWT)', qos: 'Retain', isi: 'online / offline otomatis saat node terputus' },
  { topik: 'tambak/limbah/sensor', arah: 'Unit Limbah → GW', qos: 'QoS 1', isi: 'debit waterflow, siklus anti-mampet, float POC, siap panen' },
  { topik: 'tambak/keamanan/insiden', arah: 'Security GW', qos: 'QoS 1', isi: 'Device DNA, skor Isolation Forest, isolasi VLAN, decoy' },
  { topik: 'tambak/sistem/gateway', arah: 'Gateway → Cloud', qos: 'Retain', isi: 'Status Online/Offline, Mbps WAN, antrean SQLite' },
];

export const RPC_BRIDGE_LIST = [
  { method: 'set_feed_lock(lock, state, portion)', arah: 'MPU → STM32', jenis: 'Bridge.call()', fungsi: 'Sinkronisasi kunci pakan keras & 8×13 Matrix' },
  { method: 'set_status_leds(norm, warn, lock, sec)', arah: 'MPU → STM32', jenis: 'Bridge.call()', fungsi: 'Kendalikan 4 LED indikator PRD FR-15 (D6–D9)' },
  { method: 'update_tft_display(node, ph, tds, t, do, st)', arah: 'MPU → STM32', jenis: 'Bridge.notify()', fungsi: 'Perbarui layar lokal TFT 3,5–5" adaptif' },
  { method: 'set_network_status(online, mbps)', arah: 'MPU → STM32', jenis: 'Bridge.notify()', fungsi: 'Tampilkan indikator Online/Offline & Mbps (FR-14/15)' },
  { method: 'manual_feed_rejected / request', arah: 'STM32 → MPU', jenis: 'Bridge.notify()', fungsi: 'Laporkan penekanan tombol fisik D4 (< 200 ms)' },
];

export const PINOUT_UNO_Q = [
  { pin: 'TFT 3,5–5"', domain: 'STM32 · 3.3V', ke: 'LCD/TFT Lokal', fungsi: 'UI adaptif multi-kolam, badge FSM, Online/Offline & Mbps' },
  { pin: 'D4', domain: 'STM32 · 3.3V', ke: 'Tombol Manual Feed', fungsi: 'INPUT_PULLUP · Hard Safety Interlock fisik (< 200 ms)' },
  { pin: 'D5', domain: 'STM32 · 3.3V', ke: 'Buzzer Alarm', fungsi: 'PWM tone 1200 Hz (300 ms) saat penolakan / alert' },
  { pin: 'D6–D9', domain: 'STM32 · 3.3V', ke: '4 LED Status FR-15', fungsi: 'Normal (D6), Warning (D7), Lockout (D8), Security (D9)' },
  { pin: 'D0 / D1', domain: 'STM32 · 3.3V', ke: 'ESP32 GPIO17 / 16', fungsi: 'Serial1 UART opsional bench-test (3.3V TTL)' },
  { pin: '8×13 Matrix', domain: 'STM32 Onboard', ke: 'LED Matrix Biru', fungsi: 'Status visual instan OK / AER / CLN / pH / SEC / HANG' },
  { pin: 'WCBN3536A', domain: 'MPU QRB2210', ke: 'Wi-Fi 5 AP + WAN', fungsi: 'AP lokal privat + Cloud Bridge Vercel/Railway' },
  { pin: 'USB-C 5V/3A', domain: 'Power PD', ke: 'Adaptor 5V 3A', fungsi: 'Catu daya utama Master Gateway (BOM 8.1)' },
  { pin: 'Bridge IPC', domain: 'Internal Bus', ke: 'QRB2210 ↔ STM32', fungsi: 'Daemon arduino-router (MessagePack-RPC)' },
];

export const WARNA_LED_GW = {
  normal: STATUS.normal.solid,
  warning: STATUS.aerasi.solid,
  lockout: STATUS.cleaning.solid,
  security: STATUS.keamanan.solid,
};

export function daftarModulGwPerGrup() {
  return GRUP_GW.map((g) => ({
    ...g,
    item: Object.entries(MODUL_GW)
      .filter(([, info]) => info.grup === g.id)
      .map(([id]) => id),
  }));
}
