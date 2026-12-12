// =============================================================
// Digital Twin — adegan 3D klaster 4 kolam lingkaran + kontrol kamera
// + HUD Tur Animasi 4 Kolam + panel kolam terpilih + KPI melayang.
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
        <Tombol ukuran="kecil" ikon="chip" onClick={() => aksi.bukaPerangkat({ ruang: 'kolam' })}>Node ESP32 3D</Tombol>
      </div>
    </div>
  );
}

function HudTur({ demoAktif, aksi }) {
  if (!demoAktif) return null;
  const { i, total, mulai, langkah } = demoAktif;
  const bisaMundur = i > 0;
  const bisaMaju = i < total - 1;
  return (
    <section className="v-twin-tur-kartu" aria-live="polite" aria-label="Narasi Tur Animasi Klaster 4 Kolam">
      <div className="v-twin-tur-atas">
        <div className="v-twin-tur-lencana">
          <span className="v-twin-tur-pilar">{langkah.pilar}</span>
          {langkah.fokusLabel && <span className="v-twin-tur-fokus">{langkah.fokusLabel}</span>}
        </div>
        <span className="v-twin-tur-langkah">Langkah {i + 1} / {total}</span>
      </div>
      <strong className="v-twin-tur-judul">{langkah.judul}</strong>
      <p className="v-twin-tur-narasi">{langkah.narasi}</p>
      <div className="v-twin-tur-progres" aria-hidden="true">
        <span key={`${i}-${Math.round(mulai)}`} style={{ animationDuration: `${langkah.dtk}s` }} />
      </div>
      <div className="v-twin-tur-aksi">
        <Tombol ukuran="kecil" varian="hantu" disabled={!bisaMundur} onClick={() => aksi.langkahDemo(i - 1)}>
          ◀ Sebelumnya
        </Tombol>
        {bisaMaju ? (
          <Tombol ukuran="kecil" varian="utama" onClick={() => aksi.langkahDemo(i + 1)}>
            Lanjut ▶
          </Tombol>
        ) : (
          <Tombol ukuran="kecil" varian="daun" onClick={aksi.hentikanDemo}>
            Selesai ✓
          </Tombol>
        )}
        <Tombol ukuran="kecil" varian="bahaya-garis" onClick={aksi.hentikanDemo}>
          Berhenti
        </Tombol>
      </div>
    </section>
  );
}

export default function TwinView({ sim, tick, aksi, idKolam }) {
  const webgl = useMemo(adaWebgl, []);
  const [label, setLabel] = useState(true);
  const k = sim.kolam.find((x) => x.id === idKolam) || sim.kolam[0];
  const kpi = sim.kpi();
  const rk = sim.keamanan.ringkasan;
  const L = sim.limbah.ringkasan();
  const demoAktif = aksi.demoAktif;
  const fokusAktif = aksi.fokusTwinState?.id || 'overview';

  const pilihFokus = (id, kolamId = null) => {
    if (kolamId != null) aksi.pilihKolam(kolamId);
    aksi.fokusTwin?.(id);
  };

  return (
    <div className="v-twin">
      <div className="v-twin-kanvas">
        <div className="v-twin-adegan">
          {webgl ? (
            <Suspense fallback={<div className="v-twin-muat">Memuat adegan 3D…</div>}>
              <Adegan
                sim={sim}
                tick={tick}
                idKolam={k.id}
                onPilih={(id) => pilihFokus(`kolam${id}`, id)}
                label={label}
                fokusKamera={aksi.fokusTwinState}
              />
            </Suspense>
          ) : (
            <KosongState ikon="twin" judul="WebGL tidak tersedia" isi="Browser ini tidak mendukung WebGL. Data kolam tetap tersedia di panel & tampilan lain." />
          )}
        </div>

        <div className="v-twin-atas-kiri">
          <div className="v-twin-legenda" aria-label="Legenda warna air">
            {['NORMAL', 'AERATION_ALERT', 'CLEANING', 'PH_RECOVERY', 'SECURITY_ISOLATION'].map((s) => (
              <span key={s} data-nada={INFO_STATE[s].nada}><i />{INFO_STATE[s].label}</span>
            ))}
            <Saklar kecil aktif={label} onUbah={setLabel} label="Label 3D" />
          </div>

          <div className="v-twin-kamera-bar" role="toolbar" aria-label="Fokus kamera & tur simulasi 4 kolam">
            <button
              type="button"
              className="v-twin-cam-btn"
              data-aktif={fokusAktif === 'overview' ? 'true' : undefined}
              onClick={() => pilihFokus('overview')}
              title="Tampilan menyeluruh klaster"
            >
              Klaster
            </button>
            {sim.kolam.map((kol) => (
              <button
                key={kol.id}
                type="button"
                className="v-twin-cam-btn"
                data-aktif={fokusAktif === `kolam${kol.id}` ? 'true' : undefined}
                onClick={() => pilihFokus(`kolam${kol.id}`, kol.id)}
                title={`Zoom ke ${kol.nama} (${kol.profil.nama})`}
              >
                K{kol.id}
              </button>
            ))}
            <button
              type="button"
              className="v-twin-cam-btn"
              data-aktif={fokusAktif === 'limbah' ? 'true' : undefined}
              onClick={() => pilihFokus('limbah')}
              title="Zoom ke Unit Pemisah Limbah"
            >
              Limbah
            </button>
            <button
              type="button"
              className="v-twin-cam-btn"
              data-aktif={fokusAktif === 'gateway' ? 'true' : undefined}
              onClick={() => pilihFokus('gateway')}
              title="Zoom ke Master Gateway UNO Q"
            >
              Gateway
            </button>
            <button
              type="button"
              className="v-twin-tur-btn"
              data-aktif={demoAktif ? 'true' : undefined}
              onClick={demoAktif ? aksi.hentikanDemo : aksi.jalankanDemo}
              title={demoAktif ? 'Hentikan tur animasi' : 'Jalankan tur animasi simulasi di dalam klaster 4 kolam'}
            >
              <Ikon nama={demoAktif ? 'pause' : 'play'} ukuran={13} />
              <span>{demoAktif ? 'Hentikan Tur' : 'Tur Animasi 4 Kolam'}</span>
            </button>
          </div>
        </div>

        <div className="v-twin-bawah-kiri">
          <HudTur demoAktif={demoAktif} aksi={aksi} />

          <div className="v-twin-kpi" role="list" aria-label="KPI langsung">
            <StatTile kecil label="Hemat pakan" nilai={kpi.penghematanPakanPersen} des={1} satuan="%" nada="normal" />
            <StatTile kecil label="Mortalitas proyeksi" nilai={`${angka(kpi.mortalitasProyeksiPersen.sistem, 1)}%`} sub={`konvensional ${persen(kpi.mortalitasProyeksiPersen.pembanding, 1)}`} />
            <StatTile kecil label="Interlock maks" nilai={kpi.interlock.n ? ms(kpi.interlock.maksMs) : '—'} sub="target < 200 ms" />
            <StatTile kecil label="Keamanan" nilai={`${rk.skorKeamanan}/100`} nada={rk.insidenAktif ? 'keamanan' : 'normal'} sub={`${rk.insidenAktif} insiden · 0 IP publik`} />
            <StatTile kecil label="Unit limbah" nilai={L.label} sub={`POC ${angka(L.pocL, 0)} L · ${rupiah(kpi.pendapatanLimbahRp, { ringkas: true })}`} />
          </div>
        </div>

        <Kartu className="v-twin-panel" padat>
          <PemilihKolam sim={sim} idKolam={k.id} onPilih={(id) => pilihFokus(`kolam${id}`, id)} ukuran="kecil" ringkas />
          <PanelKolam sim={sim} k={k} aksi={aksi} />
        </Kartu>
      </div>
    </div>
  );
}
