// =============================================================
// otak.js — Asisten lokal berbasis aturan (tanpa API/LLM, tanpa internet).
// jawab(teks, {sim, aksi, idKolam}) → { teks, saran? }
// =============================================================
import { angka, persenDari, hariJam, ms } from '../ui/format.js';
import { DAFTAR_SKENARIO, INFO_STATE } from '../sim/konstanta.js';
import { teksPeringatan, labelCuaca } from '../ui/shell/status.js';
import { INFO_MODEL } from '../ai/risiko.js';

const NAV = [
  { id: 'twin', kata: ['twin', '3d', 'digital twin', 'peta', 'beranda'] },
  { id: 'budidaya', kata: ['budidaya', 'interlock', 'fsm', 'kualitas air'] },
  { id: 'ai', kata: ['ai', 'cuaca', 'model', 'prakiraan'] },
  { id: 'keamanan', kata: ['keamanan', 'siber', 'security', 'dna'] },
  { id: 'limbah', kata: ['limbah', 'corong', 'poc', 'pupuk'] },
  { id: 'gateway', kata: ['gateway', 'layar', 'lcd', 'tft', 'buzzer'] },
  { id: 'perangkat', kata: ['perangkat', 'skematik', 'wokwi', 'uno q', 'esp32', 'wiring', 'pcb', 'rangkaian'] },
  { id: 'kalibrasi', kata: ['kalibrasi', 'calibration'] },
  { id: 'notifikasi', kata: ['notifikasi', 'notif', 'pemberitahuan'] },
  { id: 'bisnis', kata: ['bisnis', 'bom', 'bep', 'kpi', 'arsitektur', 'biaya'] },
];

// kata kunci → id skenario (urut: paling spesifik dulu)
const SKENARIO_KATA = [
  ['pakanBerlebih', ['overfeed', 'pakan berlebih', 'kebanyakan pakan']],
  ['bloomAlga', ['alga', 'bloom']],
  ['aeratorMati', ['aerator mati', 'pompa udara mati', 'aerator rusak']],
  ['sensorNull', ['sensor null', 'ph null', 'sensor mati']],
  ['sensorEkstrem', ['tds ekstrem', 'sensor ekstrem']],
  ['biofouling', ['lumut', 'biofouling', 'berlumut']],
  ['nodeOffline', ['node offline', 'esp32 offline', 'lwt']],
  ['mpuHang', ['mpu hang', 'hang', 'reboot']],
  ['hujanDeras', ['hujan deras', 'badai', 'hujan']],
  ['mendungPanjang', ['mendung']],
  ['cuacaCerah', ['cerah']],
  ['mampetParah', ['mampet', 'sumbat']],
  ['tangkiPocPenuh', ['tangki penuh', 'poc penuh']],
  ['portScan', ['port scan', 'pindai port', 'scan']],
  ['perangkatAsing', ['perangkat asing', 'mac kloning', 'kloning']],
  ['injeksiMqtt', ['injeksi', 'mqtt palsu']],
  ['banjirDos', ['dos', 'ddos', 'banjir paket', 'flood']],
  ['eksfiltrasi', ['eksfiltrasi', 'bocor data', 'kebocoran']],
  ['bruteForceDecoy', ['brute', 'telnet', 'decoy', 'honeypot']],
  ['firmwareTidakSah', ['firmware', 'ota']],
];

function angkaKolam(t, sim, cadangan) {
  const m = t.match(/(?:kolam|k)\s*(\d)/);
  const n = m ? Number(m[1]) : cadangan;
  return sim.kolam.some((k) => k.id === n) ? n : sim.kolam[0].id;
}

function ringkasKolam(sim, k) {
  const u = k.ukur;
  const st = INFO_STATE[k.fsm.state]?.label || k.fsm.state;
  const d = sim.adaDo ? `DO ${u.do == null ? 'NULL' : angka(u.do, 1)} mg/L, ` : '';
  return `${k.nama} (${k.profil.nama}) — ${st}. ${d}pH ${u.ph == null ? 'NULL' : angka(u.ph, 2)}, TDS ${u.tds == null ? 'NULL' : angka(u.tds, 0)} ppm, suhu ${angka(u.suhu, 1)} °C, risiko NH₃ ${angka(k.ai.risiko, 2)}, porsi pakan ${sim.porsiEfektif(k).label}${sim.terkunci(k) ? ` (TERKUNCI: ${sim.alasanKunci(k)})` : ''}.`;
}

export const SARAN_AWAL = ['Status semua kolam', 'Prakiraan cuaca', 'Beri pakan kolam 1', 'Simulasikan overfeeding kolam 2', 'Putus internet', 'Jalankan Tur 4 Kolam'];

export function jawab(masukan, { sim, aksi, idKolam }) {
  const t = String(masukan || '').toLowerCase().trim();
  if (!t) return { teks: 'Tulis pertanyaan atau perintah, misalnya “status kolam 2”.' };

  if (/^(halo|hai|hi|pagi|siang|sore|malam)\b/.test(t) || t.includes('bantuan') || t.includes('help') || t === '?') {
    return {
      teks: 'Halo! Saya asisten lokal (berbasis aturan, berjalan di perangkat, tanpa API berbayar). Saya bisa: melaporkan status kolam, memberi pakan (lewat interlock), mengatur target pH, memicu skenario uji, memutus/menyambung internet, panen pupuk & jual POC, membaca prakiraan cuaca, dan membuka tampilan.',
      saran: SARAN_AWAL,
    };
  }

  if (t.includes('demo') || /\btur\b/.test(t) || t.includes('tour')) {
    if (t.includes('henti') || t.includes('stop')) { aksi.hentikanDemo(); return { teks: 'Tur Animasi 4 Kolam dihentikan.' }; }
    aksi.jalankanDemo();
    return { teks: 'Tur Animasi Klaster 4 Kolam dimulai di Digital Twin 3D. Kamera akan mendekat ke tiap kolam untuk menampilkan animasi simulasi secara langsung.' };
  }

  // Skip booting komoditas
  if (t.includes('skip') && t.includes('boot')) {
    if (aksi.booting) {
      aksi.skipBooting();
      return { teks: 'Booting komoditas dilewati — profil baru langsung aktif.' };
    }
    return { teks: 'Tidak ada proses booting komoditas yang sedang berlangsung.' };
  }

  // Perintah langsung ke Perangkat & Skematik 3D (X-Ray / Skematik ESP32 / UNO Q 3D)
  if (t.includes('x-ray') || t.includes('xray')) {
    const aktif = !/(mati|tutup|off|nonaktif)/.test(t);
    aksi.bukaPerangkat({ ruang: 'kolam', xray: aktif });
    return { teks: aktif ? 'Membuka Node Kolam 3D dengan mode X-Ray Wiring ESP32 aktif.' : 'Membuka Node Kolam 3D dengan mode X-Ray dimatikan.', saran: ['Buka skematik ESP32', 'Buka gateway UNO Q 3D'] };
  }
  if (/(uno\s*q|gateway\s*3d|dual.?brain)/.test(t)) {
    aksi.bukaPerangkat({ ruang: 'gateway' });
    return { teks: 'Membuka Skematik 3D Master Smart Security Gateway Arduino UNO Q 4GB (Dual-Brain + TFT 3,5–5" + 4 LED FR-15).', saran: ['Simulasikan MPU hang', 'Buka skematik ESP32'] };
  }
  if (/(skematik|wokwi|wiring|rangkaian|pcb)/.test(t)) {
    aksi.bukaPerangkat({ ruang: 'skematik' });
    return { teks: 'Membuka Skematik 3D Node ESP32 (27 komponen BOM 8.2: ADS1115 16-bit, MOSFET TDS, DS18B20, JSN-SR04T, DO, Aerator & Relay).', saran: ['Buka gateway UNO Q 3D', 'Aktifkan X-Ray'] };
  }

  // Internet
  if (t.includes('internet') || t.includes('offline') || t.includes('online')) {
    const putus = /(putus|matikan|offline|cabut)/.test(t);
    const sambung = /(sambung|nyalakan|online|pulih)/.test(t);
    if (putus || sambung) {
      sim.aturInternet(!putus);
      aksi.segarkan();
      return { teks: putus ? 'Internet diputus. Gateway tetap menjalankan AI, interlock, dosing pH & unit limbah secara lokal; data mengantre untuk cloud.' : `Internet tersambung kembali — ${sim.gateway.cloud.antrean} pesan antrean dikirim ulang.`, saran: ['Buka gateway'] };
    }
  }

  // Pakan manual
  if (/(beri|kasih|tebar).*pakan|manual feed|feed/.test(t) && !t.includes('overfeed') && !t.includes('berlebih')) {
    const id = angkaKolam(t, sim, idKolam);
    const r = sim.tekanPakanManual(id, 'dashboard');
    aksi.segarkan();
    return { teks: r.diterima ? `Kolam ${id}: pakan manual DITERIMA (${angka(r.gram, 0)} g). ${r.alasan}` : `Kolam ${id}: pakan manual DITOLAK dalam ${ms(r.latensiMs)} — ${r.alasan}`, saran: [`Status kolam ${id}`] };
  }

  // Target pH
  const mPh = t.match(/ph[^0-9]*(?:kolam\s*\d\s*)?(?:ke|jadi|=|target)?\s*(\d+[.,]?\d*)/);
  if ((t.includes('target') || t.includes('atur') || t.includes('set')) && t.includes('ph') && mPh) {
    const id = angkaKolam(t, sim, idKolam);
    const v = Number(mPh[1].replace(',', '.'));
    const k = sim.cariKolam(id);
    const A = k.profil.ambang;
    if (!(v >= A.PH_TARGET_MIN && v <= A.PH_TARGET_MAX)) return { teks: `Target pH ${k.profil.nama} harus ${angka(A.PH_TARGET_MIN, 1)}–${angka(A.PH_TARGET_MAX, 1)}.` };
    sim.aturTargetPh(id, v);
    aksi.segarkan();
    return { teks: `Target pH Kolam ${id} diatur ke ${angka(v, 2)}. Dosing pump (maks 4 dtk/siklus) akan menyesuaikan secara bertahap.` };
  }

  // Limbah: panen / jual
  if (t.includes('panen')) {
    const r = sim.panenPupukPadat();
    aksi.segarkan();
    return { teks: r.ok ? `Pupuk padat dipanen ${angka(r.kg, 1)} kg (± ${angka(r.rp, 0)} rupiah, asumsi harga).` : `Belum bisa panen: ${r.alasan}` };
  }
  if (t.includes('jual')) {
    const r = sim.jualPoc();
    aksi.segarkan();
    return { teks: r.ok ? `POC terjual ${angka(r.liter, 0)} L ke mitra B2B (± ${angka(r.rp, 0)} rupiah, asumsi harga).` : `Penjualan POC ditolak: ${r.alasan}` };
  }

  // Skenario
  if (/(simulasi|picu|skenario|serang|uji|coba|trigger|matikan|rusak)/.test(t) || SKENARIO_KATA.some(([, kata]) => kata.some((w) => w.length > 5 && t.includes(w)))) {
    const hit = SKENARIO_KATA.find(([, kata]) => kata.some((w) => t.includes(w)));
    if (hit) {
      const def = DAFTAR_SKENARIO.find((s) => s.id === hit[0]);
      const id = angkaKolam(t, sim, idKolam);
      const r = sim.skenario(def.id, def.target === 'kolam' ? id : null);
      aksi.segarkan();
      const tujuan = { air: 'budidaya', perangkat: 'keamanan', sistem: 'gateway', koneksi: 'gateway', cuaca: 'ai', limbah: 'limbah', keamanan: 'keamanan' }[def.kategori];
      return { teks: `${r.ok ? 'Skenario dijalankan' : 'Skenario gagal'}: ${def.label}${r.kolam ? ` (Kolam ${r.kolam})` : ''}. ${r.pesan}`, saran: tujuan ? [`Buka ${tujuan}`] : undefined };
    }
  }

  // Cuaca
  if (t.includes('cuaca') || t.includes('hujan') || t.includes('prakira')) {
    const c = sim.cuaca;
    const p = c.peringatan;
    const rp = c.ringkasPrakiraan;
    return {
      teks: `Kini ${labelCuaca(c.kondisi.kategori)}, ${angka(c.kondisi.suhuUdara, 1)} °C, tekanan ${angka(c.kondisi.tekananHpa, 1)} hPa. Peluang hujan 3 jam ${persenDari(rp.peluangHujan3j, 0)}, hujan deras ${persenDari(rp.peluangDeras3j, 0)}. ${p ? `PERINGATAN: ${teksPeringatan(p)} — ${(p.rekomendasi || [])[0] || ''}` : 'Tidak ada peringatan aktif.'} Model: regresi logistik lokal, biaya API Rp0.`,
      saran: ['Buka ai'],
    };
  }

  // KPI / model
  if (t.includes('kpi') || t.includes('f1') || t.includes('akurasi')) {
    const k = sim.kpi();
    return { teks: `KPI twin: hemat pakan ${angka(k.penghematanPakanPersen, 1)}%, mortalitas proyeksi ${angka(k.mortalitasProyeksiPersen.sistem, 2)}% (konvensional ${angka(k.mortalitasProyeksiPersen.pembanding, 2)}%), F1 model NH₃ ${angka(INFO_MODEL.metrik?.f1, 3)} (target 0,88), interlock maks ${k.interlock.n ? ms(k.interlock.maksMs) : 'belum diuji'}, limbah teralihkan ${angka(k.limbahTeralihkanPersen, 0)}%.`, saran: ['Buka bisnis'] };
  }

  // Keamanan ringkas
  if (t.includes('aman') && (t.includes('siber') || t.includes('jaringan') || t.includes('keamanan'))) {
    const r = sim.keamanan.ringkasan;
    return { teks: `Skor keamanan ${r.skorKeamanan}/100: ${r.insidenAktif} insiden aktif, ${r.terisolasi} node terisolasi, eksposur IP publik ${r.eksposurPublik}, cakupan Device DNA ${r.cakupanDna}%.`, saran: ['Buka keamanan'] };
  }

  // Navigasi
  if (/(buka|ke |lihat|tampilkan|pindah)/.test(t)) {
    const cocok = (w) => (w.length <= 3 ? new RegExp(`(^|\\s)${w}(\\s|$)`).test(t) : t.includes(w));
    const nav = NAV.find((n) => n.kata.some(cocok));
    if (nav) { aksi.navigasi(nav.id); return { teks: `Membuka tampilan ${nav.id}.` }; }
  }

  // Status
  if (t.includes('status') || t.includes('kondisi') || t.includes('kolam') || t.includes('ph') || t.includes('do ')) {
    const m = t.match(/(?:kolam|k)\s*(\d)/);
    if (m) return { teks: ringkasKolam(sim, sim.cariKolam(angkaKolam(t, sim, idKolam))) };
    return { teks: `${hariJam(sim.t)} · ${sim.skala.nama}.\n${sim.kolam.map((k) => `• ${ringkasKolam(sim, k)}`).join('\n')}` };
  }

  return { teks: 'Maaf, saya belum paham. Coba: “status kolam 1”, “beri pakan kolam 2”, “atur pH kolam 1 ke 7,9”, “simulasikan hujan deras”, “serang DoS kolam 3”, “putus internet”, “panen pupuk”, “buka limbah”.', saran: SARAN_AWAL };
}
