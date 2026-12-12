// =============================================================
// Toast.jsx — Antrean toast ber-batas-laju + tumpukan tampilan.
// • tambah() memasukkan ke antrean; maksimal 1 toast baru per `jedaMs`
//   dan `maksTampil` sekaligus (yang tertua digeser keluar).
// • Bila antrean menumpuk (mis. timelapse cepat), sisa digabung menjadi
//   satu toast ringkasan "+N notifikasi lain".
// • Hilang otomatis ±6 dtk (berhenti saat kursor di atasnya), bisa diklik.
// =============================================================
import { useCallback, useEffect, useRef, useState } from 'react';
import Ikon from '../Ikon.jsx';

const IKON_LEVEL = { kritis: 'peringatan', peringatan: 'peringatan', aman: 'cek-lingkar', info: 'info' };
const NADA_LEVEL = { kritis: 'cleaning', peringatan: 'aerasi', aman: 'normal', info: 'info' };

/**
 * Hook antrean toast.
 * @param {{jedaMs?:number, maksTampil?:number, maksAntre?:number}} [opsi]
 * @returns {{daftar:object[], tambah:(t:{level?:string, judul:string, isi?:string, meta?:string, ikon?:string, nada?:string, tampilan?:string, notifId?:number})=>void,
 *            tutup:(id:number)=>void, bersihkan:()=>void}}
 */
export function useAntrianToast({ jedaMs = 900, maksTampil = 3, maksAntre = 4 } = {}) {
  const [daftar, setDaftar] = useState([]);
  const antrean = useRef([]);
  const tertelan = useRef(0); // jumlah toast yang digabung ke ringkasan
  const terakhir = useRef(0);
  const timer = useRef(null);
  const nomor = useRef(0);

  const pompa = useCallback(() => {
    timer.current = null;
    const kini = Date.now();
    const tunggu = jedaMs - (kini - terakhir.current);
    if (tunggu > 0) {
      timer.current = setTimeout(pompa, tunggu);
      return;
    }
    let item = antrean.current.shift();
    if (!item && tertelan.current > 0) {
      item = {
        id: ++nomor.current,
        level: 'info',
        judul: `+${tertelan.current} notifikasi lain`,
        isi: 'Banyak kejadian dalam waktu singkat. Buka Pusat Notifikasi untuk melihat semuanya.',
        tampilan: 'notifikasi',
        ringkasan: true,
      };
      tertelan.current = 0;
    }
    if (!item) return;
    terakhir.current = kini;
    setDaftar((d) => [...d, item].slice(-maksTampil));
    if (antrean.current.length || tertelan.current) timer.current = setTimeout(pompa, jedaMs);
  }, [jedaMs, maksTampil]);

  const tambah = useCallback(
    (t) => {
      if (!t || !t.judul) return;
      antrean.current.push({ id: ++nomor.current, level: 'info', ...t });
      while (antrean.current.length > maksAntre) {
        antrean.current.shift();
        tertelan.current += 1;
      }
      if (!timer.current) pompa();
    },
    [maksAntre, pompa],
  );

  const tutup = useCallback((id) => setDaftar((d) => d.filter((x) => x.id !== id)), []);
  const bersihkan = useCallback(() => {
    antrean.current = [];
    tertelan.current = 0;
    setDaftar([]);
  }, []);

  useEffect(() => () => timer.current && clearTimeout(timer.current), []);
  return { daftar, tambah, tutup, bersihkan };
}

/** Satu toast: timer hilang otomatis yang berhenti saat di-hover/fokus. */
function ItemToast({ toast, umurMs, onTutup, onKlik }) {
  const sisa = useRef(umurMs);
  const mulai = useRef(0);
  const timer = useRef(null);
  const [jeda, setJeda] = useState(false);

  useEffect(() => {
    if (jeda) return undefined;
    mulai.current = Date.now();
    timer.current = setTimeout(() => onTutup(toast.id), sisa.current);
    return () => {
      clearTimeout(timer.current);
      sisa.current = Math.max(800, sisa.current - (Date.now() - mulai.current));
    };
  }, [jeda, onTutup, toast.id]);

  const nada = toast.nada || NADA_LEVEL[toast.level] || 'info';
  const bisaKlik = Boolean(toast.tampilan && onKlik);
  return (
    <div
      className={`toast${bisaKlik ? ' bisa-klik' : ''}`}
      data-nada={nada}
      role={toast.level === 'kritis' ? 'alert' : 'status'}
      onMouseEnter={() => setJeda(true)}
      onMouseLeave={() => setJeda(false)}
      onFocus={() => setJeda(true)}
      onBlur={() => setJeda(false)}
      onClick={bisaKlik ? () => onKlik(toast) : undefined}
    >
      <span className="toast-ikon">
        <Ikon nama={toast.ikon || IKON_LEVEL[toast.level] || 'info'} ukuran={17} />
      </span>
      <div className="toast-teks">
        <div className="toast-judul">{toast.judul}</div>
        {toast.isi && <div className="toast-isi">{toast.isi}</div>}
        {(toast.meta || bisaKlik) && (
          <div className="toast-meta">
            {toast.meta}
            {toast.meta && bisaKlik ? ' · ' : ''}
            {bisaKlik && (
              <button
                type="button"
                className="toast-tautan"
                onClick={(e) => {
                  e.stopPropagation();
                  onKlik(toast);
                }}
              >
                {toast.labelAksi || 'Lihat detail'}
              </button>
            )}
          </div>
        )}
      </div>
      <button
        type="button"
        className="tombol hantu kecil ikon-saja toast-tutup"
        aria-label="Tutup notifikasi"
        title="Tutup"
        onClick={(e) => {
          e.stopPropagation();
          onTutup(toast.id);
        }}
      >
        <Ikon nama="tutup" ukuran={15} />
      </button>
      <span className="toast-waktu" data-jeda={jeda || undefined} style={{ animationDuration: `${umurMs}ms` }} aria-hidden="true" />
    </div>
  );
}

/**
 * Tumpukan toast (pojok kanan atas, di bawah header).
 * @param {{daftar:object[], onTutup:(id:number)=>void, onKlik?:(toast:object)=>void, umurMs?:number}} props
 */
export default function TumpukanToast({ daftar, onTutup, onKlik, umurMs = 6000 }) {
  return (
    <div className="toast-tumpuk" aria-live="polite" aria-relevant="additions">
      {daftar.map((t) => (
        <ItemToast key={t.id} toast={t} umurMs={umurMs} onTutup={onTutup} onKlik={onKlik} />
      ))}
    </div>
  );
}
