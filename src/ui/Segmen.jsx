// =============================================================
// Segmen.jsx — Kontrol pilihan tunggal bersegmen (role=radiogroup).
// Panah kiri/kanan memindah pilihan (pola WAI-ARIA radio group).
// =============================================================
import { useId, useRef } from 'react';
import Ikon from './Ikon.jsx';

/**
 * @param {object} props
 * @param {Array<string|number|{nilai:any, label?:import('react').ReactNode, ikon?:string, titik?:string, nonaktif?:boolean, title?:string}>} props.opsi
 *        daftar opsi; `titik` = nada titik status kecil di depan label
 * @param {any} props.nilai                 nilai terpilih
 * @param {(nilai:any)=>void} props.onUbah  dipanggil saat pilihan berubah
 * @param {'kecil'} [props.ukuran]
 * @param {boolean} [props.penuh]           lebar penuh, opsi sama lebar
 * @param {string} [props.label]            label terlihat di atas segmen
 * @param {string} [props.ariaLabel]        label aksesibel bila tanpa label terlihat
 */
export default function Segmen({ opsi = [], nilai, onUbah, ukuran, penuh, label, ariaLabel, className = '' }) {
  const idLabel = useId();
  const ref = useRef(null);
  const daftar = opsi.map((o) => (typeof o === 'object' && o !== null ? o : { nilai: o, label: String(o) }));
  const aktifIdx = daftar.findIndex((o) => o.nilai === nilai);

  const pindah = (arah) => {
    if (!daftar.length) return;
    let i = aktifIdx < 0 ? 0 : aktifIdx;
    for (let n = 0; n < daftar.length; n++) {
      i = (i + arah + daftar.length) % daftar.length;
      if (!daftar[i].nonaktif) break;
    }
    onUbah?.(daftar[i].nilai);
    const tombol = ref.current?.querySelectorAll('[role="radio"]')[i];
    tombol?.focus();
  };

  return (
    <div className={className || undefined}>
      {label && (
        <span className="segmen-label" id={idLabel}>
          {label}
        </span>
      )}
      <div
        ref={ref}
        className={['segmen', ukuran, penuh && 'penuh'].filter(Boolean).join(' ')}
        role="radiogroup"
        aria-labelledby={label ? idLabel : undefined}
        aria-label={!label ? ariaLabel : undefined}
        onKeyDown={(e) => {
          if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
            e.preventDefault();
            pindah(1);
          } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
            e.preventDefault();
            pindah(-1);
          }
        }}
      >
        {daftar.map((o, i) => {
          const dipilih = o.nilai === nilai;
          return (
            <button
              key={String(o.nilai)}
              type="button"
              role="radio"
              aria-checked={dipilih}
              tabIndex={dipilih || (aktifIdx < 0 && i === 0) ? 0 : -1}
              className="segmen-opsi"
              disabled={o.nonaktif}
              title={o.title}
              onClick={() => !dipilih && onUbah?.(o.nilai)}
            >
              {o.titik && <span className="titik" data-nada={o.titik} aria-hidden="true" />}
              {o.ikon && <Ikon nama={o.ikon} ukuran={ukuran === 'kecil' ? 13 : 15} />}
              {o.label ?? String(o.nilai)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export { Segmen };
