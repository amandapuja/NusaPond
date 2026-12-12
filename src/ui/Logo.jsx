// =============================================================
// Logo.jsx — Tanda merek orisinal + wordmark dari BRAND (brand.js).
// Konsep tanda: PERISAI (keamanan siber) berisi TETES AIR (kualitas air)
// dengan siluet UDANG melengkung (komoditas utama) dan DAUN yang tumbuh
// dari sudut perisai (ekonomi sirkular / tambak berkelanjutan).
// Warna: gradien biru → toska (merek/air) + hijau daun (PALET wajib).
// =============================================================
import { useId } from 'react';
import { BRAND, PALET } from '../config/brand.js';

/** Pecah nama CamelCase menjadi dua bagian untuk aksen wordmark ("Aqua" + "Sentra"). */
function pecahNama(nama = '') {
  const m = /^([A-Z][a-z]+)([A-Z].*)$/.exec(nama);
  return m ? [m[1], m[2]] : [nama, ''];
}

/**
 * Tanda merek (SVG).
 * @param {object} props
 * @param {number} [props.ukuran=36]        lebar & tinggi px
 * @param {'warna'|'mono'} [props.varian]   mono = satu warna currentColor (cetak/watermark)
 * @param {string} [props.potongan]         warna "potongan" di sekitar daun (samakan dengan latar); default putih
 * @param {string} [props.judul]            teks aksesibel (default: nama merek)
 */
export function LogoMark({ ukuran = 36, varian = 'warna', potongan = '#FFFFFF', judul, className = '' }) {
  const uid = useId().replace(/:/g, '');
  const gPerisai = `lgP${uid}`;
  const gDaun = `lgD${uid}`;
  const mono = varian === 'mono';
  const isiPerisai = mono ? 'currentColor' : `url(#${gPerisai})`;
  const isiDaun = mono ? 'currentColor' : `url(#${gDaun})`;
  const tinta = mono ? 'currentColor' : '#004A7A';
  return (
    <svg
      className={`logo-mark ${className}`.trim()}
      width={ukuran}
      height={ukuran}
      viewBox="0 0 48 48"
      role="img"
      aria-label={judul || `Logo ${BRAND.nama}`}
    >
      {!mono && (
        <defs>
          <linearGradient id={gPerisai} x1="8" y1="4" x2="40" y2="44" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor={PALET.biru} />
            <stop offset="0.62" stopColor="#0A86A8" />
            <stop offset="1" stopColor={PALET.toska} />
          </linearGradient>
          <linearGradient id={gDaun} x1="34" y1="15" x2="45" y2="3" gradientUnits="userSpaceOnUse">
            <stop offset="0" stopColor="#6F8F2E" />
            <stop offset="1" stopColor={PALET.hijau} />
          </linearGradient>
        </defs>
      )}
      {/* Perisai */}
      <path d="M23 4.2 39 10v12.4c0 9.9-6.7 18.1-16 21.4C13.7 40.5 7 32.3 7 22.4V10z" fill={isiPerisai} />
      {/* Kilau tepi atas perisai */}
      {!mono && <path d="M9.4 11.6 23 6.6l13.6 5" fill="none" stroke="#fff" strokeOpacity="0.28" strokeWidth="1.1" strokeLinecap="round" />}
      {/* Tetes air */}
      <path d="M23 11.4s-9 9.6-9 16a9 9 0 0 0 18 0c0-6.4-9-16-9-16z" fill="#fff" fillOpacity={mono ? 0.92 : 0.97} />
      {/* Siluet udang melengkung di dalam tetes (geometri sama dengan ikon "udang") */}
      <g transform="translate(23.3 27.4) scale(0.8) translate(-12.6 -12.8)">
        <path
          d="M15.4 6A7 7 0 1 0 15.4 19.2l3.2 1.8-1-2.4 1.6-2.2-4 .2A3.4 3.4 0 1 1 15.2 10.2c2.4.4 4.2-.8 4-2.4-.2-1.4-1.8-2.1-3.8-1.8z"
          fill={tinta}
        />
        <path d="m7.6 9.5 3 1.9M6.8 12.7l3.3.6M7.6 15.8l3-.8" fill="none" stroke="#fff" strokeWidth="0.9" strokeLinecap="round" />
        <path d="M18.4 6.9C16.6 3.8 12.2 2.8 7.8 4" fill="none" stroke={tinta} strokeWidth="1.1" strokeLinecap="round" />
        <path d="M10.8 12.2h1.9M10.9 14.6l1.8-.6" fill="none" stroke={tinta} strokeWidth="1" strokeLinecap="round" />
        <circle cx="16.7" cy="7.9" r="0.9" fill="#fff" />
      </g>
      {/* Daun tumbuh dari sudut perisai */}
      <path
        d="M32.6 15.4c-.8-6.6 3.7-11 11.4-11.6.5 7.4-4 12-11.4 11.6z"
        fill={isiDaun}
        stroke={mono ? 'none' : potongan}
        strokeWidth="1.6"
        paintOrder="stroke"
      />
      <path d="M33 15c2.6-3.4 5.6-6.7 9.1-9" fill="none" stroke="#fff" strokeOpacity="0.75" strokeWidth="0.9" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Logo lengkap: tanda + wordmark (BRAND.nama) + tagline (BRAND.tagline).
 * @param {object} props
 * @param {'gelap'|'terang'} [props.latar='terang'] latar tempat logo diletakkan (warna teks menyesuaikan)
 * @param {boolean} [props.ringkas]  hanya tanda (mis. sidebar diciutkan)
 * @param {boolean} [props.tanpaTagline]
 * @param {number} [props.ukuran=38] ukuran tanda px
 */
export default function Logo({ latar = 'terang', ringkas = false, tanpaTagline = false, ukuran = 38, className = '' }) {
  const [a, b] = pecahNama(BRAND.nama);
  const potongan = latar === 'gelap' ? '#0B2C33' : '#FFFFFF';
  return (
    <span className={`logo logo-${latar} ${className}`.trim()}>
      <LogoMark ukuran={ukuran} potongan={potongan} />
      {!ringkas && (
        <span className="logo-teks">
          <span className="logo-nama">
            {a}
            {b && <span className="logo-nama-aksen">{b}</span>}
          </span>
          {!tanpaTagline && <span className="logo-tagline">{BRAND.tagline}</span>}
        </span>
      )}
    </span>
  );
}
