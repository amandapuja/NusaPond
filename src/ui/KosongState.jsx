// =============================================================
// KosongState.jsx — Keadaan kosong (belum ada data / tidak ada insiden).
// =============================================================
import Ikon from './Ikon.jsx';

/**
 * @param {object} props
 * @param {string} [props.ikon='info']
 * @param {import('react').ReactNode} props.judul
 * @param {import('react').ReactNode} [props.isi]   penjelasan singkat
 * @param {import('react').ReactNode} [props.aksi]  tombol tindakan
 * @param {string} [props.nada='teal']               nada kotak ikon (mis. 'normal' untuk "semua aman")
 * @param {boolean} [props.kecil]
 */
export default function KosongState({ ikon = 'info', judul, isi, aksi, nada = 'teal', kecil, className = '' }) {
  return (
    <div className={['kosong', kecil && 'kecil', className].filter(Boolean).join(' ')} data-nada={nada}>
      <span className="kosong-ikon">
        <Ikon nama={ikon} ukuran={kecil ? 18 : 22} />
      </span>
      {judul && <div className="kosong-judul">{judul}</div>}
      {isi && <div className="kosong-isi">{isi}</div>}
      {aksi && <div style={{ marginTop: 6 }}>{aksi}</div>}
    </div>
  );
}

export { KosongState };
