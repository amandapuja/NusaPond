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
import { createContext, memo, useContext, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, RoundedBox } from '@react-three/drei';
import * as THREE from 'three';
import { PALET, RAMP, STATUS } from '../../ui/warna.js';
import { INFO_STATE } from '../../sim/konstanta.js';
import { PenyesuaiAdaptif, pakaiAdaptif, TINGKAT } from '../../graphics/adaptif.js';
import PermukaanAirGPU from './air/PermukaanAir.jsx';
import Lingkungan from './lingkungan/Lingkungan.jsx';
import Pekerja from './lingkungan/Pekerja.jsx';

const AIR_DASAR = new THREE.Color(PALET.teal);
const WARNA_STATE = {
  NORMAL: null,
  AERATION_ALERT: STATUS.aerasi.solid,
  CLEANING: '#8A673B',
  PH_RECOVERY: STATUS.ph.solid,
  SECURITY_ISOLATION: STATUS.keamanan.solid,
};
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
      const sembunyi = () => { if (item._disp !== 'none') { el.style.display = 'none'; item._disp = 'none'; } };
      if (!item.tampil || !grp) { sembunyi(); return; }
      grp.getWorldPosition(vec);
      vec.project(camera);
      if (vec.z < -1 || vec.z > 1) { sembunyi(); return; }
      const x = vec.x * hw + hw;
      const y = -vec.y * hh + hh;
      if (item._disp !== 'grid') { el.style.display = 'grid'; item._disp = 'grid'; }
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

function warnaAir(k) {
  const c = AIR_DASAR.clone();
  const keruh = Math.min(1, (k.air.lumpurKg || 0) / 35 + (k.nh3 || 0) * 4);
  c.lerp(new THREE.Color('#7C8A38'), 0.42 * keruh);
  const s = WARNA_STATE[k.fsm.state];
  if (s) c.lerp(new THREE.Color(s), 0.44);
  return c;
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
      {/* 3 Batu Aerator di dasar kolam cekung */}
      {data.sumber.map(([sx, sz], i) => (
        <mesh key={i} position={[sx, 0.1, sz]}>
          <cylinderGeometry args={[0.14, 0.16, 0.07, 16]} />
          <meshStandardMaterial color={PALET.toska} roughness={0.6} />
        </mesh>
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

// ---------- Auto-Feeder + Pelet Jatuh + Gembok Safety Interlock Bergetar ----------
function AutoFeeder3D({ k, terkunci, pFeeder, tinggiAir }) {
  const peletRef = useRef();
  const gembokRef = useRef();
  const kilatRef = useRef();
  const tolakTerakhir = useRef(k.stat?.tolakManual || 0);
  const waktuTolak = useRef(-9);

  const N = 60;
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const data = useMemo(() => ({
    pos: new Float32Array(N * 3),
    f: Float32Array.from({ length: N }, () => Math.random()),
  }), []);

  const waktuMakan = useRef(-99);
  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime;
    if (k.akt.servo) waktuMakan.current = t;
    const g = peletRef.current;
    if (g) {
      // Tetap terlihat 3 detik setelah servo berhenti, supaya pancurannya terbaca.
      const aktif = Boolean(k.akt.servo) || (t - waktuMakan.current) < 3.0;
      g.visible = aktif;
      if (aktif) {
        const atas = pFeeder[1] - 0.25;
        for (let i = 0; i < N; i++) {
          data.f[i] = (data.f[i] + dt * 1.0) % 1;
          const f = data.f[i];
          const sebar = 0.20 + 0.55 * f;
          data.pos[i * 3] = pFeeder[0] * (1 - f * 0.30) + Math.sin(i * 1.7) * sebar;
          // Lintasan parabola: naik sedikit dari corong lalu jatuh ke air.
          const y = atas + 0.34 * f - 1.75 * f * f;
          data.pos[i * 3 + 1] = Math.max(tinggiAir - 0.02, y);
          data.pos[i * 3 + 2] = pFeeder[2] * (1 - f * 0.30) + Math.cos(i * 1.7) * sebar;
        }
        for (let i = 0; i < N; i++) {
          dummy.position.set(data.pos[i * 3], data.pos[i * 3 + 1], data.pos[i * 3 + 2]);
          dummy.updateMatrix();
          g.setMatrixAt(i, dummy.matrix);
        }
        g.instanceMatrix.needsUpdate = true;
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
      const sk = THREE.MathUtils.lerp(gembokRef.current.scale.x, target, Math.min(1, dt * 8));
      gembokRef.current.scale.setScalar(Math.max(0.0001, sk));
      gembokRef.current.visible = sk > 0.02;
      gembokRef.current.position.set(pFeeder[0] + getar, pFeeder[1] + 0.68 + Math.sin(t * 2.6) * 0.05, pFeeder[2]);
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
      <mesh position={[pFeeder[0] * 1.08, (pFeeder[1] - 0.2) / 2, pFeeder[2] * 1.08]}>
        <cylinderGeometry args={[0.045, 0.045, pFeeder[1] - 0.2, 8]} />
        <meshStandardMaterial color="#90a4ae" />
      </mesh>
      <mesh position={pFeeder} castShadow>
        <cylinderGeometry args={[0.3, 0.11, 0.48, 18]} />
        <meshStandardMaterial color={k.akt.servo ? PALET.hijau : '#eceff1'} metalness={0.3} roughness={0.35} />
      </mesh>
      {/* Pelet pakan (instanced sphere: terbaca sebagai butiran, 1 draw call) */}
      <instancedMesh ref={peletRef} args={[undefined, undefined, N]} frustumCulled={false} visible={false}>
        <sphereGeometry args={[0.055, 6, 5]} />
        <meshStandardMaterial color="#D9A05B" roughness={0.75} emissive="#6b4419" emissiveIntensity={0.35} />
      </instancedMesh>
      {/* Gembok 3D Safety Interlock */}
      <group ref={gembokRef} position={[pFeeder[0], pFeeder[1] + 0.68, pFeeder[2]]} visible={false}>
        <RoundedBox args={[0.34, 0.28, 0.14]} radius={0.04} position-y={-0.06}>
          <meshStandardMaterial color={STATUS.cleaning.solid} emissive={STATUS.cleaning.ink} emissiveIntensity={0.65} />
        </RoundedBox>
        <mesh position-y={0.09}>
          <torusGeometry args={[0.11, 0.028, 10, 24, Math.PI]} />
          <meshStandardMaterial color="#e2e8f0" metalness={0.8} roughness={0.25} />
        </mesh>
      </group>
      <mesh ref={kilatRef} position={[pFeeder[0], pFeeder[1] + 0.2, pFeeder[2]]} rotation-x={Math.PI / 2} visible={false}>
        <torusGeometry args={[0.45, 0.025, 8, 32]} />
        <meshBasicMaterial color={STATUS.cleaning.solid} transparent opacity={0.8} />
      </mesh>
    </group>
  );
}

// ---------- Stasiun Dosing pH-Up / pH-Down + Tetesan Animasi ----------
function DosingKolam3D({ k, r, tinggiDinding, tinggiAir }) {
  const tetes = useRef([]);
  const sudut = -Math.PI / 4;
  const px = Math.cos(sudut) * (r + 0.36);
  const pz = Math.sin(sudut) * (r + 0.36);
  const tx = Math.cos(sudut) * (r - 0.32);
  const tz = Math.sin(sudut) * (r - 0.32);
  const aktif = Boolean(k.akt.pompaUp || k.akt.pompaDown);
  const warna = k.akt.pompaUp ? PALET.hijau : STATUS.panen.solid;

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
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
      {/* Botol pH-Up (hijau) & pH-Down (ungu) di tepi kolam */}
      <mesh position={[px - 0.1, 0.32, pz]}>
        <cylinderGeometry args={[0.09, 0.09, 0.34, 14]} />
        <meshStandardMaterial color={PALET.hijau} emissive={PALET.hijau} emissiveIntensity={k.akt.pompaUp ? 0.9 : 0.05} />
      </mesh>
      <mesh position={[px + 0.12, 0.32, pz + 0.08]}>
        <cylinderGeometry args={[0.09, 0.09, 0.34, 14]} />
        <meshStandardMaterial color={STATUS.panen.solid} emissive={STATUS.panen.solid} emissiveIntensity={k.akt.pompaDown ? 0.9 : 0.05} />
      </mesh>
      {/* Tetesan dosing animasi ke dalam kolam */}
      {[0, 1, 2, 3, 4].map((j) => (
        <mesh key={j} ref={(el) => { tetes.current[j] = el; }} visible={false}>
          <sphereGeometry args={[0.065, 10, 10]} />
          <meshStandardMaterial color={warna} emissive={warna} emissiveIntensity={1.2} toneMapped={false} />
        </mesh>
      ))}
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

// ---------- Tiang wiremesh (instanced: 16 mesh → 1 draw call) ----------
function TiangCincin({ tiang, r, tinggiDinding }) {
  const ref = useRef();
  const tmp = useMemo(() => new THREE.Object3D(), []);
  useEffect(() => {
    const m = ref.current;
    if (!m) return;
    tiang.forEach((a, i) => {
      tmp.position.set(Math.cos(a) * (r + 0.04), tinggiDinding / 2, Math.sin(a) * (r + 0.04));
      tmp.rotation.set(0, 0, 0);
      tmp.scale.set(1, 1, 1);
      tmp.updateMatrix();
      m.setMatrixAt(i, tmp.matrix);
    });
    m.instanceMatrix.needsUpdate = true;
    m.computeBoundingSphere();
  }, [tiang, r, tinggiDinding, tmp]);
  return (
    <instancedMesh ref={ref} args={[undefined, undefined, Math.max(1, tiang.length)]}>
      <cylinderGeometry args={[0.022, 0.022, tinggiDinding, 6]} />
      <meshStandardMaterial color="#cfd8dc" metalness={0.65} roughness={0.32} />
    </instancedMesh>
  );
}

// ---------- Kolam Lingkaran (Bundar Terpal Cekung) ----------
function Kolam3D({ sim, k, pos, terpilih, onPilih, label, kualitas }) {
  const r = radiusKolam(k);
  const tinggiDinding = k.geom.kedalamanM + 0.28;
  const tinggiAir = Math.max(0.12, k.geom.kedalamanM * (k.air.volumeL / k.geom.V0));
  const air = warnaAir(k);
  const info = INFO_STATE[k.fsm.state];
  const terkunci = sim.terkunci(k);
  const nodeTerisolasi = Boolean(k.terisolasi || sim.keamanan.terisolasi?.(k.id));
  const sudutNode = Math.PI / 4;
  // Rak node diletakkan DI DALAM bibir kolam agar probe benar-benar masuk air.
  const pNode = [Math.cos(sudutNode) * (r - 0.38), 0, Math.sin(sudutNode) * (r - 0.38)];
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
        <TiangCincin tiang={tiang} r={r} tinggiDinding={tinggiDinding} />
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

        {/* Permukaan air bergelombang (GPU) */}
        <PermukaanAirGPU k={k} r={r} tinggiAir={tinggiAir} warna={air} segmen={kualitas?.airSeg || 56} />
      </group>

      {/* Animasi biota, gelembung aerator & arus spiral di dalam kolam */}
      <BiotaKolam k={k} r={r} tinggiAir={tinggiAir} terkunci={terkunci} />
      <Gelembung k={k} r={r} tinggiAir={tinggiAir} />
      <Arus k={k} r={r} y={tinggiAir} />

      {/* Cincin pilih kolam (lingkaran) & karantina siber */}
      {terpilih && (
        <mesh rotation-x={-Math.PI / 2} position-y={0.036}>
          <ringGeometry args={[r + 0.46, r + 0.62, 64]} />
          <meshBasicMaterial color={RAMP.teal[300]} side={THREE.DoubleSide} />
        </mesh>
      )}
      <CincinIsolasi aktif={nodeTerisolasi} r={r + 0.24} />

      {/* Node ESP32 + Rak Probe */}
      <group position={pNode}>
        <mesh position-y={(tinggiDinding + 0.6) / 2}>
          <cylinderGeometry args={[0.045, 0.045, tinggiDinding + 0.6, 8]} />
          <meshStandardMaterial color="#90a4ae" />
        </mesh>
        <mesh position-y={tinggiDinding + 0.65}>
          <boxGeometry args={[0.38, 0.26, 0.16]} />
          <meshStandardMaterial
            color={nodeTerisolasi ? STATUS.keamanan.solid : !k.online ? '#78909c' : PALET.biru}
            emissive={nodeTerisolasi ? STATUS.keamanan.solid : PALET.biru}
            emissiveIntensity={nodeTerisolasi ? 0.7 : 0.15}
          />
        </mesh>
        <mesh position={[-0.28, tinggiDinding + 0.15, -0.28]} rotation-z={0.15}>
          <boxGeometry args={[0.52, 0.04, 0.12]} />
          <meshStandardMaterial color="#cfd8dc" />
        </mesh>
        <mesh position={[0, tinggiDinding + 0.05, 0]}>
          <sphereGeometry args={[0.06, 10, 8]} />
          <meshStandardMaterial color="#263238" metalness={0.3} roughness={0.6} />
        </mesh>
        {[0, 1, 2, 3, 4].map((i) => {
          // Probe menjulur dari bibir kolam sampai DI BAWAH permukaan air.
          const atas = tinggiDinding + 0.10;
          const bawah = Math.max(0.08, tinggiAir - 0.34);
          const panjang = Math.max(0.25, atas - bawah);
          return (
            <mesh key={i} position={[-0.16 + i * 0.08, (atas + bawah) / 2, -0.16 + i * 0.08]}>
              <cylinderGeometry args={[0.03, 0.03, panjang, 10]} />
              <meshStandardMaterial color={[PALET.biru, '#263238', '#90a4ae', PALET.hijau, PALET.toska][i]} metalness={0.35} roughness={0.45} />
            </mesh>
          );
        })}
      </group>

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
  const x1 = dari[0]; const z1 = dari[1]; const x2 = ke[0]; const z2 = ke[1];
  const kurva = useMemo(() => new THREE.CatmullRomCurve3([
    new THREE.Vector3(x1, 0.08, z1),
    new THREE.Vector3(x1 * 0.6 + x2 * 0.4, 0.08, z1 * 0.4 + z2 * 0.6),
    new THREE.Vector3(x2, 0.08, z2 - 1.2),
    new THREE.Vector3(x2, 3.4, z2 - 0.6),
  ]), [x1, z1, x2, z2]);
  const geo = useMemo(() => new THREE.TubeGeometry(kurva, 44, 0.075, 8, false), [kurva]);
  useEffect(() => () => geo.dispose(), [geo]);

  const N = 10;
  const partikel = useRef([]);
  const uRef = useRef(0);
  const titikTmp = useMemo(() => new THREE.Vector3(), []);
  useFrame((_, dt) => {
    const on = Boolean(k.akt.drain);
    if (on) uRef.current = (uRef.current + dt * 0.42) % 1;
    partikel.current.forEach((m, i) => {
      if (!m) return;
      if (m.visible !== on) m.visible = on;
      if (!on) return;
      kurva.getPointAt((uRef.current + i / N) % 1, titikTmp);
      m.position.copy(titikTmp);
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

// ---------- Unit Pemisah Limbah (Corong + Stirrer + Aliran POC + Pupuk Padat) ----------
function UnitLimbah3D({ sim, pos, label }) {
  const L = sim.limbah;
  const baling = useRef();
  const alirPoc = useRef([]);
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

  useFrame(({ clock }, dt) => {
    if (baling.current && L.pengaduk.aktif) baling.current.rotation.y += dt * 11;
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
      {[[-0.72, -0.72], [0.72, -0.72], [-0.72, 0.72], [0.72, 0.72]].map(([x, z], i) => (
        <mesh key={i} position={[x, (yF - hF / 2) / 2, z]}>
          <boxGeometry args={[0.075, yF - hF / 2, 0.075]} />
          <meshStandardMaterial color="#78909c" />
        </mesh>
      ))}
      <mesh position-y={yF}>
        <cylinderGeometry args={[rAtas, rBawah, hF, 36, 1, true]} />
        <meshStandardMaterial color="#d9e6e8" metalness={0.55} roughness={0.22} transparent opacity={0.54} side={THREE.DoubleSide} />
      </mesh>
      {/* Detail alat: bibir corong, rusuk, saringan bertingkat, pompa */}
      <mesh position-y={yF + hF / 2} rotation-x={Math.PI / 2}>
        <torusGeometry args={[rAtas, 0.038, 8, 40]} />
        <meshStandardMaterial color="#b0bec5" metalness={0.72} roughness={0.28} />
      </mesh>
      {[0, 1, 2, 3, 4, 5].map((i) => {
        const a = (i / 6) * Math.PI * 2;
        return (
          <mesh key={`rib${i}`} position={[Math.cos(a) * rAtas * 0.74, yF, Math.sin(a) * rAtas * 0.74]} rotation-y={-a}>
            <boxGeometry args={[0.034, hF * 0.96, 0.022]} />
            <meshStandardMaterial color="#90a4ae" metalness={0.55} roughness={0.42} />
          </mesh>
        );
      })}
      {[0, 1, 2].map((i) => (
        <mesh key={`sr${i}`} position-y={yF - hF * 0.22 + i * 0.13} rotation-x={Math.PI / 2}>
          <torusGeometry args={[rBawah + (rAtas - rBawah) * 0.42 - i * 0.05, 0.013, 6, 26]} />
          <meshStandardMaterial color="#cfd8dc" metalness={0.6} roughness={0.4} />
        </mesh>
      ))}
      <group position={[-0.98, 0.26, 0.34]}>
        <mesh>
          <boxGeometry args={[0.44, 0.44, 0.38]} />
          <meshStandardMaterial color={PALET.biru} metalness={0.45} roughness={0.45} />
        </mesh>
        <mesh position={[0, 0.29, 0]}>
          <cylinderGeometry args={[0.07, 0.07, 0.20, 10]} />
          <meshStandardMaterial color="#607d8b" />
        </mesh>
      </group>
      {isi > 0.01 && (
        <mesh position-y={yF - hF / 2 + hCair / 2}>
          <cylinderGeometry args={[rCair, rBawah, hCair, 32]} />
          <meshStandardMaterial color={PALET.teal} transparent opacity={0.78} />
        </mesh>
      )}
      <mesh position-y={yF - hF / 2 + 0.02}>
        <cylinderGeometry args={[rBawah + 0.06, rBawah + 0.06, 0.035, 24]} />
        <meshStandardMaterial color={new THREE.Color('#b0bec5').lerp(new THREE.Color('#5b4a32'), Math.min(1, L.corong.keranjangPersen / 100))} />
      </mesh>
      <mesh position-y={yF + 0.25}>
        <cylinderGeometry args={[0.03, 0.03, hF + 0.42, 6]} />
        <meshStandardMaterial color="#607d8b" />
      </mesh>
      <mesh position-y={yF + hF / 2 + 0.5}>
        <boxGeometry args={[0.32, 0.24, 0.32]} />
        <meshStandardMaterial color={PALET.biru} />
      </mesh>
      <group ref={baling} position-y={yF - hF / 2 + 0.25}>
        <mesh><boxGeometry args={[0.56, 0.04, 0.09]} /><meshStandardMaterial color={L.pengaduk.aktif ? PALET.toska : '#90a4ae'} emissive={L.pengaduk.aktif ? PALET.toska : '#000'} emissiveIntensity={0.45} /></mesh>
        <mesh rotation-y={Math.PI / 2}><boxGeometry args={[0.56, 0.04, 0.09]} /><meshStandardMaterial color={L.pengaduk.aktif ? PALET.toska : '#90a4ae'} emissive={L.pengaduk.aktif ? PALET.toska : '#000'} emissiveIntensity={0.45} /></mesh>
      </group>
      <mesh position-y={yF - hF / 2 - 0.2}>
        <sphereGeometry args={[0.13, 16, 16]} />
        <meshStandardMaterial color={katupBuka ? STATUS.normal.solid : STATUS.cleaning.solid} emissive={katupBuka ? STATUS.normal.solid : STATUS.cleaning.solid} emissiveIntensity={0.45} />
      </mesh>
      <mesh position={[0.92, yF - hF / 2 - 0.45, 0]} rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[0.055, 0.055, 1.85, 8]} />
        <meshStandardMaterial color={mengalir ? PALET.teal : '#9aa7ab'} transparent opacity={0.55} />
      </mesh>
      {[0, 1, 2, 3, 4, 5].map((i) => (
        <mesh key={i} ref={(el) => { alirPoc.current[i] = el; }} visible={false}>
          <sphereGeometry args={[0.075, 8, 8]} />
          <meshStandardMaterial color={PALET.hijau} emissive={PALET.hijau} emissiveIntensity={0.9} />
        </mesh>
      ))}
      <mesh position={[0.75, yF - hF / 2 - 0.45, 0]} rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[0.1, 0.1, 0.24, 12]} />
        <meshStandardMaterial color={PALET.biru} emissive={mengalir ? PALET.biru : '#000000'} emissiveIntensity={0.5} />
      </mesh>
      {/* Tangki POC */}
      <group position={[2.25, 0, 0]}>
        <mesh position-y={0.7}>
          <boxGeometry args={[1.15, 1.4, 1.15]} />
          <meshStandardMaterial color="#eceff1" transparent opacity={0.35} />
        </mesh>
        <mesh position-y={0.02 + (1.36 * poc) / 2} scale={[1, Math.max(0.02, poc), 1]}>
          <boxGeometry args={[1.04, 1.36, 1.04]} />
          <meshStandardMaterial color={PALET.hijau} transparent opacity={0.86} />
        </mesh>
        <mesh position={[0.65, 1.3, 0]}>
          <sphereGeometry args={[0.075, 10, 10]} />
          <meshStandardMaterial color={L.tangkiPoc.floatPenuh ? STATUS.aerasi.solid : STATUS.normal.solid} emissive={L.tangkiPoc.floatPenuh ? STATUS.aerasi.solid : '#000000'} />
        </mesh>
      </group>
      {/* Wadah Pupuk Padat */}
      <group position={[-1.75, 0, 0]}>
        <mesh position-y={0.25}>
          <boxGeometry args={[0.92, 0.5, 0.72]} />
          <meshStandardMaterial color="#8d6e63" transparent opacity={0.42} />
        </mesh>
        <mesh position-y={0.02 + 0.23 * padat} scale={[1, Math.max(0.03, padat), 1]}>
          <boxGeometry args={[0.84, 0.46, 0.64]} />
          <meshStandardMaterial color="#5b4a32" />
        </mesh>
      </group>
      <Label3D
        tampil={label}
        position={[0, yF + hF / 2 + 1.15, 0]}
        judul="Unit Pemisah Limbah"
        sub={`${info?.label}${L.pengaduk.aktif ? ' · Stirrer ON' : ''} · ${L.debit.lpm.toFixed(1)} L/m`}
        nada={info?.nada}
      />
    </group>
  );
}

// ---------- Master Smart Security Gateway + Cloud ----------
function Gateway3D({ sim, pos, label }) {
  const gw = sim.gateway;
  const ledKeamanan = useRef();
  const buzzer = useRef();
  const terburuk = sim.kolam.reduce((m, k) => {
    const urut = ['NORMAL', 'AERATION_ALERT', 'PH_RECOVERY', 'CLEANING', 'SECURITY_ISOLATION'];
    return urut.indexOf(k.fsm.state) > urut.indexOf(m) ? k.fsm.state : m;
  }, 'NORMAL');
  const layar = gw.mpu.status === 'HANG' ? STATUS.aerasi.solid : WARNA_STATE[terburuk] || STATUS.normal.solid;
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (ledKeamanan.current) ledKeamanan.current.material.emissiveIntensity = gw.led.keamanan ? (Math.sin(t * 10) > 0 ? 1.8 : 0.1) : 0;
    if (buzzer.current) { const s = gw.buzzer.aktif && !gw.buzzer.bisu ? 1 + 0.18 * Math.sin(t * 30) : 1; buzzer.current.scale.set(s, 1, s); }
  });
  const led = [
    { on: gw.led.normal, c: STATUS.normal.solid },
    { on: gw.led.peringatan, c: STATUS.aerasi.solid },
    { on: gw.led.lockout, c: STATUS.cleaning.solid },
  ];
  return (
    <group position={[pos[0], 0, pos[1]]} rotation-y={Math.PI / 2}>
      <mesh position-y={0.6}><boxGeometry args={[0.14, 1.2, 0.14]} /><meshStandardMaterial color="#78909c" /></mesh>
      <mesh position-y={1.58}><boxGeometry args={[1.45, 1.0, 0.32]} /><meshStandardMaterial color="#132A22" /></mesh>
      <mesh position={[-0.14, 1.62, 0.17]}><planeGeometry args={[0.92, 0.6]} /><meshStandardMaterial color={layar} emissive={layar} emissiveIntensity={0.62} /></mesh>
      {led.map((l, i) => (
        <mesh key={i} position={[0.5, 1.88 - i * 0.15, 0.17]}>
          <sphereGeometry args={[0.05, 10, 10]} />
          <meshStandardMaterial color={l.c} emissive={l.c} emissiveIntensity={l.on ? 1.5 : 0.05} />
        </mesh>
      ))}
      <mesh ref={ledKeamanan} position={[0.5, 1.43, 0.17]}>
        <sphereGeometry args={[0.05, 10, 10]} />
        <meshStandardMaterial color={STATUS.keamanan.solid} emissive={STATUS.keamanan.solid} emissiveIntensity={0} />
      </mesh>
      <mesh ref={buzzer} position={[0.5, 1.22, 0.18]} rotation-x={Math.PI / 2}>
        <cylinderGeometry args={[0.065, 0.065, 0.05, 14]} />
        <meshStandardMaterial color="#111" />
      </mesh>
      <mesh position={[0.6, 2.32, 0]}><cylinderGeometry args={[0.018, 0.018, 0.52, 6]} /><meshStandardMaterial color="#b0bec5" /></mesh>
      <Label3D
        tampil={label}
        position={[0, 2.95, 0]}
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
        judul={`Cloud ${sim.gateway.cloud.platform}`}
        sub={online ? 'tersinkron' : `${sim.gateway.cloud.antrean} data antre`}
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
  const langit = new THREE.Color('#163442')
    .lerp(new THREE.Color('#C8E8EC'), Math.min(1, siang * 1.35 + 0.18))
    .lerp(new THREE.Color('#8BA0A8'), awan * 0.42 * Math.max(0.3, siang));
  const sudut = ((jam - 6) / 12) * Math.PI;
  return (
    <>
      <color attach="background" args={[langit]} />
      <fog attach="fog" args={[langit, 70, 260]} />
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

export default function Adegan({ sim, tick, idKolam, onPilih, label = true, fokusKamera = null }) {
  const { tier } = pakaiAdaptif();
  const kualitas = TINGKAT[tier] || TINGKAT[2];
  const lay = tataLetak(sim);
  const G = [lay.gateway[0], 2.1, lay.gateway[1]];
  const awanPos = [lay.gateway[0], lay.gateway[1] + 0.5];
  const labelReg = useRegistrasiLabelTwin();
  const awal = presetKameraTwin(sim, 'overview');

  return (
    <div style={{ position: 'absolute', inset: 0 }}>
      <Canvas
        camera={{ position: awal.pos, fov: 44, near: 0.5, far: 800 }}
        dpr={1}
        gl={{ antialias: true, toneMapping: THREE.ACESFilmicToneMapping, toneMappingExposure: 1.05 }}
        data-tick={tick}
      >
        <KonteksLabel.Provider value={labelReg}>
          <PenyesuaiAdaptif />
          <Langit sim={sim} />
          <Lingkungan kualitas={kualitas} />
          <Pekerja />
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
              kualitas={kualitas}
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
