// Pusat notifikasi terpadu (PRD FR-18).
import { useState } from 'react';
import Ikon from '../../ui/Ikon.jsx';
import Kartu from '../../ui/Kartu.jsx';
import Segmen from '../../ui/Segmen.jsx';
import StatTile from '../../ui/StatTile.jsx';
import Saklar from '../../ui/Saklar.jsx';
import Tombol from '../../ui/Tombol.jsx';
import KosongState from '../../ui/KosongState.jsx';
import ItemNotif from './ItemNotif.jsx';
import { KATEGORI_NOTIF, LEVEL_NOTIF } from '../../sim/konstanta.js';
import { IKON_KATEGORI } from '../../ui/shell/status.js';
import './notifikasi.css';

export default function NotifikasiView({ sim, aksi }) {
  const [kategori, setKategori] = useState(null);
  const [level, setLevel] = useState(null);
  const [belum, setBelum] = useState(false);
  const [aktif, setAktif] = useState(false);
  const per = sim.notif.hitungPerKategori();
  const daftar = sim.notif.saring({ kategori, level, belumDibaca: belum, aktifSaja: aktif });
  const total = sim.notif.daftar.length;
  const kritis = sim.notif.daftar.filter((n) => n.level === 'kritis' && !n.selesai).length;
  const buka = (n, tujuan) => { sim.notif.tandaiDibaca(n.id); aksi.navigasi(tujuan); aksi.segarkan(); };

  return (
    <div className="halaman v-notifikasi">
      <div className="grid-4">
        <StatTile label="Total notifikasi" nilai={total} ikon="lonceng" />
        <StatTile label="Belum dibaca" nilai={sim.notif.belumDibaca} ikon="info" nada={sim.notif.belumDibaca ? 'limbah' : undefined} />
        <StatTile label="Kritis belum pulih" nilai={kritis} ikon="peringatan" nada={kritis ? 'cleaning' : 'normal'} />
        <StatTile label="Kategori terpakai" nilai={Object.keys(per).length} satuan={`dari ${Object.keys(KATEGORI_NOTIF).length}`} ikon="filter" />
      </div>

      <div className="v-notifikasi-tata">
        <Kartu judul="Ringkasan per kategori" ikon="filter" padat>
          <ul className="v-notifikasi-kategori" role="list">
            <li>
              <button type="button" aria-pressed={!kategori} onClick={() => setKategori(null)}>
                <span>Semua kategori</span><b>{total}</b>
              </button>
            </li>
            {Object.values(KATEGORI_NOTIF).map((k) => {
              const h = per[k.id] || { total: 0, belumDibaca: 0, kritis: 0 };
              return (
                <li key={k.id}>
                  <button type="button" aria-pressed={kategori === k.id} onClick={() => setKategori(kategori === k.id ? null : k.id)}>
                    <Ikon nama={IKON_KATEGORI[k.id] || 'info'} ukuran={15} />
                    <span>{k.label}</span>
                    {h.kritis > 0 && <i className="v-notifikasi-kritis" title={`${h.kritis} kritis`}>{h.kritis}</i>}
                    <b title={`${h.belumDibaca} belum dibaca dari ${h.total}`}>{h.belumDibaca}/{h.total}</b>
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="v-notifikasi-catatan">Notifikasi serupa digabung (×n) dalam jendela waktu agar tidak membanjiri operator.</p>
        </Kartu>

        <Kartu
          judul={kategori ? KATEGORI_NOTIF[kategori].label : 'Semua notifikasi'}
          sub={`${daftar.length} ditampilkan`}
          ikon="lonceng"
          aksi={<Tombol ukuran="kecil" varian="hantu" ikon="cek" onClick={() => { sim.notif.tandaiSemuaDibaca(kategori); aksi.segarkan(); }}>Tandai dibaca</Tombol>}
        >
          <div className="v-notifikasi-alat">
            <Segmen ukuran="kecil" nilai={level} onUbah={setLevel} ariaLabel="Saring level"
              opsi={[{ nilai: null, label: 'Semua level' }, ...LEVEL_NOTIF.map((l) => ({ nilai: l, label: l[0].toUpperCase() + l.slice(1) }))]} />
            <Saklar kecil aktif={belum} onUbah={setBelum} label="Belum dibaca" />
            <Saklar kecil aktif={aktif} onUbah={setAktif} label="Belum pulih" />
          </div>
          <ul className="v-notifikasi-daftar" role="list">
            {daftar.length === 0 && <KosongState ikon="lonceng" judul="Tidak ada notifikasi" isi="Coba ubah filter, atau picu skenario lewat Budidaya/Keamanan/Demo Juri." />}
            {daftar.slice(0, 150).map((n) => (
              <ItemNotif key={n.id} n={n} tKini={sim.t} onBuka={buka} onBaca={(x) => { sim.notif.tandaiDibaca(x.id); aksi.segarkan(); }} />
            ))}
          </ul>
        </Kartu>
      </div>
    </div>
  );
}
