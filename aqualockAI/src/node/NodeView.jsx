// =============================================================
// NodeView.jsx — Aplikasi 3D interaktif React Three Fiber untuk
// AQUA-LOCK AI: menggabungkan Digital Twin Kolam 3D + Skematik
// Wokwi 3D + panel kontrol kanan yang dikelompokkan rapi.
// =============================================================
import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import { NodeFirmware, WARNA_STATE } from './firmware.js';
import { GRUP, INFO, OBJEK_ADEGAN } from './komponen.js';
import { useTeksturOled, useTeksturOledGateway } from './oled.js';
import SceneKolam, { KAMERA_KOLAM } from './SceneKolam.jsx';
import SceneSkematik, { KAMERA_SKEMATIK } from './SceneSkematik.jsx';
import SceneGateway, { KAMERA_GATEWAY } from './SceneGateway.jsx';
import { GRUP_GW, MODUL_GW } from './gatewayData.js';
import PanelNode from './PanelNode.jsx';

// Audio buzzer Web Audio API sesuai tone(PIN_BUZZER, 1200, 300)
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
    gain.gain.setValueAtTime(0.08, t0);
    gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.3);
    osc.connect(gain);
    gain.connect(_ctxAudio.destination);
    osc.start(t0);
    osc.stop(t0 + 0.31);
  } catch { /* audio diblokir browser */ }
}

// Penggerak loop firmware + animasi transisi kamera OrbitControls
function Penggerak({ fwRef, kameraTujuan, onSelesaiKamera, onTickUi, onEvent }) {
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
    fw.maju(d);

    if (fw.event && fw.event.id !== eventTerakhir.current) {
      eventTerakhir.current = fw.event.id;
      onEvent(fw.event);
    }

    // Perbarui React UI hanya ketika nilai benar-benar berubah (bebas stutter 60fps)
    jamUi.current += d;
    if (jamUi.current >= 0.16) {
      jamUi.current = 0;
      const sidik = `${fw.loopKe}|${fw.state}|${fw.komoditas.id}|${fw.booting ? Math.ceil(fw.booting.sisaDtk) : 0}|${fw.mpuHang ? 1 : 0}|${fw.integrasiMode}|${fw.mosfet}|${fw.servoBuka}|${fw.buzzer}|${fw.pocL.toFixed(0)}|${fw.baca.distCm.toFixed(1)}|${fw.baca.ph.toFixed(2)}`;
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
      if (camera.position.distanceTo(tujuanPos.current) < 0.025 &&
          ctrlRef.current.target.distanceTo(tujuanTarget.current) < 0.025) {
        transisi.current = false;
        onSelesaiKamera();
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
      maxDistance={18}
      onStart={() => { transisi.current = false; }}
    />
  );
}

function IsiKanvas({
  fwRef, mode, subSkematik, xray, label, dipilih, filterGrup, tampilDaya, tampilUart,
  kameraTujuan, onSelesaiKamera, onTickUi, onEvent, onFeed,
  onPilihObjekKolam, onPilihPart, onPilihGrup, versi,
}) {
  const oledTex = useTeksturOled(fwRef);
  const oledGwTex = useTeksturOledGateway(fwRef);
  return (
    <>
      <color attach="background" args={[mode === 'skematik' ? '#08131f' : '#e8f3f8']} />
      <ambientLight intensity={mode === 'skematik' ? 0.72 : 0.68} />
      <hemisphereLight args={[mode === 'skematik' ? '#d8f1f7' : '#f2faff', '#3d6b80', mode === 'skematik' ? 0.72 : 0.88]} />
      <directionalLight
        position={[6, 10, 7]}
        intensity={mode === 'skematik' ? 1.35 : 1.75}
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-7}
        shadow-camera-right={7}
        shadow-camera-top={7}
        shadow-camera-bottom={-7}
        shadow-bias={-0.0005}
      />
      <directionalLight position={[-6, 5, -5]} intensity={0.45} color="#bae6fd" />

      <Penggerak
        fwRef={fwRef}
        kameraTujuan={kameraTujuan}
        onSelesaiKamera={onSelesaiKamera}
        onTickUi={onTickUi}
        onEvent={onEvent}
      />

      {mode === 'kolam' ? (
        <SceneKolam
          fwRef={fwRef}
          xray={xray}
          label={label}
          oledTex={oledTex}
          onFeed={onFeed}
          onPilih={onPilihObjekKolam}
          versi={versi}
        />
      ) : subSkematik === 'gateway' ? (
        <SceneGateway
          fwRef={fwRef}
          oledGwTex={oledGwTex}
          dipilih={dipilih}
          filterGrup={filterGrup}
          tampilUart={tampilUart}
          label={label}
          onPilihPart={onPilihPart}
          onPilihGrup={onPilihGrup}
          onFeed={onFeed}
        />
      ) : (
        <SceneSkematik
          fwRef={fwRef}
          oledTex={oledTex}
          dipilih={dipilih}
          filterGrup={filterGrup}
          tampilDaya={tampilDaya}
          label={label}
          onPilihPart={onPilihPart}
          onPilihGrup={onPilihGrup}
          onFeed={onFeed}
        />
      )}
    </>
  );
}

const PRESET_KAMERA_KOLAM = [
  { id: 'overview', label: 'Overview' },
  { id: 'box', label: 'Box Panel' },
  { id: 'sensor', label: 'Rak Sensor' },
  { id: 'feeder', label: 'Feeder' },
  { id: 'poc', label: 'Pipa & POC' },
  { id: 'dosing', label: 'Dosing pH' },
];

export default function NodeView({ mode, onGantiMode, sembunyiLabel = false, apiRef, fwRef: fwRefProp, booting = null, onSkipBooting }) {
  const internalFwRef = useRef(null);
  const fwRef = fwRefProp || internalFwRef;
  if (!fwRef.current) {
    fwRef.current = new NodeFirmware();
    fwRef.current.maju(0.1);
  }
  const fw = fwRef.current;

  const [versi, setVersi] = useState(0);
  const segarkan = useCallback(() => setVersi((v) => v + 1), []);
  const [subSkematik, setSubSkematik] = useState('esp32'); // 'esp32' | 'gateway'
  const [xray, setXray] = useState(false);
  const [label, setLabel] = useState(true);
  const [tampilDaya, setTampilDaya] = useState(true);
  const [tampilUart, setTampilUart] = useState(true);
  const [filterGrup, setFilterGrup] = useState(null);
  const [dipilih, setDipilih] = useState(null);
  const [tab, setTab] = useState('kontrol');
  const [tabGw, setTabGw] = useState('integrasi');
  const [suara, setSuara] = useState(true);
  const [notif, setNotif] = useState(null);
  const [kamera, setKamera] = useState(() => (mode === 'skematik' ? KAMERA_SKEMATIK.overview : KAMERA_KOLAM.overview));
  const [aktifKam, setAktifKam] = useState('overview');

  const timerNotif = useRef(null);
  const kameraTertunda = useRef(null);

  const petaKameraAktif = useCallback((m, sub) => {
    if (m !== 'skematik') return KAMERA_KOLAM;
    return sub === 'gateway' ? KAMERA_GATEWAY : KAMERA_SKEMATIK;
  }, []);

  // Atur kamera otomatis saat berpindah mode Kolam 3D ↔ Skematik ESP32 ↔ Skematik UNO Q
  useEffect(() => {
    const id = kameraTertunda.current || 'overview';
    kameraTertunda.current = null;
    const peta = petaKameraAktif(mode, subSkematik);
    setFilterGrup(null);
    setDipilih(null);
    setAktifKam(peta[id] ? id : 'overview');
    setKamera({ ...(peta[id] || peta.overview) });
  }, [mode, subSkematik, petaKameraAktif]);

  useEffect(() => () => clearTimeout(timerNotif.current), []);

  const tanganiEvent = useCallback((ev) => {
    if (ev.jenis === 'FEED_BLOCKED') bunyiBuzzer(suara);
    setNotif(ev);
    clearTimeout(timerNotif.current);
    timerNotif.current = setTimeout(() => setNotif(null), 4200);
    segarkan();
  }, [suara, segarkan]);

  const tekanFeed = useCallback(() => {
    fwRef.current.tekanFeed();
    fwRef.current.jalankanLoop();
    segarkan();
  }, [segarkan]);

  const lompatKe = useCallback((targetMode, targetKam) => {
    if (targetMode === 'skematik') setSubSkematik('esp32');
    if (targetMode === mode && (targetMode !== 'skematik' || subSkematik === 'esp32')) {
      const peta = targetMode === 'skematik' ? KAMERA_SKEMATIK : KAMERA_KOLAM;
      if (peta[targetKam]) {
        setAktifKam(targetKam);
        setKamera({ ...peta[targetKam] });
      }
    } else {
      kameraTertunda.current = targetKam;
      onGantiMode(targetMode);
    }
  }, [mode, subSkematik, onGantiMode]);

  const ubahSlider = useCallback((kunci, nilai) => {
    fwRef.current.input[kunci] = nilai;
    fwRef.current.jalankanLoop();
    segarkan();
  }, [segarkan]);

  const terapkanPreset = useCallback((nilai) => {
    Object.assign(fwRef.current.input, nilai);
    fwRef.current.jalankanLoop();
    segarkan();
  }, [segarkan]);

  const fokusKamera = useCallback((id, targetMode, targetSub) => {
    const m = targetMode || mode;
    const sub = targetSub || subSkematik;
    const peta = petaKameraAktif(m, sub);
    if (peta[id]) {
      setAktifKam(id);
      setKamera({ ...peta[id] });
    }
  }, [mode, subSkematik, petaKameraAktif]);

  const pilihObjekKolam = useCallback((idObj) => {
    const obj = OBJEK_ADEGAN[idObj];
    if (!obj) {
      fokusKamera('overview', 'kolam');
      return;
    }
    fokusKamera(obj.kamera, 'kolam');
    setDipilih(obj.ids[0]);
    setTab('komponen');
  }, [fokusKamera]);

  const pilihPart = useCallback((idPart) => {
    setDipilih(idPart);
    if (idPart) {
      if (mode === 'skematik' && subSkematik === 'gateway') setTabGw('modul');
      else setTab('komponen');
    }
  }, [mode, subSkematik]);

  const pilihGrupSkematik = useCallback((idGrup) => {
    setFilterGrup(idGrup);
    const peta = petaKameraAktif('skematik', subSkematik);
    if (idGrup && peta[idGrup]) fokusKamera(idGrup, 'skematik', subSkematik);
    else fokusKamera('overview', 'skematik', subSkematik);
  }, [fokusKamera, subSkematik, petaKameraAktif]);

  const toggleMpuHang = useCallback(() => {
    fwRef.current.setMpuHang(!fwRef.current.mpuHang);
    segarkan();
  }, [segarkan]);

  const aturIntegrasiMode = useCallback((m) => {
    fwRef.current.setIntegrasiMode(m);
    if (m === 'uart') setTampilUart(true);
    segarkan();
  }, [segarkan]);

  // Ekspos API kontrol langsung agar Chatbot Si Aqua bisa menyetting node secara real-time
  useEffect(() => {
    if (!apiRef) return;
    const status = () => {
      const f = fwRef.current;
      return {
        state: f.state, ph: f.baca.ph, tds: f.baca.tds, tdsRaw: f.baca.tdsRaw,
        temp: f.baca.temp, distCm: f.baca.distCm, levelCm: f.levelCm,
        feedLocked: f.feedLocked, feedPortion: f.feedPortion, pocL: f.pocL,
        drain: f.out.drain, inlet: f.out.inlet, up: f.out.up, down: f.out.down, fisika: f.fisika,
        mpuHang: f.mpuHang, integrasiMode: f.integrasiMode,
      };
    };
    apiRef.current = {
      status,
      setParam: (kunci, val) => { ubahSlider(kunci, val); return status(); },
      terapkanPreset: (obj) => { terapkanPreset(obj); return status(); },
      tekanFeed: () => { tekanFeed(); return fwRef.current.event; },
      kosongkanPoc: () => { fwRef.current.kosongkanPoc(); segarkan(); },
      setFisika: (val) => { fwRef.current.fisika = Boolean(val); segarkan(); },
      setXray: (val) => setXray(Boolean(val)),
      setSubSkematik: (sub) => setSubSkematik(sub === 'gateway' ? 'gateway' : 'esp32'),
      setMpuHang: (val) => { fwRef.current.setMpuHang(Boolean(val)); segarkan(); },
      setIntegrasiMode: (m) => aturIntegrasiMode(m),
      reset: () => { fwRef.current.reset(); fwRef.current.maju(0.1); setNotif(null); segarkan(); },
    };
    return () => { apiRef.current = null; };
  }, [apiRef, ubahSlider, terapkanPreset, tekanFeed, aturIntegrasiMode, segarkan]);

  const warnaState = WARNA_STATE[fw.state];
  const labelEfektif = label && !sembunyiLabel;

  return (
    <div className="utama nd-utama">
      {/* ===== Kiri: Adegan 3D Interaktif React Three Fiber ===== */}
      <section className={`panggung nd-panggung ${mode === 'skematik' ? 'gelap' : ''}`} aria-label={mode === 'kolam' ? 'Digital Twin 3D Kolam' : 'Skematik 3D Wokwi ESP32'}>
        <Canvas
          shadows
          dpr={[1, 2]}
          gl={{ antialias: true, powerPreference: 'high-performance', toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.04 }}
          camera={{ position: [5.4, 4.1, 6.6], fov: 38, near: 0.1, far: 100 }}
          onPointerMissed={() => setDipilih(null)}
        >
          <Suspense fallback={null}>
            <IsiKanvas
              fwRef={fwRef}
              mode={mode}
              subSkematik={subSkematik}
              xray={xray}
              label={labelEfektif}
              dipilih={dipilih}
              filterGrup={filterGrup}
              tampilDaya={tampilDaya}
              tampilUart={tampilUart}
              kameraTujuan={kamera}
              onSelesaiKamera={() => {}}
              onTickUi={segarkan}
              onEvent={tanganiEvent}
              onFeed={tekanFeed}
              onPilihObjekKolam={pilihObjekKolam}
              onPilihPart={pilihPart}
              onPilihGrup={pilihGrupSkematik}
              versi={versi}
            />
          </Suspense>
        </Canvas>

        {/* Bilah atas panggung: Pengalih mode + kontrol kamera/filter */}
        <div className="nd-toolbar-atas">
          <div className="nd-segmen" role="group" aria-label="Mode tampilan 3D">
            <button type="button" className={mode === 'kolam' ? 'aktif' : ''} onClick={() => onGantiMode('kolam')}>
              Kolam 3D
            </button>
            <button type="button" className={mode === 'skematik' ? 'aktif' : ''} onClick={() => onGantiMode('skematik')}>
              Skematik 3D (Wokwi)
            </button>
          </div>

          {mode === 'kolam' ? (
            <div className="nd-toolbar-grup">
              {PRESET_KAMERA_KOLAM.map((k) => (
                <button
                  key={k.id}
                  type="button"
                  className={`nd-pil-btn ${aktifKam === k.id ? 'aktif' : ''}`}
                  onClick={() => fokusKamera(k.id, 'kolam')}
                >
                  {k.label}
                </button>
              ))}
              <button
                type="button"
                className={`nd-pil-btn aksen ${xray ? 'aktif' : ''}`}
                onClick={() => setXray((v) => !v)}
              >
                {xray ? '✓ X-Ray' : 'X-Ray'}
              </button>
            </div>
          ) : (
            <>
              {/* Pemilih 2 Bagian Skematik Wokwi */}
              <div className="nd-segmen gw-sub-segmen" role="tablist" aria-label="2 Bagian Skematik 3D">
                <button
                  type="button"
                  role="tab"
                  aria-selected={subSkematik === 'esp32'}
                  className={subSkematik === 'esp32' ? 'aktif' : ''}
                  onClick={() => setSubSkematik('esp32')}
                >
                  1. Node ESP32 (25 Part)
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={subSkematik === 'gateway'}
                  className={subSkematik === 'gateway' ? 'aktif' : ''}
                  onClick={() => setSubSkematik('gateway')}
                >
                  2. Integrasi UNO Q 4GB
                </button>
              </div>

              {subSkematik === 'esp32' ? (
                <div className="nd-toolbar-grup">
                  <button
                    type="button"
                    className={`nd-pil-btn ${!filterGrup ? 'aktif' : ''}`}
                    onClick={() => pilihGrupSkematik(null)}
                  >
                    Semua (25)
                  </button>
                  {GRUP.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      className={`nd-pil-btn ${filterGrup === g.id ? 'aktif' : ''}`}
                      onClick={() => pilihGrupSkematik(filterGrup === g.id ? null : g.id)}
                    >
                      <i className="nd-dot-kecil" style={{ background: g.warna }} />{g.judul.split(' ')[0]}
                    </button>
                  ))}
                  <button
                    type="button"
                    className={`nd-pil-btn ${aktifKam === 'atas' ? 'aktif' : ''}`}
                    onClick={() => fokusKamera(aktifKam === 'atas' ? 'overview' : 'atas', 'skematik', 'esp32')}
                  >
                    {aktifKam === 'atas' ? 'Perspektif' : 'Tampak Atas'}
                  </button>
                </div>
              ) : (
                <div className="nd-toolbar-grup">
                  <button
                    type="button"
                    className={`nd-pil-btn ${!filterGrup && aktifKam === 'overview' ? 'aktif' : ''}`}
                    onClick={() => pilihGrupSkematik(null)}
                  >
                    Overview
                  </button>
                  {GRUP_GW.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      className={`nd-pil-btn ${filterGrup === g.id ? 'aktif' : ''}`}
                      onClick={() => pilihGrupSkematik(filterGrup === g.id ? null : g.id)}
                    >
                      <i className="nd-dot-kecil" style={{ background: g.warna }} />{g.judul.split(' ')[0]}
                    </button>
                  ))}
                  <button
                    type="button"
                    className={`nd-pil-btn ${aktifKam === 'bridge' ? 'aktif' : ''}`}
                    onClick={() => fokusKamera('bridge', 'skematik', 'gateway')}
                  >
                    Bridge RPC
                  </button>
                  <button
                    type="button"
                    className={`nd-pil-btn ${aktifKam === 'atas' ? 'aktif' : ''}`}
                    onClick={() => fokusKamera(aktifKam === 'atas' ? 'overview' : 'atas', 'skematik', 'gateway')}
                  >
                    {aktifKam === 'atas' ? 'Perspektif' : 'Atas'}
                  </button>
                </div>
              )}
            </>
          )}

          <button
            type="button"
            className={`nd-pil-btn ${label ? 'aktif' : ''}`}
            onClick={() => setLabel((v) => !v)}
          >
            {label ? 'Label: ON' : 'Label: OFF'}
          </button>
        </div>

        {/* Kartu KPI ringkas di sudut kiri bawah (terkelompok rapi) */}
        {mode === 'skematik' && subSkematik === 'gateway' ? (
          <div className="nd-hud-bawah">
            <div className="nd-hud-item">
              <span>STATE FSM</span>
              <strong style={{ color: warnaState }}>{fw.state}</strong>
            </div>
            <div className="nd-hud-item">
              <span>MPU QRB2210</span>
              <strong style={{ color: fw.mpuHang ? '#EF4444' : '#38BDF8' }}>{fw.mpuHang ? 'HANG!' : 'LINUX OK'}</strong>
            </div>
            <div className="nd-hud-item">
              <span>STM32U585</span>
              <strong style={{ color: fw.feedLocked || fw.mpuHang ? '#EF4444' : '#10B981' }}>
                {fw.mpuHang ? 'FAILSAFE' : fw.feedLocked ? 'LOCKED' : `READY ${fw.feedPortion}%`}
              </strong>
            </div>
            <div className="nd-hud-item">
              <span>JALUR LINK</span>
              <strong>{fw.integrasiMode === 'uart' ? 'UART 3.3V' : 'WI-FI MQTT'}</strong>
            </div>
            <div className="nd-hud-item">
              <span>MQTT PKT</span>
              <strong>{fw.mqttRx}↑ / {fw.mqttTx}↓</strong>
            </div>
            <div className="nd-hud-item">
              <span>BRIDGE RPC</span>
              <strong>{fw.rpcCount}×</strong>
            </div>
          </div>
        ) : (
          <div className="nd-hud-bawah">
            <div className="nd-hud-item">
              <span>STATE FSM</span>
              <strong style={{ color: warnaState }}>{fw.state}</strong>
            </div>
            <div className="nd-hud-item">
              <span>pH AIR</span>
              <strong>{fw.baca.ph.toFixed(2)}</strong>
            </div>
            <div className="nd-hud-item">
              <span>TDS KOMP.</span>
              <strong>{fw.baca.tds.toFixed(0)} ppm</strong>
            </div>
            <div className="nd-hud-item">
              <span>SUHU</span>
              <strong>{fw.baca.temp.toFixed(1)} °C</strong>
            </div>
            <div className="nd-hud-item">
              <span>LEVEL AIR</span>
              <strong>{fw.levelCm.toFixed(0)} cm</strong>
            </div>
            <div className="nd-hud-item">
              <span>SAFETY LOCK</span>
              <strong style={{ color: fw.feedLocked ? '#EF4444' : '#10B981' }}>
                {fw.feedLocked ? 'LOCKED' : `READY ${fw.feedPortion}%`}
              </strong>
            </div>
          </div>
        )}

        {/* Notifikasi Toast Safety Interlock / Feed OK */}
        {notif && (
          <div className={`nd-toast ${notif.jenis === 'FEED_BLOCKED' ? 'blok' : 'ok'}`} role="alert">
            <div className="nd-toast-ikon">
              {notif.jenis === 'FEED_BLOCKED' ? '🔒' : '✓'}
            </div>
            <div>
              <strong>
                {notif.jenis === 'FEED_BLOCKED'
                  ? notif.state === 'BOOTING'
                    ? 'BOOTING PATOKAN BARU — Pakan Ditahan'
                    : notif.state === 'MPU_HANG'
                      ? 'FAILSAFE STM32U585 AKTIF — Pakan Ditolak Saat MPU Hang'
                      : `SAFETY INTERLOCK AKTIF — Pakan Ditolak (${notif.state})`
                  : `Pakan Diberikan — Servo 90° (Porsi ${notif.portion}%)`}
              </strong>
              <p>
                {notif.jenis === 'FEED_BLOCKED'
                  ? notif.state === 'BOOTING'
                    ? 'Eksekusi pakan ditahan selama proses booting 30 detik. Tunggu hingga selesai atau tekan tombol Skip Booting.'
                    : notif.state === 'MPU_HANG'
                      ? 'Meski Debian Linux di Qualcomm QRB2210 sedang reboot, MCU STM32U585 tetap memegang feed_lock secara independen, membunyikan buzzer D5 (1200 Hz), dan menahan servo 0° (< 200 ms).'
                      : `Servo dikunci di 0°, LED LOCK menyala, dan buzzer berbunyi 1200 Hz (300 ms) untuk mencegah overfeeding & penumpukan amonia di dasar kolam ${fw.komoditas.nama.toLowerCase()}.`
                  : `Katup corong pakan terbuka selama ${notif.portion === 100 ? '1,2 detik' : '0,6 detik'} lalu kembali ke 0°.`}
              </p>
              <code>
                {notif.jenis === 'FEED_BLOCKED'
                  ? `{"event":"FEED_BLOCKED","state":"${notif.state}"}`
                  : `{"event":"FEED_OK","portion":${notif.portion}}`}
              </code>
            </div>
            <button type="button" className="nd-toast-tutup" onClick={() => setNotif(null)} aria-label="Tutup notifikasi">✕</button>
          </div>
        )}

        {/* Info cepat komponen terpilih di skematik */}
        {mode === 'skematik' && dipilih && !notif && (
          subSkematik === 'gateway' && MODUL_GW[dipilih] ? (
            <div className="nd-part-toast">
              <b>{MODUL_GW[dipilih].nama}</b> <code>{dipilih}</code>
              <span>{MODUL_GW[dipilih].nilai(fw)}</span>
            </div>
          ) : subSkematik === 'esp32' && INFO[dipilih] ? (
            <div className="nd-part-toast">
              <b>{INFO[dipilih].nama}</b> <code>{dipilih}</code>
              <span>{INFO[dipilih].nilai(fw)}</span>
            </div>
          ) : null
        )}
      </section>

      {/* ===== Kanan: Panel Kontrol Terkelompok ===== */}
      <PanelNode
        fw={fw}
        mode={mode}
        subSkematik={subSkematik}
        setSubSkematik={setSubSkematik}
        xray={xray}
        setXray={setXray}
        tampilDaya={tampilDaya}
        setTampilDaya={setTampilDaya}
        tampilUart={tampilUart}
        setTampilUart={setTampilUart}
        tab={tab}
        setTab={setTab}
        tabGw={tabGw}
        setTabGw={setTabGw}
        dipilih={dipilih}
        onPilihPart={pilihPart}
        onLompat={lompatKe}
        onFokusKameraGw={(cam) => fokusKamera(cam, 'skematik', 'gateway')}
        onSlider={ubahSlider}
        onPreset={terapkanPreset}
        onFeed={tekanFeed}
        onToggleFisika={() => { fw.fisika = !fw.fisika; segarkan(); }}
        onToggleMpuHang={toggleMpuHang}
        onSetIntegrasiMode={aturIntegrasiMode}
        onKosongkanPoc={() => { fw.kosongkanPoc(); segarkan(); }}
        onReset={() => { fw.reset(); fw.maju(0.1); setNotif(null); segarkan(); }}
        suara={suara}
        setSuara={setSuara}
        booting={booting}
        onSkipBooting={onSkipBooting}
      />
    </div>
  );
}
