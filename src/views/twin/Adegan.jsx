// =============================================================
// Adegan 3D klaster tambak (R3F). Animasi membaca objek `sim` langsung
// di useFrame (60 fps), warna/status diperbarui lewat re-render ±4 Hz.
// Satuan = meter. Tanpa tekstur eksternal (offline).
// =============================================================
import { createContext, useContext, useMemo, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, Html } from '@react-three/drei';
import * as THREE from 'three';
import { STATUS, RAMP } from '../../ui/warna.js';
import { INFO_STATE } from '../../sim/konstanta.js';

const Z_HTML = [20, 0]; // label 3D tetap di bawah header/toast/laci
const KonteksPortal = createContext(null);

/** Label DOM di atas objek 3D — dipasang ke wadah tetap (bukan parent canvas) agar tidak hilang. */
function Label({ children, ...rest }) {
  const portal = useContext(KonteksPortal);
  return <Html {...rest} portal={portal || undefined} center zIndexRange={Z_HTML} distanceFactor={18}>{children}</Html>;
}
const AIR_DASAR = new THREE.Color('#2b8f96');
const WARNA_STATE = {
  NORMAL: null,
  AERATION_ALERT: STATUS.aerasi.solid,
  CLEANING: '#7a5a3a',
  PH_RECOVERY: STATUS.ph.solid,
  SECURITY_ISOLATION: STATUS.keamanan.solid,
};

export function tataLetak(sim) {
  const persegi = sim.skala.bentuk === 'persegi';
  const n = sim.kolam.length;
  const posKolam = persegi || n === 1 ? [[0, 0]] : [[-4.6, -4.6], [4.6, -4.6], [-4.6, 4.6], [4.6, 4.6]].slice(0, n);
  return {
    persegi,
    posKolam,
    limbah: persegi ? [0, 6.2] : [0, 11.2],
    gateway: persegi ? [-6.5, 1] : [-11.5, 0],
  };
}

function warnaAir(k) {
  const c = AIR_DASAR.clone();
  const keruh = Math.min(1, (k.air.lumpurKg || 0) / 40 + (k.nh3 || 0) * 4);
  c.lerp(new THREE.Color('#6f7f3c'), 0.35 * keruh);
  const s = WARNA_STATE[k.fsm.state];
  if (s) c.lerp(new THREE.Color(s), 0.42);
  return c;
}

// ---------- Partikel ----------
function Gelembung({ k, r, tinggiAir }) {
  const ref = useRef();
  const N = 70;
  const data = useMemo(() => {
    const pos = new Float32Array(N * 3);
    const fase = new Float32Array(N);
    const sumber = [[0.55 * r, 0], [-0.55 * r, 0.3 * r], [0, -0.55 * r]];
    const tit = [];
    for (let i = 0; i < N; i++) {
      const s = sumber[i % sumber.length];
      tit.push([s[0] + (Math.random() - 0.5) * 0.35, s[1] + (Math.random() - 0.5) * 0.35]);
      fase[i] = Math.random();
    }
    return { pos, fase, tit };
  }, [r]);
  useFrame((_, dt) => {
    const g = ref.current;
    if (!g) return;
    const mode = k.akt.aeratorAktual || k.akt.aerator;
    const v = mode === 'MATI' ? 0 : mode === 'MAKS' ? 1.1 : 0.5;
    g.visible = v > 0;
    if (!v) return;
    const p = data.pos;
    for (let i = 0; i < N; i++) {
      data.fase[i] = (data.fase[i] + dt * v * (0.7 + (i % 5) * 0.08)) % 1;
      const f = data.fase[i];
      p[i * 3] = data.tit[i][0] + Math.sin(f * 12 + i) * 0.05;
      p[i * 3 + 1] = -0.25 + f * (tinggiAir + 0.2);
      p[i * 3 + 2] = data.tit[i][1] + Math.cos(f * 10 + i) * 0.05;
    }
    g.geometry.attributes.position.needsUpdate = true;
  });
  return (
    <points ref={ref}>
      <bufferGeometry><bufferAttribute attach="attributes-position" args={[data.pos, 3]} /></bufferGeometry>
      <pointsMaterial size={0.09} color="#e8fbff" transparent opacity={0.85} depthWrite={false} />
    </points>
  );
}

function Arus({ k, r, y }) {
  const ref = useRef();
  const N = 46;
  const data = useMemo(() => {
    const pos = new Float32Array(N * 3);
    const sudut = new Float32Array(N);
    const rad = new Float32Array(N);
    for (let i = 0; i < N; i++) { sudut[i] = Math.random() * Math.PI * 2; rad[i] = 0.3 + Math.random() * 0.65; }
    return { pos, sudut, rad };
  }, []);
  useFrame((_, dt) => {
    const g = ref.current;
    if (!g) return;
    const mode = k.akt.aeratorAktual || k.akt.aerator;
    const v = mode === 'MATI' ? 0.05 : mode === 'MAKS' ? 1 : 0.5;
    for (let i = 0; i < N; i++) {
      data.sudut[i] += dt * v * (0.9 / Math.max(0.25, data.rad[i]));
      data.rad[i] -= dt * v * 0.05; // spiral ke titik tengah (endapan → bottom drain)
      if (data.rad[i] < 0.12) data.rad[i] = 0.95;
      const rr = data.rad[i] * r * 0.92;
      data.pos[i * 3] = Math.cos(data.sudut[i]) * rr;
      data.pos[i * 3 + 1] = y + 0.02;
      data.pos[i * 3 + 2] = Math.sin(data.sudut[i]) * rr;
    }
    g.geometry.attributes.position.needsUpdate = true;
  });
  return (
    <points ref={ref}>
      <bufferGeometry><bufferAttribute attach="attributes-position" args={[data.pos, 3]} /></bufferGeometry>
      <pointsMaterial size={0.07} color="#d9f4f2" transparent opacity={0.7} depthWrite={false} />
    </points>
  );
}

function Pelet({ k, dari, keY }) {
  const ref = useRef();
  const N = 28;
  const data = useMemo(() => ({ pos: new Float32Array(N * 3), f: Float32Array.from({ length: N }, () => Math.random()) }), []);
  useFrame((_, dt) => {
    const g = ref.current;
    if (!g) return;
    g.visible = Boolean(k.akt.servo);
    if (!g.visible) return;
    for (let i = 0; i < N; i++) {
      data.f[i] = (data.f[i] + dt * 1.6) % 1;
      const f = data.f[i];
      data.pos[i * 3] = dari[0] * (1 - f * 0.55) + Math.sin(i) * 0.25 * f;
      data.pos[i * 3 + 1] = dari[1] - f * (dari[1] - keY);
      data.pos[i * 3 + 2] = dari[2] * (1 - f * 0.55) + Math.cos(i) * 0.25 * f;
    }
    g.geometry.attributes.position.needsUpdate = true;
  });
  return (
    <points ref={ref}>
      <bufferGeometry><bufferAttribute attach="attributes-position" args={[data.pos, 3]} /></bufferGeometry>
      <pointsMaterial size={0.08} color="#8a5a2b" />
    </points>
  );
}

function CincinIsolasi({ aktif, r }) {
  const ref = useRef();
  useFrame(({ clock }) => {
    if (!ref.current) return;
    ref.current.visible = aktif;
    const s = 1 + 0.08 * Math.sin(clock.elapsedTime * 6);
    ref.current.scale.set(s, s, s);
  });
  return (
    <mesh ref={ref} rotation-x={-Math.PI / 2} position-y={0.04}>
      <ringGeometry args={[r, r + 0.12, 40]} />
      <meshBasicMaterial color={STATUS.keamanan.solid} transparent opacity={0.85} side={THREE.DoubleSide} />
    </mesh>
  );
}

// ---------- Kolam ----------
function Kolam3D({ sim, k, pos, persegi, terpilih, onPilih, label }) {
  const g = k.geom;
  const r = persegi ? g.sisiM / 2 : g.diameterM / 2;
  const tinggiDinding = g.kedalamanM + 0.25;
  const tinggiAir = Math.max(0.05, g.kedalamanM * (k.air.volumeL / g.V0));
  const air = warnaAir(k);
  const info = INFO_STATE[k.fsm.state];
  const nodeTerisolasi = k.terisolasi || sim.keamanan.terisolasi?.(k.id);
  const sudutNode = Math.PI / 4;
  const pNode = [Math.cos(sudutNode) * (r + 0.35), 0, Math.sin(sudutNode) * (r + 0.35)];
  const sudutFeeder = (3 * Math.PI) / 4;
  const pFeeder = [Math.cos(sudutFeeder) * (r - 0.2), tinggiDinding + 0.9, Math.sin(sudutFeeder) * (r - 0.2)];
  const lumpur = Math.min(1, (k.air.lumpurKg || 0) / 25);
  const bentukAir = persegi ? <planeGeometry args={[2 * r - 0.06, 2 * r - 0.06]} /> : <circleGeometry args={[r - 0.03, 56]} />;
  return (
    <group position={[pos[0], 0, pos[1]]}>
      <group onClick={(e) => { e.stopPropagation(); onPilih(k.id); }} onPointerOver={() => { document.body.style.cursor = 'pointer'; }} onPointerOut={() => { document.body.style.cursor = ''; }}>
        {/* dinding terpal */}
        {persegi ? (
          <mesh position-y={tinggiDinding / 2} castShadow>
            <boxGeometry args={[2 * r, tinggiDinding, 2 * r]} />
            <meshStandardMaterial color={RAMP.biru[700]} roughness={0.8} transparent opacity={0.35} side={THREE.DoubleSide} />
          </mesh>
        ) : (
          <mesh position-y={tinggiDinding / 2} castShadow>
            <cylinderGeometry args={[r, r, tinggiDinding, 56, 1, true]} />
            <meshStandardMaterial color={RAMP.biru[700]} roughness={0.75} side={THREE.DoubleSide} />
          </mesh>
        )}
        {!persegi && (
          <mesh position-y={tinggiDinding} rotation-x={Math.PI / 2}>
            <torusGeometry args={[r, 0.05, 8, 56]} />
            <meshStandardMaterial color="#cfd8dc" metalness={0.6} roughness={0.3} />
          </mesh>
        )}
        {/* dasar cekung + endapan tengah */}
        <mesh position-y={0.02} rotation-x={-Math.PI / 2}>
          {persegi ? <planeGeometry args={[2 * r, 2 * r]} /> : <circleGeometry args={[r, 48]} />}
          <meshStandardMaterial color="#20384a" />
        </mesh>
        <mesh position-y={0.05} rotation-x={-Math.PI / 2}>
          <circleGeometry args={[0.35 + 0.9 * lumpur, 32]} />
          <meshStandardMaterial color="#4a3b26" transparent opacity={0.45 + 0.5 * lumpur} />
        </mesh>
        {/* permukaan air */}
        <mesh position-y={tinggiAir} rotation-x={-Math.PI / 2}>
          {bentukAir}
          <meshStandardMaterial color={air} transparent opacity={0.78} roughness={0.15} metalness={0.1} />
        </mesh>
      </group>
      <Gelembung k={k} r={r} tinggiAir={tinggiAir} />
      <Arus k={k} r={r} y={tinggiAir} />

      {/* cincin pilih */}
      {terpilih && (
        <mesh rotation-x={-Math.PI / 2} position-y={0.03}>
          <ringGeometry args={persegi ? [(r + 0.5) * Math.SQRT2, (r + 0.62) * Math.SQRT2, 4, 1, Math.PI / 4] : [r + 0.5, r + 0.62, 56]} />
          <meshBasicMaterial color={RAMP.teal[300]} side={THREE.DoubleSide} />
        </mesh>
      )}

      {/* node ESP32 + rak probe */}
      <group position={pNode}>
        <mesh position-y={(tinggiDinding + 0.6) / 2}>
          <cylinderGeometry args={[0.04, 0.04, tinggiDinding + 0.6, 8]} />
          <meshStandardMaterial color="#90a4ae" />
        </mesh>
        <mesh position-y={tinggiDinding + 0.65}>
          <boxGeometry args={[0.36, 0.24, 0.14]} />
          <meshStandardMaterial color={nodeTerisolasi ? STATUS.keamanan.solid : !k.online ? '#78909c' : RAMP.biru[500]} emissive={nodeTerisolasi ? STATUS.keamanan.solid : '#000000'} emissiveIntensity={0.4} />
        </mesh>
        <mesh position={[-0.28, tinggiDinding + 0.15, -0.28]} rotation-z={0.15}>
          <boxGeometry args={[0.5, 0.04, 0.12]} />
          <meshStandardMaterial color="#b0bec5" />
        </mesh>
        {[0, 1, 2, 3, 4].map((i) => (
          <mesh key={i} position={[-0.45 + i * 0.05, tinggiDinding - 0.35, -0.45 + i * 0.05]}>
            <cylinderGeometry args={[0.018, 0.018, 0.9, 6]} />
            <meshStandardMaterial color={['#263238', '#37474f', '#455a64', '#00838f', '#546e7a'][i]} />
          </mesh>
        ))}
        <CincinIsolasi aktif={Boolean(nodeTerisolasi)} r={0.45} />
      </group>

      {/* auto-feeder */}
      <group>
        <mesh position={[pFeeder[0] * 1.08, (pFeeder[1] - 0.2) / 2, pFeeder[2] * 1.08]}>
          <cylinderGeometry args={[0.04, 0.04, pFeeder[1] - 0.2, 8]} />
          <meshStandardMaterial color="#90a4ae" />
        </mesh>
        <mesh position={pFeeder}>
          <cylinderGeometry args={[0.28, 0.1, 0.45, 16]} />
          <meshStandardMaterial color={k.akt.servo ? RAMP.hijau[500] : '#eceff1'} />
        </mesh>
        <Pelet k={k} dari={[pFeeder[0], pFeeder[1] - 0.25, pFeeder[2]]} keY={tinggiAir} />
      </group>

      {/* inlet air bersih */}
      <group position={[0, 0, -(r + 0.1)]}>
        <mesh position={[0, tinggiDinding + 0.12, 0.15]} rotation-x={Math.PI / 2}>
          <cylinderGeometry args={[0.06, 0.06, 0.5, 10]} />
          <meshStandardMaterial color="#b0bec5" />
        </mesh>
        {k.akt.inlet && (
          <mesh position={[0, (tinggiDinding + tinggiAir) / 2, 0.42]}>
            <cylinderGeometry args={[0.04, 0.06, tinggiDinding - tinggiAir + 0.1, 8]} />
            <meshStandardMaterial color="#bde8f2" transparent opacity={0.7} />
          </mesh>
        )}
      </group>

      {label && (
        <Label position={[0, tinggiDinding + 1.6, 0]}>
          <button type="button" className="v-twin-label" data-nada={info?.nada} data-pilih={terpilih ? 'true' : undefined} onClick={() => onPilih(k.id)}>
            <b>{k.nama}</b><span>{info?.label}</span>
          </button>
        </Label>
      )}
    </group>
  );
}

// ---------- Pipa drain → unit limbah ----------
function PipaDrain({ k, dari, ke }) {
  const kurva = useMemo(() => new THREE.CatmullRomCurve3([
    new THREE.Vector3(dari[0], 0.08, dari[1]),
    new THREE.Vector3(dari[0] * 0.6 + ke[0] * 0.4, 0.08, dari[1] * 0.4 + ke[1] * 0.6),
    new THREE.Vector3(ke[0], 0.08, ke[1] - 1.2),
    new THREE.Vector3(ke[0], 3.4, ke[1] - 0.6),
  ]), [dari, ke]);
  const geo = useMemo(() => new THREE.TubeGeometry(kurva, 40, 0.07, 8, false), [kurva]);
  const alir = useRef();
  useFrame((_, dt) => {
    if (!alir.current) return;
    alir.current.visible = Boolean(k.akt.drain);
    alir.current.userData.f = ((alir.current.userData.f || 0) + dt * 0.5) % 1;
    const p = kurva.getPointAt(alir.current.userData.f);
    alir.current.position.copy(p);
  });
  return (
    <group>
      <mesh geometry={geo}>
        <meshStandardMaterial color={k.akt.drain ? '#6d4c2f' : '#9aa7ab'} emissive={k.akt.drain ? '#3b2a17' : '#000000'} />
      </mesh>
      <mesh ref={alir}>
        <sphereGeometry args={[0.13, 10, 10]} />
        <meshBasicMaterial color="#c08a4a" />
      </mesh>
    </group>
  );
}

// ---------- Unit pemisah limbah ----------
function UnitLimbah3D({ sim, pos, label }) {
  const L = sim.limbah;
  const baling = useRef();
  const isi = Math.min(1, L.corong.isiPersen / 100);
  const hF = 1.3;
  const rAtas = 0.85;
  const rBawah = 0.16;
  const yF = 2.6;
  const hCair = Math.max(0.02, hF * isi);
  const rCair = rBawah + (rAtas - rBawah) * isi;
  const poc = Math.min(1, L.tangkiPoc.isiL / L.tangkiPoc.kapasitasL);
  const padat = Math.min(1, L.pupukPadat.wadahKg / 40 + L.corong.keranjangPersen / 200);
  const katupBuka = L.katupBawah.posisi > 0.5;
  const mengalir = L.debit.lpmAktual > 0.05;
  const info = INFO_STATE[L.state];
  useFrame((_, dt) => {
    if (baling.current && L.pengaduk.aktif) baling.current.rotation.y += dt * 9;
  });
  return (
    <group position={[pos[0], 0, pos[1]]}>
      {/* rangka */}
      {[[-0.7, -0.7], [0.7, -0.7], [-0.7, 0.7], [0.7, 0.7]].map(([x, z], i) => (
        <mesh key={i} position={[x, (yF - hF / 2) / 2, z]}>
          <boxGeometry args={[0.07, yF - hF / 2, 0.07]} />
          <meshStandardMaterial color="#78909c" />
        </mesh>
      ))}
      {/* corong transparan + cairan */}
      <mesh position-y={yF}>
        <cylinderGeometry args={[rAtas, rBawah, hF, 36, 1, true]} />
        <meshStandardMaterial color="#cfd8dc" metalness={0.7} roughness={0.25} transparent opacity={0.38} side={THREE.DoubleSide} />
      </mesh>
      {isi > 0.01 && (
        <mesh position-y={yF - hF / 2 + hCair / 2}>
          <cylinderGeometry args={[rCair, rBawah, hCair, 32]} />
          <meshStandardMaterial color="#5f9a86" transparent opacity={0.75} />
        </mesh>
      )}
      {/* saringan stainless + endapan */}
      <mesh position-y={yF - hF / 2 + 0.02}>
        <cylinderGeometry args={[rBawah + 0.05, rBawah + 0.05, 0.03, 24]} />
        <meshStandardMaterial color={new THREE.Color('#9e9e9e').lerp(new THREE.Color('#5b4a32'), Math.min(1, L.corong.keranjangPersen / 100))} />
      </mesh>
      {/* pengaduk */}
      <mesh position-y={yF + 0.25}>
        <cylinderGeometry args={[0.025, 0.025, hF + 0.4, 6]} />
        <meshStandardMaterial color="#607d8b" />
      </mesh>
      <mesh position-y={yF + hF / 2 + 0.5}>
        <boxGeometry args={[0.3, 0.22, 0.3]} />
        <meshStandardMaterial color={RAMP.biru[500]} />
      </mesh>
      <group ref={baling} position-y={yF - hF / 2 + 0.22}>
        <mesh><boxGeometry args={[0.5, 0.03, 0.08]} /><meshStandardMaterial color={L.pengaduk.aktif ? RAMP.teal[500] : '#90a4ae'} /></mesh>
        <mesh rotation-y={Math.PI / 2}><boxGeometry args={[0.5, 0.03, 0.08]} /><meshStandardMaterial color={L.pengaduk.aktif ? RAMP.teal[500] : '#90a4ae'} /></mesh>
      </group>
      {/* katup bawah (motorized ball valve) */}
      <mesh position-y={yF - hF / 2 - 0.2}>
        <sphereGeometry args={[0.12, 16, 16]} />
        <meshStandardMaterial color={katupBuka ? STATUS.normal.solid : STATUS.cleaning.solid} emissive={katupBuka ? STATUS.normal.solid : STATUS.cleaning.solid} emissiveIntensity={0.35} />
      </mesh>
      {/* jalur keluaran + waterflow */}
      <mesh position={[0.9, yF - hF / 2 - 0.45, 0]} rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[0.05, 0.05, 1.8, 8]} />
        <meshStandardMaterial color={mengalir ? '#7fc4c9' : '#9aa7ab'} emissive={mengalir ? '#1a5e63' : '#000000'} />
      </mesh>
      <mesh position={[0.75, yF - hF / 2 - 0.45, 0]} rotation-z={Math.PI / 2}>
        <cylinderGeometry args={[0.09, 0.09, 0.22, 12]} />
        <meshStandardMaterial color={RAMP.biru[300]} emissive={mengalir ? RAMP.biru[500] : '#000000'} emissiveIntensity={0.5} />
      </mesh>
      {/* tangki POC */}
      <group position={[2.2, 0, 0]}>
        <mesh position-y={0.7}>
          <boxGeometry args={[1.1, 1.4, 1.1]} />
          <meshStandardMaterial color="#eceff1" transparent opacity={0.35} />
        </mesh>
        <mesh position-y={0.02 + (1.36 * poc) / 2} scale={[1, Math.max(0.01, poc), 1]}>
          <boxGeometry args={[1.02, 1.36, 1.02]} />
          <meshStandardMaterial color={RAMP.hijau[600]} transparent opacity={0.85} />
        </mesh>
        <mesh position={[0.62, 1.3, 0]}>
          <sphereGeometry args={[0.07, 10, 10]} />
          <meshStandardMaterial color={L.tangkiPoc.floatPenuh ? STATUS.aerasi.solid : STATUS.normal.solid} emissive={L.tangkiPoc.floatPenuh ? STATUS.aerasi.solid : '#000000'} />
        </mesh>
      </group>
      {/* wadah pupuk padat */}
      <group position={[-1.7, 0, 0]}>
        <mesh position-y={0.25}>
          <boxGeometry args={[0.9, 0.5, 0.7]} />
          <meshStandardMaterial color="#8d6e63" transparent opacity={0.4} />
        </mesh>
        <mesh position-y={0.02 + 0.23 * padat} scale={[1, Math.max(0.02, padat), 1]}>
          <boxGeometry args={[0.84, 0.46, 0.64]} />
          <meshStandardMaterial color="#5b4a32" />
        </mesh>
      </group>
      {label && (
        <Label position={[0, yF + hF / 2 + 1.1, 0]}>
          <div className="v-twin-label" data-nada={info?.nada}><b>Unit Pemisah Limbah</b><span>{info?.label}{L.sub ? ' · aduk' : ''} · {L.debit.lpm.toFixed(1)} L/m</span></div>
        </Label>
      )}
    </group>
  );
}

// ---------- Master Gateway + cloud ----------
function Gateway3D({ sim, pos, label }) {
  const gw = sim.gateway;
  const ledKeamanan = useRef();
  const buzzer = useRef();
  const terburuk = sim.kolam.reduce((m, k) => {
    const urut = ['NORMAL', 'AERATION_ALERT', 'PH_RECOVERY', 'CLEANING', 'SECURITY_ISOLATION'];
    return urut.indexOf(k.fsm.state) > urut.indexOf(m) ? k.fsm.state : m;
  }, 'NORMAL');
  const layar = gw.mpu.status === 'HANG' ? '#ffb300' : WARNA_STATE[terburuk] || STATUS.normal.solid;
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    if (ledKeamanan.current) ledKeamanan.current.material.emissiveIntensity = gw.led.keamanan ? (Math.sin(t * 10) > 0 ? 1.4 : 0.1) : 0;
    if (buzzer.current) { const s = gw.buzzer.aktif && !gw.buzzer.bisu ? 1 + 0.15 * Math.sin(t * 30) : 1; buzzer.current.scale.set(s, 1, s); }
  });
  const led = [
    { on: gw.led.normal, c: STATUS.normal.solid },
    { on: gw.led.peringatan, c: STATUS.aerasi.solid },
    { on: gw.led.lockout, c: STATUS.cleaning.solid },
  ];
  return (
    <group position={[pos[0], 0, pos[1]]} rotation-y={Math.PI / 2}>
      <mesh position-y={0.6}><boxGeometry args={[0.12, 1.2, 0.12]} /><meshStandardMaterial color="#78909c" /></mesh>
      <mesh position-y={1.55}><boxGeometry args={[1.3, 0.9, 0.3]} /><meshStandardMaterial color="#263238" /></mesh>
      <mesh position={[-0.12, 1.6, 0.16]}><planeGeometry args={[0.85, 0.55]} /><meshStandardMaterial color={layar} emissive={layar} emissiveIntensity={0.55} /></mesh>
      {led.map((l, i) => (
        <mesh key={i} position={[0.45, 1.85 - i * 0.14, 0.16]}>
          <sphereGeometry args={[0.045, 10, 10]} />
          <meshStandardMaterial color={l.c} emissive={l.c} emissiveIntensity={l.on ? 1.2 : 0} />
        </mesh>
      ))}
      <mesh ref={ledKeamanan} position={[0.45, 1.43, 0.16]}>
        <sphereGeometry args={[0.045, 10, 10]} />
        <meshStandardMaterial color={STATUS.keamanan.solid} emissive={STATUS.keamanan.solid} emissiveIntensity={0} />
      </mesh>
      <mesh ref={buzzer} position={[0.45, 1.22, 0.17]} rotation-x={Math.PI / 2}>
        <cylinderGeometry args={[0.06, 0.06, 0.05, 14]} />
        <meshStandardMaterial color="#111" />
      </mesh>
      <mesh position={[0.55, 2.25, 0]}><cylinderGeometry args={[0.015, 0.015, 0.5, 6]} /><meshStandardMaterial color="#b0bec5" /></mesh>
      {label && (
        <Label position={[0, 2.8, 0]}>
          <div className="v-twin-label" data-nada={gw.mpu.status === 'HANG' ? 'aerasi' : 'teal'}><b>Master Gateway · Uno Q</b><span>{gw.mpu.status === 'HANG' ? 'MPU reboot · STM32 pegang kunci' : `${gw.internet.online ? 'Online' : 'Offline'} · ${sim.keamanan.ringkasan.insidenAktif} insiden`}</span></div>
        </Label>
      )}
    </group>
  );
}

function Awan3D({ sim, pos }) {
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
      <Label position={[0, 1.2, 0]}>
        <div className="v-twin-label" data-nada={online ? 'limbah' : 'aerasi'}><b>Cloud {sim.gateway.cloud.platform}</b><span>{online ? 'tersinkron' : `${sim.gateway.cloud.antrean} data antre`}</span></div>
      </Label>
    </group>
  );
}

// ---------- Paket Wi-Fi/MQTT ----------
function Paket({ sim, dari, ke, warna, fase = 0, aktif, blokir }) {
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
    m.position.y += Math.sin(f * Math.PI) * 1.2;
    m.material.color.set(blok ? STATUS.keamanan.solid : warna);
  });
  return (
    <mesh ref={ref}>
      <sphereGeometry args={[0.09, 10, 10]} />
      <meshBasicMaterial color={warna} />
    </mesh>
  );
}

// ---------- Cuaca & langit ----------
function Hujan({ sim }) {
  const ref = useRef();
  const N = 900;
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
    const n = Math.min(N, Math.round(120 + mm * 40));
    g.geometry.setDrawRange(0, n);
    for (let i = 0; i < n; i++) { pos[i * 3 + 1] -= v * dt; if (pos[i * 3 + 1] < 0) pos[i * 3 + 1] += 18; }
    g.geometry.attributes.position.needsUpdate = true;
  });
  return (
    <points ref={ref}>
      <bufferGeometry><bufferAttribute attach="attributes-position" args={[pos, 3]} /></bufferGeometry>
      <pointsMaterial size={0.06} color="#cfe3ee" transparent opacity={0.75} depthWrite={false} />
    </points>
  );
}

function AwanLangit({ sim }) {
  const ref = useRef();
  const awan = Math.max(0, Math.min(1, sim.cuaca.kondisi.awan ?? 0.2));
  useFrame((_, dt) => { if (ref.current) ref.current.rotation.y += dt * 0.01; });
  return (
    <group ref={ref}>
      {[[-12, 15, -10], [8, 16, -14], [14, 14.5, 6], [-6, 15.5, 12], [2, 17, 0]].map((p, i) => (
        <group key={i} position={p} visible={awan > 0.15 + i * 0.12}>
          {[[0, 0, 0, 1.6], [1.4, -0.3, 0.3, 1.2], [-1.3, -0.35, -0.2, 1.1]].map(([x, y, z, r], j) => (
            <mesh key={j} position={[x, y, z]}>
              <sphereGeometry args={[r, 12, 12]} />
              <meshStandardMaterial color={awan > 0.7 ? '#9aa6ad' : '#f4f7f9'} transparent opacity={0.85} />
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
  const elev = Math.sin(((jam - 6) / 12) * Math.PI); // >0 siang
  const siang = Math.max(0, elev);
  const awan = Math.max(0, Math.min(1, ko.awan ?? 0.2));
  const langit = new THREE.Color('#0b1d2a').lerp(new THREE.Color('#bfe3ee'), Math.min(1, siang * 1.4)).lerp(new THREE.Color('#8f9ea6'), awan * 0.45 * siang);
  const sudut = ((jam - 6) / 12) * Math.PI;
  return (
    <>
      <color attach="background" args={[langit]} />
      <fog attach="fog" args={[langit, 45, 120]} />
      <ambientLight intensity={0.35 + 0.45 * siang} color={siang > 0.05 ? '#ffffff' : '#7aa3c7'} />
      <hemisphereLight args={['#dff3ff', '#5a7a3a', 0.25 + 0.35 * siang]} />
      <directionalLight position={[Math.cos(sudut) * 25, Math.max(2, Math.sin(sudut) * 25), 8]} intensity={siang > 0 ? 0.3 + 1.2 * siang * (1 - 0.55 * awan) : 0.15} color={siang > 0 ? '#fff4dc' : '#9bb8d8'} />
      {siang <= 0.02 && <pointLight position={[0, 6, 0]} intensity={8} distance={30} color="#ffe1a8" />}
    </>
  );
}

function Tanah({ persegi }) {
  return (
    <mesh rotation-x={-Math.PI / 2} position-y={-0.01} receiveShadow>
      <planeGeometry args={[240, 240]} />
      <meshStandardMaterial color="#7c9a4f" roughness={1} />
    </mesh>
  );
}

export default function Adegan({ sim, tick, idKolam, onPilih, label = true }) {
  const lay = tataLetak(sim);
  const G = [lay.gateway[0], 2.1, lay.gateway[1]];
  const awanPos = [lay.gateway[0], lay.gateway[1] + 0.5];
  const wadah = useRef(null);
  return (
    <div ref={wadah} style={{ position: 'absolute', inset: 0 }}>
    <KonteksPortal.Provider value={wadah}>
    <Canvas camera={{ position: lay.persegi ? [12, 10, 13] : [22, 18, 24], fov: 45 }} dpr={[1, 1.75]} gl={{ antialias: true }} data-tick={tick}>
      <Langit sim={sim} />
      <Tanah persegi={lay.persegi} />
      <AwanLangit sim={sim} />
      <Hujan sim={sim} />
      {sim.kolam.map((k, i) => (
        <Kolam3D key={k.id} sim={sim} k={k} pos={lay.posKolam[i]} persegi={lay.persegi} terpilih={k.id === idKolam} onPilih={onPilih} label={label} />
      ))}
      {sim.kolam.map((k, i) => <PipaDrain key={k.id} k={k} dari={lay.posKolam[i]} ke={lay.limbah} />)}
      <UnitLimbah3D sim={sim} pos={lay.limbah} label={label} />
      <Gateway3D sim={sim} pos={lay.gateway} label={label} />
      <Awan3D sim={sim} pos={awanPos} />
      {sim.kolam.map((k, i) => {
        const p = lay.posKolam[i];
        const r = (lay.persegi ? k.geom.sisiM : k.geom.diameterM) / 2 + 0.35;
        const node = [p[0] + Math.cos(Math.PI / 4) * r, k.geom.kedalamanM + 0.9, p[1] + Math.sin(Math.PI / 4) * r];
        return (
          <Paket key={k.id} sim={sim} dari={node} ke={G} warna={RAMP.teal[300]} fase={i * 0.23}
            aktif={() => k.online && sim.gateway.mpu.status === 'OK'} blokir={() => Boolean(k.terisolasi || sim.keamanan.terisolasi?.(k.id))} />
        );
      })}
      <Paket sim={sim} dari={[lay.limbah[0], 3, lay.limbah[1]]} ke={G} warna={RAMP.biru[300]} fase={0.6} aktif />
      <Paket sim={sim} dari={G} ke={[awanPos[0], 6, awanPos[1]]} warna={RAMP.hijau[300]} fase={0.1} aktif={() => sim.gateway.internet.online} />
      <OrbitControls target={lay.persegi ? [2.5, 0.5, 1.5] : [4.5, 0.5, 1.5]} maxPolarAngle={1.38} minDistance={6} maxDistance={55} enableDamping />
    </Canvas>
    </KonteksPortal.Provider>
    </div>
  );
}
