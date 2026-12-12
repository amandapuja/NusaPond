// =============================================================
// Tombol.jsx — Tombol standar (kelas .tombol di komponen.css).
// =============================================================
import { forwardRef } from 'react';
import Ikon from './Ikon.jsx';

/**
 * @param {object} props
 * @param {'utama'|'daun'|'garis'|'hantu'|'bahaya'|'bahaya-garis'} [props.varian='garis']
 *        utama = gradien merek biru→toska · daun = gradien hijau (aksi positif) · garis = sekunder
 *        hantu = tanpa latar · bahaya = merah penuh · bahaya-garis = merah garis tepi
 * @param {'kecil'|'besar'} [props.ukuran]
 * @param {string} [props.ikon]        ikon kiri
 * @param {string} [props.ikonKanan]   ikon kanan (mis. 'chevron-bawah', 'panah-kanan')
 * @param {boolean} [props.ikonSaja]   tombol persegi hanya ikon — WAJIB beri `title`/`aria-label`
 * @param {boolean} [props.penuh]      lebar 100%
 * @param {boolean} [props.memuat]     tampilkan putaran & nonaktifkan
 * @param {'button'|'submit'|'reset'} [props.type='button']
 */
const Tombol = forwardRef(function Tombol(
  { varian = 'garis', ukuran, ikon, ikonKanan, ikonSaja, penuh, memuat, type = 'button', children, className = '', disabled, title, ...rest },
  ref,
) {
  const kelas = ['tombol', varian, ukuran, ikonSaja && 'ikon-saja', penuh && 'penuh', className].filter(Boolean).join(' ');
  const ukIkon = ukuran === 'kecil' ? 15 : ukuran === 'besar' ? 19 : 17;
  return (
    <button
      ref={ref}
      type={type}
      className={kelas}
      disabled={disabled || memuat}
      title={title}
      aria-label={ikonSaja ? rest['aria-label'] || title : rest['aria-label']}
      aria-busy={memuat || undefined}
      {...rest}
    >
      {memuat ? <Ikon nama="sinkron" ukuran={ukIkon} className="putar" /> : ikon ? <Ikon nama={ikon} ukuran={ukIkon} /> : null}
      {!ikonSaja && children}
      {ikonKanan && !ikonSaja && <Ikon nama={ikonKanan} ukuran={ukIkon - 1} />}
    </button>
  );
});

export default Tombol;
export { Tombol };
