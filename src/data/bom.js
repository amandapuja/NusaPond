// =============================================================
// bom.js — Bill of Materials & kelayakan investasi (PRD §8, Tabel 8.1–8.4)
// Angka disalin PERSIS dari PRD Draft v1.0. Total dihitung ulang oleh
// fungsi di bawah dan diuji sama dengan subtotal resmi PRD.
// =============================================================

export const BOM_GATEWAY = {
  id: '8.1',
  judul: 'Master Smart Security Gateway (Cukup 1 Unit per Klaster)',
  item: [
    { no: 1, komponen: 'Arduino Uno Q 4GB', fungsi: 'Edge AI & Security Gateway Controller (MPU Linux + MCU STM32)', qty: 1, satuanQty: '', harga: 1100000 },
    { no: 2, komponen: 'Adaptor USB-C', fungsi: 'Power Supply 5V 3A untuk Master Gateway', qty: 1, satuanQty: '', harga: 65000 },
    { no: 3, komponen: 'Layar LCD/TFT 3,5–5 Inci', fungsi: 'Upgrade dari OLED 1,3" — UI lokal adaptif, status Safety Interlock, Online/Offline & indikator Mbps', qty: 1, satuanQty: '', harga: 300000 },
    { no: 4, komponen: 'Push Button, LED Indikator & Buzzer', fungsi: 'Tombol kontrol manual/override, lampu indikator status & alarm kunci', qty: 1, satuanQty: 'set', harga: 35000 },
    { no: 5, komponen: 'Box Panel IP65 & Aksesoris', fungsi: 'Enclosure waterproof, PCB, kabel jumper, konektor', qty: 1, satuanQty: 'set', harga: 135000 },
  ],
  subtotalPrd: 1635000,
};

export const BOM_NODE = {
  id: '8.2',
  judul: 'Sensor & Actuator Node (Per 1 Kolam)',
  item: [
    { no: 1, komponen: 'ESP32 DevKit V1', fungsi: 'Mikrokontroler klien & Wi-Fi lokal (MQTT)', qty: 1, satuanQty: '', harga: 65000 },
    { no: 2, komponen: 'Sensor pH Analog', fungsi: 'Modul pH-4502C + Probe elektroda BNC', qty: 1, satuanQty: '', harga: 220000 },
    { no: 3, komponen: 'Sensor TDS Analog', fungsi: 'Modul TDS + Probe waterproof', qty: 1, satuanQty: '', harga: 115000 },
    { no: 4, komponen: 'Sensor Suhu Air', fungsi: 'DS18B20 waterproof + Resistor 4,7 kOhm', qty: 1, satuanQty: '', harga: 25000 },
    { no: 5, komponen: 'Sensor Level Air', fungsi: 'Ultrasonik waterproof (JSN-SR04T)', qty: 1, satuanQty: '', harga: 65000 },
    { no: 6, komponen: 'Modul ADC Eksternal', fungsi: 'ADS1115 16-bit (I2C) untuk presisi pH & TDS', qty: 1, satuanQty: '', harga: 35000 },
    { no: 7, komponen: 'MOSFET Switch Module', fungsi: 'Pemutus daya TDS (Sequential Reading)', qty: 1, satuanQty: '', harga: 15000 },
    { no: 8, komponen: 'Auto-Feeder Mekanik', fungsi: 'Motor Servo MG996R + Corong hopper DIY', qty: 1, satuanQty: 'set', harga: 95000 },
    { no: 9, komponen: 'Sistem Aerasi Hemat Biaya', fungsi: 'Pompa udara + batu aerator / pengarah aliran (pengganti paddle wheel)', qty: 1, satuanQty: 'set', harga: 200000 },
    { no: 10, komponen: 'Modul Relay 4-Channel', fungsi: 'Kendali katup, pompa dosing, dan aerator', qty: 1, satuanQty: '', harga: 30000 },
    { no: 11, komponen: 'Solenoid Valve 12V (Inlet)', fungsi: 'Katup pengisian air bersih otomatis', qty: 1, satuanQty: '', harga: 75000 },
    { no: 12, komponen: 'Motorized Ball Valve 12V (Drain)', fungsi: 'Katup pembuangan dasar tahan partikel padat ke unit pemisah', qty: 1, satuanQty: '', harga: 180000 },
    { no: 13, komponen: 'Pompa Dosing 12V', fungsi: 'Pompa peristaltik larutan pH-Up & pH-Down', qty: 2, satuanQty: '', harga: 80000 },
    { no: 14, komponen: 'Sistem Daya Node', fungsi: 'PSU 12V 5A + Step-Down Buck Converter 5V', qty: 1, satuanQty: 'set', harga: 95000 },
    { no: 15, komponen: 'Instalasi & Enclosure', fungsi: 'Box junction IP65, pipa PVC, pelindung kabel', qty: 1, satuanQty: 'set', harga: 130000 },
  ],
  subtotalPrd: 1505000, // Basis Pra-Hibah — Tanpa Sensor DO
  itemDo: {
    no: '16*',
    komponen: 'Sensor Dissolved Oxygen (DO) (Pasca-Pendanaan)',
    fungsi: 'Probe DO + modul pengkondisi sinyal (pengadaan menggunakan dana hibah/inkubasi KLIKSTART 4.0; kisaran Rp 2–3 juta)',
    qty: 1,
    satuanQty: '',
    harga: 2500000,
  },
  subtotalDenganDoPrd: 4005000,
  catatan:
    'Item 16* (Sensor DO ~Rp 2–3 juta) direncanakan pengadaannya menggunakan dana hibah/inkubasi KLIKSTART 4.0 setelah lolos tahap seleksi proposal.',
};

export const BOM_LIMBAH = {
  id: '8.3',
  judul: 'Unit Pemisah Limbah Otomatis & Infrastruktur Bersama',
  item: [
    { no: 1, komponen: 'Wadah Corong & Saringan Stainless Steel', fungsi: 'Wadah pemisah gravitasi + keranjang saringan lepas-pasang (removable filter basket) tahan korosi', qty: 1, satuanQty: 'set', harga: 350000 },
    { no: 2, komponen: 'Motorized Ball Valve 12V (Keluaran Cairan)', fungsi: 'Katup buka-tutup keluaran cairan bawah corong anti-macet', qty: 1, satuanQty: '', harga: 180000 },
    { no: 3, komponen: 'Sensor Waterflow', fungsi: 'Pemantau debit cairan keluaran & pemicu siklus anti-mampet', qty: 1, satuanQty: '', harga: 55000 },
    { no: 4, komponen: 'Motor Pengaduk (Stirrer)', fungsi: 'Motor DC 12V + bilah pengaduk & relay/driver untuk angkat endapan padat', qty: 1, satuanQty: 'set', harga: 165000 },
    { no: 5, komponen: 'Tangki Penampungan Bahan Baku POC', fungsi: 'Drum HDPE 200L / IBC Tank bekas + float switch penuh', qty: 1, satuanQty: '', harga: 300000 },
    { no: 6, komponen: 'Wadah Penampung Pupuk Padat', fungsi: 'Kontainer panen endapan padat siap pakai (tanpa mesin pengering)', qty: 1, satuanQty: '', harga: 100000 },
    { no: 7, komponen: 'Kit Kalibrasi Sensor', fungsi: 'Buffer pH 4,01 / 6,86 / 9,18, larutan standar TDS & kalibrasi DO', qty: 1, satuanQty: 'set', harga: 100000 },
    { no: 8, komponen: 'Custom Domain Web Digital Twin', fungsi: 'Domain .my.id (tahap pitching/pasca-seleksi; hosting Vercel/Railway tier gratis/trial Rp 0)', qty: 1, satuanQty: 'thn', harga: 15000 },
  ],
  subtotalPrd: 1265000,
};

export function subtotal(tabel) {
  return tabel.item.reduce((s, it) => s + it.qty * it.harga, 0);
}

// Tabel 8.4 — dihitung dari tabel 8.1–8.3 (hasilnya = angka PRD)
export function hitungKelayakan({ jumlahKolam = 4, denganDo = false } = {}) {
  const gw = subtotal(BOM_GATEWAY);
  const node = subtotal(BOM_NODE) + (denganDo ? BOM_NODE.itemDo.harga : 0);
  const limbah = subtotal(BOM_LIMBAH);
  const total = gw + jumlahKolam * node + limbah;
  return { gateway: gw, nodePerKolam: node, limbah, total, rataPerKolam: total / jumlahKolam };
}

export const KELAYAKAN_PRD = [
  { id: 'proto-pra', judul: 'Prototipe Uji Coba 1 Kolam (5×5 m) — Basis Pra-Hibah', rincian: '1 Master + 1 Node tanpa DO + 1 Unit Pemisah & Infrastruktur', nilai: 4405000, catatan: 'belum termasuk konstruksi kolam terpal cekung', jumlahKolam: 1, denganDo: false },
  { id: 'proto-pasca', judul: 'Prototipe Uji Coba 1 Kolam (5×5 m) — Lengkap Pasca-Hibah KLIKSTART 4.0', rincian: 'termasuk 1 Sensor DO ~Rp 2,5 juta', nilai: 6905000, catatan: '', jumlahKolam: 1, denganDo: true },
  { id: 'klaster-pra', judul: 'Skala Klaster 4 Kolam Operasional (~6 m) — Basis Tanpa DO', rincian: '1 Master + 4 Node + Infrastruktur Bersama', nilai: 8920000, catatan: 'rata-rata Rp 2.230.000 / kolam', jumlahKolam: 4, denganDo: false },
  { id: 'klaster-pasca', judul: 'Skala Klaster 4 Kolam Operasional (~6 m) — Lengkap 4 Sensor DO', rincian: '', nilai: 18920000, catatan: 'rata-rata Rp 4.730.000 / kolam', jumlahKolam: 4, denganDo: true },
];

export const RINGKASAN_BIAYA_PRD = {
  cloudPerBulan: 0, // Edge AI lokal + Vercel/Railway tier gratis/trial; tanpa biaya API AI eksternal per permintaan
  bep: '2 siklus panen (5–6 bulan)',
  bepCatatan: 'ditopang penghematan pakan ≥ 15%, penurunan mortalitas udang/ikan, serta pendapatan tambahan pupuk padat & bahan baku POC B2B',
};
