// =============================================================
// Led.jsx — Lampu indikator (LED gateway: Normal/Warning/Lockout/Security).
// =============================================================

/**
 * @param {object} props
 * @param {string} [props.nada='normal'] warna nyala (normal|aerasi|cleaning|keamanan|limbah|…)
 * @param {boolean} [props.nyala=true]   false = LED padam (abu)
 * @param {boolean} [props.kedip]        berkedip (mis. Security Alert)
 * @param {import('react').ReactNode} [props.label] teks di samping LED (WAJIB bila makna penting)
 * @param {number} [props.ukuran=10]     diameter px
 * @param {string} [props.title]
 */
export default function Led({ nada = 'normal', nyala = true, kedip, label, ukuran = 10, title, className = '' }) {
  return (
    <span
      className={['led', kedip && nyala && 'kedip', className].filter(Boolean).join(' ')}
      data-nada={nada}
      data-nyala={String(Boolean(nyala))}
      style={{ '--ukuran-led': `${ukuran}px` }}
      title={title}
      role={label ? undefined : 'img'}
      aria-label={label ? undefined : `${title || nada}: ${nyala ? 'menyala' : 'padam'}`}
    >
      <span className="led-bola" aria-hidden="true" />
      {label && <span className="led-label">{label}</span>}
      {label && <span className="sr-only">{nyala ? ' (menyala)' : ' (padam)'}</span>}
    </span>
  );
}

export { Led };
