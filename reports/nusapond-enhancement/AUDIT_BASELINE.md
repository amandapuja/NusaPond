# AUDIT BASELINE — NusaPond (Digital Twin Akuakultur)

- Repo: `/home/syahrivalputra/work/nusapond`, branch `main`, commit `f482c18` ("V.1.0").
- Lingkup: seluruh `src/` (22.122 baris JS/JSX), fokus `src/views/twin/Adegan.jsx` (1.148 baris).
- Status: **audit baca-saja**. Tidak ada file repo yang diubah, tidak ada `npm install` / `npm run build`.
- Metode bukti: (a) pembacaan kode, (b) hitung statis tag JSX, (c) pengukuran runtime modul `src/sim/*` dengan Node 20.19.2 di host audit (ARM/Raspberry Pi). Angka absolut sim di host ini ±5–10× lebih lambat dari laptop; yang dipakai adalah **rasio dan ambang**, bukan nilai absolut.
- Baseline build (ukuran/waktu `dist/index.html`) diukur terpisah oleh `baseline_build.ps1` di mesin Windows — tidak termasuk dokumen ini.

---

## 1. Peta komponen

### 1.1 Rantai render

`src/main.jsx:11-13` → `App` (`src/App.jsx:29`) → registry tampilan (`src/views/index.js:16-27`, semua view diimpor eager, bukan `lazy`) → `TwinView` (`src/views/twin/TwinView.jsx:118`) → `Adegan` di-`lazy()` (`TwinView.jsx:19`, dipakai `TwinView.jsx:137-147`) → `<Canvas>` (`Adegan.jsx:1092-1097`).

- `Canvas`: `camera={{position: awal.pos, fov: 44}}`, `dpr={[1, 1.75]}`, `gl={{antialias:true, ACESFilmic, exposure 1.05}}` (`Adegan.jsx:1092-1096`). **Tanpa** prop `shadows`, `frameloop`, atau `performance` → render loop kontinu 60 fps, shadow map mati.
- Karena `shadows` mati, seluruh `castShadow`/`receiveShadow` di scene (mis. `Adegan.jsx:508, 620, 643, 1076`) adalah **no-op** (atribut tetap ada, tidak berefek).
- Semua isi scene dibungkus `KonteksLabel.Provider` (`Adegan.jsx:1098-1143`); lapisan label DOM dirender **di luar** Canvas (`Adegan.jsx:1145`).
- `TwinView` juga merender HUD (legenda, bar kamera, KPI, panel kolam) sebagai sibling overlay: `TwinView.jsx:153-229`.

### 1.2 Komponen di `Adegan.jsx`

| Komponen | Baris | Peran | `useFrame` |
|---|---|---|---|
| `useRegistrasiLabelTwin` | 37-67 | registry label (Map + versi) | – |
| `ProyektorLabelTwin` | 69-91 | proyeksi world→screen tiap frame | 1 |
| `LapisanLabelTwin` | 93-119 | tombol DOM label | – |
| `Label3D` | 121-138 | anchor `<group>` + registrasi | – |
| `tataLetak` (export) | 141-151 | posisi 4 kolam/limbah/gateway | – |
| `presetKameraTwin` (export) | 153-179 | preset posisi kamera | – |
| `radiusKolam` / `warnaAir` | 181-194 | turunan geometri & warna | – |
| `KameraTerbang` | 197-238 | fly-to + OrbitControls | 1 |
| `BiotaKolam` | 241-320 | udang (12) / ikan (9) berenang | 1 |
| `PermukaanAir` | 323-358 | gelombang vertex + pusaran | 1 |
| `Gelembung` | 361-411 | 84 partikel aerator + 3 batu | 1 |
| `Arus` | 413-445 | 52 partikel arus melingkar | 1 |
| `AutoFeeder3D` | 448-533 | hopper, 36 pelet, gembok interlock | 1 |
| `DosingKolam3D` | 536-577 | 2 botol + 5 tetes | 1 |
| `CincinIsolasi` | 579-593 | cincin karantina berdenyut | 1 |
| `Kolam3D` | 596-735 | komposisi 1 kolam | – |
| `PipaDrain` | 738-776 | TubeGeometry + 10 partikel | 1 |
| `UnitLimbah3D` | 779-894 | corong, stirrer, POC, pupuk | 1 |
| `Gateway3D` | 897-945 | box UNO Q, LED, buzzer | 1 |
| `Awan3D` | 947-972 | cloud + status online | – |
| `Paket` | 974-997 | bola data antar-node | 1 |
| `Hujan` | 1000-1026 | 950 titik hujan | 1 |
| `AwanLangit` | 1028-1046 | 5 grup awan berputar | 1 |
| `Langit` | 1048-1072 | background/fog/3 lampu | – |
| `Tanah` | 1074-1081 | plane 240×240 | – |
| `Adegan` (default) | 1083-1148 | Canvas + komposisi 4 kolam | – |

Canvas lain di aplikasi: `PerangkatView.jsx:405-409` dengan `shadows`, `dpr={[1,2]}`, `powerPreference:'high-performance'`, dan tiga scene yang dipasang kondisional per `ruang` (`PerangkatView.jsx:167-198`).

---

## 2. Kerja per-frame

15 pemanggilan `useFrame` (baris 71, 212, 253, 329, 377, 423, 461, 546, 581, 751, 796, 906, 978, 1008, 1031; hitungan grep 16 termasuk baris `import` di 12). Prioritas default 0 → **semua jalan setiap frame render** (60 fps ⇒ ±900 pemanggilan/detik). **Tidak ada satu pun `useFrame` yang memanggil `setState`** (satu-satunya jalur state adalah `LapisanLabelTwin` lewat registry, §4).

| Baris | Kerja per frame | Alokasi objek baru? | Frek. |
|---|---|---|---|
| 71-89 | proyeksi 7 label: `getWorldPosition`+`project`+`toFixed(1)`×2+`style` | 2 string/label, `vec` dipakai ulang | 60/s |
| 212-222 | lerp kamera + `controls.update()` saat transisi | tidak | 60/s (aktif saja) |
| 253-269 | 12/9 biota: mutasi `position`, `rotation`, `children[1].rotation` | tidak (seed di `useMemo` 245-251) | 60/s |
| 329-345 | **513 vertex air** + `computeVertexNormals()` + pusaran | tidak, tapi normals kerja berat | 60/s ×4 kolam |
| 377-394 | 84 gelembung: tulis posisi, `needsUpdate` | tidak | 60/s ×4 |
| 423-438 | 52 partikel arus | tidak | 60/s ×4 |
| 461-500 | 36 pelet (hanya saat servo), gembok lerp+getar, kilat opacity | tidak | 60/s ×4 |
| 546-555 | 5 tetes dosing | tidak | 60/s ×4 |
| 581-585 | skala cincin isolasi | tidak | 60/s ×4 |
| 751-761 | 10 partikel pipa: `kurva.getPointAt()` lalu `position.copy` | **10 `Vector3` per pipa per frame** (`getPointAt` tanpa target, baris 758) | 60/s ×4 = 40 alok/frame |
| 796-805 | stirrer + 6 partikel POC | tidak | 60/s |
| 906-910 | LED kedip + skala buzzer | tidak | 60/s |
| 978-990 | paket data: `lerpVectors` + `material.color.set` | tidak | 60/s ×6 |
| 1008-1019 | maks 950 titik hujan: loop + `setDrawRange` + `needsUpdate` | tidak | 60/s saat hujan |
| 1031 | rotasi awan | tidak | 60/s |

Catatan penting:
- Biaya air (`Adegan.jsx:324-340`): `RingGeometry(0.02, r-0.03, 56, 8)` = 57×9 = **513 vertex**, 896 segitiga; setiap frame menulis 513 z lalu `computeVertexNormals()` (three membuat beberapa `Vector3` kerja internal per pemanggilan). 4 kolam ⇒ ±2.052 vertex + 3.584 segitiga normal per frame, ±123k/±215k per detik.
- `PermukaanAir` membuat geometry sendiri + `dispose()` benar (`324-325`), jadi tidak bocor; yang mahal adalah **recompute normals tiap frame**, bukan pembuatan geometry.
- Semua buffer partikel (gelembung, arus, pelet, hujan, POC) memakai `Float32Array` yang dipakai ulang (`364-374, 416-421, 456-459, 1003-1007`) — praktik bagus, tidak ada GC per frame dari situ.
- Satu-satunya alokasi per frame yang terukur di kode: string `toFixed` label (14 string/frame) dan `Vector3` dari `getPointAt` (40/frame, `Adegan.jsx:758`).

---

## 3. Geometri & material

Hitung statis tag JSX (`<mesh` literal = 65 di `Adegan.jsx`), lalu dikalikan `.map`/kondisi state:

| Sumber | Instance saat render |
|---|---|
| 1 kolam udang (`Kolam3D` 596-735 + anak) | **±111** (dinding 1, ring 2, tiang 16, ring atas 1, kerucut dasar 1, 3 circle dasar, air+pusaran 2, biota 12×5=60, batu aerator 3, cincin isolasi 1, node 8, feeder 5, dosing 7, inlet 1) |
| 1 kolam ikan (nila_salin) | ±69 (biota 9×2=18) |
| 4 kolam klaster | **±402** (3 udang ×111 + 69) + 2-3 kondisional (ring pilih, aliran inlet) |
| `UnitLimbah3D` | 26 |
| `Gateway3D` | 9 |
| `Awan3D` / `AwanLangit` / `Tanah` | 6 / 15 / 1 |
| `PipaDrain` ×4 | 44 (1 tube + 10 bola per pipa) |
| `Paket` ×6 | 6 |
| **Total scene twin** | **±505–515 mesh** + 14 objek `points` ⇒ ±520 draw call/frame |

- **Tidak ada instancing** di `Adegan.jsx` (0 `instancedMesh`). Bandingkan `SceneKolam.jsx:242` dan `:651` (gelembung & pelet `instancedMesh`) serta `bagian3d.jsx:298`.
- **Satu material per mesh**: 66 tag material literal (`<meshStandardMaterial>`/`<meshBasicMaterial>`), ±505 instance material unik; tidak ada material/geometry yang dibagi antar mesh. Tidak ada cache geometry di level modul.
- Geometri dibuat ulang tiap render (bukan sekadar reconcile):
  - `PipaDrain` 739-746: `new CatmullRomCurve3(...)` + `new TubeGeometry(kurva, 44, 0.075, 8)` di dalam `useMemo` dengan dependensi `[dari, ke]`, sementara `dari`/`ke` berasal dari `tataLetak(sim)` yang **selalu mengembalikan array baru** (`Adegan.jsx:1084` → `144-150`). ⇒ 4 tube (masing-masing 45×9 = 405 vertex) dibangun + di-`dispose` **4×/detik** (±16 geometry/detik, ±6.500 vertex/detik di-upload ulang).
  - `Paket` 976-977: 2 `Vector3` per paket per render (6 paket) — alokasi kecil tapi sia-sia.
  - `warnaAir` 187-194: 3 `new THREE.Color` per kolam per render (termasuk parsing string `'#7C8A38'`), 12/render.
  - `Langit` 1054-1056: 3 `new THREE.Color` + array `args` baru per render; `<color>`/`<fog>` di-set ulang tiap 250 ms.
  - `UnitLimbah3D:827`: 2 `new THREE.Color` di dalam prop JSX (per render).
- Semua geometry yang dimiliki komponen di-dispose (`325`, `746`) — tidak ada kebocoran, hanya churn.

---

## 4. Label 3D

Mekanisme (bukan drei `<Html>`): registry `Map` + versi (`Adegan.jsx:37-67`), proyektor menulis style DOM tiap frame (`69-91`), tombol DOM dirender di layer absolut (`93-119`, CSS `twin.css:7-13`), anchor 3D mendaftar/update (`121-138`).

- Jumlah label: **7** — 4 kolam (`Adegan.jsx:724-732`), Unit Limbah (`885-891`), Gateway (`936-942`), Cloud (`963-969`).
- Setiap frame, untuk **setiap** label: `getWorldPosition` → `project` → cek z → tulis `style.display` **dan** `style.transform` (`80-87`). ⇒ 7 × 60 = **420 penulisan style/detik**, ±840 string `toFixed(1)`/detik. `display` ditulis ulang walau nilainya sama (baris 86) → memicu style recalc; `transform` relatif murah (compositor), `display` tidak.
- Proyektor tetap iterasi 7 label walau toggle "Label 3D" mati (`label=false`) — hanya berhenti di `el.style.display='none'` (`80`).
- Re-render lapisan label: `perbarui()` membandingkan teks/nada/terpilih (`52-58`) lalu `setVersi` (`95-98`) — hanya saat berubah. `sub` kolam memuat `pH.toFixed(1)` (`728`); nilai ukur diperbarui tiap 30 detik simulasi (`engine.js:540`, `INTERVAL.EVAL_AI_DTK=30`) ⇒ pada 60× pembaruan ±2×/detik per kolam, dan label ikut re-render hanya bila string berubah.
- Risiko korektnes (bukan perf): React menulis `style={{display:'none'}}` saat re-render (`110`), sedangkan proyektor menulis `display` tiap frame. Setelah commit React, label bisa berkedip 1 frame; `ref` callback juga di-set `null` lalu `el` pada tiap re-render (`106`).

---

## 5. State & re-render

Sumber `setState` berfrekuensi tinggi:

| Sumber | Baris | Frekuensi | Dampak |
|---|---|---|---|
| `setTick(x=>x+1)` | `App.jsx:83` | tiap 250 ms (4/s) | **re-render seluruh App**: Sidebar, Header, view aktif, `LaciNotifikasi`, `Chatbot`, `TumpukanToast` |
| `tick` diteruskan ke `Adegan` | `TwinView.jsx:141` | 4/s | seluruh subtree R3F (±505 elemen) direkonsiliasi 4×/detik; **tidak ada `React.memo`** di seluruh `src/` (grep `memo(` = 0) |
| `setBooting` (progres 100 ms) | `App.jsx:156-165` | 10/s selama booting | re-render App + `perbaruiBootingKomoditas` |
| `setVersi` label | `Adegan.jsx:94-98` | ±2/s per kolam | re-render 7 tombol label |
| toast `setDaftar` | `Toast.jsx:51` | per toast (≤1/900 ms) | re-render App (state di App) |
| `setNarasi([...n, …])` | `App.jsx:256` | per langkah tur (9 langkah, `chat/demo.js:13`) | array narasi direset hanya saat tur dimulai (`App.jsx:190`); prop baru dikirim ke `Chatbot` (`App.jsx:349`) |

Dependency array tidak stabil / efek berat:

- `useAntrianToast` mengembalikan **objek baru setiap render** (`Toast.jsx:76`). Objek itu masuk dependensi `aksi` (`App.jsx:240`), sehingga `aksi` selalu identitas baru ⇒ `bangunUlang` (`112-120`), `selesaikanBooting` (`122-133`), dan efek interval booting (`153-167`, dependensi `selesaikanBooting`) **di-reset setiap render 250 ms** selama booting.
- `LaciNotifikasi` memasang/melepas listener `keydown` setiap `aksi` berubah (`LaciNotifikasi.jsx:11-16`) — saat laci terbuka, ini terjadi 4×/detik.
- `_pemanasan()` berjalan sinkron di konstruktor (`engine.js:178`, isi `1235-1281`): **2,2–2,6 detik** terukur di host ini, memblokir first paint. `bangunUlang`/`reset`/ganti skala/konfigurasi membuat `Simulator` baru (`App.jsx:32, 113`) ⇒ freeze yang sama berulang.
- `GrafikGaris` tidak di-`memo` (`GrafikGaris.jsx:116`): setiap `tick` recharts menghitung ulang skala/axis (`128-171`, `248-343`) walau data tidak berubah. `data` di `BudidayaView.jsx:275` adalah referensi array yang sama, kompensasi lewat dependensi `panjang` (`GrafikGaris.jsx:150`).
- Efek tur (`App.jsx:243-260`) sengaja memakai dependensi `[demo?.i, demo?.mulai]` dengan komentar eslint-disable — bukan bug, tapi memanggil `segarkan()` + `setNarasi` tiap langkah.

---

## 6. Simulasi

- **Timer terpisah dari frame 3D.** `setInterval(…, 100)` di `App.jsx:58-84`; tidak ada `useFrame` yang memajukan simulasi. Ini pemisahan yang benar.
- Engine melangkah pada `INTERVAL.LANGKAH_DTK = 5` detik simulasi (`konstanta.js:463-465`), dengan akumulator sisa (`engine.js:230-240`): `maju(detik)` menjalankan `while (this._sisa >= 5) langkah(5)`.
- Di dalam `langkah()` (`engine.js:242-263`): cuaca, gateway, 4 kolam, 4 kolam pembanding, limbah, keamanan (jika MPU OK), lalu evaluasi AI tiap 30 dtk simulasi (`258`), sinkron cloud tiap 60 dtk (`259`), catat riwayat tiap 60 dtk (`260`).
- Kecepatan: default `KECEPATAN_DEFAULT = 60` (`konstanta.js:498`), pilihan 1–3600× (`491-497`). Timelapse memakai 7200× / 36000× (`App.jsx:221`) — di luar daftar `KECEPATAN`, tapi tetap berlabel lewat fallback `labelKecepatan` (`ui/shell/Header.jsx:20-26, 137`).
- **Tidak ada back-pressure**: `maju()` dijalankan sinkron di dalam callback interval; bila biaya > 100 ms, antrean callback menumpuk dan main thread diblokir (React + R3F ikut kelaparan).
- Engine **tidak** memicu re-render React. UI hanya tahu lewat `setTick` 250 ms; `sim.versi` (`engine.js:239`) tidak pernah dilanggan. Konsisten, tapi berarti data di layar bisa tertinggal hingga 250 ms dari state simulasi.
- Riwayat: `push` + `shift` pada array maks 4320 (`engine.js:1191-1203`, `konstanta.js:466`) — `shift()` O(n) pada 4320 elemen × 8 kolam; pada 36000× ini terjadi ±600×/detik per kolam.
- `kpi()` menyalin + mengurutkan `latensiInterlock` tiap panggilan (`engine.js:1355`), dipanggil tiap render `TwinView` (`TwinView.jsx:122`).

### 6.1 Pengukuran runtime (host audit, Node 20.19.2)

| Metrik | Hasil |
|---|---|
| `new Simulator({klaster, pascaHibah})` total | **3,0–3,7 dtk** (init dasar 0,43 dtk + `_pemanasan` 2,2–2,6 dtk) |
| `langkah(5)` (8 kolam: 4 twin + 4 pembanding) | **3,9 ms** |
| Throughput tight-loop | **±1.280 detik simulasi / detik nyata** (0,78 ms per detik simulasi) |
| `_evaluasiSemua()` (4 kolam, AI) | **4,8 ms** per evaluasi 30 dtk |
| `keamanan.langkah(5)` | 1,7 ms = **±28% biaya langkah** (8 perangkat, `keamanan.js:558-603`) |
| `langkahAir` 8 kolam | ±10% |
| `_catatRiwayat()` / `kpi()` / `limbah.ringkasan()` / `keamanan.ringkasan` | 0,08 / 0,38 / 0,16 / 0,06 ms |

Beban per callback 100 ms (sim saja, tanpa React/R3F):

| Kecepatan | Langkah/callback | Perkiraan biaya | Status |
|---|---|---|---|
| 60× (default) | 1,2 | ±5–10 ms | aman |
| 600× | 12 | ±47 ms + evaluasi | frame drop |
| 3600× | 72 | ±280 ms | 2,8× di atas anggaran |
| 7200× (timelapse 2 hari) | 144 | ±560 ms | tersendat berat |
| 36000× (timelapse ≥48 jam) | 720 | **1,4–2,8 dtk** (terukur `maju(3600)` = 1.422 ms) | long task, UI beku |

---

## 7. Sepuluh bottleneck paling mungkin (berurut bukti)

1. **Timelapse/kecepatan tinggi memblokir main thread.** `engine.js:230-240` (`while` sinkron) dipanggil dari `setInterval` 100 ms (`App.jsx:58-84`), dengan 7200×/36000× di `App.jsx:221`. Terukur 1,4 dtk untuk satu panggilan `maju(3600)`; pada 600× saja sudah ±47 ms per callback (anggaran frame 16,7 ms). Dampak: seluruh UI + 3D membeku, bukan sekadar lambat.
2. **Normal air dihitung ulang tiap frame.** `Adegan.jsx:329-340`: 4 × 513 vertex + `computeVertexNormals()` per frame (896 segitiga/kolam). Biaya CPU murni, skalanya dengan jumlah kolam, dan tidak diperlukan setiap frame.
3. **±505 mesh & ±505 material tanpa instancing.** `Adegan.jsx:273-317` (biota 60 mesh/kolam udang), `631-636` (16 tiang), `696-701` (5 probe), `849-854` (6 partikel POC), `1000-1026` (hujan). ±520 draw call/frame pada 60 fps ≈ 31k draw call/detik; tidak ada `instancedMesh` (bandingkan `SceneKolam.jsx:242`).
4. **Rekonsiliasi seluruh subtree R3F 4×/detik.** `App.jsx:83` → `TwinView.jsx:118` → `Adegan.jsx:1083`; `tick` ikut sebagai prop (`TwinView.jsx:141`) padahal hanya dipakai untuk `data-tick` (`Adegan.jsx:1096`). Tanpa `React.memo`/`useMemo` pembatas, ±505 elemen JSX baru dibuat dan di-diff tiap 250 ms.
5. **`TubeGeometry` pipa dibangun ulang tiap render.** `Adegan.jsx:739-746` + `1084` + `141-151`: 4 geometry × 4/detik, masing-masing 44×8 segmen, plus `dispose()`/upload GPU.
6. **Pemanasan 48 jam sinkron saat start/reset.** `engine.js:178` & `1235-1281`; terukur 2,2–2,6 dtk. Dipanggil juga pada `bangunUlang`/`reset`/ganti skala (`App.jsx:32, 112-120`).
7. **Simulasi keamanan tiap 5 detik simulasi untuk 8 perangkat.** `keamanan.js:537-546, 558-603`; 28% biaya `langkah` terukur. Pada kecepatan tinggi ini berlipat (mis. 3600× ⇒ ±720 jendela/detik).
8. **Proyektor label menulis style 7×/frame.** `Adegan.jsx:69-90`, termasuk `display` yang ditulis ulang tiap frame (baris 86) dan 14 string `toFixed`/frame.
9. **Hujan 950 titik + upload buffer.** `Adegan.jsx:1000-1019`; loop maks 950 dan `needsUpdate` tiap frame selama hujan (`sim.cuaca.kondisi.hujanMmJam > 0.2`).
10. **Biaya render tetap tinggi: `dpr` 1,75 + antialias, tanpa `frameloop`/`AdaptiveDpr`.** `Adegan.jsx:1094-1095`; ditambah chart recharts yang tidak di-`memo` (`GrafikGaris.jsx:116, 248-343`) dan di-render ulang 4×/detik di view AI/Budidaya/Keamanan/Limbah (`AiView.jsx:130, 229`, `BudidayaView.jsx:331`, `KeamananView.jsx:115`, `LimbahView.jsx:154`).

Kandidat lain (di luar 10): alokasi `Vector3` `getPointAt` 40/frame (`Adegan.jsx:758`), `new THREE.Color` per render (`187-194`, `827`, `1054-1056`), eager import semua view (`views/index.js:5-14`) sehingga semua scene 3D ikut di bundel single-file.

---

## 8. Titik intervensi aman

### 8.1 Aman diubah (presentasi/performa, tanpa menyentuh logika)

| File / fungsi | Intervensi yang aman | Syarat |
|---|---|---|
| `Adegan.jsx` `PermukaanAir` 323-358 | turunkan frekuensi `computeVertexNormals` (mis. 1 dari 3 frame), kurangi segmen 56×8, pindahkan gelombang ke vertex shader | bentuk gelombang & warna tetap |
| `Adegan.jsx` `BiotaKolam` 241-320, `Kolam3D` 631-636/696-701, `Gelembung` 361-411, `Arus` 413-445, `PipaDrain` 768-773, `UnitLimbah3D` 849-854 | ganti mesh berulang → `instancedMesh` (pola sudah ada di `SceneKolam.jsx:242`) | jumlah & posisi visual sama |
| `Adegan.jsx` `PipaDrain` 738-746 | stabilkan dependensi (`useMemo` atas posisi numerik, bukan array `tataLetak`) atau pindahkan `tataLetak` ke `useMemo` di `Adegan:1084` | kurva pipa identik |
| `Adegan.jsx` `ProyektorLabelTwin` 69-91 | tulis style hanya bila berubah; `transform` via `translate3d`, hindari tulis `display` per frame | label tetap mengikuti kamera |
| `Adegan.jsx` `Adegan` 1083-1148 | `React.memo` pada `Kolam3D`/`BiotaKolam`/`UnitLimbah3D`/`Gateway3D`; buang `tick` dari props Adegan | perilaku & props publik sama |
| `Adegan.jsx` `Langit`/`warnaAir` 187-194, 1048-1072 | cache `THREE.Color` di level modul, pakai `useMemo` | warna akhir sama |
| `TwinView.jsx` 118-233 | pisahkan HUD (re-render 4/s) dari subtree Canvas; `React.memo` pada `PanelKolam`/`HudTur`/KPI | HUD tetap update tiap tick |
| `ui/GrafikGaris.jsx` 116-350 | `React.memo` + hormati `tick` (data identik → skip) | grafik tetap mengikuti riwayat |
| `ui/shell/Toast.jsx:76` | bungkus nilai balik hook dengan `useMemo` agar identitas stabil | API `{daftar,tambah,tutup,bersihkan}` sama |
| `App.jsx:83` | throttle `setTick` per-view (mis. 500 ms untuk view non-3D) | timescale simulasi tidak berubah |
| `views/notifikasi/LaciNotifikasi.jsx:11-16` | dependensi listener → `[terbuka]` + ref `aksi` | Escape tetap menutup laci |
| `views/perangkat/schematics/*` | pola optimasi yang sama (instancing sudah dipakai di `SceneKolam:242,651`, `bagian3d:298`) | skematik & pin tetap |
| `twin.css` | `will-change`, `contain`, ukuran font label | tampilan disetujui |

### 8.2 HARUS tetap (kontrak simulasi/bisnis)

- `src/sim/engine.js`: `INTERVAL.LANGKAH_DTK`, semantik `maju()`/`_sisa`, jadwal `_evaluasiSemua` 30 dtk, `_catatRiwayat` 60 dtk, `_sinkronCloud`, FSM (`_evaluasiFsm`, `_subCleaning`, `_subPh`), interlock (`_aturKunci`, `tekanPakanManual`), `kpi()` (nama field dipakai UI: `TwinView.jsx:122, 218-222`).
- `src/sim/fisika.js`, `kimia.js`, `sensor.js`, `cuaca.js`, `limbah.js`, `keamanan.js`, `notifikasi.js`, `konstanta.js` — angka, ambang, dan urutan evaluasi adalah substansi produk.
- `src/ai/*` (model & evaluasi) dan `src/perangkat/firmware.js`, `gateway.js`, `layar.js` — model/simulasi perangkat yang dinarasikan ke juri.
- `src/data/*` (BOM/PRD), `src/chat/otak.js` & `demo.js` (narasi tur).
- Bentuk API `aksi` (`App.jsx:205-240`) dan signature view `{ sim, tick, aksi, idKolam }` (`views/index.js:3`, `App.jsx:337`).
- Export `tataLetak` & `presetKameraTwin` (`Adegan.jsx:141, 153`) — saat ini tidak diimpor file lain (grep), tapi pertahankan tanda tangan.
- `vite.config.js:5-11` (single-file, offline) dan `index.html` (tanpa CDN runtime selain Google Fonts — catat: font eksternal adalah satu-satunya dependensi jaringan; offline penuh butuh fallback font sistem).

### 8.3 Zona abu-abu (boleh, dengan verifikasi)

- `App.jsx:58-84` — memindahkan `maju()` ke worker/`requestIdleCallback` mengubah waktu nyata vs simulasi; harus dijaga determinisme (seed + urutan langkah).
- `Adegan.jsx:1092-1096` — menurunkan `dpr`/mematikan antialias mengubah ketajaman; verifikasi visual.
- `engine.js:1191-1203` — mengganti `shift()` dengan ring buffer aman secara semantik, tapi `riwayat` dibaca langsung oleh view (`BudidayaView.jsx:275, 331`).

---

## 9. Fitur yang wajib dipertahankan (dari kode)

| Fitur | Bukti kode |
|---|---|
| **Empat kolam bundar** (klaster) + mode prototipe 1 kolam | `konstanta.js:12-26` (`SKALA.klaster.jumlahKolam=4`, Ø6 m), `192-195` (`KOMODITAS_PER_KOLAM`), `Adegan.jsx:141-151`, `1105-1115`, `TwinView.jsx:171-182` |
| **Ikan & udang** (vaname 3 kolam, nila_salin 1 kolam) dengan animasi renang | `konstanta.js:193`, `Adegan.jsx:241-320` (`adalahUdang`, 12 vs 9 biota) |
| **Aerasi** 3 mode + gelembung + arus + batu aerator | `Adegan.jsx:361-445`, `engine.js:755-772`, `_perintahAerator` |
| **Auto-feeder** + pelet jatuh + porsi AI | `Adegan.jsx:448-533`, `engine.js:289-296` (servo), `298-324` (jadwal) |
| **Safety interlock 3 lapis** (MPU/STM32/node) + gembok 3D bergetar + penolakan manual feed | `engine.js:778-821` (`_aturKunci`, `terkunci`, `alasanKunci`), `835-882` (`tekanPakanManual`), `Adegan.jsx:478-499`, `TwinView.jsx:37-41, 62-73` |
| **Dosing pH** Up/Down + trim semi-otomatis | `Adegan.jsx:536-577`, `engine.js:470-507` (`_subPh`, `_dosing`) |
| **Unit limbah** corong, stirrer, anti-mampet, tangki POC, pupuk padat | `Adegan.jsx:779-894`, `src/sim/limbah.js` (`ringkasan()` 603), `TwinView.jsx:124, 222` |
| **Master Gateway UNO Q**: layar TFT, LED, buzzer, online/offline, antrean cloud | `Adegan.jsx:897-945`, `engine.js:169-177`, `1115-1189`, `src/perangkat/gateway.js` |
| **Keamanan siber**: isolasi node, cincin karantina, paket diblokir, skor keamanan | `Adegan.jsx:579-593`, `603`, `1123-1140` (`Paket` + `blokir`), `src/sim/keamanan.js`, `TwinView.jsx:123, 221` |
| **Chart riwayat** 1 menit/titik, 3 hari, ambang & zona | `konstanta.js:465-466`, `engine.js:1191-1203`, `ui/GrafikGaris.jsx`, `BudidayaView.jsx:331` |
| **AI** risiko NH₃, anomali, prakiraan cuaca, penjelasan fitur | `src/ai/*` (`evaluasi.js`, `prakiraan.js`, `risiko.js`, `isolationForest.js`, `model/*`), `engine.js:553-560`, `AiView.jsx` |
| **Cuaca & siklus siang-malam** di scene | `Adegan.jsx:1000-1072`, `src/sim/cuaca.js` |
| **Label 3D proyeksi** (tanpa `<Html>`/`createRoot` bersarang) | `Adegan.jsx:34-138`, `1103`, `1145`, `twin.css:7-22` |
| **Kamera fly-to + Tur Animasi 4 Kolam** | `Adegan.jsx:197-238`, `TwinView.jsx:78-116, 201-210`, `App.jsx:178-203, 243-260`, `chat/demo.js` |
| **Skenario uji** (pakan berlebih, aerator mati, dll.) | `konstanta.js:503+` (`DAFTAR_SKENARIO`), `engine.js:1001-1114` |
| **Notifikasi terpadu + toast** | `src/sim/notifikasi.js`, `ui/shell/Toast.jsx`, `App.jsx:89-95` |
| **Kalibrasi pH/TDS/DO/flow** | `engine.js:1283-1338`, `views/kalibrasi/KalibrasiView.jsx` |
| **Build offline satu file HTML** | `vite.config.js:1-11` (`viteSingleFile`), `index.html:1-19` (tanpa script eksternal, hanya Google Fonts) |

---

## Lampiran — cara mereproduksi angka

```bash
# 1. biaya langkah & throughput (tanpa browser)
cd /home/syahrivalputra/work/nusapond
node --input-type=module -e "
import { Simulator } from './src/sim/engine.js';
const s = new Simulator({seed:20261211, skala:'klaster', konfigurasi:'pascaHibah'});
const r=[]; for (let i=0;i<5;i++){const a=performance.now(); s.maju(300); r.push(performance.now()-a);}
r.sort((x,y)=>x-y); console.log('median maju(300s) ms', r[2].toFixed(1));"

# 2. hitung statis mesh/material
node --input-type=module -e "
import fs from 'fs';
for (const f of ['src/views/twin/Adegan.jsx','src/views/perangkat/schematics/SceneKolam.jsx']) {
  const s = fs.readFileSync(f,'utf8');
  console.log(f, 'mesh', (s.match(/<mesh(?=[\\s>])/g)||[]).length,
    'material', (s.match(/<mesh(?:Standard|Basic|Physical|Lambert)Material/g)||[]).length,
    'instanced', (s.match(/<instancedMesh/g)||[]).length);
}"
```

Batasan audit ini: tidak ada pengukuran FPS/GPU di browser (butuh `npm install`/build, dilarang), tidak ada profiling React DevTools. Semua klaim visual/per-frame diturunkan dari kode dengan nomor baris, dan klaim biaya simulasi dari eksekusi nyata modul `src/sim/*`.
