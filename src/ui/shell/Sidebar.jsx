// =============================================================
// Sidebar.jsx — Navigasi kiri (≥ 900 px): merek, 9 tampilan ber-ikon
// dengan titik status, ringkasan simulasi, tombol ciutkan.
// Item navigasi berupa <a href="#/id"> sehingga routing hash native.
// =============================================================
import Ikon from '../Ikon.jsx';
import Logo from '../Logo.jsx';
import { angka } from '../format.js';

/** Indikator status di kanan item (angka untuk notifikasi, titik untuk lainnya). */
export function PenandaStatus({ status }) {
  if (!status) return null;
  if (status.angka) {
    return (
      <span className="nav-badge" data-nada={status.nada} title={status.label}>
        {status.angka > 99 ? '99+' : status.angka}
      </span>
    );
  }
  return <span className="nav-titik" data-nada={status.nada} data-kedip={status.kedip ? 'true' : undefined} title={status.label} />;
}

/**
 * @param {object} props
 * @param {Array<{id,label,ikon,grup?}>} props.daftar  registry TAMPILAN
 * @param {string} props.tampilan                      id tampilan aktif
 * @param {Record<string,object>} props.status         hasil statusNavigasi(sim)
 * @param {boolean} props.ciut                         sidebar diciutkan (ikon saja)
 * @param {()=>void} props.onCiut                      toggle ciut
 * @param {(id:string)=>void} [props.onNavigasi]       dipanggil saat item diklik (selain hashchange)
 * @param {{skala?:object, konfigurasi?:object, seed?:number, versi?:string}} [props.infoSim]
 */
export default function Sidebar({ daftar = [], tampilan, status = {}, ciut, onCiut, onNavigasi, infoSim = {} }) {
  const grup = [];
  for (const t of daftar) {
    const g = t.grup || 'Menu';
    let wadah = grup.find((x) => x.label === g);
    if (!wadah) grup.push((wadah = { label: g, item: [] }));
    wadah.item.push(t);
  }
  return (
    <aside className="sidebar" data-ciut={ciut ? 'true' : 'false'} aria-label="Navigasi utama">
      <div className="sidebar-kepala">
        <a href="#/twin" className="sidebar-merek" title="Kembali ke Digital Twin" onClick={() => onNavigasi?.('twin')}>
          <Logo latar="gelap" ringkas={ciut} ukuran={ciut ? 36 : 40} />
        </a>
      </div>

      <nav className="sidebar-nav">
        {grup.map((g) => (
          <div className="sidebar-grup" key={g.label}>
            <div className="sidebar-grup-label" aria-hidden={ciut ? 'true' : undefined}>
              {ciut ? <span className="sidebar-grup-garis" /> : g.label}
            </div>
            <ul role="list">
              {g.item.map((t) => {
                const aktif = t.id === tampilan;
                const st = status[t.id];
                return (
                  <li key={t.id}>
                    <a
                      href={`#/${t.id}`}
                      className="sidebar-item"
                      aria-current={aktif ? 'page' : undefined}
                      title={ciut ? `${t.label}${st ? ` — ${st.label}` : ''}` : st?.label}
                      onClick={() => onNavigasi?.(t.id)}
                    >
                      <span className="sidebar-item-ikon">
                        <Ikon nama={t.ikon} ukuran={19} />
                        {ciut && st && <PenandaStatus status={st} />}
                      </span>
                      <span className="sidebar-item-label">{t.label}</span>
                      {!ciut && <PenandaStatus status={st} />}
                      {st && <span className="sr-only">: {st.label}</span>}
                    </a>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className="sidebar-kaki">
        {!ciut && (
          <div className="sidebar-sim" title="Konfigurasi simulasi aktif (ubah lewat menu ⋯ di header)">
            <div className="sidebar-sim-baris">
              <Ikon nama="kolam" ukuran={15} />
              <span>
                <strong>{infoSim.skala?.nama || 'Klaster'}</strong>
                <small>{infoSim.skala?.ringkas || ''}</small>
              </span>
            </div>
            <div className="sidebar-sim-baris">
              <Ikon nama="oksigen" ukuran={15} />
              <span>
                <strong>{infoSim.konfigurasi?.nama || '—'}</strong>
                <small>{infoSim.konfigurasi?.ringkas || ''}</small>
              </span>
            </div>
            <div className="sidebar-sim-seed">
              seed {infoSim.seed != null ? angka(infoSim.seed, 0) : '—'}
              {infoSim.versi ? ` · sim v${infoSim.versi}` : ''}
            </div>
          </div>
        )}
        <button
          type="button"
          className="sidebar-ciut"
          onClick={onCiut}
          aria-expanded={!ciut}
          title={ciut ? 'Lebarkan menu' : 'Ciutkan menu'}
        >
          <Ikon nama={ciut ? 'ciut-kanan' : 'ciut-kiri'} ukuran={18} />
          {!ciut && <span>Ciutkan menu</span>}
        </button>
      </div>
    </aside>
  );
}
