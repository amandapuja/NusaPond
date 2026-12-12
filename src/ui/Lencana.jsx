// =============================================================
// Lencana.jsx — Badge status (kelas .lencana di komponen.css).
// Warna status PRD §7 SELALU disertai teks/ikon (bukan warna saja).
// =============================================================
import Ikon from './Ikon.jsx';
import { INFO_STATE } from '../sim/konstanta.js';

/** Ikon bawaan per state FSM kolam / state unit limbah. */
export const IKON_STATE = {
  NORMAL: 'cek',
  AERATION_ALERT: 'gelembung',
  CLEANING: 'limbah',
  PH_RECOVERY: 'tetes',
  SECURITY_ISOLATION: 'perisai-peringatan',
  SIAGA: 'jam',
  PENGENDAPAN: 'gelombang',
  FILTRASI: 'corong',
  WASTE_ANTI_CLOGGING: 'pengaduk',
  SLUDGE_HARVEST_READY: 'keranjang',
};

/** Label manusiawi (Indonesia) per state untuk teks pendamping. */
export const LABEL_STATE_ID = {
  NORMAL: 'Normal',
  AERATION_ALERT: 'Siaga aerasi',
  CLEANING: 'Pembersihan',
  PH_RECOVERY: 'Pemulihan pH',
  SECURITY_ISOLATION: 'Isolasi keamanan',
  SIAGA: 'Siaga',
  PENGENDAPAN: 'Pengendapan',
  FILTRASI: 'Filtrasi',
  WASTE_ANTI_CLOGGING: 'Anti-mampet',
  SLUDGE_HARVEST_READY: 'Siap panen',
};

/**
 * Lencana generik.
 * @param {object} props
 * @param {string} [props.nada='netral'] nada (normal|aerasi|cleaning|ph|limbah|panen|keamanan|netral|teal) atau alias (aman|info|peringatan|kritis)
 * @param {string} [props.ikon]   nama ikon di depan teks
 * @param {boolean} [props.titik] tampilkan titik berwarna di depan teks (alternatif ikon)
 * @param {boolean} [props.kecil] ukuran kecil (18 px)
 * @param {boolean} [props.besar] ukuran besar (28 px)
 * @param {boolean} [props.solid] latar penuh warna nada
 * @param {boolean} [props.kedip] berkedip merah (khusus SECURITY ALERT; nonaktif bila prefers-reduced-motion)
 * @param {string} [props.title]
 */
export default function Lencana({ nada = 'netral', ikon, titik, kecil, besar, solid, kedip, children, className = '', title, ...rest }) {
  const kelas = ['lencana', kecil && 'kecil', besar && 'besar', solid && 'solid', kedip && 'kedip', className].filter(Boolean).join(' ');
  return (
    <span className={kelas} data-nada={nada} title={title} {...rest}>
      {titik && !ikon && <span className="lencana-titik" aria-hidden="true" />}
      {ikon && <Ikon nama={ikon} ukuran={kecil ? 11 : besar ? 15 : 13} tebal={2.1} />}
      <span className="lencana-teks">{children}</span>
    </span>
  );
}

/**
 * Lencana untuk state FSM kolam (STATE) atau state unit limbah (STATE_LIMBAH).
 * Label & nada diambil dari INFO_STATE (konstanta.js); SECURITY_ISOLATION berkedip.
 * @param {object} props
 * @param {string} props.state          mis. 'NORMAL', 'CLEANING', 'SLUDGE_HARVEST_READY'
 * @param {string} [props.sub]          teks tambahan setelah label (mis. sub-langkah 'KURAS')
 * @param {'kecil'|'besar'} [props.ukuran]
 * @param {boolean} [props.tampilIkon=true]
 * @param {boolean} [props.solid]
 * @param {boolean} [props.labelId]     pakai label Indonesia ("Pemulihan pH") alih-alih label PRD ("PH RECOVERY")
 */
export function LencanaState({ state, sub, ukuran, tampilIkon = true, solid, labelId = false, className, title }) {
  const info = INFO_STATE[state] || { label: state || '—', nada: 'netral' };
  const label = labelId ? LABEL_STATE_ID[state] || info.label : info.label;
  return (
    <Lencana
      nada={info.nada}
      ikon={tampilIkon ? IKON_STATE[state] || 'info' : undefined}
      titik={!tampilIkon}
      kecil={ukuran === 'kecil'}
      besar={ukuran === 'besar'}
      solid={solid}
      kedip={Boolean(info.kedip)}
      className={className}
      title={title || info.layar}
    >
      {label}
      {sub ? <span className="lencana-sub"> · {sub}</span> : null}
    </Lencana>
  );
}

/** Angka bulat kecil (mis. jumlah notifikasi) dengan nada. */
export function LencanaAngka({ nilai, nada = 'cleaning', maks = 99, title }) {
  if (!nilai) return null;
  return (
    <span className="lencana-angka" data-nada={nada} title={title}>
      {nilai > maks ? `${maks}+` : nilai}
    </span>
  );
}

export { Lencana };
