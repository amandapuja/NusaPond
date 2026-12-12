// =============================================================
// Tabel.jsx — Tabel data deklaratif (kelas .tabel di komponen.css).
// Angka otomatis tabular-nums; kepala lengket saat digulir.
// =============================================================

/**
 * @typedef {object} KolomTabel
 * @property {string} kunci                 nama field pada baris (juga key React kolom)
 * @property {import('react').ReactNode} label
 * @property {'kiri'|'kanan'|'tengah'} [rata]
 * @property {string|number} [lebar]        lebar kolom (CSS)
 * @property {boolean} [mono]               font data (JetBrains Mono)
 * @property {(nilai:any, baris:object, i:number)=>import('react').ReactNode} [render] isi sel kustom
 * @property {string} [judul]               tooltip kepala kolom
 */

/**
 * @param {object} props
 * @param {KolomTabel[]} props.kolom
 * @param {object[]} props.data
 * @param {string|((baris:object, i:number)=>string|number)} [props.kunciBaris='id'] key unik baris
 * @param {(baris:object, i:number)=>void} [props.onKlikBaris]
 * @param {(baris:object)=>boolean} [props.barisAktif]   sorot baris (mis. kolom terpilih)
 * @param {import('react').ReactNode} [props.kosong='Belum ada data']
 * @param {boolean} [props.padat]
 * @param {boolean} [props.zebra]
 * @param {number|string} [props.maksTinggi]  tinggi maksimum wadah (gulir vertikal)
 * @param {import('react').ReactNode} [props.caption] keterangan tabel (aksesibilitas)
 */
export default function Tabel({
  kolom = [], data = [], kunciBaris = 'id', onKlikBaris, barisAktif, kosong = 'Belum ada data', padat, zebra, maksTinggi, caption, className = '',
}) {
  const kunci = (b, i) => (typeof kunciBaris === 'function' ? kunciBaris(b, i) : b?.[kunciBaris] ?? i);
  const rata = (k) => (k.rata === 'kanan' ? 'rata-kanan' : k.rata === 'tengah' ? 'rata-tengah' : '');
  return (
    <div className={`tabel-wadah ${className}`.trim()} style={maksTinggi ? { maxHeight: maksTinggi } : undefined}>
      <table className={['tabel', padat && 'padat', zebra && 'zebra'].filter(Boolean).join(' ')}>
        {caption && <caption>{caption}</caption>}
        <thead>
          <tr>
            {kolom.map((k) => (
              <th key={k.kunci} className={rata(k)} style={k.lebar ? { width: k.lebar } : undefined} title={k.judul} scope="col">
                {k.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.length === 0 ? (
            <tr>
              <td className="tabel-kosong" colSpan={kolom.length || 1}>
                {kosong}
              </td>
            </tr>
          ) : (
            data.map((b, i) => (
              <tr
                key={kunci(b, i)}
                className={[onKlikBaris && 'bisa-klik', barisAktif?.(b) && 'aktif'].filter(Boolean).join(' ') || undefined}
                onClick={onKlikBaris ? () => onKlikBaris(b, i) : undefined}
                tabIndex={onKlikBaris ? 0 : undefined}
                onKeyDown={
                  onKlikBaris
                    ? (e) => {
                        if (e.key === 'Enter') onKlikBaris(b, i);
                      }
                    : undefined
                }
              >
                {kolom.map((k) => (
                  <td key={k.kunci} className={[rata(k), k.mono && 'mono'].filter(Boolean).join(' ') || undefined}>
                    {k.render ? k.render(b?.[k.kunci], b, i) : b?.[k.kunci] ?? '—'}
                  </td>
                ))}
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  );
}

export { Tabel };
