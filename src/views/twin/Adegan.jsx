// =============================================================
// Adegan.jsx — Adegan 3D Digital Twin Klaster Tambak Lingkaran (R3F).
// Seluruh kolam berbentuk lingkaran (terpal bundar cekung) baik pada
// skala klaster 4 kolam maupun prototipe 1 kolam.
// Dilengkapi animasi hidup di dalam tiap kolam: biota (udang/ikan),
// permukaan air bergelombang, gelembung aerator, arus melingkar,
// auto-feeder + pelet + gembok interlock 3D bergetar, tetesan dosing pH,
// aliran pipa drain → corong pengaduk limbah → tangki POC, karantina siber,
// hujan/cuaca, kamera fly-to tur, dan label 3D proyeksi murni (bebas error React 19).
// =============================================================
import { createContext, useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { PALET, RAMP, STATUS } from '../../ui/warna.js';
import { INFO_STATE } from '../../sim/konstanta.js';

const AIR_DASAR = new THREE.Color(PALET.teal);
const WARNA_KERUH = new THREE.Color('#7C8A38');
const WARNA_LANGIT_MALAM = new THREE.Color('#163442');
const WARNA_LANGIT_SIANG = new THREE.Color('#C8E8EC');
const WARNA_LANGIT_AWAN = new THREE.Color('#8BA0A8');
const WARNA_SARINGAN_BERSIH = new THREE.Color('#B0BEC5');
const WARNA_SARINGAN_KOTOR = new THREE.Color('#5B4A32');
const WARNA_STATE = {
  NORMAL: null,
  AERATION_ALERT: STATUS.aerasi.solid,
  CLEANING: '#8A673B',
  PH_RECOVERY: STATUS.ph.solid,
  SECURITY_ISOLATION: STATUS.keamanan.solid,
};
const WARNA_STATE_OBJ = Object.fromEntries(
  Object.entries(WARNA_STATE).map(([k, v]) => [k, v ? new THREE.Color(v) : null]),
);
const WARNA_CINCIN = {
  NORMAL: STATUS.normal.solid,
  AERATION_ALERT: STATUS.aerasi.solid,
  CLEANING: STATUS.cleaning.solid,
  PH_RECOVERY: STATUS.ph.solid,
  SECURITY_ISOLATION: STATUS.keamanan.solid,
};

// ---------- Label 3D Proyeksi Murni (tanpa nested createRoot/Html) ----------
const KonteksLabel = createContext(null);

function useRegistrasiLabelTwin() {
  const mapRef = useRef(new Map());
  const pendengarRef = useRef(null);
  const versiRef = useRef(0);
  return useMemo(() => ({
    mapRef,
    aturPendengar(fn) { pendengarRef.current = fn; },
    daftar(id, entri) {
      mapRef.current.set(id, entri);
      versiRef.current += 1;
      pendengarRef.current?.(versiRef.current);
    },
    perbarui(id, entri) {
      const lama = mapRef.current.get(id);
      if (!lama) return;
      const berubah = lama.judul !== entri.judul || lama.sub !== entri.sub
        || lama.nada !== entri.nada || lama.terpilih !== entri.terpilih || lama.tampil !== entri.tampil;
      Object.assign(lama, entri);
      if (berubah) {
        versiRef.current += 1;
        pendengarRef.current?.(versiRef.current);
      }
    },
    lepas(id) {
      if (mapRef.current.delete(id)) {
        versiRef.current += 1;
        pendengarRef.current?.(versiRef.current);
      }
    },
  }), []);
}

function ProyektorLabelTwin({ reg }) {
  const vec = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera, size }) => {
    const map = reg.mapRef.current;
    if (!map.size) return;
    const hw = size.width * 0.5;
    const hh = size.height * 0.5;
    map.forEach((item) => {
      const el = item.dom;
      const grp = item.groupRef?.current;
      if (!el) return;
      if (!item.tampil || !grp) { el.style.display = 'none'; return; }
      grp.getWorldPosition(vec);
      vec.project(camera);
      if (vec.z < -1 || vec.z > 1) { el.style.display = 'none'; return; }
      const x = vec.x * hw + hw;
      const y = -vec.y * hh + hh;
      el.style.display = 'grid';
      el.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) translate(-50%, -50%)`;
    });
  });
  return null;
}

function LapisanLabelTwin({ reg }) {
  const [, setVersi] = useState(0);
  useEffect(() => {
    reg.aturPendengar(setVersi);
    return () => reg.aturPendengar(null);
  }, [reg]);
  const daftar = Array.from(reg.mapRef.current.entries());
  return (
    <div className="v-twin-label-layer">
      {daftar.map(([id, item]) => (
        <button
          key={id}
          type="button"
          ref={(el) => { item.dom = el; }}
          className="v-twin-label"
          data-nada={item.nada}
          data-pilih={item.terpilih ? 'true' : undefined}
          style={{ display: 'none', pointerEvents: item.onClick ? 'auto' : 'none' }}
          onClick={item.onClick}
        >
          <b>{item.judul}</b>
          {item.sub && <span>{item.sub}</span>}
        </button>
      ))}
    </div>
  );
}

function Label3D({ position, judul, sub, nada, terpilih = false, tampil = true, onClick }) {
  const reg = useContext(KonteksLabel);
  const id = useId();
  const groupRef = useRef();
  const onClickRef = useRef(onClick);
  onClickRef.current = onClick;
  useEffect(() => {
    if (!reg) return undefined;
    reg.daftar(id, { groupRef, dom: null, judul, sub, nada, terpilih, tampil, onClick: onClick ? () => onClickRef.current?.() : undefined });
    return () => reg.lepas(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reg, id]);
  useEffect(() => {
    if (!reg) return;
    reg.perbarui(id, { judul, sub, nada, terpilih, tampil, onClick: onClick ? () => onClickRef.current?.() : undefined });
  }, [reg, id, judul, sub, nada, terpilih, tampil, Boolean(onClick)]);
  return <group ref={groupRef} position={position} />;
}

// ---------- Tata Letak & Preset Kamera ----------
export function tataLetak(sim) {
  const n = sim.kolam.length;
  const tunggal = n === 1;
  const posKolam = tunggal ? [[0, 0]] : [[-4.8, -4.6], [4.8, -4.6], [-4.8, 4.6], [4.8, 4.6]].slice(0, n);
  return {
    tunggal,
    posKolam,
    limbah: tunggal ? [0, 6.4] : [0, 11.4],
    gateway: tunggal ? [-6.6, 0.8] : [-11.8, 0],
  };
}

export function presetKameraTwin(sim, id = 'overview') {
  const lay = tataLetak(sim);
  if (id === 'overview') {
    return lay.tunggal
      ? { pos: [9.8, 8.2, 10.6], target: [0.5, 0.6, 1.0] }
      : { pos: [19.5, 16.5, 22.0], target: [0.2, 0.6, 1.5] };
  }
  if (id === 'limbah') {
    const [lx, lz] = lay.limbah;
    return { pos: [lx + 5.6, 5.2, lz + 6.4], target: [lx + 0.3, 1.5, lz] };
  }
  if (id === 'gateway') {
    const [gx, gz] = lay.gateway;
    return { pos: [gx + 7.2, 5.6, gz + 7.4], target: [gx + 1.4, 1.8, gz] };
  }
  if (id === 'cuaca') {
    const p = lay.posKolam[lay.posKolam.length - 1] || [0, 0];
    return { pos: [p[0] + 7.8, 6.2, p[1] + 9.2], target: [p[0] - 0.8, 1.8, p[1] - 0.5] };
  }
  const m = /^kolam(\d)$/.exec(String(id));
  if (m) {
    const idx = Math.min(lay.posKolam.length - 1, Math.max(0, Number(m[1]) - 1));
    const [px, pz] = lay.posKolam[idx];
    return { pos: [px + 4.9, 4.4, pz + 5.8], target: [px, 0.75, pz] };
  }
  return presetKameraTwin(sim, 'overview');
}

function radiusKolam(k) {
  if (k.geom.diameterM) return k.geom.diameterM / 2;
  const sisi = k.geom.sisiM || 5;
  return Math.sqrt((sisi * sisi) / Math.PI);
}

function warnaAir(k, out = new THREE.Color()) {
  out.copy(AIR_DASAR);
  const keruh = Math.min(1, (k.air.lumpurKg || 0) / 35 + (k.nh3 || 0) * 4);
  out.lerp(WARNA_KERUH, 0.42 * keruh);
  const s = WARNA_STATE_OBJ[k.fsm.state];
  if (s) out.lerp(s, 0.44);
  return out;
}

// ---------- Kamera Fly-To Halus ----------
function KameraTerbang({ sim, fokus }) {
  const { camera } = useThree();
  const ctrlRef = useRef();
  const tujuanPos = useRef(new THREE.Vector3());
  const tujuanTarget = useRef(new THREE.Vector3());
  const aktif = useRef(false);

  useEffect(() => {
    if (!fokus) return;
    const p = presetKameraTwin(sim, fokus.id);
    tujuanPos.current.set(...p.pos);
    tujuanTarget.current.set(...p.target);
    aktif.current = true;
  }, [sim, fokus?.id, fokus?.n]);

  useFrame((_, dt) => {
    if (!aktif.current || !ctrlRef.current) return;
    const d = Math.min(0.05, dt);
    const f = 1 - Math.exp(-4.2 * d);
    camera.position.lerp(tujuanPos.current, f);
    ctrlRef.current.target.lerp(tujuanTarget.current, f);
    ctrlRef.current.update();
    if (camera.position.distanceTo(tujuanPos.current) < 0.05 && ctrlRef.current.target.distanceTo(tujuanTarget.current) < 0.05) {
      aktif.current = false;
    }
  });

  const awal = presetKameraTwin(sim, 'overview');
  return (
    <OrbitControls
      ref={ctrlRef}
      makeDefault
      target={awal.target}
      maxPolarAngle={1.4}
      minDistance={4.2}
      maxDistance={52}
      enableDamping
      dampingFactor={0.06}
      onStart={() => { aktif.current = false; }}
    />
  );
}

// ---------- Biota Berenang di Dalam Kolam (Udang Vaname / Ikan) ----------
function BiotaKolam({ k, r, tinggiAir, terkunci }) {
  const grup = useRef([]);
  const adalahUdang = k.profil?.jenis !== 'ikan';
  const N = adalahUdang ? 12 : 9;
  const seed = useMemo(() => Array.from({ length: N }, (_, i) => ({
    r: (0.28 + (((i * 37 + k.id * 11) % 10) / 10) * 0.56) * r,
    f: i * 0.72 + k.id,
    w: (adalahUdang ? 0.28 : 0.36) + ((i * 13) % 7) * 0.035,
    d: 0.22 + (((i * 29) % 10) / 10) * 0.52,
    arah: i % 3 === 0 ? -1 : 1,
  })), [N, r, k.id, adalahUdang]);

  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime;
    const makan = Boolean(k.akt.servo);
    const laju = terkunci ? 0.45 : makan ? 1.55 : 1.0;
    grup.current.forEach((g, i) => {
      if (!g) return;
      const b = seed[i];
      b.f += dt * b.w * b.arah * laju;
      const bob = Math.sin(t * 2.8 + i * 1.4) * 0.035;
      const yMin = 0.14;
      const yMax = Math.max(yMin + 0.05, tinggiAir - 0.08);
      const y = Math.min(yMax, Math.max(yMin, tinggiAir * (makan ? Math.min(0.86, b.d + 0.22) : b.d) + bob));
      g.position.set(Math.cos(b.f) * b.r, y, Math.sin(b.f) * b.r);
      g.rotation.y = -b.f + (b.arah > 0 ? 0 : Math.PI);
      if (g.children[1]) g.children[1].rotation.y = Math.sin(t * (makan ? 13 : 8.5) + i) * 0.32;
    });
  });

  return (
    <group>
      {seed.map((_, i) => (
        <group key={i} ref={(el) => { grup.current[i] = el; }}>
          {adalahUdang ? (
            <>
              <group>
                <mesh position={[0, 0.01, 0.08]} scale={[0.7, 0.7, 1.45]}>
                  <sphereGeometry args={[0.07, 8, 6]} />
                  <meshStandardMaterial color={i % 2 === 0 ? '#f4845f' : '#e76f51'} roughness={0.35} />
                </mesh>
                <mesh position={[0, 0.012, -0.02]} scale={[0.58, 0.62, 1.2]}>
                  <sphereGeometry args={[0.062, 8, 6]} />
                  <meshStandardMaterial color="#f69c77" roughness={0.38} />
                </mesh>
                <mesh position={[-0.03, 0.02, 0.19]} rotation={[Math.PI / 2 - 0.15, 0, 0.22]}>
                  <cylinderGeometry args={[0.004, 0.002, 0.2, 4]} />
                  <meshStandardMaterial color="#ffd5be" />
                </mesh>
                <mesh position={[0.03, 0.02, 0.19]} rotation={[Math.PI / 2 - 0.15, 0, -0.22]}>
                  <cylinderGeometry args={[0.004, 0.002, 0.2, 4]} />
                  <meshStandardMaterial color="#ffd5be" />
                </mesh>
              </group>
              <group position={[0, -0.01, -0.14]}>
                <mesh rotation-x={-Math.PI / 2} scale={[1.4, 1, 0.3]}>
                  <coneGeometry args={[0.055, 0.11, 5]} />
                  <meshStandardMaterial color="#c94322" />
                </mesh>
              </group>
            </>
          ) : (
            <>
              <mesh scale={[0.55, 0.85, 1.75]}>
                <sphereGeometry args={[0.095, 10, 8]} />
                <meshStandardMaterial color={i % 2 === 0 ? '#94C9CE' : '#7AB8C4'} metalness={0.35} roughness={0.3} />
              </mesh>
              <group position={[0, 0, -0.17]}>
                <mesh rotation-x={Math.PI / 2} scale={[0.3, 1, 1.2]}>
                  <coneGeometry args={[0.08, 0.13, 4]} />
                  <meshStandardMaterial color="#5998A4" />
                </mesh>
              </group>
            </>
          )}
        </group>
      ))}
    </group>
  );
}

// ---------- Permukaan Air Lingkaran Bergelombang ----------
function PermukaanAir({ k, r, tinggiAir, warna }) {
  const geo = useMemo(() => new THREE.RingGeometry(0.02, r - 0.03, 56, 8), [r]);
  useEffect(() => () => geo.dispose(), [geo]);
  const dasar = useMemo(() => Float32Array.from(geo.attributes.position.array), [geo]);
  const pusaran = useRef();

  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime;
    const mode = k.akt.aeratorAktual || k.akt.aerator;
    const amp = mode === 'MAKS' ? 0.034 : k.akt.inlet ? 0.026 : k.akt.drain ? 0.02 : 0.012;
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = dasar[i * 3];
      const y = dasar[i * 3 + 1];
      pos.array[i * 3 + 2] = amp * Math.sin(x * 2.2 + t * 2.1) + amp * 0.65 * Math.sin(y * 2.6 - t * 1.6);
    }
    pos.needsUpdate = true;
    geo.computeVertexNormals();
    if (pusaran.current) {
      pusaran.current.visible = Boolean(k.akt.drain) || mode === 'MAKS';
      pusaran.current.rotation.z += dt * (k.akt.drain ? 3.2 : 1.6);
    }
  });

  return (
    <group position-y={tinggiAir}>
      <mesh geometry={geo} rotation-x={-Math.PI / 2}>
        <meshStandardMaterial color={warna} transparent opacity={0.78} roughness={0.14} metalness={0.08} side={THREE.DoubleSide} />
      </mesh>
      <mesh ref={pusaran} position-y={0.015} rotation-x={-Math.PI / 2} visible={false}>
        <ringGeometry args={[0.16, 0.56, 32, 1, 0, Math.PI * 1.55]} />
        <meshBasicMaterial color={k.akt.drain ? STATUS.aerasi.solid : PALET.hijau} transparent opacity={0.55} side={THREE.DoubleSide} depthWrite={false} />
      </mesh>
    </group>
  );
}

// ---------- Gelembung Aerator & Arus Melingkar ----------
function Gelembung({ k, r, tinggiAir }) {
  const ref = useRef();
  const N = 84;
  const data = useMemo(() => {
    const pos = new Float32Array(N * 3);
    const fase = new Float32Array(N);
    const sumber = [[0.56 * r, 0], [-0.52 * r, 0.34 * r], [-0.1 * r, -0.56 * r]];
    const tit = [];
    for (let i = 0; i < N; i++) {
      const s = sumber[i % sumber.length];
      tit.push([s[0] + (Math.random() - 0.5) * 0.42, s[1] + (Math.random() - 0.5) * 0.42]);
      fase[i] = Math.random();
    }
    return { pos, fase, tit, sumber };
  }, [r]);

  useFrame((_, dt) => {
    const g = ref.current;
    if (!g) return;
    const mode = k.akt.aeratorAktual || k.akt.aerator;
    const v = mode === 'MATI' ? 0 : mode === 'MAKS' ? 1.55 : 0.65;
    g.visible = v > 0;
    if (!v) return;
    g.material.size = mode === 'MAKS' ? 0.16 : 0.11;
    const p = data.pos;
    for (let i = 0; i < N; i++) {
      data.fase[i] = (data.fase[i] + dt * v * (0.7 + (i % 5) * 0.08)) % 1;
      const f = data.fase[i];
      p[i * 3] = data.tit[i][0] + Math.sin(f * 12 + i) * 0.06;
      p[i * 3 + 1] = 0.08 + f * Math.max(0.2, tinggiAir);
      p[i * 3 + 2] = data.tit[i][1] + Math.cos(f * 10 + i) * 0.06;
    }
    g.geometry.attributes.position.needsUpdate = true;
  });

  return (
    <group>
      {/* Pompa Udara / Air Blower di tepi kolam + selang manifold */}
      <group position={[-(r + 0.42), 0, -0.35]}>
        <RoundedBox args={[0.42, 0.06, 0.34]} radius={0.015} position-y={0.03}>
          <meshStandardMaterial color="#78909c" roughness={0.85} />
        </RoundedBox>
        <RoundedBox args={[0.34, 0.22, 0.24]} radius={0.03} position-y={0.17} castShadow>
          <meshStandardMaterial color="#1E3A47" metalness={0.45} roughness={0.4} />
        </RoundedBox>
        {[-0.1, -0.04, 0.02, 0.08].map((fx) => (
          <mesh key={fx} position={[fx, 0.285, 0]}>
            <boxGeometry args={[0.02, 0.02, 0.22]} />
            <meshStandardMaterial color="#546e7a" metalness={0.6} roughness={0.35} />
          </mesh>
        ))}
        {/* LED status aerator */}
        <mesh position={[0.175, 0.21, 0]}>
          <sphereGeometry args={[0.028, 10, 10]} />
          <meshStandardMaterial
            color={(k.akt.aeratorAktual || k.akt.aerator) === 'MATI' ? STATUS.cleaning.solid : (k.akt.aeratorAktual || k.akt.aerator) === 'MAKS' ? STATUS.aerasi.solid : PALET.hijau}
            emissive={(k.akt.aeratorAktual || k.akt.aerator) === 'MATI' ? STATUS.cleaning.solid : (k.akt.aeratorAktual || k.akt.aerator) === 'MAKS' ? STATUS.aerasi.solid : PALET.hijau}
            emissiveIntensity={(k.akt.aeratorAktual || k.akt.aerator) === 'MATI' ? 0.4 : (k.akt.aeratorAktual || k.akt.aerator) === 'MAKS' ? 1.5 : 0.85}
          />
        </mesh>
        {/* Pipa manifold naik ke bibir kolam */}
        <mesh position={[0.18, 0.72, 0]}>
          <cylinderGeometry args={[0.022, 0.022, 1.05, 8]} />
          <meshStandardMaterial color={PALET.teal} roughness={0.35} />
        </mesh>
        <mesh position={[0.38, 1.24, 0]} rotation-z={Math.PI / 2}>
          <cylinderGeometry args={[0.022, 0.022, 0.42, 8]} />
          <meshStandardMaterial color={PALET.teal} roughness={0.35} />
        </mesh>
      </group>

      {/* 3 Batu Aerator berpori di dasar kolam cekung */}
      {data.sumber.map(([sx, sz], i) => (
        <group key={i} position={[sx, 0.1, sz]}>
          <mesh>
            <cylinderGeometry args={[0.15, 0.17, 0.065, 20]} />
            <meshStandardMaterial color={PALET.toska} roughness={0.55} />
          </mesh>
          <mesh position-y={0.04}>
            <cylinderGeometry args={[0.04, 0.04, 0.035, 10]} />
            <meshStandardMaterial color="#cfd8dc" metalness={0.5} roughness={0.3} />
          </mesh>
        </group>
      ))}
      <points ref={ref}>
        <bufferGeometry><bufferAttribute attach="attributes-position" args={[data.pos, 3]} /></bufferGeometry>
        <pointsMaterial size={0.11} color="#EAFBFC" transparent opacity={0.9} depthWrite={false} />
      </points>
    </group>
  );
}

function Arus({ k, r, y }) {
  const ref = useRef();
  const N = 52;
  const data = useMemo(() => {
    const pos = new Float32Array(N * 3);
    const sudut = new Float32Array(N);
    const rad = new Float32Array(N);
    for (let i = 0; i < N; i++) { sudut[i] = Math.random() * Math.PI * 2; rad[i] = 0.25 + Math.random() * 0.68; }
    return { pos, sudut, rad };
  }, []);
  useFrame((_, dt) => {
    const g = ref.current;
    if (!g) return;
    const mode = k.akt.aeratorAktual || k.akt.aerator;
    const v = mode === 'MATI' ? 0.05 : mode === 'MAKS' ? 1.2 : 0.55;
    for (let i = 0; i < N; i++) {
      data.sudut[i] += dt * v * (0.95 / Math.max(0.25, data.rad[i]));
      data.rad[i] -= dt * v * 0.055;
      if (data.rad[i] < 0.12) data.rad[i] = 0.94;
      const rr = data.rad[i] * r * 0.92;
      data.pos[i * 3] = Math.cos(data.sudut[i]) * rr;
      data.pos[i * 3 + 1] = y + 0.025;
      data.pos[i * 3 + 2] = Math.sin(data.sudut[i]) * rr;
    }
    g.geometry.attributes.position.needsUpdate = true;
  });
  return (
    <points ref={ref}>
      <bufferGeometry><bufferAttribute attach="attributes-position" args={[data.pos, 3]} /></bufferGeometry>
      <pointsMaterial size={0.08} color="#D7F5F7" transparent opacity={0.72} depthWrite={false} />
    </points>
  );
}

// ---------- Auto-Feeder Detail (Hopper + Servo MG996R + Cakram + Gembok 3D) ----------
function AutoFeeder3D({ k, terkunci, pFeeder, tinggiAir }) {
  const peletRef = useRef();
  const cakramRef = useRef();
  const gembokRef = useRef();
  const kilatRef = useRef();
  const tolakTerakhir = useRef(k.stat?.tolakManual || 0);
  const waktuTolak = useRef(-9);

  const N = 36;
  const data = useMemo(() => ({
    pos: new Float32Array(N * 3),
    f: Float32Array.from({ length: N }, () => Math.random()),
  }), []);

  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime;
    const d = Math.min(0.05, dt);
    const g = peletRef.current;
    if (cakramRef.current && k.akt.servo) {
      cakramRef.current.rotation.y += d * 14;
    }
    if (g) {
      g.visible = Boolean(k.akt.servo);
      if (g.visible) {
        for (let i = 0; i < N; i++) {
          data.f[i] = (data.f[i] + d * 1.45) % 1;
          const f = data.f[i];
          data.pos[i * 3] = pFeeder[0] * (1 - f * 0.58) + Math.sin(i * 1.7) * 0.34 * f;
          data.pos[i * 3 + 1] = (pFeeder[1] - 0.25) - f * (pFeeder[1] - 0.25 - tinggiAir);
          data.pos[i * 3 + 2] = pFeeder[2] * (1 - f * 0.58) + Math.cos(i * 1.7) * 0.34 * f;
        }
        g.geometry.attributes.position.needsUpdate = true;
      }
    }

    // Deteksi penolakan Manual Feed baru → getarkan gembok & pancarkan gelombang merah
    const tol = k.stat?.tolakManual || 0;
    if (tol !== tolakTerakhir.current) {
      tolakTerakhir.current = tol;
      waktuTolak.current = t;
    }
    const umur = t - waktuTolak.current;
    const getar = umur < 1.1 ? Math.sin(umur * 65) * 0.08 * (1 - umur / 1.1) : 0;

    if (gembokRef.current) {
      const target = terkunci ? 1 : 0;
      const sk = THREE.MathUtils.damp(gembokRef.current.scale.x, target, 9, d);
      gembokRef.current.scale.setScalar(Math.max(0.0001, sk));
      gembokRef.current.visible = sk > 0.02;
      gembokRef.current.position.set(pFeeder[0] + getar, pFeeder[1] + 0.72 + Math.sin(t * 2.6) * 0.045, pFeeder[2]);
      gembokRef.current.rotation.y = Math.sin(t * 1.1) * 0.45 + getar * 5;
    }
    if (kilatRef.current) {
      kilatRef.current.visible = umur < 1.1;
      kilatRef.current.scale.setScalar(0.8 + umur * 2.2);
      kilatRef.current.material.opacity = Math.max(0, 0.85 * (1 - umur / 1.1));
    }
  });

  return (
    <group>
      {/* Tiang penopang galvanis + pelat dasar */}
      <mesh position={[pFeeder[0] * 1.09, (pFeeder[1] - 0.14) / 2, pFeeder[2] * 1.09]}>
        <cylinderGeometry args={[0.042, 0.048, pFeeder[1] - 0.14, 12]} />
        <meshStandardMaterial color="#90a4ae" metalness={0.65} roughness={0.3} />
      </mesh>
      <mesh position={[pFeeder[0] * 1.09, 0.03, pFeeder[2] * 1.09]}>
        <cylinderGeometry args={[0.14, 0.15, 0.06, 16]} />
        <meshStandardMaterial color="#607d8b" metalness={0.6} roughness={0.4} />
      </mesh>
      {/* Lengan penyangga hopper */}
      <mesh position={[pFeeder[0] * 1.04, pFeeder[1] - 0.06, pFeeder[2] * 1.04]} rotation-y={-Math.PI / 4}>
        <boxGeometry args={[0.38, 0.045, 0.055]} />
        <meshStandardMaterial color="#78909c" metalness={0.6} roughness={0.35} />
      </mesh>
      {/* Unit Hopper Auto-Feeder + tutup + pakan di dalam + Servo MG996R */}
      <group position={pFeeder}>
        <mesh castShadow>
          <cylinderGeometry args={[0.31, 0.11, 0.46, 28]} />
          <meshStandardMaterial color={k.akt.servo ? PALET.hijau : '#eef3f4'} metalness={0.25} roughness={0.32} />
        </mesh>
        {/* Tutup hopper hijau */}
        <mesh position-y={0.25}>
          <cylinderGeometry args={[0.33, 0.33, 0.055, 28]} />
          <meshStandardMaterial color={PALET.hijau} roughness={0.38} />
        </mesh>
        <mesh position-y={0.295}>
          <cylinderGeometry args={[0.06, 0.06, 0.04, 16]} />
          <meshStandardMaterial color="#263238" roughness={0.4} />
        </mesh>
        {/* Cincin status LED */}
        <mesh position-y={0.14} rotation-x={Math.PI / 2}>
          <torusGeometry args={[0.275, 0.014, 8, 28]} />
          <meshStandardMaterial
            color={terkunci ? STATUS.cleaning.solid : k.akt.servo ? PALET.hijau : PALET.teal}
            emissive={terkunci ? STATUS.cleaning.solid : k.akt.servo ? PALET.hijau : PALET.teal}
            emissiveIntensity={terkunci || k.akt.servo ? 0.9 : 0.25}
          />
        </mesh>
        {/* Servo MG996R + corong & cakram pelontar */}
        <RoundedBox args={[0.14, 0.14, 0.1]} radius={0.02} position={[0.15, -0.2, 0]}>
          <meshStandardMaterial color={PALET.biru} metalness={0.35} roughness={0.35} />
        </RoundedBox>
        <mesh ref={cakramRef} position-y={-0.27}>
          <cylinderGeometry args={[0.13, 0.13, 0.03, 18]} />
          <meshStandardMaterial color="#37474f" metalness={0.7} roughness={0.25} />
        </mesh>
      </group>
      {/* Pelet pakan */}
      <points ref={peletRef}>
        <bufferGeometry><bufferAttribute attach="attributes-position" args={[data.pos, 3]} /></bufferGeometry>
        <pointsMaterial size={0.11} color="#B47330" />
      </points>
      {/* Gembok 3D Safety Interlock */}
      <group ref={gembokRef} position={[pFeeder[0], pFeeder[1] + 0.72, pFeeder[2]]} visible={false}>
        <RoundedBox args={[0.34, 0.28, 0.14]} radius={0.04} position-y={-0.06}>
          <meshStandardMaterial color={STATUS.cleaning.solid} emissive={STATUS.cleaning.ink} emissiveIntensity={0.65} />
        </RoundedBox>
        <mesh position-y={0.09}>
          <torusGeometry args={[0.11, 0.028, 12, 28, Math.PI]} />
          <meshStandardMaterial color="#e2e8f0" metalness={0.8} roughness={0.25} />
        </mesh>
      </group>
      <mesh ref={kilatRef} position={[pFeeder[0], pFeeder[1] + 0.2, pFeeder[2]]} rotation-x={Math.PI / 2} visible={false}>
        <torusGeometry args={[0.45, 0.025, 10, 36]} />
        <meshBasicMaterial color={STATUS.cleaning.solid} transparent opacity={0.8} />
      </mesh>
    </group>
  );
}

// ---------- Stasiun Dosing pH-Up / pH-Down Detail (Rak + Pompa Peristaltik + Selang + Tetesan) ----------
function DosingKolam3D({ k, r, tinggiDinding, tinggiAir }) {
  const tetes = useRef([]);
  const rotorUp = useRef();
  const rotorDown = useRef();
  const sudut = -Math.PI / 4;
  const cos = Math.cos(sudut);
  const sin = Math.sin(sudut);
  const px = cos * (r + 0.44);
  const pz = sin * (r + 0.44);
  const tx = cos * (r - 0.34);
  const tz = sin * (r - 0.34);
  const aktif = Boolean(k.akt.pompaUp || k.akt.pompaDown);
  const warna = k.akt.pompaUp ? PALET.hijau : STATUS.panen.solid;

  const selangGeo = useMemo(() => {
    const kurva = new THREE.CatmullRomCurve3([
      new THREE.Vector3(px, 0.78, pz),
      new THREE.Vector3(cos * (r + 0.14), tinggiDinding + 0.34, sin * (r + 0.14)),
      new THREE.Vector3(tx, tinggiDinding + 0.22, tz),
    ]);
    return new THREE.TubeGeometry(kurva, 22, 0.018, 8, false);
  }, [px, pz, tx, tz, cos, sin, r, tinggiDinding]);
  useEffect(() => () => selangGeo.dispose(), [selangGeo]);

  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime;
    const d = Math.min(0.05, dt);
    if (rotorUp.current && k.akt.pompaUp) rotorUp.current.rotation.z -= d * 10;
    if (rotorDown.current && k.akt.pompaDown) rotorDown.current.rotation.z -= d * 10;
    tetes.current.forEach((m, j) => {
      if (!m) return;
      m.visible = aktif;
      if (!aktif) return;
      const u = (t * 1.6 + j / 5) % 1;
      m.position.set(tx, tinggiDinding + 0.2 - u * (tinggiDinding + 0.2 - tinggiAir), tz);
    });
  });

  return (
    <group>
      {/* Rak stasiun dosing pH */}
      <group position={[px, 0, pz]} rotation-y={-sudut}>
        <RoundedBox args={[0.42, 0.05, 0.56]} radius={0.015} position-y={0.22}>
          <meshStandardMaterial color="#cfd8dc" metalness={0.5} roughness={0.35} />
        </RoundedBox>
        {[[-0.16, -0.22], [0.16, -0.22], [-0.16, 0.22], [0.16, 0.22]].map(([lx, lz], idx) => (
          <mesh key={idx} position={[lx, 0.11, lz]}>
            <cylinderGeometry args={[0.018, 0.018, 0.22, 8]} />
            <meshStandardMaterial color="#78909c" metalness={0.6} roughness={0.35} />
          </mesh>
        ))}
        {/* Jerigen pH-Up (hijau) + tutup */}
        <mesh position={[0, 0.42, -0.14]}>
          <cylinderGeometry args={[0.095, 0.095, 0.36, 18]} />
          <meshStandardMaterial color={PALET.hijau} emissive={PALET.hijau} emissiveIntensity={k.akt.pompaUp ? 0.8 : 0.08} roughness={0.3} />
        </mesh>
        <mesh position={[0, 0.62, -0.14]}>
          <cylinderGeometry args={[0.036, 0.036, 0.05, 12]} />
          <meshStandardMaterial color="#263238" />
        </mesh>
        {/* Jerigen pH-Down (ungu) + tutup */}
        <mesh position={[0, 0.42, 0.14]}>
          <cylinderGeometry args={[0.095, 0.095, 0.36, 18]} />
          <meshStandardMaterial color={STATUS.panen.solid} emissive={STATUS.panen.solid} emissiveIntensity={k.akt.pompaDown ? 0.8 : 0.08} roughness={0.3} />
        </mesh>
        <mesh position={[0, 0.62, 0.14]}>
          <cylinderGeometry args={[0.036, 0.036, 0.05, 12]} />
          <meshStandardMaterial color="#263238" />
        </mesh>
        {/* Panel 2× Pompa Peristaltik di atas jerigen */}
        <RoundedBox args={[0.1, 0.26, 0.48]} radius={0.02} position={[-0.12, 0.72, 0]}>
          <meshStandardMaterial color="#1E3A47" roughness={0.4} metalness={0.3} />
        </RoundedBox>
        <mesh ref={rotorUp} position={[-0.18, 0.74, -0.12]} rotation-y={Math.PI / 2}>
          <cylinderGeometry args={[0.065, 0.065, 0.04, 14]} />
          <meshStandardMaterial color={PALET.hijau} emissive={PALET.hijau} emissiveIntensity={k.akt.pompaUp ? 1.0 : 0.1} />
        </mesh>
        <mesh ref={rotorDown} position={[-0.18, 0.74, 0.12]} rotation-y={Math.PI / 2}>
          <cylinderGeometry args={[0.065, 0.065, 0.04, 14]} />
          <meshStandardMaterial color={STATUS.panen.solid} emissive={STATUS.panen.solid} emissiveIntensity={k.akt.pompaDown ? 1.0 : 0.1} />
        </mesh>
      </group>
      {/* Selang silikon melengkung melewati bibir kolam + nosel tetes */}
      <mesh geometry={selangGeo}>
        <meshStandardMaterial color={aktif ? warna : '#b0bec5'} emissive={aktif ? warna : '#000000'} emissiveIntensity={aktif ? 0.45 : 0} transparent opacity={0.85} />
      </mesh>
      <mesh position={[tx, tinggiDinding + 0.2, tz]}>
        <cylinderGeometry args={[0.028, 0.018, 0.08, 10]} />
        <meshStandardMaterial color="#cfd8dc" metalness={0.7} roughness={0.25} />
      </mesh>
      {/* Tetesan dosing animasi ke dalam kolam */}
      {[0, 1, 2, 3, 4].map((j) => (
        <mesh key={j} ref={(el) => { tetes.current[j] = el; }} visible={false}>
          <sphereGeometry args={[0.065, 12, 12]} />
          <meshStandardMaterial color={warna} emissive={warna} emissiveIntensity={1.2} toneMapped={false} />
        </mesh>
      ))}
    </group>
  );
}

// ---------- Node ESP32 + Rak 5 Sensor Presisi (pH, TDS+MOSFET, DS18B20, JSN-SR04T, DO) ----------
function NodeSensor3D({ sim, k, pNode, tinggiDinding, tinggiAir, nodeTerisolasi }) {
  const sonarRef = useRef();
  const ledRef = useRef();

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (sonarRef.current) {
      const f = (t * 0.9) % 1;
      sonarRef.current.position.y = tinggiDinding + 0.08 - f * Math.max(0.18, tinggiDinding + 0.08 - tinggiAir);
      const s = 0.4 + f * 1.6;
      sonarRef.current.scale.set(s, s, 1);
      sonarRef.current.material.opacity = (1 - f) * 0.65;
    }
    if (ledRef.current) {
      ledRef.current.material.emissiveIntensity = nodeTerisolasi
        ? (Math.sin(t * 10) > 0 ? 1.8 : 0.1)
        : k.online
          ? 0.7 + 0.5 * Math.sin(t * 3)
          : 0.05;
    }
  });

  const warnaBox = nodeTerisolasi ? STATUS.keamanan.solid : !k.online ? '#78909c' : PALET.biru;

  return (
    <group position={pNode}>
      {/* Tiang galvanis + pelat dasar */}
      <mesh position-y={(tinggiDinding + 0.64) / 2}>
        <cylinderGeometry args={[0.044, 0.05, tinggiDinding + 0.64, 12]} />
        <meshStandardMaterial color="#90a4ae" metalness={0.65} roughness={0.3} />
      </mesh>
      <mesh position-y={0.03}>
        <cylinderGeometry args={[0.13, 0.14, 0.06, 16]} />
        <meshStandardMaterial color="#607d8b" metalness={0.6} roughness={0.4} />
      </mesh>

      {/* Box IP65 ESP32 + jendela PCB & ADS1115 + antena Wi-Fi SMA */}
      <group position-y={tinggiDinding + 0.68} rotation-y={-Math.PI / 4}>
        <RoundedBox args={[0.42, 0.3, 0.2]} radius={0.03} castShadow>
          <meshStandardMaterial color={warnaBox} emissive={warnaBox} emissiveIntensity={nodeTerisolasi ? 0.55 : 0.12} roughness={0.35} />
        </RoundedBox>
        {/* Jendela transparan + PCB ESP32 & ADS1115 */}
        <mesh position={[0, 0, 0.102]}>
          <planeGeometry args={[0.3, 0.18]} />
          <meshStandardMaterial color="#0F2B24" roughness={0.2} metalness={0.2} />
        </mesh>
        <mesh position={[-0.06, 0, 0.106]}>
          <boxGeometry args={[0.12, 0.11, 0.01]} />
          <meshStandardMaterial color="#1B5E20" />
        </mesh>
        <mesh position={[0.07, 0.02, 0.106]}>
          <boxGeometry args={[0.07, 0.06, 0.01]} />
          <meshStandardMaterial color={PALET.biru} emissive={PALET.biru} emissiveIntensity={0.4} />
        </mesh>
        {/* LED telemetri */}
        <mesh ref={ledRef} position={[0.14, 0.09, 0.106]}>
          <sphereGeometry args={[0.022, 10, 10]} />
          <meshStandardMaterial
            color={nodeTerisolasi ? STATUS.keamanan.solid : k.online ? PALET.hijau : '#90a4ae'}
            emissive={nodeTerisolasi ? STATUS.keamanan.solid : k.online ? PALET.hijau : '#000'}
            emissiveIntensity={0.9}
          />
        </mesh>
        {/* Antena SMA Wi-Fi */}
        <mesh position={[0.14, 0.27, 0]}>
          <cylinderGeometry args={[0.012, 0.016, 0.28, 8]} />
          <meshStandardMaterial color="#1e293b" roughness={0.35} />
        </mesh>
      </group>

      {/* Boom lengan penyangga rak probe masuk ke atas kolam */}
      <mesh position={[-0.28, tinggiDinding + 0.18, -0.28]} rotation-y={Math.PI / 4}>
        <boxGeometry args={[0.74, 0.045, 0.07]} />
        <meshStandardMaterial color="#cfd8dc" metalness={0.65} roughness={0.28} />
      </mesh>
      <RoundedBox args={[0.34, 0.06, 0.18]} radius={0.018} position={[-0.5, tinggiDinding + 0.16, -0.5]} rotation-y={Math.PI / 4}>
        <meshStandardMaterial color="#37474f" roughness={0.4} />
      </RoundedBox>

      {/* 1. Probe pH (konektor BNC biru) */}
      <group position={[-0.56, tinggiDinding - 0.34, -0.56]}>
        <mesh><cylinderGeometry args={[0.022, 0.02, 0.96, 10]} /><meshStandardMaterial color={PALET.biru} roughness={0.3} /></mesh>
        <mesh position-y={0.5}><cylinderGeometry args={[0.032, 0.026, 0.08, 10]} /><meshStandardMaterial color="#0b4f82" /></mesh>
        <mesh position-y={-0.5}><sphereGeometry args={[0.026, 10, 10]} /><meshStandardMaterial color="#80deea" transparent opacity={0.85} /></mesh>
      </group>

      {/* 2. Probe TDS + MOSFET Sequential Reading */}
      <group position={[-0.49, tinggiDinding - 0.34, -0.51]}>
        <mesh><cylinderGeometry args={[0.022, 0.022, 0.92, 10]} /><meshStandardMaterial color="#263238" roughness={0.4} /></mesh>
        <mesh position-y={-0.48}><cylinderGeometry args={[0.016, 0.016, 0.08, 8]} /><meshStandardMaterial color="#e2e8f0" metalness={0.85} roughness={0.2} /></mesh>
      </group>

      {/* 3. Probe Suhu DS18B20 (ujung kapsul stainless) */}
      <group position={[-0.43, tinggiDinding - 0.32, -0.46]}>
        <mesh><cylinderGeometry args={[0.016, 0.016, 0.88, 10]} /><meshStandardMaterial color="#455a64" /></mesh>
        <mesh position-y={-0.46}><cylinderGeometry args={[0.024, 0.024, 0.14, 12]} /><meshStandardMaterial color="#eceff1" metalness={0.9} roughness={0.18} /></mesh>
      </group>

      {/* 4. Probe DO (membran toska, aktif bila konfigurasi pasca-hibah) */}
      {sim.adaDo && (
        <group position={[-0.52, tinggiDinding - 0.36, -0.44]}>
          <mesh><cylinderGeometry args={[0.024, 0.024, 0.96, 10]} /><meshStandardMaterial color={PALET.toska} roughness={0.3} /></mesh>
          <mesh position-y={-0.5}><cylinderGeometry args={[0.028, 0.026, 0.09, 12]} /><meshStandardMaterial color="#b2ebf2" metalness={0.5} roughness={0.25} /></mesh>
        </group>
      )}

      {/* 5. Sensor Level Ultrasonik JSN-SR04T (di atas permukaan air + gelombang sonar) */}
      <group position={[-0.42, tinggiDinding + 0.1, -0.55]}>
        <mesh><cylinderGeometry args={[0.045, 0.045, 0.07, 16]} /><meshStandardMaterial color="#263238" metalness={0.4} roughness={0.35} /></mesh>
        <mesh position-y={-0.038}><cylinderGeometry args={[0.036, 0.036, 0.015, 16]} /><meshStandardMaterial color="#cfd8dc" metalness={0.8} roughness={0.2} /></mesh>
      </group>
      <mesh ref={sonarRef} position={[-0.42, tinggiDinding, -0.55]} rotation-x={-Math.PI / 2}>
        <ringGeometry args={[0.05, 0.075, 24]} />
        <meshBasicMaterial color={PALET.teal} transparent opacity={0.55} side={THREE.DoubleSide} />
      </mesh>
    </group>
  );
}

function CincinIsolasi({ aktif, r }) {
  const ref = useRef();
  useFrame(({ clock }) => {
    if (!ref.current) return;
    ref.current.visible = aktif;
    const s = 1 + 0.06 * Math.sin(clock.elapsedTime * 6);
    ref.current.scale.set(s, s, s);
  });
  return (
    <mesh ref={ref} rotation-x={-Math.PI / 2} position-y={0.05}>
      <ringGeometry args={[r, r + 0.2, 48]} />
      <meshBasicMaterial color={STATUS.keamanan.solid} transparent opacity={0.9} side={THREE.DoubleSide} />
    </mesh>
  );
}

// ---------- Kolam Lingkaran (Bundar Terpal Cekung) ----------
function Kolam3D({ sim, k, pos, terpilih, onPilih, label }) {
  const r = radiusKolam(k);
  const tinggiDinding = k.geom.kedalamanM + 0.28;
  const tinggiAir = Math.max(0.12, k.geom.kedalamanM * (k.air.volumeL / k.geom.V0));
  const airObj = useMemo(() => new THREE.Color(), []);
  const air = warnaAir(k, airObj);
  const info = INFO_STATE[k.fsm.state];
  const terkunci = sim.terkunci(k);
  const nodeTerisolasi = Boolean(k.terisolasi || sim.keamanan.terisolasi?.(k.id));
  const sudutNode = Math.PI / 4;
  const pNode = [Math.cos(sudutNode) * (r + 0.36), 0, Math.sin(sudutNode) * (r + 0.36)];
  const sudutFeeder = (3 * Math.PI) / 4;
  const pFeeder = [Math.cos(sudutFeeder) * (r - 0.22), tinggiDinding + 0.92, Math.sin(sudutFeeder) * (r - 0.22)];
  const lumpur = Math.min(1, (k.air.lumpurKg || 0) / 25);
  const tiang = useMemo(() => Array.from({ length: 16 }, (_, i) => (i / 16) * Math.PI * 2), []);
  const warnaCincin = WARNA_CINCIN[k.fsm.state] || PALET.hijau;

  return (
    <group position={[pos[0], 0, pos[1]]}>
      <group
        onClick={(e) => { e.stopPropagation(); onPilih(k.id); }}
        onPointerOver={() => { document.body.style.cursor = 'pointer'; }}
        onPointerOut={() => { document.body.style.cursor = ''; }}
      >
        {/* Dinding terpal lingkaran */}
        <mesh position-y={tinggiDinding / 2} castShadow receiveShadow>
          <cylinderGeometry args={[r, r, tinggiDinding, 56, 1, true]} />
          <meshStandardMaterial color={PALET.biru} roughness={0.68} side={THREE.DoubleSide} />
        </mesh>
        {/* Rangka wiremesh + cincin status FSM di bibir atas */}
        {[0.12, tinggiDinding * 0.55].map((y) => (
          <mesh key={y} position-y={y} rotation-x={Math.PI / 2}>
            <torusGeometry args={[r + 0.03, 0.022, 6, 56]} />
            <meshStandardMaterial color="#cfd8dc" metalness={0.65} roughness={0.32} />
          </mesh>
        ))}
        {tiang.map((a) => (
          <mesh key={a} position={[Math.cos(a) * (r + 0.04), tinggiDinding / 2, Math.sin(a) * (r + 0.04)]}>
            <cylinderGeometry args={[0.022, 0.022, tinggiDinding, 6]} />
            <meshStandardMaterial color="#cfd8dc" metalness={0.65} roughness={0.32} />
          </mesh>
        ))}
        <mesh position-y={tinggiDinding + 0.03} rotation-x={Math.PI / 2}>
          <torusGeometry args={[r + 0.02, 0.06, 10, 64]} />
          <meshStandardMaterial color={warnaCincin} emissive={warnaCincin} emissiveIntensity={terkunci ? 0.65 : 0.35} roughness={0.35} />
        </mesh>

        {/* Dasar kolam cekung mengerucut + lubang drain tengah + endapan */}
        <mesh position-y={0.07} receiveShadow>
          <cylinderGeometry args={[r - 0.02, 0.24, 0.12, 56, 1, true]} />
          <meshStandardMaterial color={RAMP.biru[700]} roughness={0.82} side={THREE.DoubleSide} />
        </mesh>
        <mesh position-y={0.02} rotation-x={-Math.PI / 2}>
          <circleGeometry args={[r, 56]} />
          <meshStandardMaterial color={RAMP.biru[800]} />
        </mesh>
        <mesh position-y={0.04} rotation-x={-Math.PI / 2}>
          <circleGeometry args={[0.24, 24]} />
          <meshStandardMaterial color="#132A22" />
        </mesh>
        <mesh position-y={0.06} rotation-x={-Math.PI / 2}>
          <circleGeometry args={[0.38 + 0.95 * lumpur, 32]} />
          <meshStandardMaterial color="#594426" transparent opacity={0.45 + 0.5 * lumpur} />
        </mesh>

        {/* Permukaan air bergelombang */}
        <PermukaanAir k={k} r={r} tinggiAir={tinggiAir} warna={air} />
      </group>

      {/* Animasi biota, gelembung aerator & arus spiral di dalam kolam */}
      <BiotaKolam k={k} r={r} tinggiAir={tinggiAir} terkunci={terkunci} />
      <Gelembung k={k} r={r} tinggiAir={tinggiAir} />
      <Arus k={k} r={r} y={tinggiAir} />

      {/* Cincin pilih kolam (lingkaran) & karantina siber */}
      {terpilih && (
        <mesh rotation-x={-Math.PI / 2} position-y={0.03}>
          <ringGeometry args={[r + 0.38, r + 0.54, 64]} />
          <meshBasicMaterial color={RAMP.teal[300]} side={THREE.DoubleSide} />
        </mesh>
      )}
      <CincinIsolasi aktif={nodeTerisolasi} r={r + 0.16} />

      {/* Node ESP32 + Rak 5 Sensor Presisi */}
      <NodeSensor3D
        sim={sim}
        k={k}
        pNode={pNode}
        tinggiDinding={tinggiDinding}
        tinggiAir={tinggiAir}
        nodeTerisolasi={nodeTerisolasi}
      />

      {/* Auto-feeder + pelet + gembok interlock */}
      <AutoFeeder3D k={k} terkunci={terkunci} pFeeder={pFeeder} tinggiAir={tinggiAir} />

      {/* Stasiun dosing pH + tetesan */}
      <DosingKolam3D k={k} r={r} tinggiDinding={tinggiDinding} tinggiAir={tinggiAir} />

      {/* Inlet air bersih */}
      <group position={[0, 0, -(r + 0.1)]}>
        <mesh position={[0, tinggiDinding + 0.12, 0.15]} rotation-x={Math.PI / 2}>
          <cylinderGeometry args={[0.06, 0.06, 0.5, 10]} />
          <meshStandardMaterial color="#b0bec5" />
        </mesh>
        {k.akt.inlet && (
          <mesh position={[0, (tinggiDinding + tinggiAir) / 2, 0.42]}>
            <cylinderGeometry args={[0.045, 0.07, tinggiDinding - tinggiAir + 0.1, 8]} />
            <meshStandardMaterial color="#B5E9ED" transparent opacity={0.82} emissive={PALET.teal} emissiveIntensity={0.35} />
          </mesh>
        )}
      </group>

      <Label3D
        tampil={label}
        position={[0, tinggiDinding + 1.55, 0]}
        judul={k.nama}
        sub={`${info?.label} · pH ${k.ukur.ph == null ? 'NULL' : k.ukur.ph.toFixed(1)}`}
        nada={info?.nada}
        terpilih={terpilih}
        onClick={() => onPilih(k.id)}
      />
    </group>
  );
}

// ---------- Pipa Drain → Unit Pemisah Limbah (Multi-Partikel Mengalir) ----------
function PipaDrain({ k, dari, ke }) {
  const kurva = useMemo(() => new THREE.CatmullRomCurve3([
    new THREE.Vector3(dari[0], 0.08, dari[1]),
    new THREE.Vector3(dari[0] * 0.6 + ke[0] * 0.4, 0.08, dari[1] * 0.4 + ke[1] * 0.6),
    new THREE.Vector3(ke[0], 0.08, ke[1] - 1.2),
    new THREE.Vector3(ke[0], 3.4, ke[1] - 0.6),
  ]), [dari, ke]);
  const geo = useMemo(() => new THREE.TubeGeometry(kurva, 44, 0.075, 8, false), [kurva]);
  useEffect(() => () => geo.dispose(), [geo]);

  const N = 10;
  const partikel = useRef([]);
  const uRef = useRef(0);
  useFrame((_, dt) => {
    const on = Boolean(k.akt.drain);
    if (on) uRef.current = (uRef.current + dt * 0.42) % 1;
    partikel.current.forEach((m, i) => {
      if (!m) return;
      m.visible = on;
      if (!on) return;
      const p = kurva.getPointAt((uRef.current + i / N) % 1);
      m.position.copy(p);
    });
  });

  return (
    <group>
      <mesh geometry={geo}>
        <meshStandardMaterial color={k.akt.drain ? '#7C5A34' : '#9aa7ab'} transparent opacity={k.akt.drain ? 0.55 : 0.72} />
      </mesh>
      {Array.from({ length: N }, (_, i) => (
        <mesh key={i} ref={(el) => { partikel.current[i] = el; }} visible={false}>
          <sphereGeometry args={[0.11, 8, 8]} />
          <meshStandardMaterial color={STATUS.aerasi.solid} emissive={STATUS.aerasi.solid} emissiveIntensity={0.65} />
        </mesh>
      ))}
    </group>
  );
}

// ---------- Unit Pemisah Limbah Detail (Corong + Stirrer + Ball Valve + YF-S201 + Tangki IBC + Pupuk Padat) ----------
function UnitLimbah3D({ sim, pos, label }) {
  const L = sim.limbah;
  const baling = useRef();
  const rpmRef = useRef(0);
  const alirPoc = useRef([]);
  const ledFlowRef = useRef();
  const saringanWarna = useMemo(() => new THREE.Color(), []);
  const isi = Math.min(1, L.corong.isiPersen / 100);
  const hF = 1.35;
  const rAtas = 0.88;
  const rBawah = 0.16;
  const yF = 2.6;
  const hCair = Math.max(0.03, hF * isi);
  const rCair = rBawah + (rAtas - rBawah) * isi;
  const poc = Math.min(1, L.tangkiPoc.isiL / L.tangkiPoc.kapasitasL);
  const padat = Math.min(1, L.pupukPadat.wadahKg / 40 + L.corong.keranjangPersen / 200);
  const katupBuka = L.katupBawah.posisi > 0.5;
  const mengalir = L.debit.lpmAktual > 0.05;
  const info = INFO_STATE[L.state];
  saringanWarna.copy(WARNA_SARINGAN_BERSIH).lerp(WARNA_SARINGAN_KOTOR, Math.min(1, L.corong.keranjangPersen / 100));

  useFrame(({ clock }, dt) => {
    const d = Math.min(0.05, dt);
    const targetRpm = L.pengaduk.aktif ? 11.5 : 0;
    rpmRef.current = THREE.MathUtils.damp(rpmRef.current, targetRpm, 5.5, d);
    if (baling.current && rpmRef.current > 0.02) baling.current.rotation.y += d * rpmRef.current;
    if (ledFlowRef.current) {
      ledFlowRef.current.material.emissiveIntensity = mengalir ? (0.8 + 0.8 * Math.sin(clock.elapsedTime * 12)) : 0.08;
    }
    alirPoc.current.forEach((m, i) => {
      if (!m) return;
      m.visible = mengalir;
      if (!mengalir) return;
      const u = (clock.elapsedTime * 0.9 + i / 6) % 1;
      m.position.set(0.05 + u * 1.85, yF - hF / 2 - 0.45, 0);
    });
  });

  return (
    <group position={[pos[0], 0, pos[1]]}>
      {/* Rangka baja galvanis 4 kaki + palang pengaku */}
      {[[-0.76, -0.76], [0.76, -0.76], [-0.76, 0.76], [0.76, 0.76]].map(([x, z], i) => (
        <group key={i}>
          <mesh position={[x, (yF - hF / 2 + 0.55) / 2, z]}>
            <boxGeometry args={[0.075, yF - hF / 2 + 0.55, 0.075]} />
            <meshStandardMaterial color="#78909c" metalness={0.6} roughness={0.35} />
          </mesh>
          <mesh position={[x, 0.03, z]}>
            <boxGeometry args={[0.16, 0.06, 0.16]} />
            <meshStandardMaterial color="#546e7a" metalness={0.5} roughness={0.45} />
          </mesh>
        </group>
      ))}
      <mesh position={[0, yF - hF / 2 + 0.35, -0.76]}><boxGeometry args={[1.52, 0.06, 0.06]} /><meshStandardMaterial color="#78909c" metalness={0.6} /></mesh>
      <mesh position={[0, yF - hF / 2 + 0.35, 0.76]}><boxGeometry args={[1.52, 0.06, 0.06]} /><meshStandardMaterial color="#78909c" metalness={0.6} /></mesh>
      <mesh position={[-0.76, yF - hF / 2 + 0.35, 0]}><boxGeometry args={[0.06, 0.06, 1.52]} /><meshStandardMaterial color="#78909c" metalness={0.6} /></mesh>
      <mesh position={[0.76, yF - hF / 2 + 0.35, 0]}><boxGeometry args={[0.06, 0.06, 1.52]} /><meshStandardMaterial color="#78909c" metalness={0.6} /></mesh>

      {/* Corong pemisah + flensa bibir atas stainless */}
      <mesh position-y={yF}>
        <cylinderGeometry args={[rAtas, rBawah, hF, 44, 1, true]} />
        <meshStandardMaterial color="#d9e6e8" metalness={0.55} roughness={0.22} transparent opacity={0.42} side={THREE.DoubleSide} />
      </mesh>
      <mesh position-y={yF + hF / 2} rotation-x={Math.PI / 2}>
        <torusGeometry args={[rAtas, 0.032, 10, 44]} />
        <meshStandardMaterial color="#cfd8dc" metalness={0.75} roughness={0.25} />
      </mesh>
      {isi > 0.01 && (
        <mesh position-y={yF - hF / 2 + hCair / 2}>
          <cylinderGeometry args={[rCair, rBawah, hCair, 36]} />
          <meshStandardMaterial color={PALET.teal} transparent opacity={0.78} />
        </mesh>
      )}
      {/* Keranjang saringan stainless lepas-pasang */}
      <mesh position-y={yF - hF / 2 + 0.02}>
        <cylinderGeometry args={[rBawah + 0.08, rBawah + 0.06, 0.05, 28]} />
        <meshStandardMaterial color={saringanWarna} metalness={0.5} roughness={0.45} />
      </mesh>
      {/* Motor DC Stirrer 12V + jembatan dudukan + poros + baling-baling */}
      <mesh position-y={yF + hF / 2 + 0.34}><boxGeometry args={[1.86, 0.06, 0.14]} /><meshStandardMaterial color="#607d8b" metalness={0.6} /></mesh>
      <mesh position-y={yF + 0.25}>
        <cylinderGeometry args={[0.03, 0.03, hF + 0.44, 10]} />
        <meshStandardMaterial color="#b0bec5" metalness={0.75} roughness={0.25} />
      </mesh>
      <RoundedBox args={[0.34, 0.26, 0.34]} radius={0.04} position-y={yF + hF / 2 + 0.5}>
        <meshStandardMaterial color={PALET.biru} metalness={0.35} roughness={0.35} />
      </RoundedBox>
      <group ref={baling} position-y={yF - hF / 2 + 0.25}>
        <mesh><boxGeometry args={[0.58, 0.045, 0.095]} /><meshStandardMaterial color={L.pengaduk.aktif ? PALET.toska : '#90a4ae'} emissive={L.pengaduk.aktif ? PALET.toska : '#000'} emissiveIntensity={0.45} /></mesh>
        <mesh rotation-y={Math.PI / 2}><boxGeometry args={[0.58, 0.045, 0.095]} /><meshStandardMaterial color={L.pengaduk.aktif ? PALET.toska : '#90a4ae'} emissive={L.pengaduk.aktif ? PALET.toska : '#000'} emissiveIntensity={0.45} /></mesh>
      </group>

      {/* Motorized Ball Valve 12V (badan katup + kotak aktuator) */}
      <group position-y={yF - hF / 2 - 0.2}>
        <mesh>
          <sphereGeometry args={[0.13, 18, 18]} />
          <meshStandardMaterial color={katupBuka ? STATUS.normal.solid : STATUS.cleaning.solid} emissive={katupBuka ? STATUS.normal.solid : STATUS.cleaning.solid} emissiveIntensity={0.45} />
        </mesh>
        <RoundedBox args={[0.18, 0.18, 0.18]} radius={0.03} position={[-0.2, 0, 0]}>
          <meshStandardMaterial color={PALET.biru} roughness={0.35} metalness={0.35} />
        </RoundedBox>
      </group>

      {/* Pipa keluaran + Sensor Waterflow Hall YF-S201 */}
      <mesh position={[0.92, yF - hF / 2 - 0.45, 0]} rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[0.055, 0.055, 1.85, 12]} />
        <meshStandardMaterial color={mengalir ? PALET.teal : '#9aa7ab'} transparent opacity={0.62} />
      </mesh>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <mesh key={i} ref={(el) => { alirPoc.current[i] = el; }} visible={false}>
          <sphereGeometry args={[0.075, 10, 10]} />
          <meshStandardMaterial color={PALET.hijau} emissive={PALET.hijau} emissiveIntensity={0.9} />
        </mesh>
      ))}
      <group position={[0.78, yF - hF / 2 - 0.45, 0]}>
        <mesh rotation-z={Math.PI / 2}>
          <cylinderGeometry args={[0.1, 0.1, 0.26, 16]} />
          <meshStandardMaterial color="#1e293b" roughness={0.4} />
        </mesh>
        <RoundedBox args={[0.18, 0.14, 0.14]} radius={0.02} position-y={0.12}>
          <meshStandardMaterial color={PALET.biru} roughness={0.35} />
        </RoundedBox>
        <mesh ref={ledFlowRef} position={[0, 0.16, 0.075]}>
          <sphereGeometry args={[0.025, 10, 10]} />
          <meshStandardMaterial color={PALET.hijau} emissive={PALET.hijau} emissiveIntensity={0.1} />
        </mesh>
      </group>

      {/* Tangki POC (IBC dengan rangka pipa galvanis + Float Switch) */}
      <group position={[2.25, 0, 0]}>
        <RoundedBox args={[1.15, 1.4, 1.15]} radius={0.06} position-y={0.7}>
          <meshStandardMaterial color="#eceff1" transparent opacity={0.34} />
        </RoundedBox>
        {[0.38, 0.96].map((ry) => (
          <mesh key={ry} position-y={ry}>
            <boxGeometry args={[1.2, 0.035, 1.2]} />
            <meshStandardMaterial color="#90a4ae" metalness={0.65} roughness={0.3} wireframe />
          </mesh>
        ))}
        <mesh position-y={1.44}><cylinderGeometry args={[0.14, 0.14, 0.08, 16]} /><meshStandardMaterial color="#263238" /></mesh>
        <mesh position-y={0.02 + (1.36 * poc) / 2} scale={[1, Math.max(0.02, poc), 1]}>
          <boxGeometry args={[1.04, 1.36, 1.04]} />
          <meshStandardMaterial color={PALET.hijau} transparent opacity={0.86} />
        </mesh>
        {/* Float Switch */}
        <mesh position={[0.64, 1.3, 0]} rotation-z={Math.PI / 2}>
          <cylinderGeometry args={[0.018, 0.018, 0.18, 8]} />
          <meshStandardMaterial color="#607d8b" />
        </mesh>
        <mesh position={[0.74, 1.3, 0]}>
          <sphereGeometry args={[0.08, 14, 14]} />
          <meshStandardMaterial
            color={L.tangkiPoc.floatPenuh ? STATUS.aerasi.solid : STATUS.normal.solid}
            emissive={L.tangkiPoc.floatPenuh ? STATUS.aerasi.solid : STATUS.normal.solid}
            emissiveIntensity={L.tangkiPoc.floatPenuh ? 1.1 : 0.35}
          />
        </mesh>
      </group>

      {/* Wadah Pupuk Padat */}
      <group position={[-1.75, 0, 0]}>
        <RoundedBox args={[0.94, 0.52, 0.74]} radius={0.04} position-y={0.26}>
          <meshStandardMaterial color="#8d6e63" transparent opacity={0.42} />
        </RoundedBox>
        <mesh position-y={0.02 + 0.23 * padat} scale={[1, Math.max(0.03, padat), 1]}>
          <boxGeometry args={[0.84, 0.46, 0.64]} />
          <meshStandardMaterial color="#5b4a32" />
        </mesh>
      </group>

      <Label3D
        tampil={label}
        position={[0, yF + hF / 2 + 1.18, 0]}
        judul="Unit Pemisah Limbah"
        sub={`${info?.label}${L.pengaduk.aktif ? ' · Stirrer ON' : ''} · ${L.debit.lpm.toFixed(1)} L/m`}
        nada={info?.nada}
      />
    </group>
  );
}

// ---------- Master Smart Security Gateway Arduino UNO Q 4GB + Tiang Sensor Cuaca Lokal ----------
function Gateway3D({ sim, pos, label }) {
  const gw = sim.gateway;
  const ledKeamanan = useRef();
  const buzzer = useRef();
  const anemometer = useRef();
  const terburuk = sim.kolam.reduce((m, k) => {
    const urut = ['NORMAL', 'AERATION_ALERT', 'PH_RECOVERY', 'CLEANING', 'SECURITY_ISOLATION'];
    return urut.indexOf(k.fsm.state) > urut.indexOf(m) ? k.fsm.state : m;
  }, 'NORMAL');
  const layar = gw.mpu.status === 'HANG' ? STATUS.aerasi.solid : WARNA_STATE[terburuk] || STATUS.normal.solid;
  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime;
    const d = Math.min(0.05, dt);
    if (ledKeamanan.current) ledKeamanan.current.material.emissiveIntensity = gw.led.keamanan ? (Math.sin(t * 10) > 0 ? 1.8 : 0.1) : 0;
    if (buzzer.current) { const s = gw.buzzer.aktif && !gw.buzzer.bisu ? 1 + 0.18 * Math.sin(t * 30) : 1; buzzer.current.scale.set(s, 1, s); }
    if (anemometer.current) {
      const hujan = sim.cuaca.kondisi.hujanMmJam || 0;
      anemometer.current.rotation.y += d * (2.2 + Math.min(10, hujan * 0.9));
    }
  });
  const led = [
    { on: gw.led.normal, c: STATUS.normal.solid },
    { on: gw.led.peringatan, c: STATUS.aerasi.solid },
    { on: gw.led.lockout, c: STATUS.cleaning.solid },
  ];
  return (
    <group position={[pos[0], 0, pos[1]]} rotation-y={Math.PI / 2}>
      {/* Tiang penyangga + tapak */}
      <mesh position-y={0.6}><cylinderGeometry args={[0.075, 0.085, 1.2, 14]} /><meshStandardMaterial color="#78909c" metalness={0.6} roughness={0.35} /></mesh>
      <mesh position-y={0.04}><cylinderGeometry args={[0.26, 0.28, 0.08, 20]} /><meshStandardMaterial color="#546e7a" metalness={0.55} /></mesh>
      {/* Kabinet NEMA IP65 Arduino UNO Q 4GB + kanopi pelindung hujan */}
      <RoundedBox args={[1.52, 1.06, 0.36]} radius={0.05} position-y={1.6} castShadow>
        <meshStandardMaterial color="#132A22" roughness={0.38} metalness={0.25} />
      </RoundedBox>
      <RoundedBox args={[1.64, 0.06, 0.5]} radius={0.02} position={[0, 2.15, 0.06]}>
        <meshStandardMaterial color="#37474f" metalness={0.55} roughness={0.35} />
      </RoundedBox>
      {/* Layar TFT 3,5–5" dalam bezel */}
      <RoundedBox args={[0.98, 0.66, 0.03]} radius={0.02} position={[-0.16, 1.64, 0.18]}>
        <meshStandardMaterial color="#09181A" roughness={0.25} />
      </RoundedBox>
      <mesh position={[-0.16, 1.64, 0.198]}><planeGeometry args={[0.9, 0.58]} /><meshStandardMaterial color={layar} emissive={layar} emissiveIntensity={0.62} /></mesh>
      {/* 4 LED FR-15 dengan cincin bezel */}
      {led.map((l, i) => (
        <mesh key={i} position={[0.52, 1.92 - i * 0.145, 0.19]}>
          <sphereGeometry args={[0.048, 12, 12]} />
          <meshStandardMaterial color={l.c} emissive={l.c} emissiveIntensity={l.on ? 1.5 : 0.06} />
        </mesh>
      ))}
      <mesh ref={ledKeamanan} position={[0.52, 1.485, 0.19]}>
        <sphereGeometry args={[0.048, 12, 12]} />
        <meshStandardMaterial color={STATUS.keamanan.solid} emissive={STATUS.keamanan.solid} emissiveIntensity={0} />
      </mesh>
      {/* Tombol Fisik Manual Feed D4 + Buzzer D5 */}
      <mesh position={[0.42, 1.24, 0.2]} rotation-x={Math.PI / 2}>
        <cylinderGeometry args={[0.06, 0.065, 0.06, 16]} />
        <meshStandardMaterial color={PALET.hijau} emissive={PALET.hijau} emissiveIntensity={0.25} />
      </mesh>
      <mesh ref={buzzer} position={[0.6, 1.24, 0.19]} rotation-x={Math.PI / 2}>
        <cylinderGeometry args={[0.055, 0.055, 0.045, 16]} />
        <meshStandardMaterial color="#111" />
      </mesh>
      {/* Dual Antena Wi-Fi Lokal */}
      <mesh position={[0.62, 2.46, 0]}><cylinderGeometry args={[0.016, 0.02, 0.58, 10]} /><meshStandardMaterial color="#cfd8dc" metalness={0.7} /></mesh>
      <mesh position={[-0.62, 2.42, 0]}><cylinderGeometry args={[0.016, 0.02, 0.5, 10]} /><meshStandardMaterial color="#cfd8dc" metalness={0.7} /></mesh>
      {/* Tiang Stasiun Cuaca Lokal (Barometer/RH Shield + Anemometer berputar) */}
      <group position={[-0.25, 2.18, -0.04]}>
        <mesh position-y={0.28}><cylinderGeometry args={[0.02, 0.02, 0.56, 8]} /><meshStandardMaterial color="#b0bec5" metalness={0.6} /></mesh>
        {[0.24, 0.3, 0.36].map((ry) => (
          <mesh key={ry} position-y={ry}><cylinderGeometry args={[0.085, 0.095, 0.03, 16]} /><meshStandardMaterial color="#f1f5f9" roughness={0.4} /></mesh>
        ))}
        <group ref={anemometer} position-y={0.57}>
          {[0, (2 * Math.PI) / 3, (4 * Math.PI) / 3].map((a) => (
            <group key={a} rotation-y={a}>
              <mesh position={[0.08, 0, 0]} rotation-z={Math.PI / 2}><cylinderGeometry args={[0.008, 0.008, 0.16, 6]} /><meshStandardMaterial color="#90a4ae" /></mesh>
              <mesh position={[0.16, 0, 0]}><sphereGeometry args={[0.032, 10, 10]} /><meshStandardMaterial color={PALET.biru} /></mesh>
            </group>
          ))}
        </group>
      </group>
      <Label3D
        tampil={label}
        position={[0, 3.1, 0]}
        judul="Master Gateway · UNO Q"
        sub={gw.mpu.status === 'HANG' ? 'MPU reboot · STM32 pegang kunci' : `${gw.internet.online ? 'Online' : 'Offline'} · ${sim.keamanan.ringkasan.insidenAktif} insiden`}
        nada={gw.led.keamanan ? 'keamanan' : gw.mpu.status === 'HANG' ? 'aerasi' : 'teal'}
      />
    </group>
  );
}

function Awan3D({ sim, pos, label }) {
  const online = sim.gateway.internet.online;
  return (
    <group position={[pos[0], 6.2, pos[1]]}>
      {[[0, 0, 0, 0.7], [0.7, -0.1, 0, 0.55], [-0.7, -0.1, 0, 0.55], [0.3, 0.35, 0, 0.5]].map(([x, y, z, r], i) => (
        <mesh key={i} position={[x, y, z]}>
          <sphereGeometry args={[r, 16, 16]} />
          <meshStandardMaterial color={online ? RAMP.biru[200] : '#90a4ae'} transparent opacity={online ? 0.95 : 0.6} />
        </mesh>
      ))}
      {!online && (
        <group position={[0, 0.1, 0.8]}>
          <mesh rotation-z={Math.PI / 4}><boxGeometry args={[1.2, 0.12, 0.05]} /><meshBasicMaterial color={STATUS.cleaning.solid} /></mesh>
          <mesh rotation-z={-Math.PI / 4}><boxGeometry args={[1.2, 0.12, 0.05]} /><meshBasicMaterial color={STATUS.cleaning.solid} /></mesh>
        </group>
      )}
      <Label3D
        tampil={label}
        position={[0, 1.25, 0]}
        judul="Web Twin Gratis (Rp0)"
        sub={online ? 'tanpa langganan · lokal UNO Q' : `100% lokal UNO Q · ${sim.gateway.cloud.antrean} antre`}
        nada={online ? 'limbah' : 'aerasi'}
      />
    </group>
  );
}

function Paket({ dari, ke, warna, fase = 0, aktif, blokir }) {
  const ref = useRef();
  const a = useMemo(() => new THREE.Vector3(...dari), [dari]);
  const b = useMemo(() => new THREE.Vector3(...ke), [ke]);
  useFrame(({ clock }) => {
    const m = ref.current;
    if (!m) return;
    const on = typeof aktif === 'function' ? aktif() : aktif;
    m.visible = on;
    if (!on) return;
    const blok = typeof blokir === 'function' ? blokir() : blokir;
    let f = ((clock.elapsedTime * 0.55 + fase) % 1);
    if (blok) f = Math.min(f, 0.45);
    m.position.lerpVectors(a, b, f);
    m.position.y += Math.sin(f * Math.PI) * 1.25;
    m.material.color.set(blok ? STATUS.keamanan.solid : warna);
  });
  return (
    <mesh ref={ref}>
      <sphereGeometry args={[0.1, 10, 10]} />
      <meshBasicMaterial color={warna} />
    </mesh>
  );
}

// ---------- Cuaca & Pencahayaan Terang Jelas ----------
function Hujan({ sim }) {
  const ref = useRef();
  const N = 950;
  const pos = useMemo(() => {
    const p = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) { p[i * 3] = (Math.random() - 0.5) * 44; p[i * 3 + 1] = Math.random() * 18; p[i * 3 + 2] = (Math.random() - 0.5) * 44; }
    return p;
  }, []);
  useFrame((_, dt) => {
    const g = ref.current;
    if (!g) return;
    const mm = sim.cuaca.kondisi.hujanMmJam || 0;
    g.visible = mm > 0.2;
    if (!g.visible) return;
    const v = 9 + Math.min(12, mm);
    const n = Math.min(N, Math.round(160 + mm * 45));
    g.geometry.setDrawRange(0, n);
    for (let i = 0; i < n; i++) { pos[i * 3 + 1] -= v * dt; if (pos[i * 3 + 1] < 0) pos[i * 3 + 1] += 18; }
    g.geometry.attributes.position.needsUpdate = true;
  });
  return (
    <points ref={ref}>
      <bufferGeometry><bufferAttribute attach="attributes-position" args={[pos, 3]} /></bufferGeometry>
      <pointsMaterial size={0.075} color="#D7F5F7" transparent opacity={0.82} depthWrite={false} />
    </points>
  );
}

function AwanLangit({ sim }) {
  const ref = useRef();
  const awan = Math.max(0, Math.min(1, sim.cuaca.kondisi.awan ?? 0.2));
  useFrame((_, dt) => { if (ref.current) ref.current.rotation.y += dt * 0.012; });
  return (
    <group ref={ref}>
      {[[-12, 15, -10], [8, 16, -14], [14, 14.5, 6], [-6, 15.5, 12], [2, 17, 0]].map((p, i) => (
        <group key={i} position={p} visible={awan > 0.15 + i * 0.12}>
          {[[0, 0, 0, 1.6], [1.4, -0.3, 0.3, 1.2], [-1.3, -0.35, -0.2, 1.1]].map(([x, y, z, r], j) => (
            <mesh key={j} position={[x, y, z]}>
              <sphereGeometry args={[r, 12, 12]} />
              <meshStandardMaterial color={awan > 0.7 ? '#8398A2' : '#F3F8F5'} transparent opacity={0.88} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}

function Langit({ sim }) {
  const jam = sim.jam;
  const ko = sim.cuaca.kondisi;
  const elev = Math.sin(((jam - 6) / 12) * Math.PI);
  const siang = Math.max(0, elev);
  const awan = Math.max(0, Math.min(1, ko.awan ?? 0.2));
  const langit = useMemo(() => new THREE.Color(), []);
  langit.copy(WARNA_LANGIT_MALAM)
    .lerp(WARNA_LANGIT_SIANG, Math.min(1, siang * 1.35 + 0.18))
    .lerp(WARNA_LANGIT_AWAN, awan * 0.42 * Math.max(0.3, siang));
  const sudut = ((jam - 6) / 12) * Math.PI;
  return (
    <>
      <color attach="background" args={[langit]} />
      <fog attach="fog" args={[langit, 52, 130]} />
      <ambientLight intensity={0.65 + 0.35 * siang} color={siang > 0.08 ? '#ffffff' : '#A9D2E6'} />
      <hemisphereLight args={['#EAFBFC', '#638042', 0.55 + 0.3 * siang]} />
      <directionalLight
        position={[Math.cos(sudut) * 24, Math.max(8, Math.sin(sudut) * 26), 10]}
        intensity={0.55 + 1.15 * siang * (1 - 0.45 * awan)}
        color={siang > 0.05 ? '#FFF8E8' : '#C4E2FE'}
      />
      {siang <= 0.15 && <pointLight position={[0, 10, 0]} intensity={14} distance={40} color="#FFEBC2" />}
    </>
  );
}

function Tanah() {
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={-0.01} receiveShadow>
      <planeGeometry args={[240, 240]} />
      <meshStandardMaterial color="#83A152" roughness={0.96} />
    </mesh>
  );
}

export default function Adegan({ sim, tick, idKolam, onPilih, label = true, fokusKamera = null }) {
  const lay = tataLetak(sim);
  const G = [lay.gateway[0], 2.1, lay.gateway[1]];
  const awanPos = [lay.gateway[0], lay.gateway[1] + 0.5];
  const labelReg = useRegistrasiLabelTwin();
  const awal = presetKameraTwin(sim, 'overview');

  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <Canvas
        camera={{ position: awal.pos, fov: 44 }}
        dpr={[1, 1.75]}
        gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.05 }}
        data-tick={tick}
      >
        <KonteksLabel.Provider value={labelReg}>
          <Langit sim={sim} />
          <Tanah />
          <AwanLangit sim={sim} />
          <Hujan sim={sim} />
          <ProyektorLabelTwin reg={labelReg} />

          {sim.kolam.map((k, i) => (
            <Kolam3D
              key={k.id}
              sim={sim}
              k={k}
              pos={lay.posKolam[i]}
              terpilih={k.id === idKolam}
              onPilih={onPilih}
              label={label}
            />
          ))}
          {sim.kolam.map((k, i) => (
            <PipaDrain key={k.id} k={k} dari={lay.posKolam[i]} ke={lay.limbah} />
          ))}
          <UnitLimbah3D sim={sim} pos={lay.limbah} label={label} />
          <Gateway3D sim={sim} pos={lay.gateway} label={label} />
          <Awan3D sim={sim} pos={awanPos} label={label} />

          {sim.kolam.map((k, i) => {
            const p = lay.posKolam[i];
            const r = radiusKolam(k) + 0.36;
            const node = [p[0] + Math.cos(Math.PI / 4) * r, k.geom.kedalamanM + 0.9, p[1] + Math.sin(Math.PI / 4) * r];
            return (
              <Paket
                key={k.id}
                dari={node}
                ke={G}
                warna={RAMP.teal[300]}
                fase={i * 0.23}
                aktif={() => k.online && sim.gateway.mpu.status === 'OK'}
                blokir={() => Boolean(k.terisolasi || sim.keamanan.terisolasi?.(k.id))}
              />
            );
          })}
          <Paket dari={[lay.limbah[0], 3, lay.limbah[1]]} ke={G} warna={RAMP.biru[300]} fase={0.6} aktif />
          <Paket dari={G} ke={[awanPos[0], 6, awanPos[1]]} warna={RAMP.hijau[300]} fase={0.1} aktif={() => sim.gateway.internet.online} />

          <KameraTerbang sim={sim} fokus={fokusKamera} />
        </KonteksLabel.Provider>
      </Canvas>
      <LapisanLabelTwin reg={labelReg} />
    </div>
  );
}
