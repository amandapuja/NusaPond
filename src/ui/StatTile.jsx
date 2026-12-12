// =============================================================
// StatTile.jsx — Ubin angka utama (kontrak "stat tile" skill dataviz):
// label (kalimat biasa, tanpa titik dua) · nilai · satuan · sub ·
// tren opsional (arah × baik/buruk) · sparkline opsional (≥ 2 titik).
// Nilai dirender tabular-nums karena berubah ±4×/detik (cegah goyang).
// =============================================================
import Ikon from './Ikon.jsx';
import { angka, terhingga } from './format.js';

/** Sparkline kecil: garis warna de-emphasis, titik terakhir aksen. */
export function Sparkline({ data = [], lebar = 76, tinggi = 24, className = 'stat-spark', judul }) {
  const titik = data.filter(terhingga);
  if (titik.length < 2) return null;
  let min = Math.min(...titik);
  let maks = Math.max(...titik);
  if (maks - min < 1e-9) {
    min -= 1;
    maks += 1;
  }
  const pad = 3;
  const xs = (i) => pad + (i * (lebar - 2 * pad)) / (titik.length - 1);
  const ys = (v) => tinggi - pad - ((v - min) / (maks - min)) * (tinggi - 2 * pad);
  const d = titik.map((v, i) => `${i ? 'L' : 'M'}${xs(i).toFixed(1)} ${ys(v).toFixed(1)}`).join(' ');
  const akhir = titik.length - 1;
  return (
    <svg className={className} width={lebar} height={tinggi} viewBox={`0 0 ${lebar} ${tinggi}`} role={judul ? 'img' : undefined} aria-label={judul} aria-hidden={judul ? undefined : true}>
      <path className="spark-garis" d={d} />
      <circle className="spark-titik" cx={xs(akhir)} cy={ys(titik[akhir])} r="3" />
    </svg>
  );
}

/**
 * @param {object} props
 * @param {import('react').ReactNode} props.label      label kalimat biasa (tanpa titik dua)
 * @param {number|string|null} props.nilai              angka (diformat id-ID) atau teks siap tampil; null/NaN → "—"
 * @param {number} [props.des=0]                        desimal bila nilai berupa angka
 * @param {string} [props.satuan]                       mis. 'mg/L', 'ppm', '°C', '%'
 * @param {import('react').ReactNode} [props.sub]      keterangan kecil di bawah nilai
 * @param {string} [props.nada]                         nada status → aksen garis kiri & ikon
 * @param {string} [props.ikon]                         nama ikon di kepala
 * @param {{arah:'naik'|'turun'|'datar', teks?:string, baik?:boolean}} [props.tren]  indikator perubahan (warna = arah × baik)
 * @param {number[]} [props.spark]                      deret angka untuk sparkline (≥ 2 titik)
 * @param {import('react').ReactNode} [props.tambahan] elemen di kanan kepala (mis. <LencanaState/>)
 * @param {boolean} [props.kecil]                       versi ringkas
 * @param {(e)=>void} [props.onClick]                   ubin menjadi tombol
 * @param {string} [props.title]
 */
export default function StatTile({ label, nilai, des = 0, satuan, sub, nada, ikon, tren, spark, tambahan, kecil, onClick, title, className = '' }) {
  const teksNilai = typeof nilai === 'number' ? angka(nilai, des) : nilai == null || nilai === '' ? '—' : nilai;
  const kosong = teksNilai === '—';
  const Elemen = onClick ? 'button' : 'div';
  const ikonTren = tren?.arah === 'naik' ? 'panah-atas' : tren?.arah === 'turun' ? 'panah-bawah' : 'kurang';
  return (
    <Elemen
      type={onClick ? 'button' : undefined}
      className={['stat', kecil && 'kecil', className].filter(Boolean).join(' ')}
      data-nada={nada || undefined}
      onClick={onClick}
      title={title}
    >
      <div className="stat-kepala">
        {ikon && (
          <span className="stat-ikon">
            <Ikon nama={ikon} ukuran={15} />
          </span>
        )}
        <span className="stat-label">{label}</span>
        {tambahan && <span className="stat-tambahan">{tambahan}</span>}
      </div>
      <div className="stat-nilai-baris">
        <span className="stat-nilai">{teksNilai}</span>
        {satuan && !kosong && <span className="stat-satuan">{satuan}</span>}
      </div>
      {(sub || tren || (spark && spark.length > 1)) && (
        <div className="stat-kaki">
          <div style={{ minWidth: 0, display: 'grid', gap: 2 }}>
            {tren && (
              <span className="stat-tren" data-baik={tren.baik === undefined ? undefined : String(Boolean(tren.baik))}>
                <Ikon nama={ikonTren} ukuran={13} tebal={2.2} />
                {tren.teks}
              </span>
            )}
            {sub && <span className="stat-sub">{sub}</span>}
          </div>
          {spark && spark.length > 1 && <Sparkline data={spark} />}
        </div>
      )}
    </Elemen>
  );
}

export { StatTile };
