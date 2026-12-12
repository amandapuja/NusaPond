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
  // corong: atas y=40 (lebar 80..280), saringan y=190, leher 165..195
  const yCair = 190 - 150 * isi;
  const lebarDi = (y) => { const f = (y - 40) / 150; return { kiri: 80 + 85 * f, kanan: 280 - 85 * f }; };
  const ca = lebarDi(yCair);
  const tinggiLumpur = 6 + 34 * keranjang;
  const lu = lebarDi(190 - tinggiLumpur);
  return (
    <svg viewBox="0 0 560 330" className="v-limbah-svg" role="img" aria-label={`Penampang unit corong: isi ${angka(c.isiPersen, 0)}%, keranjang ${angka(c.keranjangPersen, 0)}%, katup ${katup > 0.5 ? 'terbuka' : 'tertutup'}, debit ${angka(L.debit.lpm, 1)} L/mnt`}>
      <defs>
        <linearGradient id="vl-cair" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#5FB4BB" /><stop offset="1" stopColor="#7A8F5A" /></linearGradient>
        <linearGradient id="vl-poc" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#9CBF5B" /><stop offset="1" stopColor="#5E7F2A" /></linearGradient>
      </defs>
      {/* pipa masuk dari bottom drain kolam */}
      <path d="M 0 30 H 120 V 46" className="v-limbah-pipa" />
      <text x="6" y="22" className="v-limbah-teks">dari bottom drain kolam</text>
      {L.state === 'PENGENDAPAN' && L.timer < 120 && <circle cx="120" cy="40" r="4" className="v-limbah-tetes" />}
      {/* cairan di corong */}
      {isi > 0.005 && <polygon points={`${ca.kiri},${yCair} ${ca.kanan},${yCair} 195,190 165,190`} fill="url(#vl-cair)" opacity="0.85" />}
      {/* endapan di atas saringan */}
      {keranjang > 0.01 && (
        <g data-aduk={L.pengaduk.aktif ? 'true' : 'false'}>
          {Array.from({ length: 6 }, (_, i) => {
            const f0 = i / 6;
            const f1 = (i + 1) / 6;
            const celah = 2.2; // jarak antar bongkah agar terlihat terpisah
            const xa = lu.kiri + (lu.kanan - lu.kiri) * f0 + celah;
            const xb = lu.kiri + (lu.kanan - lu.kiri) * f1 - celah;
            const xc = 165 + 30 * f1 - celah;
            const xd = 165 + 30 * f0 + celah;
            return (
              <polygon
                key={i}
                points={`${xa},${190 - tinggiLumpur} ${xb},${190 - tinggiLumpur} ${xc},190 ${xd},190`}
                className="v-limbah-lumpur v-limbah-lumpur-pecah"
                style={{ '--d': `${i * 0.11}s`, '--arah': i % 2 ? 1 : -1 }}
              />
            );
          })}
        </g>
      )}
      {/* dinding corong */}
      <path d="M 80 40 L 165 190 V 210 M 280 40 L 195 190 V 210" className="v-limbah-dinding" />
      {/* saringan / keranjang */}
      <line x1="150" y1="190" x2="210" y2="190" className="v-limbah-saringan" />
      <text x="14" y="214" className="v-limbah-teks">saringan stainless · keranjang {angka(c.keranjangPersen, 0)}%</text>
      {/* pengaduk */}
      <line x1="180" y1="10" x2="180" y2="170" className="v-limbah-poros" />
      <rect x="168" y="2" width="24" height="14" rx="3" className="v-limbah-motor" />
      <g className="v-limbah-baling" data-aktif={L.pengaduk.aktif ? 'true' : 'false'} style={{ transformOrigin: '180px 170px' }}>
        <ellipse cx="180" cy="170" rx="24" ry="5" />
      </g>
      <text x="196" y="28" className="v-limbah-teks">stirrer {L.pengaduk.aktif ? `${angka(L.pengaduk.rpm, 0)} rpm` : 'diam'}</text>
      {/* katup bawah */}
      <g transform="translate(180 222)">
        <circle r="11" className="v-limbah-katup" data-buka={katup > 0.5 ? 'true' : 'false'} />
        <line x1={-8 * Math.cos(katup * Math.PI / 2)} y1={-8 * Math.sin(katup * Math.PI / 2)} x2={8 * Math.cos(katup * Math.PI / 2)} y2={8 * Math.sin(katup * Math.PI / 2)} className="v-limbah-katup-bilah" />
      </g>
      <text x="198" y="226" className="v-limbah-teks">ball valve {katup > 0.95 ? 'BUKA' : katup < 0.05 ? 'TUTUP' : 'bergerak'}</text>
      {/* jalur keluaran + waterflow */}
      <path d="M 180 233 V 262 H 400 V 228" className="v-limbah-pipa" />
      {mengalir && <path d="M 180 233 V 262 H 400 V 228" className="v-limbah-aliran" />}
      {mengalir && <path d="M 120 44 C 132 92, 152 136, 178 170" className="v-limbah-aliran" />}
      <g transform="translate(290 262)">
        <rect x="-26" y="-13" width="52" height="26" rx="6" className="v-limbah-flow" />
        <text y="4" textAnchor="middle" className="v-limbah-teks-flow">{angka(L.debit.lpm, 1)} L/m</text>
      </g>
      <text x="262" y="292" className="v-limbah-teks">waterflow YF-S201 · {angka(L.debit.frekuensiHz, 1)} Hz</text>
      {/* tangki POC */}
      <rect x="360" y="110" width="80" height="118" rx="8" className="v-limbah-tangki" />
      <rect x="363" y={113 + 112 * (1 - poc)} width="74" height={112 * poc} rx="5" fill="url(#vl-poc)" />
      <line x1="440" y1={113 + 112 * (1 - LIMBAH.FLOAT_PENUH_FRAKSI)} x2="452" y2={113 + 112 * (1 - LIMBAH.FLOAT_PENUH_FRAKSI)} className="v-limbah-float" data-penuh={L.tangkiPoc.floatPenuh ? 'true' : 'false'} />
      <text x="400" y="100" textAnchor="middle" className="v-limbah-teks-kuat">Tangki POC</text>
      <text x="400" y="176" textAnchor="middle" className="v-limbah-teks-tangki">{angka(L.tangkiPoc.isiL, 0)} L</text>
      <text x="456" y={117 + 112 * (1 - LIMBAH.FLOAT_PENUH_FRAKSI)} className="v-limbah-teks">float {L.tangkiPoc.floatPenuh ? 'PENUH' : 'ok'}</text>
      {/* wadah pupuk padat */}
      <path d="M 470 250 h 80 l -8 60 h -64 z" className="v-limbah-wadah" />
      <rect x="480" y={308 - 54 * padat} width="62" height={54 * padat} className="v-limbah-padat" />
      <text x="510" y="242" textAnchor="middle" className="v-limbah-teks-kuat">Pupuk padat</text>
      <text x="510" y="326" textAnchor="middle" className="v-limbah-teks">{angka(L.pupukPadat.wadahKg, 1)} kg</text>
      <text x="14" y="314" className="v-limbah-teks">Isi corong {angka(c.isiL, 0)} / {angka(c.kapasitasL, 0)} L · padatan {angka(c.padatanTotalKg, 2)} kg</text>
      <text x="14" y="326" className="v-limbah-teks">sumbatan saringan {angka(100 * c.sumbatan, 0)}%</text>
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
          <div className="v-limbah-demo">
            <span>Animasi mengikuti state simulasi: cairan, endapan, debit, dan katup bergerak sesuai proses nyata.</span>
            <Tombol ukuran="kecil" varian="utama" ikon="play" onClick={() => {
              // Percepatan simulasi diturunkan dulu supaya tahapan siklus terbaca,
              // bukan melompat dalam 4 detik.
              aksi.aturKecepatan?.(25);
              const r = sim.skenario('mampetParah');
              aksi.toast({ level: 'aman', judul: 'Siklus filtrasi dijalankan (25× agar tahapan terbaca)', isi: r?.pesan || 'Endapan menutup pori saringan — amati alur, katup, dan pengaduk.' });
              aksi.segarkan();
            }}>
              Jalankan siklus filtrasi
            </Tombol>
          </div>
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
