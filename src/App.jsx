// =============================================================
// App.jsx — Shell aplikasi (SPEC §6): simulator, loop waktu, routing hash,
// objek `aksi` untuk tampilan, notifikasi → toast, chatbot & Demo Juri.
// =============================================================
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Simulator } from './sim/engine.js';
import { KECEPATAN_DEFAULT, SKALA_DEFAULT, KONFIGURASI_DEFAULT } from './sim/konstanta.js';
import { TAMPILAN, ID_TAMPILAN } from './views/index.js';
import Header, { labelKecepatan } from './ui/shell/Header.jsx';
import Sidebar from './ui/shell/Sidebar.jsx';
import TumpukanToast, { useAntrianToast } from './ui/shell/Toast.jsx';
import { infoHeader, statusNavigasi, tampilanNotif } from './ui/shell/status.js';
import BatasGalat from './ui/BatasGalat.jsx';
import LaciNotifikasi from './views/notifikasi/LaciNotifikasi.jsx';
import Chatbot from './chat/Chatbot.jsx';
import { LANGKAH_DEMO } from './chat/demo.js';

const SEED_AWAL = 20261211;
const ID_SAH = new Set(ID_TAMPILAN);
const dariHash = () => {
  const id = (window.location.hash || '').replace(/^#\/?/, '').split(/[/?]/)[0];
  return ID_SAH.has(id) ? id : 'twin';
};
const buatSim = (seed, skala, konfigurasi) => new Simulator({ seed, skala, konfigurasi });

export default function App() {
  const [opsi, setOpsi] = useState({ seed: SEED_AWAL, skala: SKALA_DEFAULT, konfigurasi: KONFIGURASI_DEFAULT });
  const simRef = useRef(null);
  if (!simRef.current) simRef.current = buatSim(opsi.seed, opsi.skala, opsi.konfigurasi);
  const sim = simRef.current;

  const [tick, setTick] = useState(0);
  const [kecepatan, setKecepatan] = useState(KECEPATAN_DEFAULT);
  const [jalan, setJalan] = useState(true);
  const [tampilan, setTampilan] = useState(dariHash);
  const [idKolam, setIdKolam] = useState(1);
  const [laci, setLaci] = useState(false);
  const [chat, setChat] = useState({ buka: false, teks: null, n: 0 });
  const [ciut, setCiut] = useState(false);
  const [timelapse, setTimelapse] = useState(null);
  const [demo, setDemo] = useState(null); // {i, mulai}
  const [narasi, setNarasi] = useState([]);
  const toast = useAntrianToast();

  const ref = useRef({});
  ref.current = { kecepatan, jalan, timelapse, toast };

  // ---------- Loop waktu ----------
  useEffect(() => {
    let terakhir = performance.now();
    let terakhirRender = 0;
    const id = setInterval(() => {
      const s = simRef.current;
      const kini = performance.now();
      const dtNyata = Math.min(0.25, (kini - terakhir) / 1000);
      terakhir = kini;
      const r = ref.current;
      if (r.jalan && s) {
        const tl = r.timelapse;
        const v = tl ? tl.kecepatan : r.kecepatan;
        let maju = dtNyata * v;
        if (tl) maju = Math.min(maju, Math.max(0, tl.selesaiT - s.t));
        try { if (maju > 0) s.maju(maju); } catch (e) { console.error('Simulasi galat:', e); }
        if (tl && s.t >= tl.selesaiT - 1e-6) {
          setTimelapse(null);
          r.toast.tambah({ level: 'aman', judul: 'Timelapse selesai', isi: `${tl.jam >= 48 ? `${tl.jam / 24} hari` : `${tl.jam} jam`} simulasi dilewati — kecepatan kembali ${labelKecepatan(r.kecepatan)}.` });
        }
        const saran = s.saranKecepatan;
        if (saran) {
          s.saranKecepatan = null;
          if (!tl && s.opsiSistem.autoLambat && r.kecepatan > saran.nilai) {
            setKecepatan(saran.nilai);
            r.toast.tambah({ level: 'info', ikon: 'kecepatan', judul: `Kecepatan diturunkan ke ${labelKecepatan(saran.nilai)}`, isi: saran.alasan || 'Agar kejadian penting terlihat jelas.' });
          }
        }
      }
      if (kini - terakhirRender >= 250) { terakhirRender = kini; setTick((x) => x + 1); }
    }, 100);
    return () => clearInterval(id);
  }, []);

  // ---------- Notifikasi penting → toast ----------
  useEffect(() => {
    const lepas = sim.notif.dengarkan?.((n) => {
      if (n.level !== 'kritis' && n.level !== 'peringatan') return;
      ref.current.toast.tambah({ level: n.level, judul: n.judul, isi: n.isi, tampilan: tampilanNotif(n, ID_SAH), notifId: n.id });
    });
    return () => { if (typeof lepas === 'function') lepas(); };
  }, [sim]);

  // ---------- Routing hash ----------
  useEffect(() => {
    const f = () => setTampilan(dariHash());
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);

  const segarkan = useCallback(() => setTick((x) => x + 1), []);
  const navigasi = useCallback((id) => {
    if (!ID_SAH.has(id)) return;
    if (window.location.hash !== `#/${id}`) window.location.hash = `#/${id}`;
    setTampilan(id);
    setLaci(false);
  }, []);

  const bangunUlang = useCallback((o) => {
    simRef.current = buatSim(o.seed, o.skala, o.konfigurasi);
    setOpsi(o);
    setTimelapse(null);
    setIdKolam(1);
    toast.bersihkan();
    segarkan();
  }, [segarkan, toast]);

  const aksi = useMemo(() => ({
    navigasi,
    pilihKolam: (id) => setIdKolam(Number(id) || 1),
    aturKecepatan: (v) => { setKecepatan(v); setTimelapse(null); },
    jeda: () => setJalan(false),
    lanjut: () => setJalan(true),
    segarkan,
    bukaNotifikasi: () => setLaci(true),
    tutupNotifikasi: () => setLaci(false),
    bukaChat: (teks = null) => setChat((c) => ({ buka: true, teks, n: c.n + 1 })),
    tutupChat: () => setChat((c) => ({ ...c, buka: false })),
    reset: () => bangunUlang({ ...opsi, seed: opsi.seed + 1 }),
    aturSkala: (skala) => bangunUlang({ ...opsi, skala }),
    aturKonfigurasi: (konfigurasi) => bangunUlang({ ...opsi, konfigurasi }),
    timelapse: (jam) => {
      const s = simRef.current;
      setTimelapse({ jam, mulaiT: s.t, selesaiT: s.t + jam * 3600, kecepatan: jam >= 48 ? 36000 : 7200 });
      setJalan(true);
    },
    batalTimelapse: () => setTimelapse(null),
    toast: (t) => toast.tambah(t),
    jalankanDemo: () => { setDemo({ i: 0, mulai: performance.now() }); setNarasi([]); setChat((c) => ({ ...c, buka: true })); },
    hentikanDemo: () => setDemo(null),
    kecepatan,
    jalan,
    tampilan,
  }), [navigasi, segarkan, bangunUlang, opsi, kecepatan, jalan, tampilan, toast]);

  // ---------- Demo Juri: langkah berwaktu (detik nyata) ----------
  useEffect(() => {
    if (!demo) return undefined;
    const langkah = LANGKAH_DEMO[demo.i];
    if (!langkah) {
      setDemo(null);
      toast.tambah({ level: 'aman', judul: 'Demo Juri selesai', isi: 'Kelima pilar sudah didemokan. Silakan jelajahi tiap tampilan atau tanya asisten.' });
      return undefined;
    }
    try {
      langkah.jalankan({ sim: simRef.current, aksi, setKecepatan });
    } catch (e) { console.error('Langkah demo gagal:', e); }
    setNarasi((n) => [...n, { id: demo.i, pilar: langkah.pilar, judul: langkah.judul, teks: langkah.narasi }]);
    const id = setTimeout(() => setDemo((d) => (d ? { ...d, i: d.i + 1 } : d)), langkah.dtk * 1000);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [demo?.i, demo?.mulai]);

  // ---------- Pintasan keyboard ----------
  useEffect(() => {
    const f = (e) => {
      const tag = (e.target?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) return;
      if (e.code === 'Space') { e.preventDefault(); setJalan((j) => !j); }
      if (e.key === 'Escape') { setLaci(false); }
    };
    window.addEventListener('keydown', f);
    return () => window.removeEventListener('keydown', f);
  }, []);

  const def = TAMPILAN.find((t) => t.id === tampilan) || TAMPILAN[0];
  const Komponen = def.Komponen;
  const info = infoHeader(sim);
  const status = statusNavigasi(sim);
  const belum = sim.notif.belumDibaca;
  const adaKritis = sim.notif.daftar.some((n) => !n.dibaca && n.level === 'kritis');

  return (
    <div className="app" data-ciut={ciut ? 'true' : 'false'}>
      <Sidebar
        daftar={TAMPILAN}
        tampilan={tampilan}
        status={status}
        ciut={ciut}
        onCiut={() => setCiut((c) => !c)}
        onNavigasi={navigasi}
        infoSim={{ skala: sim.skala, konfigurasi: sim.konfigurasi, seed: opsi.seed, versi: sim.versi }}
      />
      <div className="app-utama">
        <Header
          tampilan={def}
          info={info}
          kecepatan={kecepatan}
          jalan={jalan}
          timelapse={timelapse}
          demo={Boolean(demo)}
          belumDibaca={belum}
          adaKritis={adaKritis}
          tSim={sim.t}
          aksi={aksi}
          opsiSim={{ skala: opsi.skala, konfigurasi: opsi.konfigurasi, seed: opsi.seed }}
          autoLambat={sim.opsiSistem.autoLambat}
          onAturAutoLambat={(v) => { sim.opsiSistem.autoLambat = v; segarkan(); }}
        />
        <main className="app-konten" id="konten">
          <BatasGalat nama={def.label} kunciReset={`${tampilan}-${opsi.seed}-${opsi.skala}-${opsi.konfigurasi}`} onKembali={() => navigasi("twin")}>
            <Komponen sim={sim} tick={tick} aksi={aksi} idKolam={Math.min(idKolam, sim.kolam.length)} />
          </BatasGalat>
        </main>
      </div>
      <LaciNotifikasi terbuka={laci} sim={sim} tick={tick} aksi={aksi} />
      <Chatbot
        sim={sim}
        tick={tick}
        aksi={aksi}
        buka={chat.buka}
        teksAwal={chat.teks}
        nAwal={chat.n}
        narasi={narasi}
        demo={demo ? { i: demo.i, total: LANGKAH_DEMO.length } : null}
        onBuka={() => setChat((c) => ({ ...c, buka: true }))}
        onTutup={() => setChat((c) => ({ ...c, buka: false }))}
        idKolam={idKolam}
      />
      <TumpukanToast
        daftar={toast.daftar}
        onTutup={toast.tutup}
        onKlik={(t) => { if (t.notifId) sim.notif.tandaiDibaca(t.notifId); if (t.tampilan) navigasi(t.tampilan); toast.tutup(t.id); }}
      />
    </div>
  );
}
