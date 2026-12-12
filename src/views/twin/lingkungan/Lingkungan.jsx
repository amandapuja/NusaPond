// =============================================================
// Lingkungan.jsx — Lingkungan akuakultur tropis untuk Digital Twin NusaPond.
//
// Isi (semua statis, low-poly, tanpa tekstur/font eksternal):
//   1. Jalan inspeksi beton-gravel yang menghubungkan 4 kolam, unit limbah,
//      gateway, gudang pakan, dan pos operator (lebar ±1,4 m, y = 0,012).
//   2. Pagar keliling + kawat (r = 24 m), gerbang masuk di sisi +Z dengan
//      papan nama "NusaPond" (teks geometris 5×7 piksel, dua sisi).
//   3. Bangunan pendukung: gudang pakan, pos operator, panel utilitas.
//   4. Vegetasi tropis: palem kelapa (batang melengkung + 7 pelepah), semak,
//      rumput tinggi — semuanya <instancedMesh> (1 geometri + 1 material/jenis).
//   5. Latar pesisir: pantai pasir, laut besar, garis horizon gelap, bukit jauh.
//
// Batasan yang dipatuhi:
//   • Tanpa useFrame, tanpa impor dari src/sim/*.
//   • ±20 draw call (14 mesh statis + 5 instanced + 1 lineSegments), ±10k tri.
//   • Tidak ada objek dalam radius 3,6 m dari pusat kolam; koridor unit limbah
//     dan gateway dibiarkan kosong (dijaga oleh daftar jalur + zona terlarang).
// =============================================================
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';

const TAU = Math.PI * 2;

// ---------- Tata Letak (selaras dengan tataLetak() di Adegan.jsx) ----------
const KOLAM = [[-4.8, -4.6], [4.8, -4.6], [-4.8, 4.6], [4.8, 4.6]];
const ZONA_KOLAM = 3.6;          // zona kosong wajib di sekitar pusat kolam
const LIMBAH = [0, 11.4];
const GATEWAY = [-11.8, 0];
const CINCIN = { x: 10.2, zBawah: -11.5, zAtas: 9.6 };
const PAGAR_R = 18;
const GERBANG_Z = 17.83;         // 18 * sin(82°) — pilar gerbang di lingkaran pagar

export const TATA = {
  kolam: KOLAM,
  zonaKosongKolam: ZONA_KOLAM,
  limbah: LIMBAH,
  gateway: GATEWAY,
  cincin: CINCIN,
  pagarR: PAGAR_R,
  gerbang: [0, GERBANG_Z],
};

// ---------- Jaringan Jalan Inspeksi ----------
// Cincin inspeksi mengelilingi klaster kolam, lalu spur diagonal dari tiap
// kolam ke sudut cincin. Spur dimulai 3,9 m dari pusat kolam (> zona kosong).
const SPUR = KOLAM.map((k) => {
  const cx = Math.sign(k[0]) * CINCIN.x;
  const cz = k[1] < 0 ? CINCIN.zBawah : CINCIN.zAtas;
  const dx = cx - k[0];
  const dz = cz - k[1];
  const L = Math.hypot(dx, dz) || 1;
  return [[k[0] + (dx / L) * 3.9, k[1] + (dz / L) * 3.9], [cx, cz]];
});

const DAFTAR_JALUR = [
  { titik: [[-CINCIN.x, CINCIN.zAtas], [CINCIN.x, CINCIN.zAtas]], lebar: 1.5 },
  { titik: [[CINCIN.x, CINCIN.zAtas], [CINCIN.x, CINCIN.zBawah]], lebar: 1.5 },
  { titik: [[CINCIN.x, CINCIN.zBawah], [-CINCIN.x, CINCIN.zBawah]], lebar: 1.5 },
  { titik: [[-CINCIN.x, CINCIN.zBawah], [-CINCIN.x, CINCIN.zAtas]], lebar: 1.5 },
  // jalan masuk dari gerbang, memutari unit limbah
  // jalur masuk: dari gerbang menyambung tepat ke sudut cincin (10,2; 9,6)
  { titik: [[0, GERBANG_Z], [0, 15.6], [3.2, 13.6], [7.2, 11.4], [CINCIN.x, CINCIN.zAtas]], lebar: 2.2 },
  // lintasan servis gudang pakan (sejajar pintu rol)
  { titik: [[-10.95, 8.5], [-12.55, 8.5]], lebar: 1.3 },
  ...SPUR.map((titik) => ({ titik, lebar: 1.4 })),
];

// Peron beton di titik sambung (dinaikkan 3 cm agar tidak z-fighting dgn jalan).
const PERON = [
  [CINCIN.x, CINCIN.zAtas, 1.25],
  [-CINCIN.x, CINCIN.zAtas, 1.25],
  [CINCIN.x, CINCIN.zBawah, 1.25],
  [-CINCIN.x, CINCIN.zBawah, 1.25],
  [0, CINCIN.zAtas + 0.6, 1.5],     // apron unit limbah
  [-11.3, 0, 1.6],                   // apron gateway
  [7.4, 10.2, 1.35],                 // simpang jalan masuk
  [11.15, 7, 1.0],                   // undakan pos operator
  [-12.3, 8.5, 0.95],                // undakan gudang pakan
];

// ---------- Bangunan Pendukung ----------
const GUDANG = { x: -15, z: 9, sx: 5.0, sz: 4.0 };
const POS = { x: 13, z: 7, sx: 3.0, sz: 3.0 };
const PANEL = { x: -11.6, z: 3.0 };

// ---------- Papan Nama: font piksel 5×7 (tanpa font eksternal) ----------
const GLIF = {
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  u: ['00000', '00000', '10001', '10001', '10001', '10011', '01101'],
  s: ['00000', '00000', '01111', '10000', '01110', '00001', '11110'],
  a: ['00000', '00000', '01110', '00001', '01111', '10001', '01111'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  o: ['00000', '00000', '01110', '10001', '10001', '10001', '01110'],
  n: ['00000', '00000', '10110', '11001', '10001', '10001', '10001'],
  d: ['00001', '00001', '01101', '10011', '10001', '10001', '01111'],
};

// ---------- Pembangun Geometri (gabung banyak primitif → 1 draw call) ----------
function Pembangun() {
  const pos = [];
  const nor = [];
  const idx = [];
  let v = 0;

  function simpul(p, n) {
    pos.push(p[0], p[1], p[2]);
    nor.push(n[0], n[1], n[2]);
    return v++;
  }

  function tri(a, b, c, n = null) {
    let nx = 0;
    let ny = 1;
    let nz = 0;
    if (n) {
      nx = n[0]; ny = n[1]; nz = n[2];
    } else {
      const ux = b[0] - a[0]; const uy = b[1] - a[1]; const uz = b[2] - a[2];
      const vx = c[0] - a[0]; const vy = c[1] - a[1]; const vz = c[2] - a[2];
      nx = uy * vz - uz * vy; ny = uz * vx - ux * vz; nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1;
      nx /= l; ny /= l; nz /= l;
    }
    const i0 = simpul(a, [nx, ny, nz]);
    const i1 = simpul(b, [nx, ny, nz]);
    const i2 = simpul(c, [nx, ny, nz]);
    idx.push(i0, i1, i2);
  }

  function quad(a, b, c, d) {
    const ux = b[0] - a[0]; const uy = b[1] - a[1]; const uz = b[2] - a[2];
    const vx = c[0] - a[0]; const vy = c[1] - a[1]; const vz = c[2] - a[2];
    let nx = uy * vz - uz * vy; let ny = uz * vx - ux * vz; let nz = ux * vy - uy * vx;
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    const n = [nx, ny, nz];
    const i0 = simpul(a, n);
    const i1 = simpul(b, n);
    const i2 = simpul(c, n);
    const i3 = simpul(d, n);
    idx.push(i0, i1, i2, i0, i2, i3);
  }

  // Quad datar menghadap +Y (winding dipaksa counter-clockwise dari atas).
  function quadAtas(a, b, c, d) {
    const ux = b[0] - a[0]; const uz = b[2] - a[2];
    const vx = c[0] - a[0]; const vz = c[2] - a[2];
    const ny = uz * vx - ux * vz;
    const n = [0, 1, 0];
    const p = ny >= 0 ? [a, b, c, d] : [a, d, c, b];
    const i0 = simpul(p[0], n);
    const i1 = simpul(p[1], n);
    const i2 = simpul(p[2], n);
    const i3 = simpul(p[3], n);
    idx.push(i0, i1, i2, i0, i2, i3);
  }

  function kotak(cx, cy, cz, sx, sy, sz, ry = 0) {
    const co = Math.cos(ry);
    const si = Math.sin(ry);
    const P = (x, y, z) => [cx + x * co + z * si, cy + y, cz - x * si + z * co];
    const hx = sx / 2; const hy = sy / 2; const hz = sz / 2;
    const p000 = P(-hx, -hy, -hz);
    const p001 = P(-hx, -hy, hz);
    const p010 = P(-hx, hy, -hz);
    const p011 = P(-hx, hy, hz);
    const p100 = P(hx, -hy, -hz);
    const p101 = P(hx, -hy, hz);
    const p110 = P(hx, hy, -hz);
    const p111 = P(hx, hy, hz);
    quad(p100, p110, p111, p101); // +X
    quad(p001, p011, p010, p000); // -X
    quad(p010, p011, p111, p110); // +Y
    quad(p001, p000, p100, p101); // -Y
    quad(p101, p111, p011, p001); // +Z
    quad(p000, p010, p110, p100); // -Z
  }

  // Tabung mengikuti rangkaian cincin {x,y,z,r}; normals per sisi (flat).
  function tabung(cincin, sisi = 6, tutupAtas = true) {
    for (let i = 0; i < cincin.length - 1; i += 1) {
      const A = cincin[i];
      const B = cincin[i + 1];
      for (let j = 0; j < sisi; j += 1) {
        const a0 = (j / sisi) * TAU;
        const a1 = ((j + 1) / sisi) * TAU;
        const A0 = [A.x + Math.cos(a0) * A.r, A.y, A.z + Math.sin(a0) * A.r];
        const A1 = [A.x + Math.cos(a1) * A.r, A.y, A.z + Math.sin(a1) * A.r];
        const B0 = [B.x + Math.cos(a0) * B.r, B.y, B.z + Math.sin(a0) * B.r];
        const B1 = [B.x + Math.cos(a1) * B.r, B.y, B.z + Math.sin(a1) * B.r];
        quad(A0, B0, B1, A1);
      }
    }
    if (tutupAtas) {
      const C = cincin[cincin.length - 1];
      const pusat = [C.x, C.y, C.z];
      for (let j = 0; j < sisi; j += 1) {
        const a0 = (j / sisi) * TAU;
        const a1 = ((j + 1) / sisi) * TAU;
        const P0 = [C.x + Math.cos(a0) * C.r, C.y, C.z + Math.sin(a0) * C.r];
        const P1 = [C.x + Math.cos(a1) * C.r, C.y, C.z + Math.sin(a1) * C.r];
        tri(pusat, P1, P0, [0, 1, 0]);
      }
    }
  }

  // Tempel geometri three (mis. Icosahedron) dengan transformasi sederhana.
  function tempel(geom, mat4) {
    const p = geom.attributes.position;
    const index = geom.index;
    const a = new THREE.Vector3();
    const b = new THREE.Vector3();
    const c = new THREE.Vector3();
    const jumlah = index ? index.count : p.count;
    for (let i = 0; i < jumlah; i += 3) {
      const i0 = index ? index.getX(i) : i;
      const i1 = index ? index.getX(i + 1) : i + 1;
      const i2 = index ? index.getX(i + 2) : i + 2;
      a.fromBufferAttribute(p, i0).applyMatrix4(mat4);
      b.fromBufferAttribute(p, i1).applyMatrix4(mat4);
      c.fromBufferAttribute(p, i2).applyMatrix4(mat4);
      tri([a.x, a.y, a.z], [b.x, b.y, b.z], [c.x, c.y, c.z]);
    }
  }

  function build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setIndex(idx);
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }

  return { tri, quad, quadAtas, kotak, tabung, tempel, build };
}

// ---------- Potongan Jalan (ribbon dengan miter) ----------
function jalur(p, titik, lebar, y) {
  const j = lebar / 2;
  const n = titik.length;
  if (n < 2) return;
  const tepi = [];
  for (let i = 0; i < n; i += 1) {
    const sebelum = titik[Math.max(0, i - 1)];
    const sesudah = titik[Math.min(n - 1, i + 1)];
    let dx = sesudah[0] - sebelum[0];
    let dz = sesudah[1] - sebelum[1];
    let nx = -dz;
    let nz = dx;
    const ln = Math.hypot(nx, nz) || 1;
    nx /= ln; nz /= ln;
    let skala = 1;
    if (i > 0 && i < n - 1) {
      const p0 = titik[i - 1];
      const p1 = titik[i];
      const p2 = titik[i + 1];
      const d1x = p1[0] - p0[0]; const d1z = p1[1] - p0[1];
      const l1 = Math.hypot(d1x, d1z) || 1;
      const d2x = p2[0] - p1[0]; const d2z = p2[1] - p1[1];
      const l2 = Math.hypot(d2x, d2z) || 1;
      const n1x = -d1z / l1; const n1z = d1x / l1;
      const n2x = -d2z / l2; const n2z = d2x / l2;
      let mx = n1x + n2x;
      let mz = n1z + n2z;
      const ml = Math.hypot(mx, mz) || 1;
      mx /= ml; mz /= ml;
      const cos = mx * n1x + mz * n1z;
      if (cos > 0.35) {
        nx = mx; nz = mz; skala = 1 / cos;
      }
    }
    const q = titik[i];
    tepi.push([
      [q[0] + nx * j * skala, q[1] + nz * j * skala],
      [q[0] - nx * j * skala, q[1] - nz * j * skala],
    ]);
  }
  for (let i = 0; i < n - 1; i += 1) {
    const a = tepi[i][0];
    const b = tepi[i + 1][0];
    const c = tepi[i + 1][1];
    const d = tepi[i][1];
    p.quadAtas([a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]], [d[0], y, d[1]]);
  }
}

function peron(p, cx, cz, r, sisi = 8, y = 0.048) {
  const pusat = [cx, y, cz];
  for (let i = 0; i < sisi; i += 1) {
    const a0 = (i / sisi) * TAU;
    const a1 = ((i + 1) / sisi) * TAU;
    p.tri(
      pusat,
      [cx + Math.cos(a0) * r, y, cz + Math.sin(a0) * r],
      [cx + Math.cos(a1) * r, y, cz + Math.sin(a1) * r],
      [0, 1, 0],
    );
  }
}

// ---------- Bangunan ----------
function gudangPakan(pBeton, pDinding, pAtap, pBukaan) {
  const { x, z, sx, sz } = GUDANG;
  pBeton.kotak(x, 0.09, z, sx + 0.6, 0.18, sz + 0.6);
  pDinding.kotak(x, 1.43, z, sx, 2.5, sz);

  const yEave = 2.68;
  const yRidge = 3.22;
  const hx = sx / 2 + 0.15;
  const hz = sz / 2 + 0.3;
  pAtap.quad([x - hx, yEave, z + hz], [x + hx, yEave, z + hz], [x + hx, yRidge, z], [x - hx, yRidge, z]);
  pAtap.quad([x - hx, yEave, z - hz], [x - hx, yRidge, z], [x + hx, yRidge, z], [x + hx, yEave, z - hz]);
  pAtap.tri([x + sx / 2, yEave, z + sz / 2], [x + sx / 2, yEave, z - sz / 2], [x + sx / 2, yRidge, z]);
  pAtap.tri([x - sx / 2, yEave, z - sz / 2], [x - sx / 2, yEave, z + sz / 2], [x - sx / 2, yRidge, z]);
  pAtap.kotak(x, yRidge + 0.05, z, sx + 0.3, 0.1, 0.24);

  // pintu rol + pintu orang di fasad +X (menghadap cincin jalan)
  pBukaan.kotak(x + sx / 2 + 0.05, 1.28, z - 0.5, 0.08, 2.2, 1.9);
  pBukaan.kotak(x + sx / 2 + 0.05, 1.12, z + 1.3, 0.08, 1.95, 0.95);
  // jendela fasad +Z
  pBukaan.kotak(x - 1.3, 1.9, z + sz / 2 + 0.04, 1.1, 0.75, 0.08);
  pBukaan.kotak(x + 1.3, 1.9, z + sz / 2 + 0.04, 1.1, 0.75, 0.08);
}

function posOperator(pBeton, pDinding, pAtap, pBukaan, pLogam) {
  const { x, z, sx, sz } = POS;
  pBeton.kotak(x, 0.08, z, sx + 0.4, 0.16, sz + 0.4);
  pDinding.kotak(x, 1.31, z, sx, 2.3, sz);
  pAtap.kotak(x, 2.53, z, sx + 0.5, 0.14, sz + 0.5);
  pAtap.kotak(x, 2.66, z, sx + 0.2, 0.12, sz + 0.2);

  pBukaan.kotak(x - sx / 2 - 0.05, 1.18, z, 0.08, 2.05, 0.95);
  pBukaan.kotak(x + 0.4, 1.75, z + sz / 2 + 0.04, 1.1, 0.75, 0.08);
  pBukaan.kotak(x + sx / 2 + 0.05, 1.75, z - 0.8, 0.08, 0.7, 0.95);
  pAtap.kotak(x - sx / 2 - 0.35, 2.35, z, 0.7, 0.08, 1.3); // kanopi pintu

  pLogam.kotak(x + 0.9, 2.85, z + 0.6, 0.7, 0.5, 0.55); // unit AC atap
}

function panelUtilitas(pBeton, pLogam, pBukaan) {
  const { x, z } = PANEL;
  pBeton.kotak(x, 0.11, z, 1.2, 0.22, 0.75);
  pLogam.kotak(x, 0.78, z, 0.95, 1.05, 0.36);
  pLogam.kotak(x, 1.55, z, 0.42, 0.5, 0.3);
  for (let i = 0; i < 3; i += 1) {
    pBukaan.kotak(x, 0.55 + i * 0.17, z + 0.19, 0.62, 0.06, 0.03);
  }
  // dua pipa konduit ke tanah
  pLogam.tabung([{ x: x - 0.42, y: 0, z: z + 0.28, r: 0.045 }, { x: x - 0.42, y: 1.25, z: z + 0.28, r: 0.045 }], 6, true);
  pLogam.tabung([{ x: x + 0.44, y: 0, z: z + 0.24, r: 0.04 }, { x: x + 0.44, y: 1.1, z: z + 0.24, r: 0.04 }], 6, true);
}

// ---------- Pagar, Gerbang, Papan Nama ----------
function susunTiangPagar() {
  const hasil = [];
  const jumlah = 50;
  for (let i = 0; i < jumlah; i += 1) {
    const a = (i / jumlah) * TAU;
    const x = Math.cos(a) * PAGAR_R;
    const z = Math.sin(a) * PAGAR_R;
    if (z > 16.4 && Math.abs(x) < 3.9) continue; // bukaan gerbang
    hasil.push({ x, y: 0, z, rot: a });
  }
  return hasil;
}

function geometriTiangPagar() {
  const p = Pembangun();
  p.tabung([{ x: 0, y: 0, z: 0, r: 0.115 }, { x: 0, y: 1.15, z: 0, r: 0.10 }, { x: 0, y: 2.10, z: 0, r: 0.088 }], 6, true);
  return p.build();
}

function geometriKawatPagar() {
  const titik = [];
  const tinggi = [0.58, 1.06, 1.58];
  const seg = 96;
  for (let r = 0; r < tinggi.length; r += 1) {
    const y = tinggi[r];
    for (let i = 0; i < seg; i += 1) {
      const a0 = (i / seg) * TAU;
      const a1 = ((i + 1) / seg) * TAU;
      const x0 = Math.cos(a0) * PAGAR_R;
      const z0 = Math.sin(a0) * PAGAR_R;
      const x1 = Math.cos(a1) * PAGAR_R;
      const z1 = Math.sin(a1) * PAGAR_R;
      if (z0 > 16.4 && z1 > 16.4 && Math.abs(x0) < 3.9 && Math.abs(x1) < 3.9) continue;
      titik.push(x0, y, z0, x1, y, z1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(titik, 3));
  g.computeBoundingSphere();
  return g;
}

function quadXY(p, x0, y0, x1, y1, z, hadap) {
  if (hadap > 0) {
    p.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]);
  } else {
    p.quad([x1, y0, z], [x0, y0, z], [x0, y1, z], [x1, y1, z]);
  }
}

function tulisTeks(p, teks, cx, cy, piksel, z, hadap) {
  const total = teks.length * 6 - 1;
  const xAwal = -(total * piksel) / 2;
  for (let i = 0; i < teks.length; i += 1) {
    const glif = GLIF[teks[i]];
    if (!glif) continue;
    for (let r = 0; r < 7; r += 1) {
      const baris = glif[r];
      for (let c = 0; c < 5; c += 1) {
        if (baris[c] !== '1') continue;
        const xa = cx + hadap * (xAwal + (i * 6 + c) * piksel);
        const xb = xa + hadap * piksel;
        const ya = cy + (3.5 - r) * piksel;
        const yb = ya - piksel;
        quadXY(
          p,
          Math.min(xa, xb), Math.min(ya, yb),
          Math.max(xa, xb), Math.max(ya, yb),
          z, hadap,
        );
      }
    }
  }
}

function daunGerbang(p, px, pz, ry) {
  const co = Math.cos(ry);
  const si = Math.sin(ry);
  const tr = (ox, oz) => [px + ox * co + oz * si, pz - ox * si + oz * co];
  const rel = (oy) => {
    const t = tr(0.85, 0);
    p.kotak(t[0], oy, t[1], 1.75, 0.07, 0.06, ry);
  };
  rel(1.42);
  rel(0.34);
  for (let i = 0; i < 5; i += 1) {
    const t = tr(0.18 + i * 0.34, 0);
    p.kotak(t[0], 0.88, t[1], 0.05, 1.14, 0.05, ry);
  }
  const engsel = tr(0, 0);
  p.kotak(engsel[0], 0.9, engsel[1], 0.09, 1.28, 0.09, ry);
}

function gerbang(pBeton, pLogam, pPapan, pTeks) {
  const gz = GERBANG_Z;
  // tiang
  pBeton.kotak(-3.4, 1.7, gz, 0.58, 3.4, 0.58);
  pBeton.kotak(3.4, 1.7, gz, 0.58, 3.4, 0.58);
  pBeton.kotak(-3.4, 3.47, gz, 0.78, 0.14, 0.78);
  pBeton.kotak(3.4, 3.47, gz, 0.78, 0.14, 0.78);
  // balok atas + penyangga papan
  pLogam.kotak(0, 3.3, gz, 7.2, 0.26, 0.3);
  pLogam.kotak(-1.85, 3.45, gz + 0.07, 0.1, 0.5, 0.14);
  pLogam.kotak(1.85, 3.45, gz + 0.07, 0.1, 0.5, 0.14);

  const zPapan = gz + 0.14;
  pPapan.kotak(0, 4.08, zPapan, 5.2, 1.16, 0.16);
  tulisTeks(pTeks, 'NusaPond', 0, 4.08, 0.088, zPapan + 0.095, 1);
  tulisTeks(pTeks, 'NusaPond', 0, 4.08, 0.088, zPapan - 0.095, -1);

  // dua daun gerbang terbuka ke dalam
  daunGerbang(pLogam, -3.05, gz, 1.05);
  daunGerbang(pLogam, 3.05, gz, Math.PI - 1.05);
}

// ---------- Vegetasi Tropis ----------
function geometriBatangPalem() {
  const p = Pembangun();
  const cincin = [];
  for (let i = 0; i <= 6; i += 1) {
    const t = i / 6;
    cincin.push({ x: 1.15 * t * t, y: 5.0 * t, z: 0, r: 0.21 - 0.085 * t });
  }
  p.tabung(cincin, 6, true);
  return p.build();
}

function geometriTajukPalem() {
  const p = Pembangun();
  const bx = 1.15;
  const by = 5.0;
  const jari = [0, 0.8, 1.55, 2.1, 2.45];
  const naik = [0.0, 0.42, 0.3, -0.2, -0.98];
  const lebar = [0.09, 0.26, 0.3, 0.19, 0.02];
  for (let f = 0; f < 7; f += 1) {
    const a = (f / 7) * TAU + 0.22 * Math.sin(f * 2.1);
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    const sx = -dz;
    const sz = dx;
    for (let i = 0; i < 4; i += 1) {
      const r0 = jari[i]; const r1 = jari[i + 1];
      const y0 = naik[i]; const y1 = naik[i + 1];
      const w0 = lebar[i]; const w1 = lebar[i + 1];
      const a0 = [bx + dx * r0 + sx * w0, by + y0, dz * r0 + sz * w0];
      const b0 = [bx + dx * r0 - sx * w0, by + y0, dz * r0 - sz * w0];
      const a1 = [bx + dx * r1 + sx * w1, by + y1, dz * r1 + sz * w1];
      const b1 = [bx + dx * r1 - sx * w1, by + y1, dz * r1 - sz * w1];
      p.quad(a0, a1, b1, b0);
    }
  }
  // tajuk muda di pucuk
  p.tabung([
    { x: bx, y: by + 0.05, z: 0, r: 0.05 },
    { x: bx, y: by + 0.75, z: 0, r: 0.16 },
    { x: bx, y: by + 1.0, z: 0, r: 0.02 },
  ], 5, true);
  return p.build();
}

function geometriSemak() {
  const p = Pembangun();
  const iko = new THREE.IcosahedronGeometry(1, 0);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const skala = new THREE.Vector3();
  const tempelBola = (x, y, z, sx, sy, sz, ry) => {
    pos.set(x, y, z);
    q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry);
    skala.set(sx, sy, sz);
    m.compose(pos, q, skala);
    p.tempel(iko, m);
  };
  tempelBola(0, 0.34, 0, 0.62, 0.5, 0.62, 0);
  tempelBola(0.42, 0.24, 0.12, 0.44, 0.34, 0.44, 0.9);
  tempelBola(-0.32, 0.22, -0.2, 0.4, 0.32, 0.4, 1.7);
  iko.dispose();
  return p.build();
}

function geometriRumput() {
  const p = Pembangun();
  const bilah = 7;
  for (let i = 0; i < bilah; i += 1) {
    const a = (i / bilah) * TAU + 0.4 * Math.sin(i * 3.7);
    const dx = Math.cos(a);
    const dz = Math.sin(a);
    const sx = -dz;
    const sz = dx;
    const tinggi = 0.72 + 0.34 * ((i * 7) % 5) / 4;
    const condong = 0.26 + 0.16 * ((i * 3) % 4) / 3;
    const lebar = 0.075;
    const x0 = dx * 0.08;
    const z0 = dz * 0.08;
    const x1 = dx * (0.08 + condong * 0.5);
    const z1 = dz * (0.08 + condong * 0.5);
    const x2 = dx * (0.08 + condong + 0.1);
    const z2 = dz * (0.08 + condong + 0.1);
    const y1 = tinggi * 0.58;
    const y2 = tinggi;
    const P = (x, y, z) => [x + sx * lebar, y, z + sz * lebar];
    const N = (x, y, z) => [x - sx * lebar, y, z - sz * lebar];
    const a0 = P(x0, 0, z0);
    const b0 = N(x0, 0, z0);
    const a1 = P(x1, y1, z1);
    const b1 = N(x1, y1, z1);
    const a2 = P(x2, y2, z2);
    const b2 = N(x2, y2, z2);
    p.quad(a0, a1, b1, b0);
    p.tri(a1, a2, b1);
    p.tri(a2, b2, b1);
  }
  return p.build();
}

// ---------- Penempatan Vegetasi (deterministik, sadar-zona) ----------
function mulberry32(seed) {
  let a = seed >>> 0;
  return function acak() {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function jarakSegmen(px, pz, ax, az, bx, bz) {
  const dx = bx - ax;
  const dz = bz - az;
  const l2 = dx * dx + dz * dz || 1;
  let t = ((px - ax) * dx + (pz - az) * dz) / l2;
  if (t < 0) t = 0;
  if (t > 1) t = 1;
  return Math.hypot(px - (ax + dx * t), pz - (az + dz * t));
}

const ZONA_TERLARANG = [
  [LIMBAH[0], LIMBAH[1], 4.4],
  [GATEWAY[0], GATEWAY[1], 2.9],
  [PANEL.x, PANEL.z, 1.5],
  [0, GERBANG_Z, 5.0],
  ...PERON.map(([x, z, r]) => [x, z, r + 0.4]),
];

function bebas(x, z, margin) {
  const r = Math.hypot(x, z);
  // jangan sampai vegetasi tumbuh di pasir/laut (sisi laut garis pantai)
  if (x + z < PANTAI.garis + PANTAI.selebar + 1.5) return false;
  // bersihkan ruang di depan kamera overview (19.5, 22) agar tidak menghalangi
  if (Math.hypot(x - 19.5, z - 22) < 15) return false;
  for (let i = 0; i < KOLAM.length; i += 1) {
    if (Math.hypot(x - KOLAM[i][0], z - KOLAM[i][1]) < ZONA_KOLAM + 0.55 + margin) return false;
  }
  for (let i = 0; i < DAFTAR_JALUR.length; i += 1) {
    const j = DAFTAR_JALUR[i];
    const t = j.titik;
    for (let k = 0; k < t.length - 1; k += 1) {
      if (jarakSegmen(x, z, t[k][0], t[k][1], t[k + 1][0], t[k + 1][1]) < j.lebar / 2 + margin) return false;
    }
  }
  for (let i = 0; i < ZONA_TERLARANG.length; i += 1) {
    const zona = ZONA_TERLARANG[i];
    if (Math.hypot(x - zona[0], z - zona[1]) < zona[2] + margin * 0.5) return false;
  }
  if (Math.abs(x - GUDANG.x) < GUDANG.sx / 2 + 1.3 && Math.abs(z - GUDANG.z) < GUDANG.sz / 2 + 1.3) return false;
  if (Math.abs(x - POS.x) < POS.sx / 2 + 1.0 && Math.abs(z - POS.z) < POS.sz / 2 + 1.0) return false;
  if (Math.abs(r - PAGAR_R) < 1.35) return false;
  return true;
}

/**
 * Menyusun matriks instance vegetasi. Deterministik (seeded) dan mengikuti
 * `faktor` 0..1; tiap jenis dijamin minimal 8 instance.
 * @returns {{ palem: Array, semak: Array, rumput: Array }}
 */
export function susunVegetasi(faktor = 1) {
  const f = Math.max(0, Math.min(1, Number.isFinite(faktor) ? faktor : 1));
  const rng = mulberry32(20261212);
  const palem = [];
  const semak = [];
  const rumput = [];
  const jatahPalem = Math.max(8, Math.round(40 * f));
  const jatahSemak = Math.max(8, Math.round(28 * f));
  const jatahRumput = Math.max(8, Math.round(60 * f));

  const catat = (daftar, x, z, rot, s, sy, nada, jarak) => {
    for (let i = 0; i < daftar.length; i += 1) {
      const d = daftar[i];
      if (Math.hypot(d.x - x, d.z - z) < jarak) return false;
    }
    daftar.push({ x, y: 0, z, rot, s, sy, nada });
    return true;
  };

  // ---- Palem kelapa ----
  let coba = 0;
  while (palem.length < jatahPalem && coba < 9000) {
    coba += 1;
    const luar = rng() < 0.55;
    let a;
    let r;
    if (luar) {
      a = Math.PI * 0.62 + rng() * Math.PI * 1.5; // condong ke sektor -Z
      r = 26.5 + rng() * 18.5;
    } else {
      a = rng() * TAU;
      r = 5.4 + rng() * 16.9;
    }
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (!bebas(x, z, 1.1)) continue;
    catat(palem, x, z, rng() * TAU, 0.82 + rng() * 0.36, null, 0.9 + rng() * 0.18, 3.2);
  }

  // ---- Semak ----
  coba = 0;
  while (semak.length < jatahSemak && coba < 9000) {
    coba += 1;
    const luar = rng() < 0.18;
    const a = rng() * TAU;
    const r = luar ? 26 + rng() * 14 : 6.6 + rng() * 15.6;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (!bebas(x, z, 0.8)) continue;
    if (!catat(semak, x, z, rng() * TAU, 0.75 + rng() * 0.45, 0.75 + rng() * 0.4, 0.88 + rng() * 0.22, 1.5)) continue;
  }

  // ---- Rumput tinggi ----
  coba = 0;
  while (rumput.length < jatahRumput && coba < 12000) {
    coba += 1;
    const luar = rng() < 0.1;
    const a = rng() * TAU;
    const r = luar ? 26 + rng() * 10 : 6.2 + rng() * 16.2;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    if (!bebas(x, z, 0.3)) continue;
    if (!catat(rumput, x, z, rng() * TAU, 0.8 + rng() * 0.5, null, 0.9 + rng() * 0.2, 0.6)) continue;
  }

  return { palem, semak, rumput };
}

// ---------- Pesisir ----------
// Garis pantai diagonal x + z = -62: sejajar bidang pandang kamera overview
// (kamera menghadap sudut -X/-Z), sehingga laut terbaca sebagai latar.
const PANTAI = {
  c: [-13, -13],
  u: [Math.SQRT1_2, -Math.SQRT1_2],  // sepanjang garis pantai
  m: [-Math.SQRT1_2, -Math.SQRT1_2], // menuju laut
  selebar: 9,
  panjang: 620,
  kedalaman: 900,
  garis: -26,
};

function titikPantai(t, s) {
  return [
    PANTAI.c[0] + PANTAI.u[0] * t + PANTAI.m[0] * s,
    PANTAI.c[1] + PANTAI.u[1] * t + PANTAI.m[1] * s,
  ];
}

function gundukan(p, cx, cz, r, h, sisi, benih) {
  const acak = (i, k) => {
    const s = Math.sin(i * 12.9898 + k * 78.233 + benih) * 43758.5453;
    return s - Math.floor(s);
  };
  const cincin = (ry, rr) => {
    const arr = [];
    for (let i = 0; i < sisi; i += 1) {
      const a = (i / sisi) * TAU;
      const j = 0.8 + 0.42 * acak(i, benih);
      arr.push([cx + Math.cos(a) * rr * j, ry, cz + Math.sin(a) * rr * j]);
    }
    return arr;
  };
  const r0 = cincin(0, r);
  const r1 = cincin(h * 0.55, r * 0.56);
  const r2 = cincin(h * 0.9, r * 0.2);
  for (let i = 0; i < sisi; i += 1) {
    const j = (i + 1) % sisi;
    p.quad(r0[i], r1[i], r1[j], r0[j]);
    p.quad(r1[i], r2[i], r2[j], r1[j]);
  }
  const puncak = [cx + (acak(7, benih) - 0.5) * r * 0.24, h, cz + (acak(9, benih) - 0.5) * r * 0.24];
  for (let i = 0; i < sisi; i += 1) {
    const j = (i + 1) % sisi;
    p.tri(r2[i], puncak, r2[j]);
  }
}

function pesisir(pasir, laut, horizon, bukitDekat, bukitJauh) {
  const L = PANTAI.panjang;
  const S = PANTAI.selebar;
  const D = PANTAI.kedalaman;

  // pantai pasir (miring naik ke garis air)
  const p1 = titikPantai(-L, -S);
  const p2 = titikPantai(L, -S);
  const p3 = titikPantai(L, 0);
  const p4 = titikPantai(-L, 0);
  pasir.quadAtas([p1[0], 0.010, p1[1]], [p2[0], 0.010, p2[1]], [p3[0], 0.05, p3[1]], [p4[0], 0.05, p4[1]]);

  // laut
  const q3 = titikPantai(L, D);
  const q4 = titikPantai(-L, D);
  laut.quadAtas([p4[0], 0.075, p4[1]], [p3[0], 0.075, p3[1]], [q3[0], 0.075, q3[1]], [q4[0], 0.075, q4[1]]);

  // garis gelap di kaki laut (tepi air) + garis horizon jauh
  const g1 = titikPantai(0, 0.7);
  horizon.kotak(g1[0], 0.09, g1[1], 1290, 0.38, 1.2, Math.PI / 4);
  const g2 = titikPantai(0, D - 6);
  horizon.kotak(g2[0], 6, g2[1], 2500, 14, 8, Math.PI / 4);

  // gundukan bukit: dua pulau dekat + tiga rangkaian jauh
  const b1 = titikPantai(-330, 360);
  gundukan(bukitDekat, b1[0], b1[1], 150, 26, 7, 3);
  const b2 = titikPantai(300, 415);
  gundukan(bukitDekat, b2[0], b2[1], 128, 20, 7, 7);
  const b3 = titikPantai(-170, 960);
  gundukan(bukitJauh, b3[0], b3[1], 300, 58, 7, 11);
  const b4 = titikPantai(140, 1000);
  gundukan(bukitJauh, b4[0], b4[1], 340, 70, 8, 13);
  const b5 = titikPantai(430, 955);
  gundukan(bukitJauh, b5[0], b5[1], 240, 44, 7, 17);
}

// ---------- Perakitan Geometri ----------
/**
 * Membangun seluruh buffer geometri lingkungan (statis, bisa dipakai ulang).
 * @returns {Object} peta nama → BufferGeometry + matriks tiang pagar.
 */
export function buatGeometriLingkungan() {
  const jalan = Pembangun();
  const apron = Pembangun();
  const dinding = Pembangun();
  const atap = Pembangun();
  const bukaan = Pembangun();
  const logam = Pembangun();
  const papan = Pembangun();
  const teks = Pembangun();
  const pasir = Pembangun();
  const tanahLuar = Pembangun();
  const laut = Pembangun();
  const horizon = Pembangun();
  const bukitDekat = Pembangun();
  const bukitJauh = Pembangun();

  for (let i = 0; i < DAFTAR_JALUR.length; i += 1) {
    const j = DAFTAR_JALUR[i];
    jalur(jalan, j.titik, j.lebar, 0.030);
  }
  for (let i = 0; i < PERON.length; i += 1) {
    peron(apron, PERON[i][0], PERON[i][1], PERON[i][2]);
  }

  gudangPakan(apron, dinding, atap, bukaan);
  posOperator(apron, dinding, atap, bukaan, logam);
  panelUtilitas(apron, logam, bukaan);
  gerbang(apron, logam, papan, teks);

  // hamparan tanah luar (240×240 milik Adegan tetap di atasnya)
  tanahLuar.quadAtas([-260, -0.02, -260], [260, -0.02, -260], [260, -0.02, 260], [-260, -0.02, 260]);
  pesisir(pasir, laut, horizon, bukitDekat, bukitJauh);

  return {
    jalan: jalan.build(),
    apron: apron.build(),
    dinding: dinding.build(),
    atap: atap.build(),
    bukaan: bukaan.build(),
    logam: logam.build(),
    papan: papan.build(),
    teks: teks.build(),
    pasir: pasir.build(),
    tanahLuar: tanahLuar.build(),
    laut: laut.build(),
    horizon: horizon.build(),
    bukitDekat: bukitDekat.build(),
    bukitJauh: bukitJauh.build(),
    tiang: geometriTiangPagar(),
    kawat: geometriKawatPagar(),
    batang: geometriBatangPalem(),
    tajuk: geometriTajukPalem(),
    semak: geometriSemak(),
    rumput: geometriRumput(),
    posisiTiang: susunTiangPagar(),
  };
}

// ---------- Material ----------
function buatMaterial() {
  return {
    jalan: new THREE.MeshStandardMaterial({ color: '#A6A294', roughness: 0.98, metalness: 0.02, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }),
    apron: new THREE.MeshStandardMaterial({ color: '#BDB8A7', roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }),
    dinding: new THREE.MeshStandardMaterial({ color: '#EDE6D2', roughness: 0.86 }),
    atap: new THREE.MeshStandardMaterial({ color: '#8A5A44', roughness: 0.82 }),
    bukaan: new THREE.MeshStandardMaterial({ color: '#394743', roughness: 0.6, metalness: 0.25 }),
    logam: new THREE.MeshStandardMaterial({ color: '#7C8B8E', roughness: 0.55, metalness: 0.45 }),
    papan: new THREE.MeshStandardMaterial({ color: '#1F4C42', roughness: 0.72 }),
    teks: new THREE.MeshBasicMaterial({ color: '#F6F1DF', toneMapped: false }),
    pasir: new THREE.MeshStandardMaterial({ color: '#D8C9A2', roughness: 1 }),
    tanahLuar: new THREE.MeshStandardMaterial({ color: '#6D8B47', roughness: 1, polygonOffset: true, polygonOffsetFactor: 2, polygonOffsetUnits: 4 }),
    laut: new THREE.MeshStandardMaterial({
      color: '#2F6F7E', roughness: 0.42, metalness: 0.12, fog: false,
    }),
    horizon: new THREE.MeshBasicMaterial({ color: '#1B3A44', fog: false, toneMapped: false }),
    bukitDekat: new THREE.MeshStandardMaterial({
      color: '#5F7D6C', roughness: 1, flatShading: true, fog: false, side: THREE.DoubleSide,
    }),
    bukitJauh: new THREE.MeshStandardMaterial({
      color: '#7E9A94', roughness: 1, flatShading: true, fog: false, side: THREE.DoubleSide,
    }),
    tiang: new THREE.MeshStandardMaterial({ color: '#8A9691', roughness: 0.62, metalness: 0.5 }),
    kawat: new THREE.LineBasicMaterial({
      color: '#6F7C76', transparent: true, opacity: 0.75, fog: true,
    }),
    batang: new THREE.MeshStandardMaterial({
      color: '#8B7355', roughness: 0.95, side: THREE.DoubleSide,
    }),
    tajuk: new THREE.MeshStandardMaterial({
      color: '#3E7B3E', roughness: 0.85, side: THREE.DoubleSide,
    }),
    semak: new THREE.MeshStandardMaterial({ color: '#4C7C3E', roughness: 0.9, flatShading: true }),
    rumput: new THREE.MeshStandardMaterial({
      color: '#6E9A4A', roughness: 0.95, side: THREE.DoubleSide,
    }),
  };
}

// ---------- Instanced Mesh ----------
function Instansi({ nama, geometri, material, data }) {
  const ref = useRef(null);
  useLayoutEffect(() => {
    const m = ref.current;
    if (!m || !data) return;
    const obj = new THREE.Object3D();
    const warna = new THREE.Color();
    for (let i = 0; i < data.length; i += 1) {
      const t = data[i];
      obj.position.set(t.x, t.y || 0, t.z);
      obj.rotation.set(0, t.rot || 0, 0);
      const sx = t.s ?? 1;
      const sy = t.sy ?? sx;
      obj.scale.set(sx, sy, sx);
      obj.updateMatrix();
      m.setMatrixAt(i, obj.matrix);
      if (t.nada !== undefined) {
        warna.setScalar(t.nada);
        m.setColorAt(i, warna);
      }
    }
    m.count = data.length;
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
    if (m.computeBoundingSphere) m.computeBoundingSphere();
  }, [data]);

  return (
    <instancedMesh
      ref={ref}
      name={nama}
      args={[geometri, material, Math.max(1, data ? data.length : 1)]}
      frustumCulled={false}
    />
  );
}

// ---------- Komponen Utama ----------
export default function Lingkungan({ kualitas = { vegetasi: 1 } }) {
  const mentah = Number(kualitas?.vegetasi);
  const faktor = Number.isFinite(mentah) ? Math.max(0, Math.min(1, mentah)) : 1;
  const geo = useMemo(() => buatGeometriLingkungan(), []);
  const mat = useMemo(() => buatMaterial(), []);
  const veg = useMemo(() => susunVegetasi(faktor), [faktor]);

  useEffect(() => () => {
    Object.keys(geo).forEach((k) => {
      const v = geo[k];
      if (v && v.isBufferGeometry) v.dispose();
    });
    Object.keys(mat).forEach((k) => {
      const m = mat[k];
      if (m && m.dispose) m.dispose();
    });
  }, [geo, mat]);

  return (
    <group name="lingkungan">
      <mesh name="jalan-inspeksi" geometry={geo.jalan} material={mat.jalan} />
      <mesh name="peron-beton" geometry={geo.apron} material={mat.apron} />
      <mesh name="dinding-bangunan" geometry={geo.dinding} material={mat.dinding} />
      <mesh name="atap-bangunan" geometry={geo.atap} material={mat.atap} />
      <mesh name="bukaan-bangunan" geometry={geo.bukaan} material={mat.bukaan} />
      <mesh name="logam-utilitas" geometry={geo.logam} material={mat.logam} />
      <mesh name="papan-nama" geometry={geo.papan} material={mat.papan} />
      <mesh name="teks-nusapond" geometry={geo.teks} material={mat.teks} />
      <mesh name="pantai-pasir" geometry={geo.pasir} material={mat.pasir} />
      <mesh name="tanah-luar" geometry={geo.tanahLuar} material={mat.tanahLuar} />
      <mesh name="laut" geometry={geo.laut} material={mat.laut} />
      <mesh name="garis-horizon" geometry={geo.horizon} material={mat.horizon} />
      <mesh name="bukit-dekat" geometry={geo.bukitDekat} material={mat.bukitDekat} />
      <mesh name="bukit-jauh" geometry={geo.bukitJauh} material={mat.bukitJauh} />

      <lineSegments name="kawat-pagar" geometry={geo.kawat} material={mat.kawat} />
      <Instansi nama="tiang-pagar" geometri={geo.tiang} material={mat.tiang} data={geo.posisiTiang} />
      <Instansi nama="palem-batang" geometri={geo.batang} material={mat.batang} data={veg.palem} />
      <Instansi nama="palem-tajuk" geometri={geo.tajuk} material={mat.tajuk} data={veg.palem} />
      <Instansi nama="semak" geometri={geo.semak} material={mat.semak} data={veg.semak} />
      <Instansi nama="rumput" geometri={geo.rumput} material={mat.rumput} data={veg.rumput} />
    </group>
  );
}
