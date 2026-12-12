// =============================================================
// Keamanan Siber — Smart Security Gateway (FR-08..FR-12):
// Device DNA, monitor trafik, Isolation Forest, isolasi otomatis,
// decoy/honeypot, fault detection, simulasi serangan, 0 eksposur publik.
// =============================================================
import { useState } from 'react';
import Kartu from '../../ui/Kartu.jsx';
import Ikon from '../../ui/Ikon.jsx';
import Lencana from '../../ui/Lencana.jsx';
import Saklar from '../../ui/Saklar.jsx';
import StatTile from '../../ui/StatTile.jsx';
import Tabel from '../../ui/Tabel.jsx';
import Tombol from '../../ui/Tombol.jsx';
import Segmen from '../../ui/Segmen.jsx';
import GrafikGaris from '../../ui/GrafikGaris.jsx';
import PanelSkenario from '../../ui/PanelSkenario.jsx';
import { angka, persenDari, hariJam, waktuRelatif, jamMenitDetik } from '../../ui/format.js';
import './keamanan.css';

const NADA_STATUS = {
  TERVERIFIKASI: 'normal', BARU: 'limbah', MENCURIGAKAN: 'aerasi', TERISOLASI: 'keamanan', DIBLOKIR: 'cleaning', OFFLINE: 'netral', UMPAN: 'panen',
};

function SkorBar({ nilai, ambang }) {
  const v = Number.isFinite(nilai) ? nilai : 0;
  return (
    <span className="v-keamanan-skor" data-lewat={v >= ambang ? 'true' : undefined} title={`Skor anomali ${angka(v, 2)} (ambang ${angka(ambang, 2)})`}>
      <span className="v-keamanan-skor-jalur"><span style={{ width: `${100 * v}%` }} /><i style={{ left: `${100 * ambang}%` }} /></span>
      <b>{angka(v, 2)}</b>
    </span>
  );
}

function Insiden({ ins, tKini }) {
  const [buka, setBuka] = useState(false);
  return (
    <li className="v-keamanan-insiden" data-status={ins.status}>
      <button type="button" className="v-keamanan-insiden-kepala" onClick={() => setBuka(!buka)} aria-expanded={buka}>
        <Ikon nama={ins.status === 'AKTIF' ? 'perisai-peringatan' : 'perisai-cek'} ukuran={18} />
        <span>
          <strong>{ins.label}</strong>
          <small>{ins.perangkatNama} · {ins.ip} · {waktuRelatif(ins.t, tKini)}</small>
        </span>
        <Lencana nada={ins.status === 'AKTIF' ? 'keamanan' : ins.status === 'DIPULIHKAN' ? 'normal' : 'limbah'} kecil kedip={ins.status === 'AKTIF'}>{ins.tindakan} · {ins.status}</Lencana>
        <Ikon nama={buka ? 'chevron-atas' : 'chevron-bawah'} ukuran={16} />
      </button>
      {buka && (
        <div className="v-keamanan-insiden-isi">
          <p>{ins.ringkas}</p>
          <div className="v-keamanan-insiden-meta">
            <span>Deteksi: <b>{ins.sumberDeteksi}</b></span>
            <span>Skor: <b>{angka(ins.skor, 2)}</b> / ambang {angka(ins.ambang, 2)}</span>
            {Number.isFinite(ins.latensiDeteksiDtk) && <span>Latensi deteksi: <b>{angka(ins.latensiDeteksiDtk, 0)} dtk</b></span>}
            <span>Paket diblokir: <b>{angka(ins.paketDiblokir, 0)}</b></span>
          </div>
          {ins.alasan?.length > 0 && <ul className="v-keamanan-alasan">{ins.alasan.map((a, i) => <li key={i}>{a}</li>)}</ul>}
          {ins.langkah?.length > 0 && (
            <ol className="v-keamanan-langkah">
              {ins.langkah.map((l, i) => (
                <li key={i}><span>{l.offsetMs != null ? `+${angka(l.offsetMs, 0)} ms` : jamMenitDetik(l.t)}</span><b>{l.label}</b>{l.detail && <small>{l.detail}</small>}</li>
              ))}
            </ol>
          )}
        </div>
      )}
    </li>
  );
}

export default function KeamananView({ sim, aksi, idKolam }) {
  const g = sim.keamanan;
  const r = g.ringkasan;
  const [tampil, setTampil] = useState('sah');
  const ambang = g.opsi.ambangAnomali;
  const perangkat = g.perangkat.filter((p) => (tampil === 'semua' ? true : tampil === 'sah' ? p.jenis !== 'asing' && p.jenis !== 'decoy' : p.jenis === 'asing' || p.jenis === 'decoy'));
  const pulihkan = (p) => {
    const h = sim.pulihkanNode(p.id);
    aksi.toast({ level: h.ok ? 'aman' : 'peringatan', judul: h.ok ? `${p.nama} dipulihkan` : `Pemulihan ${p.nama} ditolak`, isi: h.pesan || h.alasan });
    aksi.segarkan();
  };
  const nadaSkor = r.skorKeamanan >= 85 ? 'normal' : r.skorKeamanan >= 60 ? 'aerasi' : 'keamanan';
  const mm = r.modelAnomali?.metrik || {};

  return (
    <div className="halaman v-keamanan">
      <div className="v-keamanan-stat">
        <StatTile label="Skor keamanan" nilai={r.skorKeamanan} satuan="/100" nada={nadaSkor} ikon="perisai" />
        <StatTile label="Eksposur IP publik" nilai={r.eksposurPublik} sub="semua node di LAN 192.168.50.0/24 di balik NAT" nada="normal" ikon="jaringan" />
        <StatTile label="Cakupan Device DNA" nilai={r.cakupanDna} satuan="%" ikon="sidik" />
        <StatTile label="Insiden aktif" nilai={r.insidenAktif} sub={`${r.insidenTotal} total`} nada={r.insidenAktif ? 'keamanan' : undefined} ikon="peringatan" />
        <StatTile label="Terisolasi / diblokir" nilai={`${r.terisolasi} / ${r.diblokir}`} ikon="kunci" nada={r.terisolasi ? 'keamanan' : undefined} />
        <StatTile label="Paket diblokir" nilai={r.paketDiblokir} ikon="filter" />
      </div>

      <Kartu judul="Inventaris Device DNA (FR-08)" sub={`${r.totalPerangkat} perangkat · sidik = MAC + hash firmware + pola jaringan + topik MQTT`} ikon="sidik" tanpaPad
        aksi={<Segmen ukuran="kecil" nilai={tampil} onUbah={setTampil} ariaLabel="Saring perangkat" opsi={[{ nilai: 'sah', label: 'Terdaftar' }, { nilai: 'lain', label: 'Asing & decoy' }, { nilai: 'semua', label: 'Semua' }]} />}>
        <Tabel padat zebra maksTinggi={380} data={perangkat} kunciBaris="id" kosong="Tidak ada perangkat pada filter ini"
          kolom={[
            { kunci: 'nama', label: 'Perangkat', render: (v, p) => <span className="v-keamanan-nama"><strong>{v}</strong><small>{p.jenisLabel}{p.kolamId ? ` · Kolam ${p.kolamId}` : ''}</small></span> },
            { kunci: 'ip', label: 'IP / MAC', mono: true, render: (v, p) => <span className="v-keamanan-nama"><span>{v}</span><small>{p.mac}</small></span> },
            { kunci: 'firmware', label: 'Firmware', render: (f) => (f ? <span className="v-keamanan-nama"><span>{f.versi}</span><small data-buruk={f.cocok === false ? 'true' : undefined}>{f.cocok === false ? 'hash TIDAK cocok' : 'hash cocok'}</small></span> : '—') },
            { kunci: 'dna', label: 'Kecocokan DNA', rata: 'kanan', render: (d) => (d ? persenDari(d.kecocokan, 0) : '—') },
            { kunci: 'skorAnomali', label: 'Skor anomali (IF)', render: (v) => <SkorBar nilai={v} ambang={ambang} /> },
            { kunci: 'status', label: 'Status', render: (v) => <Lencana nada={NADA_STATUS[v] || 'netral'} kecil kedip={v === 'TERISOLASI'}>{v}</Lencana> },
            {
              kunci: 'aksi', label: '', rata: 'kanan',
              render: (_, p) => (p.status === 'TERISOLASI' || p.status === 'DIBLOKIR' || p.status === 'MENCURIGAKAN') && p.jenis !== 'asing'
                ? <Tombol ukuran="kecil" ikon="reset" onClick={() => pulihkan(p)}>Pulihkan</Tombol> : null,
            },
          ]} />
      </Kartu>

      <div className="v-keamanan-dua">
        <Kartu judul="Monitor trafik LAN" sub={`${angka(r.ppsTotal, 0)} pps · ${angka(r.mbpsLan, 2)} Mbps · utilisasi ${angka(g.lalulintas.utilisasiPersen, 1)}%`} ikon="denyut">
          <GrafikGaris data={g.lalulintas.riwayat} tinggi={200} judul="Trafik LAN" jendelaDtk={3600}
            seri={[{ kunci: 'pps', label: 'Paket/dtk', des: 0, area: true }, { kunci: 'anomaliMaks', label: 'Skor anomali maks', des: 2 }]}
            ambang={[{ y: ambang, label: 'ambang isolasi', nada: 'keamanan' }]} />
        </Kartu>
        <Kartu judul="AI Anomaly Detection" sub={`${r.modelAnomali?.nama} · ${r.modelAnomali?.nPohon} pohon · ψ = ${r.modelAnomali?.ukuranSampel}`} ikon="ai">
          <div className="tumpuk">
            <label className="bidang">
              <span className="bidang-label">Ambang skor isolasi: <b>{angka(ambang, 2)}</b> (disarankan {angka(r.modelAnomali?.ambangDisarankan, 2)})</span>
              <input type="range" min={0.5} max={0.95} step={0.01} value={ambang} onChange={(e) => { g.aturAmbang(Number(e.target.value)); aksi.segarkan(); }} />
            </label>
            <Saklar aktif={g.opsi.isolasiOtomatis} onUbah={(v) => { g.aturIsolasiOtomatis(v); aksi.segarkan(); }} label="Isolasi otomatis" sub="Nonaktif = insiden hanya dipantau (tidak disarankan)" />
            <div className="grid-3">
              <StatTile kecil label="Isolasi palsu / 48 jam" nilai={mm.isolasiPalsuPer48Jam} />
              <StatTile kecil label="Deteksi serangan (AI + aturan)" nilai={mm.deteksiSeranganGabunganPersen} satuan="%" />
              <StatTile kecil label="Skor normal p99" nilai={mm.skorNormal?.p99} des={2} />
            </div>
            <p className="v-keamanan-catatan">Isolation Forest menilai 9 fitur per jendela 5 dtk (laju paket, ukuran, port & tujuan unik, gagal auth, pelanggaran ACL, koneksi ke luar, deviasi interval). Aturan transparan (ACL, egress, decoy, firmware, DNA, laju) melengkapi AI.</p>
          </div>
        </Kartu>
      </div>

      <div className="v-keamanan-dua">
        <Kartu judul="Timeline insiden & isolasi otomatis" sub="Klik untuk melihat langkah respons" ikon="riwayat">
          {g.insiden.length === 0 ? <p className="v-keamanan-catatan">Belum ada insiden. Coba picu serangan di panel sebelah.</p> : (
            <ul className="v-keamanan-insiden-daftar" role="list">
              {g.insiden.slice(0, 12).map((ins) => <Insiden key={ins.id} ins={ins} tKini={sim.t} />)}
            </ul>
          )}
        </Kartu>
        <Kartu judul="Simulasi serangan" sub="Target kolam mengikuti kolam terpilih" ikon="play">
          <PanelSkenario sim={sim} aksi={aksi} idKolam={idKolam} kategori={['keamanan']} kecil />
          {g.serangan.length > 0 && <p className="v-keamanan-catatan v-keamanan-aktif"><Ikon nama="denyut" ukuran={13} /> {g.serangan.length} serangan sedang berjalan: {g.serangan.map((s) => `${s.label} (${s.fase})`).join(', ')}</p>}
        </Kartu>
      </div>

      <div className="v-keamanan-dua">
        <Kartu judul="Decoy / honeypot (FR-11)" sub={`${g.decoy.ip} · ${g.decoy.totalSentuhan} sentuhan · ${g.decoy.penyerangUnik.length} penyerang unik`} ikon="umpan">
          <div className="v-keamanan-decoy">
            {g.decoy.layanan.map((l) => (
              <div key={l.port} data-disentuh={l.sentuhan > 0 ? 'true' : undefined}>
                <strong>{l.nama || l.layanan} :{l.port}</strong>
                <small>{l.sentuhan} sentuhan{l.terakhirT != null ? ` · ${waktuRelatif(l.terakhirT, sim.t)}` : ''}</small>
              </div>
            ))}
          </div>
          <Tabel padat maksTinggi={200} data={g.decoy.tangkapan.slice(0, 15)} kunciBaris="id" kosong="Belum ada tangkapan"
            kolom={[
              { kunci: 't', label: 'Waktu', render: (v) => hariJam(v) },
              { kunci: 'ipSumber', label: 'Sumber', mono: true },
              { kunci: 'layanan', label: 'Layanan' },
              { kunci: 'kredensial', label: 'Kredensial dicoba', mono: true, render: (v) => v || '—' },
            ]} />
        </Kartu>
        <Kartu judul="Fault detection sensor (FR-12)" sub={`${r.faultAktif} aktif · ${r.faultTotal} total`} ikon="chip" nada={r.faultAktif ? 'aerasi' : undefined}>
          <Tabel padat maksTinggi={260} data={g.fault.slice(0, 20)} kunciBaris="id" kosong="Tidak ada kerusakan sensor terdeteksi"
            kolom={[
              { kunci: 't', label: 'Waktu', render: (v) => hariJam(v) },
              { kunci: 'labelSensor', label: 'Sensor', render: (v, f) => `${v} · K${f.kolamId ?? '—'}` },
              { kunci: 'jenis', label: 'Jenis', render: (v) => <Lencana nada="aerasi" kecil>{v}</Lencana> },
              { kunci: 'status', label: 'Status', render: (v) => <Lencana nada={v === 'AKTIF' ? 'cleaning' : 'normal'} kecil>{v}</Lencana> },
              { kunci: 'saran', label: 'Saran' },
            ]} />
          <div className="spasi" />
          <PanelSkenario sim={sim} aksi={aksi} idKolam={idKolam} kategori={['perangkat']} kecil />
        </Kartu>
      </div>
    </div>
  );
}
