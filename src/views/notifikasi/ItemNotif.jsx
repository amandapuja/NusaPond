// Item notifikasi bersama (dipakai NotifikasiView & LaciNotifikasi).
import Ikon from '../../ui/Ikon.jsx';
import Lencana from '../../ui/Lencana.jsx';
import { KATEGORI_NOTIF } from '../../sim/konstanta.js';
import { IKON_KATEGORI, NADA_LEVEL, TAMPILAN_KATEGORI } from '../../ui/shell/status.js';
import { waktuRelatif, hariJam } from '../../ui/format.js';

const LABEL_LEVEL = { info: 'Info', aman: 'Aman', peringatan: 'Peringatan', kritis: 'Kritis' };

export default function ItemNotif({ n, tKini, onBuka, onBaca, ringkas }) {
  const tujuan = n.aksi?.id || TAMPILAN_KATEGORI[n.kategori];
  return (
    <li className="v-notifikasi-item" data-dibaca={n.dibaca ? 'true' : 'false'} data-level={n.level}>
      <span className="v-notifikasi-ikon" data-nada={NADA_LEVEL[n.level]}>
        <Ikon nama={IKON_KATEGORI[n.kategori] || 'info'} ukuran={17} />
      </span>
      <div className="v-notifikasi-teks">
        <div className="v-notifikasi-baris1">
          <strong>{n.judul}</strong>
          {n.jumlah > 1 && <span className="v-notifikasi-jumlah" title="Kejadian serupa digabung">×{n.jumlah}</span>}
        </div>
        {!ringkas && n.isi && <p>{n.isi}</p>}
        <div className="v-notifikasi-meta">
          <Lencana nada={NADA_LEVEL[n.level]} kecil titik>{LABEL_LEVEL[n.level] || n.level}</Lencana>
          <span>{KATEGORI_NOTIF[n.kategori]?.label || n.kategori}</span>
          <span title={hariJam(n.tTerakhir ?? n.t)}>{waktuRelatif(n.tTerakhir ?? n.t, tKini)}</span>
          {n.selesai && <span className="v-notifikasi-pulih"><Ikon nama="cek" ukuran={12} /> pulih</span>}
        </div>
      </div>
      <div className="v-notifikasi-aksi">
        {tujuan && (
          <button type="button" className="tombol kecil garis" onClick={() => onBuka?.(n, tujuan)} title={n.aksi?.label || 'Buka tampilan terkait'}>
            {ringkas ? <Ikon nama="panah-kanan" ukuran={14} /> : n.aksi?.label || 'Buka'}
          </button>
        )}
        {!n.dibaca && (
          <button type="button" className="tombol kecil hantu ikon-saja" onClick={() => onBaca?.(n)} title="Tandai dibaca" aria-label="Tandai dibaca">
            <Ikon nama="cek" ukuran={14} />
          </button>
        )}
      </div>
    </li>
  );
}
