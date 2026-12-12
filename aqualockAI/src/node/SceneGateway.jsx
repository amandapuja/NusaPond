// =============================================================
// SceneGateway.jsx — Skematik 3D Bagian 2: Integrasi Sensor Node
// ESP32 ↔ Master Gateway Arduino UNO Q 4GB (Dual-Brain:
// Qualcomm Dragonwing™ QRB2210 Linux + STM32U585 Zephyr OS)
// Referensi: https://store-usa.arduino.cc/products/uno-q-4gb
// =============================================================
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { Aliran, Kabel, Label, V, busur, kursor } from './bagian3d.jsx';
import { GRUP_GW, MODUL_GW } from './gatewayData.js';

// ---------- Tekstur Live 8×13 Blue LED Matrix Onboard UNO Q ----------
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
    const kunci = `${mode}|${fw.mpuHang ? kedip : 0}|${fw.buzzer ? 1 : 0}`;
    if (kunci === kunciRef.current) return;
    kunciRef.current = kunci;

    const c = kanvas.getContext('2d');
    c.fillStyle = '#04101a';
    c.fillRect(0, 0, kanvas.width, kanvas.height);

    const grid = MATRIX_POLA[mode];
    const menyala = !(fw.mpuHang && kedip === 1);
    const warnaOn = mode === 'HANG' ? '#f87171' : '#38bdf8';
    const glowOn = mode === 'HANG' ? '#ef4444' : '#0ea5e9';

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
          c.fillStyle = '#0d2638';
        }
        c.fill();
      }
    }
    c.shadowBlur = 0;
    tekstur.needsUpdate = true;
  });

  return tekstur;
}

// ---------- Zona Meja Kerja ESD ----------
const ZONA_GW = [
  { id: 'esp32', judul: '1. NODE SENSOR ESP32', x: -4.45, z: 0.1, w: 2.7, d: 5.5, warna: '#00969B' },
  { id: 'link', judul: '2. LINK WI-FI MQTT / UART', x: -1.85, z: 0.1, w: 2.1, d: 5.5, warna: '#22d3ee' },
  { id: 'unoq', judul: '3. ARDUINO UNO Q 4GB (DUAL-BRAIN)', x: 1.15, z: 0.1, w: 3.6, d: 5.5, warna: '#0E75BB' },
  { id: 'periferal', judul: '4. PERIFERAL STM32 & DASHBOARD', x: 4.65, z: 0.1, w: 2.9, d: 5.5, warna: '#EF4444' },
];

function CincinSorot({ aktif, ukuran = [1.0, 1.0], warna = '#38bdf8' }) {
  if (!aktif) return null;
  return (
    <mesh position-y={0.018} rotation-x={-Math.PI / 2}>
      <planeGeometry args={[ukuran[0], ukuran[1]]} />
      <meshBasicMaterial color={warna} transparent opacity={0.28} depthWrite={false} />
    </mesh>
  );
}

function MejaGateway({ filterGrup, onPilihGrup, label }) {
  return (
    <group>
      <RoundedBox args={[13.2, 0.08, 7.6]} radius={0.05} position={[0.25, -0.04, 0.15]} receiveShadow>
        <meshStandardMaterial color="#081624" roughness={0.84} metalness={0.06} />
      </RoundedBox>
      <gridHelper args={[12.6, 32, '#163854', '#0f2538']} position={[0.25, 0.004, 0.15]} />

      {ZONA_GW.map((z) => {
        const aktif = !filterGrup || filterGrup === z.id;
        return (
          <group key={z.id} position={[z.x, 0.008, z.z]}>
            <mesh
              rotation-x={-Math.PI / 2}
              onClick={(e) => { e.stopPropagation(); onPilihGrup(filterGrup === z.id ? null : z.id); }}
              {...kursor}
            >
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

// ---------- Bagian Kiri: Modul Sensor Node ESP32 DevKitC V4 ----------
function NodeEsp32Modul({ fwRef, dipilih, onPilih, label, redup }) {
  const ledSt = useRef();
  const wifiRing = useRef([]);
  const fw = fwRef.current;

  useFrame(({ clock }) => {
    const f = fwRef.current;
    const t = clock.elapsedTime;
    if (ledSt.current) {
      ledSt.current.material.emissive.set(f.feedLocked || f.mpuHang ? '#ef4444' : '#10b981');
      ledSt.current.material.emissiveIntensity = 1.4 + 0.6 * Math.sin(t * 5);
    }
    wifiRing.current.forEach((r, i) => {
      if (!r) return;
      const on = !f.mpuHang && f.integrasiMode === 'mqtt';
      r.visible = on;
      const u = (t * 1.1 + i / 3) % 1;
      r.scale.setScalar(0.5 + u * 1.3);
      r.material.opacity = (1 - u) * 0.7;
    });
  });

  return (
    <group position={[-4.45, 0, -0.05]} scale={redup ? 0.95 : 1}>
      <group onClick={(e) => { e.stopPropagation(); onPilih('esp32_link'); }} {...kursor}>
        <CincinSorot aktif={dipilih === 'esp32_link'} ukuran={[2.1, 3.1]} warna="#00969B" />

        {/* PCB ESP32 DevKitC V4 */}
        <RoundedBox args={[1.12, 0.07, 2.08]} radius={0.02} position={[0, 0.06, -0.15]} castShadow receiveShadow>
          <meshStandardMaterial color="#162231" roughness={0.48} />
        </RoundedBox>
        {/* RF Shield ESP-WROOM-32 */}
        <RoundedBox args={[0.7, 0.11, 0.8]} radius={0.015} position={[0, 0.145, -0.62]} castShadow>
          <meshStandardMaterial color="#cfd7e0" metalness={0.85} roughness={0.25} />
        </RoundedBox>
        {/* Antena PCB Wi-Fi 2.4 GHz */}
        <mesh position={[0, 0.098, -1.08]}>
          <boxGeometry args={[0.56, 0.018, 0.14]} />
          <meshStandardMaterial color="#d4a017" metalness={0.75} roughness={0.28} />
        </mesh>
        {/* Micro-USB */}
        <mesh position={[0, 0.115, 0.9]}>
          <boxGeometry args={[0.28, 0.08, 0.16]} />
          <meshStandardMaterial color="#b8c0c8" metalness={0.85} roughness={0.24} />
        </mesh>
        {/* Header 19 pin kiri & kanan */}
        {[-0.46, 0.46].map((x) =>
          Array.from({ length: 14 }, (_, i) => (
            <mesh key={`${x}-${i}`} position={[x, 0.125, -0.82 + i * 0.115]}>
              <boxGeometry args={[0.045, 0.09, 0.045]} />
              <meshStandardMaterial color="#eab308" metalness={0.85} roughness={0.25} />
            </mesh>
          )),
        )}
        {/* LED Status */}
        <mesh ref={ledSt} position={[0.22, 0.11, 0.42]}>
          <sphereGeometry args={[0.042, 12, 12]} />
          <meshStandardMaterial color="#10b981" emissive="#10b981" emissiveIntensity={1.6} toneMapped={false} />
        </mesh>
        {/* Gelombang Wi-Fi keluar dari antena ESP32 */}
        {[0, 1, 2].map((i) => (
          <mesh key={i} ref={(el) => { wifiRing.current[i] = el; }} position={[0.35, 0.28, -1.05]} rotation={[0, -Math.PI / 2, 0]}>
            <torusGeometry args={[0.22, 0.012, 8, 24, Math.PI]} />
            <meshBasicMaterial color="#22d3ee" transparent opacity={0.6} />
          </mesh>
        ))}

        {/* Sub-kartu ringkas subsistem yang terpasang ke ESP32 */}
        <RoundedBox args={[1.9, 0.06, 0.62]} radius={0.02} position={[0, 0.04, 1.48]} castShadow>
          <meshStandardMaterial color="#0f3247" roughness={0.55} />
        </RoundedBox>
        {[
          { x: -0.62, c: '#22c55e' },
          { x: -0.2, c: '#f97316' },
          { x: 0.22, c: '#eab308' },
          { x: 0.64, c: '#a855f7' },
        ].map((dot, idx) => (
          <mesh key={idx} position={[dot.x, 0.09, 1.48]}>
            <cylinderGeometry args={[0.065, 0.065, 0.05, 14]} />
            <meshStandardMaterial color={dot.c} emissive={dot.c} emissiveIntensity={0.65} />
          </mesh>
        ))}
        {/* Modul klaster bayangan (Kolam 2, 3, 4) */}
        {[0, 1, 2].map((idx) => (
          <RoundedBox key={idx} args={[0.58, 0.045, 0.34]} radius={0.015} position={[-0.64 + idx * 0.64, 0.035, -1.92]}>
            <meshStandardMaterial color="#112b3d" roughness={0.6} transparent opacity={0.85} />
          </RoundedBox>
        ))}

        <Label tampil={label} posisi={[0, 0.44, -0.3]} judul="ESP32 Node (K1)" sub={`pH ${fw.baca.ph.toFixed(2)} · TDS ${fw.baca.tds.toFixed(0)} ppm`} />
        <Label tampil={label} posisi={[0, 0.24, 1.48]} judul="25 Part Wokwi" sub="Sensor · Servo · 4× Relay" kecil />
        <Label tampil={label} posisi={[0, 0.2, -1.92]} judul="Node K2 · K3 · K4" sub="skala klaster MQTT" kecil />
      </group>
    </group>
  );
}

// ---------- Bagian Tengah-Kiri: Link Integrasi Wi-Fi MQTT & UART 3.3V ----------
function LinkIntegrasi({ fwRef, tampilUart, dipilih, onPilih, label, redup }) {
  const fw = fwRef.current;

  const { kurvaUp, kurvaDown, titikTx, titikRx, titikGnd } = useMemo(() => {
    const aWifi = V(-3.88, 0.24, -1.05);
    const bWifi = V(-0.18, 0.26, -0.95);
    const up = new THREE.CatmullRomCurve3(busur(aWifi, bWifi, 0.78, 20));
    const down = new THREE.CatmullRomCurve3(busur(bWifi.clone().add(V(0, 0, 0.36)), aWifi.clone().add(V(0, 0, 0.36)), 0.45, 20));

    // 3 kabel UART 3.3V: ESP32 GPIO17 (TX2) → UNO Q D0 (RX), GPIO16 (RX2) ← D1 (TX), GND ↔ GND
    const tx = [V(-3.98, 0.14, 0.35), V(-3.1, 0.14, 0.35), V(-3.1, 0.14, 0.72), V(-0.42, 0.14, 0.72), V(-0.42, 0.18, 0.92)];
    const rx = [V(-0.24, 0.18, 0.92), V(-0.24, 0.16, 1.15), V(-2.95, 0.16, 1.15), V(-2.95, 0.16, 0.52), V(-3.98, 0.16, 0.52)];
    const gnd = [V(-3.98, 0.08, 0.68), V(-2.8, 0.08, 0.68), V(-2.8, 0.08, 1.42), V(-0.04, 0.08, 1.42), V(-0.04, 0.16, 0.92)];
    return { kurvaUp: up, kurvaDown: down, titikTx: tx, titikRx: rx, titikGnd: gnd };
  }, []);

  const geoUp = useMemo(() => new THREE.TubeGeometry(kurvaUp, 40, 0.014, 8, false), [kurvaUp]);
  const geoDown = useMemo(() => new THREE.TubeGeometry(kurvaDown, 40, 0.014, 8, false), [kurvaDown]);
  useEffect(() => () => { geoUp.dispose(); geoDown.dispose(); }, [geoUp, geoDown]);

  const mqttJalan = () => !fwRef.current.mpuHang && fwRef.current.integrasiMode === 'mqtt';
  const uartJalan = () => !fwRef.current.mpuHang && fwRef.current.integrasiMode === 'uart';
  const sorotWifi = dipilih === 'link_wifi_mqtt';
  const sorotUart = dipilih === 'link_uart_backup';
  const opWifi = redup ? 0.22 : fw.mpuHang ? 0.25 : fw.integrasiMode === 'mqtt' ? 0.9 : 0.3;

  return (
    <group>
      {/* Jalur Utama: Wi-Fi AP Lokal + MQTT QoS 1 */}
      <group onClick={(e) => { e.stopPropagation(); onPilih('link_wifi_mqtt'); }} {...kursor}>
        <mesh geometry={geoUp}>
          <meshStandardMaterial
            color="#22d3ee"
            emissive="#22d3ee"
            emissiveIntensity={sorotWifi ? 1.4 : fw.mpuHang ? 0.08 : 0.65}
            transparent
            opacity={opWifi}
          />
        </mesh>
        <mesh geometry={geoDown}>
          <meshStandardMaterial
            color={fw.feedLocked ? '#ef4444' : '#f97316'}
            emissive={fw.feedLocked ? '#ef4444' : '#f97316'}
            emissiveIntensity={sorotWifi ? 1.4 : fw.mpuHang ? 0.08 : 0.65}
            transparent
            opacity={opWifi}
          />
        </mesh>
        <Aliran kurva={kurvaUp} n={14} warna="#22d3ee" aktif={mqttJalan} kecepatan={0.34} ukuran={0.042} />
        <Aliran kurva={kurvaDown} n={14} warna={fw.feedLocked ? '#ef4444' : '#fb923c'} aktif={mqttJalan} kecepatan={0.3} ukuran={0.04} />

        <Label
          tampil={label}
          posisi={[-1.95, 1.18, -1.0]}
          judul={fw.mpuHang ? 'MQTT TERHENTI (MPU HANG)' : 'Wi-Fi 5 AP · MQTT QoS 1'}
          sub=".../sensor ↑  |  .../cmd ↓"
          kecil
          nada={fw.mpuHang ? 'merah' : 'cyan'}
        />
      </group>

      {/* Jalur Opsional: Kabel UART Serial1 3.3V (ESP32 GPIO16/17 ↔ UNO Q D0/D1) */}
      {(tampilUart || fw.integrasiMode === 'uart') && (
        <group onClick={(e) => { e.stopPropagation(); onPilih('link_uart_backup'); }} {...kursor}>
          <Kabel titik={titikTx} warna="#22c55e" radius={sorotUart ? 0.017 : 0.012} ortogonal dupont redup={redup} sorot={sorotUart} aktif={uartJalan} />
          <Kabel titik={titikRx} warna="#3b82f6" radius={sorotUart ? 0.017 : 0.012} ortogonal dupont redup={redup} sorot={sorotUart} aktif={uartJalan} />
          <Kabel titik={titikGnd} warna="#475569" radius={0.01} ortogonal dupont redup={redup || !sorotUart} />
          <Label
            tampil={label}
            posisi={[-1.9, 0.42, 1.38]}
            judul="UART 3.3V (Opsional)"
            sub="GPIO17→D0 · GPIO16←D1 · GND"
            kecil
            nada={fw.integrasiMode === 'uart' ? 'hijau' : undefined}
          />
        </group>
      )}
    </group>
  );
}

// ---------- Bagian Tengah-Kanan: Board 3D Arduino UNO Q 4GB ----------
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
      mpuGlow.current.material.color.set(f.mpuHang ? '#ef4444' : '#38bdf8');
      mpuGlow.current.material.opacity = f.mpuHang ? 0.25 + 0.35 * (Math.sin(t * 9) > 0 ? 1 : 0) : 0.55;
    }
    if (mcuGlow.current) {
      mcuGlow.current.material.color.set(f.feedLocked || f.mpuHang ? '#f59e0b' : '#10b981');
      mcuGlow.current.material.opacity = 0.72 + 0.18 * Math.sin(t * 4);
    }
    if (rgbMpu.current) {
      rgbMpu.current.material.emissive.set(f.mpuHang ? '#ef4444' : '#38bdf8');
      rgbMpu.current.material.emissiveIntensity = f.mpuHang ? (Math.sin(t * 10) > 0 ? 2.4 : 0.1) : 1.8;
    }
    if (rgbMcu.current) {
      rgbMcu.current.material.emissive.set(f.feedLocked || f.mpuHang ? '#ef4444' : '#10b981');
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
      {/* Papan PCB utama Arduino UNO Q 4GB (form-factor klasik UNO, warna dark-teal Arduino) */}
      <RoundedBox args={[3.16, 0.09, 2.34]} radius={0.03} position={[0, 0.06, 0]} castShadow receiveShadow>
        <meshStandardMaterial color="#0b5568" roughness={0.44} metalness={0.08} />
      </RoundedBox>
      {/* Aksen garis putih silkscreen tepi PCB */}
      <mesh position={[0, 0.107, 0]} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[1.02, 1.045, 4]} />
        <meshBasicMaterial color="#7dd3fc" transparent opacity={0.14} />
      </mesh>

      {/* Header UNO Atas (D0–D13, SDA/SCL D20/D21 · 3.3V Logic) */}
      <RoundedBox args={[2.16, 0.14, 0.14]} radius={0.01} position={[0.18, 0.15, -1.03]} castShadow>
        <meshStandardMaterial color="#111827" roughness={0.5} />
      </RoundedBox>
      {Array.from({ length: 16 }, (_, i) => (
        <mesh key={`top-${i}`} position={[-0.8 + i * 0.13, 0.225, -1.03]}>
          <boxGeometry args={[0.045, 0.03, 0.045]} />
          <meshStandardMaterial color="#eab308" metalness={0.85} roughness={0.25} />
        </mesh>
      ))}

      {/* Header UNO Bawah (POWER 3.3V/5V/GND/VIN + A0–A5 · 3.3V Logic) */}
      <RoundedBox args={[1.92, 0.14, 0.14]} radius={0.01} position={[0.28, 0.15, 1.03]} castShadow>
        <meshStandardMaterial color="#111827" roughness={0.5} />
      </RoundedBox>
      {Array.from({ length: 14 }, (_, i) => (
        <mesh key={`bot-${i}`} position={[-0.6 + i * 0.135, 0.225, 1.03]}>
          <boxGeometry args={[0.045, 0.03, 0.045]} />
          <meshStandardMaterial color="#eab308" metalness={0.85} roughness={0.25} />
        </mesh>
      ))}

      {/* 1. Port USB-C (5V/3A PD + DisplayPort Alt-Mode) */}
      <group position={[-1.56, 0.14, 0.56]} onClick={(e) => { e.stopPropagation(); onPilih('unoq_usbc'); }} {...kursor}>
        <CincinSorot aktif={dipilih === 'unoq_usbc'} ukuran={[0.55, 0.6]} warna="#38bdf8" />
        <RoundedBox args={[0.32, 0.14, 0.34]} radius={0.025} castShadow>
          <meshStandardMaterial color="#cbd5e1" metalness={0.88} roughness={0.22} />
        </RoundedBox>
        <mesh position={[-0.165, 0, 0]}>
          <boxGeometry args={[0.02, 0.06, 0.2]} />
          <meshStandardMaterial color="#0f172a" />
        </mesh>
        <Label tampil={label} posisi={[-0.22, 0.32, 0.22]} judul="USB-C PD" sub="5V/3A · DP" kecil />
      </group>

      {/* 2. Modul Wi-Fi 5 & BT 5.1 (WCBN3536A / WCN3980) */}
      <group position={[-1.12, 0.13, -0.58]} onClick={(e) => { e.stopPropagation(); onPilih('unoq_wifi'); }} {...kursor}>
        <CincinSorot aktif={dipilih === 'unoq_wifi'} ukuran={[0.82, 0.72]} warna="#22d3ee" />
        <RoundedBox args={[0.58, 0.09, 0.52]} radius={0.015} castShadow>
          <meshStandardMaterial color="#d8dee9" metalness={0.86} roughness={0.24} />
        </RoundedBox>
        <mesh position={[-0.36, -0.01, 0]}>
          <boxGeometry args={[0.12, 0.02, 0.36]} />
          <meshStandardMaterial color="#eab308" metalness={0.75} />
        </mesh>
        {[0, 1, 2].map((i) => (
          <mesh key={i} ref={(el) => { wifiRing.current[i] = el; }} position={[0, 0.22, 0]} rotation-x={Math.PI / 2}>
            <torusGeometry args={[0.24, 0.012, 8, 28]} />
            <meshBasicMaterial color="#22d3ee" transparent opacity={0.55} />
          </mesh>
        ))}
        <Label tampil={label} posisi={[-0.1, 0.44, -0.18]} judul="Wi-Fi 5 · BT 5.1" sub="WCBN3536A AP" kecil nada={fw.mpuHang ? 'merah' : 'cyan'} />
      </group>

      {/* 3. MPU Qualcomm Dragonwing™ QRB2210 + 4 GB LPDDR4X + 32 GB eMMC */}
      <group position={[-0.42, 0.14, 0.08]} onClick={(e) => { e.stopPropagation(); onPilih('unoq_mpu'); }} {...kursor}>
        <CincinSorot aktif={dipilih === 'unoq_mpu'} ukuran={[1.15, 1.15]} warna="#38bdf8" />
        {/* Bingkai glow MPU */}
        <mesh ref={mpuGlow} position={[0, -0.028, 0]} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[0.88, 0.88]} />
          <meshBasicMaterial color="#38bdf8" transparent opacity={0.5} />
        </mesh>
        {/* Paket BGA QRB2210 */}
        <RoundedBox args={[0.74, 0.1, 0.74]} radius={0.015} castShadow>
          <meshStandardMaterial color="#141c27" roughness={0.38} metalness={0.25} />
        </RoundedBox>
        <mesh position={[0, 0.055, 0]}>
          <boxGeometry args={[0.52, 0.012, 0.52]} />
          <meshStandardMaterial color="#334155" metalness={0.7} roughness={0.3} />
        </mesh>
        {/* Chip 4 GB LPDDR4X RAM & 32 GB eMMC di samping MPU */}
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
          sub={fw.mpuHang ? 'REBOOT / HANG!' : '4GB RAM · 32GB eMMC · XGBoost'}
          kecil
          nada={fw.mpuHang ? 'merah' : 'biru'}
        />
      </group>

      {/* 4. Internal Bridge Bus (arduino-router · MessagePack-RPC) */}
      <group onClick={(e) => { e.stopPropagation(); onPilih('unoq_bridge'); }} {...kursor}>
        <mesh geometry={geoBridge1}>
          <meshStandardMaterial
            color={fw.mpuHang ? '#ef4444' : '#38bdf8'}
            emissive={fw.mpuHang ? '#ef4444' : '#38bdf8'}
            emissiveIntensity={dipilih === 'unoq_bridge' ? 1.8 : fw.mpuHang ? 0.15 : 0.9}
          />
        </mesh>
        <mesh geometry={geoBridge2}>
          <meshStandardMaterial
            color={fw.mpuHang ? '#ef4444' : '#a855f7'}
            emissive={fw.mpuHang ? '#ef4444' : '#a855f7'}
            emissiveIntensity={dipilih === 'unoq_bridge' ? 1.8 : fw.mpuHang ? 0.15 : 0.8}
          />
        </mesh>
        <Aliran kurva={kurvaBridge} n={8} warna="#38bdf8" aktif={bridgeJalan} kecepatan={0.62} ukuran={0.028} />
        <Aliran kurva={kurvaBridgeBalik} n={8} warna="#c084fc" aktif={bridgeJalan} kecepatan={0.55} ukuran={0.025} />
        <Label
          tampil={label}
          posisi={[0.14, 0.64, 0.18]}
          judul="Bridge RPC"
          sub={fw.mpuHang ? 'TIMEOUT' : 'arduino-router'}
          kecil
          nada={fw.mpuHang ? 'merah' : 'ungu'}
        />
      </group>

      {/* 5. Onboard 8×13 Blue LED Matrix (STM32U585) */}
      <group position={[0.68, 0.135, -0.45]} onClick={(e) => { e.stopPropagation(); onPilih('unoq_led_matrix'); }} {...kursor}>
        <CincinSorot aktif={dipilih === 'unoq_led_matrix'} ukuran={[1.28, 0.84]} warna="#38bdf8" />
        <RoundedBox args={[1.14, 0.06, 0.7]} radius={0.015} castShadow>
          <meshStandardMaterial color="#09131e" roughness={0.25} />
        </RoundedBox>
        <mesh position={[0, 0.034, 0]} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[1.04, 0.62]} />
          <meshBasicMaterial map={matrixTex} toneMapped={false} />
        </mesh>
        <Label tampil={label} posisi={[0, 0.28, -0.46]} judul="8×13 LED Matrix" sub="STM32 onboard" kecil />
      </group>

      {/* 6. MCU STMicroelectronics STM32U585 (Real-Time Zephyr OS) */}
      <group position={[0.72, 0.14, 0.42]} onClick={(e) => { e.stopPropagation(); onPilih('unoq_mcu'); }} {...kursor}>
        <CincinSorot aktif={dipilih === 'unoq_mcu'} ukuran={[0.92, 0.92]} warna="#10b981" />
        <mesh ref={mcuGlow} position={[0, -0.028, 0]} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[0.74, 0.74]} />
          <meshBasicMaterial color="#10b981" transparent opacity={0.68} />
        </mesh>
        <RoundedBox args={[0.56, 0.09, 0.56]} radius={0.012} castShadow>
          <meshStandardMaterial color="#111827" roughness={0.4} metalness={0.25} />
        </RoundedBox>
        <Label
          tampil={label}
          posisi={[0.04, 0.36, 0.22]}
          judul="MCU STM32U585"
          sub={fw.mpuHang ? 'FAILSAFE AKTIF!' : 'Zephyr · 160 MHz'}
          kecil
          nada={fw.mpuHang ? 'kuning' : 'hijau'}
        />
      </group>

      {/* 4 Onboard RGB LEDs (2 MPU + 2 STM32) */}
      <mesh ref={rgbMpu} position={[-0.95, 0.13, 0.72]}>
        <boxGeometry args={[0.09, 0.04, 0.09]} />
        <meshStandardMaterial color="#38bdf8" emissive="#38bdf8" emissiveIntensity={1.8} toneMapped={false} />
      </mesh>
      <mesh ref={rgbMcu} position={[1.24, 0.13, 0.72]}>
        <boxGeometry args={[0.09, 0.04, 0.09]} />
        <meshStandardMaterial color="#10b981" emissive="#10b981" emissiveIntensity={2.0} toneMapped={false} />
      </mesh>

      {/* 7. Konektor Qwiic 3.3V (I2C4) di sisi kanan board */}
      <RoundedBox args={[0.18, 0.12, 0.34]} radius={0.012} position={[1.48, 0.15, -0.22]} castShadow>
        <meshStandardMaterial color="#f8fafc" roughness={0.35} />
      </RoundedBox>
      {/* JSPI 2×3 header */}
      <RoundedBox args={[0.24, 0.12, 0.18]} radius={0.01} position={[1.38, 0.14, 0.44]}>
        <meshStandardMaterial color="#1f2937" />
      </RoundedBox>

      {/* Badge pengenal board UNO Q 4GB */}
      <Label
        tampil={label}
        posisi={[0, 0.16, 1.56]}
        judul="Arduino UNO Q 4GB"
        sub="3.3V Logic ONLY · Qwiic I2C4 · JMISC/JMEDIA"
        kecil
      />
    </group>
  );
}

// ---------- Bagian Kanan: Periferal STM32 Real-Time & Dashboard ----------
function PeriferalGateway({ fwRef, oledGwTex, dipilih, onPilih, onFeed, label, redup }) {
  const tombol = useRef();
  const ledLock = useRef();
  const buzzRing = useRef([]);
  const yBtn = useRef(0.24);
  const fw = fwRef.current;

  const { kQwiic, kBtn, kBuz, kLed, kurvaWs } = useMemo(() => {
    // Qwiic I2C4 (UNO Q kanan [2.63, 0.15, -0.17] → OLED [4.55, 0.14, -0.12])
    const qwiic = [V(2.68, 0.15, -0.17), V(3.45, 0.15, -0.17), V(3.45, 0.15, -0.12), V(4.02, 0.14, -0.12)];
    // D4 STM32 → Tombol Manual Feed
    const btn = [V(1.65, 0.22, -0.98), V(1.65, 0.22, -1.32), V(3.12, 0.22, -1.32), V(3.12, 0.14, 1.38), V(4.06, 0.14, 1.38)];
    // D5 STM32 → Buzzer Alarm
    const buz = [V(1.78, 0.22, -0.98), V(1.78, 0.22, -1.42), V(3.24, 0.22, -1.42), V(3.24, 0.14, 1.88), V(4.92, 0.14, 1.88)];
    // D6 STM32 → LED LOCK Merah
    const led = [V(1.91, 0.22, -0.98), V(1.91, 0.22, -1.52), V(3.36, 0.22, -1.52), V(3.36, 0.14, 2.24), V(3.75, 0.14, 2.24)];
    // Wireless WebSocket dari UNO Q Wi-Fi → HP/Tablet Dashboard
    const ws = new THREE.CatmullRomCurve3(busur(V(0.05, 0.28, -0.52), V(4.55, 0.36, -1.92), 1.05, 22));
    return { kQwiic: qwiic, kBtn: btn, kBuz: buz, kLed: led, kurvaWs: ws };
  }, []);

  const geoWs = useMemo(() => new THREE.TubeGeometry(kurvaWs, 36, 0.011, 8, false), [kurvaWs]);
  useEffect(() => () => geoWs.dispose(), [geoWs]);

  useFrame(({ clock }, dt) => {
    const f = fwRef.current;
    const t = clock.elapsedTime;
    const targetY = f.tombolTertekan ? 0.18 : 0.24;
    yBtn.current += (targetY - yBtn.current) * (1 - Math.exp(-18 * dt));
    if (tombol.current) tombol.current.position.y = yBtn.current;

    if (ledLock.current) {
      ledLock.current.material.emissiveIntensity = (f.out.ledLock || f.mpuHang) ? 3.2 : 0.08;
    }
    buzzRing.current.forEach((r, i) => {
      if (!r) return;
      r.visible = f.buzzer;
      const u = (t * 2.5 + i / 3) % 1;
      r.position.y = 0.28 + u * 0.42;
      r.scale.setScalar(0.5 + u * 1.45);
      r.material.opacity = (1 - u) * 0.8;
    });
  });

  const wsJalan = () => !fwRef.current.mpuHang;

  return (
    <group>
      {/* Jalur kabel STM32 → Periferal */}
      <Kabel titik={kQwiic} warna="#38bdf8" radius={0.014} ortogonal dupont redup={redup} sorot={dipilih === 'gw_oled_qwiic'} aktif={() => !fwRef.current.mpuHang} />
      <Kabel titik={kBtn} warna="#ef4444" radius={0.011} ortogonal dupont redup={redup} sorot={dipilih === 'gw_btn_feed'} aktif={() => fwRef.current.tombolTertekan} />
      <Kabel titik={kBuz} warna="#a855f7" radius={0.011} ortogonal dupont redup={redup} sorot={dipilih === 'gw_buzzer'} aktif={() => fwRef.current.buzzer} />
      <Kabel titik={kLed} warna="#f97316" radius={0.011} ortogonal dupont redup={redup} sorot={dipilih === 'gw_led_lock'} aktif={() => fwRef.current.out.ledLock || fwRef.current.mpuHang} />

      {/* Jalur nirkabel WebSocket ke HP / Tablet Pembudidaya */}
      <mesh geometry={geoWs}>
        <meshStandardMaterial color="#10b981" emissive="#10b981" emissiveIntensity={fw.mpuHang ? 0.06 : 0.65} transparent opacity={redup || fw.mpuHang ? 0.2 : 0.72} />
      </mesh>
      <Aliran kurva={kurvaWs} n={10} warna="#34d399" aktif={wsJalan} kecepatan={0.28} ukuran={0.032} />

      {/* 1. HP / Tablet Dashboard Lokal (Kanan Atas) */}
      <group position={[4.68, 0.06, -1.92]} onClick={(e) => { e.stopPropagation(); onPilih('gw_dashboard'); }} {...kursor}>
        <CincinSorot aktif={dipilih === 'gw_dashboard'} ukuran={[1.7, 1.15]} warna="#10b981" />
        <RoundedBox args={[1.45, 0.08, 0.92]} radius={0.04} castShadow>
          <meshStandardMaterial color="#1e293b" roughness={0.35} metalness={0.3} />
        </RoundedBox>
        <mesh position={[0, 0.044, 0]} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[1.28, 0.76]} />
          <meshStandardMaterial
            color={fw.mpuHang ? '#2b1014' : '#0b2940'}
            emissive={fw.mpuHang ? '#7f1d1d' : '#0E75BB'}
            emissiveIntensity={fw.mpuHang ? 0.45 : 0.65}
          />
        </mesh>
        <Label
          tampil={label}
          posisi={[0, 0.34, -0.58]}
          judul="HP / Tablet Dashboard"
          sub={fw.mpuHang ? 'Menunggu MPU…' : 'HTTP + WS · Rp0 Cloud'}
          kecil
          nada={fw.mpuHang ? 'merah' : 'hijau'}
        />
      </group>

      {/* 2. OLED 1,3" SSD1306 via Qwiic I2C4 */}
      <group position={[4.68, 0, -0.12]} onClick={(e) => { e.stopPropagation(); onPilih('gw_oled_qwiic'); }} {...kursor}>
        <CincinSorot aktif={dipilih === 'gw_oled_qwiic'} ukuran={[1.55, 1.15]} warna="#38bdf8" />
        <RoundedBox args={[1.38, 0.07, 0.96]} radius={0.02} position-y={0.06} castShadow>
          <meshStandardMaterial color="#0E75BB" roughness={0.44} />
        </RoundedBox>
        <mesh position={[0, 0.11, -0.02]} castShadow>
          <boxGeometry args={[1.22, 0.05, 0.68]} />
          <meshStandardMaterial color="#050a12" roughness={0.2} />
        </mesh>
        <mesh position={[0, 0.138, -0.02]} rotation-x={-Math.PI / 2}>
          <planeGeometry args={[1.14, 0.58]} />
          <meshBasicMaterial map={oledGwTex} toneMapped={false} />
        </mesh>
        <Label tampil={label} posisi={[0, 0.35, -0.62]} judul="OLED 1,3&quot; (Qwiic)" sub="I2C4 · 0x3C · 3.3V" kecil />
      </group>

      {/* 3. Tombol Fisik Manual Feed (D4 STM32) — bisa diklik langsung! */}
      <group position={[4.3, 0, 1.38]} onClick={(e) => { e.stopPropagation(); onPilih('gw_btn_feed'); }} {...kursor}>
        <CincinSorot aktif={dipilih === 'gw_btn_feed'} ukuran={[0.85, 0.85]} warna="#ef4444" />
        <RoundedBox args={[0.56, 0.15, 0.56]} radius={0.025} position-y={0.09} castShadow>
          <meshStandardMaterial color="#1f2937" roughness={0.48} />
        </RoundedBox>
        <mesh
          ref={tombol}
          position-y={0.24}
          castShadow
          onClick={(e) => { e.stopPropagation(); onFeed(); }}
        >
          <cylinderGeometry args={[0.19, 0.21, 0.14, 24]} />
          <meshStandardMaterial color="#dc2626" emissive="#991b1b" emissiveIntensity={0.4} roughness={0.3} />
        </mesh>
        <Label
          tampil={label}
          posisi={[0, 0.5, -0.18]}
          judul="Klik: MANUAL FEED"
          sub="D4 STM32 (< 200 ms)"
          kecil
          nada="merah"
        />
      </group>

      {/* 4. LED LOCK Merah (D6 STM32) */}
      <group position={[3.88, 0, 2.24]} onClick={(e) => { e.stopPropagation(); onPilih('gw_led_lock'); }} {...kursor}>
        <CincinSorot aktif={dipilih === 'gw_led_lock'} ukuran={[0.55, 0.55]} warna="#ef4444" />
        <mesh position-y={0.1}>
          <cylinderGeometry args={[0.14, 0.14, 0.05, 18]} />
          <meshStandardMaterial color="#991b1b" />
        </mesh>
        <mesh ref={ledLock} position-y={0.22} castShadow>
          <capsuleGeometry args={[0.11, 0.09, 8, 18]} />
          <meshStandardMaterial color="#ef4444" emissive="#ef4444" emissiveIntensity={0.08} roughness={0.2} toneMapped={false} />
        </mesh>
        <Label
          tampil={label}
          posisi={[-0.08, 0.45, 0.25]}
          judul="LED LOCK"
          sub={fw.out.ledLock || fw.mpuHang ? 'D6 · ON' : 'D6 · OFF'}
          kecil
          nada={fw.out.ledLock || fw.mpuHang ? 'merah' : undefined}
        />
      </group>

      {/* 5. Buzzer Alarm Interlock (D5 STM32) */}
      <group position={[5.15, 0, 1.88]} onClick={(e) => { e.stopPropagation(); onPilih('gw_buzzer'); }} {...kursor}>
        <CincinSorot aktif={dipilih === 'gw_buzzer'} ukuran={[0.75, 0.75]} warna="#a855f7" />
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
            <meshBasicMaterial color="#ef4444" transparent opacity={0.8} />
          </mesh>
        ))}
        <Label tampil={label} posisi={[0.1, 0.46, 0.22]} judul="Buzzer 1200 Hz" sub="D5 STM32" kecil />
      </group>
    </group>
  );
}

// ---------- Komponen Utama Adegan 3D Bagian 2 ----------
export default function SceneGateway({
  fwRef, oledGwTex, dipilih, filterGrup, tampilUart, label, onPilihPart, onPilihGrup, onFeed,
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
        oledGwTex={oledGwTex}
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
  overview: { pos: [0.25, 6.9, 7.6], target: [0.25, 0.1, 0.15] },
  atas: { pos: [0.25, 10.6, 0.9], target: [0.25, 0, 0.15] },
  esp32: { pos: [-4.4, 3.8, 4.1], target: [-4.4, 0.1, 0.0] },
  link: { pos: [-1.85, 3.8, 4.3], target: [-1.85, 0.25, 0.0] },
  unoq: { pos: [1.15, 3.5, 3.8], target: [1.15, 0.15, 0.05] },
  bridge: { pos: [1.3, 2.35, 2.55], target: [1.25, 0.18, 0.15] },
  periferal: { pos: [4.75, 3.7, 4.2], target: [4.55, 0.15, 0.45] },
};

export { GRUP_GW, MODUL_GW };
