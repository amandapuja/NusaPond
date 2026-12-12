// =============================================================
// Registry tampilan (SPEC §6) — urutan = urutan navigasi.
// Tiap tampilan: export default function XxxView({ sim, tick, aksi, idKolam })
// =============================================================
import TwinView from './twin/TwinView.jsx';
import BudidayaView from './budidaya/BudidayaView.jsx';
import AiView from './ai/AiView.jsx';
import KeamananView from './keamanan/KeamananView.jsx';
import LimbahView from './limbah/LimbahView.jsx';
import GatewayView from './gateway/GatewayView.jsx';
import PerangkatView from './perangkat/PerangkatView.jsx';
import KalibrasiView from './kalibrasi/KalibrasiView.jsx';
import NotifikasiView from './notifikasi/NotifikasiView.jsx';
import BisnisView from './bisnis/BisnisView.jsx';

export const TAMPILAN = [
  { id: 'twin', label: 'Digital Twin', ikon: 'twin', grup: 'Pantau', deskripsi: 'Klaster tambak 3D real-time', Komponen: TwinView },
  { id: 'budidaya', label: 'Budidaya & Interlock', ikon: 'kolam', grup: 'Pantau', deskripsi: 'Kualitas air, FSM, kunci pakan 3 lapis', Komponen: BudidayaView },
  { id: 'ai', label: 'AI & Cuaca', ikon: 'ai', grup: 'Pantau', deskripsi: 'Model risiko NH₃ & AI Prakiraan Cuaca lokal', Komponen: AiView },
  { id: 'keamanan', label: 'Keamanan Siber', ikon: 'keamanan', grup: 'Sistem', deskripsi: 'Smart Security Gateway: Device DNA, anomali, isolasi', Komponen: KeamananView },
  { id: 'limbah', label: 'Unit Limbah', ikon: 'limbah', grup: 'Sistem', deskripsi: 'Pemisah corong closed-loop anti-mampet', Komponen: LimbahView },
  { id: 'gateway', label: 'Gateway Lokal', ikon: 'gateway', grup: 'Sistem', deskripsi: 'Master Gateway Arduino Uno Q — layar, LED, buzzer, Dual Online/Offline', Komponen: GatewayView },
  { id: 'perangkat', label: 'Perangkat & Skematik', ikon: 'chip', grup: 'Sistem', deskripsi: 'Twin 3D Node ESP32 (BOM 8.2), Skematik 27 Part & Master Gateway UNO Q 4GB', Komponen: PerangkatView },
  { id: 'kalibrasi', label: 'Kalibrasi', ikon: 'kalibrasi', grup: 'Sistem', deskripsi: 'Guided Calibration pH, TDS, DO, waterflow', Komponen: KalibrasiView },
  { id: 'notifikasi', label: 'Notifikasi', ikon: 'notifikasi', grup: 'Info', deskripsi: 'Pusat notifikasi terpadu (FR-18)', Komponen: NotifikasiView },
  { id: 'bisnis', label: 'Bisnis & Arsitektur', ikon: 'bisnis', grup: 'Info', deskripsi: 'KPI langsung, arsitektur, BOM & kelayakan', Komponen: BisnisView },
];

export const ID_TAMPILAN = TAMPILAN.map((t) => t.id);
