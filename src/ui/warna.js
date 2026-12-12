// =============================================================
// warna.js — Cermin token warna tokens.css dalam bentuk JS.
// Dipakai di tempat yang tidak bisa membaca variabel CSS:
// atribut SVG recharts, material three.js, kanvas, dll.
// JAGA AGAR SAMA dengan src/styles/tokens.css bila salah satu diubah.
// =============================================================
import { PALET } from '../config/brand.js';
import { INFO_STATE } from '../sim/konstanta.js';

export { PALET };

/** Ramp tint/shade (OKLCH, hue dipertahankan) — sama dengan --<warna>-<langkah>. */
export const RAMP = {
  hijau: { 50: '#F3FAE9', 100: '#E8F4D6', 200: '#D3E7B4', 300: '#B8D388', 500: PALET.hijau, 600: '#718F2D', 700: '#5D771D', 800: '#495F12', 900: '#374711' },
  biru: { 50: '#F0F8FF', 100: '#E2F1FF', 200: '#C4E2FE', 300: '#97CDFF', 500: PALET.biru, 600: '#0B5F99', 700: '#004A7A', 800: '#013458', 900: '#012038' },
  teal: { 50: '#EAFBFC', 100: '#D7F5F7', 200: '#B5E9ED', 300: '#87D7DD', 500: PALET.teal, 600: '#137F86', 700: '#0A676D', 800: '#064F53', 900: '#01383B' },
  toska: { 50: '#E9FBFB', 100: '#D6F6F7', 200: '#B2EAEC', 300: '#83D8DC', 500: PALET.toska, 600: '#0B7D81', 700: '#026569', 800: '#014D50', 900: '#023638' },
};

/** Netral (abu kehijauan) — permukaan, garis, tinta teks. */
export const NETRAL = {
  latar: '#F3F7F2',
  latar2: '#E9F0E8',
  kartu: '#FFFFFF',
  kartu2: '#F8FBF7',
  kartu3: '#F0F5EF',
  garisLembut: '#E6EDE5',
  garis: '#DCE6DB',
  garisKuat: '#C5D3C4',
  ink: '#132A22',
  ink2: '#3F544B',
  ink3: '#5F7268',
  inkPudar: '#8A9A92',
};

/** Permukaan gelap "air dalam" (sidebar, layar gateway, adegan malam). */
export const MALAM = {
  900: '#061B1F',
  800: '#0A272C',
  700: '#0F3238',
  600: '#163F46',
  ink: '#E7F1EE',
  ink2: '#A9C0B9',
  ink3: '#7E968F',
  aksen: '#A8C66A',
};

/**
 * Warna status PRD §7 — HANYA untuk lencana/LED/indikator, selalu disertai teks/ikon.
 * solid = titik/LED/garis · ink = teks di atas bg · bg = latar lembut · garis = border
 */
export const STATUS = {
  normal: { solid: '#87A646', ink: '#4A6114', bg: '#F1F7E6', garis: '#CFE2AE' },
  aerasi: { solid: '#E9A10C', ink: '#7D4F00', bg: '#FFF6DE', garis: '#F6D58A' },
  cleaning: { solid: '#D93D3D', ink: '#A21F1F', bg: '#FDEDEC', garis: '#F5B9B6' },
  ph: { solid: '#EB7A24', ink: '#9A440A', bg: '#FFF1E4', garis: '#F9C79C' },
  limbah: { solid: '#0E75BB', ink: '#0A5C94', bg: '#EAF4FC', garis: '#B5D7F1' },
  panen: { solid: '#7B5BD6', ink: '#5236A6', bg: '#F3EFFD', garis: '#D2C6F5' },
  keamanan: { solid: '#E0234E', ink: '#A50F33', bg: '#FDE9EE', garis: '#F6B3C3' },
  netral: { solid: '#8D9A95', ink: '#4F5D58', bg: '#EFF3F1', garis: '#D3DCD8' },
  teal: { solid: '#21979F', ink: '#0B666C', bg: '#E8F6F6', garis: '#B2E0E2' },
};

/** Alias nada umum → nada status (sama dengan komponen.css [data-nada]). */
export const ALIAS_NADA = {
  aman: 'normal', hijau: 'normal', sukses: 'normal',
  peringatan: 'aerasi',
  kritis: 'cleaning', bahaya: 'cleaning',
  oranye: 'ph',
  info: 'limbah', biru: 'limbah',
  ungu: 'panen',
  toska: 'teal',
};

/** Nada kanonik (normal|aerasi|cleaning|ph|limbah|panen|keamanan|netral|teal). */
export function nadaKanonik(nada) {
  if (!nada) return 'netral';
  if (STATUS[nada]) return nada;
  return ALIAS_NADA[nada] || 'netral';
}

/** {solid, ink, bg, garis} untuk sebuah nada / alias. */
export function warnaNada(nada) {
  return STATUS[nadaKanonik(nada)];
}

/** Nada untuk state FSM kolam / state unit limbah (dari INFO_STATE konstanta). */
export function nadaState(state) {
  return INFO_STATE[state]?.nada || 'netral';
}

/** Warna solid untuk state FSM — mis. air kolam di adegan 3D. */
export function warnaState(state) {
  return warnaNada(nadaState(state)).solid;
}

/**
 * Seri grafik kategorikal — urutan TETAP (tervalidasi validator dataviz:
 * CVD ΔE terdekat 8,9 · normal-vision 24,5 · semua ≥ 3:1 di putih).
 * Warna mengikuti ENTITAS (mis. "pH" selalu seri-1), bukan urutan tampil.
 */
export const WARNA_SERI = ['#0E75BB', '#E2692A', '#00969B', '#6A4CE2', '#718F2D', '#D2457F'];

/** Furnitur grafik: grid & sumbu satu langkah dari permukaan, teks memakai tinta. */
export const GRAFIK = {
  permukaan: '#FFFFFF',
  grid: '#E6EDE5',
  sumbu: '#C5D3C4',
  teks: NETRAL.ink3,
  tinta: NETRAL.ink,
  kursor: '#8A9A92',
};

/** Gradien merek (string CSS) untuk elemen yang distyle lewat JS. */
export const GRADIEN = {
  merek: 'linear-gradient(135deg, #0E75BB 0%, #0B7D81 100%)',
  hijau: 'linear-gradient(135deg, #87A646 0%, #21979F 100%)',
};
