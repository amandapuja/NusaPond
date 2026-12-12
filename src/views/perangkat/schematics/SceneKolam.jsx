// =============================================================
// SceneKolam.jsx — Digital Twin 3D 1 Kolam + Node ESP32 (PRD BOM 8.2):
// - Kolam terpal cekung + batu aerator & arus melingkar (FR-06)
// - Box Junction Node ESP32 IP65 (ESP32 + ADS1115 16-bit + 5× Relay + LED Failsafe)
//   tanpa OLED/tombol/buzzer (berada di Master Gateway BOM 8.1)
// - Rak Probe Sensor: pH, TDS+MOSFET, Suhu DS18B20, DO (pasca-hibah), JSN-SR04T
// - Auto-Feeder MG996R + pelet + ikon gembok
// - Bottom Drain → Motorized Ball Valve → Unit Corong Pemisah Limbah
//   (saringan stainless, stirrer, waterflow) → Tangki POC B2B & Wadah Pupuk Padat
// - Mode X-Ray Wiring ESP32 (13 GPIO + I²C ADS1115)
// =============================================================
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { GEOM, WARNA_STATE } from '../../../perangkat/firmware.js';
import { PALET, RAMP, STATUS } from '../../../ui/warna.js';
import { Aliran, Kabel, Label, Pipa, V, busur, dunia, garis, kursor } from './bagian3d.jsx';

const R = 1.55;
const DINDING = 1.05;
const AIR_JERNIH = new THREE.Color(PALET.teal);
const AIR_KERUH = new THREE.Color('#7a5a2c');
const _c = new THREE.Color();

// Penempatan objek di sekitar kolam cekung
const BOX = { pos: [-2.18, 0, 1.55], rot: 0.8 };
const RAK_T = (140 * Math.PI) / 180;
const RAK = { pos: [R * Math.cos(RAK_T), 0, R * Math.sin(RAK_T)], rot: Math.PI - RAK_T };
const FEED_T = (70 * Math.PI) / 180;
const FEEDER = { pos: [R * Math.cos(FEED_T), 0, R * Math.sin(FEED_T)], rot: Math.PI - FEED_T };
const AERATOR_PUMP = [-2.05, 0, 0.28];
const CORONG = [2.42, 0, -1.15];
const IBC = [3.75, 0, -1.45];
const WADAH_PADAT = [2.42, 0, -2.18];
const POMPA_DRAIN = [1.82, 0, -0.82];
const POMPA_INLET = [-2.2, 0, -1.2];
const TANDON = [-3.45, 0, -1.4];
const DOSING = { meja: [2.4, 0, 0.72], up: [2.32, 0, 0.54], down: [2.32, 0, 0.92] };

const levelM = (fw) => Math.max(0.05, (fw.levelCm / 120) * (DINDING - 0.08));
const smooth = (x, a, b) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// ---------------------------------------------------------------
function Tanah() {
  return (
    <group>
      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <circleGeometry args={[17, 64]} />
        <meshStandardMaterial color="#E9F2EB" roughness={0.95} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={0.002} receiveShadow>
        <ringGeometry args={[R + 0.06, R + 0.95, 64]} />
        <meshStandardMaterial color="#D5E6DC" roughness={0.95} />
      </mesh>
    </group>
  );
}

// ---------------------------------------------------------------
// Kolam Terpal Cekung + Batu Aerator + Gelembung Oksigen + Udang
function Kolam({ fwRef, xray, onPilih }) {
  const air = useRef();
  const permukaan = useRef();
  const cincin = useRef();
  const pusaran = useRef();
  const udang = useRef([]);
  const gelembung = useRef();

  const geoPermukaan = useMemo(() => new THREE.RingGeometry(0.005, R - 0.02, 72, 10), []);
  useEffect(() => () => geoPermukaan.dispose(), [geoPermukaan]);
  const dasar = useMemo(() => Float32Array.from(geoPermukaan.attributes.position.array), [geoPermukaan]);
  const dataUdang = useMemo(() => Array.from({ length: 10 }, (_, i) => ({
    r: 0.34 + (((i * 37) % 10) / 10) * 0.88,
    f: i * 0.65,
    w: 0.22 + (((i * 13) % 7) / 20),
    d: 0.16 + (((i * 29) % 10) / 20),
    arah: i % 3 === 0 ? -1 : 1,
  })), []);
  const tiang = useMemo(() => Array.from({ length: 16 }, (_, i) => (i / 16) * Math.PI * 2), []);

  // Partikel gelembung aerator (2 batu aerator menciptakan arus melingkar)
  const N_BUB = 36;
  const bubSeed = useMemo(() => Array.from({ length: N_BUB }, (_, i) => ({
    sisi: i % 2 === 0 ? 1 : -1,
    ox: ((i * 17) % 9 - 4) * 0.028,
    oz: ((i * 23) % 9 - 4) * 0.028,
    fase: (i / N_BUB),
    laju: 0.55 + (i % 5) * 0.1,
  })), []);
  const mBub = useMemo(() => new THREE.Matrix4(), []);
  const pBub = useMemo(() => new THREE.Vector3(), []);
  const sBub = useMemo(() => new THREE.Vector3(), []);
  const qBub = useMemo(() => new THREE.Quaternion(), []);

  const hRef = useRef(0.82);
  const warnaAirRef = useRef(AIR_JERNIH.clone());
  const warnaCincinRef = useRef(new THREE.Color(WARNA_STATE.NORMAL));

  useFrame(({ clock }, dt) => {
    const fw = fwRef.current;
    const t = clock.elapsedTime;
    const damp = 1 - Math.exp(-6 * dt);
    const dampWarna = 1 - Math.exp(-4.5 * dt);

    hRef.current += (levelM(fw) - hRef.current) * damp;
    const h = hRef.current;
    air.current.scale.y = h;
    air.current.position.y = h / 2;

    const keruh = smooth(fw.baca.tds, 480, 640);
    _c.copy(AIR_JERNIH).lerp(AIR_KERUH, keruh);
    warnaAirRef.current.lerp(_c, dampWarna);
    air.current.material.color.copy(warnaAirRef.current);
    permukaan.current.material.color.copy(warnaAirRef.current).offsetHSL(0, -0.04, 0.08);
    permukaan.current.position.y = h + 0.003;

    const pos = geoPermukaan.attributes.position;
    const amp = fw.out.aerator === 'MAKS' ? 0.02 : fw.out.inlet ? 0.017 : fw.out.drain ? 0.012 : 0.007;
    for (let i = 0; i < pos.count; i++) {
      const x = dasar[i * 3];
      const y = dasar[i * 3 + 1];
      pos.array[i * 3 + 2] = amp * Math.sin(x * 3.8 + t * 1.8) + amp * 0.65 * Math.sin(y * 4.6 - t * 1.3);
    }
    pos.needsUpdate = true;
    geoPermukaan.computeVertexNormals();

    _c.set(WARNA_STATE[fw.state] || WARNA_STATE.NORMAL);
    warnaCincinRef.current.lerp(_c, dampWarna);
    cincin.current.material.color.copy(warnaCincinRef.current);
    cincin.current.material.emissive.copy(warnaCincinRef.current);
    cincin.current.material.emissiveIntensity = fw.feedLocked || fw.terisolasi ? 0.65 + 0.55 * Math.sin(t * 5.5) : 0.45;

    pusaran.current.visible = fw.out.drain || fw.out.aerator === 'MAKS';
    pusaran.current.position.y = h + 0.006;
    pusaran.current.rotation.z += dt * (fw.out.drain ? 2.8 : 1.4);

    // Animasi gelembung aerator (FR-06)
    const aerOn = fw.out.aerator !== 'MATI';
    const lajuAer = fw.out.aerator === 'MAKS' ? 1.8 : 1.0;
    if (gelembung.current) {
      gelembung.current.visible = aerOn;
      if (aerOn) {
        for (let i = 0; i < N_BUB; i++) {
          const b = bubSeed[i];
          const u = (b.fase + t * b.laju * lajuAer) % 1;
          const bx = b.sisi * 0.72 + b.ox + Math.sin(t * 3 + i) * 0.03;
          const bz = b.sisi * 0.25 + b.oz + Math.cos(t * 2.7 + i) * 0.03;
          pBub.set(bx, 0.08 + u * Math.max(0.15, h - 0.1), bz);
          const sk = (fw.out.aerator === 'MAKS' ? 1.25 : 0.85) * (0.6 + 0.5 * u);
          sBub.setScalar(sk);
          mBub.compose(pBub, qBub, sBub);
          gelembung.current.setMatrixAt(i, mBub);
        }
        gelembung.current.instanceMatrix.needsUpdate = true;
      }
    }

    const kunci = fw.feedLocked;
    udang.current.forEach((g, i) => {
      if (!g) return;
      const u = dataUdang[i];
      u.f += dt * u.w * u.arah * (kunci ? 0.55 : 1);
      const bob = Math.sin(t * 2.4 + i * 1.3) * 0.014;
      g.position.set(
        Math.cos(u.f) * u.r,
        Math.min(h - 0.06, Math.max(0.08, h * u.d + bob)),
        Math.sin(u.f) * u.r,
      );
      g.rotation.y = -u.f + (u.arah > 0 ? 0 : Math.PI);
      if (g.children[1]) g.children[1].rotation.x = Math.sin(t * 7.5 + i) * 0.28;
      g.visible = h > 0.12;
    });
  });

  return (
    <group onClick={(e) => { e.stopPropagation(); onPilih('round_biofloc_pond'); }}>
      {/* Dinding terpal bundar */}
      <mesh position-y={DINDING / 2} castShadow receiveShadow>
        <cylinderGeometry args={[R, R, DINDING, 72, 1, true]} />
        <meshStandardMaterial color={PALET.biru} roughness={0.75} side={THREE.DoubleSide} transparent={xray} opacity={xray ? 0.26 : 1} depthWrite={!xray} />
      </mesh>
      {/* Dasar kolam cekung mengerucut lembut ke lubang bottom drain tengah */}
      <mesh position-y={0.05} receiveShadow>
        <cylinderGeometry args={[R - 0.02, 0.14, 0.09, 64, 1, true]} />
        <meshStandardMaterial color={RAMP.biru[700]} roughness={0.86} side={THREE.DoubleSide} />
      </mesh>
      <mesh rotation-x={-Math.PI / 2} position-y={0.005} receiveShadow>
        <circleGeometry args={[R, 64]} />
        <meshStandardMaterial color={RAMP.biru[800]} roughness={0.9} />
      </mesh>

      {/* Rangka wiremesh galvanis */}
      {[0.06, 0.52, DINDING - 0.02].map((y) => (
        <mesh key={y} position-y={y} rotation-x={Math.PI / 2}>
          <torusGeometry args={[R + 0.025, 0.012, 6, 96]} />
          <meshStandardMaterial color="#b9c1c8" metalness={0.7} roughness={0.35} />
        </mesh>
      ))}
      {tiang.map((a) => (
        <mesh key={a} position={[Math.cos(a) * (R + 0.03), DINDING / 2, Math.sin(a) * (R + 0.03)]}>
          <cylinderGeometry args={[0.012, 0.012, DINDING, 6]} />
          <meshStandardMaterial color="#b9c1c8" metalness={0.7} roughness={0.35} />
        </mesh>
      ))}

      {/* Cincin status FSM PRD §7 di bibir kolam */}
      <mesh ref={cincin} position-y={DINDING + 0.02} rotation-x={Math.PI / 2}>
        <torusGeometry args={[R + 0.03, 0.032, 10, 96]} />
        <meshStandardMaterial color={WARNA_STATE.NORMAL} emissive={WARNA_STATE.NORMAL} emissiveIntensity={0.45} roughness={0.4} />
      </mesh>

      {/* Air kolam */}
      <mesh ref={air}>
        <cylinderGeometry args={[R - 0.012, R - 0.012, 1, 72, 1, true]} />
        <meshStandardMaterial color={AIR_JERNIH} transparent opacity={xray ? 0.22 : 0.6} roughness={0.2} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      <mesh ref={permukaan} geometry={geoPermukaan} rotation-x={-Math.PI / 2}>
        <meshStandardMaterial color={AIR_JERNIH} transparent opacity={xray ? 0.34 : 0.85} roughness={0.12} metalness={0.1} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      <mesh ref={pusaran} rotation-x={-Math.PI / 2} visible={false}>
        <ringGeometry args={[0.12, 0.38, 32, 1, 0, Math.PI * 1.5]} />
        <meshBasicMaterial color={PALET.hijau} transparent opacity={0.5} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>

      {/* Lubang bottom drain di pusat kolam cekung */}
      <mesh position-y={0.014} rotation-x={-Math.PI / 2}>
        <circleGeometry args={[0.11, 24]} />
        <meshStandardMaterial color="#1B2825" roughness={0.6} />
      </mesh>

      {/* 2 Batu Aerator di dasar kolam (FR-06) */}
      {[-1, 1].map((sisi) => (
        <mesh key={sisi} position={[sisi * 0.72, 0.07, sisi * 0.25]} castShadow>
          <cylinderGeometry args={[0.09, 0.1, 0.05, 18]} />
          <meshStandardMaterial color={PALET.toska} roughness={0.7} />
        </mesh>
      ))}
      <instancedMesh ref={gelembung} args={[null, null, N_BUB]} frustumCulled={false}>
        <sphereGeometry args={[0.018, 7, 7]} />
        <meshBasicMaterial color="#D6F6F7" transparent opacity={0.78} />
      </instancedMesh>

      {/* Udang berenang */}
      {dataUdang.map((_, i) => {
        const warnaUdang = i % 3 === 0 ? '#f3865b' : i % 3 === 1 ? '#f8a07a' : '#e56f45';
        return (
          <group key={i} ref={(el) => { udang.current[i] = el; }}>
            <group>
              <mesh position={[0, 0.004, 0.045]} scale={[0.72, 0.72, 1.35]}>
                <sphereGeometry args={[0.036, 10, 8]} />
                <meshStandardMaterial color={warnaUdang} roughness={0.38} metalness={0.08} />
              </mesh>
              <mesh position={[0, 0.008, -0.005]} scale={[0.64, 0.66, 1.15]}>
                <sphereGeometry args={[0.033, 10, 8]} />
                <meshStandardMaterial color="#ed764a" roughness={0.4} />
              </mesh>
              <mesh position={[0, -0.002, -0.052]} rotation-x={0.25} scale={[0.52, 0.54, 1.05]}>
                <sphereGeometry args={[0.028, 8, 8]} />
                <meshStandardMaterial color={warnaUdang} roughness={0.42} />
              </mesh>
              <mesh position={[-0.016, 0.012, 0.105]} rotation={[Math.PI / 2 - 0.18, 0, 0.24]}>
                <cylinderGeometry args={[0.0022, 0.001, 0.11, 4]} />
                <meshStandardMaterial color="#ffd0b8" roughness={0.5} />
              </mesh>
              <mesh position={[0.016, 0.012, 0.105]} rotation={[Math.PI / 2 - 0.18, 0, -0.24]}>
                <cylinderGeometry args={[0.0022, 0.001, 0.11, 4]} />
                <meshStandardMaterial color="#ffd0b8" roughness={0.5} />
              </mesh>
            </group>
            <group position={[0, -0.014, -0.088]}>
              <mesh rotation-x={-Math.PI / 2 + 0.3} scale={[1.35, 1, 0.22]}>
                <coneGeometry args={[0.028, 0.055, 5]} />
                <meshStandardMaterial color="#c94322" roughness={0.48} />
              </mesh>
            </group>
          </group>
        );
      })}
    </group>
  );
}

// ---------------------------------------------------------------
// Box Junction Node ESP32 (IP65 — BOM 8.2: ESP32 + ADS1115 + LED Failsafe + Relay)
function BoxJunctionNode({ fwRef, xray, onPilih, label }) {
  const ledLock = useRef();
  const ledWifi = useRef();
  const ledRelay = useRef([]);
  const boxEdges = useMemo(() => {
    const b = new THREE.BoxGeometry(0.48, 0.58, 0.2);
    const e = new THREE.EdgesGeometry(b);
    b.dispose();
    return e;
  }, []);
  useEffect(() => () => boxEdges.dispose(), [boxEdges]);

  useFrame(({ clock }) => {
    const fw = fwRef.current;
    const t = clock.elapsedTime;
    if (ledLock.current) ledLock.current.material.emissiveIntensity = fw.out.ledLock ? 2.6 : 0.06;
    if (ledWifi.current) {
      ledWifi.current.material.color.set(fw.terisolasi ? STATUS.keamanan.solid : PALET.toska);
      ledWifi.current.material.emissive.set(fw.terisolasi ? STATUS.keamanan.solid : PALET.toska);
      ledWifi.current.material.emissiveIntensity = fw.terisolasi ? (Math.sin(t * 10) > 0 ? 2.8 : 0.1) : 1.5;
    }
    const aktif = [fw.out.drain, fw.out.inlet, fw.out.up, fw.out.down, fw.out.aerator !== 'MATI'];
    ledRelay.current.forEach((m, i) => {
      if (m) m.material.emissiveIntensity = aktif[i] ? 2.2 : 0.06;
    });
  });

  const fw = fwRef.current;
  return (
    <group position={BOX.pos} rotation-y={BOX.rot} onClick={(e) => { e.stopPropagation(); onPilih('esp32_control_box'); }} {...kursor}>
      {/* Tiang & dudukan */}
      <mesh position={[0, 0.85, -0.07]} castShadow>
        <cylinderGeometry args={[0.04, 0.045, 1.7, 12]} />
        <meshStandardMaterial color="#8d969e" metalness={0.6} roughness={0.4} />
      </mesh>
      <mesh position={[0, 0.02, -0.07]}>
        <cylinderGeometry args={[0.16, 0.18, 0.04, 20]} />
        <meshStandardMaterial color="#9aa1a6" />
      </mesh>

      {/* Cangkang IP65 */}
      <RoundedBox args={[0.48, 0.58, 0.2]} radius={0.025} position={[0, 1.35, 0.05]} castShadow>
        <meshStandardMaterial color="#E6EFEA" roughness={0.44} transparent={xray} opacity={xray ? 0.14 : 1} depthWrite={!xray} />
      </RoundedBox>
      {xray && (
        <lineSegments position={[0, 1.35, 0.05]} geometry={boxEdges}>
          <lineBasicMaterial color={PALET.toska} />
        </lineSegments>
      )}

      {/* Pelat identitas Node IP65 (tanpa OLED/tombol karena berada di Master Gateway BOM 8.1) */}
      <mesh position={[0, 1.46, 0.152]}>
        <planeGeometry args={[0.34, 0.14]} />
        <meshStandardMaterial color={PALET.biru} roughness={0.4} />
      </mesh>
      <mesh position={[0, 1.38, 0.153]}>
        <planeGeometry args={[0.34, 0.025]} />
        <meshStandardMaterial color={PALET.hijau} />
      </mesh>

      {/* 2 LED indikator depan: Wi-Fi Privat & Failsafe Lock Lokal (GPIO23) */}
      <mesh ref={ledWifi} position={[-0.08, 1.24, 0.158]}>
        <sphereGeometry args={[0.02, 14, 14]} />
        <meshStandardMaterial color={PALET.toska} emissive={PALET.toska} emissiveIntensity={1.5} toneMapped={false} />
      </mesh>
      <mesh ref={ledLock} position={[0.08, 1.24, 0.158]}>
        <sphereGeometry args={[0.022, 14, 14]} />
        <meshStandardMaterial color={STATUS.cleaning.solid} emissive={STATUS.cleaning.solid} emissiveIntensity={0.06} toneMapped={false} />
      </mesh>

      {/* Isi Box (tampak saat X-Ray): ESP32 DevKit + ADS1115 16-bit + 5 Relay */}
      <group visible={xray}>
        <mesh position={[-0.1, 1.44, 0.03]}>
          <boxGeometry args={[0.1, 0.2, 0.012]} />
          <meshStandardMaterial color="#162A26" />
        </mesh>
        <mesh position={[-0.1, 1.49, 0.04]}>
          <boxGeometry args={[0.06, 0.07, 0.008]} />
          <meshStandardMaterial color="#c9ccd1" metalness={0.8} roughness={0.3} />
        </mesh>
        {/* Modul ADC ADS1115 16-bit */}
        <mesh position={[-0.1, 1.25, 0.03]}>
          <boxGeometry args={[0.09, 0.06, 0.012]} />
          <meshStandardMaterial color={PALET.biru} />
        </mesh>
        {[0, 1, 2, 3, 4].map((i) => (
          <group key={i} position={[0.1, 1.54 - i * 0.068, 0.03]}>
            <mesh>
              <boxGeometry args={[0.13, 0.052, 0.01]} />
              <meshStandardMaterial color={PALET.toska} />
            </mesh>
            <mesh position={[0, 0, 0.016]}>
              <boxGeometry args={[0.048, 0.036, 0.026]} />
              <meshStandardMaterial color={PALET.biru} />
            </mesh>
            <mesh ref={(el) => { ledRelay.current[i] = el; }} position={[-0.05, 0.014, 0.008]}>
              <sphereGeometry args={[0.007, 8, 8]} />
              <meshStandardMaterial color={PALET.hijau} emissive={PALET.hijau} emissiveIntensity={0.06} toneMapped={false} />
            </mesh>
          </group>
        ))}
        <Label tampil={label} posisi={[-0.12, 1.62, 0.06]} judul="ESP32 + ADS1115" kecil />
        <Label tampil={label} posisi={[0.18, 1.62, 0.06]} judul="Relay Aktuator" kecil />
      </group>

      <Label
        tampil={label}
        posisi={[0, 1.82, 0.05]}
        judul="Box Node IP65 (BOM 8.2)"
        sub={fw.terisolasi ? 'NODE TERISOLASI · FAILSAFE' : 'ESP32 · ADS1115 · Relay (UI di Gateway)'}
        nada={fw.terisolasi ? 'keamanan' : fw.out.ledLock ? 'cleaning' : undefined}
      />
    </group>
  );
}

// ---------------------------------------------------------------
// Rak Probe Sensor: pH, TDS+MOSFET, DS18B20, DO (pasca-hibah), JSN-SR04T
function Probe({ x, warnaBadan, warnaTutup, panjang = 0.18, logam = false, children }) {
  return (
    <group position-x={x}>
      <mesh position-y={0.88}>
        <cylinderGeometry args={[0.005, 0.005, 0.56, 6]} />
        <meshStandardMaterial color="#1a2422" />
      </mesh>
      <mesh position-y={1.16}>
        <cylinderGeometry args={[0.022, 0.022, 0.05, 12]} />
        <meshStandardMaterial color={warnaTutup} />
      </mesh>
      <mesh position-y={0.62 - panjang / 2 + 0.02}>
        <cylinderGeometry args={[0.016, 0.016, panjang, 14]} />
        <meshStandardMaterial color={warnaBadan} metalness={logam ? 0.85 : 0.1} roughness={logam ? 0.25 : 0.5} />
      </mesh>
      {children}
    </group>
  );
}

function RakSensor({ fwRef, xray, onPilih, label }) {
  const ringTds = useRef();
  const sinar = useRef();
  const ping = useRef();
  const fw = fwRef.current;

  useFrame(({ clock }) => {
    const f = fwRef.current;
    const t = clock.elapsedTime;
    if (ringTds.current) ringTds.current.material.emissiveIntensity = f.mosfet ? 3 : 0.05;
    const h = levelM(f);
    const panjang = Math.max(0.02, 1.14 - h);
    if (sinar.current) {
      sinar.current.scale.y = panjang;
      sinar.current.position.y = 1.14 - panjang / 2;
      sinar.current.material.opacity = 0.1 + 0.08 * Math.sin(t * 6);
    }
    const u = (f.t - f.pingMulai) / 0.45;
    if (ping.current) {
      ping.current.visible = u >= 0 && u < 1;
      ping.current.position.y = h + 0.008;
      ping.current.scale.setScalar(0.3 + u * 1.4);
      ping.current.material.opacity = Math.max(0, 1 - u) * 0.8;
    }
  });

  return (
    <group position={RAK.pos} rotation-y={RAK.rot} onClick={(e) => { e.stopPropagation(); onPilih('sensor_probe_rack'); }} {...kursor}>
      {/* Braket PVC */}
      <mesh position={[-0.07, 0.88, 0]}>
        <cylinderGeometry args={[0.022, 0.022, 0.64, 12]} />
        <meshStandardMaterial color="#eef2f0" roughness={0.4} />
      </mesh>
      <mesh position={[0.31, 1.19, 0]} rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[0.024, 0.024, 0.82, 12]} />
        <meshStandardMaterial color="#eef2f0" roughness={0.4} />
      </mesh>
      <mesh position={[-0.02, 1.05, 0]}>
        <boxGeometry args={[0.08, 0.06, 0.07]} />
        <meshStandardMaterial color="#9aa3aa" metalness={0.5} />
      </mesh>

      {/* Probe pH-4502C */}
      <Probe x={0.14} warnaBadan={PALET.biru} warnaTutup={RAMP.biru[800]}>
        <mesh position-y={0.45}>
          <sphereGeometry args={[0.02, 14, 14]} />
          <meshStandardMaterial color="#cfe8ff" transparent opacity={0.75} roughness={0.05} />
        </mesh>
      </Probe>
      {/* Probe TDS + cincin MOSFET cyan */}
      <Probe x={0.26} warnaBadan="#222a28" warnaTutup="#111716">
        <mesh ref={ringTds} position-y={1.11} rotation-x={Math.PI / 2}>
          <torusGeometry args={[0.026, 0.008, 8, 24]} />
          <meshStandardMaterial color={PALET.toska} emissive={PALET.toska} emissiveIntensity={0.05} toneMapped={false} />
        </mesh>
      </Probe>
      {/* Probe suhu DS18B20 waterproof */}
      <Probe x={0.38} warnaBadan="#c8ced4" warnaTutup="#4d5955" panjang={0.24} logam />
      {/* Probe DO (pasca-hibah, FR-01) */}
      <Probe x={0.5} warnaBadan={fw.adaDo ? PALET.hijau : '#8D9A95'} warnaTutup={fw.adaDo ? RAMP.hijau[800] : '#5F7268'} panjang={0.2} />

      {/* Ultrasonik waterproof JSN-SR04T */}
      <group position={[0.64, 1.14, 0]}>
        <mesh>
          <cylinderGeometry args={[0.032, 0.032, 0.045, 20]} />
          <meshStandardMaterial color={PALET.biru} roughness={0.38} />
        </mesh>
        <mesh position-y={-0.024}>
          <cylinderGeometry args={[0.022, 0.022, 0.012, 18]} />
          <meshStandardMaterial color="#cfd3d8" metalness={0.85} roughness={0.25} />
        </mesh>
      </group>
      <mesh ref={sinar} position={[0.64, 0.82, 0]}>
        <cylinderGeometry args={[0.028, 0.11, 1, 20, 1, true]} />
        <meshBasicMaterial color={PALET.teal} transparent opacity={0.14} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
      <mesh ref={ping} position={[0.64, 0.5, 0]} rotation-x={-Math.PI / 2} visible={false}>
        <ringGeometry args={[0.07, 0.085, 32]} />
        <meshBasicMaterial color={RAMP.teal[300]} transparent opacity={0.8} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>

      <Label tampil={label} posisi={[0.3, 1.46, 0]} judul="Rak Probe Sensor (ADS1115)" sub={fw.adaDo ? 'pH · TDS · DS18B20 · DO · JSN-SR04T' : 'pH · TDS · DS18B20 · JSN-SR04T (Pra-Hibah)'} />
      <Label tampil={label} posisi={[0.7, (1.14 + levelM(fw)) / 2, 0.08]} judul={`${fw.baca.distCm.toFixed(1)} cm`} sub="JSN-SR04T" kecil nada="teal" />
      {xray && label && (
        <>
          <Label tampil posisi={[0.14, 0.36, 0]} judul="pH" sub={fw.baca.ph.toFixed(2)} kecil />
          <Label tampil posisi={[0.26, 0.3, 0]} judul="TDS" sub={`${fw.baca.tds.toFixed(0)} ppm`} kecil nada={fw.mosfet ? 'teal' : undefined} />
          <Label tampil posisi={[0.38, 0.25, 0]} judul="DS18B20" sub={`${fw.baca.temp.toFixed(1)} °C`} kecil />
          <Label tampil posisi={[0.5, 0.2, 0]} judul="DO" sub={fw.adaDo && fw.baca.doVal != null ? `${fw.baca.doVal.toFixed(1)} mg/L` : 'Pra-hibah'} kecil nada="normal" />
        </>
      )}
    </group>
  );
}

// ---------------------------------------------------------------
// Auto-Feeder MG996R + Pelet + Gembok Interlock
function AutoFeeder({ fwRef, onPilih, label }) {
  const katup = useRef();
  const gembok = useRef();
  const kilatan = useRef();
  const pelet = useRef();
  const N = 48;
  const partikel = useMemo(() => Array.from({ length: N }, () => ({ hidup: 0, p: V(0, 0, 0), v: V(0, 0, 0) })), []);
  const keluar = useMemo(() => dunia([0.36, 1.14, 0], FEEDER.pos, FEEDER.rot), []);
  const arahDalam = useMemo(() => V(-Math.cos(FEED_T), 0, -Math.sin(FEED_T)), []);
  const m = useMemo(() => new THREE.Matrix4(), []);
  const nol = useMemo(() => new THREE.Matrix4().makeScale(0, 0, 0), []);
  const bagi = useRef(0);
  const blokTerakhir = useRef(-1);
  const waktuBlok = useRef(-9);

  useFrame(({ clock }, dt) => {
    const fw = fwRef.current;
    const t = clock.elapsedTime;
    const sudut = (fw.servoSudut * Math.PI) / 180;
    katup.current.rotation.z += (-sudut * 0.9 - katup.current.rotation.z) * Math.min(1, dt * 12);

    if (fw.event?.jenis === 'FEED_BLOCKED' && fw.event.id !== blokTerakhir.current) {
      blokTerakhir.current = fw.event.id;
      waktuBlok.current = t;
    }
    const umurBlok = t - waktuBlok.current;
    const getar = umurBlok < 0.9 ? Math.sin(umurBlok * 70) * 0.04 * (1 - umurBlok / 0.9) : 0;
    const g = gembok.current;
    const targetSkala = fw.feedLocked ? 1 : 0;
    const sk = THREE.MathUtils.lerp(g.scale.x, targetSkala, Math.min(1, dt * 8));
    g.scale.setScalar(Math.max(0.0001, sk));
    g.visible = sk > 0.02;
    g.position.set(getar, 2.04 + Math.sin(t * 2) * 0.03, 0);
    g.rotation.y = Math.sin(t * 0.8) * 0.4 + getar * 4;
    kilatan.current.visible = umurBlok < 0.9;
    kilatan.current.scale.setScalar(1 + umurBlok * 1.6);
    kilatan.current.material.opacity = Math.max(0, 0.7 * (1 - umurBlok / 0.9));

    const h = levelM(fw);
    if (fw.servoBuka) bagi.current += dt * 60;
    while (bagi.current >= 1) {
      bagi.current -= 1;
      const p = partikel.find((x) => x.hidup <= 0);
      if (!p) break;
      p.hidup = 2.2;
      p.p.copy(keluar).add(V((Math.random() - 0.5) * 0.04, 0, (Math.random() - 0.5) * 0.04));
      p.v.copy(arahDalam).multiplyScalar(0.5 + Math.random() * 0.5).add(V((Math.random() - 0.5) * 0.3, 0.2, (Math.random() - 0.5) * 0.3));
    }
    partikel.forEach((p, i) => {
      if (p.hidup <= 0) { pelet.current.setMatrixAt(i, nol); return; }
      p.hidup -= dt;
      if (p.p.y > h) { p.v.y -= 9.8 * dt * 0.6; }
      else { p.v.multiplyScalar(0.9); p.v.y = -0.03; }
      p.p.addScaledVector(p.v, dt);
      if (p.p.y < 0.03) p.p.y = 0.03;
      const s = Math.min(1, p.hidup * 1.5);
      m.makeScale(s, s, s).setPosition(p.p);
      pelet.current.setMatrixAt(i, m);
    });
    pelet.current.instanceMatrix.needsUpdate = true;
  });

  const fw = fwRef.current;
  return (
    <>
      <group position={FEEDER.pos} rotation-y={FEEDER.rot} onClick={(e) => { e.stopPropagation(); onPilih('auto_feeder_hopper'); }} {...kursor}>
        <mesh position={[-0.05, 1.1, 0]}>
          <boxGeometry args={[0.18, 0.04, 0.12]} />
          <meshStandardMaterial color="#9aa3aa" metalness={0.6} roughness={0.35} />
        </mesh>
        {[-0.05, 0.05].map((z) => (
          <mesh key={z} position={[-0.09, 1.2, z]}>
            <boxGeometry args={[0.02, 0.22, 0.02]} />
            <meshStandardMaterial color="#9aa3aa" metalness={0.6} />
          </mesh>
        ))}
        <mesh position={[-0.02, 1.64, 0]} castShadow>
          <cylinderGeometry args={[0.17, 0.17, 0.22, 28]} />
          <meshStandardMaterial color="#cfd6dc" metalness={0.9} roughness={0.22} />
        </mesh>
        <mesh position={[-0.02, 1.44, 0]} castShadow>
          <cylinderGeometry args={[0.17, 0.045, 0.2, 28]} />
          <meshStandardMaterial color="#c3cbd2" metalness={0.9} roughness={0.25} />
        </mesh>
        <mesh position={[-0.02, 1.755, 0]}>
          <cylinderGeometry args={[0.18, 0.18, 0.02, 28]} />
          <meshStandardMaterial color="#9ea7ae" metalness={0.8} roughness={0.3} />
        </mesh>
        <mesh position={[0.16, 1.24, 0]} rotation-z={-1.0}>
          <cylinderGeometry args={[0.035, 0.035, 0.42, 16, 1, true]} />
          <meshStandardMaterial color="#c3cbd2" metalness={0.85} roughness={0.25} side={THREE.DoubleSide} />
        </mesh>
        <group position={[0.34, 1.16, 0]}>
          <group ref={katup}>
            <mesh position={[0, -0.03, 0]}>
              <boxGeometry args={[0.012, 0.07, 0.075]} />
              <meshStandardMaterial color={STATUS.ph.solid} />
            </mesh>
          </group>
        </group>
        {/* Servo MG996R */}
        <mesh position={[-0.02, 1.34, 0.11]}>
          <boxGeometry args={[0.095, 0.055, 0.048]} />
          <meshStandardMaterial color={PALET.biru} />
        </mesh>
        {/* Gembok interlock */}
        <group ref={gembok} position={[0, 2.04, 0]}>
          <RoundedBox args={[0.18, 0.15, 0.07]} radius={0.02} position-y={-0.04}>
            <meshStandardMaterial color={STATUS.cleaning.solid} emissive={STATUS.cleaning.ink} emissiveIntensity={0.7} roughness={0.35} />
          </RoundedBox>
          <mesh position-y={0.04}>
            <torusGeometry args={[0.055, 0.014, 10, 24, Math.PI]} />
            <meshStandardMaterial color="#d1d5db" metalness={0.8} roughness={0.25} />
          </mesh>
        </group>
        <mesh ref={kilatan} position={[-0.02, 1.64, 0]} rotation-x={Math.PI / 2} visible={false}>
          <torusGeometry args={[0.24, 0.012, 8, 40]} />
          <meshBasicMaterial color={STATUS.cleaning.solid} transparent opacity={0.7} />
        </mesh>
        <Label
          tampil={label}
          posisi={[0, fw.feedLocked ? 2.34 : 1.98, 0]}
          judul="Auto-Feeder MG996R"
          sub={fw.feedLocked ? 'TERKUNCI · servo 0°' : `SIAP · porsi ${fw.feedPortion}%`}
          nada={fw.feedLocked ? 'cleaning' : 'normal'}
        />
      </group>
      <instancedMesh ref={pelet} args={[null, null, N]} frustumCulled={false}>
        <sphereGeometry args={[0.013, 6, 6]} />
        <meshStandardMaterial color="#8b5a2b" roughness={0.8} />
      </instancedMesh>
    </>
  );
}

// ---------------------------------------------------------------
// Pipa Drain → Motorized Ball Valve → Unit Corong Pemisah Limbah (FR-19..21)
// → Tangki POC B2B + Wadah Pupuk Padat · Inlet Air Bersih · Dosing pH · Pompa Aerator
const JALUR_DRAIN = garis([[0, 0.05, 0], [1.3, 0.05, -0.64], [1.82, 0.08, -0.82], [2.15, 0.14, -1.05], [2.25, 1.38, -1.1], [2.42, 1.38, -1.15], [2.42, 1.18, -1.15]]);
const JALUR_CORONG_POC = garis([[2.42, 0.34, -1.15], [2.95, 0.34, -1.32], [3.15, 1.24, -1.42], [3.68, 1.24, -1.45], [3.72, 1.08, -1.45]]);
const JALUR_INLET = garis([[-3.05, 0.12, -1.35], [-2.2, 0.12, -1.2], [-1.78, 0.12, -1.1], [-1.78, 1.22, -1.1], [-1.03, 1.22, -0.75], [-0.96, 1.08, -0.7]]);
const JALUR_AERATOR = garis([[-2.05, 0.22, 0.28], [-1.62, 0.22, 0.28], [-1.62, 1.08, 0.25], [-0.82, 1.08, 0.25], [-0.72, 0.08, 0.25]]);
const titikTetes = (z) => [1.28, 1.08, z * 0.8];
const JALUR_UP = garis([[2.32, 1.08, 0.54], [2.0, 1.16, 0.54], [1.55, 1.14, 0.48], [...titikTetes(0.54)]]);
const JALUR_DOWN = garis([[2.32, 1.08, 0.92], [2.0, 1.16, 0.92], [1.5, 1.14, 0.8], [...titikTetes(0.92)]]);

function Botol({ pos, warna, judul, aktifFn, mlFn, label }) {
  const cairan = useRef();
  const ledPompa = useRef();
  useFrame(() => {
    const sisa = Math.max(0.05, 1 - mlFn() / 1000);
    cairan.current.scale.y = sisa;
    cairan.current.position.y = 0.73 + (0.26 * sisa) / 2;
    ledPompa.current.material.emissiveIntensity = aktifFn() ? 2.5 : 0.05;
  });
  return (
    <group>
      <mesh position={[pos[0], 0.86, pos[2]]}>
        <cylinderGeometry args={[0.085, 0.085, 0.28, 20]} />
        <meshStandardMaterial color="#f4f7f9" transparent opacity={0.35} roughness={0.1} depthWrite={false} />
      </mesh>
      <mesh ref={cairan} position={[pos[0], 0.86, pos[2]]}>
        <cylinderGeometry args={[0.078, 0.078, 0.26, 20]} />
        <meshStandardMaterial color={warna} transparent opacity={0.85} />
      </mesh>
      <mesh position={[pos[0], 1.03, pos[2]]}>
        <cylinderGeometry args={[0.04, 0.04, 0.06, 14]} />
        <meshStandardMaterial color="#333" />
      </mesh>
      <mesh position={[pos[0] + 0.17, 0.78, pos[2]]}>
        <boxGeometry args={[0.1, 0.11, 0.1]} />
        <meshStandardMaterial color="#334155" />
      </mesh>
      <mesh ref={ledPompa} position={[pos[0] + 0.222, 0.83, pos[2] + 0.03]}>
        <sphereGeometry args={[0.009, 8, 8]} />
        <meshStandardMaterial color={warna} emissive={warna} emissiveIntensity={0.05} toneMapped={false} />
      </mesh>
      <Label tampil={label} posisi={[pos[0] + 0.05, 1.18, pos[2]]} judul={judul} kecil />
    </group>
  );
}

function Tetesan({ z, warna, aktifFn, fwRef }) {
  const ref = useRef([]);
  const kuat = useRef(0);
  const [x, y0, zz] = titikTetes(z);
  useFrame(({ clock }, dt) => {
    kuat.current += ((aktifFn() ? 1 : 0) - kuat.current) * Math.min(1, dt * 6);
    const h = levelM(fwRef.current);
    ref.current.forEach((m, j) => {
      if (!m) return;
      const u = (clock.elapsedTime * 1.4 + j / 4) % 1;
      m.position.set(x, y0 - u * (y0 - h), zz);
      m.visible = kuat.current > 0.05;
      m.scale.setScalar(kuat.current);
    });
  });
  return [0, 1, 2, 3].map((j) => (
    <mesh key={j} ref={(el) => { ref.current[j] = el; }} visible={false}>
      <sphereGeometry args={[0.018, 10, 10]} />
      <meshStandardMaterial color={warna} emissive={warna} emissiveIntensity={0.8} toneMapped={false} />
    </mesh>
  ));
}

function UnitLimbahDanPipa({ fwRef, onPilih, label }) {
  const isiPoc = useRef();
  const stirrerRef = useRef();
  const pancuran = useRef();
  const percik = useRef();
  const ledDrain = useRef();
  const ledInlet = useRef();
  const ledAer = useRef();
  const kuatInlet = useRef(0);

  const ibcEdges = useMemo(() => {
    const b = new THREE.BoxGeometry(0.96, 0.96, 0.96, 3, 3, 3);
    const e = new THREE.EdgesGeometry(b);
    b.dispose();
    return e;
  }, []);
  useEffect(() => () => ibcEdges.dispose(), [ibcEdges]);

  const fw = fwRef.current;
  useFrame(({ clock }, dt) => {
    const f = fwRef.current;
    const L = f.limbah;
    const r = Math.max(0.01, L.pocL / Math.max(1, L.pocKapL));
    if (isiPoc.current) {
      isiPoc.current.scale.y = r * 0.88;
      isiPoc.current.position.y = 0.16 + (r * 0.88) / 2;
    }
    if (stirrerRef.current && L.stirrer) {
      stirrerRef.current.rotation.y += dt * 7.5;
    }
    kuatInlet.current += ((f.out.inlet ? 1 : 0) - kuatInlet.current) * Math.min(1, dt * 6);
    const h = levelM(f);
    const tinggi = Math.max(0.01, 1.08 - h);
    if (pancuran.current) {
      pancuran.current.visible = kuatInlet.current > 0.03;
      pancuran.current.scale.set(kuatInlet.current, tinggi, kuatInlet.current);
      pancuran.current.position.y = h + tinggi / 2;
    }
    if (percik.current) {
      percik.current.visible = kuatInlet.current > 0.03;
      percik.current.position.y = h + 0.01;
      percik.current.scale.setScalar(0.8 + 0.3 * Math.sin(clock.elapsedTime * 12));
    }
    if (ledDrain.current) ledDrain.current.material.emissiveIntensity = f.out.drain ? 2.5 : 0.05;
    if (ledInlet.current) ledInlet.current.material.emissiveIntensity = f.out.inlet ? 2.5 : 0.05;
    if (ledAer.current) ledAer.current.material.emissiveIntensity = f.out.aerator === 'MAKS' ? 3.2 : f.out.aerator === 'NORMAL' ? 1.5 : 0.05;
  });

  const pilihLimbah = (e) => { e.stopPropagation(); onPilih('waste_separator_unit'); };
  const pilihAer = (e) => { e.stopPropagation(); onPilih('aerator_unit'); };

  return (
    <group>
      {/* Pompa Udara Aerator (FR-06) */}
      <group position={AERATOR_PUMP} onClick={pilihAer} {...kursor}>
        <RoundedBox args={[0.28, 0.22, 0.22]} radius={0.02} position-y={0.12} castShadow>
          <meshStandardMaterial color={PALET.toska} roughness={0.42} />
        </RoundedBox>
        <mesh ref={ledAer} position={[0, 0.2, 0.115]}>
          <sphereGeometry args={[0.02, 10, 10]} />
          <meshStandardMaterial color={PALET.hijau} emissive={PALET.hijau} emissiveIntensity={1.5} toneMapped={false} />
        </mesh>
        <Label tampil={label} posisi={[0, 0.44, 0]} judul="Pompa Aerator" sub={`GPIO14 · ${fw.out.aerator}`} kecil nada={fw.out.aerator === 'MAKS' ? 'aerasi' : 'normal'} />
      </group>
      <Pipa kurva={JALUR_AERATOR} radius={0.018} warna={PALET.toska} opacity={0.65} segmen={36} />
      <Aliran kurva={JALUR_AERATOR} n={16} warna={RAMP.toska[200]} aktif={() => fwRef.current.out.aerator !== 'MATI'} kecepatan={fw.out.aerator === 'MAKS' ? 0.8 : 0.42} ukuran={0.018} />

      <group onClick={pilihLimbah} {...kursor}>
        {/* Bottom drain → Motorized Ball Valve → Unit Corong Pemisah Limbah */}
        <Pipa kurva={JALUR_DRAIN} radius={0.048} opacity={0.45} />
        <Aliran kurva={JALUR_DRAIN} n={32} warna={STATUS.aerasi.solid} aktif={() => fwRef.current.out.drain} kecepatan={0.32} ukuran={0.032} />

        {/* Motorized Ball Valve Drain */}
        <group position={POMPA_DRAIN}>
          <mesh position-y={0.13} castShadow>
            <boxGeometry args={[0.24, 0.2, 0.18]} />
            <meshStandardMaterial color="#3F544B" />
          </mesh>
          <mesh ref={ledDrain} position={[0, 0.2, 0.095]}>
            <sphereGeometry args={[0.018, 10, 10]} />
            <meshStandardMaterial color={STATUS.aerasi.solid} emissive={STATUS.aerasi.solid} emissiveIntensity={0.05} toneMapped={false} />
          </mesh>
          <Label tampil={label} posisi={[0, 0.42, 0]} judul="Ball Valve Drain" sub="GPIO26 · WD 180s" kecil nada={fw.out.drain ? 'aerasi' : undefined} />
        </group>

        {/* Unit Corong Pemisah Limbah Closed-Loop (FR-19..FR-21) */}
        <group position={CORONG}>
          {/* Rangka kaki penyangga */}
          {[[-0.28, -0.28], [0.28, -0.28], [-0.28, 0.28], [0.28, 0.28]].map(([x, z], i) => (
            <mesh key={i} position={[x, 0.48, z]} castShadow>
              <cylinderGeometry args={[0.018, 0.018, 0.96, 8]} />
              <meshStandardMaterial color="#64748b" metalness={0.7} />
            </mesh>
          ))}
          {/* Wadah corong transparan */}
          <mesh position-y={1.0} castShadow>
            <cylinderGeometry args={[0.36, 0.36, 0.34, 28]} />
            <meshStandardMaterial color="#EAFBFC" transparent opacity={0.42} roughness={0.18} depthWrite={false} />
          </mesh>
          <mesh position-y={0.62} castShadow>
            <cylinderGeometry args={[0.36, 0.08, 0.42, 28]} />
            <meshStandardMaterial color="#D7F5F7" transparent opacity={0.45} roughness={0.18} depthWrite={false} />
          </mesh>
          {/* Saringan stainless steel (removable filter basket) */}
          <mesh position-y={0.76} rotation-x={-Math.PI / 2}>
            <circleGeometry args={[0.29, 24]} />
            <meshStandardMaterial color="#CBD5E1" metalness={0.85} roughness={0.3} wireframe />
          </mesh>
          {/* Motor Pengaduk (Stirrer) + bilah */}
          <mesh position-y={1.25} castShadow>
            <cylinderGeometry args={[0.075, 0.075, 0.14, 16]} />
            <meshStandardMaterial color={fw.limbah.stirrer ? PALET.biru : '#3F544B'} />
          </mesh>
          <group ref={stirrerRef} position-y={0.9}>
            <mesh>
              <cylinderGeometry args={[0.014, 0.014, 0.56, 8]} />
              <meshStandardMaterial color="#cbd5e1" metalness={0.85} />
            </mesh>
            <mesh position-y={-0.16}>
              <boxGeometry args={[0.34, 0.04, 0.025]} />
              <meshStandardMaterial color={PALET.teal} metalness={0.6} />
            </mesh>
          </group>
          {/* Katup bawah + sensor waterflow */}
          <mesh position-y={0.36}>
            <boxGeometry args={[0.14, 0.12, 0.14]} />
            <meshStandardMaterial color={fw.limbah.katupBuka ? PALET.hijau : STATUS.cleaning.solid} />
          </mesh>
          <Label
            tampil={label}
            posisi={[0, 1.56, 0]}
            judul="Corong Pemisah Limbah"
            sub={fw.limbah.stirrer ? 'ANTI-MAMPET (Stirrer ON)' : `${fw.limbah.state} · ${fw.limbah.debitLpm.toFixed(1)} L/m`}
            nada={fw.limbah.stirrer ? 'limbah' : fw.limbah.state === 'SLUDGE_HARVEST_READY' ? 'panen' : undefined}
          />
        </group>

        {/* Wadah Pupuk Padat Siap Pakai (tanpa pengering — FR-21) */}
        <group position={WADAH_PADAT}>
          <RoundedBox args={[0.56, 0.34, 0.44]} radius={0.03} position-y={0.17} castShadow>
            <meshStandardMaterial color={RAMP.hijau[700]} roughness={0.6} />
          </RoundedBox>
          <mesh position-y={0.33}>
            <boxGeometry args={[0.48, 0.05, 0.36]} />
            <meshStandardMaterial color="#5A4628" roughness={0.95} />
          </mesh>
          <Label tampil={label} posisi={[0, 0.56, 0]} judul="Pupuk Padat" sub={`${fw.limbah.padatKg.toFixed(1)} kg siap pakai`} kecil nada="normal" />
        </group>

        {/* Pipa corong → Tangki POC B2B */}
        <Pipa kurva={JALUR_CORONG_POC} radius={0.036} warna={PALET.hijau} opacity={0.55} segmen={48} />
        <Aliran kurva={JALUR_CORONG_POC} n={20} warna={PALET.hijau} aktif={() => fwRef.current.limbah.katupBuka && fwRef.current.limbah.debitLpm > 0.3} kecepatan={0.38} ukuran={0.024} />

        {/* Tangki Bahan Baku POC (B2B Pabrik Pupuk) */}
        <group position={IBC}>
          <mesh position-y={0.06} castShadow receiveShadow>
            <boxGeometry args={[1.05, 0.12, 1.05]} />
            <meshStandardMaterial color="#3f4644" />
          </mesh>
          <mesh position-y={0.62}>
            <boxGeometry args={[0.92, 0.92, 0.92]} />
            <meshStandardMaterial color="#f8fafc" transparent opacity={0.32} roughness={0.2} depthWrite={false} />
          </mesh>
          <mesh ref={isiPoc} position-y={0.38}>
            <boxGeometry args={[0.88, 1, 0.88]} />
            <meshStandardMaterial color={RAMP.hijau[600]} transparent opacity={0.86} roughness={0.5} />
          </mesh>
          <lineSegments position-y={0.62} geometry={ibcEdges}>
            <lineBasicMaterial color="#9ca3af" />
          </lineSegments>
          <Label tampil={label} posisi={[0, 1.44, 0]} judul="Tangki POC (B2B)" sub={`${fw.limbah.pocL.toFixed(0)} / ${fw.limbah.pocKapL} L`} nada={fw.limbah.katupBuka ? 'normal' : undefined} />
        </group>

        {/* Tandon + Solenoid Inlet Air Bersih */}
        <group position={TANDON}>
          <mesh position-y={0.6} castShadow>
            <cylinderGeometry args={[0.42, 0.42, 1.2, 28]} />
            <meshStandardMaterial color={PALET.biru} roughness={0.5} />
          </mesh>
          <mesh position-y={1.23}>
            <cylinderGeometry args={[0.2, 0.42, 0.08, 28]} />
            <meshStandardMaterial color={RAMP.biru[600]} />
          </mesh>
          <Label tampil={label} posisi={[0, 1.54, 0]} judul="Tandon Air Bersih" sub="inlet FR-19" kecil />
        </group>
        <Pipa kurva={JALUR_INLET} radius={0.04} warna={PALET.biru} opacity={0.5} />
        <Aliran kurva={JALUR_INLET} n={26} warna={RAMP.biru[300]} aktif={() => fwRef.current.out.inlet} kecepatan={0.35} ukuran={0.028} />
        <group position={POMPA_INLET}>
          <mesh position-y={0.13} castShadow>
            <boxGeometry args={[0.22, 0.2, 0.18]} />
            <meshStandardMaterial color={RAMP.biru[700]} />
          </mesh>
          <mesh ref={ledInlet} position={[0, 0.2, 0.095]}>
            <sphereGeometry args={[0.018, 10, 10]} />
            <meshStandardMaterial color={RAMP.biru[300]} emissive={RAMP.biru[300]} emissiveIntensity={0.05} toneMapped={false} />
          </mesh>
          <Label tampil={label} posisi={[0, 0.42, 0]} judul="Solenoid Inlet" sub="GPIO27" kecil nada={fw.out.inlet ? 'limbah' : undefined} />
        </group>
        <mesh ref={pancuran} position={[-0.96, 0.6, -0.7]} visible={false}>
          <cylinderGeometry args={[0.03, 0.045, 1, 12, 1, true]} />
          <meshStandardMaterial color={RAMP.biru[200]} transparent opacity={0.65} emissive={PALET.biru} emissiveIntensity={0.4} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>
        <mesh ref={percik} position={[-0.96, 0.5, -0.7]} rotation-x={-Math.PI / 2} visible={false}>
          <ringGeometry args={[0.06, 0.13, 24]} />
          <meshBasicMaterial color={RAMP.biru[100]} transparent opacity={0.7} side={THREE.DoubleSide} depthWrite={false} />
        </mesh>

        {/* Stasiun Dosing pH-Up / pH-Down (FR-03) */}
        <mesh position={[DOSING.meja[0] + 0.05, 0.69, DOSING.meja[2]]} castShadow>
          <boxGeometry args={[0.55, 0.04, 0.75]} />
          <meshStandardMaterial color="#8A6228" roughness={0.8} />
        </mesh>
        {[[-0.2, -0.32], [0.3, -0.32], [-0.2, 0.32], [0.3, 0.32]].map(([dx, dz]) => (
          <mesh key={`${dx}${dz}`} position={[DOSING.meja[0] + dx, 0.34, DOSING.meja[2] + dz]}>
            <boxGeometry args={[0.04, 0.68, 0.04]} />
            <meshStandardMaterial color="#6A4A1C" />
          </mesh>
        ))}
        <Botol pos={DOSING.up} warna={PALET.hijau} judul="pH-Up" aktifFn={() => fwRef.current.out.up} mlFn={() => fwRef.current.dosisMl.up} label={label} />
        <Botol pos={DOSING.down} warna={STATUS.panen.solid} judul="pH-Down" aktifFn={() => fwRef.current.out.down} mlFn={() => fwRef.current.dosisMl.down} label={label} />
        <Pipa kurva={JALUR_UP} radius={0.008} warna={RAMP.hijau[300]} opacity={0.85} segmen={40} />
        <Pipa kurva={JALUR_DOWN} radius={0.008} warna={STATUS.panen.garis} opacity={0.85} segmen={40} />
        <Aliran kurva={JALUR_UP} n={10} warna={PALET.hijau} aktif={() => fwRef.current.out.up} kecepatan={0.6} ukuran={0.014} />
        <Aliran kurva={JALUR_DOWN} n={10} warna={STATUS.panen.solid} aktif={() => fwRef.current.out.down} kecepatan={0.6} ukuran={0.014} />
        <Tetesan z={0.54} warna={PALET.hijau} aktifFn={() => fwRef.current.out.up} fwRef={fwRef} />
        <Tetesan z={0.92} warna={STATUS.panen.solid} aktifFn={() => fwRef.current.out.down} fwRef={fwRef} />
        <Label
          tampil={label}
          posisi={[DOSING.meja[0], 1.42, DOSING.meja[2]]}
          judul="Dosing pH (≤ 4 dtk)"
          sub="GPIO32 / GPIO33"
          nada={fw.out.up ? 'normal' : fw.out.down ? 'panen' : undefined}
        />
      </group>
    </group>
  );
}

// ---------------------------------------------------------------
// Mode X-Ray Wiring: jalur kabel GPIO dari Box Node ESP32 ke sensor & aktuator
const KABEL_XRAY = [
  { gpio: 21, nama: 'I²C ADS1115', warna: PALET.biru, arah: -1, ke: () => dunia([0.14, 1.18, 0], RAK.pos, RAK.rot) },
  { gpio: 25, nama: 'MOSFET TDS', warna: PALET.toska, arah: 1, ke: () => dunia([0.26, 1.11, 0.02], RAK.pos, RAK.rot) },
  { gpio: 4, nama: 'DS18B20', warna: STATUS.aerasi.solid, arah: -1, ke: () => dunia([0.38, 1.18, 0], RAK.pos, RAK.rot) },
  { gpio: 22, nama: 'DO (A2)', warna: PALET.hijau, arah: -1, ke: () => dunia([0.5, 1.18, 0], RAK.pos, RAK.rot) },
  { gpio: 5, nama: 'JSN TRIG', warna: STATUS.panen.solid, arah: 1, ke: () => dunia([0.64, 1.15, 0], RAK.pos, RAK.rot) },
  { gpio: 14, nama: 'Aerator', warna: PALET.teal, arah: 1, ke: () => V(AERATOR_PUMP[0], 0.25, AERATOR_PUMP[2]) },
  { gpio: 13, nama: 'Servo MG996R', warna: STATUS.ph.solid, arah: 1, ke: () => dunia([-0.02, 1.34, 0.13], FEEDER.pos, FEEDER.rot) },
  { gpio: 26, nama: 'Ball Valve Drain', warna: STATUS.aerasi.solid, arah: 1, ke: () => V(POMPA_DRAIN[0], 0.24, POMPA_DRAIN[2]) },
  { gpio: 27, nama: 'Solenoid Inlet', warna: PALET.biru, arah: 1, ke: () => V(POMPA_INLET[0], 0.24, POMPA_INLET[2]) },
  { gpio: 32, nama: 'pH-Up', warna: PALET.hijau, arah: 1, ke: () => V(DOSING.up[0] + 0.17, 0.84, DOSING.up[2]) },
  { gpio: 33, nama: 'pH-Down', warna: STATUS.panen.solid, arah: 1, ke: () => V(DOSING.down[0] + 0.17, 0.84, DOSING.down[2]) },
];

function WiringXray({ fwRef, label }) {
  const kabel = useMemo(() => KABEL_XRAY.map((k, i) => {
    const a = dunia([-0.1 + (i - 5) * 0.012, 1.05, 0.04], BOX.pos, BOX.rot);
    const b = k.ke();
    const jauh = a.distanceTo(b);
    return { ...k, titik: busur(a, b, 0.25 + jauh * 0.12 + (i % 4) * 0.05, 16), b };
  }), []);
  return (
    <group>
      {kabel.map((k) => (
        <group key={`${k.gpio}-${k.nama}`}>
          <Kabel titik={k.titik} warna={k.warna} radius={0.01} arah={k.arah} aktif={() => fwRef.current.levelPin(k.gpio)} />
          <Label tampil={label} posisi={[k.b.x, k.b.y + 0.09, k.b.z]} judul={`GPIO${k.gpio}`} sub={k.nama} kecil nada="xray" />
        </group>
      ))}
    </group>
  );
}

// ---------------------------------------------------------------
export default function SceneKolam({ fwRef, xray, label, onPilih }) {
  useEffect(() => () => { document.body.style.cursor = ''; }, []);
  const fw = fwRef.current;
  return (
    <group>
      <Tanah />
      <Kolam fwRef={fwRef} xray={xray} onPilih={onPilih} />
      <BoxJunctionNode fwRef={fwRef} xray={xray} onPilih={onPilih} label={label} />
      <RakSensor fwRef={fwRef} xray={xray} onPilih={onPilih} label={label} />
      <AutoFeeder fwRef={fwRef} onPilih={onPilih} label={label} />
      <UnitLimbahDanPipa fwRef={fwRef} onPilih={onPilih} label={label} />
      {!xray && (
        <Kabel titik={busur(dunia([0, 1.04, 0.0], BOX.pos, BOX.rot), dunia([-0.07, 0.62, 0], RAK.pos, RAK.rot), -0.35, 12)} warna="#303c38" radius={0.014} />
      )}
      {xray && <WiringXray fwRef={fwRef} label={label} />}
      <Label
        tampil={label}
        posisi={[0, DINDING + 0.36, -0.2]}
        judul={`${fw.kolamNama} · ${fw.komoditas.nama}`}
        sub={`air ${fw.levelCm.toFixed(0)} cm · TDS ${fw.baca.tds.toFixed(0)} ppm · ${fw.state}`}
        nada={fw.baca.tds > fw.ambang.tds ? 'cleaning' : undefined}
      />
    </group>
  );
}

export const KAMERA_KOLAM = {
  overview: { pos: [5.8, 4.3, 6.8], target: [0.4, 0.55, -0.1] },
  box: { pos: [-1.0, 1.65, 3.15], target: [-2.15, 1.32, 1.5] },
  sensor: { pos: [-0.05, 2.25, 2.6], target: [-0.85, 0.88, 0.78] },
  feeder: { pos: [1.7, 2.35, 3.55], target: [0.45, 1.45, 1.35] },
  limbah: { pos: [6.0, 2.9, 1.8], target: [2.85, 0.78, -1.2] },
  dosing: { pos: [4.3, 1.9, 2.85], target: [2.1, 0.85, 0.65] },
};
