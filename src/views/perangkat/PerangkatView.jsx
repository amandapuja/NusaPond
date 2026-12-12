// =============================================================
// PerangkatView.jsx — Tampilan #/perangkat "Perangkat & Skematik"
// Visualisasi 3D interaktif perangkat keras sesuai PRD KLIKSTART 4.0 (BOM 8.1 & 8.2 · §4 Gambar 2):
//   1. Node Kolam 3D (Kolam cekung + Aerator + Rak Sensor + Corong Limbah + X-Ray)
//   2. Skematik ESP32 (27 part BOM 8.2 dari firmware/node-esp32/diagram.json)
//   3. Master Gateway UNO Q 4GB (Dual-Brain + TFT 3,5–5" + 4 LED FR-15 + Cloud)
// Mendukung Mode Live Sinkron Simulator & Mode Bench / HIL Slider.
// =============================================================
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import KosongState from '../../ui/KosongState.jsx';
import PemilihKolam from '../../ui/PemilihKolam.jsx';
import Segmen from '../../ui/Segmen.jsx';
import { angka, ms } from '../../ui/format.js';
import { MALAM, PALET, STATUS } from '../../ui/warna.js';
import { NodeFirmware, WARNA_STATE } from '../../perangkat/firmware.js';
import { GRUP, INFO, OBJEK_ADEGAN } from '../../perangkat/komponen.js';
import { GRUP_GW, MODUL_GW } from '../../perangkat/gateway.js';
import { useTeksturTftGateway } from '../../perangkat/layar.js';
import SceneKolam, { KAMERA_KOLAM } from './schematics/SceneKolam.jsx';
import SceneSkematik, { KAMERA_SKEMATIK } from './schematics/SceneSkematik.jsx';
import SceneGateway, { KAMERA_GATEWAY } from './schematics/SceneGateway.jsx';
import { LapisanLabel, ProviderLabel, ProyektorLabel, useRegistrasiLabel } from './schematics/bagian3d.jsx';
import PanelPerangkat from './PanelPerangkat.jsx';
import './perangkat.css';

// Audio buzzer Web Audio API sesuai tone(PIN_BUZZER_ALARM, 1200, 300)
let _ctxAudio = null;
function bunyiBuzzer(aktif) {
  if (!aktif || typeof window === 'undefined') return;
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    if (!_ctxAudio) _ctxAudio = new Ctx();
    if (_ctxAudio.state === 'suspended') _ctxAudio.resume();
    const t0 = _ctxAudio.currentTime;
    const osc = _ctxAudio.createOscillator();
    const gain = _ctxAudio.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1200, t0);
    gain.gain.setValueAtTime(0.07, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.3);
    osc.connect(gain);
    gain.connect(_ctxAudio.destination);
    osc.start(t0);
    osc.stop(t0 + 0.31);
  } catch { /* audio diblokir browser */ }
}

function adaWebgl() {
  try {
    const c = document.createElement('canvas');
    return Boolean(window.WebGLRenderingContext && (c.getContext('webgl2') || c.getContext('webgl')));
  } catch {
    return false;
  }
}

function Penggerak({ fwRef, simRef, idKolamRef, kameraTujuan, onTickUi, onEvent }) {
  const { camera } = useThree();
  const ctrlRef = useRef();
  const tujuanPos = useRef(new THREE.Vector3());
  const tujuanTarget = useRef(new THREE.Vector3());
  const transisi = useRef(false);
  const jamUi = useRef(0);
  const sidikTerakhir = useRef('');
  const eventTerakhir = useRef(0);

  useEffect(() => {
    if (!kameraTujuan) return;
    tujuanPos.current.set(...kameraTujuan.pos);
    tujuanTarget.current.set(...kameraTujuan.target);
    transisi.current = true;
  }, [kameraTujuan]);

  useFrame((_, dt) => {
    const d = Math.min(0.05, dt);
    const fw = fwRef.current;
    if (fw.sumberMode === 'sim' && simRef.current) {
      fw.sinkronSim(simRef.current, idKolamRef.current);
    }
    fw.maju(d);

    if (fw.event && fw.event.id !== eventTerakhir.current) {
      eventTerakhir.current = fw.event.id;
      onEvent(fw.event);
    }

    jamUi.current += d;
    if (jamUi.current >= 0.18) {
      jamUi.current = 0;
      const sidik = `${fw.sumberMode}|${fw.loopKe}|${fw.state}|${fw.mpuHang ? 1 : 0}|${fw.terisolasi ? 1 : 0}|${fw.mosfet}|${fw.servoBuka}|${fw.buzzer}|${fw.limbah.pocL.toFixed(0)}|${fw.baca.ph.toFixed(2)}`;
      if (sidik !== sidikTerakhir.current) {
        sidikTerakhir.current = sidik;
        onTickUi();
      }
    }

    if (transisi.current && ctrlRef.current) {
      const f = 1 - Math.exp(-5.5 * d);
      camera.position.lerp(tujuanPos.current, f);
      ctrlRef.current.target.lerp(tujuanTarget.current, f);
      ctrlRef.current.update();
      if (
        camera.position.distanceTo(tujuanPos.current) < 0.025
        && ctrlRef.current.target.distanceTo(tujuanTarget.current) < 0.025
      ) {
        transisi.current = false;
      }
    }
  });

  return (
    <OrbitControls
      ref={ctrlRef}
      makeDefault
      enableDamping
      dampingFactor={0.055}
      rotateSpeed={0.78}
      zoomSpeed={0.85}
      panSpeed={0.8}
      maxPolarAngle={Math.PI / 2 - 0.04}
      minDistance={1.8}
      maxDistance={19}
      onStart={() => { transisi.current = false; }}
    />
  );
}

function IsiKanvas({
  fwRef, simRef, idKolamRef, labelReg, ruang, xray, label, dipilih, filterGrup,
  tampilDaya, tampilUart, kameraTujuan, onTickUi, onEvent, onFeed,
  onPilihObjekKolam, onPilihPart, onPilihGrup,
}) {
  const tftTex = useTeksturTftGateway(fwRef);
  const gelap = ruang !== 'kolam';
  return (
    <ProviderLabel reg={labelReg}>
      <color attach="background" args={[gelap ? MALAM[900] : '#EBF4EE']} />
      <ambientLight intensity={gelap ? 0.72 : 0.7} />
      <hemisphereLight args={[gelap ? '#D7F5F7' : '#F3FAE9', '#2E5A58', gelap ? 0.72 : 0.88]} />
      <directionalLight
        position={[6, 10, 7]}
        intensity={gelap ? 1.35 : 1.72}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-7}
        shadow-camera-right={7}
        shadow-camera-top={7}
        shadow-camera-bottom={-7}
        shadow-bias={-0.0005}
      />
      <directionalLight position={[-6, 5, -5]} intensity={0.45} color="#B5E9ED" />

      <Penggerak
        fwRef={fwRef}
        simRef={simRef}
        idKolamRef={idKolamRef}
        kameraTujuan={kameraTujuan}
        onTickUi={onTickUi}
        onEvent={onEvent}
      />
      <ProyektorLabel reg={labelReg} />

      {ruang === 'kolam' && (
        <SceneKolam
          fwRef={fwRef}
          xray={xray}
          label={label}
          onPilih={onPilihObjekKolam}
        />
      )}
      {ruang === 'skematik' && (
        <SceneSkematik
          fwRef={fwRef}
          dipilih={dipilih}
          filterGrup={filterGrup}
          tampilDaya={tampilDaya}
          label={label}
          onPilihPart={onPilihPart}
          onPilihGrup={onPilihGrup}
        />
      )}
      {ruang === 'gateway' && (
        <SceneGateway
          fwRef={fwRef}
          tftTex={tftTex}
          dipilih={dipilih}
          filterGrup={filterGrup}
          tampilUart={tampilUart}
          label={label}
          onPilihPart={onPilihPart}
          onPilihGrup={onPilihGrup}
          onFeed={onFeed}
        />
      )}
    </ProviderLabel>
  );
}

const PRESET_KAMERA_KOLAM = [
  { id: 'overview', label: 'Overview' },
  { id: 'box', label: 'Box Node' },
  { id: 'sensor', label: 'Rak Sensor' },
  { id: 'feeder', label: 'Feeder' },
  { id: 'limbah', label: 'Corong & POC' },
  { id: 'dosing', label: 'Dosing pH' },
];

export default function PerangkatView({ sim, tick, aksi, idKolam }) {
  const webgl = useMemo(adaWebgl, []);
  const labelReg = useRegistrasiLabel();
  const simRef = useRef(sim);
  simRef.current = sim;
  const idKolamRef = useRef(idKolam);
  idKolamRef.current = idKolam;

  const fwRef = useRef(null);
  if (!fwRef.current) {
    fwRef.current = new NodeFirmware(sim.cariKolam(idKolam)?.komoditasId);
    fwRef.current.sinkronSim(sim, idKolam);
    fwRef.current.maju(0.1);
  }
  const fw = fwRef.current;

  const [, setVersi] = useState(0);
  const segarkanLokal = useCallback(() => setVersi((v) => v + 1), []);

  const [ruang, setRuang] = useState(() => aksi.perangkatOpsi?.ruang || 'kolam');
  const [sumberMode, setSumberMode] = useState('sim');
  const [xray, setXray] = useState(() => Boolean(aksi.perangkatOpsi?.xray));
  const [label, setLabel] = useState(true);
  const [tampilDaya, setTampilDaya] = useState(true);
  const [tampilUart, setTampilUart] = useState(true);
  const [filterGrup, setFilterGrup] = useState(null);
  const [dipilih, setDipilih] = useState(null);
  const [tabNode, setTabNode] = useState('kontrol');
  const [tabGw, setTabGw] = useState('integrasi');
  const [suara, setSuara] = useState(true);
  const [kamera, setKamera] = useState(() => (aksi.perangkatOpsi?.ruang === 'gateway' ? KAMERA_GATEWAY.overview : aksi.perangkatOpsi?.ruang === 'skematik' ? KAMERA_SKEMATIK.overview : KAMERA_KOLAM.overview));
  const [aktifKam, setAktifKam] = useState('overview');
  const kameraTertunda = useRef(null);

  // Tanggapi permintaan sub-ruang / X-Ray dari tampilan lain atau chatbot
  useEffect(() => {
    const o = aksi.perangkatOpsi;
    if (!o) return;
    if (o.ruang && ['kolam', 'skematik', 'gateway'].includes(o.ruang)) setRuang(o.ruang);
    if (typeof o.xray === 'boolean') setXray(o.xray);
  }, [aksi.perangkatOpsi]);

  // Sinkronkan saat mode Live dan tick/idKolam berubah
  useEffect(() => {
    if (sumberMode === 'sim') {
      fw.sinkronSim(sim, idKolam);
    }
  }, [sim, tick, idKolam, sumberMode, fw]);

  const petaKamera = useCallback((r) => (
    r === 'gateway' ? KAMERA_GATEWAY : r === 'skematik' ? KAMERA_SKEMATIK : KAMERA_KOLAM
  ), []);

  useEffect(() => {
    const id = kameraTertunda.current || 'overview';
    kameraTertunda.current = null;
    const peta = petaKamera(ruang);
    setFilterGrup(null);
    setDipilih(null);
    setAktifKam(peta[id] ? id : 'overview');
    setKamera({ ...(peta[id] || peta.overview) });
  }, [ruang, petaKamera]);

  const tanganiEvent = useCallback((ev) => {
    if (ev.jenis === 'FEED_BLOCKED') bunyiBuzzer(suara);
    if (sumberMode === 'bench') {
      aksi.toast({
        level: ev.jenis === 'FEED_OK' ? 'aman' : 'peringatan',
        judul: ev.jenis === 'FEED_OK' ? `Bench Manual Feed (${ev.portion}%)` : `Bench Interlock DITOLAK · ${ms(ev.latensiMs ?? 4.2)}`,
        isi: ev.jenis === 'FEED_OK' ? 'Servo MG996R membuka 90° sesuai porsi.' : `STM32 menahan servo 0° (${ev.state}), buzzer 1200 Hz aktif.`,
      });
    }
    segarkanLokal();
  }, [suara, sumberMode, aksi, segarkanLokal]);

  const tekanFeed = useCallback(() => {
    if (sumberMode === 'sim') {
      const r = sim.tekanPakanManual(idKolam, 'fisik');
      fw.catatHasilFeedSim(r);
      if (!r.diterima) bunyiBuzzer(suara);
      aksi.toast({
        level: r.diterima ? 'aman' : 'peringatan',
        judul: r.diterima ? `Tombol D4 K${idKolam}: DITERIMA (${angka(r.gram, 0)} g)` : `Tombol D4 K${idKolam}: DITOLAK · ${ms(r.latensiMs)}`,
        isi: r.alasan,
      });
      aksi.segarkan();
    } else {
      fw.tekanFeed();
      fw.jalankanLoop();
    }
    segarkanLokal();
  }, [sumberMode, sim, idKolam, fw, suara, aksi, segarkanLokal]);

  const fokusKamera = useCallback((id, targetRuang) => {
    const r = targetRuang || ruang;
    const peta = petaKamera(r);
    if (peta[id]) {
      setAktifKam(id);
      setKamera({ ...peta[id] });
    }
  }, [ruang, petaKamera]);

  const lompatKe = useCallback((targetRuang, targetKam) => {
    if (targetRuang === ruang) {
      fokusKamera(targetKam, targetRuang);
    } else {
      kameraTertunda.current = targetKam;
      setRuang(targetRuang);
    }
  }, [ruang, fokusKamera]);

  const pilihObjekKolam = useCallback((idObj) => {
    const obj = OBJEK_ADEGAN[idObj];
    if (!obj) { fokusKamera('overview', 'kolam'); return; }
    fokusKamera(obj.kamera, 'kolam');
    setDipilih(obj.ids[0]);
    setTabNode('komponen');
  }, [fokusKamera]);

  const pilihPart = useCallback((idPart) => {
    setDipilih(idPart);
    if (idPart) {
      if (ruang === 'gateway') setTabGw('modul');
      else setTabNode('komponen');
    }
  }, [ruang]);

  const pilihGrup = useCallback((idGrup) => {
    setFilterGrup(idGrup);
    const peta = petaKamera(ruang);
    if (idGrup && peta[idGrup]) fokusKamera(idGrup, ruang);
    else fokusKamera('overview', ruang);
  }, [ruang, petaKamera, fokusKamera]);

  const aturSumber = useCallback((m) => {
    setSumberMode(m);
    fw.aturSumberMode(m);
    if (m === 'sim') fw.sinkronSim(sim, idKolam);
    else fw.jalankanLoop();
    segarkanLokal();
  }, [fw, sim, idKolam, segarkanLokal]);

  const ubahSlider = useCallback((kunci, nilai) => {
    fw.input[kunci] = nilai;
    fw.jalankanLoop();
    segarkanLokal();
  }, [fw, segarkanLokal]);

  const terapkanPreset = useCallback((preset) => {
    Object.assign(fw.input, preset.v);
    fw.setTerisolasiBench(Boolean(preset.isolasi));
    fw.jalankanLoop();
    segarkanLokal();
  }, [fw, segarkanLokal]);

  const toggleMpuHang = useCallback(() => {
    if (sumberMode === 'sim') {
      if (sim.mpuOk) {
        const r = sim.skenario('mpuHang', idKolam);
        aksi.toast({ level: 'peringatan', judul: 'Simulasi MPU Hang aktif', isi: r.pesan });
      } else {
        sim.gateway.mpu.status = 'OK';
        sim.gateway.mpu.hangSampai = 0;
        sim.catat('aman', 'MPU Linux QRB2210 dipulihkan manual dari tampilan Perangkat & Skematik.', 'gateway');
        aksi.toast({ level: 'aman', judul: 'MPU Linux pulih', isi: 'Bridge RPC tersambung kembali.' });
      }
      aksi.segarkan();
    } else {
      fw.setMpuHang(!fw.mpuHang);
    }
    segarkanLokal();
  }, [sumberMode, sim, idKolam, fw, aksi, segarkanLokal]);

  const toggleInternet = useCallback((online) => {
    if (sumberMode === 'sim') {
      sim.aturInternet(online);
      aksi.segarkan();
    } else {
      fw.internetOnline = Boolean(online);
      fw.mbpsWan = online ? 18.4 : 0;
      fw.cloudAntrean = online ? 0 : fw.cloudAntrean + 12;
    }
    segarkanLokal();
  }, [sumberMode, sim, fw, aksi, segarkanLokal]);

  const warnaSt = WARNA_STATE[fw.state] || PALET.hijau;

  return (
    <div className="v-perangkat">
      <div className="v-perangkat-utama">
        {/* ===== Kiri: Panggung 3D Interaktif ===== */}
        <section className="v-perangkat-panggung" data-gelap={ruang !== 'kolam' ? 'true' : 'false'} aria-label="Adegan 3D perangkat dan skematik">
          {webgl ? (
            <Canvas
              shadows
              dpr={[1, 2]}
              gl={{ antialias: true, powerPreference: 'high-performance', toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.04 }}
              camera={{ position: [5.8, 4.3, 6.8], fov: 38, near: 0.1, far: 100 }}
              onPointerMissed={() => setDipilih(null)}
            >
              <Suspense fallback={null}>
                <IsiKanvas
                  fwRef={fwRef}
                  simRef={simRef}
                  idKolamRef={idKolamRef}
                  labelReg={labelReg}
                  ruang={ruang}
                  xray={xray}
                  label={label}
                  dipilih={dipilih}
                  filterGrup={filterGrup}
                  tampilDaya={tampilDaya}
                  tampilUart={tampilUart}
                  kameraTujuan={kamera}
                  onTickUi={segarkanLokal}
                  onEvent={tanganiEvent}
                  onFeed={tekanFeed}
                  onPilihObjekKolam={pilihObjekKolam}
                  onPilihPart={pilihPart}
                  onPilihGrup={pilihGrup}
                />
              </Suspense>
            </Canvas>
          ) : (
            <KosongState ikon="chip" judul="WebGL tidak tersedia" isi="Browser ini tidak mendukung WebGL. Panel kontrol, peta pin, dan kode firmware tetap dapat digunakan di sisi kanan." />
          )}
          {webgl && <LapisanLabel reg={labelReg} />}

          {/* Bilah kontrol panggung atas */}
          <div className="v-perangkat-toolbar">
            <Segmen
              ukuran="kecil"
              ariaLabel="Pilih ruang 3D perangkat"
              nilai={ruang}
              onUbah={setRuang}
              opsi={[
                { nilai: 'kolam', label: 'Node Kolam 3D' },
                { nilai: 'skematik', label: 'Skematik ESP32' },
                { nilai: 'gateway', label: 'Gateway UNO Q' },
              ]}
            />

            {sumberMode === 'sim' && sim.kolam.length > 1 && (
              <PemilihKolam sim={sim} idKolam={idKolam} onPilih={aksi.pilihKolam} ukuran="kecil" ringkas />
            )}

            <div className="v-perangkat-pil-grup">
              {ruang === 'kolam' && (
                <>
                  {PRESET_KAMERA_KOLAM.map((k) => (
                    <button key={k.id} type="button" className="v-perangkat-pil" data-aktif={aktifKam === k.id ? 'true' : 'false'} onClick={() => fokusKamera(k.id, 'kolam')}>
                      {k.label}
                    </button>
                  ))}
                  <button type="button" className="v-perangkat-pil aksen" data-aktif={xray ? 'true' : 'false'} onClick={() => setXray((v) => !v)}>
                    {xray ? '✓ X-Ray' : 'X-Ray'}
                  </button>
                </>
              )}

              {ruang === 'skematik' && (
                <>
                  <button type="button" className="v-perangkat-pil" data-aktif={!filterGrup ? 'true' : 'false'} onClick={() => pilihGrup(null)}>Semua (27)</button>
                  {GRUP.map((g) => (
                    <button key={g.id} type="button" className="v-perangkat-pil" data-aktif={filterGrup === g.id ? 'true' : 'false'} onClick={() => pilihGrup(filterGrup === g.id ? null : g.id)}>
                      <i style={{ background: g.warna }} />{g.judul.split(' ')[0]}
                    </button>
                  ))}
                  <button type="button" className="v-perangkat-pil" data-aktif={aktifKam === 'atas' ? 'true' : 'false'} onClick={() => fokusKamera(aktifKam === 'atas' ? 'overview' : 'atas', 'skematik')}>
                    {aktifKam === 'atas' ? 'Perspektif' : 'Atas'}
                  </button>
                </>
              )}

              {ruang === 'gateway' && (
                <>
                  <button type="button" className="v-perangkat-pil" data-aktif={!filterGrup && aktifKam === 'overview' ? 'true' : 'false'} onClick={() => pilihGrup(null)}>Overview</button>
                  {GRUP_GW.map((g) => (
                    <button key={g.id} type="button" className="v-perangkat-pil" data-aktif={filterGrup === g.id ? 'true' : 'false'} onClick={() => pilihGrup(filterGrup === g.id ? null : g.id)}>
                      <i style={{ background: g.warna }} />{g.judul.split(' ')[0]}
                    </button>
                  ))}
                  <button type="button" className="v-perangkat-pil" data-aktif={aktifKam === 'bridge' ? 'true' : 'false'} onClick={() => fokusKamera('bridge', 'gateway')}>Bridge RPC</button>
                </>
              )}

              <button type="button" className="v-perangkat-pil" data-aktif={label ? 'true' : 'false'} onClick={() => setLabel((v) => !v)}>
                {label ? 'Label: ON' : 'Label: OFF'}
              </button>
            </div>
          </div>

          {/* HUD Ringkas Bawah */}
          {ruang === 'gateway' ? (
            <div className="v-perangkat-hud">
              <div><span>FSM</span><strong style={{ color: warnaSt }}>{fw.state}</strong></div>
              <div><span>MPU QRB2210</span><strong style={{ color: fw.mpuHang ? STATUS.cleaning.solid : PALET.biru }}>{fw.mpuHang ? 'HANG!' : 'LINUX OK'}</strong></div>
              <div><span>STM32U585</span><strong style={{ color: fw.feedLocked || fw.mpuHang ? STATUS.cleaning.solid : PALET.hijau }}>{fw.mpuHang ? 'FAILSAFE' : fw.feedLocked ? 'LOCKED' : `SIAP ${fw.feedPortion}%`}</strong></div>
              <div><span>JARINGAN</span><strong>{fw.internetOnline ? `${angka(fw.mbpsWan, 1)} Mbps` : 'OFFLINE'}</strong></div>
              <div><span>MQTT / RPC</span><strong>{fw.mqttRx}↑ · {fw.rpcCount}×</strong></div>
            </div>
          ) : (
            <div className="v-perangkat-hud">
              <div><span>FSM</span><strong style={{ color: warnaSt }}>{fw.state}</strong></div>
              <div><span>pH</span><strong>{angka(fw.baca.ph, 2)}</strong></div>
              <div><span>TDS KOMP.</span><strong>{angka(fw.baca.tds, 0)} ppm</strong></div>
              <div><span>DO</span><strong>{fw.adaDo && fw.baca.doVal != null ? `${angka(fw.baca.doVal, 1)} mg/L` : 'Pra-hibah'}</strong></div>
              <div><span>SUHU</span><strong>{angka(fw.baca.temp, 1)} °C</strong></div>
              <div><span>INTERLOCK</span><strong style={{ color: fw.feedLocked ? STATUS.cleaning.solid : PALET.hijau }}>{fw.feedLocked ? 'LOCKED' : `SIAP ${fw.feedPortion}%`}</strong></div>
            </div>
          )}

          {/* Info cepat part terpilih di mode skematik/gateway */}
          {ruang !== 'kolam' && dipilih && (
            ruang === 'gateway' && MODUL_GW[dipilih] ? (
              <div className="v-perangkat-part-toast">
                <b>{MODUL_GW[dipilih].nama}</b> <code>{dipilih}</code>
                <span>{MODUL_GW[dipilih].nilai(fw)}</span>
              </div>
            ) : ruang === 'skematik' && INFO[dipilih] ? (
              <div className="v-perangkat-part-toast">
                <b>{INFO[dipilih].nama}</b> <code>{dipilih}</code>
                <span>{INFO[dipilih].nilai(fw)}</span>
              </div>
            ) : null
          )}
        </section>

        {/* ===== Kanan: Panel Kontrol ===== */}
        <PanelPerangkat
          sim={sim}
          fw={fw}
          ruang={ruang}
          sumberMode={sumberMode}
          onAturSumberMode={aturSumber}
          xray={xray}
          setXray={setXray}
          tampilDaya={tampilDaya}
          setTampilDaya={setTampilDaya}
          tampilUart={tampilUart}
          setTampilUart={setTampilUart}
          tabNode={tabNode}
          setTabNode={setTabNode}
          tabGw={tabGw}
          setTabGw={setTabGw}
          dipilih={dipilih}
          onPilihPart={pilihPart}
          onLompat={lompatKe}
          onFokusKameraGw={(cam) => fokusKamera(cam, 'gateway')}
          onSlider={ubahSlider}
          onPreset={terapkanPreset}
          onFeed={tekanFeed}
          onToggleFisika={() => { fw.fisika = !fw.fisika; segarkanLokal(); }}
          onToggleMpuHang={toggleMpuHang}
          onSetIntegrasiMode={(m) => { fw.setIntegrasiMode(m); if (m === 'uart') setTampilUart(true); segarkanLokal(); }}
          onToggleInternet={toggleInternet}
          onKosongkanPoc={() => { fw.kosongkanPoc(); segarkanLokal(); }}
          onReset={() => { fw.reset(); fw.aturSumberMode('bench'); fw.maju(0.1); segarkanLokal(); }}
          onSkipBooting={aksi.skipBooting}
          suara={suara}
          setSuara={setSuara}
          aksi={aksi}
        />
      </div>
    </div>
  );
}
