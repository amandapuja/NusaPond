// =============================================================
// prd.js — Isi PRD KLIKSTART 4.0 "Akuakultur Cerdas" (Draft v1.0)
// dalam bentuk data terstruktur: kebutuhan fungsional (MoSCoW), KPI,
// ruang lingkup, persona, lapisan arsitektur, matriks FSM, risiko,
// kalibrasi, roadmap, dan keputusan terbuka.
// Dipakai halaman Bisnis/Arsitektur dan audit cakupan PRD.
// `lokasi` = tempat fitur itu didemokan di web (id tampilan).
// =============================================================

export const PROPOSISI_NILAI = [
  {
    judul: 'Zero Overfeeding Accident & Presisi Kualitas Air Udang',
    isi: 'Kunci ganda (hardware & software interlock), sensor DO, aerasi terarah di kolam cekung, kontrol pH semi-otomatis/prediktif, dan AI Prakiraan Cuaca memastikan pakan hanya dijatuhkan saat kondisi air terverifikasi aman.',
  },
  {
    judul: 'True Edge AI & Mode Dual Online/Offline (Hemat Biaya AI)',
    isi: 'Seluruh inferensi ML inti, database lokal, dan kontrol esensial berjalan lokal di Arduino Uno Q 4GB tanpa bergantung pada API AI eksternal maupun koneksi internet terus-menerus, sambil tetap terhubung ke Web Digital Twin (Vercel/Railway) saat daring.',
  },
  {
    judul: 'Centralized IoT Cybersecurity & Auto-Fault Detection',
    isi: 'Smart Security Gateway mengisolasi perangkat kolam dari paparan IP publik melalui Device DNA, pemantauan trafik, AI anomaly detection, isolasi otomatis, decoy, dan deteksi kerusakan sensor otomatis.',
  },
  {
    judul: 'Sirkular Ekonomi Limbah Otomatis (Waste-to-Value)',
    isi: 'Unit pemisah corong closed-loop anti-mampet memisahkan buangan dasar kolam menjadi pupuk padat siap pakai dan bahan baku POC cair siap jual B2B ke pabrik pengolah pupuk.',
  },
];

export const KEBUTUHAN_FUNGSIONAL = [
  // 5.1 Monitoring & Otomasi Budidaya
  { id: 'FR-01', modul: '5.1', judul: 'Pemantauan Oksigen Terlarut (DO)', prioritas: 'MUST', catatan: 'Pengadaan fisik pasca-pendanaan', lokasi: ['budidaya', 'twin', 'gateway'], ringkas: 'Sensor DO real-time di node ESP32; memicu peringatan & peningkatan aerasi saat DO mendekati batas kritis.' },
  { id: 'FR-02', modul: '5.1', judul: 'Akuisisi Sensor Presisi & Sequential Reading', prioritas: 'MUST', lokasi: ['budidaya'], ringkas: 'TDS ON → Stabilisasi → Baca TDS → Matikan VCC TDS → Jeda Isolasi → Baca pH (ADS1115 16-bit) → Baca suhu DS18B20 → Baca level JSN-SR04T & DO.' },
  { id: 'FR-03', modul: '5.1', judul: 'Pengaturan pH Semi-Otomatis & Stabilisasi Dosing Prediktif', prioritas: 'MUST', lokasi: ['budidaya', 'gateway'], ringkas: 'Pengguna mengatur target pH; dosing pump pH-Up/Down menyesuaikan; di luar ambang aman AI menghitung durasi tetesan proporsional (maks. 4 detik/siklus).' },
  { id: 'FR-04', modul: '5.1', judul: 'Mesin Evaluasi AI Kualitas Air (Estimasi NH₃ & Porsi Dinamis)', prioritas: 'MUST', lokasi: ['ai', 'budidaya'], ringkas: 'Input [pH, TDS, Suhu, pH_delta, jam_harian, riwayat_pakan] (+DO) → probabilitas risiko NH₃ 0,00–1,00; porsi ALLOW_100% / ALLOW_REDUCED_50% (0,40–0,69 atau suhu < 24 °C) / LOCKOUT_0%.' },
  { id: 'FR-05', modul: '5.1', judul: 'Kontrol Pakan Otomatis & Manual dengan FSM & Hard Safety Interlock', prioritas: 'MUST', lokasi: ['budidaya', 'gateway', 'twin'], ringkas: 'Jadwal pakan otomatis + tombol fisik gateway; feed_lock redundan di MPU + STM32 + ESP32; Manual Feed saat terkunci ditolak < 200 ms, servo diam, buzzer berbunyi, alasan tampil di layar.' },
  { id: 'FR-06', modul: '5.1', judul: 'Sistem Aerasi & Sirkulasi Air Kolam Cekung', prioritas: 'MUST', lokasi: ['budidaya', 'twin'], ringkas: 'Aerator hemat biaya (batu aerator + pompa udara / pengarah aliran, tanpa paddle wheel) sekaligus mengarahkan endapan ke titik tengah dasar kolam cekung.' },
  { id: 'FR-07', modul: '5.1', judul: 'Guided Calibration & Deteksi Sensor Drift', prioritas: 'SHOULD', lokasi: ['kalibrasi'], ringkas: 'Kalibrasi pH 2/3-point, TDS, dan DO via dashboard; tersimpan di calibration.json per kolam; deteksi sinyal datar (biofouling).' },
  // 5.2 Keamanan Siber & Kesehatan Perangkat
  { id: 'FR-08', modul: '5.2', judul: 'Device DNA & Inventarisasi Otomatis', prioritas: 'MUST', lokasi: ['keamanan'], ringkas: 'Identifikasi & pemetaan profil unik perangkat (MAC, pola paket, topik MQTT, identitas firmware).' },
  { id: 'FR-09', modul: '5.2', judul: 'Monitoring Trafik & AI Anomaly Detection', prioritas: 'MUST', lokasi: ['keamanan'], ringkas: 'Pemantauan lalu lintas lokal & keluar–masuk; model AI ringan di edge mendeteksi akses tidak sah, lonjakan paket, indikasi kebocoran data/IP.' },
  { id: 'FR-10', modul: '5.2', judul: 'Automatic Network Isolation', prioritas: 'MUST', lokasi: ['keamanan', 'twin'], ringkas: 'Isolasi otomatis perangkat berisiko (pemutusan izin komunikasi / karantina VLAN / ACL broker).' },
  { id: 'FR-11', modul: '5.2', judul: 'Decoy-Based Threat Detection', prioritas: 'SHOULD', lokasi: ['keamanan'], ringkas: 'Layanan umpan (honeypot ringan) di gateway untuk menjebak upaya intrusi/pemindaian.' },
  { id: 'FR-12', modul: '5.2', judul: 'Deteksi Kerusakan Perangkat (Fault Detection)', prioritas: 'MUST', lokasi: ['keamanan', 'notifikasi'], ringkas: 'Deteksi nilai null, nilai ekstrem, sinyal datar, atau node terputus (MQTT LWT) + notifikasi detail perangkat bermasalah.' },
  // 5.3 Antarmuka Lokal & Mode Offline
  { id: 'FR-13', modul: '5.3', judul: 'Peningkatan Layar Dashboard Lokal (3,5–5")', prioritas: 'MUST', lokasi: ['gateway'], ringkas: 'Mengganti OLED 1,3" dengan layar 3,5–5 inci: status multi-kolam, peringatan keamanan, kontrol lokal.' },
  { id: 'FR-14', modul: '5.3', judul: 'Mode Dual Online/Offline', prioritas: 'MUST', lokasi: ['gateway'], ringkas: 'Fungsi esensial tetap berjalan saat internet putus; indikator "Offline" jelas di layar gateway.' },
  { id: 'FR-15', modul: '5.3', judul: 'Indikator Telemetri, Lampu Penanda & Kualitas Jaringan Lokal', prioritas: 'MUST', lokasi: ['gateway'], ringkas: 'Status tiap kolam, tangki limbah/pupuk, badge FSM, LED (Normal/Warning/Lockout/Security Alert), tombol manual, kecepatan jaringan Mbps.' },
  // 5.4 Platform Web, Digital Twin & AI
  { id: 'FR-16', modul: '5.4', judul: 'Visualisasi Digital Twin', prioritas: 'MUST', lokasi: ['twin'], ringkas: 'Representasi digital interaktif kolam, node sensor, status aktuator, dan unit pemisah limbah pada web responsif.' },
  { id: 'FR-17', modul: '5.4', judul: 'AI Prakiraan Cuaca', prioritas: 'MUST', lokasi: ['ai'], ringkas: 'Prediksi suhu lingkungan, potensi hujan deras, mendung ekstrem untuk antisipasi penurunan pH/suhu/DO; pemrosesan hemat biaya.' },
  { id: 'FR-18', modul: '5.4', judul: 'Pusat Notifikasi Terpadu', prioritas: 'MUST', lokasi: ['notifikasi'], ringkas: 'Peringatan real-time terpusat: kualitas air, status gateway (Online/Offline & Mbps), insiden keamanan/isolasi, fault detection, kesiapan panen pupuk/tangki POC.' },
  // 5.5 Pengolahan & Pemisahan Limbah
  { id: 'FR-19', modul: '5.5', judul: 'Otomasi Pengurasan Dasar, Penampungan & Pemisahan Gravitasi', prioritas: 'MUST', lokasi: ['limbah', 'budidaya', 'twin'], ringkas: 'State CLEANING membuka katup buang dasar ke wadah corong; JSN-SR04T membatasi kuras 15–20% volume; lalu inlet air bersih hingga level normal.' },
  { id: 'FR-20', modul: '5.5', judul: 'Mekanisme Anti-Mampet Otomatis (Closed-Loop) & Max Cycle Detection', prioritas: 'MUST', lokasi: ['limbah'], ringkas: 'Filtrasi → deteksi debit turun → tutup katup → stirrer → buka katup → bila 2–3 siklus debit ~0: stop & notifikasi "Pupuk Padat Siap Dipanen / Dikosongkan".' },
  { id: 'FR-21', modul: '5.5', judul: 'Output Fraksi Terpisah, Akses Panen & Batasan Desain', prioritas: 'MUST', lokasi: ['limbah', 'bisnis'], ringkas: 'Fraksi padat = pupuk padat siap pakai (tanpa pengering; removable filter basket); fraksi cair = bahan baku POC B2B di tangki POC.' },
];

export const KPI_PRD = [
  { id: 'kpi-program', kategori: 'Program KLIKSTART 4.0', metrik: 'Kesiapan seleksi proposal & inkubasi', target: 'Proposal teknis + bisnis (TAM, SAM, SOM) & prototipe Web Digital Twin lolos pendanaan prototipe fisik' },
  { id: 'kpi-fcr', kategori: 'Operasional & Bisnis', metrik: 'Penurunan pemborosan pakan (FCR)', target: '≥ 15% lebih hemat' },
  { id: 'kpi-mortalitas', kategori: 'Operasional & Bisnis', metrik: 'Penurunan angka kematian udang/ikan (mortalitas)', target: '< 8% per siklus' },
  { id: 'kpi-f1', kategori: 'Performa AI Kualitas Air', metrik: 'Akurasi klasifikasi risiko toksisitas NH₃', target: 'F1-Score ≥ 0,88' },
  { id: 'kpi-interlock', kategori: 'Keamanan Aktuator', metrik: 'Respons waktu Safety Interlock (blokir tombol manual)', target: '< 200 ms' },
  { id: 'kpi-siber', kategori: 'Keamanan Siber & Kesehatan IoT', metrik: 'Cakupan inventarisasi & deteksi kerusakan sensor', target: '100% node terpetakan via Device DNA, 0 eksposur IP publik langsung, isolasi otomatis & deteksi null/anomali real-time' },
  { id: 'kpi-ph', kategori: 'Kualitas Sensor', metrik: 'Error pembacaan pH pasca-kalibrasi & Sequential Reading', target: '≤ ±0,15 pH' },
  { id: 'kpi-offline', kategori: 'Keandalan Mode Offline', metrik: 'Keberlangsungan operasi esensial saat internet putus', target: '100% fungsi pakan, pH, interlock & UI lokal 3,5–5" tetap aktif' },
  { id: 'kpi-limbah', kategori: 'Keberlanjutan & Limbah', metrik: 'Pemisahan limbah dasar & siklus anti-mampet', target: '100% air buangan bottom drain teralihkan ke unit pemisah corong (pupuk padat + bahan baku POC B2B) dengan Max Cycle Detection' },
];

export const RUANG_LINGKUP = [
  { kategori: 'Budidaya & Sensor', masuk: 'Sensor DO (pengadaan fisik pasca-pendanaan), sensor pH, TDS, suhu DS18B20, level JSN-SR04T, kontrol pH semi-otomatis/prediktif, pakan otomatis/manual dengan Safety Interlock, desain kolam terpal cekung (prototipe 5×5 m, rancangan skala operasional ~6 m), aerasi menggunakan batu aerator/pompa udara atau pengarah aliran hemat biaya.', keluar: 'Kincir air (paddle wheel) komersial besar (biaya tinggi ~Rp5 juta+ dan ukuran terlalu besar), sensor amonia air fisik (~Rp5 juta — digantikan estimasi AI), serta kamera pemantau hama.' },
  { kategori: 'Keamanan Siber', masuk: 'Modul keamanan siber terintegrasi di sisi gateway (Device DNA, traffic monitoring, deteksi anomali AI, isolasi jaringan otomatis, decoy-based threat detection, notifikasi kerusakan perangkat/fault detection).', keluar: 'Produk perangkat keras keamanan siber generik yang berdiri sendiri (standalone) di luar konteks ekosistem akuakultur.' },
  { kategori: 'Gateway & UI Lokal', masuk: 'Upgrade layar gateway dari OLED 1,3" ke layar lebih besar (3,5–5 inci), indikator kecepatan jaringan (Mbps), tombol kontrol manual, lampu indikator, buzzer alarm, dan dukungan mode Dual Online/Offline.', keluar: 'Penggantian total arsitektur controller kolam (node ESP32) di luar gateway.' },
  { kategori: 'Platform Web & AI', masuk: 'Web dashboard responsif dengan visualisasi Digital Twin, fitur AI Prakiraan Cuaca, model AI prediksi NH₃/pH & anomali jaringan, dan pusat notifikasi status/keamanan real-time.', keluar: 'Pengembangan aplikasi mobile native Android/iOS (fokus tahap awal pada Web App responsif).' },
  { kategori: 'Pengolahan Limbah', masuk: 'Pemisah limbah padat–cair otomatis berbasis corong, saringan stainless steel, katup bermotor otomatis, sensor waterflow, dan pengaduk (stirrer) anti-mampet dengan Max Cycle Detection.', keluar: 'Mesin pengering/pemanas pupuk padat serta sertifikasi uji lab POC ritel mandiri ke kementerian pada tahap awal.' },
];

export const PERSONA = [
  { id: 'pemilik', nama: 'Pak Hendra', umur: 42, peran: 'Pemilik Tambak Udang / Pengelola Klaster Modern (kolam terpal cekung ~6 m, budidaya udang & ikan)', kebutuhan: 'Memantau kualitas air (DO, pH, TDS, suhu, prediksi cuaca) seluruh kolam dari satu dashboard Digital Twin tanpa biaya API/cloud tinggi, menekan FCR, mencegah gagal panen mendadak, melindungi perangkat IoT dari serangan siber, dan mengubah limbah menjadi pemasukan tambahan.', tampilanAwal: 'twin' },
  { id: 'operator', nama: 'Kang Dedi', umur: 27, peran: 'Operator / Penjaga Kolam Harian', kebutuhan: 'Memberi pakan secara aman (terlindungi interlock), mengatur target pH semi-otomatis, memantau layar lokal 3,5–5" saat internet mati, mengetahui sensor mana yang rusak secara otomatis tanpa cek satu per satu, dan memanen pupuk padat saat ada notifikasi penuh tanpa membongkar saringan.', tampilanAwal: 'gateway' },
  { id: 'mitra', nama: 'Mitra Pabrik Pupuk (B2B)', umur: null, peran: 'Industri / Pabrik Pengolah Pupuk Organik', kebutuhan: 'Memperoleh pasokan bahan baku Pupuk Organik Cair (POC) mentah yang telah tersaring bersih dari padatan kasar secara konsisten dari klaster tambak untuk diproses lanjut dan disertifikasi sesuai standar ritel kementerian.', tampilanAwal: 'limbah' },
];

export const LAPISAN_ARSITEKTUR = [
  { id: 'hardware', lapisan: 'Hardware Layer', jalur: 'Sensor & Aktuator ↔ ESP32 / MCU STM32', protokol: '1-Wire, I2C, Analog/ADC, PWM, GPIO, Pulse (Waterflow)', tujuan: 'Akuisisi sensor presisi 16-bit (ADS1115 untuk pH, TDS, DO), suhu DS18B20, ultrasonik JSN-SR04T, sensor waterflow, pemutus daya MOSFET TDS, kontrol servo pakan, aerator, pompa dosing, motorized ball valve, stirrer, tombol manual, lampu indikator, buzzer, dan layar 3,5–5 inci.' },
  { id: 'jaringan', lapisan: 'Network & Security Layer', jalur: 'ESP32 Node (Kolam & Limbah) ↔ Arduino Uno Q (Smart Security Gateway)', protokol: 'Wi-Fi Local AP + MQTT (JSON, QoS 1, LWT) + Security Proxy', tujuan: 'Telemetri & perintah aktuator dua arah tanpa internet; seluruh node di jaringan lokal privat (tidak terekspos IP publik) dengan Device DNA, traffic monitoring, AI anomaly detection, auto network isolation, decoy, dan LWT/fault detection otomatis.' },
  { id: 'bus', lapisan: 'Internal Bus', jalur: 'MPU Linux ↔ MCU STM32 (Internal Uno Q)', protokol: 'IPC / Serial Bridge (RPC)', tujuan: 'Sinkronisasi keputusan AI, status keamanan, dan status koneksi dengan Hard Safety Interlock, tombol kontrol manual, lampu indikator, buzzer, dan antarmuka lokal.' },
  { id: 'lokal', lapisan: 'Local Application Layer', jalur: 'Arduino Uno Q (Master) ↔ Layar 3,5–5" & HP/Tablet Lokal', protokol: 'HTTP REST API, WebSocket & Local Display UI', tujuan: 'Dashboard lokal Mode Dual Online/Offline, grafik real-time, indikator Mbps, indikator "Offline", kontrol target pH semi-otomatis, pemicu pakan manual, dan Guided Calibration.' },
  { id: 'cloud', lapisan: 'Cloud & Digital Twin Layer', jalur: 'Master Gateway ↔ Platform Web Cloud (Vercel / Railway)', protokol: 'HTTPS / WSS / Secure MQTT Bridge', tujuan: 'Auto-deploy dari GitHub dengan database terintegrasi dan custom domain (.my.id ~Rp15.000); menyajikan Web Digital Twin, AI Prakiraan Cuaca, dan Pusat Notifikasi Terpadu tanpa risiko server lokal restart tengah malam.' },
];

export const DUAL_BRAIN = {
  mpu: {
    nama: 'MPU Qualcomm Dragonwing (Linux Debian 4GB RAM)',
    tugas: ['Mosquitto MQTT Broker lokal', 'Model AI XGBoost (risiko NH₃ & pH)', 'Modul Keamanan Siber & Kesehatan Perangkat (Device DNA, traffic monitoring, AI anomaly detection, automatic network isolation, decoy, fault detection)', 'Database SQLite', 'FastAPI & dashboard lokal', 'Konektor aman ke Cloud Web Platform (Digital Twin & AI Prakiraan Cuaca)'],
  },
  mcu: {
    nama: 'MCU STM32U585 (real-time bare-metal/Zephyr)',
    tugas: ['Hard Safety Interlock fisik', 'Tombol kontrol manual', 'Lampu indikator penanda', 'Buzzer peringatan', 'Sinkronisasi layar lokal 3,5–5" secara deterministik tanpa lag OS Linux'],
    jalur: 'IPC / Serial Bridge (RPC)',
  },
};

// Matriks transisi status PRD §7 (teks resmi)
export const MATRIKS_FSM = [
  { state: 'NORMAL', pemicu: 'TDS ≤ 600 ppm, Risiko NH₃ < 0,70, pH 6,5–8,2 (atau rentang udang terkalibrasi), DO aman, keamanan normal', aksi: 'Katup kuras & dosing OFF. Aerator normal. Auto-feeder aktif sesuai jadwal & porsi AI (100% atau 50%).', tombol: 'DIIZINKAN: Servo membuka sesuai porsi rekomendasi AI.', layar: 'Hijau — "AIR SEHAT | DO & pH Aman | Porsi AI: 100% / 50%"' },
  { state: 'AERATION_ALERT', pemicu: 'DO turun di bawah ambang aman udang atau peringatan cuaca ekstrem dari AI Prakiraan Cuaca', aksi: 'Tingkatkan intensitas aerator/pompa udara; porsi pakan diturunkan 50% atau dikunci bila DO kritis.', tombol: 'TERBATAS / DITOLAK bila DO di bawah batas kritis.', layar: 'Kuning/Oranye — "ALERT: DO Rendah / Cuaca Ekstrem — Aerasi Maksimal"' },
  { state: 'CLEANING', pemicu: 'TDS > 600 ppm atau Risiko NH₃ ≥ 0,70', aksi: 'Kunci Pakan AKTIF. Buka katup bottom drain ke unit pemisah limbah hingga batas aman (15–20% volume) → Tutup Drain → Buka Inlet air bersih.', tombol: 'DITOLAK (LOCKED): Servo diam, buzzer alarm aktif, tombol dashboard nonaktif (< 200 ms).', layar: 'Merah — "LOCKOUT: Kuras Dasar ke Unit Pemisah Limbah"' },
  { state: 'PH_RECOVERY', pemicu: 'pH di luar target/rentang aman (< 6,5 atau > 8,2, tidak sedang kuras)', aksi: 'Kunci Pakan AKTIF. Nyalakan Dosing Pump pH-Up/Down sesuai target semi-otomatis & durasi AI (maks. 4 dtk/siklus) → Tunggu homogenisasi → Evaluasi ulang.', tombol: 'DITOLAK (LOCKED): Servo diam, buzzer alarm aktif, tombol dashboard nonaktif.', layar: 'Oranye — "LOCKOUT: Stabilisasi pH Aktif"' },
  { state: 'WASTE_ANTI_CLOGGING', unit: 'Unit Limbah', pemicu: 'Debit sensor waterflow turun drastis saat filtrasi di corong', aksi: 'Tutup motorized ball valve bawah → Aktifkan pengaduk (stirrer) → Buka kembali katup. Bila 2–3 siklus debit tetap ~0 → pindah ke SLUDGE_HARVEST_READY (tutup katup, stop siklus).', tombol: 'Tidak memengaruhi interlock kolam secara langsung (independen di unit limbah).', layar: 'Biru / Ungu — "LIMBAH: Siklus Anti-Mampet Aktif" / "NOTIF: Pupuk Padat Siap Dipanen"' },
  { state: 'SECURITY_ISOLATION', pemicu: 'AI Anomaly Detection / Decoy mendeteksi intrusi atau node IoT terkompromi', aksi: 'Gateway mengisolasi node terdampak dari jaringan utama secara otomatis; aktuator aman lewat failsafe lokal & notifikasi insiden dikirim ke admin.', tombol: 'DITOLAK dari jalur jarak jauh/jaringan; hanya kontrol fisik terverifikasi di gateway.', layar: 'Merah Berkedip — "SECURITY ALERT: Node Terisolasi — Cek Jaringan"' },
];

export const KALIBRASI_PRD = [
  { id: 'ph', judul: 'Kalibrasi Sensor pH (2-Point / 3-Point Linear Regression)', rumus: 'pH = (m × V_pH) + c', isi: 'Probe dicelup bergantian ke buffer pH 4,01, pH 6,86 (atau 7,00), dan pH 9,18 (bilas akuades setiap perpindahan); sistem menghitung kemiringan (m) dan offset (c).' },
  { id: 'tds', judul: 'Kalibrasi & Kompensasi Suhu Sensor TDS (2% per °C)', rumus: 'V_comp = V_raw / (1 + 0,02 × (T − 25));  k = TDS_standar / TDS_terbaca', isi: 'Tegangan mentah dikoreksi suhu DS18B20, dikonversi ke ppm, lalu dikalikan faktor k (larutan standar 342 ppm atau 500 ppm).' },
  { id: 'do', judul: 'Kalibrasi Sensor DO', rumus: '1-point: udara jenuh 100% saturasi · 2-point: + larutan nol-oksigen (natrium sulfit 0 mg/L)', isi: 'Disertai kompensasi suhu air (T) dan salinitas untuk akurasi budidaya udang.' },
  { id: 'flow', judul: 'Kalibrasi Sensor Waterflow (Unit Pemisah Limbah)', rumus: 'Q (L/menit) = F_pulsa / K_flow', isi: 'Pengujian volume air terukur (mis. 1 liter) untuk menetapkan ambang debit minimal pemicu siklus anti-mampet.' },
];

export const RISIKO = [
  { risiko: 'Interferensi probe TDS merusak bacaan pH (ground loop)', dampak: 'Data pH kacau & salah dosing', mitigasi: 'Sequential Reading berbasis MOSFET pemutus VCC sensor TDS sebelum pembacaan pH.', skenario: 'sequentialOff' },
  { risiko: 'Saringan pemisah limbah mampet oleh endapan padat', dampak: 'Cairan POC tidak mengalir / meluap', mitigasi: 'Siklus closed-loop otomatis: waterflow deteksi debit turun → tutup motorized ball valve → aktifkan stirrer → buka katup.', skenario: 'mampetParah' },
  { risiko: 'Air di corong sudah habis (tersisa lumpur padat saja) sehingga waterflow terbaca rendah terus', dampak: 'Pengaduk berputar terus-menerus tanpa henti', mitigasi: 'Max Cycle Detection: setelah 2–3 siklus pengadukan debit tetap ~0, hentikan siklus, tutup katup, kirim notifikasi "Pupuk Padat Siap Dipanen".', skenario: null },
  { risiko: 'Tangki bahan baku POC penuh saat kolam perlu dikuras', dampak: 'Air limbah meluap', mitigasi: 'Sensor level/float switch di tangki POC menunda kuras otomatis (kunci pakan tetap aktif) dan memicu notifikasi pengosongan tangki.', skenario: 'tangkiPocPenuh' },
  { risiko: 'OS Linux MPU hang atau reboot saat pengurasan', dampak: 'Katup terbuka terus atau kunci pakan terlepas', mitigasi: 'Watchdog timer ESP32 membatasi durasi maksimal katup Drain (maks. 3 menit) & MCU STM32 mempertahankan lock fisik secara independen.', skenario: 'mpuHang' },
  { risiko: 'Serangan siber, akses ilegal, atau kebocoran data/IP pada perangkat IoT', dampak: 'Manipulasi aktuator pakan/aerasi atau kebocoran data tambak', mitigasi: 'Proteksi terpusat di Smart Security Gateway: Device DNA, traffic monitoring, AI anomaly detection, decoy, dan Automatic Network Isolation.', skenario: 'injeksiMqtt' },
  { risiko: 'Kegagalan sensor mendadak (nilai null / anomali) atau probe berlumut (biofouling)', dampak: 'Prediksi AI meleset & operator harus cek sensor satu per satu', mitigasi: 'Fault Detection + deteksi data datar + MQTT LWT otomatis mengirim notifikasi detail node/sensor rusak ke dashboard & layar lokal, ditambah Guided Calibration.', skenario: 'biofouling' },
  { risiko: 'Koneksi internet di area tambak terputus', dampak: 'Pemantauan cloud terhenti', mitigasi: 'Mode Dual Online/Offline menjaga seluruh otomasi dan kontrol lokal tetap berjalan dengan indikator "Offline" jelas di layar 3,5–5 inci.', skenario: 'internetPutus' },
  { risiko: 'Hambatan regulasi uji lab POC ritel & tingginya daya pengering pupuk padat', dampak: 'Biaya operasional membengkak & legalitas ritel terhambat', mitigasi: 'Fraksi cair dijual mentah secara B2B ke pabrik pengolah pupuk; pupuk padat dimanfaatkan langsung tanpa mesin pemanas/pengering.', skenario: null },
  { risiko: 'Keterbatasan anggaran komponen mahal (Sensor DO) sebelum pendanaan', dampak: 'Prototipe fisik belum lengkap saat tahap seleksi awal', mitigasi: 'Pengadaan sensor DO dijadwalkan pasca-pendanaan; tahap seleksi menggunakan demonstrasi Web Digital Twin + simulasi arsitektur.', skenario: null },
];

export const NON_FUNGSIONAL = [
  { judul: 'Mode Dual Online/Offline (Offline-First)', isi: '100% fungsi monitoring inti, inferensi AI kualitas air, Safety Interlock, kontrol pH/pakan, dan dashboard lokal (layar 3,5–5 inci) tetap beroperasi saat koneksi internet terputus.' },
  { judul: 'Keamanan Jaringan Terpusat', isi: 'Seluruh sensor & aktuator kolam beroperasi di jaringan lokal privat di belakang Smart Security Gateway tanpa eksposur langsung ke IP publik.' },
  { judul: 'Keandalan Deployment Web Cloud', isi: 'Web Digital Twin di-deploy pada Vercel atau Railway (auto-deploy dari GitHub, database terintegrasi, custom domain .my.id); hindari server lokal yang rentan restart tengah malam.' },
  { judul: 'Efisiensi Biaya AI', isi: 'Prioritas inferensi lokal (Edge AI) dan pemrosesan hemat biaya agar tidak bergantung penuh pada API AI eksternal yang mahal per permintaan.' },
  { judul: 'Ketahanan Lapangan & Skalabilitas Kolam', isi: 'Enclosure minimal IP65, saringan limbah stainless steel tahan korosi; mendukung prototipe 5×5 m hingga skala komersial ~6 m.' },
  { judul: 'Penguasaan Kode Modular', isi: 'Kode Python dan C++ disusun modular agar seluruh anggota tim menguasai setiap baris logika saat sesi tanya jawab panelis.' },
];

export const ROADMAP = [
  { tahap: 'Tahap 1 — Finalisasi Identitas & Proposal', waktu: 'Target: Minggu, tgl 15', fokus: 'Menentukan nama produk final pengganti NusaPond dan memfinalisasi nama tim IzinMendahului; menyusun proposal lengkap KLIKSTART 4.0 (teknis, keamanan siber, pemisah limbah otomatis, model bisnis TAM–SAM–SOM); mockup & deployment prototipe Web Digital Twin di Vercel/Railway.', status: 'Submisi Proposal Lengkap' },
  { tahap: 'Tahap 2 — Seleksi & Pitching KLIKSTART 4.0', waktu: 'Masa Seleksi & Pitching', fokus: 'Presentasi prototipe perangkat lunak (Digital Twin, simulasi Safety Interlock, simulasi arsitektur Security Gateway & siklus pemisah limbah, AI Prakiraan Cuaca), aktivasi custom domain .my.id (~Rp15.000), validasi model bisnis B2B/B2C di hadapan panelis.', status: 'Lolos Inkubasi & Pendanaan' },
  { tahap: 'Tahap 3 — Inkubasi & Realisasi Hardware', waktu: 'Pasca-Pendanaan', fokus: 'Pengadaan komponen fisik (Sensor DO ~Rp2–3 juta, layar gateway 3,5–5 inci, pemisah limbah corong + motorized ball valve + stirrer), perakitan prototipe kolam terpal cekung 5×5 m.', status: 'Prototipe Fisik Terintegrasi' },
  { tahap: 'Tahap 4 — Validasi Lapangan & Skala Komersial', waktu: 'Pasca-Inkubasi', fokus: 'Uji coba 1 siklus panen penuh bersama petambak mitra pada skala ~6 m, kalibrasi model AI pada data lapangan, validasi kerja sama B2B penyerapan bahan baku POC.', status: 'Validasi Riil & Siap Komersialisasi' },
];

export const KEPUTUSAN_TERBUKA = [
  { no: 1, judul: 'Nama Produk Final', isi: 'Pengganti nama lama "NusaPond" yang merepresentasikan akuakultur udang & ikan, AI, keamanan siber, dan ekonomi sirkular limbah.' },
  { no: 2, judul: 'Konfirmasi Nama Tim Final & Pembagian Peran', isi: 'Persetujuan nama IzinMendahului serta peran spesifik masing-masing dari 6 anggota tim.' },
  { no: 3, judul: 'Desain Detail Mekanisme Sirkulasi Aerator', isi: 'Spesifikasi pompa udara/batu aerator dan penempatan optimal untuk mendorong endapan ke titik tengah kolam cekung tanpa paddle wheel.' },
  { no: 4, judul: 'Verifikasi Perangkat Keras Smart Security Gateway', isi: 'Validasi performa Arduino Uno Q 4GB untuk traffic monitoring, AI anomaly detection, AI kualitas air, dan layar 3,5–5 inci secara simultan.' },
  { no: 5, judul: 'Finalisasi Model Bisnis (TAM, SAM, SOM & Mitra Awal)', isi: 'Angka final TAM–SAM–SOM, skema harga B2B/B2C, serta pemetaan awal pabrik pengolah pupuk potensial.' },
];

// Lima pilar demo Tahap 2 (pitching) — dipakai Mode Demo Juri
export const PILAR_DEMO = [
  { id: 'twin', judul: 'Digital Twin', tampilan: 'twin' },
  { id: 'interlock', judul: 'Simulasi Safety Interlock', tampilan: 'budidaya' },
  { id: 'keamanan', judul: 'Simulasi Arsitektur Security Gateway', tampilan: 'keamanan' },
  { id: 'limbah', judul: 'Siklus Pemisah Limbah', tampilan: 'limbah' },
  { id: 'cuaca', judul: 'AI Prakiraan Cuaca', tampilan: 'ai' },
];
