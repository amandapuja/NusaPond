// =============================================================
// Logo.jsx — Logo resmi NusaPond (emblem + wordmark) dengan dukungan
// latar gelap (sidebar) & latar terang, serta mode ringkas (ikon).
// =============================================================
import { BRAND } from '../config/brand.js';
import logoFull from '../assets/logo-nusapond-full.png';
import logoIcon from '../assets/logo-nusapond-icon.png';

function pecahNama(nama = '') {
  const m = /^([A-Z][a-z]+)([A-Z].*)$/.exec(nama);
  return m ? [m[1], m[2]] : [nama, ''];
}

/**
 * Tanda merek (emblem bundar udang + ikan + IoT + daun).
 * @param {object} props
 * @param {number} [props.ukuran=38]
 * @param {'gelap'|'terang'} [props.latar='terang']
 */
export function LogoMark({ ukuran = 38, latar = 'terang', judul, className = '' }) {
  return (
    <span
      className={`logo-mark-bungkus ${latar === 'gelap' ? 'gelap' : ''} ${className}`.trim()}
      style={{ width: ukuran, height: ukuran }}
    >
      <img
        src={logoIcon}
        alt={judul || `Logo ${BRAND.nama}`}
        width={ukuran}
        height={ukuran}
        className="logo-mark"
      />
    </span>
  );
}

/**
 * Logo lengkap untuk sidebar & header.
 * - `ringkas=true` menampilkan emblem bundar (sidebar diciutkan).
 * - `latar='gelap'` menempatkan logo dalam kartu cerah berbingkai lembut agar
 *   kontras biru tua & peta nusantara tetap tajam di atas sidebar air-dalam.
 */
export default function Logo({ latar = 'terang', ringkas = false, tanpaTagline = false, ukuran = 40, className = '' }) {
  const [a, b] = pecahNama(BRAND.nama);
  if (ringkas) {
    return (
      <span className={`logo logo-${latar} ringkas ${className}`.trim()}>
        <LogoMark ukuran={ukuran} latar={latar} />
      </span>
    );
  }
  if (latar === 'gelap') {
    return (
      <span className={`logo logo-gelap logo-kartu ${className}`.trim()}>
        <img
          src={logoFull}
          alt={`${BRAND.nama} — ${BRAND.tagline}`}
          className="logo-penuh-img"
        />
        {!tanpaTagline && <span className="logo-tagline-gelap">{BRAND.tagline}</span>}
      </span>
    );
  }
  return (
    <span className={`logo logo-${latar} ${className}`.trim()}>
      <LogoMark ukuran={ukuran} latar={latar} />
      <span className="logo-teks">
        <span className="logo-nama">
          {a}
          {b && <span className="logo-nama-aksen">{b}</span>}
        </span>
        {!tanpaTagline && <span className="logo-tagline">{BRAND.tagline}</span>}
      </span>
    </span>
  );
}
