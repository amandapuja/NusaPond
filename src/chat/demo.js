// =============================================================
// demo.js — Tur Animasi Simulasi Klaster 4 Kolam Lingkaran (Digital Twin 3D).
// Tetap fokus di adegan 3D klaster 4 kolam: kamera terbang mendekat ke tiap
// kolam & unit pendukung sembari memicu animasi nyata di dalam kolam
// (pemberian pakan + respons biota, overfeeding → NH3 & kuras dasar,
// penolakan Manual Feed < 200 ms + gembok bergetar, dosing pH-Down,
// anti-mampet corong limbah, karantina siber DoS, hujan deras + aerasi).
// =============================================================
import { ms } from '../ui/format.js';

const kolamTarget = (sim, n) => Math.min(n, sim.kolam.length);

export const LANGKAH_DEMO = [
  {
    pilar: 'Klaster 4 Kolam',
    judul: 'Ikhtisar 4 kolam terpal lingkaran hidup',
    kamera: 'overview',
    fokusLabel: 'Klaster 4 Kolam',
    dtk: 14,
    narasi:
      'Selamat datang di Digital Twin NusaPond: 4 kolam bundar cekung (3 Udang Vaname & 1 Nila Salin) dengan biota berenang, batu aerator bergelembung, node ESP32 tepi kolam, unit pemisah limbah, serta Master Gateway Arduino UNO Q 4GB.',
    jalankan: ({ aksi, setKecepatan }) => {
      aksi.navigasi('twin');
      aksi.pilihKolam(1);
      setKecepatan(60);
    },
  },
  {
    pilar: 'Pakan & Biota',
    judul: 'Kolam 1 · Auto-feeder menebar pelet & udang berkumpul',
    kamera: 'kolam1',
    fokusLabel: 'Kolam 1 (Vaname)',
    dtk: 15,
    narasi:
      'Kamera mendekat ke Kolam 1 (NORMAL). Perintah pakan membuka servo MG996R: pelet jatuh dari corong feeder ke permukaan air yang beriak sementara udang Vaname berenang mendekat di bawah sebaran pakan.',
    jalankan: ({ sim, aksi, setKecepatan }) => {
      aksi.navigasi('twin');
      aksi.pilihKolam(1);
      setKecepatan(1);
      const r = sim.tekanPakanManual(1, 'dashboard');
      if (r.diterima) {
        aksi.toast({ level: 'aman', judul: `Kolam 1 · Pakan ${r.gram} g ditebar`, isi: 'Servo terbuka sesuai porsi AI 100% — amati pelet jatuh & respons biota.' });
      }
    },
  },
  {
    pilar: 'Safety Interlock',
    judul: 'Kolam 2 · Overfeeding → NH₃ naik & kuras dasar otomatis',
    kamera: 'kolam2',
    fokusLabel: 'Kolam 2 (Vaname)',
    dtk: 18,
    narasi:
      'Skenario pakan berlebih di Kolam 2. Sisa pakan mengendap di dasar cekung, air mulai keruh kecokelatan, model GBDT memprediksi risiko NH₃ ≥ 0,70 → FSM masuk CLEANING, gembok 3D merah muncul & pipa drain menyalurkan endapan ke unit limbah.',
    jalankan: ({ sim, aksi, setKecepatan }) => {
      const id = kolamTarget(sim, 2);
      aksi.navigasi('twin');
      aksi.pilihKolam(id);
      sim.skenario('pakanBerlebih', id, { faktor: 3.5 });
      // Majukan sebentar agar perubahan warna air, endapan, & pemicu CLEANING langsung terlihat
      const k = sim.cariKolam(id);
      for (let step = 0; step < 10 && k && !sim.terkunci(k); step++) sim.maju(900);
      setKecepatan(600);
    },
  },
  {
    pilar: 'Interlock 3 Lapis',
    judul: 'Kolam 2 · Tombol Manual Feed ditolak < 200 ms',
    kamera: 'kolam2',
    fokusLabel: 'Kolam 2 (Terkunci)',
    dtk: 15,
    narasi:
      'Operator mencoba menekan tombol fisik Manual Feed saat Kolam 2 sedang terkunci. STM32 + MPU + ESP32 menolak dalam hitungan milidetik: gembok 3D bergetar memancarkan gelombang merah & servo pakan tetap tertutup rapat.',
    jalankan: ({ sim, aksi, setKecepatan }) => {
      const id = kolamTarget(sim, 2);
      aksi.navigasi('twin');
      aksi.pilihKolam(id);
      const k = sim.cariKolam(id);
      for (let step = 0; step < 16 && k && !sim.terkunci(k); step++) sim.maju(900);
      setKecepatan(60);
      const r = sim.tekanPakanManual(id, 'fisik');
      aksi.toast({
        level: r.diterima ? 'info' : 'peringatan',
        judul: r.diterima ? 'Manual Feed diterima' : `Manual Feed DITOLAK · ${ms(r.latensiMs)}`,
        isi: r.alasan,
      });
    },
  },
  {
    pilar: 'Stabilisasi pH',
    judul: 'Kolam 1 · Ledakan alga & tetesan dosing pH-Down',
    kamera: 'kolam1',
    fokusLabel: 'Kolam 1 (pH Recovery)',
    dtk: 17,
    narasi:
      'Fotosintesis ledakan alga mendorong pH Kolam 1 melampaui batas aman (> 8,5). FSM otomatis masuk PH_RECOVERY, mengunci pakan, dan menyalakan pompa pH-Down: tetesan ungu bercahaya jatuh dari botol dosing tepi kolam.',
    jalankan: ({ sim, aksi, setKecepatan }) => {
      aksi.navigasi('twin');
      aksi.pilihKolam(1);
      sim.skenario('bloomAlga', 1);
      const k = sim.cariKolam(1);
      // Jika sedang malam atau belum menembus ambang, dorong hingga PH_RECOVERY/dosing tampak
      for (let step = 0; step < 24 && k && k.fsm.state !== 'PH_RECOVERY' && !k.akt.pompaDown; step++) {
        sim.maju(1200);
      }
      setKecepatan(60);
    },
  },
  {
    pilar: 'Siklus Limbah',
    judul: 'Unit Pemisah Limbah · Corong anti-mampet & tangki POC',
    kamera: 'limbah',
    fokusLabel: 'Unit Limbah',
    dtk: 18,
    narasi:
      'Lumpur dasar dari kolam masuk ke corong pemisah. Saat saringan mampet dan debit waterflow anjlok, katup bawah menutup (merah) lalu baling-baling pengaduk berputar memecah sumbatan. Filtrat menetes menjadi bahan POC dan padatan masuk keranjang pupuk.',
    jalankan: ({ sim, aksi, setKecepatan }) => {
      aksi.navigasi('twin');
      sim.skenario('mampetParah');
      sim.maju(90);
      setKecepatan(60);
    },
  },
  {
    pilar: 'Keamanan Siber',
    judul: 'Kolam 3 · Serangan DoS & cincin karantina VLAN otomatis',
    kamera: 'kolam3',
    fokusLabel: 'Kolam 3 (Isolasi)',
    dtk: 18,
    narasi:
      'Node Kolam 3 dibanjiri paket DoS. Gateway UNO Q mendeteksi anomali, memunculkan cincin karantina merah berkedip mengelilingi Kolam 3, memblokir paket MQTT berbahaya di tengah jalur, dan menahan pakan lewat failsafe lokal ESP32.',
    jalankan: ({ sim, aksi, setKecepatan }) => {
      const id = kolamTarget(sim, 3);
      aksi.navigasi('twin');
      aksi.pilihKolam(id);
      sim.skenario('banjirDos', id);
      sim.skenario('bruteForceDecoy');
      sim.maju(30);
      setKecepatan(60);
    },
  },
  {
    pilar: 'AI Cuaca Lokal',
    judul: 'Kolam 4 · Hujan deras turun & aerator naik ke MAKS',
    kamera: 'cuaca',
    fokusLabel: 'Kolam 4 & Cuaca',
    dtk: 18,
    narasi:
      'AI prakiraan cuaca lokal mendeteksi awan mendung & hujan deras tanpa API berbayar. Hujan mengguyur klaster, batu aerator di Kolam 4 otomatis naik ke mode MAKS menyemburkan kolom gelembung padat, sementara porsi pakan dipangkas 50%.',
    jalankan: ({ sim, aksi, setKecepatan }) => {
      const id = kolamTarget(sim, 4);
      aksi.navigasi('twin');
      aksi.pilihKolam(id);
      sim.skenario('hujanDeras');
      // Dorong hingga curah hujan mulai turun di adegan 3D
      for (let step = 0; step < 18 && (sim.cuaca.kondisi.hujanMmJam || 0) < 1; step++) {
        sim.maju(600);
      }
      setKecepatan(120);
    },
  },
  {
    pilar: 'Ekosistem Terpadu',
    judul: 'Seluruh klaster 4 kolam & KPI real-time',
    kamera: 'overview',
    fokusLabel: 'Klaster 4 Kolam',
    dtk: 14,
    narasi:
      'Kamera kembali ke tampilan penuh 4 kolam lingkaran. Seluruh KPI—hemat pakan, proyeksi mortalitas, latensi interlock < 200 ms, skor keamanan, dan nilai limbah POC—dihitung langsung dari simulasi klaster yang baru berjalan.',
    jalankan: ({ aksi, setKecepatan }) => {
      aksi.navigasi('twin');
      setKecepatan(60);
    },
  },
];

export const DURASI_DEMO_DTK = LANGKAH_DEMO.reduce((s, l) => s + l.dtk, 0);
