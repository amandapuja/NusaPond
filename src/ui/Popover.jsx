// =============================================================
// Popover.jsx — Menu/popover ringan berjangkar tombol.
// Klik di luar / Esc menutup; fokus kembali ke tombol pemicu.
// =============================================================
import { useEffect, useId, useRef, useState } from 'react';
import Tombol from './Tombol.jsx';

/**
 * @param {object} props
 * @param {object} props.tombol   props untuk <Tombol> pemicu (mis. {ikon:'lainnya', ikonSaja:true, title:'Menu lain', varian:'hantu'})
 * @param {import('react').ReactNode} [props.labelTombol]  isi teks tombol pemicu
 * @param {'kanan'|'kiri'} [props.rata='kanan']   sisi perataan popover terhadap tombol
 * @param {number} [props.lebar]                  lebar popover px
 * @param {(tutup:()=>void)=>import('react').ReactNode} props.children  render prop isi popover
 * @param {string} [props.label]                  label aksesibel popover
 */
export default function Popover({ tombol = {}, labelTombol, rata = 'kanan', lebar, children, label, className = '' }) {
  const [buka, setBuka] = useState(false);
  const refWadah = useRef(null);
  const refTombol = useRef(null);
  const id = useId();

  useEffect(() => {
    if (!buka) return undefined;
    const luar = (e) => {
      if (refWadah.current && !refWadah.current.contains(e.target)) setBuka(false);
    };
    const esc = (e) => {
      if (e.key === 'Escape') {
        setBuka(false);
        refTombol.current?.focus();
      }
    };
    document.addEventListener('pointerdown', luar);
    document.addEventListener('keydown', esc);
    return () => {
      document.removeEventListener('pointerdown', luar);
      document.removeEventListener('keydown', esc);
    };
  }, [buka]);

  const tutup = () => setBuka(false);
  return (
    <div className={`popover-wadah ${className}`.trim()} ref={refWadah}>
      <Tombol
        ref={refTombol}
        varian="hantu"
        {...tombol}
        aria-haspopup="dialog"
        aria-expanded={buka}
        aria-controls={buka ? id : undefined}
        onClick={() => setBuka((b) => !b)}
      >
        {labelTombol}
      </Tombol>
      {buka && (
        <div className="popover" id={id} data-rata={rata} role="dialog" aria-label={label} style={lebar ? { width: lebar } : undefined}>
          {typeof children === 'function' ? children(tutup) : children}
        </div>
      )}
    </div>
  );
}

export { Popover };
