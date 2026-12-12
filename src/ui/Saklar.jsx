// =============================================================
// Saklar.jsx — Toggle on/off (role=switch), mis. Sequential Reading,
// isolasi otomatis, mode offline, bisukan buzzer.
// =============================================================

/**
 * @param {object} props
 * @param {boolean} props.aktif
 * @param {(aktif:boolean)=>void} props.onUbah
 * @param {import('react').ReactNode} [props.label]
 * @param {import('react').ReactNode} [props.sub]   keterangan kecil
 * @param {boolean} [props.kecil]
 * @param {boolean} [props.nonaktif]
 * @param {string} [props.title]
 */
export default function Saklar({ aktif, onUbah, label, sub, kecil, nonaktif, title, className = '' }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={Boolean(aktif)}
      className={['saklar', kecil && 'kecil', className].filter(Boolean).join(' ')}
      disabled={nonaktif}
      title={title}
      onClick={() => onUbah?.(!aktif)}
    >
      <span className="saklar-trek" aria-hidden="true" />
      {(label || sub) && (
        <span className="saklar-teks">
          {label && <span className="saklar-label">{label}</span>}
          {sub && <span className="saklar-sub">{sub}</span>}
        </span>
      )}
    </button>
  );
}

export { Saklar };
