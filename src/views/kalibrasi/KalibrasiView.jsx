// =============================================================
// Kalibrasi — Guided Calibration (PRD Bab 6): pH 2/3 titik, TDS + kompensasi
// suhu, DO 1/2 titik, waterflow uji volume; calibration.json per kolam
// (localStorage + pratinjau), deteksi drift/data datar.
// =============================================================
import { useEffect, useState } from 'react';
import Kartu from '../../ui/Kartu.jsx';
import Ikon from '../../ui/Ikon.jsx';
import Lencana from '../../ui/Lencana.jsx';
import Segmen from '../../ui/Segmen.jsx';
import StatTile from '../../ui/StatTile.jsx';
import Tombol from '../../ui/Tombol.jsx';
import Tabs from '../../ui/Tabs.jsx';
import PemilihKolam from '../../ui/PemilihKolam.jsx';
import { angka, hariJam } from '../../ui/format.js';
import { BUFFER_PH, STANDAR_TDS, hitungKalibrasiPh, galatPhSaatIni } from '../../sim/sensor.js';
import { doJenuh } from '../../sim/kimia.js';
import './kalibrasi.css';

const GALAT_MAKS = 0.15;
const kunciSimpan = (id) => `aquasentra.calibration.kolam${id}`;

function simpanLokal(sim, id) {
  try { window.localStorage.setItem(kunciSimpan(id), JSON.stringify(sim.kalibrasiJson(id))); return true; } catch { return false; }
}

function Langkah({ n, judul, selesai, aktif, children }) {
  return (
    <li className="v-kalibrasi-langkah" data-selesai={selesai ? 'true' : undefined} data-aktif={aktif ? 'true' : undefined}>
      <span className="v-kalibrasi-n">{selesai ? <Ikon nama="cek" ukuran={13} /> : n}</span>
      <div><strong>{judul}</strong>{children}</div>
    </li>
  );
}

function WizardPh({ sim, k, aksi, suhu }) {
  const [mode, setMode] = useState(3);
  const [titik, setTitik] = useState([]);
  useEffect(() => setTitik([]), [k.id, mode]);
  const buffer = mode === 3 ? BUFFER_PH : [BUFFER_PH[0], BUFFER_PH[1]];
  const hasil = titik.length === buffer.length ? hitungKalibrasiPh(titik) : null;
  const baca = (ph) => {
    const r = sim.bacaLarutanStandar(k.id, 'ph', ph, suhu);
    setTitik((a) => [...a.filter((p) => p.ph !== ph), { v: r.tegangan, ph, terbaca: r.phTerbaca }].sort((a, b) => a.ph - b.ph));
  };
  const simpan = () => {
    const r = sim.terapkanKalibrasi(k.id, 'ph', { ...hasil, titik });
    simpanLokal(sim, k.id);
    aksi.toast({ level: r.ok ? 'aman' : 'peringatan', judul: r.ok ? `Kalibrasi pH ${k.nama} tersimpan` : 'Gagal menyimpan', isi: r.ok ? `Galat validasi pada air kolam: ±${angka(galatPhSaatIni(k), 3)}` : r.alasan });
    setTitik([]);
    aksi.segarkan();
  };
  return (
    <div className="tumpuk">
      <Segmen ukuran="kecil" nilai={mode} onUbah={setMode} ariaLabel="Jumlah titik" opsi={[{ nilai: 2, label: '2 titik (4,01 & 6,86)' }, { nilai: 3, label: '3 titik (4,01 / 6,86 / 9,18)' }]} />
      <ol className="v-kalibrasi-alur">
        <Langkah n={1} judul="Bilas probe dengan akuades & keringkan" selesai={titik.length > 0} aktif={titik.length === 0}>
          <small>Sequential Reading memutus VCC TDS selama pembacaan pH.</small>
        </Langkah>
        {buffer.map((b, i) => {
          const p = titik.find((x) => x.ph === b);
          return (
            <Langkah key={b} n={i + 2} judul={`Celupkan ke buffer pH ${angka(b, 2)}`} selesai={Boolean(p)} aktif={!p && titik.length === i}>
              <div className="v-kalibrasi-baris">
                <Tombol ukuran="kecil" ikon="sensor" onClick={() => baca(b)}>{p ? 'Baca ulang' : 'Baca tegangan'}</Tombol>
                {p && <span className="v-kalibrasi-data">V = {angka(p.v, 4)} V · terbaca dgn kalibrasi lama: pH {angka(p.terbaca, 2)}</span>}
              </div>
            </Langkah>
          );
        })}
        <Langkah n={buffer.length + 2} judul="Hitung regresi & validasi" selesai={false} aktif={Boolean(hasil)}>
          {hasil ? (
            <div className="tumpuk">
              <div className="grid-4">
                <StatTile kecil label="Slope m" nilai={hasil.m} des={4} satuan="pH/V" />
                <StatTile kecil label="Intersep c" nilai={hasil.c} des={3} />
                <StatTile kecil label="R²" nilai={hasil.r2} des={5} />
                <StatTile kecil label="Galat maks" nilai={hasil.galat} des={3} nada={hasil.galat <= GALAT_MAKS ? 'normal' : 'cleaning'} sub={`syarat ≤ ±${angka(GALAT_MAKS, 2)}`} />
              </div>
              <Tombol varian="utama" ikon="simpan" onClick={simpan} disabled={hasil.galat > GALAT_MAKS}>Simpan ke calibration.json</Tombol>
            </div>
          ) : <small>Baca semua buffer terlebih dahulu.</small>}
        </Langkah>
      </ol>
    </div>
  );
}

function WizardTds({ sim, k, aksi, suhu }) {
  const [std, setStd] = useState(STANDAR_TDS[1]);
  const [r, setR] = useState(null);
  useEffect(() => setR(null), [k.id, std, suhu]);
  const kBaru = r ? std / Math.max(1, r.ppmMentah) : null;
  const simpan = () => {
    const h = sim.terapkanKalibrasi(k.id, 'tds', { k: kBaru, standar: std });
    simpanLokal(sim, k.id);
    aksi.toast({ level: h.ok ? 'aman' : 'peringatan', judul: `Kalibrasi TDS ${k.nama} tersimpan`, isi: `k = ${angka(kBaru, 4)}` });
    setR(null);
    aksi.segarkan();
  };
  return (
    <div className="tumpuk">
      <Segmen ukuran="kecil" nilai={std} onUbah={setStd} ariaLabel="Larutan standar" opsi={STANDAR_TDS.map((s) => ({ nilai: s, label: `${s} ppm` }))} />
      <ol className="v-kalibrasi-alur">
        <Langkah n={1} judul={`Celupkan probe ke larutan standar ${std} ppm pada ${angka(suhu, 1)} °C`} selesai={Boolean(r)} aktif={!r}>
          <div className="v-kalibrasi-baris">
            <Tombol ukuran="kecil" ikon="sensor" onClick={() => setR(sim.bacaLarutanStandar(k.id, 'tds', std, suhu))}>{r ? 'Baca ulang' : 'Baca'}</Tombol>
            {r && <span className="v-kalibrasi-data">V mentah {angka(r.teganganRaw, 4)} V → terkompensasi {angka(r.teganganComp, 4)} V → {angka(r.ppmMentah, 1)} ppm mentah</span>}
          </div>
        </Langkah>
        <Langkah n={2} judul="Kompensasi suhu 2%/°C (ref. 25 °C) & faktor k" aktif={Boolean(r)}>
          {r && (
            <div className="tumpuk">
              <div className="grid-3">
                <StatTile kecil label="k lama" nilai={k.kalibrasi.tds.k} des={4} />
                <StatTile kecil label="k baru" nilai={kBaru} des={4} />
                <StatTile kecil label="Terbaca dgn k lama" nilai={r.ppmTerbaca} des={1} satuan="ppm" />
              </div>
              <Tombol varian="utama" ikon="simpan" onClick={simpan}>Simpan ke calibration.json</Tombol>
            </div>
          )}
        </Langkah>
      </ol>
    </div>
  );
}

function WizardDo({ sim, k, aksi, suhu }) {
  const [mode, setMode] = useState(1);
  const [nol, setNol] = useState(null);
  const [jenuh, setJenuh] = useState(null);
  useEffect(() => { setNol(null); setJenuh(null); }, [k.id, mode, suhu]);
  if (!sim.adaDo) {
    return <p className="v-kalibrasi-catatan"><Ikon nama="info" ukuran={13} /> Konfigurasi Pra-Hibah: sensor DO belum terpasang. Ganti ke Pasca-Hibah lewat menu ⋯ di header.</p>;
  }
  const target = doJenuh(suhu);
  let gain = null; let offset = 0;
  if (mode === 1 && jenuh) gain = target / Math.max(0.01, jenuh.doMentah);
  if (mode === 2 && jenuh && nol) { gain = target / Math.max(0.01, jenuh.doMentah - nol.doMentah); offset = -gain * nol.doMentah; }
  const simpan = () => {
    sim.terapkanKalibrasi(k.id, 'do', { gain, offset, titik: mode });
    simpanLokal(sim, k.id);
    aksi.toast({ level: 'aman', judul: `Kalibrasi DO ${k.nama} tersimpan`, isi: `gain ${angka(gain, 4)} · offset ${angka(offset, 3)}` });
    setNol(null); setJenuh(null);
    aksi.segarkan();
  };
  return (
    <div className="tumpuk">
      <Segmen ukuran="kecil" nilai={mode} onUbah={setMode} ariaLabel="Jumlah titik DO" opsi={[{ nilai: 1, label: '1 titik (udara jenuh)' }, { nilai: 2, label: '2 titik (+ larutan nol)' }]} />
      <ol className="v-kalibrasi-alur">
        {mode === 2 && (
          <Langkah n={1} judul="Celupkan ke larutan nol oksigen (Na₂SO₃)" selesai={Boolean(nol)} aktif={!nol}>
            <div className="v-kalibrasi-baris">
              <Tombol ukuran="kecil" ikon="sensor" onClick={() => setNol(sim.bacaLarutanStandar(k.id, 'do', 0, suhu))}>Baca</Tombol>
              {nol && <span className="v-kalibrasi-data">{angka(nol.mV, 1)} mV · mentah {angka(nol.doMentah, 3)}</span>}
            </div>
          </Langkah>
        )}
        <Langkah n={mode} judul={`Udara jenuh air pada ${angka(suhu, 1)} °C → ${angka(target, 2)} mg/L`} selesai={Boolean(jenuh)} aktif={!jenuh && (mode === 1 || nol)}>
          <div className="v-kalibrasi-baris">
            <Tombol ukuran="kecil" ikon="sensor" onClick={() => setJenuh(sim.bacaLarutanStandar(k.id, 'do', target, suhu))}>Baca</Tombol>
            {jenuh && <span className="v-kalibrasi-data">{angka(jenuh.mV, 1)} mV · mentah {angka(jenuh.doMentah, 3)} · terbaca kini {angka(jenuh.doTerbaca, 2)} mg/L</span>}
          </div>
        </Langkah>
        <Langkah n={mode + 1} judul="Hitung gain & offset" aktif={gain != null}>
          {gain != null && (
            <div className="tumpuk">
              <div className="grid-2">
                <StatTile kecil label="Gain" nilai={gain} des={4} />
                <StatTile kecil label="Offset" nilai={offset} des={3} satuan="mg/L" />
              </div>
              <Tombol varian="utama" ikon="simpan" onClick={simpan}>Simpan ke calibration.json</Tombol>
            </div>
          )}
        </Langkah>
      </ol>
    </div>
  );
}

function WizardFlow({ sim, k, aksi }) {
  const [liter, setLiter] = useState(1);
  const [detik, setDetik] = useState(6);
  const [uji, setUji] = useState(null);
  const d = sim.limbah.debit;
  const jalankan = () => setUji(sim.limbah.ujiVolumeFlow(liter, detik));
  const simpan = () => {
    const r = sim.terapkanKalibrasi(k.id, 'flow', { pulsa: uji.pulsa, liter: uji.liter, detik: uji.detik });
    simpanLokal(sim, k.id);
    aksi.toast({ level: r.ok ? 'aman' : 'peringatan', judul: r.ok ? `K_flow = ${angka(r.kFlow, 3)}` : 'Kalibrasi waterflow ditolak', isi: r.ok ? `Galat K pabrik ${angka(r.galatSebelumPersen, 1)}% · ambang mampet ${angka(r.ambangMampetHz, 1)} Hz` : r.alasan });
    setUji(null);
    aksi.segarkan();
  };
  return (
    <ol className="v-kalibrasi-alur">
      <Langkah n={1} judul="Alirkan volume terukur lewat sensor YF-S201" selesai={Boolean(uji)} aktif={!uji}>
        <div className="v-kalibrasi-baris">
          <label className="v-kalibrasi-input">Volume <input className="input" type="number" min={0.2} max={20} step={0.1} value={liter} onChange={(e) => setLiter(Number(e.target.value))} /> L</label>
          <label className="v-kalibrasi-input">Durasi <input className="input" type="number" min={1} max={120} step={1} value={detik} onChange={(e) => setDetik(Number(e.target.value))} /> dtk</label>
          <Tombol ukuran="kecil" ikon="play" onClick={jalankan}>Jalankan uji</Tombol>
        </div>
        {uji && <span className="v-kalibrasi-data">{angka(uji.pulsa, 0)} pulsa · F = {angka(uji.F, 2)} Hz · Q = {angka(uji.Q, 2)} L/mnt{uji.catatan ? ` · ${uji.catatan}` : ''}</span>}
      </Langkah>
      <Langkah n={2} judul="K_flow = F / Q (Hz per L/mnt)" aktif={Boolean(uji)}>
        <div className="tumpuk">
          <div className="grid-3">
            <StatTile kecil label="K aktif" nilai={d.kFlow} des={3} />
            <StatTile kecil label="K hasil uji" nilai={uji && uji.Q > 0 ? uji.F / uji.Q : null} des={3} />
            <StatTile kecil label="Ambang mampet" nilai={d.ambangMampetHz} des={1} satuan="Hz" />
          </div>
          {uji && <Tombol varian="utama" ikon="simpan" onClick={simpan}>Simpan K_flow</Tombol>}
        </div>
      </Langkah>
    </ol>
  );
}

export default function KalibrasiView({ sim, aksi, idKolam }) {
  const k = sim.kolam.find((x) => x.id === idKolam) || sim.kolam[0];
  const [tab, setTab] = useState('ph');
  const [suhu, setSuhu] = useState(25);
  const [tersimpan, setTersimpan] = useState(null);
  useEffect(() => {
    try { setTersimpan(window.localStorage.getItem(kunciSimpan(k.id))); } catch { setTersimpan(null); }
  }, [k.id, sim.versi]);
  const json = sim.kalibrasiJson(k.id);
  const galatKini = galatPhSaatIni(k);
  const drift = k.hw.ph.driftV;
  const datar = k.sensorFault.ph === 'DATAR' || k.ai.dataDatar;
  const unduh = () => {
    const blob = new Blob([JSON.stringify(json, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `calibration-kolam${k.id}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  return (
    <div className="halaman v-kalibrasi">
      <div className="v-kalibrasi-kepala">
        <PemilihKolam sim={sim} idKolam={k.id} onPilih={aksi.pilihKolam} label="Node kolam" />
        <label className="v-kalibrasi-suhu">
          <span>Suhu larutan: <b>{angka(suhu, 1)} °C</b></span>
          <input type="range" min={20} max={33} step={0.5} value={suhu} onChange={(e) => setSuhu(Number(e.target.value))} />
        </label>
      </div>

      <div className="v-kalibrasi-stat">
        <StatTile label="Galat pH pada air kolam" nilai={galatKini} des={3} nada={galatKini <= GALAT_MAKS ? 'normal' : 'cleaning'} sub={`syarat ≤ ±${angka(GALAT_MAKS, 2)} · kalibrasi ${k.kalibrasi.ph.t != null ? hariJam(k.kalibrasi.ph.t) : 'instalasi'}`} ikon="tetes" />
        <StatTile label="Drift elektroda pH" nilai={drift * 1000} des={1} satuan="mV" sub="biofouling & penuaan (asumsi)" nada={Math.abs(drift) > 0.008 ? 'aerasi' : undefined} ikon="tren-naik" />
        <StatTile label="Deteksi data datar" nilai={datar ? 'TERDETEKSI' : 'Tidak'} nada={datar ? 'cleaning' : 'normal'} sub="probe berlumut → bersihkan & kalibrasi ulang" ikon="denyut" />
        <StatTile label="Faktor TDS k" nilai={k.kalibrasi.tds.k} des={4} sub={`standar ${k.kalibrasi.tds.standar} ppm`} ikon="sensor" />
      </div>
      {(galatKini > GALAT_MAKS || datar) && (
        <p className="v-kalibrasi-peringatan"><Ikon nama="peringatan" ukuran={14} /> {k.nama}: {datar ? 'pembacaan pH datar (kemungkinan probe berlumut).' : `galat pH ±${angka(galatKini, 2)} melebihi batas.`} Lakukan kalibrasi pH 3 titik.</p>
      )}

      <div className="v-kalibrasi-dua">
        <Kartu judul="Guided Calibration" sub={`${k.nama} · node esp32-kolam${k.id}`} ikon="kalibrasi">
          <Tabs tab={[{ id: 'ph', label: 'pH', ikon: 'tetes' }, { id: 'tds', label: 'TDS', ikon: 'sensor' }, { id: 'do', label: 'DO', ikon: 'oksigen' }, { id: 'flow', label: 'Waterflow', ikon: 'gelombang' }]} aktif={tab} onUbah={setTab} ariaLabel="Jenis kalibrasi" idPrefix="kal" />
          <div className="v-kalibrasi-panel" role="tabpanel" id={`kal-panel-${tab}`}>
            {tab === 'ph' && <WizardPh sim={sim} k={k} aksi={aksi} suhu={suhu} />}
            {tab === 'tds' && <WizardTds sim={sim} k={k} aksi={aksi} suhu={suhu} />}
            {tab === 'do' && <WizardDo sim={sim} k={k} aksi={aksi} suhu={suhu} />}
            {tab === 'flow' && <WizardFlow sim={sim} k={k} aksi={aksi} />}
          </div>
        </Kartu>
        <Kartu judul="calibration.json" sub={tersimpan ? 'Tersimpan di localStorage browser' : 'Belum disimpan di browser ini'} ikon="simpan"
          aksi={<div className="tombol-grup"><Tombol ukuran="kecil" ikon="simpan" onClick={() => { simpanLokal(sim, k.id); setTersimpan('ok'); aksi.toast({ level: 'aman', judul: 'calibration.json disimpan', isi: `localStorage · ${kunciSimpan(k.id)}` }); }}>Simpan</Tombol><Tombol ukuran="kecil" ikon="unduh" onClick={unduh}>Unduh</Tombol></div>}>
          <pre className="v-kalibrasi-json">{JSON.stringify(json, null, 2)}</pre>
          <Lencana nada="teal" kecil ikon="info">Dikirim ke node via MQTT retained topic tambak/kolam{k.id}/cmd</Lencana>
        </Kartu>
      </div>
    </div>
  );
}
