// =============================================================
// status.js — Turunan status untuk app shell (fungsi murni, tanpa React):
// titik status navigasi, chip header (jam, cuaca, internet, keamanan),
// dan pemetaan notifikasi → tampilan. Semua defensif terhadap field
// kontrak simulasi yang belum ada (mesin sedang dikembangkan paralel).
// =============================================================
import { angka, jamMenit, malamHari, terhingga } from '../format.js';

/** Kategori notifikasi (KATEGORI_NOTIF) → id tampilan tujuan. */
export const TAMPILAN_KATEGORI = {
  air: 'budidaya',
  pakan: 'budidaya',
  koneksi: 'gateway',
  keamanan: 'keamanan',
  perangkat: 'keamanan',
  limbah: 'limbah',
  cuaca: 'ai',
  sistem: 'gateway',
};

/** Ikon per kategori notifikasi. */
export const IKON_KATEGORI = {
  air: 'tetes',
  pakan: 'pakan',
  koneksi: 'wifi',
  keamanan: 'perisai',
  perangkat: 'chip',
  limbah: 'limbah',
  cuaca: 'cuaca',
  sistem: 'server',
};

/** Nada lencana per level notifikasi (LEVEL_NOTIF). */
export const NADA_LEVEL = { info: 'info', aman: 'normal', peringatan: 'aerasi', kritis: 'cleaning' };

/**
 * Tampilan tujuan untuk sebuah notifikasi: `aksi.id` bila berupa id tampilan,
 * selain itu menurut kategori, cadangan 'notifikasi'.
 * @param {{aksi?:{id:string}, kategori?:string}} n
 * @param {Set<string>} idValid  himpunan id tampilan yang sah
 */
export function tampilanNotif(n, idValid) {
  const a = n?.aksi?.id;
  if (a && idValid?.has?.(a)) return a;
  const k = TAMPILAN_KATEGORI[n?.kategori];
  return k && (!idValid || idValid.has(k)) ? k : 'notifikasi';
}

/** Panggil method sim dengan aman (method bisa belum ada / melempar galat). */
export function panggilAman(sim, nama, ...arg) {
  try {
    return typeof sim?.[nama] === 'function' ? sim[nama](...arg) : undefined;
  } catch {
    return undefined;
  }
}

/** Daftar kolam yang pakannya sedang terkunci (sim.terkunci). */
export function kolamTerkunci(sim) {
  const kolam = Array.isArray(sim?.kolam) ? sim.kolam : [];
  return kolam.filter((k) => panggilAman(sim, 'terkunci', k) === true);
}

/** Ringkasan modul keamanan (getter bisa melempar saat mesin belum siap). */
export function ringkasanKeamanan(sim) {
  try {
    return sim?.keamanan?.ringkasan || null;
  } catch {
    return null;
  }
}

const LABEL_CUACA = {
  CERAH: 'Cerah',
  BERAWAN: 'Berawan',
  MENDUNG: 'Mendung',
  HUJAN_RINGAN: 'Hujan ringan',
  HUJAN_DERAS: 'Hujan deras',
};
const LABEL_PERINGATAN = {
  HUJAN_DERAS: 'Hujan deras',
  MENDUNG_EKSTREM: 'Mendung ekstrem',
  SUHU_DINGIN: 'Suhu dingin',
};

/** Label kondisi cuaca Indonesia. */
export function labelCuaca(kategori) {
  return LABEL_CUACA[kategori] || (kategori ? String(kategori).replace(/_/g, ' ').toLowerCase() : '—');
}

/** Ikon cuaca sesuai kategori & siang/malam. */
export function ikonCuaca(kategori, malam = false) {
  switch (kategori) {
    case 'HUJAN_DERAS':
      return 'petir';
    case 'HUJAN_RINGAN':
      return 'hujan';
    case 'MENDUNG':
      return 'awan';
    case 'BERAWAN':
      return malam ? 'awan' : 'cuaca';
    default:
      return malam ? 'bulan' : 'matahari';
  }
}

/** Teks peringatan cuaca ringkas: "Hujan deras ±1,5 jam lagi" / "Hujan deras berlangsung". */
export function teksPeringatan(p) {
  if (!p) return '';
  const jenis = LABEL_PERINGATAN[p.jenis] || labelCuaca(p.jenis);
  const m = p.mulaiDalamJam;
  if (terhingga(m) && m > 0.05) return `${jenis} ±${angka(m, m < 10 ? 1 : 0)} jam lagi`;
  return `${jenis} berlangsung`;
}

/**
 * Titik/lencana status per tampilan untuk sidebar & bar navigasi.
 * @returns {Record<string, {nada:string, label:string, angka?:number, kedip?:boolean}>}
 */
export function statusNavigasi(sim) {
  const hasil = {};
  if (!sim) return hasil;

  const terkunci = kolamTerkunci(sim);
  if (terkunci.length) {
    hasil.budidaya = { nada: 'cleaning', label: `${terkunci.length} kolam pakan terkunci` };
  } else if ((sim.kolam || []).some((k) => k?.fsm?.state && k.fsm.state !== 'NORMAL')) {
    hasil.budidaya = { nada: 'aerasi', label: 'Ada kolam di luar status NORMAL' };
  }

  const rk = ringkasanKeamanan(sim);
  if (rk?.insidenAktif > 0) hasil.keamanan = { nada: 'keamanan', label: `${rk.insidenAktif} insiden keamanan aktif`, kedip: true };
  else if (rk?.terisolasi > 0) hasil.keamanan = { nada: 'keamanan', label: `${rk.terisolasi} perangkat terisolasi` };
  else if (rk?.faultAktif > 0) hasil.keamanan = { nada: 'aerasi', label: `${rk.faultAktif} kerusakan perangkat terdeteksi` };

  const sl = sim.limbah?.state;
  if (sl === 'SLUDGE_HARVEST_READY') hasil.limbah = { nada: 'panen', label: 'Pupuk padat siap dipanen' };
  else if (sl === 'WASTE_ANTI_CLOGGING') hasil.limbah = { nada: 'limbah', label: 'Siklus anti-mampet aktif' };
  else if (sim.limbah?.tangkiPoc?.floatPenuh) hasil.limbah = { nada: 'aerasi', label: 'Tangki POC penuh' };

  const gw = sim.gateway;
  if (gw?.mpu?.status === 'HANG') hasil.gateway = { nada: 'cleaning', label: 'MPU hang — STM32 memegang kunci' };
  else if (gw?.internet && gw.internet.online === false) hasil.gateway = { nada: 'aerasi', label: 'Mode offline (data mengantre)' };

  if (sim.booting) hasil.perangkat = { nada: 'limbah', label: `Booting ${sim.booting.targetNama} (${Math.ceil(sim.booting.sisaDtk)} dtk)` };
  else if (gw?.mpu?.status === 'HANG') hasil.perangkat = { nada: 'cleaning', label: 'MPU hang — failsafe STM32 aktif' };
  else if (rk?.terisolasi > 0) hasil.perangkat = { nada: 'keamanan', label: `${rk.terisolasi} node ESP32 terisolasi` };
  else if (rk?.faultAktif > 0) hasil.perangkat = { nada: 'aerasi', label: `${rk.faultAktif} sensor bermasalah` };

  const pr = sim.cuaca?.peringatan;
  if (pr) hasil.ai = { nada: 'aerasi', label: `Peringatan: ${teksPeringatan(pr)}` };

  const notif = sim.notif;
  const belum = notif?.belumDibaca ?? 0;
  if (belum > 0) {
    let kritis = false;
    const daftar = Array.isArray(notif.daftar) ? notif.daftar : [];
    for (let i = 0; i < daftar.length && i < 200; i++) {
      if (!daftar[i].dibaca && daftar[i].level === 'kritis') {
        kritis = true;
        break;
      }
    }
    hasil.notifikasi = { nada: kritis ? 'cleaning' : 'limbah', angka: belum, label: `${belum} notifikasi belum dibaca` };
  }
  return hasil;
}

/**
 * Data chip header.
 * @returns {{jam:{teks:string, malam:boolean, hari:number, doc:number, jamMenit:string},
 *            cuaca:{ikon:string, teks:string, nada?:string, peringatan:string|null, judul:string},
 *            internet:{online:boolean, teks:string, nada:string, ikon:string, judul:string},
 *            keamanan:{teks:string, nada:string, ikon:string, kedip:boolean, judul:string}}}
 */
export function infoHeader(sim) {
  const t = sim?.t;
  const malam = malamHari(t);
  const hari = sim?.hari ?? 1;
  const doc = sim?.doc ?? '—';
  const jm = jamMenit(t);

  const k = sim?.cuaca?.kondisi || {};
  const pr = sim?.cuaca?.peringatan || null;
  const suhu = terhingga(k.suhuUdara) ? `${angka(k.suhuUdara, 0)} °C` : '';
  const teksCuaca = [labelCuaca(k.kategori), suhu].filter(Boolean).join(' · ');
  const cuaca = {
    ikon: pr ? 'peringatan' : ikonCuaca(k.kategori, malam),
    teks: pr ? teksPeringatan(pr) : teksCuaca,
    nada: pr ? 'aerasi' : undefined,
    peringatan: pr ? teksPeringatan(pr) : null,
    judul: `Cuaca kini: ${teksCuaca}${pr ? ` — PERINGATAN: ${teksPeringatan(pr)}` : ''} (klik untuk AI & Cuaca)`,
  };

  const net = sim?.gateway?.internet || {};
  const online = net.online !== false;
  const mbps = net.mbpsWan;
  const antrean = sim?.gateway?.cloud?.antrean;
  const internet = {
    online,
    ikon: online ? 'wifi' : 'wifi-mati',
    nada: online ? 'normal' : 'aerasi',
    teks: online
      ? `Online${terhingga(mbps) ? ` · ${angka(mbps, mbps < 10 ? 1 : 0)} Mbps` : ''}`
      : `Offline${terhingga(antrean) && antrean > 0 ? ` · ${angka(antrean, 0)} antre` : ''}`,
    judul: online
      ? `Internet online${terhingga(mbps) ? `, uplink ${angka(mbps, 1)} Mbps` : ''}${terhingga(net.latensiMs) ? `, latensi ${angka(net.latensiMs, 0)} ms` : ''} (klik untuk Gateway Lokal)`
      : 'Mode Offline — fungsi esensial tetap lokal, data mengantre ke cloud (klik untuk Gateway Lokal)',
  };

  const rk = ringkasanKeamanan(sim);
  let keamanan;
  if (rk?.insidenAktif > 0) {
    keamanan = { teks: `${rk.insidenAktif} insiden`, nada: 'keamanan', ikon: 'perisai-peringatan', kedip: true, judul: 'Insiden keamanan siber aktif (klik untuk Keamanan Siber)' };
  } else if (rk?.terisolasi > 0) {
    keamanan = { teks: `${rk.terisolasi} terisolasi`, nada: 'keamanan', ikon: 'perisai-peringatan', kedip: false, judul: 'Ada perangkat terisolasi (klik untuk Keamanan Siber)' };
  } else {
    const skor = rk?.skorKeamanan;
    keamanan = {
      teks: 'Aman',
      nada: 'normal',
      ikon: 'perisai-cek',
      kedip: false,
      judul: `Gateway aman${terhingga(skor) ? ` · skor ${skor}/100` : ''} · 0 eksposur IP publik (klik untuk Keamanan Siber)`,
    };
  }

  return {
    jam: { teks: `Hari ${hari} · DOC ${doc} · ${jm}`, malam, hari, doc, jamMenit: jm },
    cuaca,
    internet,
    keamanan,
  };
}
