// =============================================================
// komponen.js — Metadata komponen firmware/node-esp32/diagram.json
// Sesuai PRD KLIKSTART 4.0 BOM Tabel 8.2 (Sensor & Actuator Node ESP32):
// Layar TFT 3,5–5", Tombol Manual Feed, 4 LED status & Buzzer berada di
// Master Gateway Arduino UNO Q 4GB (BOM 8.1); Node = sensor presisi
// (ADS1115 16-bit, pH, TDS+MOSFET, DO, DS18B20, JSN-SR04T) + aktuator.
// =============================================================
import diagram from '../../firmware/node-esp32/diagram.json';
import { PALET, STATUS } from '../ui/warna.js';
import { PIN } from './firmware.js';

export { diagram };

export const GRUP = [
  { id: 'mcu', judul: 'Kontroler & ADC 16-bit', warna: PALET.biru },
  { id: 'sensor', judul: 'Sensor Kualitas Air', warna: PALET.toska },
  { id: 'aerasi', judul: 'Aerasi & Failsafe Lokal', warna: PALET.hijau },
  { id: 'aktuator', judul: 'Feeder & 4 Kanal Relay', warna: PALET.teal },
];

// Objek adegan 3D kolam yang menaungi tiap part Wokwi
export const OBJEK_ADEGAN = {
  esp32_control_box: {
    nama: 'Box Junction Node ESP32 (IP65)',
    ids: ['esp32_node', 'adc_ads1115', 'led_failsafe_lock', 'r_failsafe'],
    kamera: 'box',
  },
  sensor_probe_rack: {
    nama: 'Rak Probe Sensor',
    ids: ['sensor_ph', 'sensor_tds', 'led_mosfet_tds', 'r_mosfet_tds', 'sensor_do', 'sensor_temp_water', 'sensor_ultrasonic_level'],
    kamera: 'sensor',
  },
  auto_feeder_hopper: {
    nama: 'Corong Auto-Feeder MG996R',
    ids: ['servo_autofeeder'],
    kamera: 'feeder',
  },
  aerator_unit: {
    nama: 'Sistem Aerasi Kolam Cekung',
    ids: ['relay_aerator', 'r_aerator', 'led_aerator'],
    kamera: 'overview',
  },
  waste_separator_unit: {
    nama: 'Unit Corong Pemisah Limbah & Dosing',
    ids: [
      'relay_drain_valve', 'r_drain', 'led_drain_valve',
      'relay_inlet_clean', 'r_inlet', 'led_inlet_clean',
      'relay_dosing_ph_up', 'r_ph_up', 'led_ph_up',
      'relay_dosing_ph_down', 'r_ph_down', 'led_ph_down',
    ],
    kamera: 'limbah',
  },
};

export function objekUntuk(idPart) {
  return Object.entries(OBJEK_ADEGAN).find(([, o]) => o.ids.includes(idPart))?.[0] ?? null;
}

// Info fungsi tiap part pada diagram.json. `nilai(fw)` → teks status live.
export const INFO = {
  esp32_node: {
    grup: 'mcu',
    nama: 'ESP32 DevKit V1',
    peran: 'Node Sensor & Aktuator · Wi-Fi Privat (MQTT QoS 1)',
    fungsi: 'Menjalankan Sequential Reading (FR-02), kompensasi suhu TDS 2%/°C, failsafe feed_lock redundan (FR-05), serta Watchdog Drain maks. 180 detik (PRD §9). Terhubung ke Master Gateway di subnet lokal tanpa IP publik.',
    nilai: (fw) => `loop #${fw.loopKe} · ${fw.state}`,
  },
  adc_ads1115: {
    grup: 'mcu',
    nama: 'Modul ADC ADS1115 16-bit',
    peran: 'I²C 0x48 · SDA GPIO21 / SCL GPIO22',
    fungsi: 'Mengonversi sinyal analog probe pH (A0), TDS (A1), dan DO pasca-hibah (A2) dengan presisi 16-bit (0,125 mV/bit) — menghilangkan noise ADC internal ESP32.',
    nilai: (fw) => `A0:${fw.baca.ph.toFixed(2)} · A1:${fw.baca.tds.toFixed(0)} ppm`,
  },
  sensor_ph: {
    grup: 'sensor',
    nama: 'Sensor pH-4502C + Probe BNC',
    peran: 'Kanal A0 ADS1115 (Wokwi: Potensiometer)',
    fungsi: 'Dibaca setelah MOSFET TDS mati & jeda isolasi 100 ms (FR-02). Kalibrasi 2/3-point (pH = m·V + c) menekan galat ≤ ±0,15 pH.',
    nilai: (fw) => `pH ${fw.baca.ph.toFixed(2)}`,
  },
  sensor_tds: {
    grup: 'sensor',
    nama: 'Sensor TDS Waterproof',
    peran: 'Kanal A1 ADS1115 (Wokwi: Potensiometer)',
    fungsi: 'Ditenagai hanya 150 ms per siklus lewat MOSFET GPIO25 lalu dikompensasi suhu 2%/°C dari 25 °C. TDS > 600 ppm memicu CLEANING ke unit pemisah limbah.',
    nilai: (fw) => `${fw.baca.tdsRaw.toFixed(0)} → ${fw.baca.tds.toFixed(0)} ppm`,
  },
  led_mosfet_tds: {
    grup: 'sensor',
    nama: 'MOSFET Switch TDS (Indikator)',
    peran: 'Output GPIO25 · Sequential Reading FR-02',
    fungsi: 'Memutus total VCC probe TDS sebelum membaca probe pH agar tidak terjadi interferensi ground-loop tanpa perlu isolator galvanik mahal.',
    nilai: (fw) => (fw.mosfet ? 'ON · membaca TDS' : 'OFF · isolasi pH'),
  },
  r_mosfet_tds: { grup: 'sensor', nama: 'Resistor 220 Ω', peran: 'Pembatas arus gate/LED MOSFET', fungsi: 'Membatasi arus GPIO25 menuju indikator MOSFET TDS.', nilai: () => '220 Ω' },
  sensor_do: {
    grup: 'sensor',
    nama: 'Sensor Dissolved Oxygen (DO)',
    peran: 'Kanal A2 ADS1115 · Pengadaan Pasca-Hibah (FR-01)',
    fungsi: 'Memantau oksigen terlarut udang real-time. DO < 4,0 mg/L memicu AERATION_ALERT (aerasi maksimal); DO < 3,0 mg/L mengunci pakan (0%).',
    nilai: (fw) => (fw.adaDo && fw.baca.doVal != null ? `${fw.baca.doVal.toFixed(1)} mg/L` : 'Pra-hibah (belum terpasang)'),
  },
  sensor_temp_water: {
    grup: 'sensor',
    nama: 'Sensor Suhu DS18B20 Waterproof',
    peran: '1-Wire GPIO4 + 4,7 kΩ (Wokwi: DHT22)',
    fungsi: 'Mengukur suhu air untuk kompensasi konduktivitas TDS 2%/°C, estimasi fraksi NH₃ bebas, dan porsi pakan (< 24 °C → 50%).',
    nilai: (fw) => `${fw.baca.temp.toFixed(1)} °C`,
  },
  sensor_ultrasonic_level: {
    grup: 'sensor',
    nama: 'Ultrasonik JSN-SR04T Waterproof',
    peran: 'TRIG GPIO5 · ECHO GPIO18 (Wokwi: HC-SR04)',
    fungsi: 'Membatasi pengurasan dasar maksimal 15–20% volume kolam pada state CLEANING agar udang/ikan tidak stres (FR-19).',
    nilai: (fw) => `${fw.baca.distCm.toFixed(1)} cm (air ${fw.levelCm.toFixed(0)} cm)`,
  },
  led_failsafe_lock: {
    grup: 'aerasi',
    nama: 'LED Failsafe Lock Lokal',
    peran: 'Output GPIO23 · Redundansi Interlock FR-05',
    fungsi: 'Menandakan status feed_lock redundan di ESP32 Node. Layar TFT 3,5–5", tombol Manual Feed, 4 LED status & buzzer berada di Master Gateway (BOM 8.1).',
    nilai: (fw) => (fw.out.ledLock ? 'ON · TERKUNCI' : 'OFF · AMAN'),
  },
  r_failsafe: { grup: 'aerasi', nama: 'Resistor 220 Ω', peran: 'Pembatas arus LED Failsafe', fungsi: 'Membatasi arus GPIO23 ke LED failsafe lock lokal.', nilai: () => '220 Ω' },
  relay_aerator: {
    grup: 'aerasi',
    nama: 'Relay Pompa Udara & Batu Aerator',
    peran: 'IN GPIO14 · Aerasi Kolam Cekung FR-06',
    fungsi: 'Menyuplai oksigen hemat biaya (tanpa paddle wheel mahal) sekaligus menciptakan arus melingkar yang memusatkan endapan ke lubang bottom drain tengah.',
    nilai: (fw) => `Aerator ${fw.out.aerator}`,
  },
  r_aerator: { grup: 'aerasi', nama: 'Resistor 220 Ω', peran: 'Seri indikator aerator', fungsi: 'Pembatas arus indikator beban pompa udara/aerator.', nilai: () => '220 Ω' },
  led_aerator: { grup: 'aerasi', nama: 'Indikator Beban Aerator', peran: 'Kontak NO Relay Aerator', fungsi: 'Menyala saat pompa udara/batu aerator aktif (NORMAL / MAKS).', nilai: (fw) => fw.out.aerator },
  servo_autofeeder: {
    grup: 'aktuator',
    nama: 'Servo Auto-Feeder MG996R',
    peran: 'PWM GPIO13 · Corong Hopper',
    fungsi: 'Membuka katup pakan sesuai porsi AI (100% / 50%). Terkunci keras di 0° saat feed_lock aktif (CLEANING, PH_RECOVERY, DO kritis, isolasi, atau booting).',
    nilai: (fw) => `${fw.servoSudut}° · porsi ${fw.feedPortion}%`,
  },
  relay_drain_valve: {
    grup: 'aktuator',
    nama: 'Relay Motorized Ball Valve Drain',
    peran: 'IN GPIO26 · Drain → Unit Corong (Watchdog 180 dtk)',
    fungsi: 'Mengalirkan endapan dasar kolam cekung ke Unit Corong Pemisah Limbah (anti-macet partikel padat). Watchdog ESP32 memaksa tutup ≤ 180 detik.',
    nilai: (fw) => (fw.out.drain ? `ON · menguras (${fw.drainDtk.toFixed(0)}s)` : 'OFF'),
  },
  relay_inlet_clean: {
    grup: 'aktuator',
    nama: 'Relay Solenoid Valve Inlet 12V',
    peran: 'IN GPIO27 · Pengisian Air Bersih',
    fungsi: 'Membuka saluran air bersih setelah pengurasan mencapai batas aman 15–20% hingga tinggi air kembali normal (FR-19).',
    nilai: (fw) => (fw.out.inlet ? 'ON · mengisi' : 'OFF'),
  },
  relay_dosing_ph_up: {
    grup: 'aktuator',
    nama: 'Relay Pompa Dosing pH-Up 12V',
    peran: 'IN GPIO32 · Peristaltik Maks 4 dtk/siklus (FR-03)',
    fungsi: 'Meneteskan larutan basa secara proporsional saat pH di bawah rentang aman atau target semi-otomatis (maks. 4 detik/siklus untuk cegah pH shock).',
    nilai: (fw) => (fw.out.up ? 'ON · dosing' : 'OFF'),
  },
  relay_dosing_ph_down: {
    grup: 'aktuator',
    nama: 'Relay Pompa Dosing pH-Down 12V',
    peran: 'IN GPIO33 · Peristaltik Maks 4 dtk/siklus (FR-03)',
    fungsi: 'Meneteskan larutan asam secara proporsional saat pH melebihi batas aman atau target semi-otomatis.',
    nilai: (fw) => (fw.out.down ? 'ON · dosing' : 'OFF'),
  },
  led_drain_valve: { grup: 'aktuator', nama: 'Indikator Katup Drain', peran: 'Beban Relay Drain (NO)', fungsi: 'Menyala saat Motorized Ball Valve Drain terbuka ke unit corong.', nilai: (fw) => (fw.out.drain ? 'ON' : 'OFF') },
  led_inlet_clean: { grup: 'aktuator', nama: 'Indikator Solenoid Inlet', peran: 'Beban Relay Inlet (NO)', fungsi: 'Menyala saat Solenoid Valve air bersih aktif.', nilai: (fw) => (fw.out.inlet ? 'ON' : 'OFF') },
  led_ph_up: { grup: 'aktuator', nama: 'Indikator Pompa pH-Up', peran: 'Beban Relay pH-Up (NO)', fungsi: 'Menyala saat pompa peristaltik pH-Up aktif.', nilai: (fw) => (fw.out.up ? 'ON' : 'OFF') },
  led_ph_down: { grup: 'aktuator', nama: 'Indikator Pompa pH-Down', peran: 'Beban Relay pH-Down (NO)', fungsi: 'Menyala saat pompa peristaltik pH-Down aktif.', nilai: (fw) => (fw.out.down ? 'ON' : 'OFF') },
  r_drain: { grup: 'aktuator', nama: 'Resistor 220 Ω', peran: 'Seri LED Drain', fungsi: 'Pembatas arus indikator katup drain.', nilai: () => '220 Ω' },
  r_inlet: { grup: 'aktuator', nama: 'Resistor 220 Ω', peran: 'Seri LED Inlet', fungsi: 'Pembatas arus indikator solenoid inlet.', nilai: () => '220 Ω' },
  r_ph_up: { grup: 'aktuator', nama: 'Resistor 220 Ω', peran: 'Seri LED pH-Up', fungsi: 'Pembatas arus indikator pompa pH-Up.', nilai: () => '220 Ω' },
  r_ph_down: { grup: 'aktuator', nama: 'Resistor 220 Ω', peran: 'Seri LED pH-Down', fungsi: 'Pembatas arus indikator pompa pH-Down.', nilai: () => '220 Ω' },
};

// Komponen turunan (resistor & LED beban digabung ke modul induknya)
export const ANAK = {
  sensor_tds: ['led_mosfet_tds', 'r_mosfet_tds'],
  led_failsafe_lock: ['r_failsafe'],
  relay_aerator: ['r_aerator', 'led_aerator'],
  relay_drain_valve: ['r_drain', 'led_drain_valve'],
  relay_inlet_clean: ['r_inlet', 'led_inlet_clean'],
  relay_dosing_ph_up: ['r_ph_up', 'led_ph_up'],
  relay_dosing_ph_down: ['r_ph_down', 'led_ph_down'],
};
const SEMUA_ANAK = new Set(Object.values(ANAK).flat());
export const INDUK = Object.fromEntries(Object.entries(ANAK).flatMap(([i, a]) => a.map((x) => [x, i])));

export function daftarPerGrup() {
  return GRUP.map((g) => ({
    ...g,
    item: diagram.parts.filter((p) => INFO[p.id]?.grup === g.id && !SEMUA_ANAK.has(p.id)).map((p) => p.id),
  }));
}

export function koneksiPart(id) {
  return diagram.connections
    .filter(([a, b]) => a.startsWith(`${id}:`) || b.startsWith(`${id}:`))
    .map(([a, b, warna]) => {
      const [sini, sana] = a.startsWith(`${id}:`) ? [a, b] : [b, a];
      return { pin: sini.split(':')[1], ke: sana, warna };
    });
}

// Peta GPIO aktif ESP32 DevKit V1 (BOM 8.2)
export const PETA_PIN = [
  { gpio: PIN.SDA, mode: 'I²C', ke: 'ADS1115 SDA (0x48)', fungsi: 'Bus data ADC 16-bit (pH A0, TDS A1, DO A2)', grup: 'mcu' },
  { gpio: PIN.SCL, mode: 'I²C', ke: 'ADS1115 SCL (0x48)', fungsi: 'Bus clock ADC 16-bit', grup: 'mcu' },
  { gpio: PIN.TDS_MOSFET, mode: 'OUT', ke: 'MOSFET Switch TDS', fungsi: 'Sequential Reading 150 ms ON → 100 ms isolasi', grup: 'sensor' },
  { gpio: PIN.TEMP_DS18B20, mode: '1-Wire', ke: 'DS18B20 Suhu', fungsi: 'Suhu air waterproof (+ pull-up 4,7 kΩ)', grup: 'sensor' },
  { gpio: PIN.TRIG, mode: 'OUT', ke: 'JSN-SR04T TRIG', fungsi: 'Pulsa ultrasonik 10 µs', grup: 'sensor' },
  { gpio: PIN.ECHO, mode: 'IN', ke: 'JSN-SR04T ECHO', fungsi: 'Pantulan level air (batas kuras 15–20%)', grup: 'sensor' },
  { gpio: PIN.RELAY_AERATOR, mode: 'OUT', ke: 'Relay Aerator', fungsi: 'Pompa udara & batu aerator (NORMAL / MAKS)', grup: 'aerasi' },
  { gpio: PIN.LED_FAILSAFE, mode: 'OUT', ke: 'LED Failsafe Lock', fungsi: 'Indikator feed_lock redundan lokal', grup: 'aerasi' },
  { gpio: PIN.SERVO, mode: 'PWM', ke: 'Servo MG996R', fungsi: 'Auto-feeder 90° buka / 0° terkunci', grup: 'aktuator' },
  { gpio: PIN.RELAY_DRAIN, mode: 'OUT', ke: 'Ball Valve Drain', fungsi: 'Kuras dasar → Unit Corong (watchdog 180 dtk)', grup: 'aktuator' },
  { gpio: PIN.RELAY_INLET, mode: 'OUT', ke: 'Solenoid Inlet', fungsi: 'Isi air bersih otomatis', grup: 'aktuator' },
  { gpio: PIN.RELAY_PH_UP, mode: 'OUT', ke: 'Pompa pH-Up', fungsi: 'Dosing basa peristaltik (maks 4 dtk)', grup: 'aktuator' },
  { gpio: PIN.RELAY_PH_DOWN, mode: 'OUT', ke: 'Pompa pH-Down', fungsi: 'Dosing asam peristaltik (maks 4 dtk)', grup: 'aktuator' },
];

// Warna kabel jumper diselaraskan dengan palet & token status proyek
export const WARNA_KABEL = {
  red: STATUS.cleaning.solid,
  black: '#2A3834',
  cyan: PALET.toska,
  blue: PALET.biru,
  green: PALET.hijau,
  orange: STATUS.ph.solid,
  gold: STATUS.aerasi.solid,
  violet: STATUS.panen.solid,
  magenta: STATUS.keamanan.solid,
  purple: STATUS.panen.solid,
  yellow: STATUS.aerasi.solid,
};
