// =============================================================
// Meter.jsx — Bar nilai dengan zona ambang (mis. pH aman 7,0–8,5).
// Dua mode: 'isi' (progres, mis. tangki POC %) dan 'penanda' (penanda
// di atas trek berzona, mis. pH/DO). Warna isi/penanda = nada zona
// tempat nilai berada; trek = langkah lebih terang dari ramp yang sama.
// =============================================================
import { angka, terhingga } from './format.js';

const batas = (x, a, b) => (x < a ? a : x > b ? b : x);

/**
 * @param {object} props
 * @param {import('react').ReactNode} [props.label]
 * @param {number} props.nilai
 * @param {number} [props.min=0]
 * @param {number} [props.maks=100]
 * @param {Array<{dari:number, sampai:number, nada:string, label?:string}>} [props.zona]  zona ambang berwarna
 * @param {string} [props.nada]          paksa nada isi (default: nada zona yang memuat nilai, lalu 'teal')
 * @param {'isi'|'penanda'} [props.mode] default 'penanda' bila ada zona, 'isi' bila tidak
 * @param {string} [props.satuan]
 * @param {number} [props.des=1]
 * @param {(v:number)=>string} [props.format] formatter nilai kustom (menggantikan des+satuan)
 * @param {boolean} [props.tampilSkala]  tampilkan min/maks di bawah bar
 * @param {number} [props.tinggi=8]      tinggi trek px
 * @param {import('react').ReactNode} [props.sub] teks kecil di bawah
 * @param {string} [props.title]
 */
export default function Meter({
  label, nilai, min = 0, maks = 100, zona = [], nada, mode, satuan, des = 1, format, tampilSkala, tinggi = 8, sub, title, className = '',
}) {
  const rentang = maks - min || 1;
  const ada = terhingga(nilai);
  const pos = ada ? (batas(nilai, min, maks) - min) / rentang : 0;
  const zonaAktif = ada ? zona.find((z) => nilai >= z.dari && nilai <= z.sampai) : null;
  const nadaIsi = nada || zonaAktif?.nada || 'teal';
  const modeAkhir = mode || (zona.length ? 'penanda' : 'isi');
  const teks = !ada ? '—' : format ? format(nilai) : `${angka(nilai, des)}${satuan ? ` ${satuan}` : ''}`;
  return (
    <div className={`meter ${className}`.trim()} data-nada={nadaIsi} style={{ '--tinggi-meter': `${tinggi}px` }} title={title}>
      {(label || teks) && (
        <div className="meter-kepala">
          {label && <span className="meter-label">{label}</span>}
          <span className="meter-nilai">{teks}</span>
        </div>
      )}
      <div
        className="meter-jalur"
        role="meter"
        aria-valuemin={min}
        aria-valuemax={maks}
        aria-valuenow={ada ? nilai : undefined}
        aria-valuetext={teks}
        aria-label={typeof label === 'string' ? label : undefined}
        style={modeAkhir === 'penanda' && zona.length ? { background: 'var(--latar-2)' } : undefined}
      >
        {zona.map((z, i) => {
          const a = (batas(z.dari, min, maks) - min) / rentang;
          const b = (batas(z.sampai, min, maks) - min) / rentang;
          return (
            <span
              key={i}
              className="meter-zona"
              data-nada={z.nada}
              title={z.label}
              style={{ left: `${a * 100}%`, width: `${Math.max(0, b - a) * 100}%`, background: 'color-mix(in srgb, var(--n) 26%, var(--kartu))' }}
            />
          );
        })}
        {modeAkhir === 'isi' && ada && <span className="meter-isi" style={{ width: `${pos * 100}%` }} />}
      </div>
      {modeAkhir === 'penanda' && ada && (
        <div className="meter-penanda-wadah" aria-hidden="true">
          <span className="meter-penanda" style={{ left: `${pos * 100}%` }} />
        </div>
      )}
      {tampilSkala && (
        <div className="meter-skala">
          <span>{angka(min, des)}</span>
          <span>{angka(maks, des)}</span>
        </div>
      )}
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  );
}

export { Meter };
