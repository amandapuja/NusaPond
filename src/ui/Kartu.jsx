// =============================================================
// Kartu.jsx — Wadah konten standar (kelas .kartu di komponen.css).
// =============================================================
import Ikon from './Ikon.jsx';

/**
 * Kartu dengan kepala opsional (ikon + judul + sub + aksi) dan kaki.
 * @param {object} props
 * @param {import('react').ReactNode} [props.judul]  judul kartu (h3)
 * @param {import('react').ReactNode} [props.sub]    teks keterangan di bawah judul
 * @param {string} [props.ikon]       nama ikon (lihat Ikon.jsx) di kotak kiri kepala
 * @param {string} [props.nada]       nada status (normal|aerasi|cleaning|ph|limbah|panen|keamanan|teal|…) → garis atas berwarna + ikon bernada
 * @param {import('react').ReactNode} [props.aksi]   elemen di kanan kepala (tombol, lencana, segmen)
 * @param {import('react').ReactNode} [props.kaki]   isi kaki kartu (dipisah garis)
 * @param {boolean} [props.padat]     padding lebih kecil
 * @param {boolean} [props.datar]     tanpa bayangan
 * @param {boolean} [props.sisip]     latar abu kehijauan (kartu di dalam kartu)
 * @param {boolean} [props.tanpaPad]  tanpa padding (mis. berisi tabel/adegan penuh)
 * @param {boolean} [props.sorot]     cincin sorot biru (item terpilih)
 * @param {(e)=>void} [props.onClick] kartu bisa diklik (Enter/Spasi juga)
 * @param {string} [props.as='section'] elemen pembungkus
 * @param {string} [props.className]
 */
export default function Kartu({
  judul, sub, ikon, nada, aksi, kaki, children,
  padat, datar, sisip, tanpaPad, sorot, onClick, as: Elemen = 'section', className = '', ...rest
}) {
  const kelas = ['kartu', padat && 'padat', datar && 'datar', sisip && 'sisip', tanpaPad && 'tanpa-pad', sorot && 'sorot', onClick && 'bisa-klik', className]
    .filter(Boolean)
    .join(' ');
  const propsKlik = onClick
    ? {
        onClick,
        role: rest.role || 'button',
        tabIndex: 0,
        onKeyDown: (e) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onClick(e);
          }
        },
      }
    : {};
  const adaKepala = judul || sub || ikon || aksi;
  return (
    <Elemen className={kelas} data-nada={nada || undefined} {...propsKlik} {...rest}>
      {adaKepala && (
        <div className="kartu-kepala" style={tanpaPad ? { padding: '16px 18px 0' } : undefined}>
          {ikon && (
            <span className="kartu-ikon">
              <Ikon nama={ikon} ukuran={18} />
            </span>
          )}
          {(judul || sub) && (
            <div className="kartu-teks">
              {judul && <h3 className="kartu-judul">{judul}</h3>}
              {sub && <div className="kartu-sub">{sub}</div>}
            </div>
          )}
          {aksi && <div className="kartu-aksi">{aksi}</div>}
        </div>
      )}
      {children}
      {kaki && <div className="kartu-kaki">{kaki}</div>}
    </Elemen>
  );
}

export { Kartu };
