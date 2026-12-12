// =============================================================
// PermukaanAir.jsx — Permukaan air kolam lingkaran, dianimasikan di GPU.
//
// API identik dengan versi lama di Adegan.jsx:
//   <PermukaanAir k={k} r={r} tinggiAir={tinggiAir} warna={air} segmen={56} />
//
// Bedanya dengan versi lama: setiap frame versi lama menulis ulang 513 posisi
// vertex lalu memanggil computeVertexNormals() di CPU (4 kolam ⇒ ±2.052 tulis
// vertex + 3.584 normal per frame). Di sini posisi vertex dan normal dihitung
// di vertex shader, jadi CPU per frame hanya menyetel 4-5 uniform float.
//
// Gelombang = 3 sinus berjalan (dua arah + satu diagonal halus) ditambah ripple
// melingkar dari pusat kolam yang meredam ke tepi. Normal dihitung analitik dari
// gradien gelombang: n = normalize(-dH/dx, -dH/dy, 1). Tidak ada
// computeVertexNormals() sama sekali.
//
// Bidang geometri tetap datar di CPU (sumbu lokal Z = arah tinggi, karena mesh
// dirotasi -90° pada X); semua pergeseran terjadi di shader.
// =============================================================
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';

// Warna pusaran (dulu diambil dari PALET.hijau / STATUS.aerasi.solid di warna.js).
const PUSARAN_AERASI = 0x87a646;
const PUSARAN_DRAIN = 0xe9a10c;
const SILAU_DASAR = '#DDF6F0';
const WARNA_DASAR = '#21979F'; // PALET.teal

// ---------- Vertex shader: gelombang + normal analitik ----------
const VERTEX_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uAmp;
  uniform float uRiak;
  uniform float uRadius;

  varying vec3 vNormal;
  varying vec3 vWorldPos;
  varying vec2 vLokal;
  varying float vJari;

  #include <fog_pars_vertex>

  // Kembalikan (tinggi, dH/dx, dH/dy) untuk titik bidang (x, y) pada waktu t.
  // Semua turunan dihitung tangan, sehingga normal tidak perlu dihitung ulang
  // dari geometri (tidak ada computeVertexNormals).
  vec3 gelombang(vec2 p, float t, float amp, float riak, float radius) {
    // 1) gelombang diagonal utama (seperti versi lama: sin(x * 2.2 + t * 2.1))
    float f1 = p.x * 2.2 + t * 2.1;
    float h1 = amp * sin(f1);
    float dx1 = amp * 2.2 * cos(f1);

    // 2) gelombang silang (seperti versi lama: sin(y * 2.6 - t * 1.6))
    float f2 = p.y * 2.6 - t * 1.6;
    float h2 = amp * 0.65 * sin(f2);
    float dy2 = amp * 0.65 * 2.6 * cos(f2);

    // 3) riak halus diagonal — frekuensi dijaga rendah agar tidak aliasing
    //    pada tessellasi rendah (tier 24 segmen).
    float f3 = (p.x + p.y) * 4.3 + t * 2.9;
    float h3 = amp * 0.2 * sin(f3);
    float d3 = amp * 0.2 * 4.3 * cos(f3);

    // 4) ripple melingkar dari pusat kolam (sumber: aerator / inlet / drain),
    //    meredam ke arah tepi supaya tepi kolam tetap tenang.
    float d = max(length(p), 0.0001);
    float redam = mix(1.0, 0.32, clamp(d / max(radius, 0.001), 0.0, 1.0)) * riak;
    float f4 = d * 6.2 - t * 3.1;
    float a4 = amp * 0.5 * redam;
    float h4 = a4 * sin(f4);
    float d4 = a4 * 6.2 * cos(f4);

    return vec3(
      h1 + h2 + h3 + h4,
      dx1 + d3 + d4 * (p.x / d),
      dy2 + d3 + d4 * (p.y / d)
    );
  }

  void main() {
    vec3 p = position;
    vec3 g = gelombang(p.xy, uTime, uAmp, uRiak, uRadius);

    // Sumbu lokal Z = tinggi air (mesh dirotasi -90° pada X).
    p.z += g.x;

    vLokal = position.xy;
    vJari = clamp(length(position.xy) / max(uRadius, 0.001), 0.0, 1.0);
    // Normal di ruang dunia (bukan view) karena Fresnel memakai cameraPosition.
    vNormal = normalize(mat3(modelMatrix) * normalize(vec3(-g.y, -g.z, 1.0)));

    vec4 dunia = modelMatrix * vec4(p, 1.0);
    vWorldPos = dunia.xyz;

    vec4 mvPosition = viewMatrix * dunia;
    gl_Position = projectionMatrix * mvPosition;

    #include <fog_vertex>
  }
`;

// ---------- Fragment shader: Fresnel, specular, pusaran halus ----------
const FRAGMENT_SHADER = /* glsl */ `
  uniform vec3 uWarna;
  uniform vec3 uSilau;
  uniform float uTime;
  uniform float uPusaran;
  uniform float uOpasitas;

  varying vec3 vNormal;
  varying vec3 vWorldPos;
  varying vec2 vLokal;
  varying float vJari;

  #include <fog_pars_fragment>

  void main() {
    vec3 N = normalize(vNormal);
    if (!gl_FrontFacing) N = -N;            // material DoubleSide
    vec3 V = normalize(cameraPosition - vWorldPos);

    float ndv = clamp(dot(N, V), 0.0, 1.0);
    float fresnel = pow(1.0 - ndv, 3.0);

    vec3 L = normalize(vec3(0.45, 0.88, 0.26));
    vec3 H = normalize(L + V);
    float ndl = clamp(dot(N, L), 0.0, 1.0);
    float kilau = pow(clamp(dot(N, H), 0.0, 1.0), 120.0);

    // Warna dasar mengikuti prop warna air, ditambah kilau Fresnel + specular.
    vec3 air = uWarna * (0.64 + 0.52 * ndl);
    air = mix(air, uSilau, fresnel * 0.55);
    air += uSilau * kilau * 1.25;

    // Kolam lebih pekat di tengah (air lebih dalam) dan lebih terang di tepi.
    air *= mix(0.9, 1.05, smoothstep(0.18, 1.0, vJari));

    // Pusaran halus: spiral yang berputar pelan di sekitar pusat kolam.
    float sudut = atan(vLokal.y, vLokal.x);
    float spiral = 0.5 + 0.5 * sin(sudut * 2.0 + vJari * 16.0 - uTime * 1.35);
    air += uSilau * spiral * (1.0 - smoothstep(0.06, 0.92, vJari)) * uPusaran * 0.09;

    // Transparan: dasar lebih bening agar biota di bawah terlihat, tepi
    // memantulkan langit lebih banyak (Fresnel).
    float alfa = clamp(0.64 + 0.34 * fresnel, 0.0, 1.0) * uOpasitas;

    gl_FragColor = vec4(air, alfa);

    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`;

// ---------- Shader busur pusaran (penanda drain / aerator maks) ----------
const PUSARAN_VERTEX = /* glsl */ `
  varying vec2 vLokal;

  void main() {
    vLokal = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const PUSARAN_FRAGMENT = /* glsl */ `
  uniform vec3 uWarna;
  uniform float uIntensitas;
  uniform float uBusur;

  varying vec2 vLokal;

  void main() {
    float TAU = 6.28318530718;
    float s = atan(vLokal.y, vLokal.x);
    if (s < 0.0) s += TAU;

    // 0 di kedua ujung busur, 1 di tengah ⇒ ujung melunak.
    float t = clamp(s / max(uBusur, 0.001), 0.0, 1.0);
    float ujung = pow(max(sin(3.14159265 * t), 0.0), 0.55);

    gl_FragColor = vec4(uWarna, ujung * uIntensitas * 0.6);

    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

/**
 * Permukaan air kolam lingkaran. Gelombang, normal, Fresnel, dan specular
 * seluruhnya di GPU — nol penulisan vertex/normal dari CPU per frame.
 *
 * @param {object} k Objek kolam simulasi (k.akt dipakai untuk amplitudo).
 * @param {number} r Jari-jari kolam (meter).
 * @param {number} tinggiAir Ketinggian permukaan air (meter).
 * @param {THREE.Color|string} warna Warna air.
 * @param {number} [segmen=56] Jumlah segmen radial (tier adaptif 24/40/56/72).
 */
export default function PermukaanAir({ k, r, tinggiAir, warna, segmen = 56 }) {
  const busur = Math.PI * 1.55;

  const geo = useMemo(() => {
    const s = Math.max(12, Math.min(160, Math.round(segmen)));
    // Cincin radial: cukup untuk siluet gelombang, tetap hemat vertex.
    const cincin = Math.max(8, Math.min(16, Math.round(s / 6)));
    return new THREE.RingGeometry(0.02, Math.max(0.06, r - 0.03), s, cincin);
  }, [r, segmen]);

  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: VERTEX_SHADER,
        fragmentShader: FRAGMENT_SHADER,
        // Uniform fog WAJIB digabung: tanpanya three memanggil
        // refreshFogUniforms() dan mengakses uniforms.fogColor.value yang
        // undefined -> TypeError tiap frame.
        uniforms: THREE.UniformsUtils.merge([
          THREE.UniformsLib.fog,
          {
            uTime: { value: 0 },
            uAmp: { value: 0.012 },
            uRiak: { value: 0.5 },
            uRadius: { value: Math.max(0.05, r) },
            uWarna: { value: new THREE.Color(warna && warna.isColor ? warna : warna || WARNA_DASAR) },
            uSilau: { value: new THREE.Color(SILAU_DASAR) },
            uPusaran: { value: 0.28 },
            uOpasitas: { value: 0.9 },
          },
        ]),
        transparent: true,
        side: THREE.DoubleSide,
        fog: true,
        // Kilau kecil di tepi supaya siluet air tetap terbaca di atas terpal.
        depthWrite: true,
      }),
    // Material dibuat sekali; `r` dan `warna` disinkronkan lewat efek/useFrame.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const geoBusur = useMemo(() => new THREE.RingGeometry(0.16, 0.58, 48, 1, 0, busur), [busur]);

  const matBusur = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: PUSARAN_VERTEX,
        fragmentShader: PUSARAN_FRAGMENT,
        uniforms: {
          uWarna: { value: new THREE.Color(PUSARAN_AERASI) },
          uIntensitas: { value: 0.72 },
          uBusur: { value: busur },
        },
        transparent: true,
        side: THREE.DoubleSide,
        depthWrite: false,
        fog: false,
      }),
    [busur],
  );

  // Dispose semua resource GPU saat unmount / saat geometri diganti.
  useEffect(() => () => geo.dispose(), [geo]);
  useEffect(() => () => mat.dispose(), [mat]);
  useEffect(() => () => geoBusur.dispose(), [geoBusur]);
  useEffect(() => () => matBusur.dispose(), [matBusur]);

  // Jari-jari hanya berubah saat tier/geometri berubah — bukan per frame.
  useEffect(() => {
    mat.uniforms.uRadius.value = Math.max(0.05, r);
  }, [mat, r]);

  useEffect(() => {
    if (warna && warna.isColor) mat.uniforms.uWarna.value.copy(warna);
    else if (warna) mat.uniforms.uWarna.value.set(warna);
  }, [mat, warna]);

  const pusaran = useRef(null);

  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime;
    const akt = k.akt;
    const mode = akt && (akt.aeratorAktual || akt.aerator);

    // Amplitudo sama dengan versi lama, hanya disetel sebagai uniform.
    const amp = mode === 'MAKS' ? 0.034 : akt && akt.inlet ? 0.026 : akt && akt.drain ? 0.02 : 0.012;

    const u = mat.uniforms;
    u.uTime.value = t;
    u.uAmp.value = amp;
    u.uRiak.value = mode === 'MAKS' ? 1 : akt && akt.drain ? 0.85 : akt && akt.inlet ? 0.72 : 0.5;
    u.uPusaran.value = akt && akt.drain ? 1 : mode === 'MAKS' ? 0.65 : 0.28;

    // Warna bisa berubah karena kekeruhan/state; copy() tidak mengalokasi.
    if (warna && warna.isColor) u.uWarna.value.copy(warna);

    const p = pusaran.current;
    if (p) {
      const nyala = Boolean(akt && akt.drain) || mode === 'MAKS';
      p.visible = nyala;
      p.rotation.z += dt * (akt && akt.drain ? 3.2 : 1.6);
      const ub = matBusur.uniforms;
      ub.uIntensitas.value = akt && akt.drain ? 1 : 0.72;
      ub.uWarna.value.setHex(akt && akt.drain ? PUSARAN_DRAIN : PUSARAN_AERASI);
    }
  });

  return (
    <group position-y={tinggiAir}>
      <mesh geometry={geo} material={mat} rotation-x={-Math.PI / 2} />

      {/* Busur pusaran: hanya tampak saat drain atau aerator maksimum. */}
      <mesh ref={pusaran} position-y={0.03} rotation-x={-Math.PI / 2} visible={false} geometry={geoBusur} material={matBusur} />
    </group>
  );
}
