// =============================================================
// Bisnis & Arsitektur — KPI PRD §3 langsung dari sim.kpi(), arsitektur
// 5 lapisan + dual-brain + topik MQTT live, BOM 8.1–8.3 + kelayakan 8.4,
// kalkulator BEP (asumsi berlabel), proposisi nilai, lingkup, persona, roadmap.
// =============================================================
import { useMemo, useState } from 'react';
import Kartu from '../../ui/Kartu.jsx';
import Ikon from '../../ui/Ikon.jsx';
import Lencana from '../../ui/Lencana.jsx';
import Saklar from '../../ui/Saklar.jsx';
import StatTile from '../../ui/StatTile.jsx';
import Tabel from '../../ui/Tabel.jsx';
import Tabs from '../../ui/Tabs.jsx';
import { angka, rupiah, ms, jamMenitDetik } from '../../ui/format.js';
import { BRAND } from '../../config/brand.js';
import { BOM_GATEWAY, BOM_NODE, BOM_LIMBAH, subtotal, hitungKelayakan, KELAYAKAN_PRD, RINGKASAN_BIAYA_PRD } from '../../data/bom.js';
import { KPI_PRD, PROPOSISI_NILAI, RUANG_LINGKUP, PERSONA, LAPISAN_ARSITEKTUR, DUAL_BRAIN, ROADMAP, KEPUTUSAN_TERBUKA } from '../../data/prd.js';
import './bisnis.css';

function nilaiKpi(id, kpi) {
  const m = kpi.mortalitasProyeksiPersen;
  switch (id) {
    case 'kpi-fcr': return { teks: `${angka(kpi.penghematanPakanPersen, 1)}% hemat pakan`, sub: `FCR ${angka(kpi.fcr.sistem, 2)} vs ${angka(kpi.fcr.pembanding, 2)} konvensional`, ok: kpi.penghematanPakanPersen >= 15 };
    case 'kpi-mortalitas': return { teks: `${angka(m.sistem, 2)}% proyeksi/siklus`, sub: `konvensional ${angka(m.pembanding, 2)}%`, ok: m.sistem < 8 };
    case 'kpi-f1': return { teks: `F1 ${angka(kpi.f1Model, 3)}`, sub: 'data uji digital twin', ok: kpi.f1Model >= 0.88 };
    case 'kpi-interlock': return { teks: kpi.interlock.n ? `maks ${ms(kpi.interlock.maksMs)}` : 'belum diuji', sub: kpi.interlock.n ? `${kpi.interlock.n} penolakan · p95 ${ms(kpi.interlock.p95Ms)}` : 'tekan Manual Feed saat terkunci', ok: kpi.interlock.n ? kpi.interlock.semuaDiBawah200 : null };
    case 'kpi-siber': return { teks: `${angka(kpi.cakupanDnaPersen, 0)}% node terpetakan`, sub: `${kpi.faultTerdeteksi} fault terdeteksi · eksposur publik ${kpi.eksposurPublik}`, ok: kpi.cakupanDnaPersen >= 100 && kpi.eksposurPublik === 0 };
    case 'kpi-ph': return { teks: `±${angka(kpi.errorPhSaatIni ?? kpi.errorPhPascaKalibrasi, 3)} pH`, sub: kpi.errorPhPascaKalibrasi != null ? `pasca-kalibrasi ±${angka(kpi.errorPhPascaKalibrasi, 3)}` : 'galat saat ini (kalibrasi instalasi)', ok: (kpi.errorPhSaatIni ?? kpi.errorPhPascaKalibrasi) <= 0.15 };
    case 'kpi-offline': return { teks: `${angka(kpi.fungsiOfflinePersen, 0)}% fungsi`, sub: kpi.detikOffline ? `diuji ${angka(kpi.detikOffline / 60, 0)} mnt offline` : 'putus internet untuk menguji', ok: kpi.fungsiOfflinePersen >= 100 };
    case 'kpi-limbah': return { teks: `${angka(kpi.limbahTeralihkanPersen, 0)}% teralihkan`, sub: `POC ${angka(kpi.pocL, 0)} L · padat ${angka(kpi.pupukPadatKg, 1)} kg`, ok: kpi.limbahTeralihkanPersen >= 99.5 };
    default: return { teks: 'Dokumen', sub: 'proposal & pitching', ok: null };
  }
}

function TabelBom({ tabel, ekstra }) {
  return (
    <Tabel padat zebra kunciBaris="no" data={[...tabel.item, ...(ekstra ? [ekstra] : [])]} caption={`Tabel ${tabel.id} — ${tabel.judul}`}
      kolom={[
        { kunci: 'no', label: 'No', lebar: 40 },
        { kunci: 'komponen', label: 'Komponen', render: (v, b) => <span className="v-bisnis-komp"><strong>{v}</strong><small>{b.fungsi}</small></span> },
        { kunci: 'qty', label: 'Qty', rata: 'kanan', render: (v, b) => `${v}${b.satuanQty ? ` ${b.satuanQty}` : ''}` },
        { kunci: 'harga', label: 'Harga', rata: 'kanan', render: (v) => rupiah(v) },
        { kunci: 'total', label: 'Subtotal', rata: 'kanan', render: (_, b) => rupiah(b.qty * b.harga) },
      ]} />
  );
}

function KalkulatorBep({ sim }) {
  const profil = sim.kolam[0].profil;
  const [o, setO] = useState({
    kolam: sim.kolam.length, denganDo: sim.adaDo, panenKg: 95, harga: profil.hargaJualPerKg, fcr: 1.4, hargaPakan: 14000,
    hemat: 15, mortTurun: 7, limbahRp: 150000,
  });
  const ubah = (k, v) => setO((x) => ({ ...x, [k]: v }));
  const h = useMemo(() => {
    const inv = hitungKelayakan({ jumlahKolam: o.kolam, denganDo: o.denganDo }).total;
    const pakanRp = o.panenKg * o.fcr * o.hargaPakan;
    const hematRp = (pakanRp * o.hemat) / 100;
    const tambahPanenRp = (o.panenKg * o.mortTurun / 100) * o.harga;
    const per = hematRp + tambahPanenRp + o.limbahRp;
    const total = per * o.kolam;
    return { inv, hematRp, tambahPanenRp, per, total, bep: total > 0 ? inv / total : Infinity };
  }, [o]);
  const kpi = sim.kpi();
  const B = [
    { k: 'kolam', label: 'Jumlah kolam', min: 1, max: 12, step: 1, f: (v) => `${v} kolam` },
    { k: 'panenKg', label: 'Panen per kolam per siklus (asumsi)', min: 30, max: 250, step: 5, f: (v) => `${v} kg` },
    { k: 'harga', label: 'Harga jual (asumsi)', min: 20000, max: 120000, step: 1000, f: (v) => rupiah(v) },
    { k: 'fcr', label: 'FCR konvensional (asumsi)', min: 1, max: 2.2, step: 0.05, f: (v) => angka(v, 2) },
    { k: 'hargaPakan', label: 'Harga pakan per kg (asumsi)', min: 8000, max: 25000, step: 500, f: (v) => rupiah(v) },
    { k: 'hemat', label: 'Penghematan pakan', min: 0, max: 40, step: 1, f: (v) => `${v}%`, sim: `twin kini ${angka(kpi.penghematanPakanPersen, 1)}%` },
    { k: 'mortTurun', label: 'Penurunan mortalitas (poin %)', min: 0, max: 20, step: 0.5, f: (v) => `${angka(v, 1)} poin`, sim: `twin ${angka(kpi.mortalitasProyeksiPersen.pembanding - kpi.mortalitasProyeksiPersen.sistem, 1)} poin` },
    { k: 'limbahRp', label: 'Pendapatan limbah per kolam per siklus (asumsi)', min: 0, max: 600000, step: 10000, f: (v) => rupiah(v) },
  ];
  return (
    <div className="v-bisnis-bep">
      <div className="v-bisnis-bep-input">
        {B.map((b) => (
          <label key={b.k} className="v-bisnis-geser">
            <span>{b.label}<b>{b.f(o[b.k])}</b></span>
            <input type="range" min={b.min} max={b.max} step={b.step} value={o[b.k]} onChange={(e) => ubah(b.k, Number(e.target.value))} />
            {b.sim && <small>{b.sim}</small>}
          </label>
        ))}
        <Saklar kecil aktif={o.denganDo} onUbah={(v) => ubah('denganDo', v)} label="Termasuk sensor DO per kolam" />
      </div>
      <div className="v-bisnis-bep-hasil">
        <StatTile label="Investasi perangkat (Tabel 8.4)" nilai={rupiah(h.inv)} />
        <StatTile label="Manfaat per kolam per siklus" nilai={rupiah(h.per)} sub={`hemat pakan ${rupiah(h.hematRp, { ringkas: true })} · panen tambahan ${rupiah(h.tambahPanenRp, { ringkas: true })} · limbah ${rupiah(o.limbahRp, { ringkas: true })}`} />
        <StatTile label="Titik impas (BEP)" nilai={Number.isFinite(h.bep) ? `${angka(h.bep, 1)} siklus` : '—'} sub={Number.isFinite(h.bep) ? `±${angka(h.bep * 2.75, 1)} bulan (siklus 2,5–3 bulan)` : ''} nada={h.bep <= 2.5 ? 'normal' : h.bep <= 4 ? 'aerasi' : 'cleaning'} />
        <p className="v-bisnis-catatan">PRD: BEP {RINGKASAN_BIAYA_PRD.bep}, {RINGKASAN_BIAYA_PRD.bepCatatan}. Biaya cloud {rupiah(RINGKASAN_BIAYA_PRD.cloudPerBulan)}/bulan. Semua angka bertanda (asumsi) wajib divalidasi di lapangan.</p>
      </div>
    </div>
  );
}

function Arsitektur({ sim }) {
  const topik = [];
  const lihat = new Set();
  for (const m of sim.mqtt) { if (!lihat.has(m.topik)) { lihat.add(m.topik); topik.push(m); } if (topik.length >= 12) break; }
  return (
    <div className="tumpuk lega">
      <ol className="v-bisnis-lapisan">
        {LAPISAN_ARSITEKTUR.map((l, i) => (
          <li key={l.id}>
            <span>{i + 1}</span>
            <div>
              <strong>{l.lapisan}</strong>
              <small>{l.jalur}</small>
              <p><b>Protokol:</b> {l.protokol}</p>
              <p>{l.tujuan}</p>
            </div>
          </li>
        ))}
      </ol>
      <div className="v-bisnis-otak">
        {[DUAL_BRAIN.mpu, DUAL_BRAIN.mcu].map((o, i) => (
          <div key={i}>
            <Ikon nama={i ? 'chip' : 'server'} ukuran={22} />
            <strong>{o.nama}</strong>
            <ul>{o.tugas.map((t) => <li key={t}>{t}</li>)}</ul>
          </div>
        ))}
        <p className="v-bisnis-catatan">Jalur: {DUAL_BRAIN.mcu.jalur}. Kunci pakan dipegang STM32 walau MPU Linux reboot.</p>
      </div>
      <div>
        <div className="v-bisnis-subjudul">Topik MQTT live (terbaru)</div>
        <Tabel padat zebra kunciBaris="id" data={topik} kosong="Belum ada lalu lintas MQTT"
          kolom={[
            { kunci: 't', label: 'Waktu', mono: true, render: (v) => jamMenitDetik(v) },
            { kunci: 'topik', label: 'Topik', mono: true },
            { kunci: 'arah', label: 'Arah' },
            { kunci: 'payload', label: 'Payload', mono: true, render: (v) => <code className="v-bisnis-json">{JSON.stringify(v)}</code> },
          ]} />
      </div>
    </div>
  );
}

export default function BisnisView({ sim }) {
  const [tab, setTab] = useState('kpi');
  const kpi = sim.kpi();
  const totalGw = subtotal(BOM_GATEWAY);
  const totalNode = subtotal(BOM_NODE);
  const totalLimbah = subtotal(BOM_LIMBAH);
  return (
    <div className="halaman v-bisnis">
      <div className="v-bisnis-hero">
        <div>
          <Lencana nada="teal" kecil>{BRAND.program} · {BRAND.versiDokumen}</Lencana>
          <h2>{BRAND.nama} <small>({BRAND.namaStatus.split('—')[0].trim()})</small></h2>
          <p>{BRAND.deskripsi}</p>
        </div>
        <div className="v-bisnis-hero-angka">
          <StatTile kecil label="Hemat pakan (twin)" nilai={kpi.penghematanPakanPersen} des={1} satuan="%" nada="normal" />
          <StatTile kecil label="Pendapatan limbah (twin)" nilai={rupiah(kpi.pendapatanLimbahRp, { ringkas: true })} />
          <StatTile kecil label="Biaya cloud/API" nilai="Rp0" />
        </div>
      </div>

      <Tabs aktif={tab} onUbah={setTab} ariaLabel="Bagian bisnis" idPrefix="bisnis"
        tab={[{ id: 'kpi', label: 'KPI langsung', ikon: 'target' }, { id: 'arsitektur', label: 'Arsitektur', ikon: 'lapisan' }, { id: 'bom', label: 'BOM & kelayakan', ikon: 'tabel' }, { id: 'bep', label: 'Kalkulator BEP', ikon: 'uang' }, { id: 'produk', label: 'Produk & roadmap', ikon: 'bendera' }]} />

      {tab === 'kpi' && (
        <Kartu judul="KPI PRD §3 — nilai langsung dari simulasi" sub="Status dinilai otomatis; jalankan skenario untuk mengisi KPI yang belum diuji" ikon="target" tanpaPad>
          <Tabel kunciBaris="id" data={KPI_PRD}
            kolom={[
              { kunci: 'kategori', label: 'Kategori', render: (v, b) => <span className="v-bisnis-komp"><strong>{v}</strong><small>{b.metrik}</small></span> },
              { kunci: 'target', label: 'Target PRD' },
              { kunci: 'nilai', label: 'Nilai twin', render: (_, b) => { const n = nilaiKpi(b.id, kpi); return <span className="v-bisnis-komp"><strong>{n.teks}</strong><small>{n.sub}</small></span>; } },
              { kunci: 'status', label: 'Status', render: (_, b) => { const n = nilaiKpi(b.id, kpi); return n.ok == null ? <Lencana nada="netral" kecil>—</Lencana> : <Lencana nada={n.ok ? 'normal' : 'aerasi'} kecil ikon={n.ok ? 'cek' : 'info'}>{n.ok ? 'Tercapai' : 'Belum'}</Lencana>; } },
            ]} />
        </Kartu>
      )}

      {tab === 'arsitektur' && (
        <Kartu judul="Arsitektur 5 lapisan & dual-brain" ikon="lapisan">
          <Arsitektur sim={sim} />
        </Kartu>
      )}

      {tab === 'bom' && (
        <div className="tumpuk lega">
          <Kartu judul={`Tabel ${BOM_GATEWAY.id} — ${BOM_GATEWAY.judul}`} sub={`Subtotal ${rupiah(totalGw)} (PRD ${rupiah(BOM_GATEWAY.subtotalPrd)})`} ikon="gateway" tanpaPad><TabelBom tabel={BOM_GATEWAY} /></Kartu>
          <Kartu judul={`Tabel ${BOM_NODE.id} — ${BOM_NODE.judul}`} sub={`Subtotal ${rupiah(totalNode)} tanpa DO · ${rupiah(BOM_NODE.subtotalDenganDoPrd)} dengan DO`} ikon="sensor" tanpaPad>
            <TabelBom tabel={BOM_NODE} ekstra={BOM_NODE.itemDo} />
            <p className="v-bisnis-catatan v-bisnis-pad">{BOM_NODE.catatan}</p>
          </Kartu>
          <Kartu judul={`Tabel ${BOM_LIMBAH.id} — ${BOM_LIMBAH.judul}`} sub={`Subtotal ${rupiah(totalLimbah)} (PRD ${rupiah(BOM_LIMBAH.subtotalPrd)})`} ikon="limbah" tanpaPad><TabelBom tabel={BOM_LIMBAH} /></Kartu>
          <Kartu judul="Tabel 8.4 — Kelayakan investasi" sub="Dihitung ulang dari tabel 8.1–8.3 dan dicocokkan dengan angka PRD" ikon="uang" tanpaPad>
            <Tabel kunciBaris="id" data={KELAYAKAN_PRD}
              kolom={[
                { kunci: 'judul', label: 'Skenario', render: (v, b) => <span className="v-bisnis-komp"><strong>{v}</strong><small>{[b.rincian, b.catatan].filter(Boolean).join(' · ')}</small></span> },
                { kunci: 'nilai', label: 'PRD', rata: 'kanan', render: (v) => rupiah(v) },
                { kunci: 'hitung', label: 'Hitung ulang', rata: 'kanan', render: (_, b) => { const h = hitungKelayakan({ jumlahKolam: b.jumlahKolam, denganDo: b.denganDo }).total; return <span>{rupiah(h)} {h === b.nilai ? <Ikon nama="cek" ukuran={13} /> : <Ikon nama="peringatan" ukuran={13} />}</span>; } },
              ]} />
          </Kartu>
        </div>
      )}

      {tab === 'bep' && (
        <Kartu judul="Kalkulator titik impas (BEP)" sub="Geser asumsi — dibandingkan dengan nilai yang terukur di digital twin" ikon="uang">
          <KalkulatorBep sim={sim} />
        </Kartu>
      )}

      {tab === 'produk' && (
        <div className="tumpuk lega">
          <div className="v-bisnis-proposisi">
            {PROPOSISI_NILAI.map((p, i) => (
              <Kartu key={p.judul} padat ikon={['perisai-cek', 'chip', 'keamanan', 'daun'][i]} judul={p.judul}><p className="v-bisnis-teks">{p.isi}</p></Kartu>
            ))}
          </div>
          <Kartu judul="Ruang lingkup" ikon="target" tanpaPad>
            <Tabel kunciBaris="kategori" data={RUANG_LINGKUP} kolom={[{ kunci: 'kategori', label: 'Kategori' }, { kunci: 'masuk', label: 'Masuk lingkup' }, { kunci: 'keluar', label: 'Di luar lingkup' }]} />
          </Kartu>
          <div className="v-bisnis-persona">
            {PERSONA.map((p) => (
              <Kartu key={p.id} padat ikon="pengguna" judul={`${p.nama}${p.umur ? `, ${p.umur}` : ''}`} sub={p.peran}><p className="v-bisnis-teks">{p.kebutuhan}</p></Kartu>
            ))}
          </div>
          <div className="v-bisnis-dua">
            <Kartu judul="Roadmap" ikon="bendera">
              <ol className="v-bisnis-roadmap">{ROADMAP.map((r) => <li key={r.tahap}><strong>{r.tahap}</strong><small>{r.waktu}</small><p>{r.fokus}</p></li>)}</ol>
            </Kartu>
            <Kartu judul="Keputusan terbuka" ikon="info">
              <ol className="v-bisnis-roadmap">{KEPUTUSAN_TERBUKA.map((k) => <li key={k.no}><strong>{k.no}. {k.judul}</strong><p>{k.isi}</p></li>)}</ol>
            </Kartu>
          </div>
          <Kartu judul="Tim" sub={`${BRAND.tim} (${BRAND.timStatus}) · ${BRAND.institusi}`} ikon="pengguna">
            <ul className="v-bisnis-tim">{BRAND.anggota.map((a) => <li key={a.nama}><strong>{a.nama}</strong><small>{a.peran}</small></li>)}</ul>
          </Kartu>
        </div>
      )}
    </div>
  );
}

