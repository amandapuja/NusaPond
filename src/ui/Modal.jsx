// =============================================================
// Modal.jsx — Dialog modal (portal ke <body>), Esc menutup, fokus
// dipindah ke dialog lalu dikembalikan saat ditutup, gulir latar dikunci.
// =============================================================
import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import Ikon from './Ikon.jsx';
import Tombol from './Tombol.jsx';

/**
 * @param {object} props
 * @param {boolean} props.terbuka
 * @param {()=>void} props.onTutup
 * @param {import('react').ReactNode} [props.judul]
 * @param {import('react').ReactNode} [props.sub]
 * @param {string} [props.ikon]            ikon di kiri judul
 * @param {import('react').ReactNode} [props.kaki]  area tombol di bawah
 * @param {number} [props.lebar=560]       lebar maksimum px
 * @param {boolean} [props.tutupLatar=true] klik latar menutup modal
 */
export default function Modal({ terbuka, onTutup, judul, sub, ikon, kaki, lebar = 560, tutupLatar = true, children, className = '' }) {
  const idJudul = useId();
  const refDialog = useRef(null);
  const refSebelum = useRef(null);
  const refTutup = useRef(onTutup);
  refTutup.current = onTutup;

  useEffect(() => {
    if (!terbuka) return undefined;
    refSebelum.current = document.activeElement;
    const overflowLama = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const fokusPertama = refDialog.current?.querySelector('input, select, textarea, button:not(.modal-x), [tabindex]:not([tabindex="-1"])');
    (fokusPertama || refDialog.current)?.focus();
    const tombolKey = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        refTutup.current?.();
      }
    };
    document.addEventListener('keydown', tombolKey);
    return () => {
      document.removeEventListener('keydown', tombolKey);
      document.body.style.overflow = overflowLama;
      refSebelum.current?.focus?.();
    };
  }, [terbuka]);

  if (!terbuka || typeof document === 'undefined') return null;
  return createPortal(
    <div
      className="modal-latar"
      onMouseDown={(e) => {
        if (tutupLatar && e.target === e.currentTarget) onTutup?.();
      }}
    >
      <div
        ref={refDialog}
        className={`modal ${className}`.trim()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={judul ? idJudul : undefined}
        tabIndex={-1}
        style={{ '--lebar-modal': `${lebar}px` }}
      >
        {(judul || ikon) && (
          <div className="modal-kepala">
            {ikon && (
              <span className="kartu-ikon">
                <Ikon nama={ikon} ukuran={18} />
              </span>
            )}
            <div style={{ minWidth: 0, flex: 1 }}>
              {judul && (
                <h2 className="modal-judul" id={idJudul}>
                  {judul}
                </h2>
              )}
              {sub && <div className="modal-sub">{sub}</div>}
            </div>
            <Tombol varian="hantu" ukuran="kecil" ikon="tutup" ikonSaja title="Tutup" className="modal-x" onClick={onTutup} />
          </div>
        )}
        <div className="modal-isi">{children}</div>
        {kaki && <div className="modal-kaki">{kaki}</div>}
      </div>
    </div>,
    document.body,
  );
}

export { Modal };
