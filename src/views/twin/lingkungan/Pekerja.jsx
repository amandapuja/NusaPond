// =============================================================
// Pekerja.jsx — 2 penjaga kolam (NPC) yang berjalan MENGIKUTI jalur inspeksi.
//
// Rute diambil dari jaringan jalan yang sama dengan Lingkungan.jsx:
//   cincin inspeksi x = ±10,2 ; z = -11,5 … 9,6 (lebar jalan 1,5 m)
//   jalur masuk gerbang: (0, 15,8) → (7,4, 11,2) → (7,4, 10,35)
//
// Prinsip:
//   • Posisi selalu di polyline jalan, diberi offset lateral ≤ 0,45 m
//     (masih di dalam lebar jalan 1,5 m) agar dua orang tidak bertumpuk.
//   • Tidak ada lintasan yang memotong kolam (jarak cincin ke pusat kolam
//     ±6,7 m; radius kolam 3 m) maupun bangunan.
//   • Animasi murah: satu useFrame untuk dua NPC, tanpa alokasi objek baru.
// =============================================================
import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

const CINCIN = { x: 10.2, zBawah: -11.5, zAtas: 9.6 };
const Y_JALAN = 0.030;

// Cincin inspeksi (searah jarum jam bila dilihat dari atas).
const RING = [
  [-CINCIN.x, CINCIN.zAtas],
  [CINCIN.x, CINCIN.zAtas],
  [CINCIN.x, CINCIN.zBawah],
  [-CINCIN.x, CINCIN.zBawah],
];

// Jalur masuk gerbang → simpang → cincin.
const MASUK = [
  [0, 15.8],
  [7.4, 11.2],
  [7.4, 10.35],
  [CINCIN.x, CINCIN.zAtas],
];

/** Geser polyline ke samping sejauh `offset` (kanan relatif arah jalan). */
function geser(titik, offset, tertutup) {
  const n = titik.length;
  return titik.map((p, i) => {
    const prev = titik[(i - 1 + n) % n];
    const next = titik[(i + 1) % n];
    const a = tertutup || i > 0 ? prev : p;
    const b = tertutup || i < n - 1 ? next : p;
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const L = Math.hypot(dx, dz) || 1;
    // vektor normal (kanan) = (dz, -dx)/L
    return [p[0] + (dz / L) * offset, p[1] + (-dx / L) * offset];
  });
}

function panjangSegmen(titik, tertutup) {
  const seg = [];
  let total = 0;
  const n = titik.length;
  const batas = tertutup ? n : n - 1;
  for (let i = 0; i < batas; i += 1) {
    const a = titik[i];
    const b = titik[(i + 1) % n];
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    seg.push({ a, b, d, mulai: total });
    total += d;
  }
  return { seg, total };
}

function buatLabelNama(nama) {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = 'rgba(12, 26, 34, 0.72)';
  g.beginPath();
  g.roundRect ? g.roundRect(6, 10, 244, 44, 14) : g.rect(6, 10, 244, 44);
  g.fill();
  g.font = 'bold 30px sans-serif';
  g.fillStyle = '#EAF6FA';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(nama, 128, 33);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
  const sp = new THREE.Sprite(mat);
  sp.scale.set(0.92, 0.23, 1);
  return sp;
}

function Orang({ rute, kecepatan, fase, warnaBaju, warnaTopi, offset, nama }) {
  const grup = useRef();
  const kakiKiri = useRef();
  const kakiKanan = useRef();
  const tanganKiri = useRef();
  const tanganKanan = useRef();

  const { seg, total } = useMemo(() => panjangSegmen(geser(rute.titik, offset, rute.tertutup), rute.tertutup), [rute, offset]);
  const s = useRef(fase * total);
  const arah = useRef(0);

  useFrame((_, dt) => {
    const g = grup.current;
    if (!g) return;
    const langkah = Math.min(dt, 0.05) * kecepatan;
    s.current = (s.current + langkah) % total;

    // cari segmen aktif
    let i = 0;
    while (i < seg.length - 1 && s.current > seg[i].mulai + seg[i].d) i += 1;
    const sg = seg[i];
    const t = (s.current - sg.mulai) / (sg.d || 1);
    const x = sg.a[0] + (sg.b[0] - sg.a[0]) * t;
    const z = sg.a[1] + (sg.b[1] - sg.a[1]) * t;

    // hadap arah jalan (halus)
    const target = Math.atan2(sg.b[0] - sg.a[0], sg.b[1] - sg.a[1]);
    let d = target - arah.current;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    arah.current += d * Math.min(1, dt * 6);

    const ayun = Math.sin(s.current * 7.5) * 0.45;
    g.position.set(x, Y_JALAN + Math.abs(Math.sin(s.current * 7.5)) * 0.018, z);
    g.rotation.y = arah.current;

    if (kakiKiri.current) kakiKiri.current.rotation.x = ayun;
    if (kakiKanan.current) kakiKanan.current.rotation.x = -ayun;
    if (tanganKiri.current) tanganKiri.current.rotation.x = -ayun * 0.7;
    if (tanganKanan.current) tanganKanan.current.rotation.x = ayun * 0.7;
  });

  const label = useMemo(() => buatLabelNama(nama), [nama]);

  return (
    <group ref={grup}>
      <primitive object={label} position={[0, 1.62, 0]} />
      {/* badan */}
      <mesh position-y={0.72} castShadow={false}>
        <capsuleGeometry args={[0.175, 0.34, 4, 8]} />
        <meshStandardMaterial color={warnaBaju} roughness={0.85} />
      </mesh>
      {/* kepala + topi penjaga */}
      <mesh position-y={1.14}>
        <sphereGeometry args={[0.115, 10, 8]} />
        <meshStandardMaterial color="#C99A6B" roughness={0.8} />
      </mesh>
      <mesh position-y={1.235}>
        <cylinderGeometry args={[0.135, 0.145, 0.045, 10]} />
        <meshStandardMaterial color={warnaTopi} roughness={0.7} />
      </mesh>
      {/* lengan */}
      <mesh ref={tanganKiri} position={[-0.238, 0.78, 0]}>
        <boxGeometry args={[0.075, 0.30, 0.075]} />
        <meshStandardMaterial color={warnaBaju} roughness={0.85} />
      </mesh>
      <mesh ref={tanganKanan} position={[0.238, 0.78, 0]}>
        <boxGeometry args={[0.075, 0.30, 0.075]} />
        <meshStandardMaterial color={warnaBaju} roughness={0.85} />
      </mesh>
      {/* kaki */}
      <mesh ref={kakiKiri} position={[-0.085, 0.30, 0]}>
        <boxGeometry args={[0.09, 0.42, 0.09]} />
        <meshStandardMaterial color="#2E3A44" roughness={0.9} />
      </mesh>
      <mesh ref={kakiKanan} position={[0.085, 0.30, 0]}>
        <boxGeometry args={[0.09, 0.42, 0.09]} />
        <meshStandardMaterial color="#2E3A44" roughness={0.9} />
      </mesh>
    </group>
  );
}

export default function Pekerja() {
  return (
    <group>
      <Orang
        rute={{ titik: RING, tertutup: true }}
        kecepatan={1.05}
        fase={0.0}
        offset={0.32}
        warnaBaju="#2F6E8F"
        warnaTopi="#E9C46A"
        nama="Rifki"
      />
      <Orang
        // arah berlawanan pada cincin yang sama (tetap di jalur, tidak memotong kolam)
        rute={{ titik: RING.slice().reverse(), tertutup: true }}
        kecepatan={0.85}
        fase={0.55}
        offset={-0.30}
        warnaBaju="#3E7A5B"
        warnaTopi="#D8D3C5"
        nama="Syahrival"
      />
    </group>
  );
}
