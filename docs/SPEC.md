# SPEC Pengembangan — Web Digital Twin "Akuakultur Cerdas" (KLIKSTART 4.0)

Dokumen kontrak bersama untuk semua pengembang (manusia/agen). Sumber kebutuhan: `PRD_KLIKSTART_4.0_Akuakultur_Cerdas.docx`
(isi terstruktur sudah disalin ke `src/data/prd.js` & `src/data/bom.js`). Nama produk **AquaSentra** adalah *nama kerja* (TBD) —
selalu ambil dari `src/config/brand.js`, jangan ditulis manual.

Aplikasi ini adalah **pengganti/penerus** demo lama `../aqualock-ai-main` (AQUA-LOCK AI): konsepnya mirip (React + simulator +
digital twin 3D + chatbot), tetapi **identitas, fitur, dan struktur kodenya baru** dan harus mengikuti PRD KLIKSTART 4.0.
Jangan menyalin file dari proyek lama; boleh membaca untuk inspirasi.

---

## 1. Tujuan & 5 pilar demo (PRD Tahap 2 — pitching)

1. **Digital Twin** (FR-16) — klaster kolam terpal cekung, node sensor, aktuator, gateway, unit pemisah limbah.
2. **Simulasi Safety Interlock** (FR-03..06) — FSM, kunci pakan redundan MPU+STM32+ESP32, tolak Manual Feed < 200 ms.
3. **Simulasi arsitektur Smart Security Gateway** (FR-08..12) — Device DNA, trafik, AI anomaly, isolasi otomatis, decoy, fault detection.
4. **Siklus pemisah limbah** (FR-19..21) — closed-loop anti-mampet + Max Cycle Detection → pupuk padat + POC B2B.
5. **AI Prakiraan Cuaca** (FR-17) — peringatan dini hujan deras/mendung ekstrem → aerasi & porsi pakan antisipatif.

Plus: layar gateway lokal 3,5–5" + Dual Online/Offline (FR-13..15), Pusat Notifikasi (FR-18), Guided Calibration (FR-07),
KPI (§3), arsitektur 5 lapisan (§4), BOM & kelayakan (§8), persona, roadmap.

## 2. Stack & aturan umum

- React 19.3 + Vite 6 (`vite-plugin-singlefile` → `dist/index.html` tunggal), three 0.170 + @react-three/fiber 9 + @react-three/drei 10, recharts 2.15.
  **Jangan menambah dependensi** tanpa alasan kuat (paket sudah terpasang di `node_modules`). Tidak ada TypeScript.
- **Tanpa panggilan jaringan saat runtime** (demo harus jalan offline). Semua AI berjalan lokal di browser (meniru Edge AI di gateway).
- Bahasa UI: **Bahasa Indonesia** (format angka id-ID: koma desimal, titik ribuan). Identifier domain berbahasa Indonesia (seperti kode lama), istilah teknis umum boleh Inggris.
- Semua angka asumsi wajib berlabel "asumsi simulasi" di UI/README; angka PRD dikutip apa adanya.
- Alamat IP publik contoh HANYA dari blok dokumentasi RFC 5737 (`192.0.2.x`, `198.51.100.x`, `203.0.113.x`). Jaringan lokal: `192.168.50.0/24`.
- Simulasi deterministik per seed: gunakan `buatRng(seed, label)` dari `src/sim/acak.js`; **jangan `Math.random()` di dalam src/sim**.
- Kode modular & berkomentar ringkas (PRD §9 "Penguasaan Kode Modular").

## 3. Struktur folder & kepemilikan

```
src/
  config/brand.js            identitas (nama kerja, tim, institusi) + PALET
  data/prd.js, data/bom.js   isi PRD terstruktur (JANGAN ubah angka)
  sim/
    konstanta.js             patokan bersama (profil komoditas, ambang, aktuator, limbah, jaringan, interval, DAFTAR_SKENARIO)
    acak.js                  RNG ber-seed
    kimia.js                 rumus kimia/sensor (Emerson NH3, DO jenuh, TDS, regresi, waterflow)
    notifikasi.js            NotifikasiHub (FR-18)
    engine.js                class Simulator (inti; menyusun modul di bawah)
    limbah.js                class UnitLimbah (FR-19..21)
    keamanan.js              class GerbangKeamanan (FR-08..12)
    cuaca.js                 class Cuaca (+ prakiraan AI FR-17)
  ai/
    risiko.js                evaluasi risiko NH3 (FR-04): NAMA_FITUR, prediksiRisiko(x), INFO_MODEL
    gbdt.js                  inferensi gradient-boosted trees (gaya XGBoost, dukung missing value)
    isolationForest.js       inferensi Isolation Forest (anomali jaringan, FR-09)
    prakiraan.js             model prakiraan cuaca (regresi logistik lokal)
    model/*.js               model hasil latih (diekspor skrip ml/)
  ui/                        primitif UI bersama (Ikon, Kartu, Lencana, StatTile, GrafikGaris, Segmen, Tabel, Modal, format.js, Logo)
  styles/                    tokens.css, base.css, komponen.css, shell.css
  views/<id>/                satu folder per tampilan (komponen + css sendiri)
  perangkat/                 emulator firmware ESP32, metadata 27 komponen BOM 8.2, spek UNO Q, tekstur layar TFT
  chat/                      Chatbot + Demo Juri
  App.jsx, main.jsx
firmware/                    aset firmware PRD: node-esp32 (sketch.ino, diagram.json, libraries.txt) & gateway-unoq (gateway_mpu.py, gateway_stm32.ino)
ml/                          skrip Node: dataset, pelatihan model, uji skenario
docs/SPEC.md                 dokumen ini
```

## 4. Kontrak simulasi (`sim` = instance `Simulator`)

### 4.1 Konstruktor & waktu
```js
const sim = new Simulator({ seed, skala: 'klaster'|'prototipe', konfigurasi: 'pascaHibah'|'praHibah', tangkiPocId: 'ibc'|'drum', docAwal: 45 })
sim.maju(detikSimulasi)   // dipanggil App tiap ±100 ms; langkah fisika internal 5 dtk
sim.t                     // detik sejak awal (mulai T_MULAI = Hari 1 06.00)
sim.jam, sim.hari, sim.doc  // getter; doc = Day of Culture
sim.versi                 // naik tiap perubahan
sim.skala, sim.konfigurasi  // objek dari SKALA / KONFIGURASI
sim.adaDo                 // konfigurasi.adaDo (Sensor DO terpasang?)
sim.opsiSistem            // { sequentialReading: true, autoLambat: true }
sim.saranKecepatan        // null | {nilai, alasan} — modul boleh menyarankan App memperlambat waktu (mis. saat serangan); App menerapkan lalu mengosongkan
```

### 4.2 Kolam (`sim.kolam[]` dikendalikan sistem; `sim.pembanding[]` = kembaran konvensional dgn cuaca & kejadian sama)
```js
{
  id, nama, kontrol, komoditasId, profil,           // profil = KOMODITAS[komoditasId]
  geom: { bentuk:'bundar'|'persegi', diameterM?, sisiM?, kedalamanM, luasM2, V0 },
  air: { ph, suhu, do, tan, lumpurKg, lumpurTengahPersen, volumeL, tdsDasar },   // KEBENARAN fisik (tersembunyi dari sistem)
  nh3,                                               // NH3 bebas sebenarnya (mg/L)
  biota: { jumlah, hidup, bobotG, biomassaKg, isiPerutKg, rasioPakan, mortalitasPersen },
  ukur: { ph, tds, suhu, do, levelCm, vPh, vTds, vDo },  // TERUKUR sensor (bisa null saat fault 'NULL'; do null bila !sim.adaDo)
  sensorFault: { ph:null|'NULL'|'EKSTREM'|'DATAR', tds, suhu, do, level },  // gangguan yang disuntik skenario
  ai: { risiko, porsi:{kode,faktor,label}, phPred, phDelta, anomali:'POLA_HARIAN'|'TURUN_ABNORMAL'|'NAIK_ABNORMAL', dataDatar, dataTidakValid, fitur:[7], t },
  fsm: { state, sub, alasan, masukT, siklus, timer },   // state ∈ STATE
  akt: { servo:boolean, aerator:'MATI'|'NORMAL'|'MAKS', drain, inlet, pompaUp, pompaDown, drainDtk },
  kunci: { mpu, stm32, node },                       // feed_lock redundan (FR-05)
  targetPh, trimPhAktif,                             // FR-03 semi-otomatis
  online, terisolasi,
  stat: { pakanJadwalKg, pakanDiberiKg, pakanTermakanKg, pakanTerbuangKg, kurasKali, volumeKurasL, kurasHarianL, dosingKali,
          tolakManual, jadwalDilewati, menitNh3Toksik, menitDoKritis, menitPhLuar, mortalitasEkor, energiAeratorKwh,
          limbahKeUnitL, limbahKeSelokanL },
  riwayat: [{ t, ph, tds, suhu, do, risiko, nh3, state, levelCm }],   // tiap 60 dtk simulasi, maks 4320
}
```

### 4.3 Modul (lihat file stub masing-masing untuk bentuk field lengkap)
- `sim.limbah` : `UnitLimbah` — `state ∈ STATE_LIMBAH`, `sub`, `corong{}`, `katupBawah{}`, `pengaduk{}`, `debit{lpm, frekuensiHz, kFlow, ...}`,
  `siklus{hitung, maks}`, `tangkiPoc{}`, `pupukPadat{}`, `statistik{}`, `riwayat[]`; method `bisaTerima(l)`, `terimaLimbah(l, kg, kolamId)`,
  `langkah(dt)`, `panenPadat()`, `jualPoc(l?)`, `aturTangki(id)`, `aturMaksSiklus(n)`, `kalibrasiFlow(pulsa, liter, detik)`, `skenario(nama)`, `ringkasan()`.
- `sim.keamanan` : `GerbangKeamanan` — `perangkat[]` (Device DNA), `lalulintas{riwayat[], ppsTotal, mbpsLan, paketDiblokir}`, `insiden[]`,
  `decoy{layanan[], tangkapan[]}`, `fault[]`, `serangan[]`, getter `ringkasan`; method `langkah(dt, info)`, `periksaSensor(kolam, t)`,
  `terisolasi(idPerangkat|idKolam)`, `izinkanPerintah(sumber, kolamId)`, `serang(jenis, target)`, `pulihkan(idPerangkat)`, `aturAmbang(x)`, `aturIsolasiOtomatis(b)`.
- `sim.cuaca` : `Cuaca` — `kondisi{}`, `prakiraan[24]`, `peringatan`, `akurasi{}`, `riwayat[]`, `model{}`; method `langkah(dt, t)`, `pengaruhKolam()`, `skenario(nama)`, `aturMusim(m)`.
- `sim.notif` : `NotifikasiHub` — `daftar[]`, `belumDibaca`, `tambah()`, `selesaikan(kunci)`, `tandaiDibaca(id)`, `tandaiSemuaDibaca()`, `hitungPerKategori()`, `saring()`, `dengarkan(f)`.
- `sim.gateway` :
  ```js
  { mpu:{status:'OK'|'HANG', hangSampai}, stm32:{status, kunciDipegang:[idKolam]},
    internet:{online, mbpsWan, mbpsLan, latensiMs}, cloud:{antrean, terkirim, terakhirSinkronT, platform:'Vercel', status:'TERSINKRON'|'MENGANTRE'|'MENGIRIM_ULANG'},
    led:{normal, peringatan, lockout, keamanan}, buzzer:{aktif, bisu, hitung, alasan}, layarId:'3.5'|'5' }
  ```
- `sim.mqtt[]` `{id,t,topik,arah,qos,retain,payload}` (terbaru di depan, maks 150) · `sim.log[]` · `sim.rpc[]` (Internal Bus MPU↔STM32 `{id,t,arah,metode,data}`).

**Konteks modul** (`ctx`, dibuat Simulator, diteruskan ke konstruktor modul):
`{ buatRng(label), waktu(), notif(obj), mqtt(topik, arah, payload, retain), log(level, teks, sumber), peristiwa(nama, data), sarankanKecepatan(nilai, alasan) }`.
Peristiwa dari modul ke engine: `ISOLASI_NODE {perangkatId, kolamId, alasan, insidenId}`, `PULIH_NODE {perangkatId, kolamId}`,
`LIMBAH_SIAP_TERIMA {}` (opsional), `CUACA_PERINGATAN {peringatan}` (opsional).

### 4.4 Method aksi Simulator (dipanggil UI/chatbot)
```js
sim.tekanPakanManual(idKolam, sumber:'fisik'|'dashboard'|'cloud') → { diterima, latensiMs, alasan, gram, kolam, jalur, sumber }
sim.terkunci(k) · sim.alasanKunci(k) · sim.porsiEfektif(k)
sim.aturTargetPh(idKolam, nilai) · sim.aturTrimPh(idKolam, aktif) · sim.aturKomoditas(idKolam, id)
sim.aturInternet(online) · sim.aturLayar(id) · sim.aturBisu(b) · sim.aturSequentialReading(b)
sim.skenario(nama, idKolam?)          // nama ∈ DAFTAR_SKENARIO (engine meneruskan ke modul cuaca/limbah/keamanan)
sim.terapkanKalibrasi(idKolam, jenis:'ph'|'tds'|'do', data) · sim.bacaLarutanStandar(idKolam, jenis, nilai, suhu) → tegangan/angka mentah
sim.panenPupukPadat() · sim.jualPoc(liter?) · sim.pulihkanNode(idPerangkat)
sim.kpi() → { penghematanPakanPersen, fcr:{sistem,pembanding}, mortalitasProyeksiPersen:{sistem,pembanding},
              interlock:{n, rataMs, maksMs, p95Ms, semuaDiBawah200}, f1Model, cakupanDnaPersen, eksposurPublik, faultTerdeteksi,
              errorPhPascaKalibrasi, fungsiOfflinePersen, limbahTeralihkanPersen, pocL, pupukPadatKg, pendapatanLimbahRp, biayaCloudRp }
```

## 5. Aturan perilaku (FSM PRD §7) — wajib dipenuhi engine

Prioritas state kolam: `SECURITY_ISOLATION` > `CLEANING` > `PH_RECOVERY` > `AERATION_ALERT` > `NORMAL`. Debounce 2 evaluasi AI (30 dtk).
- **NORMAL**: drain & dosing OFF (kecuali trim pH semi-otomatis kecil ≤ 1,5 dtk bila |pH−target| > toleransi), aerator NORMAL, pakan terjadwal × porsi AI (100%/50%).
- **AERATION_ALERT**: DO < `DO_WASPADA` *atau* `cuaca.peringatan` hujan deras/mendung ekstrem mulai ≤ 2 jam. Aerator MAKS, porsi 50%; bila DO < `DO_KRITIS` → kunci (0%) dan Manual Feed DITOLAK. Keluar saat DO ≥ `DO_PULIH` & peringatan selesai.
- **CLEANING**: TDS > 600 ppm atau risiko ≥ 0,70 (kecuali pemicunya pH tinggi → PH_RECOVERY dulu). Kunci pakan. Sub-langkah:
  `CEK_UNIT_LIMBAH` (`sim.limbah.bisaTerima`; float switch POC penuh / keranjang penuh → `DITUNDA` + notifikasi, kunci tetap) →
  `KURAS` (drain → `limbah.terimaLimbah` tiap langkah; master menutup ≤ 150 dtk/bukaan; **watchdog ESP32 180 dtk** sebagai cadangan;
  total kuras per kejadian ≤ 15–20% V0 diukur JSN-SR04T; corong penuh → `TAHAN`) → `ISI_ULANG` (inlet sampai level normal) →
  `ENDAPKAN` (5 mnt) → `EVALUASI` (ulang kuras / PH_RECOVERY / NORMAL).
- **PH_RECOVERY**: pH di luar rentang aman (dan tidak sedang kuras). Kunci pakan. `HITUNG_DOSIS` (AI: durasi proporsional ke `targetPh`,
  feed-forward prediksi pH 30 mnt, **maks 4 dtk/siklus**) → `DOSING` → `HOMOGENISASI` (10 mnt) → `EVALUASI` (histeresis keluar).
- **SECURITY_ISOLATION**: dipicu `ISOLASI_NODE`. Aktuator ke failsafe lokal (drain tutup, dosing off, aerator tetap NORMAL, jadwal pakan ditahan).
  Manual Feed: `dashboard`/`cloud` DITOLAK; `fisik` hanya bila kualitas air aman (kanal karantina terverifikasi). Keluar via `pulihkanNode`.
- Interlock: `terkunci(k)` true bila kunci MPU/STM32/node aktif, node offline, MPU hang (STM32 memegang), state CLEANING/PH_RECOVERY,
  AERATION_ALERT dgn DO kritis, atau sensor kritis tak valid (mode aman → porsi maks 50%, bukan kunci). Penolakan Manual Feed: latensi jalur
  `fisik` ≈ 2–8 ms (interrupt STM32), `dashboard` ≈ 25–70 ms (WebSocket LAN), `cloud` ≈ 90–180 ms — **semua < 200 ms** — buzzer `hitung++`, servo diam, event MQTT.
- **MPU hang** (`mpuHang`): AI/dashboard/cloud berhenti 6 mnt; STM32 mempertahankan kunci; ESP32 mengunci lokal bila heartbeat hilang > 60 dtk; watchdog menutup drain.
- **Offline** (`internetPutus`): seluruh FSM/interlock/limbah/keamanan lokal tetap jalan; `cloud.antrean` bertambah; saat online kembali antrean dikirim bertahap; notifikasi koneksi.
- **Fault detection** (FR-12, di modul keamanan): null, ekstrem (pH ∉ [0,14], suhu ∉ [0,45], TDS ∉ [0,3000], DO ∉ [0,20], level ∉ [0, kedalaman+20 cm]), datar (simpangan pH < 0,005 selama ≥ 60 mnt), LWT putus → notifikasi `perangkat` berisi kolam, sensor, jenis, saran.

### 5.1 Target perilaku (diuji `ml/uji_skenario.mjs`, mode klaster, seed default)
1. 48 jam tanpa skenario: semua kolam terkendali NORMAL ≥ 97% waktu; pH 7,4–8,3 berosilasi harian; DO 4,6–8 mg/L (terendah menjelang subuh);
   suhu 26–31 °C; TDS 280–520 ppm; risiko NH3 < 0,4; tidak ada kunci pakan.
2. `pakanBerlebih` (kolam 2): CLEANING dalam ≤ 3 jam → ≥ 2 bukaan drain ke unit limbah → NORMAL dalam ≤ 8 jam; unit limbah menjalankan
   ≥ 1 siklus WASTE_ANTI_CLOGGING dan berakhir di SLUDGE_HARVEST_READY (Max Cycle Detection); kembaran konvensional membuang lebih banyak pakan.
3. `hujanDeras`: peringatan prakiraan muncul ≥ 60 mnt sebelum hujan → AERATION_ALERT antisipatif; saat hujan pH turun ≥ 0,4 & suhu turun ≥ 2 °C;
   bila pH < PH_MIN → PH_RECOVERY dengan pH-Up; pulih setelah hujan.
4. `aeratorMati`: DO < 4 → AERATION_ALERT; DO < 3 → kunci & Manual Feed ditolak; dipulihkan → NORMAL.
5. `bloomAlga`: pH siang > PH_MAX → PH_RECOVERY pH-Down (siklus ≤ 4 dtk), kembali NORMAL.
6. `mpuHang` saat KURAS: drain tertutup oleh watchdog ≤ 180 dtk; kunci tetap aktif sepanjang hang.
7. `injeksiMqtt` kolam 2: isolasi otomatis ≤ 30 dtk simulasi; kolam 2 SECURITY_ISOLATION; Manual Feed dashboard ditolak; `pulihkanNode` → kembali.
8. Manual Feed saat terkunci: semua latensi < 200 ms.
9. `internetPutus` 2 jam: FSM tetap berjalan, antrean cloud > 0, lalu terkirim habis setelah online.
10. Model NH3: F1 data uji ≥ 0,88 (dilaporkan di `INFO_MODEL.metrik`).

## 6. Arsitektur UI

- **App shell** (`src/App.jsx`): membuat `Simulator` (useRef), loop `setInterval` 100 ms → `sim.maju(dtNyata × kecepatan)`; state `tick`
  diperbarui ±4 Hz untuk re-render. Kecepatan dari `KECEPATAN`. Jeda/lanjut, reset (seed baru), ganti skala/konfigurasi (buat ulang sim),
  timelapse 24 jam/7 hari, penerapan `sim.saranKecepatan` bila `opsiSistem.autoLambat`.
- **Routing hash**: `#/twin`, `#/budidaya`, `#/ai`, `#/keamanan`, `#/limbah`, `#/gateway`, `#/perangkat`, `#/kalibrasi`, `#/notifikasi`, `#/bisnis` (default `twin`).
- **Tata letak**: sidebar kiri (brand + navigasi ber-ikon + titik status), header atas (judul halaman, jam simulasi Hari/DOC/jam, chip cuaca,
  chip internet Online/Offline + Mbps, chip keamanan, lonceng notifikasi + jumlah belum dibaca, play/pause, kecepatan, menu lain).
  < 900 px: sidebar menjadi bar navigasi bawah, grid menumpuk (web responsif — PRD).
- **Props tiap tampilan**: `export default function XxxView({ sim, tick, aksi, idKolam })` — baca langsung dari `sim`, panggil method `sim.*`, lalu `aksi.segarkan()`.
- **`aksi`** (dari App): `navigasi(id)`, `pilihKolam(id)`, `aturKecepatan(v)`, `jeda()`, `lanjut()`, `segarkan()`, `bukaNotifikasi()`,
  `tutupNotifikasi()`, `bukaChat(teks?)`, `reset()`, `aturSkala(id)`, `aturKonfigurasi(id)`, `timelapse(jam)`, `toast({level, judul, isi})`,
  `jalankanDemo()`, `hentikanDemo()`, serta nilai baca `kecepatan`, `jalan`, `tampilan`.
- **Registry**: `src/views/index.js` mengekspor `TAMPILAN = [{ id, label, ikon, Komponen }]`. Agen tampilan hanya mengisi file miliknya.
- **CSS**: token di `src/styles/tokens.css`. Tiap tampilan memakai prefiks kelas sendiri `.v-<id>-…` di `src/views/<id>/<id>.css`
  (import dari komponennya). Komponen bersama memakai kelas di `komponen.css`. Jangan menulis CSS global di file tampilan.

### 6.1 Sistem visual
- **Palet wajib**: `--hijau #87A646`, `--biru #0E75BB`, `--teal #21979F`, `--toska #00969B` (+ tint/shade turunannya). Biru = merek/air/teknologi,
  hijau = kesehatan/normal/ekonomi sirkular, teal/toska = aksen & data.
- **Warna status PRD §7** (hanya untuk lencana/LED/indikator): `--st-normal` hijau, `--st-aerasi` kuning-oranye, `--st-cleaning` merah,
  `--st-ph` oranye, `--st-limbah` biru, `--st-panen` ungu, `--st-keamanan` merah berkedip, `--st-netral` abu. Selalu sertakan teks/ikon (bukan warna saja).
- Permukaan terang bersih (latar kehijauan sangat muda), kartu putih, sudut 14–18 px, bayangan lembut; angka `tabular-nums`; font Sora (judul) & Inter (isi) dengan fallback sistem.

### 6.2 Tampilan (Fase 2) — isi minimum
| id | label | konten wajib |
|---|---|---|
| `twin` | Digital Twin | Adegan 3D R3F klaster (4 kolam bundar Ø6 m / 1 kolam persegi 5×5 m), air berwarna sesuai status, gelembung aerator & arus melingkar ke titik tengah, endapan tengah, node ESP32 + rak probe (pH, TDS, DS18B20, DO, JSN-SR04T), auto-feeder + pelet, pipa drain → unit corong (saringan, motorized ball valve, waterflow, stirrer berputar) → tangki POC & wadah pupuk padat, inlet, Master Gateway (layar 3,5–5", 4 LED, buzzer), paket Wi-Fi/MQTT beranimasi, node terisolasi bercincin merah, ikon cloud (putus saat offline), hujan/awan/siang-malam. Klik kolam = pilih; panel ringkas kolam terpilih + KPI melayang. |
| `budidaya` | Budidaya & Interlock | Kartu per kolam (DO/pH/TDS/suhu/level, risiko, porsi, state, kunci 3 lapis), matriks FSM §7 yang menyorot state aktif, uji Manual Feed (fisik/dashboard/cloud) + histogram latensi < 200 ms, kontrol target pH semi-otomatis (FR-03) + log dosing, animasi Sequential Reading (FR-02) + toggle, aerasi & DO (FR-01/06), jadwal pakan & pembanding konvensional, grafik riwayat, panel skenario air. |
| `ai` | AI & Cuaca | Model NH3: metrik (F1, presisi, recall, confusion), feature importance, uji "bagaimana jika" 7 fitur (termasuk DO/tanpa DO), kurva risiko vs pH. AI Prakiraan Cuaca: kondisi kini, strip 24 jam, peringatan dini + dampak (ΔpH, Δsuhu, ΔDO) + rekomendasi, akurasi prakiraan, catatan hemat biaya (tanpa API berbayar). |
| `keamanan` | Keamanan Siber | Inventaris Device DNA, monitor trafik (pps, Mbps), skor anomali per perangkat (Isolation Forest), timeline insiden & isolasi otomatis, decoy/honeypot + tangkapan, fault detection, tombol simulasi serangan, indikator 0 eksposur IP publik, tombol Pulihkan. |
| `limbah` | Unit Limbah | Penampang SVG animasi corong (Gambar 3): cairan, endapan, saringan, katup bawah, waterflow (Q = F/K), stirrer; diagram alir 6 langkah yang menyala sesuai state; penghitung siklus (Max Cycle 2–3); grafik debit; tangki POC + float switch; wadah pupuk padat; panen & jual B2B; skenario mampet/tangki penuh. |
| `gateway` | Gateway Lokal | Mockup layar TFT 3,5" (480×320) / 5" (800×480) berisi status multi-kolam, badge FSM, LED Normal/Warning/Lockout/Security Alert, Online/Offline + Mbps, status limbah & keamanan; panel fisik (tombol Manual Feed per kolam, mute buzzer, LED, buzzer); toggle internet (Dual Online/Offline) + antrean sinkron cloud; log Internal Bus RPC MPU↔STM32; skenario MPU hang; tautan langsung ke UNO Q 3D. |
| `perangkat` | Perangkat & Skematik | 3 ruang 3D R3F (Node Kolam 3D + X-Ray Wiring + Corong Limbah, Skematik ESP32 27 part BOM 8.2 dari `firmware/node-esp32/diagram.json`, dan Master Gateway UNO Q 4GB Dual-Brain + TFT 3,5–5" + 4 LED FR-15); dual sumber data Live Klaster (sinkron Simulator) & Bench/HIL (slider sensor + preset semua state PRD §7); serial monitor & penampil kode firmware (`firmware/`). |
| `kalibrasi` | Kalibrasi | Wizard pH 2/3-point (4,01/6,86/9,18 → m, c, R², galat ≤ ±0,15), TDS (342/500 ppm + kompensasi suhu → k), DO (1/2-point), waterflow (uji 1 L → K_flow); simpan `calibration.json` per kolam (localStorage + pratinjau JSON); deteksi drift/datar. |
| `notifikasi` | Notifikasi | Pusat notifikasi terpadu: filter kategori & level, tandai dibaca, ringkasan per kategori, aksi cepat (lompat ke tampilan terkait). Juga komponen laci `LaciNotifikasi.jsx` untuk header. |
| `bisnis` | Bisnis & Arsitektur | KPI §3 dengan nilai langsung dari `sim.kpi()`, arsitektur 5 lapisan + dual-brain + topik MQTT live, BOM 8.1–8.3 + kelayakan 8.4, kalkulator BEP interaktif (asumsi berlabel), proposisi nilai, ruang lingkup, persona, roadmap, keputusan terbuka. |

Chatbot (`src/chat/`): asisten lokal berbasis aturan (tanpa API) — tanya status, beri pakan, set target pH, picu skenario, putus internet,
panen/jual, prakiraan cuaca, navigasi. **Demo Juri**: urutan ±3 menit melewati 5 pilar (navigasi + skenario + narasi).

## 7. Pengujian
- `npm run uji` → `node ml/uji_skenario.mjs`: menjalankan skenario §5.1 tanpa UI dan mencetak LULUS/GAGAL per target.
- `npx vite build` harus sukses tanpa error. Tidak boleh ada error konsol saat membuka tiap tampilan.
