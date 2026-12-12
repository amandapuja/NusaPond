// =============================================================
// AI & Cuaca — model risiko NH₃ (GBDT lokal) + AI Prakiraan Cuaca lokal.
// Semua inferensi berjalan di browser/gateway: tanpa API AI berbayar.
// =============================================================
import { useMemo, useState } from 'react';
import Kartu from '../../ui/Kartu.jsx';
import Ikon from '../../ui/Ikon.jsx';
import Lencana from '../../ui/Lencana.jsx';
import Saklar from '../../ui/Saklar.jsx';
import Segmen from '../../ui/Segmen.jsx';
import StatTile from '../../ui/StatTile.jsx';
import Tombol from '../../ui/Tombol.jsx';
import GrafikGaris from '../../ui/GrafikGaris.jsx';
import PemilihKolam from '../../ui/PemilihKolam.jsx';
import PanelSkenario from '../../ui/PanelSkenario.jsx';
import { angka, persen, persenDari, jamMenit, hariJam } from '../../ui/format.js';
import { ikonCuaca, labelCuaca, teksPeringatan } from '../../ui/shell/status.js';
import { INFO_MODEL, NAMA_FITUR, LABEL_FITUR, jelaskanRisiko, kurvaRisiko } from '../../ai/risiko.js';
import { INFO_MODEL_CUACA } from '../../ai/prakiraan.js';
import './ai.css';

const TARGET_F1 = 0.88;

function Batang({ nilai, maks = 1, nada, label, teks }) {
  return (
    <div className="v-ai-batang" data-nada={nada}>
      <span className="v-ai-batang-label">{label}</span>
      <span className="v-ai-batang-jalur"><span style={{ width: `${Math.min(100, (100 * Math.abs(nilai)) / (maks || 1))}%` }} /></span>
      <span className="v-ai-batang-nilai">{teks}</span>
    </div>
  );
}

function MetrikModel() {
  const m = INFO_MODEL.metrik || {};
  const c = m.confusion || [[0, 0], [0, 0]];
  const lulus = (m.f1 ?? 0) >= TARGET_F1;
  const kep = Object.entries(INFO_MODEL.kepentingan || {}).sort((a, b) => b[1] - a[1]);
  const maksKep = kep[0]?.[1] || 1;
  return (
    <div className="tumpuk">
      <div className="grid-4">
        <StatTile kecil label="F1 data uji" nilai={m.f1} des={3} nada={lulus ? 'normal' : 'aerasi'} sub={`target PRD ≥ ${angka(TARGET_F1, 2)}`} />
        <StatTile kecil label="Presisi" nilai={m.precision} des={3} />
        <StatTile kecil label="Recall" nilai={m.recall} des={3} />
        <StatTile kecil label="AUC" nilai={m.auc} des={3} />
      </div>
      {!lulus && Number.isFinite(m.f1) && (
        <p className="v-ai-catatan v-ai-jujur">
          <Ikon nama="info" ukuran={13} /> F1 uji {angka(m.f1, 3)} masih di bawah target PRD {angka(TARGET_F1, 2)}. Penyebab utama: TAN tidak diukur langsung —
          hanya tersirat lewat TDS, pH & beban pakan. Kandidat perbaikan pada prototipe fisik: data lapangan + kalibrasi ulang ambang per kolam.
        </p>
      )}
      <div className="v-ai-dua-kecil">
        <div>
          <div className="v-ai-subjudul">Confusion matrix (n = {angka(m.n_uji ?? (c[0][0] + c[0][1] + c[1][0] + c[1][1]), 0)})</div>
          <table className="v-ai-confusion">
            <thead><tr><th /><th scope="col">Prediksi aman</th><th scope="col">Prediksi bahaya</th></tr></thead>
            <tbody>
              <tr><th scope="row">Aktual aman</th><td data-benar="true">{angka(c[0][0], 0)}</td><td>{angka(c[0][1], 0)}</td></tr>
              <tr><th scope="row">Aktual bahaya</th><td>{angka(c[1][0], 0)}</td><td data-benar="true">{angka(c[1][1], 0)}</td></tr>
            </tbody>
          </table>
          {m.denganDo && m.tanpaDo && (
            <p className="v-ai-catatan">F1 dengan DO {angka(m.denganDo.f1, 3)} · tanpa DO {angka(m.tanpaDo.f1, 3)} — model tetap berjalan pada konfigurasi Pra-Hibah.</p>
          )}
        </div>
        <div>
          <div className="v-ai-subjudul">Kepentingan fitur (gain)</div>
          {kep.map(([f, v]) => <Batang key={f} label={LABEL_FITUR[f]?.label || f} nilai={v} maks={maksKep} teks={persenDari(v, 1)} nada="teal" />)}
        </div>
      </div>
      <p className="v-ai-catatan">
        {INFO_MODEL.algoritma} · {INFO_MODEL.nPohon ?? '—'} pohon · label: {INFO_MODEL.label}. Data: {INFO_MODEL.data}.
      </p>
    </div>
  );
}

function BagaimanaJika({ sim, k }) {
  const awal = () => (k.ai.fitur && k.ai.fitur.length === 7 ? k.ai.fitur.map((v) => (Number.isFinite(v) ? v : NaN)) : [7.8, 400, 28, 0, 12, 20, 6]);
  const [x, setX] = useState(awal);
  const [doAda, setDoAda] = useState(() => Number.isFinite(awal()[6]));
  const [fiturKurva, setFiturKurva] = useState('ph');
  const xx = useMemo(() => x.map((v, i) => (i === 6 && !doAda ? NaN : Number.isFinite(v) ? v : i === 6 ? 6 : v)), [x, doAda]);
  const hasil = useMemo(() => jelaskanRisiko(xx), [xx]);
  const kurva = useMemo(() => kurvaRisiko(xx, fiturKurva), [xx, fiturKurva]);
  const A = k.profil.ambang;
  const nada = hasil.risiko >= A.RISIKO_LOCK ? 'cleaning' : hasil.risiko >= A.RISIKO_KURANG ? 'aerasi' : 'normal';
  const maksK = Math.max(0.01, ...hasil.rincian.map((r) => Math.abs(r.kontribusi)));
  const ubah = (i, v) => setX((a) => a.map((y, j) => (j === i ? v : y)));
  const keputusan = hasil.risiko >= A.RISIKO_LOCK ? 'LOCKOUT 0% → CLEANING' : hasil.risiko >= A.RISIKO_KURANG ? 'Porsi pakan 50%' : 'Porsi pakan 100%';
  return (
    <div className="v-ai-wif">
      <div className="v-ai-wif-input">
        {NAMA_FITUR.map((f, i) => {
          const L = LABEL_FITUR[f];
          const mati = f === 'do' && !doAda;
          const v = Number.isFinite(xx[i]) ? xx[i] : L.min;
          return (
            <label key={f} className="v-ai-geser" data-mati={mati ? 'true' : undefined}>
              <span>{L.label}<b>{mati ? 'tanpa sensor' : `${angka(v, L.langkah < 0.1 ? 2 : L.langkah < 1 ? 1 : 0)} ${L.satuan}`}</b></span>
              <input type="range" min={L.min} max={L.maks} step={L.langkah} value={v} disabled={mati} onChange={(e) => ubah(i, Number(e.target.value))} />
            </label>
          );
        })}
        <div className="v-ai-wif-alat">
          <Saklar kecil aktif={doAda} onUbah={setDoAda} label="Sensor DO terpasang" />
          <Tombol ukuran="kecil" ikon="reset" onClick={() => { const a = awal(); setX(a); setDoAda(Number.isFinite(a[6])); }}>Ambil dari {k.nama}</Tombol>
        </div>
      </div>
      <div className="v-ai-wif-hasil">
        <div className="v-ai-risiko" data-nada={nada}>
          <span>Risiko NH₃</span>
          <strong>{angka(hasil.risiko, 2)}</strong>
          <Lencana nada={nada} kecil>{keputusan}</Lencana>
        </div>
        <div className="v-ai-subjudul">Kontribusi fitur (log-odds, Saabas)</div>
        {hasil.rincian.map((r) => (
          <Batang key={r.fitur} label={r.label} nilai={r.kontribusi} maks={maksK} nada={r.kontribusi > 0 ? 'cleaning' : 'normal'} teks={`${r.kontribusi > 0 ? '+' : ''}${angka(r.kontribusi, 2)}`} />
        ))}
        <p className="v-ai-catatan">Merah = mendorong risiko naik, hijau = menurunkan. Dasar model {angka(hasil.dasar, 2)}.</p>
      </div>
      <div className="v-ai-wif-kurva">
        <div className="v-ai-kurva-kepala">
          <div className="v-ai-subjudul">Kurva risiko vs {LABEL_FITUR[fiturKurva].label} (fitur lain tetap)</div>
          <Segmen ukuran="kecil" nilai={fiturKurva} onUbah={setFiturKurva} ariaLabel="Fitur kurva"
            opsi={[{ nilai: 'ph', label: 'pH' }, { nilai: 'suhu', label: 'Suhu' }, { nilai: 'tds', label: 'TDS' }, { nilai: 'pakan_6j', label: 'Pakan' }, { nilai: 'do', label: 'DO' }]} />
        </div>
        <GrafikGaris data={kurva} kunciX="nilai" seri={[{ kunci: 'risiko', label: 'Risiko', des: 2, area: true, tipe: 'linear' }]} domainY={[0, 1]} tinggi={200}
          formatX={(v) => angka(v, LABEL_FITUR[fiturKurva].langkah < 1 ? 1 : 0)}
          ambang={[{ y: A.RISIKO_LOCK, label: 'lockout', nada: 'cleaning' }, { y: A.RISIKO_KURANG, label: '50%', nada: 'aerasi' }]}
          penanda={Number.isFinite(xx[NAMA_FITUR.indexOf(fiturKurva)]) ? [{ x: xx[NAMA_FITUR.indexOf(fiturKurva)], label: 'kini', nada: 'teal' }] : []}
          judul="Kurva risiko" aksiTabel={false} />
      </div>
    </div>
  );
}

function StripPrakiraan({ cuaca }) {
  return (
    <div className="v-ai-strip" role="list" aria-label="Prakiraan 24 jam">
      {cuaca.prakiraan.map((p) => {
        const malam = (() => { const j = ((p.tAbs % 86400) + 86400) % 86400 / 3600; return j < 6 || j >= 18; })();
        return (
          <div key={p.jamKe} role="listitem" className="v-ai-strip-jam" data-kat={p.kategori} title={`${jamMenit(p.tAbs)} · ${labelCuaca(p.kategori)} · hujan ${persenDari(p.peluangHujan, 0)} · deras ${persenDari(p.peluangHujanDeras, 0)}`}>
            <span className="v-ai-strip-waktu">{jamMenit(p.tAbs)}</span>
            <Ikon nama={ikonCuaca(p.kategori, malam)} ukuran={18} />
            <span className="v-ai-strip-suhu">{angka(p.suhuUdara, 0)}°</span>
            <span className="v-ai-strip-pel"><span style={{ height: `${Math.round(100 * p.peluangHujan)}%` }} /><i style={{ height: `${Math.round(100 * p.peluangHujanDeras)}%` }} /></span>
            <span className="v-ai-strip-persen">{persenDari(p.peluangHujan, 0)}</span>
          </div>
        );
      })}
    </div>
  );
}

function KartuPeringatan({ cuaca }) {
  const p = cuaca.peringatan;
  if (!p) {
    return (
      <div className="v-ai-aman">
        <Ikon nama="perisai-cek" ukuran={22} />
        <div><strong>Tidak ada peringatan cuaca</strong><p>Peluang hujan deras ≤ 3 jam: {persenDari(cuaca.ringkasPrakiraan.peluangDeras3j, 0)} (ambang peringatan {persenDari(cuaca.opsi.ambangDeras, 0)}).</p></div>
      </div>
    );
  }
  const d = p.dampak || {};
  return (
    <div className="v-ai-peringatan">
      <div className="v-ai-peringatan-kepala">
        <Ikon nama="peringatan" ukuran={22} />
        <div>
          <strong>{p.judul || teksPeringatan(p)}</strong>
          <p>{p.ringkas}</p>
        </div>
        <Lencana nada="aerasi" solid kecil>{p.status === 'BERLANGSUNG' ? 'Berlangsung' : `±${angka(p.mulaiDalamJam, 1)} jam lagi`}</Lencana>
      </div>
      <div className="grid-4">
        <StatTile kecil label="Δ pH" nilai={d.dPh} des={2} />
        <StatTile kecil label="Δ suhu" nilai={d.dSuhu} des={1} satuan="°C" />
        <StatTile kecil label="Δ DO" nilai={d.dDo} des={1} satuan="mg/L" />
        <StatTile kecil label="Keyakinan" nilai={Number.isFinite(p.keyakinan) ? persenDari(p.keyakinan, 0) : '—'} />
      </div>
      {p.rekomendasi?.length > 0 && (
        <ul className="v-ai-rekom">{p.rekomendasi.map((r, i) => <li key={i}><Ikon nama="cek" ukuran={13} /> {r}</li>)}</ul>
      )}
    </div>
  );
}

export default function AiView({ sim, aksi, idKolam }) {
  const k = sim.kolam.find((x) => x.id === idKolam) || sim.kolam[0];
  const c = sim.cuaca;
  const ko = c.kondisi;
  const ak = c.akurasi;
  const mc = INFO_MODEL_CUACA.metrik || {};
  const malam = !ko.siang;
  return (
    <div className="halaman v-ai">
      <div className="v-ai-dua">
        <Kartu judul="Model risiko NH₃ (Edge AI)" sub="Gradient boosting 7 fitur sensor — inferensi lokal tiap 30 dtk" ikon="ai">
          <MetrikModel />
        </Kartu>
        <Kartu judul="Kondisi cuaca kini" sub={`${c.opsi.lokasi} · musim ${c.musim}`} ikon={ikonCuaca(ko.kategori, malam)}
          aksi={<Segmen ukuran="kecil" nilai={c.musim} onUbah={(m) => { c.aturMusim(m); aksi.segarkan(); }} ariaLabel="Musim" opsi={[{ nilai: 'hujan', label: 'Hujan' }, { nilai: 'kemarau', label: 'Kemarau' }]} />}>
          <div className="tumpuk">
            <div className="grid-3">
              <StatTile kecil label="Cuaca" nilai={labelCuaca(ko.kategori)} ikon={ikonCuaca(ko.kategori, malam)} />
              <StatTile kecil label="Suhu udara" nilai={ko.suhuUdara} des={1} satuan="°C" />
              <StatTile kecil label="Hujan" nilai={ko.hujanMmJam} des={1} satuan="mm/jam" />
              <StatTile kecil label="Tekanan" nilai={ko.tekananHpa} des={1} satuan="hPa" sub={`tren 3 jam ${ko.trenTekanan3j > 0 ? '+' : ''}${angka(ko.trenTekanan3j, 1)}`} />
              <StatTile kecil label="Kelembapan" nilai={ko.kelembapan} satuan="%" />
              <StatTile kecil label="Tutupan awan" nilai={persenDari(ko.awan, 0)} />
            </div>
            <KartuPeringatan cuaca={c} />
          </div>
        </Kartu>
      </div>

      <Kartu judul="Uji “bagaimana jika”" sub="Geser fitur dan lihat keputusan porsi pakan" ikon="target" aksi={<PemilihKolam sim={sim} idKolam={k.id} onPilih={aksi.pilihKolam} ukuran="kecil" ringkas />}>
        <BagaimanaJika key={k.id} sim={sim} k={k} />
      </Kartu>

      <Kartu judul="AI Prakiraan Cuaca — 24 jam ke depan" sub={`Diperbarui ${c.ringkasPrakiraan.tDiperbarui != null ? hariJam(c.ringkasPrakiraan.tDiperbarui) : '—'} · batang biru = peluang hujan, biru tua = deras`} ikon="cuaca">
        <StripPrakiraan cuaca={c} />
        <div className="spasi" />
        <GrafikGaris data={c.riwayat} jendelaDtk={2 * 86400} tinggi={180} judul="Riwayat cuaca 48 jam"
          seri={[{ kunci: 'hujanMmJam', label: 'Hujan', satuan: 'mm/jam', des: 1, area: true }, { kunci: 'suhuUdara', label: 'Suhu udara', satuan: '°C', des: 1 }]} />
      </Kartu>

      <div className="v-ai-dua">
        <Kartu judul="Akurasi prakiraan" sub="Evaluasi bergulir terhadap kejadian aktual di twin + validasi saat pelatihan" ikon="target">
          <div className="grid-3">
            <StatTile kecil label="Brier 1 jam" nilai={ak.brier} des={3} sub={ak.n ? `${ak.n} prakiraan` : 'mengumpulkan data'} />
            <StatTile kecil label="Skill vs klimatologi" nilai={ak.skill} des={2} />
            <StatTile kecil label="Hit rate" nilai={Number.isFinite(ak.hitRate) ? persenDari(ak.hitRate, 0) : '—'} />
            <StatTile kecil label="Peringatan terbit" nilai={ak.peringatan.dikeluarkan} sub={`${ak.peringatan.terbukti} terbukti · ${ak.peringatan.palsu} palsu`} />
            <StatTile kecil label="Lead time rata-rata" nilai={ak.peringatan.leadRataMnt} satuan="mnt" />
            <StatTile kecil label="Terlewat" nilai={ak.peringatan.terlewat} />
          </div>
          <p className="v-ai-catatan">
            Validasi pelatihan: AUC hujan 1 jam {angka(mc.hujan1j?.auc, 3)}, skill {angka(mc.hujan1j?.skill, 2)}; AUC hujan deras ≤ 3 jam {angka(mc.deras3j?.auc, 3)};
            peringatan POD {persenDari(mc.peringatan?.pod, 0)}, lead median {angka(mc.peringatan?.leadMedianMnt, 0)} mnt, FAR {persenDari(mc.peringatan?.far, 0)}.
            FAR sengaja dibiarkan tinggi: aerasi antisipatif yang tidak perlu jauh lebih murah daripada DO anjlok saat hujan.
          </p>
        </Kartu>
        <Kartu judul="Hemat biaya AI" ikon="uang" nada="normal">
          <div className="tumpuk">
            <div className="grid-2">
              <StatTile kecil label="Biaya API per prakiraan" nilai="Rp0" nada="normal" />
              <StatTile kecil label="Parameter model cuaca" nilai={INFO_MODEL_CUACA.jumlahParameter} />
            </div>
            <p className="v-ai-catatan">{INFO_MODEL_CUACA.biaya}. Model: {INFO_MODEL_CUACA.algoritma}. Fitur: barometer, kelembapan, suhu, angin, awan & klimatologi jam/musim dari sensor gateway — tanpa layanan cuaca berbayar.</p>
            <PanelSkenario sim={sim} aksi={aksi} kategori={['cuaca']} idKolam={k.id} judul="Skenario cuaca" kecil />
          </div>
        </Kartu>
      </div>
    </div>
  );
}
