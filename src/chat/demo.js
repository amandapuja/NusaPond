// =============================================================
// demo.js — Demo Juri ±3 menit melewati 5 pilar PRD Tahap 2.
// Tiap langkah: { pilar, judul, narasi, dtk (detik nyata), jalankan({sim, aksi, setKecepatan}) }
// =============================================================
import { ms } from '../ui/format.js';

const kolamDemo = (sim) => (sim.kolam.length >= 2 ? 2 : 1);

export const LANGKAH_DEMO = [
  {
    pilar: 'Digital Twin', judul: 'Klaster tambak hidup', dtk: 18,
    narasi: 'Ini kembaran digital klaster tambak: 4 kolam terpal cekung, node ESP32, auto-feeder, unit pemisah limbah, dan Master Smart Security Gateway Arduino Uno Q. Semua sensor & AI berjalan lokal.',
    jalankan: ({ aksi, setKecepatan }) => { aksi.navigasi('twin'); setKecepatan(60); },
  },
  {
    pilar: 'Safety Interlock', judul: 'Operator menebar pakan berlebih', dtk: 22,
    narasi: 'Simulasi overfeeding di Kolam 2. Sisa pakan mengendap di titik tengah kolam cekung, TAN naik. Model GBDT memprediksi risiko NH₃ ≥ 0,70 → FSM masuk CLEANING, kunci pakan 3 lapis aktif.',
    jalankan: ({ sim, aksi, setKecepatan }) => { const id = kolamDemo(sim); aksi.pilihKolam(id); aksi.navigasi('budidaya'); sim.skenario('pakanBerlebih', id, { faktor: 3 }); setKecepatan(600); },
  },
  {
    pilar: 'Safety Interlock', judul: 'Tombol Manual Feed ditolak < 200 ms', dtk: 16,
    narasi: 'Operator menekan Manual Feed saat kolam terkunci. Interlock menolak dalam hitungan milidetik dan bottom drain mengalirkan endapan ke unit corong.',
    jalankan: ({ sim, aksi, setKecepatan }) => {
      const id = kolamDemo(sim);
      const r = sim.tekanPakanManual(id, 'fisik');
      aksi.toast({ level: r.diterima ? 'info' : 'peringatan', judul: r.diterima ? 'Manual Feed diterima' : `Manual Feed DITOLAK · ${ms(r.latensiMs)}`, isi: r.alasan });
      setKecepatan(60);
    },
  },
  {
    pilar: 'Security Gateway', judul: 'Serangan DoS & isolasi otomatis', dtk: 26,
    narasi: 'Node Kolam 3 dibanjiri paket. Aturan laju + Isolation Forest mendeteksi anomali, gateway meng-isolasi node ke VLAN karantina, aktuator tetap aman lewat failsafe lokal. Tidak ada IP publik yang terekspos.',
    jalankan: ({ sim, aksi, setKecepatan }) => { aksi.navigasi('keamanan'); sim.skenario('banjirDos', Math.min(3, sim.kolam.length)); sim.skenario('bruteForceDecoy'); setKecepatan(60); },
  },
  {
    pilar: 'Siklus Limbah', judul: 'Corong anti-mampet & Max Cycle', dtk: 30,
    narasi: 'Saringan mampet → debit waterflow anjlok → katup bawah menutup, stirrer mengaduk, katup dibuka lagi. Setelah 2–3 siklus debit ≈ 0, sistem berhenti dan menandai pupuk padat siap panen; cairan menjadi bahan baku POC B2B.',
    jalankan: ({ sim, aksi, setKecepatan }) => { aksi.navigasi('limbah'); sim.skenario('mampetParah'); setKecepatan(60); },
  },
  {
    pilar: 'AI Prakiraan Cuaca', judul: 'Hujan deras ±90 menit lagi', dtk: 30,
    narasi: 'AI cuaca lokal (regresi logistik dari barometer, kelembapan, awan) memperingatkan hujan deras jauh sebelum turun: pH & suhu akan turun, DO berisiko anjlok. Aerasi dinaikkan antisipatif, porsi pakan 50% — tanpa API cuaca berbayar.',
    jalankan: ({ sim, aksi, setKecepatan }) => { aksi.navigasi('ai'); sim.skenario('hujanDeras'); setKecepatan(600); },
  },
  {
    pilar: 'Penutup', judul: 'KPI langsung dari twin', dtk: 18,
    narasi: 'Semua angka KPI—hemat pakan, mortalitas, latensi interlock, cakupan Device DNA, fungsi offline, limbah teralihkan—dihitung langsung dari simulasi, berdampingan dengan BOM & BEP PRD.',
    jalankan: ({ aksi, setKecepatan }) => { aksi.navigasi('bisnis'); setKecepatan(60); },
  },
];

export const DURASI_DEMO_DTK = LANGKAH_DEMO.reduce((s, l) => s + l.dtk, 0);
