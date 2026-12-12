// =============================================================
// SceneSkematik.jsx — Skematik 3D Interaktif Node ESP32 (BOM 8.2)
// Membaca langsung firmware/node-esp32/diagram.json (27 komponen):
// ESP32 DevKit V1 + ADS1115 16-bit I2C + pH + TDS (MOSFET) + DO +
// DS18B20 + JSN-SR04T + Aerator + Failsafe Lock + Servo + 4 Kanal Relay.
// Seluruh warna mengikuti tokens.css / src/ui/warna.js.
// =============================================================
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { diagram, GRUP, INDUK, INFO, WARNA_KABEL } from '../../../perangkat/komponen.js';
import { MALAM, PALET, RAMP, STATUS } from '../../../ui/warna.js';
import { Kabel, Label, V, kursor } from './bagian3d.jsx';

const SKALA = 0.0115;
const OX = 75;
const OZ = 60;

const OFFSET = {
  'board-esp32-devkit-c-v4': [45, 82],
  'board-ads1115': [60, 30],
  'wokwi-potentiometer': [25, 25],
  'wokwi-led': [15, 22],
  'wokwi-resistor': [28, 10],
  'wokwi-dht22': [25, 35],
  'wokwi-hc-sr04': [45, 25],
  'wokwi-servo': [45, 35],
  'wokwi-relay-module': [55, 25],
};

const BAWAH_AERASI = new Set(['led_failsafe_lock', 'r_failsafe', 'relay_aerator', 'r_aerator', 'led_aerator']);

function pusatPart(p) {
  const [dx, dz] = OFFSET[p.type] || [20, 20];
  const dzKhusus = p.id.startsWith('led_') && p.left > 400 ? 30 : dz;
  const geserZ = BAWAH_AERASI.has(p.id) ? 0.34 : 0;
  return [(p.left + dx - OX) * SKALA, 0, (p.top + dzKhusus - OZ) * SKALA + geserZ];
}

const PIN_KIRI = ['3V3', 'EN', 'VP', 'VN', '34', '35', '32', '33', '25', '26', '27', '14', '12', 'GND.1', '13', 'D2', 'D3', 'CMD', '5V'];
const PIN_KANAN = ['GND.2', '23', '22', 'TX0', 'RX0', '21', 'GND.3', '19', '18', '5', '17', '16', '4', '0', '2', '15', 'D1', 'D0', 'CLK'];

function pinLokal(type, pin) {
  switch (type) {
    case 'board-esp32-devkit-c-v4': {
      const iL = PIN_KIRI.indexOf(pin);
      if (iL >= 0) return [-0.41, 0.16, -0.78 + iL * (1.56 / 18)];
      const iR = PIN_KANAN.indexOf(pin);
      if (iR >= 0) return [0.41, 0.16, -0.78 + iR * (1.56 / 18)];
      return [0, 0.16, 0];
    }
    case 'board-ads1115': {
      const bawah = { GND: -0.24, VCC: -0.08, SCL: 0.08, SDA: 0.24 };
      if (bawah[pin] !== undefined) return [bawah[pin], 0.13, 0.34];
      const kiri = { A0: -0.18, A1: -0.06, A2: 0.06, A3: 0.18 };
      if (kiri[pin] !== undefined) return [-0.54, 0.13, kiri[pin]];
      return [0, 0.13, 0];
    }
    case 'wokwi-potentiometer': {
      const m = { GND: -0.14, SIG: 0, VCC: 0.14 };
      return [m[pin] ?? 0, 0.11, 0.28];
    }
    case 'wokwi-led':
      return [pin === 'A' ? -0.055 : 0.055, 0.09, 0.12];
    case 'wokwi-resistor':
      return [pin === '1' ? -0.24 : 0.24, 0.1, 0];
    case 'wokwi-dht22': {
      const m = { VCC: -0.165, SDA: -0.055, NC: 0.055, GND: 0.165 };
      return [m[pin] ?? 0, 0.1, 0.36];
    }
    case 'wokwi-hc-sr04': {
      const m = { VCC: -0.18, TRIG: -0.06, ECHO: 0.06, GND: 0.18 };
      return [m[pin] ?? 0, 0.11, 0.27];
    }
    case 'wokwi-servo': {
      const m = { GND: -0.1, 'V+': 0, PWM: 0.1 };
      return [-0.46, 0.14, m[pin] ?? 0];
    }
    case 'wokwi-relay-module': {
      const m = {
        VCC: [-0.52, -0.14], GND: [-0.52, 0], IN: [-0.52, 0.14],
        NO: [0.5, -0.14], COM: [0.5, 0], NC: [0.5, 0.14],
      };
      const [x, z] = m[pin] ?? [0, 0];
      return [x, 0.15, z];
    }
    default:
      return [0, 0.12, 0];
  }
}

const WARNA_LED = {
  cyan: PALET.toska,
  red: STATUS.cleaning.solid,
  yellow: STATUS.aerasi.solid,
  blue: PALET.biru,
  green: PALET.hijau,
  purple: STATUS.panen.solid,
};

function ledAktif(id, fw) {
  switch (id) {
    case 'led_mosfet_tds': return fw.mosfet;
    case 'led_failsafe_lock': return fw.out.ledLock;
    case 'led_aerator': return fw.out.aerator !== 'MATI';
    case 'led_drain_valve': return fw.out.drain;
    case 'led_inlet_clean': return fw.out.inlet;
    case 'led_ph_up': return fw.out.up;
    case 'led_ph_down': return fw.out.down;
    default: return false;
  }
}

function relayAktif(id, fw) {
  switch (id) {
    case 'relay_aerator': return fw.out.aerator !== 'MATI';
    case 'relay_drain_valve': return fw.out.drain;
    case 'relay_inlet_clean': return fw.out.inlet;
    case 'relay_dosing_ph_up': return fw.out.up;
    case 'relay_dosing_ph_down': return fw.out.down;
    default: return false;
  }
}

function kabelAktif(a, b, fw) {
  const [pA, pinA] = a.split(':');
  const [pB, pinB] = b.split(':');
  if (['3V3', '5V', 'GND.1', 'GND.2', 'GND', 'VCC', 'V+', 'COM'].includes(pinA)
      || ['3V3', '5V', 'GND.1', 'GND.2', 'GND', 'VCC', 'V+', 'COM'].includes(pinB)) {
    return false;
  }
  if (pA === 'esp32_node' && /^\d+$/.test(pinA)) return fw.levelPin(Number(pinA));
  if (pB === 'esp32_node' && /^\d+$/.test(pinB)) return fw.levelPin(Number(pinB));
  const gabung = `${a} ${b}`;
  if (gabung.includes('mosfet') || gabung.includes('sensor_tds')) return fw.mosfet;
  if (gabung.includes('sensor_ph') || gabung.includes('sensor_do')) return fw.t >= fw.mosfetSampai && fw.t < fw.mosfetSampai + 0.14;
  if (gabung.includes('failsafe')) return fw.out.ledLock;
  if (gabung.includes('aerator')) return fw.out.aerator !== 'MATI';
  if (gabung.includes('drain')) return fw.out.drain;
  if (gabung.includes('inlet')) return fw.out.inlet;
  if (gabung.includes('ph_up')) return fw.out.up;
  if (gabung.includes('ph_down')) return fw.out.down;
  return false;
}

function adalahDaya(a, b) {
  const pa = a.split(':')[1];
  const pb = b.split(':')[1];
  return ['3V3', '5V', 'GND.1', 'GND.2', 'GND', 'VCC', 'V+', 'COM'].includes(pa)
         || ['3V3', '5V', 'GND.1', 'GND.2', 'GND', 'VCC', 'V+', 'COM'].includes(pb);
}

const ZONA = [
  { id: 'mcu', kunci: 'mcu', judul: 'ESP32 & ADS1115 16-BIT', x: -0.35, z: -0.68, w: 1.76, d: 4.1, warna: PALET.biru },
  { id: 'sensor', kunci: 'sensor', judul: 'SENSOR KUALITAS AIR', x: -3.05, z: 0.52, w: 2.34, d: 6.1, warna: PALET.toska },
  { id: 'aerasi', kunci: 'aerasi', judul: 'AERASI & FAILSAFE LOKAL', x: -0.35, z: 2.8, w: 3.6, d: 1.5, warna: PALET.hijau },
  { id: 'aktuator', kunci: 'servo', judul: 'AUTO-FEEDER MG996R', x: 2.15, z: -2.18, w: 1.68, d: 1.12, warna: PALET.teal },
  { id: 'aktuator', kunci: 'aktuator', judul: '4 KANAL RELAY AKTUATOR AIR', x: 3.22, z: 0.78, w: 3.1, d: 4.35, warna: PALET.teal },
];

function MejaKerja({ filterGrup, onPilihGrup, label }) {
  return (
    <group>
      <RoundedBox args={[11.8, 0.08, 8.4]} radius={0.05} position={[0.18, -0.04, 0.5]} receiveShadow>
        <meshStandardMaterial color={MALAM[900]} roughness={0.82} metalness={0.05} />
      </RoundedBox>
      <gridHelper args={[11.2, 28, MALAM[600], MALAM[800]]} position={[0.18, 0.004, 0.5]} />

      {/* Rel bus daya 5V & GND */}
      <mesh position={[1.2, 0.007, 3.88]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[7.6, 0.06]} />
        <meshBasicMaterial color={STATUS.cleaning.solid} transparent opacity={0.18} />
      </mesh>
      <mesh position={[2.45, 0.007, -2.98]} rotation-x={-Math.PI / 2}>
        <planeGeometry args={[4.8, 0.06]} />
        <meshBasicMaterial color={MALAM.ink3} transparent opacity={0.22} />
      </mesh>

      {ZONA.map((z) => {
        const aktif = !filterGrup || filterGrup === z.id;
        return (
          <group key={z.kunci} position={[z.x, 0.008, z.z]}>
            <mesh rotation-x={-Math.PI / 2} onClick={(e) => { e.stopPropagation(); onPilihGrup(filterGrup === z.id ? null : z.id); }} {...kursor}>
              <planeGeometry args={[z.w, z.d]} />
              <meshBasicMaterial color={z.warna} transparent opacity={aktif ? 0.13 : 0.03} depthWrite={false} />
            </mesh>
            {[
              [0, z.d / 2, z.w, 0.022],
              [0, -z.d / 2, z.w, 0.022],
              [z.w / 2, 0, 0.022, z.d],
              [-z.w / 2, 0, 0.022, z.d],
            ].map(([bx, bz, bw, bd], i) => (
              <mesh key={i} position={[bx, 0.003, bz]} rotation-x={-Math.PI / 2}>
                <planeGeometry args={[bw, bd]} />
                <meshBasicMaterial color={z.warna} transparent opacity={aktif ? 0.72 : 0.18} />
              </mesh>
            ))}
            <Label tampil={label} posisi={[0, 0.04, -z.d / 2 - 0.16]} judul={z.judul} kecil nada={aktif ? 'zona' : undefined} />
          </group>
        );
      })}
    </group>
  );
}

function CincinSorot({ aktif, ukuran = [0.6, 0.6] }) {
  if (!aktif) return null;
  return (
    <mesh position-y={0.015} rotation-x={-Math.PI / 2}>
      <planeGeometry args={[ukuran[0], ukuran[1]]} />
      <meshBasicMaterial color={PALET.toska} transparent opacity={0.34} depthWrite={false} />
    </mesh>
  );
}

function Esp32Board({ dipilih, onPilih, label }) {
  return (
    <group onClick={onPilih} {...kursor}>
      <CincinSorot aktif={dipilih} ukuran={[1.18, 2.08]} />
      <RoundedBox args={[0.98, 0.06, 1.88]} radius={0.015} position-y={0.05} castShadow receiveShadow>
        <meshStandardMaterial color="#132A22" roughness={0.5} />
      </RoundedBox>
      <RoundedBox args={[0.62, 0.1, 0.72]} radius={0.01} position={[0, 0.13, -0.44]} castShadow>
        <meshStandardMaterial color="#d2d9e2" metalness={0.85} roughness={0.26} />
      </RoundedBox>
      <mesh position={[0, 0.085, -0.86]}>
        <boxGeometry args={[0.52, 0.015, 0.12]} />
        <meshStandardMaterial color="#d4a017" metalness={0.7} roughness={0.3} />
      </mesh>
      <mesh position={[0, 0.11, 0.91]}>
        <boxGeometry args={[0.26, 0.08, 0.16]} />
        <meshStandardMaterial color="#b8c0c8" metalness={0.85} roughness={0.25} />
      </mesh>
      <mesh position={[0.16, 0.095, 0.52]}>
        <boxGeometry args={[0.04, 0.02, 0.04]} />
        <meshStandardMaterial color={PALET.hijau} emissive={PALET.hijau} emissiveIntensity={1.6} toneMapped={false} />
      </mesh>
      {PIN_KIRI.map((p, i) => (
        <mesh key={`L${p}`} position={[-0.41, 0.12, -0.78 + i * (1.56 / 18)]}>
          <boxGeometry args={[0.045, 0.09, 0.045]} />
          <meshStandardMaterial color="#eab308" metalness={0.85} roughness={0.25} />
        </mesh>
      ))}
      {PIN_KANAN.map((p, i) => (
        <mesh key={`R${p}`} position={[0.41, 0.12, -0.78 + i * (1.56 / 18)]}>
          <boxGeometry args={[0.045, 0.09, 0.045]} />
          <meshStandardMaterial color="#eab308" metalness={0.85} roughness={0.25} />
        </mesh>
      ))}
      <Label tampil={label} posisi={[0, 0.34, 0]} judul="ESP32 DevKit V1" sub="13 GPIO · MQTT Privat" />
    </group>
  );
}

// Modul ADC Eksternal ADS1115 16-bit I2C (BOM 8.2 item #6)
function Ads1115Module({ fwRef, dipilih, onPilih, label }) {
  const led = useRef();
  useFrame(() => {
    const fw = fwRef.current;
    if (led.current) led.current.material.emissiveIntensity = fw.t < fw.i2cSampai ? 2.6 : 0.3;
  });
  return (
    <group onClick={onPilih} {...kursor}>
      <CincinSorot aktif={dipilih} ukuran={[1.28, 0.94]} />
      <RoundedBox args={[1.1, 0.06, 0.78]} radius={0.015} position-y={0.05} castShadow>
        <meshStandardMaterial color={PALET.biru} roughness={0.42} />
      </RoundedBox>
      {/* IC ADS1115 QFN */}
      <RoundedBox args={[0.32, 0.05, 0.32]} radius={0.01} position={[0.05, 0.1, -0.04]} castShadow>
        <meshStandardMaterial color="#141c24" roughness={0.35} />
      </RoundedBox>
      <mesh ref={led} position={[0.36, 0.095, -0.18]}>
        <sphereGeometry args={[0.025, 10, 10]} />
        <meshStandardMaterial color={PALET.hijau} emissive={PALET.hijau} emissiveIntensity={0.4} toneMapped={false} />
      </mesh>
      {/* Header I2C bawah */}
      {[-0.24, -0.08, 0.08, 0.24].map((x) => (
        <mesh key={x} position={[x, 0.11, 0.34]}>
          <boxGeometry args={[0.045, 0.09, 0.045]} />
          <meshStandardMaterial color="#eab308" metalness={0.85} />
        </mesh>
      ))}
      {/* Header A0-A3 kiri */}
      {[-0.18, -0.06, 0.06, 0.18].map((z) => (
        <mesh key={z} position={[-0.54, 0.11, z]}>
          <boxGeometry args={[0.045, 0.09, 0.045]} />
          <meshStandardMaterial color="#eab308" metalness={0.85} />
        </mesh>
      ))}
      <Label tampil={label} posisi={[0, 0.3, -0.48]} judul="ADS1115 16-bit ADC" sub="I²C 0x48 · A0 pH · A1 TDS · A2 DO" kecil nada="limbah" />
    </group>
  );
}

function Potensiometer({ part, fwRef, dipilih, onPilih, label }) {
  const kenop = useRef();
  const sudutRef = useRef(0);
  const jenis = part.id === 'sensor_ph' ? 'ph' : part.id === 'sensor_do' ? 'do' : 'tds';
  useFrame((_, dt) => {
    const fw = fwRef.current;
    const rasio = jenis === 'ph' ? fw.input.ph / 14 : jenis === 'do' ? (fw.input.doVal ?? 6) / 12 : fw.input.tdsRaw / 1000;
    const target = (0.5 - rasio) * Math.PI * 1.5;
    sudutRef.current += (target - sudutRef.current) * (1 - Math.exp(-10 * dt));
    kenop.current.rotation.y = sudutRef.current;
  });
  const fw = fwRef.current;
  const sub = jenis === 'ph'
    ? `pH ${fw.baca.ph.toFixed(2)} → ADS A0`
    : jenis === 'do'
      ? (fw.adaDo && fw.baca.doVal != null ? `DO ${fw.baca.doVal.toFixed(1)} mg/L → A2` : 'Pra-hibah (A2)')
      : `${fw.baca.tds.toFixed(0)} ppm → ADS A1`;
  return (
    <group onClick={onPilih} {...kursor}>
      <CincinSorot aktif={dipilih} ukuran={[0.72, 0.76]} />
      <mesh position-y={0.08} castShadow>
        <cylinderGeometry args={[0.24, 0.26, 0.12, 24]} />
        <meshStandardMaterial color={jenis === 'do' ? PALET.hijau : PALET.biru} roughness={0.42} />
      </mesh>
      <group ref={kenop} position-y={0.2}>
        <mesh castShadow>
          <cylinderGeometry args={[0.13, 0.15, 0.14, 20]} />
          <meshStandardMaterial color="#e2e8f0" roughness={0.32} />
        </mesh>
        <mesh position={[0, 0.075, -0.065]}>
          <boxGeometry args={[0.03, 0.02, 0.1]} />
          <meshStandardMaterial color="#0f172a" />
        </mesh>
      </group>
      {[-0.14, 0, 0.14].map((x) => (
        <mesh key={x} position={[x, 0.06, 0.28]}>
          <boxGeometry args={[0.035, 0.09, 0.035]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.85} />
        </mesh>
      ))}
      <Label tampil={label} posisi={[0, 0.42, -0.16]} judul={part.attrs?.label || part.id} sub={sub} kecil />
    </group>
  );
}

function LedPart({ part, fwRef, dipilih, onPilih, label }) {
  const kubah = useRef();
  const glow = useRef(0.06);
  const warna = WARNA_LED[part.attrs?.color] || STATUS.cleaning.solid;
  useFrame((_, dt) => {
    const target = ledAktif(part.id, fwRef.current) ? 3.0 : 0.06;
    glow.current += (target - glow.current) * (1 - Math.exp(-14 * dt));
    kubah.current.material.emissiveIntensity = glow.current;
  });
  const on = ledAktif(part.id, fwRef.current);
  return (
    <group onClick={onPilih} {...kursor}>
      <CincinSorot aktif={dipilih} ukuran={[0.38, 0.38]} />
      {[-0.055, 0.055].map((x) => (
        <mesh key={x} position={[x, 0.05, 0.12]}>
          <cylinderGeometry args={[0.012, 0.012, 0.1, 8]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.9} />
        </mesh>
      ))}
      <mesh position-y={0.11}>
        <cylinderGeometry args={[0.12, 0.12, 0.04, 18]} />
        <meshStandardMaterial color={warna} roughness={0.3} />
      </mesh>
      <mesh ref={kubah} position-y={0.21} castShadow>
        <capsuleGeometry args={[0.095, 0.08, 8, 18]} />
        <meshStandardMaterial color={warna} emissive={warna} emissiveIntensity={0.06} roughness={0.2} toneMapped={false} />
      </mesh>
      <Label tampil={label} posisi={[0, 0.42, 0]} judul={part.attrs?.label || part.id} sub={on ? 'ON' : undefined} kecil nada={on ? 'aktif' : undefined} />
    </group>
  );
}

function ResistorPart({ dipilih, onPilih }) {
  return (
    <group onClick={onPilih} {...kursor}>
      <CincinSorot aktif={dipilih} ukuran={[0.62, 0.24]} />
      <mesh position-y={0.1} rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[0.012, 0.012, 0.5, 8]} />
        <meshStandardMaterial color="#cbd5e1" metalness={0.9} />
      </mesh>
      <mesh position-y={0.1} rotation-z={Math.PI / 2} castShadow>
        <capsuleGeometry args={[0.055, 0.2, 6, 12]} />
        <meshStandardMaterial color="#d6b48a" roughness={0.5} />
      </mesh>
      {[[-0.08, '#dc2626'], [-0.03, '#dc2626'], [0.02, '#78350f'], [0.08, '#eab308']].map(([x, c], i) => (
        <mesh key={i} position={[x, 0.1, 0]} rotation-z={Math.PI / 2}>
          <cylinderGeometry args={[0.058, 0.058, 0.022, 12]} />
          <meshStandardMaterial color={c} />
        </mesh>
      ))}
    </group>
  );
}

function TempSensorPart({ fwRef, dipilih, onPilih, label }) {
  const fw = fwRef.current;
  return (
    <group onClick={onPilih} {...kursor}>
      <CincinSorot aktif={dipilih} ukuran={[0.72, 0.84]} />
      <RoundedBox args={[0.5, 0.2, 0.58]} radius={0.02} position-y={0.13} castShadow>
        <meshStandardMaterial color="#f1f5f9" roughness={0.4} />
      </RoundedBox>
      {[-0.165, -0.055, 0.055, 0.165].map((x) => (
        <mesh key={x} position={[x, 0.06, 0.36]}>
          <boxGeometry args={[0.03, 0.09, 0.03]} />
          <meshStandardMaterial color="#cbd5e1" metalness={0.85} />
        </mesh>
      ))}
      <Label tampil={label} posisi={[0, 0.4, -0.1]} judul="DS18B20 (Wokwi: DHT22)" sub={`${fw.baca.temp.toFixed(1)} °C · GPIO4`} kecil />
    </group>
  );
}

function UltrasonicPart({ fwRef, dipilih, onPilih, label }) {
  const gelombang = useRef();
  useFrame(() => {
    const fw = fwRef.current;
    const u = (fw.t - fw.pingMulai) / 0.35;
    gelombang.current.visible = u >= 0 && u < 1;
    gelombang.current.position.y = 0.25 + u * 0.45;
    gelombang.current.scale.setScalar(0.5 + u * 1.4);
    gelombang.current.material.opacity = Math.max(0, 1 - u) * 0.8;
  });
  const fw = fwRef.current;
  return (
    <group onClick={onPilih} {...kursor}>
      <CincinSorot aktif={dipilih} ukuran={[1.08, 0.68]} />
      <RoundedBox args={[0.96, 0.06, 0.48]} radius={0.015} position-y={0.05} castShadow>
        <meshStandardMaterial color={PALET.biru} roughness={0.42} />
      </RoundedBox>
      {[-0.25, 0.25].map((x) => (
        <group key={x} position={[x, 0.18, -0.02]}>
          <mesh castShadow>
            <cylinderGeometry args={[0.17, 0.17, 0.2, 24]} />
            <meshStandardMaterial color="#d1d5db" metalness={0.85} roughness={0.25} />
          </mesh>
          <mesh position-y={0.102} rotation-x={-Math.PI / 2}>
            <circleGeometry args={[0.14, 24]} />
            <meshStandardMaterial color="#334155" roughness={0.8} />
          </mesh>
        </group>
      ))}
      <mesh ref={gelombang} position={[-0.25, 0.35, -0.02]} rotation-x={Math.PI / 2} visible={false}>
        <torusGeometry args={[0.14, 0.012, 8, 24]} />
        <meshBasicMaterial color={PALET.teal} transparent opacity={0.8} />
      </mesh>
      {[-0.18, -0.06, 0.06, 0.18].map((x) => (
        <mesh key={x} position={[x, 0.06, 0.27]}>
          <boxGeometry args={[0.03, 0.09, 0.03]} />
          <meshStandardMaterial color="#eab308" metalness={0.85} />
        </mesh>
      ))}
      <Label tampil={label} posisi={[0, 0.45, -0.1]} judul="JSN-SR04T (Wokwi: HC-SR04)" sub={`${fw.baca.distCm.toFixed(1)} cm · GPIO5/18`} kecil />
    </group>
  );
}

function ServoPart({ fwRef, dipilih, onPilih, label }) {
  const tanduk = useRef();
  useFrame((_, dt) => {
    const target = (-fwRef.current.servoSudut * Math.PI) / 180;
    tanduk.current.rotation.y += (target - tanduk.current.rotation.y) * (1 - Math.exp(-10 * dt));
  });
  const fw = fwRef.current;
  return (
    <group onClick={onPilih} {...kursor}>
      <CincinSorot aktif={dipilih} ukuran={[1.1, 0.72]} />
      <RoundedBox args={[0.78, 0.28, 0.44]} radius={0.02} position-y={0.16} castShadow>
        <meshStandardMaterial color={PALET.biru} roughness={0.38} />
      </RoundedBox>
      <mesh position={[0.2, 0.34, 0]}>
        <cylinderGeometry args={[0.11, 0.11, 0.08, 20]} />
        <meshStandardMaterial color={RAMP.biru[600]} />
      </mesh>
      <group ref={tanduk} position={[0.2, 0.4, 0]}>
        <mesh>
          <cylinderGeometry args={[0.06, 0.06, 0.04, 16]} />
          <meshStandardMaterial color="#f8fafc" />
        </mesh>
        <mesh position={[0.18, 0, 0]}>
          <boxGeometry args={[0.36, 0.03, 0.08]} />
          <meshStandardMaterial color="#f8fafc" />
        </mesh>
      </group>
      <Label tampil={label} posisi={[0.05, 0.6, -0.12]} judul="Servo MG996R" sub={`${fw.servoSudut}° · GPIO13`} kecil nada={fw.servoBuka ? 'normal' : undefined} />
    </group>
  );
}

const INFO_RELAY = {
  relay_aerator: { nama: 'Relay Aerator', gpio: 14, warna: PALET.toska },
  relay_drain_valve: { nama: 'Ball Valve Drain', gpio: 26, warna: STATUS.aerasi.solid },
  relay_inlet_clean: { nama: 'Solenoid Inlet', gpio: 27, warna: PALET.biru },
  relay_dosing_ph_up: { nama: 'Dosing pH-Up', gpio: 32, warna: PALET.hijau },
  relay_dosing_ph_down: { nama: 'Dosing pH-Down', gpio: 33, warna: STATUS.panen.solid },
};

function RelayPart({ part, fwRef, dipilih, onPilih, label }) {
  const led = useRef();
  const glow = useRef(0.06);
  const meta = INFO_RELAY[part.id] || { nama: part.id, gpio: '', warna: PALET.hijau };
  useFrame((_, dt) => {
    const target = relayAktif(part.id, fwRef.current) ? 3.0 : 0.06;
    glow.current += (target - glow.current) * (1 - Math.exp(-14 * dt));
    led.current.material.emissiveIntensity = glow.current;
  });
  const on = relayAktif(part.id, fwRef.current);
  return (
    <group onClick={onPilih} {...kursor}>
      <CincinSorot aktif={dipilih} ukuran={[1.22, 0.78]} />
      <RoundedBox args={[1.04, 0.05, 0.64]} radius={0.015} position-y={0.04} castShadow>
        <meshStandardMaterial color={RAMP.toska[800]} roughness={0.48} />
      </RoundedBox>
      <RoundedBox args={[0.42, 0.26, 0.34]} radius={0.015} position={[-0.02, 0.19, 0]} castShadow>
        <meshStandardMaterial color={PALET.biru} roughness={0.34} />
      </RoundedBox>
      <mesh position={[0.42, 0.15, 0]}>
        <boxGeometry args={[0.16, 0.18, 0.44]} />
        <meshStandardMaterial color={PALET.toska} roughness={0.42} />
      </mesh>
      {[-0.14, 0, 0.14].map((z) => (
        <mesh key={z} position={[-0.52, 0.1, z]}>
          <boxGeometry args={[0.08, 0.04, 0.04]} />
          <meshStandardMaterial color="#eab308" metalness={0.85} />
        </mesh>
      ))}
      <mesh ref={led} position={[-0.36, 0.09, -0.22]}>
        <sphereGeometry args={[0.032, 10, 10]} />
        <meshStandardMaterial color={meta.warna} emissive={meta.warna} emissiveIntensity={0.06} toneMapped={false} />
      </mesh>
      <Label tampil={label} posisi={[-0.02, 0.44, 0]} judul={meta.nama} sub={`GPIO${meta.gpio}${on ? ' · ON' : ''}`} kecil nada={on ? 'aktif' : undefined} />
    </group>
  );
}

// Perutean ortogonal berlapis (GND 0.062 · Daya 0.095 · Sinyal 0.155–0.21)
function buatJalurRapi(pA, pB, a, b) {
  const [idA, pinA] = a.split(':');
  const [idB] = b.split(':');

  const bangun = (y, titikXZ) => [
    pA,
    V(pA.x, y, pA.z),
    ...titikXZ.map(([x, z]) => V(x, y, z)),
    V(pB.x, y, pB.z),
    pB,
  ];

  // 1. ADS1115 16-bit I2C & Daya (Koridor Atas)
  if (idA === 'adc_ads1115') {
    if (pinA === 'VCC') return bangun(0.095, [[pA.x, -1.48], [-0.96, -1.48], [-0.96, pB.z]]);
    if (pinA === 'GND') return bangun(0.062, [[pA.x, -1.58], [0.28, -1.58], [0.28, pB.z]]);
    if (pinA === 'SCL') return bangun(0.165, [[pA.x, -1.38], [0.36, -1.38], [0.36, pB.z]]);
    if (pinA === 'SDA') return bangun(0.185, [[pA.x, -1.28], [0.44, -1.28], [0.44, pB.z]]);
  }

  // 2. Sensor analog (pH A0, TDS A1, DO A2) → ADS1115 + MOSFET + DS18B20 + JSN-SR04T
  if (idA === 'sensor_ph') {
    if (pinA === 'SIG') return bangun(0.185, [[pA.x, pA.z + 0.14], [-1.34, pA.z + 0.14], [-1.34, pB.z]]);
    if (pinA === 'VCC') return bangun(0.095, [[pA.x, pA.z + 0.22], [-1.62, pA.z + 0.22], [-1.62, pB.z]]);
    if (pinA === 'GND') return bangun(0.062, [[pA.x, pA.z + 0.28], [-1.88, pA.z + 0.28], [-1.88, pB.z]]);
  }
  if (idA === 'sensor_tds') {
    if (pinA === 'SIG') return bangun(0.175, [[pA.x, pA.z + 0.14], [-1.26, pA.z + 0.14], [-1.26, pB.z]]);
    if (pinA === 'VCC') return bangun(0.095, [[pA.x, pA.z + 0.21], [-1.62, pA.z + 0.21], [-1.62, pB.z]]);
    if (pinA === 'GND') return bangun(0.062, [[pA.x, pA.z + 0.27], [-1.88, pA.z + 0.27], [-1.88, pB.z]]);
  }
  if (idA === 'sensor_do') {
    if (pinA === 'SIG') return bangun(0.195, [[pA.x, pA.z + 0.12], [-1.18, pA.z + 0.12], [-1.18, pB.z]]);
    if (pinA === 'VCC') return bangun(0.095, [[pA.x, pA.z + 0.2], [-1.62, pA.z + 0.2], [-1.62, pB.z]]);
    if (pinA === 'GND') return bangun(0.062, [[pA.x, pA.z + 0.27], [-1.88, pA.z + 0.27], [-1.88, pB.z]]);
  }
  if (idA === 'esp32_node' && idB === 'r_mosfet_tds') return bangun(0.165, [[-1.48, pA.z], [-1.48, pB.z]]);
  if (idA === 'r_mosfet_tds' && idB === 'led_mosfet_tds') return bangun(0.165, [[pA.x - 0.1, pA.z], [pA.x - 0.1, pB.z + 0.14], [pB.x, pB.z + 0.14]]);
  if (idA === 'led_mosfet_tds' && pinA === 'C') return bangun(0.062, [[pA.x, pA.z + 0.1], [-1.88, pA.z + 0.1], [-1.88, pB.z]]);

  if (idA === 'sensor_temp_water') {
    if (pinA === 'SDA') return bangun(0.185, [[pA.x, 1.38], [0.54, 1.38], [0.54, pB.z]]);
    if (pinA === 'VCC') return bangun(0.095, [[pA.x, pA.z + 0.2], [-1.62, pA.z + 0.2], [-1.62, pB.z]]);
    if (pinA === 'GND') return bangun(0.062, [[pA.x, pA.z + 0.13], [-1.88, pA.z + 0.13], [-1.88, pB.z]]);
  }
  if (idA === 'sensor_ultrasonic_level') {
    if (pinA === 'TRIG') return bangun(0.175, [[pA.x, pA.z + 0.14], [-1.74, pA.z + 0.14], [-1.74, 1.46], [0.62, 1.46], [0.62, pB.z]]);
    if (pinA === 'ECHO') return bangun(0.195, [[pA.x, pA.z + 0.22], [-1.66, pA.z + 0.22], [-1.66, 1.54], [0.7, 1.54], [0.7, pB.z]]);
    if (pinA === 'VCC') return bangun(0.095, [[pA.x, 3.88], [-1.36, 3.88], [-1.36, pB.z]]);
    if (pinA === 'GND') return bangun(0.062, [[pA.x, pA.z + 0.3], [-1.88, pA.z + 0.3], [-1.88, pB.z]]);
  }

  // 3. Zona Bawah: Failsafe Lock & Relay Aerator
  if (idA === 'esp32_node' && idB === 'r_failsafe') return bangun(0.165, [[0.84, pA.z], [0.84, 1.62], [-1.42, 1.62], [-1.42, pB.z]]);
  if (idA === 'r_failsafe' && idB === 'led_failsafe_lock') return bangun(0.165, [[pA.x - 0.1, pA.z], [pA.x - 0.1, pB.z + 0.16], [pB.x, pB.z + 0.16]]);
  if (idA === 'led_failsafe_lock' && pinA === 'C') return bangun(0.062, [[pA.x, pA.z + 0.1], [-1.88, pA.z + 0.1], [-1.88, pB.z]]);

  if (idA === 'relay_aerator') {
    if (pinA === 'IN') return bangun(0.18, [[-1.12, pA.z], [-1.12, pB.z]]);
    if (pinA === 'VCC') return bangun(0.095, [[pA.x - 0.12, 3.88], [-1.36, 3.88], [-1.36, pB.z]]);
    if (pinA === 'GND') return bangun(0.062, [[pA.x - 0.2, pA.z + 0.38], [-1.88, pA.z + 0.38], [-1.88, pB.z]]);
    if (pinA === 'COM') return bangun(0.095, [[pA.x + 0.16, 3.88], [-1.36, 3.88], [-1.36, pB.z]]);
    if (pinA === 'NO') return bangun(0.165, [[pA.x + 0.1, pA.z], [pA.x + 0.1, pB.z]]);
  }

  // 4. Servo Auto-Feeder
  if (idA === 'servo_autofeeder') {
    if (pinA === 'PWM') return bangun(0.195, [[0.98, pA.z], [0.98, 1.7], [-1.14, 1.7], [-1.14, pB.z]]);
    if (pinA === 'V+') return bangun(0.095, [[1.48, pA.z], [1.48, 3.88], [-1.36, 3.88], [-1.36, pB.z]]);
    if (pinA === 'GND') return bangun(0.062, [[1.38, pA.z], [1.38, -1.58], [0.28, -1.58], [0.28, pB.z]]);
  }

  // 5. 4 Kanal Relay Aktuator Air
  const urutanRelay = ['relay_drain_valve', 'relay_inlet_clean', 'relay_dosing_ph_up', 'relay_dosing_ph_down'];
  const idxR = urutanRelay.indexOf(idA);
  if (idxR >= 0) {
    if (pinA === 'IN') {
      const xKanan = 1.06 + idxR * 0.075;
      const zBawah = 1.78 + idxR * 0.072;
      const xKiri = -1.04 + idxR * 0.06;
      return bangun(0.17 + idxR * 0.01, [[xKanan, pA.z], [xKanan, zBawah], [xKiri, zBawah], [xKiri, pB.z]]);
    }
    if (pinA === 'VCC') return bangun(0.095, [[1.48, pA.z], [1.48, 3.88], [-1.36, 3.88], [-1.36, pB.z]]);
    if (pinA === 'GND') return bangun(0.062, [[1.38, pA.z], [1.38, -1.58], [0.28, -1.58], [0.28, pB.z]]);
    if (pinA === 'COM') return bangun(0.095, [[3.08, pA.z], [3.08, 3.88], [-1.36, 3.88], [-1.36, pB.z]]);
    if (pinA === 'NO') return bangun(0.165, [[pA.x + 0.14, pA.z], [pA.x + 0.14, pB.z]]);
  }

  if (idA.startsWith('r_') && idB.startsWith('led_')) return bangun(0.165, [[pB.x, pA.z]]);
  if (idA.startsWith('led_') && pinA === 'C') return bangun(0.062, [[pA.x, pA.z + 0.08], [4.68, pA.z + 0.08], [4.68, -2.98], [0.28, -2.98], [0.28, pB.z]]);

  return bangun(0.16, [[pA.x, (pA.z + pB.z) / 2], [pB.x, (pA.z + pB.z) / 2]]);
}

export default function SceneSkematik({ fwRef, dipilih, filterGrup, tampilDaya, label, onPilihPart, onPilihGrup }) {
  useEffect(() => () => { document.body.style.cursor = ''; }, []);

  const petaPart = useMemo(() => {
    const m = {};
    for (const p of diagram.parts) m[p.id] = { part: p, pos: pusatPart(p) };
    return m;
  }, []);

  const kabelSemua = useMemo(() => diagram.connections.map(([a, b, warna], idx) => {
    const [idA, pinA] = a.split(':');
    const [idB, pinB] = b.split(':');
    const infoA = petaPart[idA];
    const infoB = petaPart[idB];
    if (!infoA || !infoB) return null;
    const lA = pinLokal(infoA.part.type, pinA);
    const lB = pinLokal(infoB.part.type, pinB);
    const pA = V(infoA.pos[0] + lA[0], lA[1], infoA.pos[2] + lA[2]);
    const pB = V(infoB.pos[0] + lB[0], lB[1], infoB.pos[2] + lB[2]);
    const daya = adalahDaya(a, b);
    return {
      kunci: `${idx}-${a}-${b}`,
      a, b, idA, idB, daya,
      warna: WARNA_KABEL[warna] || warna || '#94a3b8',
      titik: buatJalurRapi(pA, pB, a, b),
      arah: idA === 'esp32_node' ? 1 : -1,
    };
  }).filter(Boolean), [petaPart]);

  const sorotId = dipilih ? (INDUK[dipilih] || dipilih) : null;
  const cocokSorot = (id) => sorotId && (id === sorotId || INDUK[id] === sorotId);

  return (
    <group>
      <MejaKerja filterGrup={filterGrup} onPilihGrup={onPilihGrup} label={label} />

      {diagram.parts.map((part) => {
        const pos = petaPart[part.id].pos;
        const grupPart = INFO[part.id]?.grup;
        const kenaFilter = !filterGrup || filterGrup === grupPart || part.id === 'esp32_node';
        const isDipilih = cocokSorot(part.id);
        const pilih = (e) => { e.stopPropagation(); onPilihPart(part.id); };
        const props = { part, fwRef, dipilih: isDipilih, onPilih: pilih, label: label && kenaFilter };
        let isi = null;
        switch (part.type) {
          case 'board-esp32-devkit-c-v4': isi = <Esp32Board {...props} />; break;
          case 'board-ads1115': isi = <Ads1115Module {...props} />; break;
          case 'wokwi-potentiometer': isi = <Potensiometer {...props} />; break;
          case 'wokwi-led': isi = <LedPart {...props} />; break;
          case 'wokwi-resistor': isi = <ResistorPart {...props} />; break;
          case 'wokwi-dht22': isi = <TempSensorPart {...props} />; break;
          case 'wokwi-hc-sr04': isi = <UltrasonicPart {...props} />; break;
          case 'wokwi-servo': isi = <ServoPart {...props} />; break;
          case 'wokwi-relay-module': isi = <RelayPart {...props} />; break;
          default: break;
        }
        return <group key={part.id} position={pos} scale={kenaFilter ? 1 : 0.96}>{isi}</group>;
      })}

      {kabelSemua.map((k) => {
        if (k.daya && !tampilDaya) return null;
        const menyentuhDipilih = cocokSorot(k.idA) || cocokSorot(k.idB);
        const grupA = INFO[k.idA]?.grup;
        const grupB = INFO[k.idB]?.grup;
        const kenaGrup = !filterGrup || grupA === filterGrup || grupB === filterGrup;
        const redup = (sorotId && !menyentuhDipilih) || !kenaGrup || (k.daya && !menyentuhDipilih);
        return (
          <Kabel
            key={k.kunci}
            titik={k.titik}
            warna={k.warna}
            radius={menyentuhDipilih ? 0.0145 : k.daya ? 0.0075 : 0.011}
            arah={k.arah}
            redup={redup}
            sorot={menyentuhDipilih}
            ortogonal
            dupont={!k.daya || menyentuhDipilih}
            aktif={() => kabelAktif(k.a, k.b, fwRef.current)}
          />
        );
      })}
    </group>
  );
}

export const KAMERA_SKEMATIK = {
  overview: { pos: [0.25, 6.7, 7.2], target: [0.18, 0.08, 0.45] },
  atas: { pos: [0.18, 9.6, 0.9], target: [0.18, 0, 0.45] },
  mcu: { pos: [-0.35, 3.2, 2.3], target: [-0.35, 0.1, -0.45] },
  sensor: { pos: [-3.1, 3.9, 3.7], target: [-2.95, 0.1, 0.55] },
  aerasi: { pos: [-0.35, 3.0, 5.4], target: [-0.35, 0.15, 2.75] },
  aktuator: { pos: [3.4, 3.9, 3.9], target: [3.15, 0.15, 0.7] },
};

export const WARNA_GRUP = Object.fromEntries(GRUP.map((g) => [g.id, g.warna]));
