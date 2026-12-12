// =============================================================
// Ikon.jsx — Set ikon SVG inline orisinal (garis 24×24, ujung bulat).
// Satu gaya konsisten: stroke currentColor 1,8 px, tanpa isi kecuali
// glif pemutar (play/pause/maju-cepat) dan titik kecil.
// Pemakaian: <Ikon nama="kolam" ukuran={18} />  (warna = color induk)
// Daftar nama: lihat DAFTAR_IKON di bawah.
// =============================================================

const P = ({ d, ...rest }) => <path d={d} {...rest} />;
const ISI = { fill: 'currentColor', stroke: 'none' };

/** Peta nama → isi SVG. Tambah ikon baru di sini (viewBox 0 0 24 24, padding ±2 px). */
const IKON = {
  // ---------- Navigasi tampilan ----------
  twin: (
    <>
      <P d="M12 2.8 20 7.4v9.2l-8 4.6-8-4.6V7.4z" />
      <P d="M4 7.4 12 12l8-4.6M12 12v9.2" />
      <circle cx="12" cy="12" r="1.1" {...ISI} />
    </>
  ),
  kolam: (
    <>
      <circle cx="12" cy="12" r="8.6" />
      <P d="M6.8 10.6c1.2.9 2.4.9 3.6 0s2.4-.9 3.6 0 2.4.9 3.4.3" />
      <P d="M7.8 14.4c1.1.8 2.2.8 3.3 0s2.2-.8 3.3 0" />
    </>
  ),
  ai: (
    <>
      <P d="M11 3.5 12.9 8.6 18 10.5l-5.1 1.9L11 17.5l-1.9-5.1L4 10.5l5.1-1.9z" />
      <P d="M18.2 15.2l.75 1.85 1.85.75-1.85.75-.75 1.85-.75-1.85-1.85-.75 1.85-.75z" />
    </>
  ),
  keamanan: (
    <>
      <P d="M12 3 19.5 6v5.6c0 4.6-3.2 8.3-7.5 9.4-4.3-1.1-7.5-4.8-7.5-9.4V6z" />
      <P d="m8.8 12.2 2.2 2.2 4.2-4.4" />
    </>
  ),
  limbah: (
    <>
      <P d="M3.8 4.2h14.4l-5.4 7.1v4.6l-3.6 2.2v-6.8z" />
      <P d="M18.6 14.6s-2 2.2-2 3.5a2 2 0 0 0 4 0c0-1.3-2-3.5-2-3.5z" />
    </>
  ),
  gateway: (
    <>
      <rect x="3.5" y="12.5" width="17" height="7.5" rx="2" />
      <P d="M7 12.5V9.2M17 12.5V9.2" />
      <P d="M9.6 6.9a3.4 3.4 0 0 1 4.8 0M7.6 4.9a6.3 6.3 0 0 1 8.8 0" />
      <circle cx="7.4" cy="16.3" r=".95" {...ISI} />
      <circle cx="10.4" cy="16.3" r=".95" {...ISI} />
      <P d="M13.8 16.3h3.2" />
    </>
  ),
  kalibrasi: (
    <>
      <P d="M4 7h8.5M16.5 7H20M4 17h3M11 17h9" />
      <circle cx="14.5" cy="7" r="2.1" />
      <circle cx="9" cy="17" r="2.1" />
      <P d="M4 12h3.5M12 12h8" />
      <circle cx="9.8" cy="12" r="1.2" {...ISI} />
    </>
  ),
  notifikasi: null, // alias ke lonceng (diisi di bawah)
  bisnis: (
    <>
      <rect x="3.5" y="7.5" width="17" height="12.5" rx="2" />
      <P d="M9 7.5V6a1.6 1.6 0 0 1 1.6-1.6h2.8A1.6 1.6 0 0 1 15 6v1.5" />
      <P d="M3.5 12.6c5.5 2.1 11.5 2.1 17 0" />
      <P d="M12 13.4v1.8" />
    </>
  ),

  // ---------- Cuaca ----------
  cuaca: (
    <>
      <P d="M8.2 3.8v1.1M3.6 8.4h1.1M4.9 5.1l.8.8M11.5 5.1l-.8.8" />
      <P d="M5.4 11.3a3.4 3.4 0 1 1 6-3.6" />
      <P d="M8.6 19.5h8.2a3.6 3.6 0 0 0 .5-7.2 4.8 4.8 0 0 0-9.1 1.3 3 3 0 0 0 .4 5.9z" />
    </>
  ),
  matahari: (
    <>
      <circle cx="12" cy="12" r="4" />
      <P d="M12 2.8v2M12 19.2v2M2.8 12h2M19.2 12h2M5.5 5.5l1.4 1.4M17.1 17.1l1.4 1.4M5.5 18.5l1.4-1.4M17.1 6.9l1.4-1.4" />
    </>
  ),
  bulan: <P d="M19.6 14.6A8 8 0 1 1 9.4 4.4a6.4 6.4 0 0 0 10.2 10.2z" />,
  awan: <P d="M7.2 18.8h10.2a4 4 0 0 0 .6-7.95 6 6 0 0 0-11.5 1.6A3.3 3.3 0 0 0 7.2 18.8z" />,
  hujan: (
    <>
      <P d="M7.2 14.6h10.2a4 4 0 0 0 .6-7.95 6 6 0 0 0-11.5 1.6 3.3 3.3 0 0 0 .7 6.35z" />
      <P d="m8.4 17.4-1 2.6M12.4 17.4l-1 2.6M16.4 17.4l-1 2.6" />
    </>
  ),
  petir: (
    <>
      <P d="M7.2 14.6h1.6M15.6 14.6h1.8a4 4 0 0 0 .6-7.95 6 6 0 0 0-11.5 1.6 3.3 3.3 0 0 0 .7 6.35" />
      <P d="m12.6 11.2-2.4 4.4h3.4l-2.2 4.6" />
    </>
  ),
  kilat: <P d="M13.2 2.8 5 13.4h6.2l-1 7.8 8.2-10.6h-6.1z" />,

  // ---------- Keamanan ----------
  perisai: <P d="M12 3 19.5 6v5.6c0 4.6-3.2 8.3-7.5 9.4-4.3-1.1-7.5-4.8-7.5-9.4V6z" />,
  'perisai-cek': (
    <>
      <P d="M12 3 19.5 6v5.6c0 4.6-3.2 8.3-7.5 9.4-4.3-1.1-7.5-4.8-7.5-9.4V6z" />
      <P d="m8.8 12.2 2.2 2.2 4.2-4.4" />
    </>
  ),
  'perisai-peringatan': (
    <>
      <P d="M12 3 19.5 6v5.6c0 4.6-3.2 8.3-7.5 9.4-4.3-1.1-7.5-4.8-7.5-9.4V6z" />
      <P d="M12 8v4.6" />
      <circle cx="12" cy="15.8" r="1" {...ISI} />
    </>
  ),
  kunci: (
    <>
      <rect x="5" y="10.8" width="14" height="9.7" rx="2.2" />
      <P d="M8 10.8V8a4 4 0 0 1 8 0v2.8" />
      <P d="M12 14.6v2.2" />
    </>
  ),
  'gembok-terbuka': (
    <>
      <rect x="5" y="10.8" width="14" height="9.7" rx="2.2" />
      <P d="M8 10.8V8a4 4 0 0 1 7.6-1.8" />
      <P d="M12 14.6v2.2" />
    </>
  ),
  sidik: (
    <>
      <P d="M12 11.2v3.1c0 2.3-.6 4.3-1.7 6" />
      <P d="M8.6 10.4a3.4 3.4 0 0 1 6.8.4v2.6c0 2.6-.5 5-1.4 7" />
      <P d="M5.6 13.2v-2.4a6.4 6.4 0 0 1 11.9-3.3M18.4 10.6v2.8c0 1.6-.2 3.1-.6 4.5" />
      <P d="M5.5 16.6c-.2 1-.5 1.8-.9 2.6" />
    </>
  ),
  umpan: (
    <>
      <P d="M6.6 9.2h10.8l-1 9.4a2 2 0 0 1-2 1.8H9.6a2 2 0 0 1-2-1.8z" />
      <P d="M5.6 9.2h12.8M9.4 9.2V6.6h5.2v2.6" />
      <P d="M12 3.4v1.4" />
      <P d="M10.2 13.6h3.6" />
    </>
  ),
  serangga: (
    <>
      <P d="M8.2 9.4h7.6v5.4a3.8 3.8 0 0 1-7.6 0z" />
      <P d="M12 9.4v9.2M9.6 9.4a2.4 2.4 0 0 1 4.8 0" />
      <P d="M4 13h4.2M15.8 13H20M5 8.6l3.2 1.6M19 8.6l-3.2 1.6M5 18.2l3.4-1.8M19 18.2l-3.4-1.8" />
    </>
  ),
  jaringan: (
    <>
      <circle cx="12" cy="5.2" r="2.2" />
      <circle cx="5.2" cy="18.4" r="2.2" />
      <circle cx="18.8" cy="18.4" r="2.2" />
      <P d="M10.9 7.1 6.3 16.5M13.1 7.1l4.6 9.4M7.4 18.4h9.2" />
    </>
  ),
  denyut: <P d="M3 12.5h4l2.4-6.2 5 12 2.4-5.8H21" />,
  mata: (
    <>
      <P d="M2.6 12S6 5.6 12 5.6 21.4 12 21.4 12 18 18.4 12 18.4 2.6 12 2.6 12z" />
      <circle cx="12" cy="12" r="3" />
    </>
  ),

  // ---------- Perangkat & jaringan ----------
  chip: (
    <>
      <rect x="6.8" y="6.8" width="10.4" height="10.4" rx="1.8" />
      <rect x="10" y="10" width="4" height="4" rx=".6" />
      <P d="M9.6 3.6v3.2M14.4 3.6v3.2M9.6 17.2v3.2M14.4 17.2v3.2M3.6 9.6h3.2M3.6 14.4h3.2M17.2 9.6h3.2M17.2 14.4h3.2" />
    </>
  ),
  server: (
    <>
      <rect x="4" y="4" width="16" height="7" rx="1.8" />
      <rect x="4" y="13" width="16" height="7" rx="1.8" />
      <circle cx="7.6" cy="7.5" r=".95" {...ISI} />
      <circle cx="7.6" cy="16.5" r=".95" {...ISI} />
      <P d="M11 7.5h5.4M11 16.5h5.4" />
    </>
  ),
  layar: (
    <>
      <rect x="3" y="4.5" width="18" height="12" rx="2" />
      <P d="M9 20h6M12 16.5V20" />
      <P d="M6.5 8.5h5M6.5 11.5h3" />
      <circle cx="16.4" cy="10" r="1.6" />
    </>
  ),
  sensor: (
    <>
      <circle cx="12" cy="12" r="2" />
      <P d="M8.2 8.2a5.4 5.4 0 0 0 0 7.6M15.8 8.2a5.4 5.4 0 0 1 0 7.6" />
      <P d="M5.3 5.3a9.5 9.5 0 0 0 0 13.4M18.7 5.3a9.5 9.5 0 0 1 0 13.4" />
    </>
  ),
  wifi: (
    <>
      <P d="M2.6 9a14 14 0 0 1 18.8 0" />
      <P d="M5.6 12.3a9.4 9.4 0 0 1 12.8 0" />
      <P d="M8.6 15.6a4.9 4.9 0 0 1 6.8 0" />
      <circle cx="12" cy="19" r="1.15" {...ISI} />
    </>
  ),
  'wifi-mati': (
    <>
      <P d="M8.6 15.6a4.9 4.9 0 0 1 6.8 0" />
      <P d="M5.6 12.3a9.4 9.4 0 0 1 3.6-2.1M14.8 10.2a9.4 9.4 0 0 1 3.6 2.1" />
      <P d="M2.6 9a14 14 0 0 1 3.9-2.6M11 5.1a14 14 0 0 1 10.4 3.9" />
      <circle cx="12" cy="19" r="1.15" {...ISI} />
      <P d="M3.5 3.5l17 17" />
    </>
  ),
  cloud: (
    <>
      <P d="M7.2 18.8h10.2a4 4 0 0 0 .6-7.95 6 6 0 0 0-11.5 1.6A3.3 3.3 0 0 0 7.2 18.8z" />
      <P d="M12 16.2v-4.8M9.9 13.4l2.1-2.1 2.1 2.1" />
    </>
  ),
  'cloud-mati': (
    <>
      <P d="M9.2 7.2A6 6 0 0 1 18 10.9a4 4 0 0 1 1.6 6.9M16 18.8H7.2a3.3 3.3 0 0 1-.7-6.35 6 6 0 0 1 .3-1.6" />
      <P d="M3.5 3.5l17 17" />
    </>
  ),
  sinkron: (
    <>
      <P d="M19.6 10.6A7.8 7.8 0 0 0 5.6 7.4L4.2 9" />
      <P d="M4.2 4.6V9h4.4" />
      <P d="M4.4 13.4a7.8 7.8 0 0 0 14 3.2l1.4-1.6" />
      <P d="M19.8 19.4V15h-4.4" />
    </>
  ),
  lapisan: (
    <>
      <P d="M12 3.2 3.2 8 12 12.8 20.8 8z" />
      <P d="m3.2 12.2 8.8 4.8 8.8-4.8" />
      <P d="m3.2 16.2 8.8 4.8 8.8-4.8" />
    </>
  ),
  buzzer: (
    <>
      <P d="M4 9.4h3.4L12 5.4v13.2l-4.6-4H4z" />
      <P d="M15.4 9a4.2 4.2 0 0 1 0 6M18 6.4a7.8 7.8 0 0 1 0 11.2" />
    </>
  ),
  bisu: (
    <>
      <P d="M4 9.4h3.4L12 5.4v13.2l-4.6-4H4z" />
      <P d="m15.6 9.6 4.8 4.8M20.4 9.6l-4.8 4.8" />
    </>
  ),

  // ---------- Air, biota & aktuator ----------
  udang: (
    <>
      <P d="M15.4 6A7 7 0 1 0 15.4 19.2l3.2 1.8-1-2.4 1.6-2.2-4 .2A3.4 3.4 0 1 1 15.2 10.2c2.4.4 4.2-.8 4-2.4-.2-1.4-1.8-2.1-3.8-1.8z" />
      <P d="m6.9 9.1 4.2 2.6M6 12.6l4.6.8M6.9 16.1l4.2-1" />
      <P d="M18.4 6.9C16.6 3.8 11.6 2.6 6.8 4.1" />
      <circle cx="16.7" cy="7.9" r=".85" {...ISI} />
    </>
  ),
  ikan: (
    <>
      <P d="M7.2 12c2-3.3 5-5 8-5 3.4 0 5.4 2.6 6.3 5-.9 2.4-2.9 5-6.3 5-3 0-6-1.7-8-5z" />
      <P d="M7.2 12 2.8 8.4v7.2z" />
      <P d="M13 9.6c.6.7.9 1.5.9 2.4s-.3 1.7-.9 2.4" />
      <circle cx="17.4" cy="11.2" r=".9" {...ISI} />
    </>
  ),
  tetes: <P d="M12 3.4s-6.2 6.6-6.2 10.8a6.2 6.2 0 0 0 12.4 0C18.2 10 12 3.4 12 3.4z" />,
  termometer: (
    <>
      <P d="M9.8 13.6V5.2a2.2 2.2 0 1 1 4.4 0v8.4a4.2 4.2 0 1 1-4.4 0z" />
      <P d="M12 16.6V9.4" />
      <circle cx="12" cy="17.2" r="1.5" {...ISI} />
    </>
  ),
  oksigen: (
    <>
      <circle cx="9.6" cy="11" r="5.6" />
      <P d="M16.4 15.1a1.45 1.45 0 1 1 2.6.9l-2.8 3.4h3.2" />
    </>
  ),
  gelembung: (
    <>
      <circle cx="8.4" cy="15.6" r="3.4" />
      <circle cx="15.6" cy="9.4" r="2.6" />
      <circle cx="16.6" cy="17.6" r="1.7" />
      <circle cx="8.8" cy="6.8" r="1.5" />
    </>
  ),
  aerator: (
    <>
      <P d="M4 20.2h16" />
      <rect x="7" y="17" width="10" height="3.2" rx="1.2" />
      <circle cx="9.2" cy="12.2" r="2" />
      <circle cx="14.8" cy="10.6" r="1.6" />
      <circle cx="11.6" cy="6" r="1.4" />
      <circle cx="16.4" cy="4.6" r="1" />
    </>
  ),
  gelombang: (
    <>
      <P d="M3 8.8c1.5 1 3 1 4.5 0s3-1 4.5 0 3 1 4.5 0 3-1 4.5 0" />
      <P d="M3 13.2c1.5 1 3 1 4.5 0s3-1 4.5 0 3 1 4.5 0 3-1 4.5 0" />
      <P d="M3 17.6c1.5 1 3 1 4.5 0s3-1 4.5 0 3 1 4.5 0 3-1 4.5 0" />
    </>
  ),
  pakan: (
    <>
      <P d="M3.8 11.6h16.4c0 4.4-3.7 8-8.2 8s-8.2-3.6-8.2-8z" />
      <circle cx="8.6" cy="8" r="1.25" {...ISI} />
      <circle cx="12.4" cy="6.2" r="1.25" {...ISI} />
      <circle cx="15.8" cy="8.4" r="1.25" {...ISI} />
      <circle cx="11.6" cy="9.4" r="1.05" {...ISI} />
    </>
  ),
  katup: (
    <>
      <P d="M3.6 9v9l8.4-4.5zM20.4 9v9L12 13.5z" />
      <P d="M12 13.5V7" />
      <P d="M8.6 5.6h6.8" />
    </>
  ),
  pompa: (
    <>
      <circle cx="12" cy="13" r="5.2" />
      <circle cx="12" cy="13" r="1.3" {...ISI} />
      <P d="M12 7.8h7.6v3.4M3.2 13h3.6" />
      <P d="M8 20.6h8M9.7 18.1l-.7 2.5M14.3 18.1l.7 2.5" />
    </>
  ),
  pengaduk: (
    <>
      <rect x="8.8" y="2.6" width="6.4" height="4.6" rx="1.2" />
      <P d="M12 7.2v9.8" />
      <P d="M12 17c-1.8-1.6-4.4-1.9-6.2-.8 1.6 1.6 4.2 1.9 6.2.8zM12 17c1.8 1.6 4.4 1.9 6.2.8-1.6-1.6-4.2-1.9-6.2-.8z" />
      <P d="M6.8 20.8c3.3 1 7.1 1 10.4 0" />
    </>
  ),
  corong: (
    <>
      <P d="M4 4.4h16" />
      <P d="M5 4.4 10.4 12v6.6l3.2 1.8V12L19 4.4" />
      <P d="M7.6 8.2h8.8" />
    </>
  ),
  keranjang: (
    <>
      <P d="M3.8 9.6h16.4l-1.7 9a2 2 0 0 1-2 1.6H7.5a2 2 0 0 1-2-1.6z" />
      <P d="m8.2 9.6 3-5.6M15.8 9.6l-3-5.6" />
      <P d="M9 13.2v3.6M12 13.2v3.6M15 13.2v3.6" />
    </>
  ),
  tangki: (
    <>
      <P d="M5 6.2c0-1.5 3.1-2.6 7-2.6s7 1.1 7 2.6v11.6c0 1.5-3.1 2.6-7 2.6s-7-1.1-7-2.6z" />
      <P d="M5 6.2c0 1.5 3.1 2.6 7 2.6s7-1.1 7-2.6" />
      <P d="M5 12.6c2.3 1 4.7 1 7 0s4.7-1 7 0" />
    </>
  ),
  tunas: (
    <>
      <P d="M12 20.4v-7.6" />
      <P d="M12 12.8c0-3.3-2.6-5.8-6.4-5.8 0 3.6 2.6 5.8 6.4 5.8z" />
      <P d="M12 10.6c0-3 2.5-5.4 6-5.4 0 3.2-2.5 5.4-6 5.4z" />
      <P d="M6.4 20.4h11.2" />
    </>
  ),
  daun: (
    <>
      <P d="M19.8 4.2C11 4 5 8.8 5 16c0 1.4.3 2.6.7 3.6 1 .3 2.2.5 3.4.5 7.4 0 11-5.8 10.7-15.9z" />
      <P d="M5.6 19.6 14.6 10.6" />
    </>
  ),

  // ---------- Data & bisnis ----------
  grafik: (
    <>
      <P d="M4 4v16h16" />
      <P d="m7.6 15.2 3.6-4.2 3 2.6 5-6.2" />
    </>
  ),
  'tren-naik': (
    <>
      <P d="m3.6 16.6 5.6-5.6 4 4 6.8-7" />
      <P d="M14.6 8h5.4v5.4" />
    </>
  ),
  'tren-turun': (
    <>
      <P d="m3.6 7.4 5.6 5.6 4-4 6.8 7" />
      <P d="M14.6 16h5.4v-5.4" />
    </>
  ),
  tabel: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2" />
      <P d="M3.5 9.5h17M3.5 14.5h17M9.5 9.5v10" />
    </>
  ),
  uang: (
    <>
      <rect x="2.8" y="6.4" width="18.4" height="11.2" rx="2" />
      <circle cx="12" cy="12" r="2.6" />
      <P d="M6.2 9.6v.01M17.8 14.4v.01" strokeWidth="2.4" />
    </>
  ),
  target: (
    <>
      <circle cx="12" cy="12" r="7.8" />
      <circle cx="12" cy="12" r="3.6" />
      <P d="M12 2.4v3M12 18.6v3M2.4 12h3M18.6 12h3" />
    </>
  ),
  pengguna: (
    <>
      <circle cx="12" cy="8.2" r="3.8" />
      <P d="M4.6 20.2c.4-3.8 3.6-6.2 7.4-6.2s7 2.4 7.4 6.2" />
    </>
  ),
  kecepatan: (
    <>
      <P d="M4.4 17.4a8.2 8.2 0 1 1 15.2 0" />
      <P d="m12 13.2 4-4" />
      <circle cx="12" cy="13.6" r="1.4" {...ISI} />
    </>
  ),
  jam: (
    <>
      <circle cx="12" cy="12" r="8.6" />
      <P d="M12 7.2V12l3.2 2" />
    </>
  ),
  riwayat: (
    <>
      <P d="M3.8 12a8.4 8.4 0 1 0 2.5-6" />
      <P d="M3.8 4.6v4h4" />
      <P d="M12 8v4.4l3 1.8" />
    </>
  ),

  // ---------- Status & umpan balik ----------
  peringatan: (
    <>
      <P d="M10.3 4.3 2.9 17.4A2 2 0 0 0 4.6 20.4h14.8a2 2 0 0 0 1.7-3L13.7 4.3a2 2 0 0 0-3.4 0z" />
      <P d="M12 9.4v4.6" />
      <circle cx="12" cy="17" r="1" {...ISI} />
    </>
  ),
  info: (
    <>
      <circle cx="12" cy="12" r="8.8" />
      <P d="M12 11v5.4" />
      <circle cx="12" cy="7.9" r="1" {...ISI} />
    </>
  ),
  cek: <P d="m5 12.6 4.4 4.4L19 7.4" />,
  'cek-lingkar': (
    <>
      <circle cx="12" cy="12" r="8.8" />
      <P d="m8.2 12.3 2.6 2.6 5-5.2" />
    </>
  ),
  silang: <P d="M6.4 6.4 17.6 17.6M17.6 6.4 6.4 17.6" />,
  'silang-lingkar': (
    <>
      <circle cx="12" cy="12" r="8.8" />
      <P d="m9.2 9.2 5.6 5.6M14.8 9.2l-5.6 5.6" />
    </>
  ),
  tambah: <P d="M12 5v14M5 12h14" />,
  kurang: <P d="M5 12h14" />,

  // ---------- Kontrol simulasi ----------
  play: <P d="M8 5.2v13.6a.8.8 0 0 0 1.2.7l10.6-6.8a.8.8 0 0 0 0-1.4L9.2 4.5A.8.8 0 0 0 8 5.2z" {...ISI} />,
  pause: (
    <>
      <rect x="6.6" y="5" width="3.8" height="14" rx="1.1" {...ISI} />
      <rect x="13.6" y="5" width="3.8" height="14" rx="1.1" {...ISI} />
    </>
  ),
  'maju-cepat': (
    <>
      <P d="M3.6 6.6v10.8a.7.7 0 0 0 1.1.6l7.4-5.4a.7.7 0 0 0 0-1.2L4.7 6a.7.7 0 0 0-1.1.6z" {...ISI} />
      <P d="M12.2 6.6v10.8a.7.7 0 0 0 1.1.6l7.4-5.4a.7.7 0 0 0 0-1.2L13.3 6a.7.7 0 0 0-1.1.6z" {...ISI} />
    </>
  ),
  reset: (
    <>
      <P d="M4.2 12a7.8 7.8 0 1 0 2.4-5.6L4.2 8.6" />
      <P d="M4.2 4v4.6h4.6" />
    </>
  ),

  // ---------- Antarmuka umum ----------
  chat: (
    <>
      <P d="M20 15.2a1.8 1.8 0 0 1-1.8 1.8H9.4L5 20.4V17h-.2A1.8 1.8 0 0 1 3 15.2V6.6a1.8 1.8 0 0 1 1.8-1.8h13.4A1.8 1.8 0 0 1 20 6.6z" />
      <circle cx="8.2" cy="10.9" r=".95" {...ISI} />
      <circle cx="11.5" cy="10.9" r=".95" {...ISI} />
      <circle cx="14.8" cy="10.9" r=".95" {...ISI} />
    </>
  ),
  kirim: (
    <>
      <P d="M20.6 3.4 10.4 13.6" />
      <P d="M20.6 3.4 14.2 20.6l-3.8-7-7-3.8z" />
    </>
  ),
  'panah-kanan': <P d="M4.8 12h14.4M13.4 6l6 6-6 6" />,
  'panah-kiri': <P d="M19.2 12H4.8M10.6 6l-6 6 6 6" />,
  'panah-atas': <P d="M12 19.2V4.8M6 10.6l6-6 6 6" />,
  'panah-bawah': <P d="M12 4.8v14.4M6 13.4l6 6 6-6" />,
  'chevron-kanan': <P d="m9.4 5.6 6.4 6.4-6.4 6.4" />,
  'chevron-kiri': <P d="M14.6 5.6 8.2 12l6.4 6.4" />,
  'chevron-bawah': <P d="m5.6 9.4 6.4 6.4 6.4-6.4" />,
  'chevron-atas': <P d="m5.6 14.6 6.4-6.4 6.4 6.4" />,
  'ciut-kiri': (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.4" />
      <P d="M9.2 4.5v15" />
      <P d="m15.6 9.6-2.4 2.4 2.4 2.4" />
    </>
  ),
  'ciut-kanan': (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="2.4" />
      <P d="M9.2 4.5v15" />
      <P d="m13.2 9.6 2.4 2.4-2.4 2.4" />
    </>
  ),
  menu: <P d="M4 7h16M4 12h16M4 17h16" />,
  tutup: <P d="M6.4 6.4 17.6 17.6M17.6 6.4 6.4 17.6" />,
  lainnya: (
    <>
      <circle cx="5.6" cy="12" r="1.6" {...ISI} />
      <circle cx="12" cy="12" r="1.6" {...ISI} />
      <circle cx="18.4" cy="12" r="1.6" {...ISI} />
    </>
  ),
  filter: <P d="M4 6.4h16M7 12h10M10 17.6h4" />,
  cari: (
    <>
      <circle cx="10.8" cy="10.8" r="6.4" />
      <P d="m15.6 15.6 4.6 4.6" />
    </>
  ),
  unduh: <P d="M12 4v11M7 10.6l5 5 5-5M5 20h14" />,
  salin: (
    <>
      <rect x="8.6" y="8.6" width="11.4" height="11.4" rx="2" />
      <P d="M15.4 8.6V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.4a2 2 0 0 0 2 2h2.6" />
    </>
  ),
  simpan: (
    <>
      <P d="M5.6 4h10.2L20 8.2v10.2a1.6 1.6 0 0 1-1.6 1.6H5.6A1.6 1.6 0 0 1 4 18.4V5.6A1.6 1.6 0 0 1 5.6 4z" />
      <P d="M8 4v4.6h7V4M7.6 20v-5.6h8.8V20" />
    </>
  ),
  pengaturan: (
    <>
      <P d="M10.4 3.4h3.2l.5 2.4 1.7.9 2.3-.8 1.6 2.7-1.8 1.7v1.9l1.8 1.7-1.6 2.7-2.3-.8-1.7.9-.5 2.4h-3.2l-.5-2.4-1.7-.9-2.3.8-1.6-2.7 1.8-1.7v-1.9L4.3 8.6l1.6-2.7 2.3.8 1.7-.9z" />
      <circle cx="12" cy="12" r="2.8" />
    </>
  ),
  bendera: (
    <>
      <P d="M5 21V4" />
      <P d="M5 4.6c4.6-2 7.4 2 14 0v9c-6.6 2-9.4-2-14 0" />
    </>
  ),
  tautan: (
    <>
      <P d="M14 4.8h5.2V10" />
      <P d="M19.2 4.8 11 13" />
      <P d="M17.6 13.6v4a1.8 1.8 0 0 1-1.8 1.8H6.4a1.8 1.8 0 0 1-1.8-1.8V8.2a1.8 1.8 0 0 1 1.8-1.8h4" />
    </>
  ),
  keyboard: (
    <>
      <rect x="2.8" y="6" width="18.4" height="12" rx="2" />
      <P d="M6.4 9.6h.01M9.6 9.6h.01M12.8 9.6h.01M16 9.6h1.6M6.4 12.4h1.6M11.2 12.4h.01M14.4 12.4h.01M17.6 12.4h.01M8 15.2h8" strokeWidth="2" />
    </>
  ),
};

// Alias agar nama yang wajar tetap berfungsi
IKON.notifikasi = IKON.lonceng = (
  <>
    <P d="M6.2 16.4V11a5.8 5.8 0 1 1 11.6 0v5.4l1.6 2H4.6z" />
    <P d="M10 20.4a2.1 2.1 0 0 0 4 0" />
  </>
);
IKON.budidaya = IKON.kolam;
IKON.digital = IKON.twin;
IKON.rumah = IKON.twin;
IKON.tutupLaci = IKON.tutup;
IKON.ombak = IKON.gelombang;

/** Daftar nama ikon yang tersedia (untuk pratinjau & validasi). */
export const DAFTAR_IKON = Object.keys(IKON).filter((k) => IKON[k]);

/**
 * Ikon garis.
 * @param {object} props
 * @param {string} props.nama        nama ikon (lihat DAFTAR_IKON); tidak dikenal → lingkaran putus-putus
 * @param {number} [props.ukuran=18] lebar & tinggi px
 * @param {number} [props.tebal=1.8] tebal garis (stroke-width)
 * @param {string} [props.judul]     teks aksesibel; tanpa judul ikon disembunyikan dari pembaca layar
 * @param {string} [props.className]
 * @param {object} [props.style]
 */
export default function Ikon({ nama, ukuran = 18, tebal = 1.8, judul, className = '', style, ...rest }) {
  const isi = IKON[nama];
  return (
    <svg
      className={`ikon ${className}`.trim()}
      width={ukuran}
      height={ukuran}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={tebal}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={judul ? undefined : true}
      role={judul ? 'img' : undefined}
      aria-label={judul || undefined}
      focusable="false"
      style={style}
      data-ikon={nama}
      {...rest}
    >
      {judul ? <title>{judul}</title> : null}
      {isi || <circle cx="12" cy="12" r="7" strokeDasharray="2.5 3" />}
    </svg>
  );
}

export { Ikon };
