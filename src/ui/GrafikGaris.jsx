// =============================================================
// GrafikGaris.jsx — Pembungkus recharts untuk deret waktu simulasi.
// Mengikuti skill dataviz: garis 2 px, grid hairline solid, area ±10%,
// SATU sumbu Y (tanpa dual-axis), legenda untuk ≥ 2 seri, tooltip
// crosshair (nilai dulu, label kemudian), teks memakai tinta (bukan
// warna seri), dan tampilan tabel sebagai kembaran aksesibel.
// Sumbu waktu memakai jam:menit dari t simulasi (detik, sim.t).
// Data dicuplik (min-maks per ember) agar ringan dirender ±4×/detik.
// =============================================================
import { useMemo, useState } from 'react';
import {
  ResponsiveContainer, ComposedChart, Line, Area, XAxis, YAxis, CartesianGrid, Tooltip, ReferenceLine, ReferenceArea,
} from 'recharts';
import Ikon from './Ikon.jsx';
import { angka, hariJam, jamMenit, nilaiSatuan, terhingga } from './format.js';
import { GRAFIK, NETRAL, WARNA_SERI, warnaNada } from './warna.js';

/** Langkah tick waktu yang "rapi" (detik). */
const LANGKAH_WAKTU = [60, 300, 600, 900, 1800, 3600, 7200, 10800, 21600, 43200, 86400, 172800, 604800];

function tickWaktu(tMin, tMaks, maksTick = 7) {
  const rentang = tMaks - tMin;
  if (!(rentang > 0)) return undefined;
  const langkah = LANGKAH_WAKTU.find((s) => rentang / s <= maksTick) || 604800;
  const hasil = [];
  for (let t = Math.ceil(tMin / langkah) * langkah; t <= tMaks + 1e-6; t += langkah) hasil.push(t);
  return hasil.length >= 2 ? hasil : undefined;
}

/** Cuplik min-maks per ember berdasarkan seri utama (mempertahankan puncak & lembah). */
function cuplik(data, maks, kunciUtama) {
  if (data.length <= maks) return data;
  const ember = Math.max(1, Math.floor(maks / 2));
  const ukuran = data.length / ember;
  const hasil = [];
  for (let e = 0; e < ember; e++) {
    const a = Math.floor(e * ukuran);
    const b = Math.min(data.length, Math.floor((e + 1) * ukuran));
    let iMin = a, iMaks = a;
    for (let i = a; i < b; i++) {
      const v = data[i][kunciUtama];
      if (v == null) continue;
      if (data[iMin][kunciUtama] == null || v < data[iMin][kunciUtama]) iMin = i;
      if (data[iMaks][kunciUtama] == null || v > data[iMaks][kunciUtama]) iMaks = i;
    }
    if (iMin === iMaks) hasil.push(data[iMin]);
    else if (iMin < iMaks) hasil.push(data[iMin], data[iMaks]);
    else hasil.push(data[iMaks], data[iMin]);
  }
  const akhir = data[data.length - 1];
  if (hasil[hasil.length - 1] !== akhir) hasil.push(akhir);
  return hasil;
}

function desOtomatis(rentang) {
  if (!(rentang > 0)) return 1;
  if (rentang < 0.5) return 2;
  if (rentang < 5) return 1;
  return 0;
}

/** Isi tooltip: waktu di atas, lalu tiap seri — nilai tebal dulu, label sekunder. */
function IsiTooltip({ active, payload, label, seri, warna, formatX }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="grafik-tooltip">
      <div className="grafik-tooltip-waktu">{formatX(label)}</div>
      {seri.map((s, i) => {
        const p = payload.find((x) => x.dataKey === s.kunci);
        const v = p?.value;
        return (
          <div className="grafik-tooltip-baris" key={s.kunci}>
            <span className="grafik-kunci" style={{ color: warna[i] }} aria-hidden="true" />
            <strong>{terhingga(v) ? nilaiSatuan(v, s.des ?? 1, s.satuan) : '—'}</strong>
            <span>{s.label}</span>
          </div>
        );
      })}
    </div>
  );
}

/**
 * @typedef {object} SeriGrafik
 * @property {string} kunci       nama field di tiap baris data (mis. 'ph')
 * @property {string} label       nama seri (legenda/tooltip)
 * @property {string} [warna]     warna garis; default WARNA_SERI[indeks] (urutan tetap)
 * @property {string} [satuan]    satuan nilai (tooltip/legenda)
 * @property {number} [des=1]     desimal tampilan nilai
 * @property {boolean} [area]     isi area di bawah garis (wash ±10%)
 * @property {'monotone'|'linear'|'stepAfter'} [tipe='monotone'] stepAfter cocok untuk state/aktuator
 */

/**
 * @param {object} props
 * @param {object[]} props.data                    baris data; masing-masing punya `t` (detik sim) atau field `kunciX`
 * @param {SeriGrafik[]} props.seri
 * @param {number} [props.tinggi=220]              tinggi total px (termasuk pita sumbu X)
 * @param {'garis'|'area'} [props.jenis='garis']   'area' = semua seri diberi isi area
 * @param {[number|string, number|string]} [props.domainY]  mis. [6, 9]; default otomatis
 * @param {number} [props.desSumbu]               desimal tick sumbu Y (default otomatis dari rentang)
 * @param {Array<{y:number, label?:string, nada?:string}>} [props.ambang]   garis ambang horizontal (putus-putus)
 * @param {Array<{dari:number, sampai:number, nada?:string, label?:string}>} [props.zona] pita aman/bahaya (tint lembut)
 * @param {Array<{x:number, label?:string, nada?:string}>} [props.penanda] garis vertikal peristiwa (mis. mulai hujan)
 * @param {boolean} [props.sertakanAmbang=true]    perluas domain Y agar ambang/zona terlihat
 * @param {number} [props.jendelaDtk]              hanya tampilkan N detik terakhir (mis. 86400 = 24 jam)
 * @param {number} [props.maksTitik=360]           batas titik setelah pencuplikan
 * @param {string} [props.kunciX='t']              field sumbu X (selain 't' → sumbu angka biasa)
 * @param {(x:number)=>string} [props.formatX]     format label X (tick & tooltip)
 * @param {boolean} [props.legenda]                paksa tampil/sembunyi legenda (default: ≥ 2 seri)
 * @param {boolean} [props.aksiTabel=true]         tombol "Tabel" untuk tampilan tabel aksesibel
 * @param {string} [props.judul]                   label aksesibel grafik
 * @param {import('react').ReactNode} [props.kosong='Belum ada data riwayat']
 * @param {string} [props.sinkronId]               syncId recharts — crosshair tersinkron antar grafik
 */
export default function GrafikGaris({
  data = [], seri = [], tinggi = 220, jenis = 'garis', domainY, desSumbu, ambang = [], zona = [], penanda = [], sertakanAmbang = true,
  jendelaDtk, maksTitik = 360, kunciX = 't', formatX, legenda, aksiTabel = true, judul, kosong = 'Belum ada data riwayat', sinkronId, className = '',
}) {
  const [tabel, setTabel] = useState(false);
  const warna = seri.map((s, i) => s.warna || WARNA_SERI[i % WARNA_SERI.length]);
  const sumbuWaktu = kunciX === 't';
  const panjang = data?.length || 0;
  const xAkhir = panjang ? data[panjang - 1]?.[kunciX] : null;
  const kunciSeri = seri.map((s) => s.kunci).join('|');

  // Olah data: jendela waktu → salin field yang dipakai (NaN → null) → cuplik
  const olah = useMemo(() => {
    if (!panjang) return [];
    let sumber = data;
    if (jendelaDtk && terhingga(xAkhir)) {
      const batasBawah = xAkhir - jendelaDtk;
      let i = sumber.length - 1;
      while (i > 0 && sumber[i - 1]?.[kunciX] >= batasBawah) i--;
      sumber = sumber.slice(i);
    }
    const bersih = [];
    for (const d of sumber) {
      const x = d?.[kunciX];
      if (!terhingga(x)) continue;
      const baris = { [kunciX]: x };
      for (const s of seri) {
        const v = d[s.kunci];
        baris[s.kunci] = terhingga(v) ? v : null;
      }
      bersih.push(baris);
    }
    return cuplik(bersih, maksTitik, seri[0]?.kunci);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, panjang, xAkhir, jendelaDtk, maksTitik, kunciX, kunciSeri]);

  const fmtX = formatX || (sumbuWaktu ? (t) => hariJam(t) : (x) => angka(x, 1));

  // Rentang data untuk domain & desimal sumbu (selalu sertakan ambang/zona agar garis referensi tidak pernah keluar plot)
  const { yMin, yMaks, xMin, xMaks, domainYFinal } = useMemo(() => {
    let a = Infinity, b = -Infinity;
    for (const d of olah) for (const s of seri) {
      const v = d[s.kunci];
      if (v != null) {
        if (v < a) a = v;
        if (v > b) b = v;
      }
    }
    let dom = domainY;
    if (!dom && terhingga(a) && terhingga(b)) {
      let lo = a;
      let hi = b;
      if (sertakanAmbang) {
        for (const am of ambang) if (terhingga(am?.y)) { lo = Math.min(lo, am.y); hi = Math.max(hi, am.y); }
        for (const z of zona) {
          if (terhingga(z?.dari)) { lo = Math.min(lo, z.dari); hi = Math.max(hi, z.dari); }
          if (terhingga(z?.sampai)) { lo = Math.min(lo, z.sampai); hi = Math.max(hi, z.sampai); }
        }
      }
      const span = Math.max(1e-3, hi - lo);
      const pad = span < 1e-2 ? Math.max(1, Math.abs(hi) * 0.2) : span * 0.12;
      const bawah = lo >= 0 ? Math.max(0, lo - pad) : lo - pad;
      const atas = hi + pad;
      dom = [Math.floor(bawah * 100) / 100, Math.ceil(atas * 100) / 100];
      if (dom[0] === dom[1]) dom = [dom[0], dom[1] + 1];
    }
    return { yMin: a, yMaks: b, xMin: olah[0]?.[kunciX], xMaks: olah[olah.length - 1]?.[kunciX], domainYFinal: dom || ['auto', 'auto'] };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [olah, kunciSeri, domainY, sertakanAmbang, ambang, zona]);

  const adaData = olah.length > 1 && terhingga(yMin);
  const desY = desSumbu ?? desOtomatis(((Array.isArray(domainYFinal) && terhingga(domainYFinal[1]) && terhingga(domainYFinal[0]) ? domainYFinal[1] - domainYFinal[0] : (yMaks - yMin))) || Math.abs(yMaks) * 0.1);
  const lintasHari = sumbuWaktu && terhingga(xMin) && xMaks - xMin > 86400 * 0.75;
  const ticks = sumbuWaktu && terhingga(xMin) ? tickWaktu(xMin, xMaks) : undefined;
  const formatTickX = sumbuWaktu
    ? (t) => (lintasHari && ((t % 86400) + 86400) % 86400 === 0 ? `H${Math.floor(t / 86400) + 1}` : jamMenit(t))
    : formatX || ((x) => angka(x, 1));
  const tampilLegenda = legenda ?? seri.length >= 2;
  const akhir = olah[olah.length - 1];
  const lebarY = Math.max(40, 14 + 7 * Math.max(angka(Array.isArray(domainYFinal) && terhingga(domainYFinal[1]) ? domainYFinal[1] : yMaks, desY).length, angka(Array.isArray(domainYFinal) && terhingga(domainYFinal[0]) ? domainYFinal[0] : yMin, desY).length));

  return (
    <figure className={`grafik ${className}`.trim()} aria-label={judul} style={{ margin: 0 }}>
      {(tampilLegenda || aksiTabel) && (
        <div className="grafik-kepala">
          {tampilLegenda && (
            <div className="grafik-legenda">
              {seri.map((s, i) => (
                <span className="grafik-legenda-item" key={s.kunci}>
                  <span className="grafik-kunci" style={{ color: warna[i] }} aria-hidden="true" />
                  {s.label}
                  {akhir && akhir[s.kunci] != null && (
                    <span className="grafik-legenda-nilai">{nilaiSatuan(akhir[s.kunci], s.des ?? 1, s.satuan)}</span>
                  )}
                </span>
              ))}
            </div>
          )}
          {aksiTabel && adaData && (
            <div className="grafik-aksi">
              <button
                type="button"
                className="chip kecil"
                aria-pressed={tabel}
                onClick={() => setTabel((x) => !x)}
                title={tabel ? 'Sembunyikan tabel data' : 'Tampilkan data sebagai tabel'}
              >
                <Ikon nama={tabel ? 'grafik' : 'tabel'} ukuran={14} />
                {tabel ? 'Grafik' : 'Tabel'}
              </button>
            </div>
          )}
        </div>
      )}
      <div className="grafik-plot" style={{ height: tinggi }}>
        {!adaData ? (
          <div className="grafik-kosong">{kosong}</div>
        ) : tabel ? (
          <div className="tabel-wadah" style={{ maxHeight: tinggi }}>
            <table className="tabel padat">
              <thead>
                <tr>
                  <th scope="col">{sumbuWaktu ? 'Waktu' : 'X'}</th>
                  {seri.map((s) => (
                    <th key={s.kunci} scope="col" className="rata-kanan">
                      {s.label}
                      {s.satuan ? ` (${s.satuan})` : ''}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {olah
                  .slice(-24)
                  .reverse()
                  .map((d) => (
                    <tr key={d[kunciX]}>
                      <td>{fmtX(d[kunciX])}</td>
                      {seri.map((s) => (
                        <td key={s.kunci} className="rata-kanan">
                          {angka(d[s.kunci], s.des ?? 1)}
                        </td>
                      ))}
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%" debounce={40}>
            <ComposedChart data={olah} margin={{ top: 10, right: 14, bottom: 2, left: 2 }} syncId={sinkronId}>
              <CartesianGrid stroke={GRAFIK.grid} vertical={false} />
              <XAxis
                dataKey={kunciX}
                type="number"
                domain={['dataMin', 'dataMax']}
                ticks={ticks}
                tickFormatter={formatTickX}
                stroke={GRAFIK.sumbu}
                tickLine={false}
                tickMargin={6}
                minTickGap={18}
                allowDataOverflow
              />
              <YAxis
                domain={domainYFinal}
                tickFormatter={(v) => angka(v, desY)}
                width={lebarY}
                axisLine={false}
                tickLine={false}
                tickMargin={4}
                allowDecimals
              />
              {zona.map((z, i) => (
                <ReferenceArea
                  key={`z${i}`}
                  y1={z.dari}
                  y2={z.sampai}
                  fill={warnaNada(z.nada || 'normal').solid}
                  fillOpacity={0.08}
                  stroke="none"
                  ifOverflow="hidden"
                  label={z.label ? { value: z.label, position: 'insideTopLeft', fill: NETRAL.ink3, fontSize: 10.5 } : undefined}
                />
              ))}
              {ambang.map((a, i) => (
                <ReferenceLine
                  key={`a${i}`}
                  y={a.y}
                  stroke={warnaNada(a.nada || 'cleaning').solid}
                  strokeDasharray="5 4"
                  strokeWidth={1.2}
                  ifOverflow="hidden"
                  label={a.label ? { value: a.label, position: 'insideTopRight', fill: NETRAL.ink2, fontSize: 10.5 } : undefined}
                />
              ))}
              {penanda.map((p, i) => (
                <ReferenceLine
                  key={`p${i}`}
                  x={p.x}
                  stroke={warnaNada(p.nada || 'netral').solid}
                  strokeDasharray="3 3"
                  strokeWidth={1.2}
                  ifOverflow="hidden"
                  label={p.label ? { value: p.label, position: 'insideTopLeft', fill: NETRAL.ink2, fontSize: 10.5 } : undefined}
                />
              ))}
              <Tooltip
                content={<IsiTooltip seri={seri} warna={warna} formatX={fmtX} />}
                cursor={{ stroke: GRAFIK.kursor, strokeWidth: 1 }}
                isAnimationActive={false}
              />
              {seri.map((s, i) =>
                jenis === 'area' || s.area ? (
                  <Area
                    key={s.kunci}
                    type={s.tipe || 'monotone'}
                    dataKey={s.kunci}
                    name={s.label}
                    stroke={warna[i]}
                    strokeWidth={2}
                    fill={warna[i]}
                    fillOpacity={0.1}
                    dot={false}
                    activeDot={{ r: 4, stroke: GRAFIK.permukaan, strokeWidth: 2 }}
                    isAnimationActive={false}
                    connectNulls={false}
                  />
                ) : (
                  <Line
                    key={s.kunci}
                    type={s.tipe || 'monotone'}
                    dataKey={s.kunci}
                    name={s.label}
                    stroke={warna[i]}
                    strokeWidth={2}
                    dot={false}
                    activeDot={{ r: 4, stroke: GRAFIK.permukaan, strokeWidth: 2 }}
                    isAnimationActive={false}
                    connectNulls={false}
                  />
                ),
              )}
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>
    </figure>
  );
}

export { GrafikGaris };
