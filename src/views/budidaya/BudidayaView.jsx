// =============================================================
// Budidaya & Interlock — kualitas air per kolam, FSM PRD §7, kunci pakan
// 3 lapis (FR-05), uji Manual Feed < 200 ms, pH semi-otomatis (FR-03),
// Sequential Reading (FR-02), aerasi & DO (FR-01/06), pakan vs konvensional.
// =============================================================
import { useEffect, useState } from 'react';
import Kartu from '../../ui/Kartu.jsx';
import Ikon from '../../ui/Ikon.jsx';
import Lencana, { LencanaState } from '../../ui/Lencana.jsx';
import Meter from '../../ui/Meter.jsx';
import Saklar from '../../ui/Saklar.jsx';
import Tombol from '../../ui/Tombol.jsx';
import Segmen from '../../ui/Segmen.jsx';
import StatTile from '../../ui/StatTile.jsx';
import Tabel from '../../ui/Tabel.jsx';
import GrafikGaris from '../../ui/GrafikGaris.jsx';
import PemilihKolam from '../../ui/PemilihKolam.jsx';
import PanelSkenario from '../../ui/PanelSkenario.jsx';
import { angka, persen, hariJam, ms } from '../../ui/format.js';
import { INFO_STATE, SEQUENTIAL, AKTUATOR, KOMODITAS } from '../../sim/konstanta.js';
import { MATRIKS_FSM } from '../../data/prd.js';
import './budidaya.css';

const NADA_PORSI = { 'ALLOW_100%': 'normal', 'ALLOW_REDUCED_50%': 'aerasi', 'LOCKOUT_0%': 'cleaning' };

function nilaiSensor(x, des, satuan) {
  return x == null || !Number.isFinite(x) ? 'NULL' : `${angka(x, des)}${satuan ? ` ${satuan}` : ''}`;
}

function KartuKolam({ k, sim, aktif, onPilih }) {
  const u = k.ukur;
  const A = k.profil.ambang;
  const porsi = sim.porsiEfektif(k);
  const kunci = sim.terkunci(k);
  return (
    <Kartu padat sorot={aktif} onClick={onPilih} className="v-budidaya-kolam" aria-label={`Pilih ${k.nama}`}>
      <div className="v-budidaya-kolam-kepala">
        <div>
          <strong>{k.nama}</strong>
          <small>{k.profil.nama}{k.terisolasi ? ' · terisolasi' : ''}</small>
        </div>
        <LencanaState state={k.fsm.state} ukuran="kecil" />
      </div>
      <dl className="v-budidaya-sensor">
        <div data-buruk={u.do != null && u.do < A.DO_WASPADA ? 'true' : undefined}><dt>DO mg/L</dt><dd>{sim.adaDo ? nilaiSensor(u.do, 1) : '—'}</dd></div>
        <div data-buruk={u.ph == null || u.ph < A.PH_MIN || u.ph > A.PH_MAX ? 'true' : undefined}><dt>pH</dt><dd>{nilaiSensor(u.ph, 2)}</dd></div>
        <div data-buruk={u.tds == null || u.tds > A.TDS_MAX ? 'true' : undefined}><dt>TDS ppm</dt><dd>{nilaiSensor(u.tds, 0)}</dd></div>
        <div><dt>Suhu °C</dt><dd>{nilaiSensor(u.suhu, 1)}</dd></div>
        <div><dt>Level cm</dt><dd>{nilaiSensor(u.levelCm, 0)}</dd></div>
        <div data-buruk={k.ai.risiko >= A.RISIKO_LOCK ? 'true' : undefined}><dt>Risiko NH₃</dt><dd>{angka(k.ai.risiko, 2)}</dd></div>
      </dl>
      <div className="v-budidaya-kolam-kaki">
        <Lencana nada={NADA_PORSI[porsi.kode] || 'netral'} kecil ikon="pakan">Porsi {porsi.label}</Lencana>
        <Lencana nada={kunci ? 'cleaning' : 'normal'} kecil ikon={kunci ? 'kunci' : 'gembok-terbuka'}>{kunci ? 'Pakan terkunci' : 'Pakan terbuka'}</Lencana>
      </div>
    </Kartu>
  );
}

function KunciTigaLapis({ k, sim }) {
  const lapis = [
    { id: 'mpu', label: 'Software lock MPU', sub: 'Arduino Uno Q · Debian Linux (AI & FSM)', ikon: 'server', aktif: k.kunci.mpu },
    { id: 'stm32', label: 'Hardware lock STM32', sub: 'MCU real-time · RPC Internal Bus', ikon: 'chip', aktif: k.kunci.stm32 },
    { id: 'node', label: 'Failsafe node ESP32', sub: 'Retained MQTT feed_lock · LWT', ikon: 'sensor', aktif: k.kunci.node },
  ];
  return (
    <div className="v-budidaya-kunci">
      {lapis.map((l) => (
        <div key={l.id} className="v-budidaya-kunci-lapis" data-aktif={l.aktif ? 'true' : 'false'}>
          <Ikon nama={l.ikon} ukuran={18} />
          <div><strong>{l.label}</strong><small>{l.sub}</small></div>
          <Lencana nada={l.aktif ? 'cleaning' : 'normal'} kecil ikon={l.aktif ? 'kunci' : 'gembok-terbuka'}>{l.aktif ? 'KUNCI' : 'BUKA'}</Lencana>
        </div>
      ))}
      <p className="v-budidaya-catatan">
        {sim.terkunci(k) ? <><Ikon nama="kunci" ukuran={13} /> {sim.alasanKunci(k)}</> : 'Ketiga lapis terbuka: servo pakan boleh membuka sesuai porsi AI.'}
      </p>
    </div>
  );
}

const BIN = [10, 25, 50, 100, 150, 200, Infinity];
function Histogram({ data }) {
  const hit = BIN.map(() => 0);
  for (const x of data) hit[BIN.findIndex((b) => x < b)]++;
  const maks = Math.max(1, ...hit);
  return (
    <div className="v-budidaya-histo" role="img" aria-label={`Histogram latensi ${data.length} penolakan`}>
      {hit.map((h, i) => (
        <div key={i} className="v-budidaya-histo-kolom" data-lewat={i === BIN.length - 1 ? 'true' : undefined}>
          <span className="v-budidaya-histo-angka">{h}</span>
          <span className="v-budidaya-histo-batang" style={{ height: `${(100 * h) / maks}%` }} />
          <span className="v-budidaya-histo-label">{i === BIN.length - 1 ? '≥200' : `<${BIN[i]}`}</span>
        </div>
      ))}
    </div>
  );
}

function UjiManualFeed({ k, sim, aksi }) {
  const kpi = sim.kpi().interlock;
  const tekan = (sumber) => {
    const r = sim.tekanPakanManual(k.id, sumber);
    aksi.toast({
      level: r.diterima ? 'aman' : 'peringatan',
      judul: r.diterima ? `Manual Feed diterima · ${angka(r.gram, 0)} g` : `Manual Feed DITOLAK · ${ms(r.latensiMs)}`,
      isi: r.alasan,
    });
    aksi.segarkan();
  };
  const riwayat = sim.riwayatManual.filter((r) => r.kolam === k.id).slice(0, 6);
  return (
    <div className="tumpuk">
      <div className="v-budidaya-tombol-feed">
        <Tombol varian="utama" ikon="pakan" onClick={() => tekan('fisik')} title="Tombol fisik di gateway → STM32">Tombol fisik</Tombol>
        <Tombol ikon="layar" onClick={() => tekan('dashboard')} title="Dashboard lokal → MPU → STM32">Dashboard lokal</Tombol>
        <Tombol ikon="cloud" onClick={() => tekan('cloud')} title="Perintah cloud (Vercel) → gerbang keamanan → MPU">Cloud</Tombol>
      </div>
      <div className="grid-3">
        <StatTile kecil label="Penolakan diuji" nilai={kpi.n} />
        <StatTile kecil label="Maks latensi" nilai={kpi.maksMs} des={1} satuan="ms" nada={kpi.semuaDiBawah200 ? 'normal' : 'cleaning'} />
        <StatTile kecil label="p95" nilai={kpi.p95Ms} des={1} satuan="ms" />
      </div>
      <Histogram data={sim.latensiInterlock} />
      <p className="v-budidaya-catatan">Target PRD: respons Safety Interlock &lt; {AKTUATOR.INTERLOCK_MAKS_MS} ms. Latensi = jalur perintah (asumsi model) + waktu evaluasi kunci nyata di browser.</p>
      {riwayat.length > 0 && (
        <ul className="v-budidaya-log" role="list">
          {riwayat.map((r, i) => (
            <li key={i}>
              <Lencana nada={r.diterima ? 'normal' : 'cleaning'} kecil>{r.diterima ? 'DITERIMA' : 'DITOLAK'}</Lencana>
              <span>{r.sumber} · {r.latensiMs != null ? ms(r.latensiMs) : '—'}</span>
              <small>{r.alasan}</small>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function MatriksFsm({ k }) {
  return (
    <div className="v-budidaya-fsm">
      {MATRIKS_FSM.filter((m) => !m.unit).map((m) => {
        const aktif = m.state === k.fsm.state;
        const info = INFO_STATE[m.state];
        return (
          <div key={m.state} className="v-budidaya-fsm-baris" data-aktif={aktif ? 'true' : 'false'} data-nada={info?.nada}>
            <div className="v-budidaya-fsm-state">
              <LencanaState state={m.state} ukuran="kecil" solid={aktif} />
              {aktif && <small>sejak {hariJam(k.fsm.masukT)}{k.fsm.sub ? ` · ${k.fsm.sub}` : ''}</small>}
            </div>
            <div><b>Pemicu</b><p>{m.pemicu}</p></div>
            <div><b>Aksi sistem</b><p>{m.aksi}</p></div>
            <div><b>Tombol Manual Feed</b><p>{m.tombol}</p></div>
          </div>
        );
      })}
      <p className="v-budidaya-catatan">Debounce: state berpindah setelah {k.profil.ambang.DEBOUNCE_EVAL} evaluasi AI berturut-turut (tiap 30 dtk). Alasan kini: {k.fsm.alasan}</p>
    </div>
  );
}

function PanelPh({ k, sim, aksi }) {
  const A = k.profil.ambang;
  const [draf, setDraf] = useState(k.targetPh);
  useEffect(() => setDraf(k.targetPh), [k.id, k.targetPh]);
  return (
    <div className="tumpuk">
      <Meter label="pH terukur" nilai={k.ukur.ph} min={6} maks={9.5} des={2}
        zona={[{ dari: 6, sampai: A.PH_MIN, nada: 'cleaning' }, { dari: A.PH_MIN, sampai: A.PH_MAX, nada: 'normal' }, { dari: A.PH_MAX, sampai: 9.5, nada: 'cleaning' }]} tampilSkala />
      <label className="bidang">
        <span className="bidang-label">Target pH semi-otomatis: <b>{angka(draf, 2)}</b> (rentang {angka(A.PH_TARGET_MIN, 1)}–{angka(A.PH_TARGET_MAX, 1)})</span>
        <input type="range" min={A.PH_TARGET_MIN} max={A.PH_TARGET_MAX} step={0.05} value={draf}
          onChange={(e) => setDraf(Number(e.target.value))}
          onPointerUp={() => { sim.aturTargetPh(k.id, draf); aksi.segarkan(); }}
          onKeyUp={() => { sim.aturTargetPh(k.id, draf); aksi.segarkan(); }} />
      </label>
      <Saklar aktif={k.trimPhAktif} onUbah={(v) => { sim.aturTrimPh(k.id, v); aksi.segarkan(); }} label="Trim prediktif" sub={`Dosing kecil bila |pH − target| > ${angka(A.PH_TOLERANSI, 1)} & pola harian sudah dipelajari`} />
      <div className="grid-2">
        <StatTile kecil label="Prediksi pH (AI)" nilai={k.ai.phPred} des={2} />
        <StatTile kecil label="Δ pH / jam" nilai={k.ai.phDelta} des={3} sub={k.ai.anomali === 'POLA_HARIAN' ? 'pola harian' : k.ai.anomali === 'TURUN_ABNORMAL' ? 'turun abnormal' : 'naik abnormal'} />
      </div>
      <Tabel padat maksTinggi={180} kunciBaris={(b, i) => `${b.t}-${i}`} data={k.dosingLog.slice(0, 20)} kosong="Belum ada dosing"
        kolom={[
          { kunci: 't', label: 'Waktu', render: (v) => hariJam(v) },
          { kunci: 'arah', label: 'Pompa', render: (v) => (v === 'up' || v === 'UP' ? 'pH-Up' : 'pH-Down') },
          { kunci: 'dtk', label: 'Durasi', rata: 'kanan', render: (v) => `${angka(v, 1)} dtk` },
          { kunci: 'ph', label: 'pH', rata: 'kanan', render: (v) => angka(v, 2) },
          { kunci: 'mode', label: 'Mode' },
        ]} />
    </div>
  );
}

function SequentialReading({ sim, aksi }) {
  const aktif = sim.opsiSistem.sequentialReading;
  const [i, setI] = useState(0);
  useEffect(() => {
    if (!aktif) return undefined;
    const id = setTimeout(() => setI((x) => (x + 1) % SEQUENTIAL.length), Math.max(250, SEQUENTIAL[i].dtk * 700));
    return () => clearTimeout(id);
  }, [aktif, i]);
  const tdsMenyala = !aktif || i <= 2;
  return (
    <div className="tumpuk">
      <Saklar aktif={aktif} onUbah={(v) => { sim.aturSequentialReading(v); aksi.segarkan(); }} label="Sequential Reading" sub="MOSFET memutus VCC probe TDS sebelum pH dibaca (cegah interferensi arus)" />
      <div className="v-budidaya-probe">
        <span data-on={tdsMenyala ? 'true' : 'false'}><Ikon nama="sensor" ukuran={15} /> VCC TDS {tdsMenyala ? 'ON' : 'OFF'}</span>
        <span data-on={!aktif || i === 5 ? 'true' : 'false'}><Ikon nama="tetes" ukuran={15} /> Probe pH {!aktif || i === 5 ? 'membaca' : 'siaga'}</span>
      </div>
      <ol className="v-budidaya-seq">
        {SEQUENTIAL.map((s, j) => (
          <li key={s.id} data-aktif={aktif && j === i ? 'true' : undefined} data-lewat={aktif && j < i ? 'true' : undefined}>
            <span>{j + 1}</span>{s.label}<small>{angka(s.dtk, 2)} dtk</small>
          </li>
        ))}
      </ol>
      {!aktif && <p className="v-budidaya-peringatan"><Ikon nama="peringatan" ukuran={14} /> Probe TDS & pH aktif bersamaan — pembacaan pH bergeser (interferensi galvanik). Nyalakan kembali.</p>}
    </div>
  );
}

function PanelAerasi({ k, sim }) {
  const A = k.profil.ambang;
  const mode = k.akt.aeratorAktual || k.akt.aerator;
  return (
    <div className="tumpuk">
      {sim.adaDo ? (
        <Meter label="DO terukur" nilai={k.ukur.do} min={0} maks={10} des={2} satuan="mg/L" tampilSkala
          zona={[{ dari: 0, sampai: A.DO_KRITIS, nada: 'cleaning' }, { dari: A.DO_KRITIS, sampai: A.DO_WASPADA, nada: 'aerasi' }, { dari: A.DO_WASPADA, sampai: 10, nada: 'normal' }]} />
      ) : (
        <p className="v-budidaya-catatan"><Ikon nama="info" ukuran={13} /> Konfigurasi Pra-Hibah: tanpa sensor DO. AI memperkirakan risiko dari suhu, jam, cuaca & beban pakan (fitur DO = kosong).</p>
      )}
      <div className="grid-3">
        <StatTile kecil label="Aerator" nilai={mode} nada={mode === 'MAKS' ? 'aerasi' : mode === 'MATI' ? 'cleaning' : 'normal'} ikon="aerator" />
        <StatTile kecil label="Energi" nilai={k.stat.energiAeratorKwh} des={1} satuan="kWh" />
        <StatTile kecil label="DO kritis" nilai={k.stat.menitDoKritis} satuan="mnt" />
      </div>
      <p className="v-budidaya-catatan">Kolam cekung: aerator & arus melingkar menggiring endapan ke titik tengah (bottom drain). Ambang waspada {angka(A.DO_WASPADA, 1)} mg/L, kritis {angka(A.DO_KRITIS, 1)} mg/L (asumsi).</p>
    </div>
  );
}

function PanelPakan({ k, sim }) {
  const p = sim.pembanding.find((x) => x.id === k.id);
  const jadwal = k.profil.pakan.jadwalJam;
  const jamKini = sim.jam;
  const berikut = jadwal.find((j) => j > jamKini) ?? jadwal[0];
  const baris = [
    { id: 'pakan', label: 'Pakan diberikan', s: `${angka(k.stat.pakanDiberiKg, 1)} kg`, p: p ? `${angka(p.stat.pakanDiberiKg, 1)} kg` : '—' },
    { id: 'buang', label: 'Pakan terbuang', s: `${angka(k.stat.pakanTerbuangKg, 2)} kg`, p: p ? `${angka(p.stat.pakanTerbuangKg, 2)} kg` : '—' },
    { id: 'nh3', label: 'Menit NH₃ toksik', s: angka(k.stat.menitNh3Toksik, 0), p: p ? angka(p.stat.menitNh3Toksik, 0) : '—' },
    { id: 'mati', label: 'Mortalitas', s: persen(k.biota.mortalitasPersen, 2), p: p ? persen(p.biota.mortalitasPersen, 2) : '—' },
    { id: 'bobot', label: 'Bobot rata-rata', s: `${angka(k.biota.bobotG, 2)} g`, p: p ? `${angka(p.biota.bobotG, 2)} g` : '—' },
  ];
  return (
    <div className="tumpuk">
      <div className="v-budidaya-jadwal">
        {jadwal.map((j) => (
          <span key={j} data-lewat={j <= jamKini ? 'true' : undefined} data-berikut={j === berikut ? 'true' : undefined}>{String(j).padStart(2, '0')}.00</span>
        ))}
      </div>
      <p className="v-budidaya-catatan">Ransum {angka(k.biota.rasioPakan * 100, 1)}% biomassa/hari ({angka(k.biota.biomassaKg, 0)} kg) · {jadwal.length}× sehari · porsi AI kini {sim.porsiEfektif(k).label} — {k.ai.alasanPorsi}. Jadwal dilewati: {k.stat.jadwalDilewati}.</p>
      <Tabel padat kunciBaris="id" data={baris} caption="Sistem vs kolam konvensional (cuaca & kejadian sama)"
        kolom={[{ kunci: 'label', label: 'Metrik' }, { kunci: 's', label: 'Sistem', rata: 'kanan' }, { kunci: 'p', label: 'Konvensional', rata: 'kanan' }]} />
    </div>
  );
}

export default function BudidayaView({ sim, aksi, idKolam }) {
  const k = sim.kolam.find((x) => x.id === idKolam) || sim.kolam[0];
  const [seri, setSeri] = useState('air');
  const A = k.profil.ambang;
  const data = k.riwayat;
  const SERI = {
    air: { seri: [{ kunci: 'ph', label: 'pH', des: 2 }], domainY: [6.5, 9], ambang: [{ y: A.PH_MIN, label: 'pH min', nada: 'cleaning' }, { y: A.PH_MAX, label: 'pH maks', nada: 'cleaning' }, { y: k.targetPh, label: 'target', nada: 'teal' }] },
    do: { seri: [{ kunci: 'do', label: 'DO', satuan: 'mg/L', des: 2, area: true }], ambang: [{ y: A.DO_WASPADA, label: 'waspada', nada: 'aerasi' }, { y: A.DO_KRITIS, label: 'kritis', nada: 'cleaning' }] },
    tds: { seri: [{ kunci: 'tds', label: 'TDS', satuan: 'ppm', des: 0 }], ambang: [{ y: A.TDS_MAX, label: 'TDS maks', nada: 'cleaning' }] },
    risiko: { seri: [{ kunci: 'risiko', label: 'Risiko NH₃ (AI)', des: 2 }, { kunci: 'nh3', label: 'NH₃ bebas (twin)', satuan: 'mg/L', des: 3 }], domainY: [0, 1], ambang: [{ y: A.RISIKO_LOCK, label: 'lockout', nada: 'cleaning' }, { y: A.RISIKO_KURANG, label: 'porsi 50%', nada: 'aerasi' }] },
    suhu: { seri: [{ kunci: 'suhu', label: 'Suhu', satuan: '°C', des: 1 }], ambang: [{ y: A.SUHU_DINGIN, label: 'dingin', nada: 'aerasi' }] },
  };
  const g = SERI[seri];

  return (
    <div className="halaman v-budidaya">
      <div className="v-budidaya-grid-kolam">
        {sim.kolam.map((x) => (
          <KartuKolam key={x.id} k={x} sim={sim} aktif={x.id === k.id && sim.kolam.length > 1} onPilih={() => aksi.pilihKolam(x.id)} />
        ))}
      </div>

      <div className="v-budidaya-kepala">
        <div>
          <h2>{k.nama} · {k.profil.nama}</h2>
          <p>DOC {sim.doc} · {angka(k.biota.hidup, 0)} ekor hidup · {angka(k.biota.biomassaKg, 0)} kg biomassa · volume {angka(k.air.volumeL / 1000, 1)} m³</p>
        </div>
        <div className="v-budidaya-kepala-aksi">
          <PemilihKolam sim={sim} idKolam={k.id} onPilih={aksi.pilihKolam} ukuran="kecil" />
          <label className="v-budidaya-komoditas">
            <span className="sr-only">Komoditas</span>
            <select
              className="pilih"
              value={aksi.booting?.kolamId === k.id ? aksi.booting.targetId : k.komoditasId}
              disabled={Boolean(aksi.booting)}
              title={aksi.booting ? 'Sedang booting patokan baru — klik Skip Booting untuk langsung aktif' : 'Ganti komoditas kolam (memicu jeda booting 30 dtk)'}
              onChange={(e) => aksi.gantiKomoditas(k.id, e.target.value)}
            >
              {Object.values(KOMODITAS).map((m) => <option key={m.id} value={m.id}>{m.nama}</option>)}
            </select>
          </label>
        </div>
      </div>

      <div className="v-budidaya-dua">
        <Kartu judul="Kunci pakan 3 lapis (FR-05)" sub="Redundan: MPU · STM32 · node ESP32" ikon="kunci" nada={sim.terkunci(k) ? 'cleaning' : 'normal'}>
          <KunciTigaLapis k={k} sim={sim} />
        </Kartu>
        <Kartu judul="Uji Manual Feed" sub="Tekan dari 3 jalur — interlock memutuskan" ikon="pakan">
          <UjiManualFeed k={k} sim={sim} aksi={aksi} />
        </Kartu>
      </div>

      <Kartu judul="Matriks FSM PRD §7" sub="State aktif disorot" ikon="lapisan" nada={INFO_STATE[k.fsm.state]?.nada}>
        <MatriksFsm k={k} />
      </Kartu>

      <Kartu judul="Riwayat kualitas air" sub="Tiap 1 menit simulasi · 24 jam terakhir" ikon="grafik"
        aksi={<Segmen ukuran="kecil" nilai={seri} onUbah={setSeri} ariaLabel="Pilih grafik"
          opsi={[{ nilai: 'air', label: 'pH' }, { nilai: 'do', label: 'DO' }, { nilai: 'tds', label: 'TDS' }, { nilai: 'risiko', label: 'Risiko' }, { nilai: 'suhu', label: 'Suhu' }]} />}>
        <GrafikGaris data={data} seri={g.seri} domainY={g.domainY} ambang={g.ambang} jendelaDtk={86400} tinggi={240} judul={`Grafik ${seri} ${k.nama}`} />
      </Kartu>

      <div className="v-budidaya-tiga">
        <Kartu judul="pH semi-otomatis (FR-03)" sub="Target operator + dosing durasi AI ≤ 4 dtk" ikon="tetes" nada={k.fsm.state === 'PH_RECOVERY' ? 'ph' : undefined}>
          <PanelPh k={k} sim={sim} aksi={aksi} />
        </Kartu>
        <Kartu judul="Aerasi & DO (FR-01/06)" ikon="gelembung" nada={k.fsm.state === 'AERATION_ALERT' ? 'aerasi' : undefined}>
          <PanelAerasi k={k} sim={sim} />
        </Kartu>
        <Kartu judul="Sequential Reading (FR-02)" sub="Siklus baca ESP32 (animasi ±0,7× waktu nyata)" ikon="sensor">
          <SequentialReading sim={sim} aksi={aksi} />
        </Kartu>
      </div>

      <div className="v-budidaya-dua">
        <Kartu judul="Jadwal pakan & pembanding konvensional" ikon="pakan">
          <PanelPakan k={k} sim={sim} />
        </Kartu>
        <Kartu judul="Skenario uji kualitas air" sub="Picu kejadian dan amati respons FSM" ikon="play">
          <PanelSkenario sim={sim} aksi={aksi} idKolam={k.id} kategori={['air']} />
          <div className="spasi" />
          <PanelSkenario sim={sim} aksi={aksi} idKolam={k.id} kategori={['perangkat']} judul="Gangguan sensor & node" kecil />
        </Kartu>
      </div>
    </div>
  );
}
