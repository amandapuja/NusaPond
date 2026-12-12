// =============================================================
// Tabs.jsx — Daftar tab (role=tablist) dengan navigasi panah.
// Panel isi dirender sendiri oleh pemanggil berdasarkan `aktif`.
// =============================================================
import { useRef } from 'react';
import Ikon from './Ikon.jsx';

/**
 * @param {object} props
 * @param {Array<{id:string, label:import('react').ReactNode, ikon?:string, lencana?:import('react').ReactNode, nonaktif?:boolean}>} props.tab
 * @param {string} props.aktif                id tab aktif
 * @param {(id:string)=>void} props.onUbah
 * @param {string} [props.ariaLabel]
 * @param {string} [props.idPrefix]           prefiks id untuk aria-controls (panel: `${idPrefix}-panel-${id}`)
 */
export default function Tabs({ tab = [], aktif, onUbah, ariaLabel, idPrefix, className = '' }) {
  const ref = useRef(null);
  const pindah = (arah) => {
    const daftar = tab.filter((t) => !t.nonaktif);
    if (!daftar.length) return;
    const i = Math.max(0, daftar.findIndex((t) => t.id === aktif));
    const berikut = daftar[(i + arah + daftar.length) % daftar.length];
    onUbah?.(berikut.id);
    ref.current?.querySelector(`[data-tab="${berikut.id}"]`)?.focus();
  };
  return (
    <div
      ref={ref}
      className={`tab-daftar ${className}`.trim()}
      role="tablist"
      aria-label={ariaLabel}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          pindah(1);
        } else if (e.key === 'ArrowLeft') {
          e.preventDefault();
          pindah(-1);
        }
      }}
    >
      {tab.map((t) => {
        const dipilih = t.id === aktif;
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            className="tab"
            data-tab={t.id}
            id={idPrefix ? `${idPrefix}-tab-${t.id}` : undefined}
            aria-controls={idPrefix ? `${idPrefix}-panel-${t.id}` : undefined}
            aria-selected={dipilih}
            tabIndex={dipilih ? 0 : -1}
            disabled={t.nonaktif}
            onClick={() => onUbah?.(t.id)}
          >
            {t.ikon && <Ikon nama={t.ikon} ukuran={16} />}
            {t.label}
            {t.lencana}
          </button>
        );
      })}
    </div>
  );
}

export { Tabs };
