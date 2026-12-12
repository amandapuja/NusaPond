// =============================================================
// notifikasi.js — Pusat Notifikasi Terpadu (PRD FR-18)
// Satu hub untuk semua modul: kualitas air, pakan/interlock, koneksi
// gateway (Online/Offline & Mbps), keamanan siber, kerusakan perangkat,
// limbah/panen, cuaca, dan sistem. Notifikasi berulang dengan `kunci`
// yang sama dalam jendela waktu digabung (jumlah++) agar tidak membanjir.
// =============================================================
import { LEVEL_NOTIF } from './konstanta.js';

const PERINGKAT = Object.fromEntries(LEVEL_NOTIF.map((l, i) => [l, i]));

function levelTertinggi(a, b) {
  return (PERINGKAT[b] ?? 0) > (PERINGKAT[a] ?? 0) ? b : a;
}

export class NotifikasiHub {
  /** @param {() => number} waktu fungsi pemberi waktu simulasi (detik) */
  constructor(waktu) {
    this.waktu = waktu;
    this.daftar = []; // terbaru di depan
    this.nomor = 0;
    this.versi = 0;
    this.pendengar = new Set();
  }

  /**
   * Tambah notifikasi.
   * @param {{kategori?:string, level?:'info'|'aman'|'peringatan'|'kritis', judul:string, isi?:string,
   *          sumber?:string|null, kolamId?:number|null, kunci?:string|null, aksi?:{id:string,label:string}|null,
   *          jendelaDtk?:number}} n
   */
  tambah(n) {
    const t = this.waktu();
    const {
      kategori = 'sistem', level = 'info', judul, isi = '', sumber = null, kolamId = null,
      kunci = null, aksi = null, jendelaDtk = 900,
    } = n;
    if (kunci) {
      const ada = this.daftar.find((x) => x.kunci === kunci && !x.selesai && t - x.tTerakhir <= jendelaDtk);
      if (ada) {
        ada.jumlah += 1;
        ada.tTerakhir = t;
        if (isi) ada.isi = isi;
        if (judul) ada.judul = judul;
        ada.level = levelTertinggi(ada.level, level);
        ada.dibaca = false;
        this.versi++;
        return ada;
      }
    }
    const baru = {
      id: ++this.nomor, t, tTerakhir: t, kategori, level, judul, isi, sumber, kolamId,
      kunci, aksi, jumlah: 1, dibaca: false, selesai: false,
    };
    this.daftar.unshift(baru);
    if (this.daftar.length > 500) this.daftar.pop();
    this.versi++;
    for (const f of this.pendengar) {
      try { f(baru); } catch { /* pendengar UI tidak boleh merusak simulasi */ }
    }
    return baru;
  }

  /** Tandai kondisi berkunci sudah pulih (mis. sensor normal kembali). */
  selesaikan(kunci, catatan) {
    let ada = false;
    for (const x of this.daftar) {
      if (x.kunci === kunci && !x.selesai) {
        x.selesai = true;
        x.tSelesai = this.waktu();
        if (catatan) x.catatanSelesai = catatan;
        ada = true;
      }
    }
    if (ada) this.versi++;
    return ada;
  }

  tandaiDibaca(id) {
    const x = this.daftar.find((n) => n.id === id);
    if (x && !x.dibaca) { x.dibaca = true; this.versi++; }
  }

  tandaiSemuaDibaca(kategori = null) {
    for (const x of this.daftar) if (!kategori || x.kategori === kategori) x.dibaca = true;
    this.versi++;
  }

  get belumDibaca() {
    let n = 0;
    for (const x of this.daftar) if (!x.dibaca) n++;
    return n;
  }

  /** @returns {Record<string,{total:number,belumDibaca:number,kritis:number}>} */
  hitungPerKategori() {
    const h = {};
    for (const x of this.daftar) {
      const k = (h[x.kategori] ||= { total: 0, belumDibaca: 0, kritis: 0 });
      k.total++;
      if (!x.dibaca) k.belumDibaca++;
      if (x.level === 'kritis') k.kritis++;
    }
    return h;
  }

  saring({ kategori = null, level = null, belumDibaca = false, aktifSaja = false } = {}) {
    return this.daftar.filter((x) => (!kategori || x.kategori === kategori)
      && (!level || x.level === level)
      && (!belumDibaca || !x.dibaca)
      && (!aktifSaja || !x.selesai));
  }

  dengarkan(f) {
    this.pendengar.add(f);
    return () => this.pendengar.delete(f);
  }
}
