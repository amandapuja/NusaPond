// Laci notifikasi (dibuka dari lonceng header).
import { useEffect, useState } from 'react';
import Ikon from '../../ui/Ikon.jsx';
import Segmen from '../../ui/Segmen.jsx';
import KosongState from '../../ui/KosongState.jsx';
import ItemNotif from './ItemNotif.jsx';
import './notifikasi.css';

export default function LaciNotifikasi({ terbuka, sim, aksi }) {
  const [saring, setSaring] = useState('semua');
  useEffect(() => {
    if (!terbuka) return undefined;
    const f = (e) => e.key === 'Escape' && aksi.tutupNotifikasi();
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, [terbuka, aksi]);
  if (!terbuka) return null;
  const daftar = sim.notif.saring({ belumDibaca: saring === 'belum', level: saring === 'kritis' ? 'kritis' : null }).slice(0, 60);
  const buka = (n, tujuan) => { sim.notif.tandaiDibaca(n.id); aksi.navigasi(tujuan); aksi.segarkan(); };
  return (
    <>
      <div className="laci-latar" onClick={aksi.tutupNotifikasi} aria-hidden="true" />
      <aside className="laci v-notifikasi-laci" role="dialog" aria-modal="true" aria-label="Notifikasi">
        <div className="v-notifikasi-laci-kepala">
          <div>
            <h2>Notifikasi</h2>
            <small>{sim.notif.belumDibaca} belum dibaca</small>
          </div>
          <button type="button" className="tombol hantu ikon-saja" onClick={aksi.tutupNotifikasi} aria-label="Tutup notifikasi" title="Tutup (Esc)">
            <Ikon nama="tutup" ukuran={18} />
          </button>
        </div>
        <div className="v-notifikasi-laci-alat">
          <Segmen ukuran="kecil" nilai={saring} onUbah={setSaring} ariaLabel="Saring notifikasi"
            opsi={[{ nilai: 'semua', label: 'Semua' }, { nilai: 'belum', label: 'Belum dibaca' }, { nilai: 'kritis', label: 'Kritis' }]} />
          <button type="button" className="tombol kecil hantu" onClick={() => { sim.notif.tandaiSemuaDibaca(); aksi.segarkan(); }}>Tandai semua</button>
        </div>
        <ul className="v-notifikasi-daftar v-notifikasi-laci-isi" role="list">
          {daftar.length === 0 && <KosongState ikon="lonceng" judul="Tidak ada notifikasi" isi="Semua kondisi aman untuk filter ini." kecil />}
          {daftar.map((n) => (
            <ItemNotif key={n.id} n={n} tKini={sim.t} ringkas onBuka={buka} onBaca={(x) => { sim.notif.tandaiDibaca(x.id); aksi.segarkan(); }} />
          ))}
        </ul>
        <div className="v-notifikasi-laci-kaki">
          <button type="button" className="tombol garis penuh" onClick={() => aksi.navigasi('notifikasi')}>Buka pusat notifikasi</button>
        </div>
      </aside>
    </>
  );
}
