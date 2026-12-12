// =============================================================
// SceneGateway.jsx — Skematik 3D Master Smart Security Gateway
// Arduino UNO Q 4GB (PRD BOM 8.1 · §4 Gambar 2 · FR-08..FR-18):
// - Node ESP32 (Kolam + Unit Limbah) → Wi-Fi Privat + Security Proxy
// - Arduino UNO Q 4GB Dual-Brain (Qualcomm QRB2210 + STM32U585 + Bridge RPC)
// - Periferal STM32 BOM 8.1: Layar LCD/TFT 3,5–5", Tombol Manual Feed D4,
//   Buzzer 1200 Hz D5, 4 LED Indikator Status FR-15 (D6–D9), Cloud Digital Twin.
// =============================================================
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { GRUP_GW, MODUL_GW, WARNA_LED_GW } from '../../../perangkat/gateway.js';
import { MALAM, PALET, RAMP, STATUS } from '../../../ui/warna.js';
import { Aliran, Kabel, Label, V, busur, kursor } from './bagian3d.jsx';

// Pola 8×13 Blue LED Matrix Onboard STM32U585 untuk semua state PRD §7
const MATRIX_POLA = {
  NORMAL: [
    '.............',
    '..###...#..#.',
    '.#...#..#.#..',
    '.#...#..##...',
    '.#...#..#.#..',
    '..###...#..#.',
    '.............',
    '.............',
  ],
  AERATION_ALERT: [
    '....##.##....',
    '..##.....##..',
    '.#..##.##..#.',
    '..##.....##..',
    '.#..##.##..#.',
    '..##.....##..',
    '....##.##....',
    '.............',
  ],
  CLEANING: [
    '....#####....',
    '...#.....#...',
    '....#...#....',
    '..#########..',
    '..#..###..#..',
    '..#..###..#..',
    '..#########..',
    '.............',
  ],
  PH_RECOVERY: [
    '.####...#...#',
    '.#...#..#...#',
    '.####...#####',
    '.#......#...#',
    '.#......#...#',
    '.#......#...#',
    '.............',
    '.............',
  ],
  SECURITY_ISOLATION: [
    '....#####....',
    '..##..#..##..',
    '.#....#....#.',
    '.#....#....#.',
    '..#...#...#..',
    '...#.....#...',
    '....#.#.#....',
    '.....###.....',
  ],
  BOOTING: [
    '.............',
    '....#####....',
    '..##.....##..',
    '.#..#.#.#..#.',
    '..##.....##..',
    '....#####....',
    '.............',
    '.............',
  ],
  HANG: [
    '..#.......#..',
    '...#.....#...',
    '....#...#....',
    '.....#.#.....',
    '.....#.#.....',
    '....#...#....',
    '...#.....#...',
    '..#.......#..',
  ],
};

function useTeksturLedMatrix(fwRef) {
  const { kanvas, tekstur } = useMemo(() => {
    const kanvas = document.createElement('canvas');
    kanvas.width = 260;
    kanvas.height = 160;
    const tekstur = new THREE.CanvasTexture(kanvas);
    tekstur.colorSpace = THREE.SRGBColorSpace;
    return { kanvas, tekstur };
  }, []);
  useEffect(() => () => tekstur.dispose(), [tekstur]);

  const kunciRef = useRef('');
  useFrame(({ clock }) => {
    const fw = fwRef.current;
    const kedip = Math.floor(clock.elapsedTime * 3) % 2;
    const mode = fw.mpuHang || fw.buzzer ? 'HANG' : (MATRIX_POLA[fw.state] ? fw.state : 'NORMAL');
    const berkedip = fw.mpuHang || mode === 'SECURITY_ISOLATION';
    const kunci = `${mode}|${berkedip ? kedip : 0}|${fw.buzzer ? 1 : 0}`;
    if (kunci === kunciRef.current) return;
    kunciRef.current = kunci;

    const c = kanvas.getContext('2d');
    c.fillStyle = MALAM[900];
    c.fillRect(0, 0, kanvas.width, kanvas.height);

    const grid = MATRIX_POLA[mode];
    const menyala = !(berkedip && kedip === 1);
    const merah = mode === 'HANG' || mode === 'SECURITY_ISOLATION';
    const warnaOn = merah ? STATUS.keamanan.solid : RAMP.biru[300];
    const glowOn = merah ? STATUS.cleaning.solid : PALET.biru;

    for (let r = 0; r < 8; r += 1) {
      for (let col = 0; col < 13; col += 1) {
        const on = menyala && grid[r][col] === '#';
        const cx = 10 + col * 20;
        const cy = 10 + r * 20;
        c.beginPath();
        c.arc(cx, cy, on ? 6.2 : 3.8, 0, Math.PI * 2);
        if (on) {
          c.shadowColor = glowOn;
          c.shadowBlur = 10;
          c.fillStyle = warnaOn;
        } else {
          c.shadowBlur = 0;
          c.fillStyle = MALAM[700];
        }
        c.fill();
      }
    }
    c.shadowBlur = 0;
    tekstur.needsUpdate = true;
  });

  return tekstur;
}

const ZONA_GW = [
  { id: 'esp32', judul: '1. NODE ESP32 & LIMBAH', x: -4.45, z: 0.1, w: 2.7, d: 5.5, warna: PALET.toska },
  { id: 'link', judul: '2. WI-FI PRIVAT & SECURITY', x: -1.85, z: 0.1, w: 2.1, d: 5.5, warna: PALET.teal },
  { id: 'unoq', judul: '3. ARDUINO UNO Q 4GB (DUAL-BRAIN)', x: 1.15, z: 0.1, w: 3.6, d: 5.5, warna: PALET.biru },
  { id: 'periferal', judul: '4. TFT 3,5–5", 4 LED & CLOUD', x: 4.75, z: 0.1, w: 3.1, d: 5.5, warna: PALET.hijau },
];

function CincinSorot({ aktif, ukuran = [1.0, 1.0], warna = PALET.teal }) {
  if (!aktif) return null;
  return (
    <mesh position-y={0.018} rotation-x={-Math.PI / 2}>
      <planeGeometry args={[ukuran[0], ukuran[1]]} />
      <meshBasicMaterial color={warna} transparent opacity={0.3} depthWrite={false} />
    </mesh>
  );
}

function MejaGateway({ filterGrup, onPilihGrup, label }) {
  return (
    <group>
      <RoundedBox args={[13.6, 0.08, 7.6]} radius={0.05} position={[0.35, -0.04, 0.15]} receiveShadow>
        <meshStandardMaterial color={MALAM[900]} roughness={0.84} metalness={0.06} />
      </RoundedBox>
      <gridHelper args={[13.0, 32, MALAM[600], MALAM[800]]} position={[0.35, 0.004, 0.15]} />

      {ZONA_GW.map((z) => {
        const aktif = !filterGrup || filterGrup === z.id;
        return (
          <group key={z.id} position={[z.x, 0.008, z.z]}>
            <mesh rotation-x={-Math.PI / 2} onClick={(e) => { e.stopPropagation(); onPilihGrup(filterGrup === z.id ? null : z.id); }} {...kursor}>
              <planeGeometry args={[z.w, z.d]} />
              <meshBasicMaterial color={z.warna} transparent opacity={aktif ? 0.12 : 0.025} depthWrite={false} />
            </mesh>
            {[
              [0, z.d / 2, z.w, 0.024],
              [0, -z.d / 2, z.w, 0.024],
              [z.w / 2, 0, 0.024, z.d],
              [-z.w / 2, 0, 0.024, z.d],
            ].map(([bx, bz, bw, bd], i) => (
              <mesh key={i} position={[bx, 0.003, bz]} rotation-x={-Math.PI / 2}>
                <planeGeometry args={[bw, bd]} />
                <meshBasicMaterial color={z.warna} transparent opacity={aktif ? 0.72 : 0.18} />
              </mesh>
            ))}
            <Label tampil={label} posisi={[0, 0.04, -z.d / 2 - 0.18]} judul={z.judul} kecil nada={aktif ? 'zona' : undefined} />
          </group>
        );
      })}
    </group>
  );
}

// Bagian 1: Node Sensor ESP32 + Indikator Karantina
function NodeEsp32Modul({ fwRef, dipilih, onPilih, label, redup }) {
  const ledSt = useRef();
  const cincinIsolasi = useRef();
  const wifiRing = useRef([]);
  const fw = fwRef.current;

  useFrame(({ clock }) => {
    const f = fwRef.current;
    const t = clock.elapsedTime;
    if (ledSt.current) {
      const col = f.terisolasi ? STATUS.keamanan.solid : (f.feedLocked || f.mpuHang ? STATUS.cleaning.solid : PALET.hijau);
      ledSt.current.material.color.set(col);
      ledSt.current.material.emissive.set(col);
      ledSt.current.material.emissiveIntensity = 1.4 + 0.6 * Math.sin(t * 5);
    }
    if (cincinIsolasi.current) {
      cincinIsolasi.current.visible = f.terisolasi;
      cincinIsolasi.current.material.opacity = 0.45 + 0.4 * Math.sin(t * 8);
    }
    wifiRing.current.forEach((r, i) => {
      if (!r) return;
      const on = !f.mpuHang && !f.terisolasi && f.integrasiMode === 'mqtt';
      r.visible = on;
      const u = (t * 1.1 + i / 3) % 1;
      r.scale.setScalar(0.5 + u * 1.3);
      r.material.opacity = (1 - u) * 0.7;
    });
  });

  return (
    <group position={[-4.45, 0, -0.05]} scale={redup ? 0.95 : 1}>
      <group onClick={(e) => { e.stopPropagation(); onPilih('esp32_link'); }} {...kursor}>
        <CincinSorot aktif={dipilih === 'esp32_link'} ukuran={[2.1, 3.1]} warna={PALET.toska} />
        {/* Cincin merah berkedip saat node dikarantina (FR-10) */}
        <mesh ref={cincinIsolasi} position={[0, 0.03, -0.15]} rotation-x={-Math.PI / 2} visible={false}>
          <ringGeometry args={[1.05, 1.18, 36]} />
          <meshBasicMaterial color={STATUS.keamanan.solid} transparent opacity={0.8} side={THREE.DoubleSide} />
        </mesh>

        <RoundedBox args={[1.12, 0.07, 2.08]} radius={0.02} position={[0, 0.06, -0.15]} castShadow receiveShadow>
          <meshStandardMaterial color="#132A22" roughness={0.48} />
        </RoundedBox>
        <RoundedBox args={[0.7, 0.11, 0.8]} radius={0.015} position={[0, 0.145, -0.62]} castShadow>
          <meshStandardMaterial color="#cfd7e0" metalness={0.85} roughness={0.25} />
        </RoundedBox>
        <mesh position={[0, 0.098, -1.08]}>
          <boxGeometry args={[0.56, 0.018, 0.14]} />
          <meshStandardMaterial color="#d4a017" metalness={0.75} roughness={0.28} />
        </mesh>
        <mesh position={[0, 0.115, 0.9]}>
          <boxGeometry args={[0.28, 0.08, 0.16]} />
          <meshStandardMaterial color="#b8c0c8" metalness={0.85} roughness={0.24} />
        </mesh>
        {[-0.46, 0.46].map((x) =>
          Array.from({ length: 14 }, (_, i) => (
            <mesh key={`${x}-${i}`} position={[x, 0.125, -0.82 + i * 0.115]}>
              <boxGeometry args={[0.045, 0.09, 0.045]} />
              <meshStandardMaterial color="#eab308" metalness={0.85} roughness={0.25} />
            </mesh>
          )),
        )}
        <mesh ref={ledSt} position={[0.22, 0.11, 0.42]}>
          <sphereGeometry args={[0.042, 12, 12]} />
          <meshStandardMaterial color={PALET.hijau} emissive={PALET.hijau} emissiveIntensity={1.6} toneMapped={false} />
        </mesh>
        {[0, 1, 2].map((i) => (
          <mesh key={i} ref={(el) => { wifiRing.current[i] = el; }} position={[0.35, 0.28, -1.05]} rotation={[0, -Math.PI / 2, 0]}>
            <torusGeometry args={[0.22, 0.012, 8, 24, Math.PI]} />
            <meshBasicMaterial color={PALET.toska} transparent opacity={0.6} />
          </mesh>
        ))}

        {/* Sub-modul BOM 8.2 + Unit Limbah */}
        <RoundedBox args={[1.9, 0.06, 0.62]} radius={0.02} position={[0, 0.04, 1.48]} castShadow>
          <meshStandardMaterial color={RAMP.toska[900]} roughness={0.55} />
        </RoundedBox>
        {[
          { x: -0.62, c: PALET.hijau },
          { x: -0.2, c: PALET.biru },
          { x: 0.22, c: PALET.teal },
          { x: 0.64, c: STATUS.aerasi.solid },
        ].map((dot, idx) => (
          <mesh key={idx} position={[dot.x, 0.09, 1.48]}>
            <cylinderGeometry args={[0.065, 0.065, 0.05, 14]} />
            <meshStandardMaterial color={dot.c} emissive={dot.c} emissiveIntensity={0.65} />
          </mesh>
        ))}
        {[0, 1, 2].map((idx) => (
          <RoundedBox key={idx} args={[0.58, 0.045, 0.34]} radius={0.015} position={[-0.64 + idx * 0.64, 0.035, -1.92]}>
            <meshStandardMaterial color={MALAM[700]} roughness={0.6} transparent opacity={0.88} />
          </RoundedBox>
        ))}

        <Label
          tampil={label}
          posisi={[0, 0.44, -0.3]}
          judul={`ESP32 (${fw.kolamNama})`}
          sub={fw.terisolasi ? 'DIKARANTINA VLAN!' : `pH ${fw.baca.ph.toFixed(2)} · TDS ${fw.baca.tds.toFixed(0)}`}
          nada={fw.terisolasi ? 'keamanan' : undefined}
        />
        <Label tampil={label} posisi={[0, 0.24, 1.48]} judul="BOM 8.2 · 27 Part" sub="ADS1115 · Sensor · Relay · Corong" kecil />
        <Label tampil={label} posisi={[0, 0.2, -1.92]} judul="Node K2–K4 + Limbah" sub="subnet 192.168.50.0/24" kecil />
      </group>
    </group>
  );
}

// Bagian 2: Link Wi-Fi Local AP + MQTT + Security Proxy & UART 3.3V
function LinkIntegrasi({ fwRef, tampilUart, dipilih, onPilih, label, redup }) {
  const fw = fwRef.current;

  const { kurvaUp, kurvaDown, titikTx, titikRx, titikGnd } = useMemo(() => {
    const aWifi = V(-3.88, 0.24, -1.05);
    const bWifi = V(-0.18, 0.26, -0.95);
    const up = new THREE.CatmullRomCurve3(busur(aWifi, bWifi, 0.78, 20));
    const down = new THREE.CatmullRomCurve3(busur(bWifi.clone().add(V(0, 0, 0.36)), aWifi.clone().add(V(0, 0, 0.36)), 0.45, 20));
    const tx = [V(-3.98, 0.14, 0.35), V(-3.1, 0.14, 0.35), V(-3.1, 0.14, 0.72), V(-0.42, 0.14, 0.72), V(-0.42, 0.18, 0.92)];
    const rx = [V(-0.24, 0.18, 0.92), V(-0.24, 0.16, 1.15), V(-2.95, 0.16, 1.15), V(-2.95, 0.16, 0.52), V(-3.98, 0.16, 0.52)];
    const gnd = [V(-3.98, 0.08, 0.68), V(-2.8, 0.08, 0.68), V(-2.8, 0.08, 1.42), V(-0.04, 0.08, 1.42), V(-0.04, 0.16, 0.92)];
    return { kurvaUp: up, kurvaDown: down, titikTx: tx, titikRx: rx, titikGnd: gnd };
  }, []);

  const geoUp = useMemo(() => new THREE.TubeGeometry(kurvaUp, 40, 0.014, 8, false), [kurvaUp]);
  const geoDown = useMemo(() => new THREE.TubeGeometry(kurvaDown, 40, 0.014, 8, false), [kurvaDown]);
  useEffect(() => () => { geoUp.dispose(); geoDown.dispose(); }, [geoUp, geoDown]);

  const mqttJalan = () => !fwRef.current.mpuHang && !fwRef.current.terisolasi && fwRef.current.integrasiMode === 'mqtt';
  const uartJalan = () => !fwRef.current.mpuHang && fwRef.current.integrasiMode === 'uart';
  const sorotWifi = dipilih === 'link_wifi_mqtt';
  const sorotUart = dipilih === 'link_uart_backup';
  const opWifi = redup ? 0.22 : (fw.mpuHang || fw.terisolasi) ? 0.25 : fw.integrasiMode === 'mqtt' ? 0.9 : 0.3;

  return (
    <group>
      <group onClick={(e) => { e.stopPropagation(); onPilih('link_wifi_mqtt'); }} {...kursor}>
        <mesh geometry={geoUp}>
          <meshStandardMaterial
            color={fw.terisolasi ? STATUS.keamanan.solid : PALET.toska}
            emissive={fw.terisolasi ? STATUS.keamanan.solid : PALET.toska}
            emissiveIntensity={sorotWifi ? 1.4 : (fw.mpuHang || fw.terisolasi) ? 0.12 : 0.65}
            transparent
            opacity={opWifi}
          />
        </mesh>
        <mesh geometry={geoDown}>
          <meshStandardMaterial
            color={fw.feedLocked ? STATUS.cleaning.solid : STATUS.ph.solid}
            emissive={fw.feedLocked ? STATUS.cleaning.solid : STATUS.ph.solid}
            emissiveIntensity={sorotWifi ? 1.4 : fw.mpuHang ? 0.08 : 0.65}
            transparent
            opacity={opWifi}
          />
        </mesh>
        <Aliran kurva={kurvaUp} n={14} warna={RAMP.toska[200]} aktif={mqttJalan} kecepatan={0.34} ukuran={0.04} />
        <Aliran kurva={kurvaDown} n={14} warna={fw.feedLocked ? STATUS.cleaning.solid : STATUS.ph.solid} aktif={mqttJalan} kecepatan={0.3} ukuran={0.038} />
        <Label
          tampil={label}
          posisi={[-1.95, 1.18, -1.0]}
          judul={fw.mpuHang ? 'MQTT TERHENTI (MPU HANG)' : fw.terisolasi ? 'ACL DIBLOKIR (KARANTINA)' : 'Wi-Fi Privat · MQTT + Proxy'}
          sub="tambak/+/sensor ↑ | cmd ↓"
          kecil
          nada={fw.mpuHang || fw.terisolasi ? 'cleaning' : 'teal'}
        />
      </group>

      {(tampilUart || fw.integrasiMode === 'uart') && (
        <group onClick={(e) => { e.stopPropagation(); onPilih('link_uart_backup'); }} {...kursor}>
          <Kabel titik={titikTx} warna={PALET.hijau} radius={sorotUart ? 0.017 : 0.012} ortogonal dupont redup={redup} sorot={sorotUart} aktif={uartJalan} />
          <Kabel titik={titikRx} warna={PALET.biru} radius={sorotUart ? 0.017 : 0.012} ortogonal dupont redup={redup} sorot={sorotUart} aktif={uartJalan} />
          <Kabel titik={titikGnd} warna="#475569" radius={0.01} ortogonal dupont redup={redup || !sorotUart} />
          <Label
            tampil={label}
            posisi={[-1.9, 0.42, 1.38]}
            judul="UART 3.3V (Bench-Test)"
            sub="GPIO17→D0 · GPIO16←D1"
            kecil
            nada={fw.integrasiMode === 'uart' ? 'normal' : undefined}
          />
        </group>
      )}
    </group>
  );
}

// Bagian 3: Board 3D Arduino UNO Q 4GB (Dual-Brain Smart Security Gateway)
function BoardUnoQ4GB({ fwRef, dipilih, onPilih, label, redup }) {
  const matrixTex = useTeksturLedMatrix(fwRef);
  const mpuGlow = useRef();
  const mcuGlow = useRef();
  const rgbMpu = useRef();
  const rgbMcu = useRef();
  const wifiRing = useRef([]);
  const fw = fwRef.current;

  const kurvaBridge = useMemo(
    () => new THREE.CatmullRomCurve3([V(-0.36, 0.24, -0.02), V(0.12, 0.36, 0.14), V(0.56, 0.24, 0.32)]),
    [],
  );
  const kurvaBridgeBalik = useMemo(
    () => new THREE.CatmullRomCurve3([V(0.56, 0.24, 0.44), V(0.12, 0.34, 0.3), V(-0.36, 0.24, 0.14)]),
    [],
  );
  const geoBridge1 = useMemo(() => new THREE.TubeGeometry(kurvaBridge, 24, 0.016, 8, false), [kurvaBridge]);
  const geoBridge2 = useMemo(() => new THREE.TubeGeometry(kurvaBridgeBalik, 24, 0.014, 8, false), [kurvaBridgeBalik]);
  useEffect(() => () => { geoBridge1.dispose(); geoBridge2.dispose(); }, [geoBridge1, geoBridge2]);

  useFrame(({ clock }) => {
    const f = fwRef.current;
    const t = clock.elapsedTime;
    if (mpuGlow.current) {
      mpuGlow.current.material.color.set(f.mpuHang ? STATUS.cleaning.solid : PALET.biru);
      mpuGlow.current.material.opacity = f.mpuHang ? 0.25 + 0.35 * (Math.sin(t * 9) > 0 ? 1 : 0) : 0.55;
    }
    if (mcuGlow.current) {
      mcuGlow.current.material.color.set(f.feedLocked || f.mpuHang ? STATUS.aerasi.solid : PALET.hijau);
      mcuGlow.current.material.opacity = 0.72 + 0.18 * Math.sin(t * 4);
    }
    if (rgbMpu.current) {
      rgbMpu.current.material.emissive.set(f.mpuHang ? STATUS.cleaning.solid : PALET.biru);
      rgbMpu.current.material.emissiveIntensity = f.mpuHang ? (Math.sin(t * 10) > 0 ? 2.4 : 0.1) : 1.8;
    }
    if (rgbMcu.current) {
      rgbMcu.current.material.emissive.set(f.feedLocked || f.mpuHang ? STATUS.cleaning.solid : PALET.hijau);
      rgbMcu.current.material.emissiveIntensity = 2.0;
    }
    wifiRing.current.forEach((r, i) => {
      if (!r) return;
      r.visible = !f.mpuHang;
      const u = (t * 1.2 + i / 3) % 1;
      r.scale.setScalar(0.45 + u * 1.35);
      r.material.opacity = (1 - u) * 0.65;
    });
  });

  const bridgeJalan = () => !fwRef.current.mpuHang;

  return (
    <group position={[1.15, 0, 0.05]} scale={redup ? 0.96 : 1}>
      {/* PCB Arduino UNO Q dark-teal (selaras palet --toska-800) */}
      <RoundedBox args={[3.16, 0.09, 2.34]} radius={0.03} position={[0, 0.06, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={RAMP.toska[800]} roughness={0.44} metalness={0.08} />
      </RoundedBox>
      <RoundedBox args={[2.16, 0.14, 0.14]} radius={0.01} position={[0.18, 0.15, -1.03]} castShadow>
        <meshStandardMaterial color="#111827" roughness={0.5} />
      </RoundedBox>
      {Array.from({ length: 16 }, (_, i) => (
        <mesh key={`top-${i}`} position={[-0.8 + i * 0.13, 0.225, -1.03]}>
          <boxGeometry args={[0.045, 0.03, 0.045]} />
          <meshStandardMaterial color="#eab308" metalness={0.85} roughness={0.25} />
        </mesh>
      ))}
      <RoundedBox args={[1.92, 0.14, 0.14]} radius={0.01} position={[0.28, 0.15, 1.03]} castShadow>
        <meshStandardMaterial color="#111827" roughness={0.5} />
      </RoundedBox>
      {Array.from({ length: 14 }, (_, i) => (
        <mesh key={`bot-${i}`} position={[-0.6 + i * 0.135, 0.225, 1.03]}>
          <boxGeometry args={[0.045, 0.03, 0.045]} />
          <meshStandardMaterial color="#eab308" metalness={0.85} roughness={0.25} />
        </mesh>
      ))}

      {/* USB-C PD */}
      <group position={[-1.56, 0.14, 0.56]} onClick={(e) => { e.stopPropagation(); onPilih('unoq_usbc'); }} {...kursor}>
        <CincinSorot aktif={dipilih === 'unoq_usbc'} ukuran={[0.55, 0.6]} warna={PALET.biru} />
        <RoundedBox args={[0.32, 0.14, 0.34]} radius={0.025} castShadow>
          <meshStandardMaterial color="#cbd5e1" metalness={0.88} roughness={0.22} />
        </RoundedBox>
        <Label tampil={label} posisi={[-0.22, 0.32, 0.22]} judul="USB-C 5V/3A" sub="BOM 8.1" kecil />
      </group>

      {/* Wi-Fi 5 WCBN3536A */}
      <group position={[-1.12, 0.13, -0.58]} onClick={(e) => { e.stopPropagation(); onPilih('unoq_wifi'); }} {...kursor}>
        <CincinSorot aktif={dipilih === 'unoq_wifi'} ukuran={[0.82, 0.72]} warna={PALET.toska} />
        <RoundedBox args={[0.58, 0.09, 0.52]} radius={0.015} castShadow>
          <meshStandardMaterial color="#d8dee9" metalness={0.86} roughness={0.24} />
        </RoundedBox>
        {[0, 1, 2].map((i) => (
          <mesh key={i} ref={(el) => { wifiRing.current[i] = el; }} position={[0, 0.22, 0]} rotation-x={Math.PI / 2}>
            <torusGeometry args={[0.24, 0.012, 8, 28]} />
            <meshBasicMaterial color={PALET.toska} transparent opacity={0.55} />
          </mesh>
        ))}
        <Label tampil={label} posisi={[-0.1, 0.44, -0.18]} judul="Wi-Fi 5 AP + WAN" sub={fw.internetOnline ? `${fw.mbpsWan.toFixed(1)} Mbps` : 'MODE OFFLINE'} kecil nada={fw.internetOnline ? 'teal' : 'aerasi'} />
      </group>

      {/* MPU Qualcomm Dragonwing QRB2210 (Edge AI + Smart Security Gateway) */}
      <group position={[-0.42, 0.14, 0.08]} onClick={(e) => { e.stopPropagation(); onPilih('unoq_mpu'); }} {...kursor}>
        <CincinSorot aktif={dipilih === 'unoq_mpu'} ukuran={[1.15, 1.15]} warna={PALET.biru} />
        <mesh ref={mpuGlow} position={[0, -0.028, 0]} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[0.88, 0.88]} />
          <meshBasicMaterial color={PALET.biru} transparent opacity={0.5} />
        </mesh>
        <RoundedBox args={[0.74, 0.1, 0.74]} radius={0.015} castShadow>
          <meshStandardMaterial color="#141c27" roughness={0.38} metalness={0.25} />
        </RoundedBox>
        <RoundedBox args={[0.38, 0.075, 0.26]} radius={0.01} position={[-0.18, -0.01, 0.56]} castShadow>
          <meshStandardMaterial color="#1e293b" roughness={0.42} />
        </RoundedBox>
        <RoundedBox args={[0.3, 0.075, 0.26]} radius={0.01} position={[0.24, -0.01, 0.56]} castShadow>
          <meshStandardMaterial color="#1e293b" roughness={0.42} />
        </RoundedBox>
        <Label
          tampil={label}
          posisi={[0, 0.42, 0.12]}
          judul="MPU QRB2210 (Linux)"
          sub={fw.mpuHang ? 'REBOOT / HANG!' : 'Edge AI · Security GW · SQLite'}
          kecil
          nada={fw.mpuHang ? 'cleaning' : 'limbah'}
        />
      </group>

      {/* Internal Bridge Bus (arduino-router MessagePack-RPC) */}
      <group onClick={(e) => { e.stopPropagation(); onPilih('unoq_bridge'); }} {...kursor}>
        <mesh geometry={geoBridge1}>
          <meshStandardMaterial color={fw.mpuHang ? STATUS.cleaning.solid : PALET.biru} emissive={fw.mpuHang ? STATUS.cleaning.solid : PALET.biru} emissiveIntensity={dipilih === 'unoq_bridge' ? 1.8 : fw.mpuHang ? 0.15 : 0.9} />
        </mesh>
        <mesh geometry={geoBridge2}>
          <meshStandardMaterial color={fw.mpuHang ? STATUS.cleaning.solid : PALET.hijau} emissive={fw.mpuHang ? STATUS.cleaning.solid : PALET.hijau} emissiveIntensity={dipilih === 'unoq_bridge' ? 1.8 : fw.mpuHang ? 0.15 : 0.8} />
        </mesh>
        <Aliran kurva={kurvaBridge} n={8} warna={RAMP.biru[300]} aktif={bridgeJalan} kecepatan={0.62} ukuran={0.028} />
        <Aliran kurva={kurvaBridgeBalik} n={8} warna={RAMP.hijau[300]} aktif={bridgeJalan} kecepatan={0.55} ukuran={0.025} />
        <Label tampil={label} posisi={[0.14, 0.64, 0.18]} judul="Bridge RPC" sub={fw.mpuHang ? 'TIMEOUT' : 'MPU ↔ STM32'} kecil nada={fw.mpuHang ? 'cleaning' : 'limbah'} />
      </group>

      {/* 8×13 Blue LED Matrix */}
      <group position={[0.68, 0.135, -0.45]} onClick={(e) => { e.stopPropagation(); onPilih('unoq_led_matrix'); }} {...kursor}>
        <CincinSorot aktif={dipilih === 'unoq_led_matrix'} ukuran={[1.28, 0.84]} warna={PALET.biru} />
        <RoundedBox args={[1.14, 0.06, 0.7]} radius={0.015} castShadow>
          <meshStandardMaterial color="#09131e" roughness={0.25} />
        </RoundedBox>
        <mesh position={[0, 0.034, 0]} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[1.04, 0.62]} />
          <meshBasicMaterial map={matrixTex} toneMapped={false} />
        </mesh>
        <Label tampil={label} posisi={[0, 0.28, -0.46]} judul="8×13 Matrix" sub="STM32 onboard" kecil />
      </group>

      {/* MCU STM32U585 (Real-Time Safety Controller) */}
      <group position={[0.72, 0.14, 0.42]} onClick={(e) => { e.stopPropagation(); onPilih('unoq_mcu'); }} {...kursor}>
        <CincinSorot aktif={dipilih === 'unoq_mcu'} ukuran={[0.92, 0.92]} warna={PALET.hijau} />
        <mesh ref={mcuGlow} position={[0, -0.028, 0]} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[0.74, 0.74]} />
          <meshBasicMaterial color={PALET.hijau} transparent opacity={0.68} />
        </mesh>
        <RoundedBox args={[0.56, 0.09, 0.56]} radius={0.012} castShadow>
          <meshStandardMaterial color="#111827" roughness={0.4} metalness={0.25} />
        </RoundedBox>
        <Label tampil={label} posisi={[0.04, 0.36, 0.22]} judul="MCU STM32U585" sub={fw.mpuHang ? 'FAILSAFE AKTIF!' : 'Zephyr · 160 MHz'} kecil nada={fw.mpuHang ? 'aerasi' : 'normal'} />
      </group>

      <mesh ref={rgbMpu} position={[-0.95, 0.13, 0.72]}>
        <boxGeometry args={[0.09, 0.04, 0.09]} />
        <meshStandardMaterial color={PALET.biru} emissive={PALET.biru} emissiveIntensity={1.8} toneMapped={false} />
      </mesh>
      <mesh ref={rgbMcu} position={[1.24, 0.13, 0.72]}>
        <boxGeometry args={[0.09, 0.04, 0.09]} />
        <meshStandardMaterial color={PALET.hijau} emissive={PALET.hijau} emissiveIntensity={2.0} toneMapped={false} />
      </mesh>

      <Label tampil={label} posisi={[0, 0.16, 1.56]} judul="Master Smart Security Gateway" sub="Arduino UNO Q 4GB · 3.3V Logic ONLY" kecil />
    </group>
  );
}

// Bagian 4: Periferal STM32 BOM 8.1 (Layar TFT 3,5–5", Tombol D4, Buzzer D5, 4 LED FR-15 D6–D9) & Cloud
function PeriferalGateway({ fwRef, tftTex, dipilih, onPilih, onFeed, label, redup }) {
  const tombol = useRef();
  const ledRefs = useRef({});
  const buzzRing = useRef([]);
  const yBtn = useRef(0.24);
  const fw = fwRef.current;

  const { kTft, kBtn, kBuz, kLed, kurvaCloud } = useMemo(() => {
    const tft = [V(2.68, 0.15, -0.17), V(3.4, 0.15, -0.17), V(3.4, 0.15, -0.12), V(3.9, 0.14, -0.12)];
    const btn = [V(1.65, 0.22, -0.98), V(1.65, 0.22, -1.32), V(3.12, 0.22, -1.32), V(3.12, 0.14, 1.38), V(3.95, 0.14, 1.38)];
    const buz = [V(1.78, 0.22, -0.98), V(1.78, 0.22, -1.42), V(3.24, 0.22, -1.42), V(3.24, 0.14, 1.48), V(5.3, 0.14, 1.48)];
    const led = [V(1.91, 0.22, -0.98), V(1.91, 0.22, -1.52), V(3.36, 0.22, -1.52), V(3.36, 0.14, 2.28), V(3.85, 0.14, 2.28)];
    const cloud = new THREE.CatmullRomCurve3(busur(V(0.05, 0.28, -0.52), V(4.75, 0.36, -1.96), 1.05, 22));
    return { kTft: tft, kBtn: btn, kBuz: buz, kLed: led, kurvaCloud: cloud };
  }, []);

  const geoCloud = useMemo(() => new THREE.TubeGeometry(kurvaCloud, 36, 0.011, 8, false), [kurvaCloud]);
  useEffect(() => () => geoCloud.dispose(), [geoCloud]);

  useFrame(({ clock }, dt) => {
    const f = fwRef.current;
    const t = clock.elapsedTime;
    const targetY = f.tombolTertekan ? 0.18 : 0.24;
    yBtn.current += (targetY - yBtn.current) * (1 - Math.exp(-18 * dt));
    if (tombol.current) tombol.current.position.y = yBtn.current;

    const kedip = Math.sin(t * 10) > 0;
    const statusLed = {
      normal: f.ledGw.normal,
      warning: f.ledGw.warning,
      lockout: f.ledGw.lockout || f.mpuHang,
      security: f.ledGw.security && kedip,
    };
    Object.entries(statusLed).forEach(([k, on]) => {
      const m = ledRefs.current[k];
      if (m) m.material.emissiveIntensity = on ? 3.2 : 0.08;
    });

    buzzRing.current.forEach((r, i) => {
      if (!r) return;
      r.visible = f.buzzer;
      const u = (t * 2.5 + i / 3) % 1;
      r.position.y = 0.28 + u * 0.42;
      r.scale.setScalar(0.5 + u * 1.45);
      r.material.opacity = (1 - u) * 0.8;
    });
  });

  const cloudJalan = () => !fwRef.current.mpuHang && fwRef.current.internetOnline;
  const LED_LIST = [
    { id: 'normal', x: -0.66, warna: WARNA_LED_GW.normal, label: 'D6' },
    { id: 'warning', x: -0.22, warna: WARNA_LED_GW.warning, label: 'D7' },
    { id: 'lockout', x: 0.22, warna: WARNA_LED_GW.lockout, label: 'D8' },
    { id: 'security', x: 0.66, warna: WARNA_LED_GW.security, label: 'D9' },
  ];

  return (
    <group>
      <Kabel titik={kTft} warna={PALET.biru} radius={0.014} ortogonal dupont redup={redup} sorot={dipilih === 'gw_tft_display'} aktif={() => !fwRef.current.mpuHang} />
      <Kabel titik={kBtn} warna={STATUS.cleaning.solid} radius={0.011} ortogonal dupont redup={redup} sorot={dipilih === 'gw_btn_feed'} aktif={() => fwRef.current.tombolTertekan} />
      <Kabel titik={kBuz} warna={STATUS.panen.solid} radius={0.011} ortogonal dupont redup={redup} sorot={dipilih === 'gw_buzzer'} aktif={() => fwRef.current.buzzer} />
      <Kabel titik={kLed} warna={PALET.hijau} radius={0.011} ortogonal dupont redup={redup} sorot={dipilih === 'gw_led_status'} aktif={() => fwRef.current.ledGw.lockout || fwRef.current.ledGw.security} />

      {/* Jalur Cloud Bridge Vercel/Railway (Dual Online/Offline) */}
      <mesh geometry={geoCloud}>
        <meshStandardMaterial
          color={fw.internetOnline ? PALET.hijau : STATUS.aerasi.solid}
          emissive={fw.internetOnline ? PALET.hijau : STATUS.aerasi.solid}
          emissiveIntensity={fw.mpuHang ? 0.06 : fw.internetOnline ? 0.65 : 0.25}
          transparent
          opacity={redup || fw.mpuHang ? 0.2 : fw.internetOnline ? 0.78 : 0.35}
        />
      </mesh>
      <Aliran kurva={kurvaCloud} n={10} warna={RAMP.hijau[300]} aktif={cloudJalan} kecepatan={0.28} ukuran={0.032} />

      {/* 1. Cloud Web Digital Twin & HP/Tablet (Kanan Atas) */}
      <group position={[4.75, 0.06, -1.96]} onClick={(e) => { e.stopPropagation(); onPilih('gw_cloud_twin'); }} {...kursor}>
        <CincinSorot aktif={dipilih === 'gw_cloud_twin'} ukuran={[1.8, 1.15]} warna={PALET.hijau} />
        <RoundedBox args={[1.55, 0.08, 0.92]} radius={0.04} castShadow>
          <meshStandardMaterial color="#162A26" roughness={0.35} metalness={0.3} />
        </RoundedBox>
        <mesh position={[0, 0.044, 0]} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[1.38, 0.76]} />
          <meshStandardMaterial
            color={fw.mpuHang ? '#2b1014' : fw.internetOnline ? MALAM[800] : '#2e2208'}
            emissive={fw.mpuHang ? STATUS.cleaning.ink : fw.internetOnline ? PALET.biru : STATUS.aerasi.ink}
            emissiveIntensity={0.55}
          />
        </mesh>
        <Label
          tampil={label}
          posisi={[0, 0.34, -0.58]}
          judul="Web Digital Twin (Rp0)"
          sub={fw.mpuHang ? 'Menunggu MPU…' : fw.internetOnline ? 'Mirror gratis · tanpa langganan' : `100% Lokal UNO Q · ${fw.cloudAntrean} antre`}
          kecil
          nada={fw.mpuHang ? 'cleaning' : fw.internetOnline ? 'normal' : 'aerasi'}
        />
      </group>

      {/* 2. Layar LCD/TFT 3,5–5 Inci (BOM 8.1 · FR-13..FR-15) */}
      <group position={[4.75, 0, -0.05]} onClick={(e) => { e.stopPropagation(); onPilih('gw_tft_display'); }} {...kursor}>
        <CincinSorot aktif={dipilih === 'gw_tft_display'} ukuran={[2.25, 1.62]} warna={PALET.biru} />
        <RoundedBox args={[2.06, 0.09, 1.42]} radius={0.025} position-y={0.06} castShadow>
          <meshStandardMaterial color="#132A22" roughness={0.4} />
        </RoundedBox>
        <mesh position={[0, 0.11, 0]} castShadow>
          <boxGeometry args={[1.9, 0.04, 1.26]} />
          <meshStandardMaterial color={MALAM[900]} roughness={0.2} />
        </mesh>
        <mesh position={[0, 0.135, 0]} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[1.82, 1.18]} />
          <meshBasicMaterial map={tftTex} toneMapped={false} />
        </mesh>
        <Label tampil={label} posisi={[0, 0.36, -0.82]} judul={`Layar TFT ${fw.layarId.replace('.', ',')}" (FR-13)`} sub="Multi-kolam · FSM · Online/Mbps" kecil nada="limbah" />
      </group>

      {/* 3. Tombol Fisik Manual Feed D4 STM32 */}
      <group position={[4.15, 0, 1.38]} onClick={(e) => { e.stopPropagation(); onPilih('gw_btn_feed'); }} {...kursor}>
        <CincinSorot aktif={dipilih === 'gw_btn_feed'} ukuran={[0.85, 0.85]} warna={STATUS.cleaning.solid} />
        <RoundedBox args={[0.56, 0.15, 0.56]} radius={0.025} position-y={0.09} castShadow>
          <meshStandardMaterial color="#1f2937" roughness={0.48} />
        </RoundedBox>
        <mesh ref={tombol} position-y={0.24} castShadow onClick={(e) => { e.stopPropagation(); onFeed(); }}>
          <cylinderGeometry args={[0.19, 0.21, 0.14, 24]} />
          <meshStandardMaterial color={STATUS.cleaning.solid} emissive={STATUS.cleaning.ink} emissiveIntensity={0.4} roughness={0.3} />
        </mesh>
        <Label tampil={label} posisi={[0, 0.5, -0.18]} judul="Klik: MANUAL FEED" sub="D4 STM32 (< 200 ms)" kecil nada="cleaning" />
      </group>

      {/* 4. Buzzer Alarm 1200 Hz D5 STM32 */}
      <group position={[5.42, 0, 1.48]} onClick={(e) => { e.stopPropagation(); onPilih('gw_buzzer'); }} {...kursor}>
        <CincinSorot aktif={dipilih === 'gw_buzzer'} ukuran={[0.75, 0.75]} warna={STATUS.panen.solid} />
        <mesh position-y={0.14} castShadow>
          <cylinderGeometry args={[0.25, 0.25, 0.24, 28]} />
          <meshStandardMaterial color="#171717" roughness={0.4} />
        </mesh>
        <mesh position-y={0.265} rotation-x={-Math.PI / 2}>
          <ringGeometry args={[0.045, 0.1, 20]} />
          <meshStandardMaterial color="#d4d4d8" metalness={0.6} />
        </mesh>
        {[0, 1, 2].map((i) => (
          <mesh key={i} ref={(el) => { buzzRing.current[i] = el; }} rotation-x={Math.PI / 2} visible={false}>
            <torusGeometry args={[0.2, 0.014, 8, 24]} />
            <meshBasicMaterial color={STATUS.cleaning.solid} transparent opacity={0.8} />
          </mesh>
        ))}
        <Label tampil={label} posisi={[0.05, 0.46, 0.18]} judul="Buzzer 1200 Hz" sub="D5 STM32" kecil />
      </group>

      {/* 5. 4 LED Indikator Status PRD FR-15 (D6 Normal · D7 Warning · D8 Lockout · D9 Security) */}
      <group position={[4.75, 0, 2.28]} onClick={(e) => { e.stopPropagation(); onPilih('gw_led_status'); }} {...kursor}>
        <CincinSorot aktif={dipilih === 'gw_led_status'} ukuran={[1.95, 0.65]} warna={PALET.hijau} />
        <RoundedBox args={[1.82, 0.07, 0.46]} radius={0.02} position-y={0.04} castShadow>
          <meshStandardMaterial color={MALAM[700]} roughness={0.5} />
        </RoundedBox>
        {LED_LIST.map((l) => (
          <group key={l.id} position={[l.x, 0, 0]}>
            <mesh position-y={0.1}>
              <cylinderGeometry args={[0.1, 0.1, 0.04, 16]} />
              <meshStandardMaterial color="#1e293b" />
            </mesh>
            <mesh ref={(el) => { ledRefs.current[l.id] = el; }} position-y={0.2} castShadow>
              <capsuleGeometry args={[0.085, 0.07, 8, 16]} />
              <meshStandardMaterial color={l.warna} emissive={l.warna} emissiveIntensity={0.08} roughness={0.2} toneMapped={false} />
            </mesh>
          </group>
        ))}
        <Label
          tampil={label}
          posisi={[0, 0.45, 0.25]}
          judul="4 LED Status FR-15 (D6–D9)"
          sub="Normal · Warning · Lockout · Security"
          kecil
          nada={fw.ledGw.security ? 'keamanan' : fw.ledGw.lockout ? 'cleaning' : fw.ledGw.warning ? 'aerasi' : 'normal'}
        />
      </group>
    </group>
  );
}

export default function SceneGateway({
  fwRef, tftTex, dipilih, filterGrup, tampilUart, label, onPilihPart, onPilihGrup, onFeed,
}) {
  useEffect(() => () => { document.body.style.cursor = ''; }, []);

  return (
    <group>
      <MejaGateway filterGrup={filterGrup} onPilihGrup={onPilihGrup} label={label} />
      <NodeEsp32Modul
        fwRef={fwRef}
        dipilih={dipilih}
        onPilih={onPilihPart}
        label={label && (!filterGrup || filterGrup === 'esp32')}
        redup={Boolean(filterGrup && filterGrup !== 'esp32')}
      />
      <LinkIntegrasi
        fwRef={fwRef}
        tampilUart={tampilUart}
        dipilih={dipilih}
        onPilih={onPilihPart}
        label={label && (!filterGrup || filterGrup === 'link')}
        redup={Boolean(filterGrup && filterGrup !== 'link')}
      />
      <BoardUnoQ4GB
        fwRef={fwRef}
        dipilih={dipilih}
        onPilih={onPilihPart}
        label={label && (!filterGrup || filterGrup === 'unoq')}
        redup={Boolean(filterGrup && filterGrup !== 'unoq')}
      />
      <PeriferalGateway
        fwRef={fwRef}
        tftTex={tftTex}
        dipilih={dipilih}
        onPilih={onPilihPart}
        onFeed={onFeed}
        label={label && (!filterGrup || filterGrup === 'periferal')}
        redup={Boolean(filterGrup && filterGrup !== 'periferal')}
      />
    </group>
  );
}

export const KAMERA_GATEWAY = {
  overview: { pos: [0.35, 7.0, 7.8], target: [0.35, 0.1, 0.15] },
  atas: { pos: [0.35, 10.8, 0.9], target: [0.35, 0, 0.15] },
  esp32: { pos: [-4.4, 3.8, 4.1], target: [-4.4, 0.1, 0.0] },
  link: { pos: [-1.85, 3.8, 4.3], target: [-1.85, 0.25, 0.0] },
  unoq: { pos: [1.15, 3.5, 3.8], target: [1.15, 0.15, 0.05] },
  bridge: { pos: [1.3, 2.35, 2.55], target: [1.25, 0.18, 0.15] },
  periferal: { pos: [4.85, 3.8, 4.4], target: [4.65, 0.15, 0.4] },
};

export { GRUP_GW, MODUL_GW };
