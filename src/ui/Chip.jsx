// =============================================================
// Chip.jsx — Kapsul info ringkas / filter (kelas .chip di komponen.css).
// Dengan onClick → <button>; dengan href → <a>; selain itu <span>.
// =============================================================
import Ikon from './Ikon.jsx';

/**
 * @param {object} props
 * @param {string} [props.ikon]     nama ikon di depan
 * @param {string} [props.nada]     nada status → warna latar/teks lembut
 * @param {boolean} [props.aktif]   keadaan terpilih (filter) → aria-pressed
 * @param {boolean} [props.kecil]   tinggi 26 px
 * @param {boolean} [props.kedip]   berkedip merah (SECURITY ALERT)
 * @param {import('react').ReactNode} [props.nilai] angka tebal setelah teks (mis. "18,4 Mbps")
 * @param {(e)=>void} [props.onClick]
 * @param {string} [props.href]
 * @param {string} [props.title]    tooltip & label aksesibel tambahan
 */
export default function Chip({ ikon, nada, aktif, kecil, kedip, nilai, onClick, href, title, children, className = '', ...rest }) {
  const kelas = ['chip', kecil && 'kecil', kedip && 'kedip', aktif && 'aktif', className].filter(Boolean).join(' ');
  const isi = (
    <>
      {ikon && <Ikon nama={ikon} ukuran={kecil ? 14 : 16} />}
      {children != null && children !== false && <span className="chip-teks">{children}</span>}
      {nilai != null && nilai !== false && <span className="chip-nilai">{nilai}</span>}
    </>
  );
  const umum = { className: kelas, 'data-nada': nada || undefined, title, ...rest };
  if (onClick) {
    return (
      <button type="button" onClick={onClick} aria-pressed={aktif === undefined ? undefined : Boolean(aktif)} {...umum}>
        {isi}
      </button>
    );
  }
  if (href) {
    return (
      <a href={href} {...umum}>
        {isi}
      </a>
    );
  }
  return <span {...umum}>{isi}</span>;
}

export { Chip };
