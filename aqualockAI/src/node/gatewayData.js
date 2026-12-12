// =============================================================
// gatewayData.js — Spesifikasi resmi Arduino UNO Q 4GB & metadata
// integrasi Master Gateway ↔ Sensor Node ESP32 (AQUA-LOCK AI)
// Referensi: https://store-usa.arduino.cc/products/uno-q-4gb
// =============================================================

export const UNO_Q_URL = 'https://store-usa.arduino.cc/products/uno-q-4gb';

export const SPEK_UNO_Q = [
  { label: 'MPU (Linux Debian)', nilai: 'Qualcomm Dragonwing™ QRB2210 · Quad-Core Cortex-A53 @ 2.0 GHz + Adreno 702 GPU' },
  { label: 'MCU (Real-Time)', nilai: 'STMicroelectronics STM32U585 · Arm Cortex-M33 @ 160 MHz · 2 MB Flash · 786 KB SRAM (Zephyr OS)' },
  { label: 'Memori & Penyimpanan', nilai: '4 GB LPDDR4X RAM + 32 GB eMMC onboard (tanpa microSD)' },
  { label: 'Konektivitas Nirkabel', nilai: 'Modul WCBN3536A (Qualcomm WCN3980) · Dual-band Wi-Fi 5 (2.4/5 GHz) & Bluetooth 5.1' },
  { label: 'IPC Dual-Brain', nilai: 'Arduino Router Bridge (daemon arduino-router · MessagePack-RPC · Bridge.call / Bridge.provide)' },
  { label: 'UI Onboard', nilai: '8×13 Blue LED Matrix (STM32) + 4× RGB LED (2 MPU + 2 STM32)' },
  { label: 'Header & Level Logika', nilai: 'Form-factor Arduino UNO (D0–D13, A0–A5, I2C D20/D21) · 3.3V Logic ONLY (tidak toleran 5V!)' },
  { label: 'Ekspansi & Daya', nilai: 'Qwiic 3.3V (I2C4) · USB-C 5V/3A PD + DisplayPort Alt-Mode · VIN 7–24V DC · JSPI · JCTL · JMISC/JMEDIA' },
];

export const GRUP_GW = [
  { id: 'esp32', judul: 'Node ESP32 (Kolam)', warna: '#00969B' },
  { id: 'link', judul: 'Link Integrasi', warna: '#22d3ee' },
  { id: 'unoq', judul: 'Arduino UNO Q 4GB', warna: '#0E75BB' },
  { id: 'periferal', judul: 'Periferal STM32', warna: '#EF4444' },
];

export const MODUL_GW = {
  esp32_link: {
    grup: 'esp32',
    nama: 'ESP32 DevKitC V4 (Sensor Node)',
    peran: 'Edge Node Kolam 1–4 · Wi-Fi 2.4 GHz',
    bus: 'Wi-Fi STA → AP UNO Q (MQTT 1883) · Opsional UART2 GPIO16/17 (3.3V)',
    fungsi: 'Membaca pH, TDS (MOSFET Sequential Reading), suhu, dan HC-SR04 secara lokal lalu mem-publish JSON ke broker Mosquitto di UNO Q tiap 30 dtk. Menyimpan failsafe feed_lock & watchdog drain 180 dtk secara mandiri.',
    nilai: (fw) => `loop #${fw.loopKe} · ${fw.state}`,
    kamera: 'esp32',
  },
  link_wifi_mqtt: {
    grup: 'link',
    nama: 'Link Wi-Fi AP Lokal + MQTT QoS 1',
    peran: 'Jalur Integrasi Utama (Multi-Kolam)',
    bus: 'Wi-Fi 5 AP (AQUA-LOCK-AP) · TCP 1883 · JSON · QoS 1 + LWT',
    fungsi: 'Menghubungkan 1–4 ESP32 Node ke Master Gateway tanpa internet (Rp0 biaya cloud). Uplink membawa data sensor & event; downlink membawa state FSM, feed_lock, porsi pakan, dan perintah aktuator.',
    nilai: (fw) => (fw.mpuHang ? 'TERHENTI (MPU hang)' : `RX ${fw.mqttRx} · TX ${fw.mqttTx} pkt`),
    kamera: 'link',
  },
  link_uart_backup: {
    grup: 'link',
    nama: 'Kabel UART Serial1 3.3V (Opsional)',
    peran: 'Jalur Bench-Test / Debug Langsung',
    bus: 'ESP32 GPIO17 (TX2) → UNO Q D0 (RX) · GPIO16 (RX2) ← D1 (TX) · GND',
    fungsi: 'Opsi kabel langsung untuk pengujian meja / bypass Wi-Fi. Karena ESP32 dan header STM32 UNO Q sama-sama berlevel logika 3.3V, keduanya tersambung langsung tanpa logic level shifter (JANGAN hubungkan 5V ke pin I/O UNO Q).',
    nilai: (fw) => `115200 baud · 3.3V TTL (${fw.integrasiMode === 'uart' ? 'AKTIF' : 'SIAGA'})`,
    kamera: 'link',
  },
  unoq_mpu: {
    grup: 'unoq',
    nama: 'Qualcomm Dragonwing™ QRB2210 (MPU)',
    peran: 'Otak AI & Broker · Debian Linux',
    bus: '4× Cortex-A53 @ 2.0 GHz · 4 GB LPDDR4X · 32 GB eMMC',
    fungsi: 'Menjalankan Debian Linux & Arduino App Lab: Mosquitto MQTT broker lokal, model XGBoost (ml/model_aqualock.json) untuk estimasi risiko NH3, database SQLite, FastAPI + WebSocket dashboard, serta daemon arduino-router.',
    nilai: (fw) => (fw.mpuHang ? 'HANG / REBOOT!' : 'Linux OK · XGBoost aktif'),
    kamera: 'unoq',
  },
  unoq_bridge: {
    grup: 'unoq',
    nama: 'Arduino Router Bridge (Internal IPC)',
    peran: 'Jembatan Dual-Brain MPU ↔ MCU',
    bus: 'Daemon arduino-router · MessagePack-RPC (Bridge.call / Bridge.provide)',
    fungsi: 'Menghubungkan script Python di MPU Linux ke sketch C++ di STM32U585 tanpa parsing serial manual. Python memanggil bridge.call("set_feed_lock", ...) dan bridge.notify("update_oled", ...) secara sinkron/asinkron.',
    nilai: (fw) => (fw.mpuHang ? 'TIMEOUT (failsafe STM32)' : `${fw.rpcCount}× RPC call`),
    kamera: 'bridge',
  },
  unoq_mcu: {
    grup: 'unoq',
    nama: 'STMicroelectronics STM32U585 (MCU)',
    peran: 'Otak Real-Time · Arduino Core on Zephyr OS',
    bus: 'Arm Cortex-M33 @ 160 MHz · 2 MB Flash · 786 KB SRAM · 3.3V I/O',
    fungsi: 'Mengendalikan Safety Interlock perangkat keras secara deterministik (< 200 ms), membaca tombol fisik D4, menggerakkan OLED Qwiic, 8×13 LED Matrix, LED LOCK D6, dan buzzer D5. Tetap hidup mengunci pakan walau MPU Linux hang/reboot.',
    nilai: (fw) => (fw.mpuHang ? 'FAILSAFE AKTIF · LOCKED' : `Zephyr OK · ${fw.feedLocked ? 'LOCKED' : 'READY'}`),
    kamera: 'bridge',
  },
  unoq_wifi: {
    grup: 'unoq',
    nama: 'Modul Wi-Fi 5 & BT 5.1 (WCBN3536A)',
    peran: 'Access Point Lokal & WebSocket',
    bus: 'Qualcomm WCN3980 · 802.11ac Dual-Band 2.4/5 GHz + BLE 5.1',
    fungsi: 'Beroperasi sebagai Wi-Fi AP lokal bagi hingga 4 Sensor Node ESP32 (2.4 GHz) sekaligus melayani koneksi HP/Tablet pembudidaya ke dashboard lokal UNO Q.',
    nilai: (fw) => (fw.mpuHang ? 'AP terputus (reboot)' : 'AP aktif · 2.4/5 GHz'),
    kamera: 'unoq',
  },
  unoq_led_matrix: {
    grup: 'unoq',
    nama: '8×13 Blue LED Matrix Onboard',
    peran: 'Indikator Status Visual Instan (STM32)',
    bus: 'Dikendalikan langsung oleh STM32U585 onboard',
    fungsi: 'Menampilkan status klaster secara langsung pada papan Arduino UNO Q tanpa perlu monitor eksternal: OK (Normal), simbol gelombang (Cleaning), pH (Recovery), atau X (Lock / MPU Hang).',
    nilai: (fw) => (fw.mpuHang ? 'Pola: X (MPU HANG)' : `Pola: ${fw.state}`),
    kamera: 'unoq',
  },
  unoq_usbc: {
    grup: 'unoq',
    nama: 'USB-C PD + DisplayPort & VIN 7–24V',
    peran: 'Catu Daya Utama & Output Video',
    bus: 'USB-C 5V/3A PD (USB 3.1 + DP Alt-Mode) · VIN 7–24V DC buck',
    fungsi: 'Menyuplai daya stabil 5V/3A ke dual-processor QRB2210 + STM32U585 serta mendukung monitor langsung via USB-C DisplayPort Alt-Mode untuk tampilan Arduino App Lab / dashboard lokal.',
    nilai: () => '5.0V / 3A PD · 3.3V I/O',
    kamera: 'unoq',
  },
  gw_oled_qwiic: {
    grup: 'periferal',
    nama: 'OLED 1,3" SSD1306 (via Qwiic I2C4)',
    peran: 'Layar Status Master Gateway',
    bus: 'Konektor Qwiic 4-pin 3.3V (I2C4 · alamat 0x3C · plug-and-play)',
    fungsi: 'Tersambung langsung ke port Qwiic STM32U585 tanpa solder. Menampilkan state FSM, pH/TDS/suhu, status MPU/STM32, dan alasan penolakan pakan saat Safety Interlock aktif.',
    nilai: (fw) => fw.oledGw?.[0] || `UNO Q GW | ${fw.state}`,
    kamera: 'periferal',
  },
  gw_btn_feed: {
    grup: 'periferal',
    nama: 'Tombol Fisik Manual Feed (Gateway)',
    peran: 'Input Hard Safety Interlock (D4 STM32)',
    bus: 'Header UNO D4 (3.3V INPUT_PULLUP) + GND',
    fungsi: 'Tombol tekan fisik di boks Master Gateway. Dibaca langsung oleh STM32U585 (< 200 ms): jika feedLocked atau MPU hang, langsung ditolak + bunyikan buzzer sebelum sinyal keluar ke servo.',
    nilai: (fw) => (fw.tombolTertekan ? 'LOW · ditekan' : fw.feedLocked || fw.mpuHang ? 'DIKUNCI STM32' : 'SIAP'),
    kamera: 'periferal',
  },
  gw_buzzer: {
    grup: 'periferal',
    nama: 'Buzzer Alarm Interlock (D5 STM32)',
    peran: 'Alarm Penolakan Pakan 1200 Hz',
    bus: 'Header UNO D5 (3.3V PWM) + GND',
    fungsi: 'Berbunyi 1200 Hz (300 ms) saat operator menekan tombol Manual Feed dalam kondisi air berbahaya, sedang booting, atau saat MPU reboot.',
    nilai: (fw) => (fw.buzzer ? 'BUNYI 1200 Hz' : 'diam'),
    kamera: 'periferal',
  },
  gw_led_lock: {
    grup: 'periferal',
    nama: 'LED Indikator LOCK Merah (D6 STM32)',
    peran: 'Sinyal Visual Kunci Pakan Keras',
    bus: 'Header UNO D6 (3.3V) → R 220 Ω → LED → GND',
    fungsi: 'Menyala solid selama feed_lock aktif (CLEANING, PH_RECOVERY, BOOTING, atau failsafe MPU hang).',
    nilai: (fw) => (fw.out.ledLock || fw.mpuHang ? 'ON · TERKUNCI' : 'OFF · AMAN'),
    kamera: 'periferal',
  },
  gw_dashboard: {
    grup: 'periferal',
    nama: 'HP / Tablet Pembudidaya',
    peran: 'Dashboard Web Lokal & Chatbot',
    bus: 'HTTP REST + WebSocket via Wi-Fi AP UNO Q (Rp0 Cloud)',
    fungsi: 'Mengakses antarmuka React + grafik real-time + wizard kalibrasi yang disajikan langsung oleh server lokal di MPU Qualcomm QRB2210 tanpa memerlukan koneksi internet.',
    nilai: (fw) => (fw.mpuHang ? 'Menunggu MPU reboot…' : 'WebSocket live · lokal'),
    kamera: 'overview',
  },
};

export const ALUR_INTEGRASI = [
  {
    no: 1,
    judul: 'Akuisisi Sensor di ESP32 Node',
    jalur: 'Hardware ESP32 (3.3V)',
    isi: 'GPIO25 menyalakan MOSFET TDS 150 ms → baca TDS (GPIO35) → matikan MOSFET + jeda 100 ms → baca pH (GPIO34), suhu (GPIO4), & level HC-SR04 (GPIO5/18).',
  },
  {
    no: 2,
    judul: 'Publikasi JSON via Wi-Fi AP Lokal → MQTT',
    jalur: 'ESP32 Wi-Fi 2.4 GHz → UNO Q WCBN3536A (Port 1883, QoS 1)',
    isi: 'ESP32 mengirim payload ke aqualock/kolam1/sensor. Fitur LWT (aqualock/kolam1/status) otomatis menandai offline jika node terputus. (Opsional bench-test: UART 3.3V GPIO16/17 ↔ D0/D1).',
  },
  {
    no: 3,
    judul: 'Inferensi AI XGBoost & FSM di MPU Linux',
    jalur: 'Qualcomm Dragonwing™ QRB2210 (Debian Linux · 4 GB RAM)',
    isi: 'Aplikasi Python (Arduino App Lab) menyusun 6 fitur → menjalankan XGBoost (model_aqualock.json) → menghitung risiko NH3, porsi pakan (100/50/0%), serta state FSM.',
  },
  {
    no: 4,
    judul: 'Sinkronisasi Dual-Brain lewat Bridge RPC',
    jalur: 'arduino-router (MessagePack-RPC) · MPU ↔ STM32U585',
    isi: 'Python memanggil bridge.call("set_feed_lock", lock, state, portion) dan bridge.notify("update_oled", ...) ke sketch Zephyr OS di STM32U585; sekaligus publish MQTT ke aqualock/kolam1/cmd.',
  },
  {
    no: 5,
    judul: 'Hard Safety Interlock Real-Time (< 200 ms)',
    jalur: 'STM32U585 (Qwiic OLED · 8×13 Matrix · D4/D5/D6) + ESP32',
    isi: 'Kunci pakan disimpan redundan di 3 lapis (MPU, STM32, ESP32). Bila Debian Linux hang/reboot, STM32U585 tetap menolak tombol Manual Feed D4 dan membunyikan buzzer D5 secara mandiri.',
  },
];

export const TOPIK_MQTT_GW = [
  { topik: 'aqualock/kolam{n}/sensor', arah: 'ESP32 → UNO Q', qos: 'QoS 1', isi: 'pH, TDS komp., suhu, level_cm tiap 30 dtk' },
  { topik: 'aqualock/kolam{n}/cmd', arah: 'UNO Q → ESP32', qos: 'QoS 1', isi: 'state, feed_lock, feed_portion, drain, inlet, dosis' },
  { topik: 'aqualock/kolam{n}/ai', arah: 'MPU → Dashboard', qos: 'QoS 1', isi: 'risk_nh3, porsi, prediksi pH +30 mnt' },
  { topik: 'aqualock/kolam{n}/event', arah: 'ESP32 → UNO Q', qos: 'QoS 1', isi: 'FEED_BLOCKED, FEED_OK, watchdog drain' },
  { topik: 'aqualock/kolam{n}/status', arah: 'Broker (LWT)', qos: 'Retain', isi: 'online / offline otomatis saat node putus' },
  { topik: 'aqualock/system/profile', arah: 'UNO Q → Node', qos: 'Retain', isi: 'Profil komoditas aktif (Udang/Nila/Lele/Patin)' },
];

export const RPC_BRIDGE_LIST = [
  { method: 'set_feed_lock(lock, state, portion)', arah: 'MPU → STM32', jenis: 'Bridge.call()', fungsi: 'Sinkronisasi kunci pakan keras & LED LOCK (D6) + 8×13 Matrix' },
  { method: 'update_oled(ph, tds, temp, state)', arah: 'MPU → STM32', jenis: 'Bridge.notify()', fungsi: 'Perbarui layar OLED 1,3" SSD1306 lewat konektor Qwiic I2C4' },
  { method: 'manual_feed_rejected(state, timeout)', arah: 'STM32 → MPU', jenis: 'Bridge.notify()', fungsi: 'Laporkan penolakan tombol fisik D4 ke log SQLite & dashboard' },
  { method: 'manual_feed_request(portion)', arah: 'STM32 → MPU', jenis: 'Bridge.notify()', fungsi: 'Teruskan permintaan pakan manual aman ke ESP32 via MQTT cmd' },
];

export const PINOUT_UNO_Q = [
  { pin: 'Qwiic I2C4', domain: 'STM32 · 3.3V', ke: 'OLED SSD1306 (0x3C)', fungsi: 'Plug-and-play layar status gateway (SDA/SCL/3V3/GND)' },
  { pin: 'D4', domain: 'STM32 · 3.3V', ke: 'Tombol Manual Feed', fungsi: 'INPUT_PULLUP · Hard Safety Interlock fisik (< 200 ms)' },
  { pin: 'D5', domain: 'STM32 · 3.3V', ke: 'Buzzer Alarm', fungsi: 'PWM tone 1200 Hz (300 ms) saat pakan ditolak' },
  { pin: 'D6', domain: 'STM32 · 3.3V', ke: 'LED LOCK Merah', fungsi: 'HIGH = feed_lock aktif (CLEANING / pH / MPU hang)' },
  { pin: 'D0 / D1', domain: 'STM32 · 3.3V', ke: 'ESP32 GPIO17 / 16', fungsi: 'Serial1 UART opsional bench-test (sama-sama 3.3V TTL)' },
  { pin: '8×13 Matrix', domain: 'STM32 Onboard', ke: 'LED Matrix Biru', fungsi: 'Status visual instan OK / LOCK / CLEAN / pH / HANG' },
  { pin: 'WCBN3536A', domain: 'MPU QRB2210', ke: 'Wi-Fi 5 AP & BT 5.1', fungsi: 'AP lokal AQUA-LOCK-AP → 4× ESP32 MQTT + HP/Tablet' },
  { pin: 'USB-C / VIN', domain: 'Power 5V/7–24V', ke: 'Adapter PD / Buck', fungsi: 'Daya utama 5V/3A PD + DisplayPort Alt-Mode (output layar)' },
  { pin: 'Bridge IPC', domain: 'Internal Bus', ke: 'QRB2210 ↔ STM32', fungsi: 'Daemon arduino-router (MessagePack-RPC kecepatan tinggi)' },
];

export function daftarModulGwPerGrup() {
  return GRUP_GW.map((g) => ({
    ...g,
    item: Object.entries(MODUL_GW)
      .filter(([, info]) => info.grup === g.id)
      .map(([id]) => id),
  }));
}
