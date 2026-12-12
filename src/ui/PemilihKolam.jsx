// =============================================================
// PemilihKolam.jsx — Segmen pemilih kolam global (idKolam App)
// dengan titik status FSM per kolam (warna + teks state di tooltip).
// =============================================================
import Segmen from './Segmen.jsx';
import { INFO_STATE } from '../sim/konstanta.js';

/**
 * @param {object} props
 * @param {object} props.sim                 instance Simulator
 * @param {number} props.idKolam             kolam terpilih
 * @param {(id:number)=>void} props.onPilih  biasanya aksi.pilihKolam
 * @param {'kecil'} [props.ukuran]
 * @param {boolean} [props.tampilState=true] titik warna state FSM
 * @param {boolean} [props.ringkas]          label "K1" alih-alih "Kolam 1"
 * @param {string} [props.label]
 */
export default function PemilihKolam({ sim, idKolam, onPilih, ukuran, tampilState = true, ringkas, label, className = '' }) {
  const kolam = Array.isArray(sim?.kolam) ? sim.kolam : [];
  if (kolam.length <= 1 && !label) return null;
  const opsi = kolam.map((k) => {
    const info = INFO_STATE[k?.fsm?.state];
    return {
      nilai: k.id,
      label: ringkas ? `K${k.id}` : k.nama || `Kolam ${k.id}`,
      titik: tampilState ? info?.nada || 'netral' : undefined,
      title: `${k.nama || `Kolam ${k.id}`} · ${k.profil?.nama || ''} · ${info?.label || k?.fsm?.state || '—'}`,
    };
  });
  return (
    <Segmen
      className={`pemilih-kolam ${className}`.trim()}
      opsi={opsi}
      nilai={idKolam}
      onUbah={onPilih}
      ukuran={ukuran}
      label={label}
      ariaLabel="Pilih kolam"
    />
  );
}

export { PemilihKolam };
