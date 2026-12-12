// =============================================================
// Digital Twin — adegan 3D klaster + panel kolam terpilih + KPI melayang.
// =============================================================
import { lazy, Suspense, useMemo, useState } from 'react';
import Kartu from '../../ui/Kartu.jsx';
import Ikon from '../../ui/Ikon.jsx';
import Lencana, { LencanaState } from '../../ui/Lencana.jsx';
import Meter from '../../ui/Meter.jsx';
import Saklar from '../../ui/Saklar.jsx';
import StatTile from '../../ui/StatTile.jsx';
import Tombol from '../../ui/Tombol.jsx';
import KosongState from '../../ui/KosongState.jsx';
import PemilihKolam from '../../ui/PemilihKolam.jsx';
import { angka, persen, ms, rupiah } from '../../ui/format.js';
import { INFO_STATE } from '../../sim/konstanta.js';
import './twin.css';

const Adegan = lazy(() => import('./Adegan.jsx'));

function adaWebgl() {
  try {
    const c = document.createElement('canvas');
    return Boolean(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch { return false; }
}

function nilai(x, des, satuan) {
  return x == null || !Number.isFinite(x) ? 'NULL' : `${angka(x, des)}${satuan ? ` ${satuan}` : ''}`;
}

function PanelKolam({ sim, k, aksi }) {
  const A = k.profil.ambang;
  const u = k.ukur;
  const porsi = sim.porsiEfektif(k);
  const kunci = sim.terkunci(k);
  const pakan = () => {
    const r = sim.tekanPakanManual(k.id, 'dashboard');
    aksi.toast({ level: r.diterima ? 'aman' : 'peringatan', judul: r.diterima ? `Pakan manual ${angka(r.gram, 0)} g diterima` : `Manual Feed DITOLAK · ${ms(r.latensiMs)}`, isi: r.alasan });
    aksi.segarkan();
  };
  return (
    <div className="v-twin-panel-isi">
      <div className="v-twin-panel-kepala">
        <div>
          <strong>{k.nama}</strong>
          <small>{k.profil.nama} · DOC {sim.doc} · {angka(k.biota.hidup, 0)} ekor</small>
        </div>
        <LencanaState state={k.fsm.state} ukuran="kecil" solid />
      </div>
      <p className="v-twin-layar">{sim.teksLayar(k)}</p>
      <dl className="v-twin-sensor">
        <div><dt>pH</dt><dd>{nilai(u.ph, 2)}</dd></div>
        <div><dt>TDS</dt><dd>{nilai(u.tds, 0, 'ppm')}</dd></div>
        <div><dt>Suhu</dt><dd>{nilai(u.suhu, 1, '°C')}</dd></div>
        <div><dt>DO</dt><dd>{sim.adaDo ? nilai(u.do, 1, 'mg/L') : '—'}</dd></div>
        <div><dt>Level</dt><dd>{nilai(u.levelCm, 0, 'cm')}</dd></div>
        <div><dt>Aerator</dt><dd>{k.akt.aeratorAktual || k.akt.aerator}</dd></div>
      </dl>
      <Meter label="Risiko NH₃ (AI)" nilai={k.ai.risiko} min={0} maks={1} des={2}
        zona={[{ dari: 0, sampai: A.RISIKO_KURANG, nada: 'normal' }, { dari: A.RISIKO_KURANG, sampai: A.RISIKO_LOCK, nada: 'aerasi' }, { dari: A.RISIKO_LOCK, sampai: 1, nada: 'cleaning' }]} />
      <div className="v-twin-baris">
        <Lencana nada={porsi.faktor === 1 ? 'normal' : porsi.faktor > 0 ? 'aerasi' : 'cleaning'} kecil ikon="pakan">Porsi {porsi.label}</Lencana>
        <Lencana nada={kunci ? 'cleaning' : 'normal'} kecil ikon={kunci ? 'kunci' : 'gembok-terbuka'}>{kunci ? 'Terkunci' : 'Terbuka'}</Lencana>
        {k.akt.drain && <Lencana nada="limbah" kecil ikon="katup">Drain buka</Lencana>}
        {k.terisolasi && <Lencana nada="keamanan" kecil kedip ikon="perisai-peringatan">Node terisolasi</Lencana>}
      </div>
      {kunci && <p className="v-twin-alasan"><Ikon nama="kunci" ukuran={13} /> {sim.alasanKunci(k)}</p>}
      <div className="v-twin-baris">
        <Tombol ukuran="kecil" varian="utama" ikon="pakan" onClick={pakan}>Manual Feed</Tombol>
        <Tombol ukuran="kecil" ikon="panah-kanan" onClick={() => aksi.navigasi('budidaya')}>Detail interlock</Tombol>
      </div>
    </div>
  );
}

export default function TwinView({ sim, tick, aksi, idKolam }) {
  const webgl = useMemo(adaWebgl, []);
  const [label, setLabel] = useState(true);
  const k = sim.kolam.find((x) => x.id === idKolam) || sim.kolam[0];
  const kpi = sim.kpi();
  const rk = sim.keamanan.ringkasan;
  const L = sim.limbah.ringkasan();
  return (
    <div className="v-twin">
      <div className="v-twin-kanvas">
        <div className="v-twin-adegan">
          {webgl ? (
            <Suspense fallback={<div className="v-twin-muat">Memuat adegan 3D…</div>}>
              <Adegan sim={sim} tick={tick} idKolam={k.id} onPilih={aksi.pilihKolam} label={label} />
            </Suspense>
          ) : (
            <KosongState ikon="twin" judul="WebGL tidak tersedia" isi="Browser ini tidak mendukung WebGL. Data kolam tetap tersedia di panel & tampilan lain." />
          )}
        </div>

        <div className="v-twin-legenda" aria-label="Legenda warna air">
          {['NORMAL', 'AERATION_ALERT', 'CLEANING', 'PH_RECOVERY', 'SECURITY_ISOLATION'].map((s) => (
            <span key={s} data-nada={INFO_STATE[s].nada}><i />{INFO_STATE[s].label}</span>
          ))}
          <Saklar kecil aktif={label} onUbah={setLabel} label="Label 3D" />
        </div>

        <div className="v-twin-kpi" role="list" aria-label="KPI langsung">
          <StatTile kecil label="Hemat pakan" nilai={kpi.penghematanPakanPersen} des={1} satuan="%" nada="normal" />
          <StatTile kecil label="Mortalitas proyeksi" nilai={`${angka(kpi.mortalitasProyeksiPersen.sistem, 1)}%`} sub={`konvensional ${persen(kpi.mortalitasProyeksiPersen.pembanding, 1)}`} />
          <StatTile kecil label="Interlock maks" nilai={kpi.interlock.n ? ms(kpi.interlock.maksMs) : '—'} sub="target < 200 ms" />
          <StatTile kecil label="Keamanan" nilai={`${rk.skorKeamanan}/100`} nada={rk.insidenAktif ? 'keamanan' : 'normal'} sub={`${rk.insidenAktif} insiden · 0 IP publik`} />
          <StatTile kecil label="Unit limbah" nilai={L.label} sub={`POC ${angka(L.pocL, 0)} L · ${rupiah(kpi.pendapatanLimbahRp, { ringkas: true })}`} />
        </div>

        <Kartu className="v-twin-panel" padat>
          <PemilihKolam sim={sim} idKolam={k.id} onPilih={aksi.pilihKolam} ukuran="kecil" ringkas />
          <PanelKolam sim={sim} k={k} aksi={aksi} />
        </Kartu>
      </div>
    </div>
  );
}
