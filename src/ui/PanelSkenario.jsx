// =============================================================
// PanelSkenario — tombol pemicu skenario uji (DAFTAR_SKENARIO) per kategori.
// Skenario toggle (mis. pompa udara mati) ditampilkan sebagai tombol aktif/nonaktif.
// =============================================================
import Ikon from './Ikon.jsx';
import { DAFTAR_SKENARIO } from '../sim/konstanta.js';

const TOGGLE = new Set(['aeratorMati', 'sequentialOff', 'sensorNull', 'sensorEkstrem', 'biofouling', 'nodeOffline', 'internetPutus']);

export default function PanelSkenario({ sim, aksi, kategori = [], idKolam, judul, kecil }) {
  const daftar = DAFTAR_SKENARIO.filter((s) => kategori.includes(s.kategori));
  const picu = (s) => {
    const r = sim.skenario(s.id, s.target === 'kolam' ? idKolam : null);
    aksi.toast({ level: r.ok ? 'info' : 'peringatan', judul: `${s.label}${r.kolam ? ` · Kolam ${r.kolam}` : ''}`, isi: r.pesan });
    aksi.segarkan();
  };
  return (
    <div className={`panel-skenario${kecil ? ' kecil' : ''}`}>
      {judul && <div className="panel-skenario-judul">{judul}</div>}
      <ul role="list">
        {daftar.map((s) => {
          const toggle = TOGGLE.has(s.id);
          const aktif = toggle && sim.skenarioAktif(s.id, s.target === 'kolam' ? idKolam : null);
          return (
            <li key={s.id}>
              <button type="button" className="panel-skenario-item" data-aktif={aktif ? 'true' : 'false'} onClick={() => picu(s)} title={s.ringkas} aria-pressed={toggle ? aktif : undefined}>
                <Ikon nama={aktif ? 'reset' : 'play'} ukuran={14} />
                <span>
                  <strong>{aktif ? `Pulihkan: ${s.label}` : s.label}{s.target === 'kolam' ? ` · K${idKolam}` : ''}</strong>
                  {!kecil && <small>{s.ringkas}</small>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
export { PanelSkenario };
