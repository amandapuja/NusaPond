// =============================================================
// Unit Limbah — pemisah corong closed-loop anti-mampet (FR-19..FR-21):
// penampang SVG animasi, alur 6 langkah FR-20, Max Cycle Detection,
// grafik debit Q = F/K, tangki POC + float switch, pupuk padat, panen & jual B2B.
// =============================================================
import Kartu from '../../ui/Kartu.jsx';
import Ikon from '../../ui/Ikon.jsx';
import Lencana, { LencanaState } from '../../ui/Lencana.jsx';
import Segmen from '../../ui/Segmen.jsx';
import StatTile from '../../ui/StatTile.jsx';
import Tombol from '../../ui/Tombol.jsx';
import Meter from '../../ui/Meter.jsx';
import Tabel from '../../ui/Tabel.jsx';
import GrafikGaris from '../../ui/GrafikGaris.jsx';
import PanelSkenario from '../../ui/PanelSkenario.jsx';
import { angka, rupiah, hariJam } from '../../ui/format.js';
import { LIMBAH } from '../../sim/konstanta.js';
import './limbah.css';

const LANGKAH = [
  { n: 1, judul: 'Filtrasi awal', isi: 'Katup bawah terbuka, cairan melewati saringan stainless menuju tangki POC; padatan tertahan.' },
  { n: 2, judul: 'Deteksi penyumbatan', isi: 'Sensor waterflow memantau debit Q = F / K; debit turun drastis = pori saringan tertutup.' },
  { n: 3, judul: 'Tutup katup otomatis', isi: 'Motorized ball valve bawah menutup agar pengadukan tidak mendorong kotoran keluar.' },
  { n: 4, judul: 'Pengaduk anti-mampet', isi: 'Stirrer mengangkat kotoran padat yang menempel di permukaan saringan.' },
  { n: 5, judul: 'Buka katup & filtrasi lanjut', isi: 'Katup dibuka kembali; sisa fraksi cair tersaring lancar.' },
  { n: 6, judul: 'Max Cycle Detection', isi: 'Bila setelah 2–3 siklus debit tetap ≈ 0 → berhenti, tutup katup, notifikasi siap panen.' },
];

function langkahAktif(L) {
  if (L.state === 'SLUDGE_HARVEST_READY') return [6];
  if (L.state === 'WASTE_ANTI_CLOGGING') return L.sub === 'TUTUP_KATUP' ? [3] : L.sub === 'ADUK' ? [4] : [5];
  if (L.state === 'FILTRASI') return L.corong.sumbatan > 0.5 ? [1, 2] : [1];
  return [];
}

function Penampang({ L }) {
  const c = L.corong;
  const isi = Math.min(1, c.isiPersen / 100);
  const keranjang = Math.min(1, c.keranjangPersen / 100);
  const katup = L.katupBawah.posisi;
  const mengalir = L.debit.lpmAktual > 0.05;
  const poc = Math.min(1, L.tangkiPoc.isiL / L.tangkiPoc.kapasitasL);
  const padat = Math.min(1, L.pupukPadat.wadahKg / 40);
  // Corong: atas y=54 (x=68..252), leher saringan y=198 (x=145..175), bawah leher y=216
  const yCair = 198 - 144 * isi;
  const lebarDi = (y) => { const f = (y - 54) / 144; return { kiri: 68 + 77 * f, kanan: 252 - 77 * f }; };
  const ca = lebarDi(yCair);
  const tinggiLumpur = 6 + 34 * keranjang;
  const lu = lebarDi(198 - tinggiLumpur);
  const yFloat = 112 + 114 * (1 - LIMBAH.FLOAT_PENUH_FRAKSI);
  return (
    <svg
      viewBox="0 0 620 374"
      className="v-limbah-svg"
      role="img"
      aria-label={`Penampang unit corong: isi ${angka(c.isiPersen, 0)}%, keranjang ${angka(c.keranjangPersen, 0)}%, katup ${katup > 0.5 ? 'terbuka' : 'tertutup'}, debit ${angka(L.debit.lpm, 1)} L/mnt`}
    >
      <defs>
        <linearGradient id="vl-cair" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#21979F" stopOpacity="0.88" />
          <stop offset="1" stopColor="#5B7E42" stopOpacity="0.92" />
        </linearGradient>
        <linearGradient id="vl-poc" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#9CBF5B" />
          <stop offset="1" stopColor="#5E7F2A" />
        </linearGradient>
        <linearGradient id="vl-lumpur" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7C623D" />
          <stop offset="1" stopColor="#4F3D24" />
        </linearGradient>
        <linearGradient id="vl-motor" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#0E75BB" />
          <stop offset="1" stopColor="#00969B" />
        </linearGradient>
      </defs>

      {/* Pipa masuk dari bottom drain kolam + flensa */}
      <path d="M 10 38 H 104 V 56" className="v-limbah-pipa" />
      <rect x="96" y="52" width="16" height="5" rx="2" className="v-limbah-flensa" />
      <text x="12" y="26" className="v-limbah-teks">dari bottom drain kolam</text>
      {L.state === 'PENGENDAPAN' && L.timer < 120 && <circle cx="104" cy="60" r="4" className="v-limbah-tetes" />}

      {/* Rangka penopang corong */}
      <path d="M 78 134 V 248 M 242 134 V 248 M 78 214 H 142 M 178 214 H 242" className="v-limbah-rangka" />

      {/* Cairan & endapan di corong */}
      {isi > 0.005 && (
        <polygon points={`${ca.kiri},${yCair} ${ca.kanan},${yCair} 175,198 145,198`} fill="url(#vl-cair)" className="v-limbah-transisi" />
      )}
      {keranjang > 0.01 && (
        <polygon points={`${lu.kiri},${198 - tinggiLumpur} ${lu.kanan},${198 - tinggiLumpur} 175,198 145,198`} fill="url(#vl-lumpur)" className="v-limbah-transisi" />
      )}

      {/* Dinding corong + bibir flensa atas */}
      <path d="M 62 54 H 74 M 246 54 H 258" className="v-limbah-flensa-garis" />
      <path d="M 68 54 L 145 198 V 218 M 252 54 L 175 198 V 218" className="v-limbah-dinding" />

      {/* Removable Filter Basket (saringan stainless + pegangan angkat) */}
      <path d="M 134 190 V 198 H 186 V 190" className="v-limbah-pegangan" />
      <line x1="138" y1="198" x2="182" y2="198" className="v-limbah-saringan" />
      <line x1="186" y1="198" x2="210" y2="184" className="v-limbah-panah" />
      <text x="214" y="180" className="v-limbah-teks-kuat-kecil">Saringan stainless</text>
      <text x="214" y="194" className="v-limbah-teks">keranjang {angka(c.keranjangPersen, 0)}%</text>

      {/* Motor DC Pengaduk (Stirrer) + Kopling + Baling-baling */}
      <rect x="138" y="28" width="44" height="5" rx="2" className="v-limbah-flensa" />
      <rect x="145" y="10" width="30" height="18" rx="4" fill="url(#vl-motor)" />
      <rect x="155" y="28" width="10" height="8" rx="2" className="v-limbah-flensa" />
      <line x1="160" y1="36" x2="160" y2="178" className="v-limbah-poros" />
      <g className="v-limbah-baling" data-aktif={L.pengaduk.aktif ? 'true' : 'false'} style={{ transformOrigin: '160px 178px' }}>
        <rect x="134" y="174" width="52" height="7" rx="3.5" />
        <circle cx="160" cy="177.5" r="4.5" className="v-limbah-poros-hub" />
      </g>
      <circle cx="170" cy="19" r="2.6" className="v-limbah-led" data-on={L.pengaduk.aktif ? 'true' : 'false'} />
      <text x="183" y="18" className="v-limbah-teks-kuat-kecil">Motor Stirrer 12V</text>
      <text x="183" y="31" className="v-limbah-teks">{L.pengaduk.aktif ? `aktif · ${angka(L.pengaduk.rpm, 0)} rpm` : 'siaga (diam)'}</text>

      {/* Motorized Ball Valve 12V (katup bermotor bawah) */}
      <g transform="translate(160 232)">
        <rect x="-26" y="-8" width="14" height="16" rx="3" className="v-limbah-aktuator" />
        <circle r="12" className="v-limbah-katup" data-buka={katup > 0.5 ? 'true' : 'false'} />
        <line
          x1={-8.5 * Math.cos((katup * Math.PI) / 2)}
          y1={-8.5 * Math.sin((katup * Math.PI) / 2)}
          x2={8.5 * Math.cos((katup * Math.PI) / 2)}
          y2={8.5 * Math.sin((katup * Math.PI) / 2)}
          className="v-limbah-katup-bilah"
        />
      </g>
      <text x="180" y="229" className="v-limbah-teks-kuat-kecil">Motorized Ball Valve</text>
      <text x="180" y="242" className="v-limbah-teks">{katup > 0.95 ? 'BUKA penuh' : katup < 0.05 ? 'TUTUP rapat' : 'bergerak…'}</text>

      {/* Jalur keluaran ke Tangki POC + Sensor Waterflow Hall YF-S201 */}
      <path d="M 160 245 V 280 H 410 V 230" className="v-limbah-pipa" />
      {mengalir && <path d="M 160 245 V 280 H 410 V 230" className="v-limbah-aliran" />}
      <g transform="translate(286 280)">
        <rect x="-38" y="-15" width="76" height="30" rx="7" className="v-limbah-flow" data-alir={mengalir ? 'true' : 'false'} />
        <circle cx="-27" cy="0" r="3" className="v-limbah-led" data-on={mengalir ? 'true' : 'false'} />
        <text x="5" y="4" textAnchor="middle" className="v-limbah-teks-flow">{angka(L.debit.lpm, 1)} L/m</text>
      </g>
      <text x="286" y="311" textAnchor="middle" className="v-limbah-teks">Sensor Waterflow YF-S201 · {angka(L.debit.frekuensiHz, 1)} Hz</text>

      {/* Tangki POC (IBC/Drum) + Skala Level + Float Switch */}
      <rect x="366" y="106" width="88" height="124" rx="10" className="v-limbah-tangki" />
      <rect x="394" y="98" width="32" height="8" rx="3" className="v-limbah-flensa" />
      <rect
        x="370"
        y={110 + 116 * (1 - poc)}
        width="80"
        height={Math.max(0, 116 * poc)}
        rx="6"
        fill="url(#vl-poc)"
        className="v-limbah-transisi"
      />
      {[0.25, 0.5, 0.75].map((f) => (
        <line key={f} x1="370" y1={110 + 116 * (1 - f)} x2="379" y2={110 + 116 * (1 - f)} className="v-limbah-skala" />
      ))}
      <line x1="454" y1={yFloat} x2="472" y2={yFloat} className="v-limbah-float" data-penuh={L.tangkiPoc.floatPenuh ? 'true' : 'false'} />
      <circle cx="475" cy={yFloat} r="4.5" className="v-limbah-float-bola" data-penuh={L.tangkiPoc.floatPenuh ? 'true' : 'false'} />
      <text x="410" y="88" textAnchor="middle" className="v-limbah-teks-kuat">Tangki POC</text>
      <text x="410" y="174" textAnchor="middle" className="v-limbah-teks-tangki">{angka(L.tangkiPoc.isiL, 0)} L</text>
      <text x="485" y={yFloat - 2} className="v-limbah-teks-kuat-kecil">Float Switch</text>
      <text x="485" y={yFloat + 11} className="v-limbah-teks">{L.tangkiPoc.floatPenuh ? 'status PENUH' : 'status aman'}</text>

      {/* Wadah Pupuk Padat (dengan margin bawah lega) */}
      <path d="M 498 250 h 88 l -9 64 h -70 z" className="v-limbah-wadah" />
      <rect
        x="509"
        y={311 - 56 * padat}
        width="66"
        height={Math.max(0, 56 * padat)}
        rx="2"
        className="v-limbah-padat v-limbah-transisi"
      />
      <text x="542" y="240" textAnchor="middle" className="v-limbah-teks-kuat">Pupuk padat</text>
      <text x="542" y="332" textAnchor="middle" className="v-limbah-teks-kuat-kecil">{angka(L.pupukPadat.wadahKg, 1)} kg</text>

      {/* Ringkasan bawah rapi di dalam viewBox */}
      <rect x="12" y="344" width="596" height="24" rx="7" className="v-limbah-kaki-bg" />
      <text x="24" y="360" className="v-limbah-teks">
        Corong {angka(c.isiL, 0)} / {angka(c.kapasitasL, 0)} L · Padatan tertahan {angka(c.padatanTotalKg, 2)} kg · Sumbatan {angka(100 * c.sumbatan, 0)}%
      </text>
    </svg>
  );
}

export default function LimbahView({ sim, aksi }) {
  const L = sim.limbah;
  const R = L.ringkasan();
  const aktif = langkahAktif(L);
  const kpi = sim.kpi();
  const panen = () => {
    const r = sim.panenPupukPadat();
    aksi.toast({ level: r.ok ? 'aman' : 'peringatan', judul: r.ok ? `Panen pupuk padat ${angka(r.kg, 1)} kg` : 'Panen belum bisa', isi: r.ok ? `Nilai ${rupiah(r.rp)} — keranjang dikosongkan tanpa membongkar saringan.` : r.alasan });
    aksi.segarkan();
  };
  const jual = () => {
    const r = sim.jualPoc();
    aksi.toast({ level: r.ok ? 'aman' : 'peringatan', judul: r.ok ? `POC terjual ${angka(r.liter, 0)} L` : 'Penjualan POC ditolak', isi: r.ok ? `Pendapatan ${rupiah(r.rp)} (B2B, asumsi harga).` : r.alasan });
    aksi.segarkan();
  };
  return (
    <div className="halaman v-limbah">
      <div className="v-limbah-stat">
        <StatTile label="State unit" nilai={R.label} tambahan={<LencanaState state={L.state} ukuran="kecil" />} sub={R.subLabel || (R.tahan ? 'filtrasi ditahan' : '')} />
        <StatTile label="Debit terukur" nilai={R.debitLpm} des={1} satuan="L/mnt" sub={`ambang mampet ${angka(L.debit.ambangMampetLpm, 1)} L/mnt`} ikon="gelombang" />
        <StatTile label="Siklus anti-mampet" nilai={`${R.siklus} / ${R.maksSiklus}`} sub="Max Cycle Detection" ikon="pengaduk" nada={R.siklus ? 'limbah' : undefined} />
        <StatTile label="Limbah teralihkan" nilai={kpi.limbahTeralihkanPersen} des={0} satuan="%" sub="target PRD 100%" nada="normal" ikon="corong" />
        <StatTile label="Pendapatan limbah" nilai={rupiah(kpi.pendapatanLimbahRp, { ringkas: true })} sub={`POC ${angka(L.tangkiPoc.terjualL, 0)} L · padat ${angka(L.pupukPadat.dipanenKg, 1)} kg`} ikon="uang" nada="normal" />
      </div>

      <div className="v-limbah-dua">
        <Kartu judul="Penampang unit corong (Gambar 3)" sub={R.layar} ikon="corong" nada={R.nada}>
          <Penampang L={L} />
        </Kartu>
        <Kartu judul="Alur anti-mampet FR-20" sub="Langkah aktif menyala sesuai state" ikon="sinkron">
          <ol className="v-limbah-alur">
            {LANGKAH.map((s) => (
              <li key={s.n} data-aktif={aktif.includes(s.n) ? 'true' : undefined}>
                <span>{s.n}</span>
                <div><strong>{s.judul}</strong><small>{s.isi}</small></div>
              </li>
            ))}
          </ol>
          <div className="v-limbah-siklus" aria-label={`Siklus ${R.siklus} dari ${R.maksSiklus}`}>
            {Array.from({ length: R.maksSiklus }, (_, i) => <span key={i} data-isi={i < R.siklus ? 'true' : undefined}>{i + 1}</span>)}
            <Segmen ukuran="kecil" nilai={L.siklus.maks} onUbah={(n) => { L.aturMaksSiklus(n); aksi.segarkan(); }} ariaLabel="Batas siklus" opsi={[{ nilai: 2, label: 'Maks 2' }, { nilai: 3, label: 'Maks 3' }]} />
          </div>
          {!R.bisaTerima && <p className="v-limbah-catatan v-limbah-tolak"><Ikon nama="peringatan" ukuran={13} /> Kuras kolam ditahan: {R.alasanTolak}</p>}
        </Kartu>
      </div>

      <Kartu judul="Debit waterflow & isi corong" sub={`Q = F / K · K = ${angka(L.debit.kFlow, 2)} Hz per L/mnt${L.debit.kalibrasi ? ' (terkalibrasi)' : ' (default pabrik)'}`} ikon="grafik">
        <GrafikGaris data={L.riwayat} jendelaDtk={6 * 3600} tinggi={210} judul="Debit unit limbah"
          seri={[{ kunci: 'lpm', label: 'Debit', satuan: 'L/mnt', des: 1, area: true }, { kunci: 'isiL', label: 'Isi corong', satuan: 'L', des: 0 }]}
          ambang={[{ y: L.debit.ambangMampetLpm, label: 'ambang mampet', nada: 'cleaning' }]} />
      </Kartu>

      <div className="v-limbah-tiga">
        <Kartu judul="Tangki POC (bahan baku B2B)" sub={L.tangkiPoc.nama} ikon="tangki" nada={L.tangkiPoc.floatPenuh ? 'aerasi' : undefined}
          aksi={<Segmen ukuran="kecil" nilai={L.tangkiPoc.id} onUbah={(id) => { const r = L.aturTangki(id); if (r && r.ok === false) aksi.toast({ level: 'peringatan', judul: 'Ganti tangki ditolak', isi: r.alasan }); aksi.segarkan(); }} ariaLabel="Tipe tangki" opsi={LIMBAH.TANGKI_POC.map((t) => ({ nilai: t.id, label: t.id === 'ibc' ? 'IBC 1.000 L' : 'Drum 200 L' }))} />}>
          <div className="tumpuk">
            <Meter label="Isi tangki" nilai={R.pocPersen} min={0} maks={100} des={0} satuan="%" zona={[{ dari: 0, sampai: 95, nada: 'normal' }, { dari: 95, sampai: 100, nada: 'aerasi' }]} />
            <div className="grid-2">
              <StatTile kecil label="Isi" nilai={L.tangkiPoc.isiL} satuan="L" />
              <StatTile kecil label="Nilai jual" nilai={rupiah(L.tangkiPoc.isiL * LIMBAH.HARGA_POC_PER_L, { ringkas: true })} sub={`${rupiah(LIMBAH.HARGA_POC_PER_L)}/L (asumsi)`} />
              <StatTile kecil label="N-P-K (asumsi)" nilai={`${angka(L.tangkiPoc.npk.n, 0)}-${angka(L.tangkiPoc.npk.p, 0)}-${angka(L.tangkiPoc.npk.k, 0)}`} sub="mg/L estimasi kasar" />
              <StatTile kecil label="TSS lolos" nilai={L.tangkiPoc.tssMgL} satuan="mg/L" />
            </div>
            <Tombol varian="daun" ikon="uang" penuh onClick={jual} disabled={L.tangkiPoc.isiL < 1}>Jual POC ke pabrik pupuk (B2B)</Tombol>
          </div>
        </Kartu>
        <Kartu judul="Pupuk padat siap pakai" sub="Tanpa pengering — diambil lewat removable filter basket" ikon="keranjang" nada={R.siapPanen ? 'panen' : undefined}>
          <div className="tumpuk">
            <Meter label="Keranjang saringan" nilai={R.keranjangPersen} min={0} maks={100} des={0} satuan="%" nada={R.siapPanen ? 'panen' : 'teal'} />
            <div className="grid-2">
              <StatTile kecil label="Tertahan di corong" nilai={R.padatanKg} des={2} satuan="kg" />
              <StatTile kecil label="Di wadah" nilai={L.pupukPadat.wadahKg} des={1} satuan="kg" />
              <StatTile kecil label="Total dipanen" nilai={L.pupukPadat.dipanenKg} des={1} satuan="kg" />
              <StatTile kecil label="Harga" nilai={rupiah(LIMBAH.HARGA_PUPUK_PADAT_PER_KG)} sub="per kg (asumsi)" />
            </div>
            <Tombol varian={R.siapPanen ? 'utama' : 'garis'} ikon="keranjang" penuh onClick={panen}>{R.siapPanen ? 'Panen pupuk padat sekarang' : 'Panen (belum siap)'}</Tombol>
          </div>
        </Kartu>
        <Kartu judul="Skenario unit limbah" ikon="play">
          <PanelSkenario sim={sim} aksi={aksi} kategori={['limbah']} />
          <div className="spasi" />
          <p className="v-limbah-catatan">Kuras kolam otomatis terjadi saat CLEANING (maks {Math.round(100 * 0.2)}% volume). Picu “Overfeeding manual” di Budidaya untuk melihat aliran ke corong.</p>
        </Kartu>
      </div>

      <Kartu judul="Log batch & siklus" ikon="riwayat" tanpaPad>
        <Tabel padat zebra maksTinggi={240} data={L.siklusLog.slice().reverse().slice(0, 20)} kunciBaris="no" kosong="Belum ada siklus anti-mampet"
          kolom={[
            { kunci: 't', label: 'Waktu', render: (v) => hariJam(v) },
            { kunci: 'batch', label: 'Batch', rata: 'kanan' },
            { kunci: 'ke', label: 'Siklus', rata: 'kanan', render: (v, b) => `${v} / ${b.maks}` },
            { kunci: 'debitPemicu', label: 'Debit pemicu', rata: 'kanan', render: (v) => `${angka(v, 2)} L/mnt` },
            { kunci: 'debitSesudah', label: 'Debit sesudah', rata: 'kanan', render: (v) => (Number.isFinite(v) ? `${angka(v, 2)} L/mnt` : '…') },
            { kunci: 'penyebab', label: 'Penyebab (twin)', render: (v) => <Lencana nada={v === 'MAMPET' ? 'limbah' : 'netral'} kecil>{v === 'MAMPET' ? 'Mampet' : 'Air habis'}</Lencana> },
            { kunci: 'hasil', label: 'Hasil', render: (v) => v || 'menunggu' },
          ]} />
      </Kartu>
    </div>
  );
}
