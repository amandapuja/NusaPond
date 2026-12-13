# IMPLEMENTATION_REPORT

Branch: `feature/adaptive-3d-environment` (dari `f482c18`, main tidak disentuh).

Commit:
- fbebd87 adaptif + pipa deps + label style + anggaran engine
- 29cc0f2 instancing tiang wiremesh
- b86e815 shader air GPU + modul lingkungan tropis
- f0c2012 perbaikan DPR adaptif (relatif CSS px)
- 43e1893 pagar lebih dekat/tebal, kabut 70–260
- 7e0e1e3 fix fog uniform (599 exception/frame hilang)
- fbe9a18 garis pantai didekatkan

Perubahan nyata:
1. `src/graphics/adaptif.js` (baru) — pengukur frame time EMA, 4 tier, hysteresis (3 jendela turun / 8 jendela naik), menyesuaikan DPR, kerapatan partikel/vegetasi, segmen air. Tanpa UI pengaturan.
2. `src/views/twin/air/PermukaanAir.jsx` (baru) — gelombang + normal analitik di vertex shader; CPU per frame hanya set uniform.
3. `src/views/twin/lingkungan/Lingkungan.jsx` (baru) — jalan inspeksi, pagar+gerbang+papan nama, gudang/pos/utility, palem & semak instanced, pantai+laut+horizon, bukit jauh.
4. `Adegan.jsx` — integrasi ketiganya, instancing tiang, pipa pakai deps numerik + `getPointAt` bertarget, label tidak menulis `display` tiap frame.
5. `engine.js` — `maju()` dibatasi 12 ms per panggilan; sisa langkah tetap di `_sisa` (determinisme terjaga, UI tidak beku 1,4 s).

Tidak diubah: logika simulasi/AI/interlock, kontrak `aksi`, struktur view, build single-file offline.

## NPC penjaga (permintaan lanjutan)

`src/views/twin/lingkungan/Pekerja.jsx` — 2 penjaga laki-laki (Rifki, Syahrival) berjalan di cincin inspeksi yang sama dengan jalan beton:
- Rute = polyline `RING` (x ±10,2; z −11,5…9,6) dari jaringan jalan di `Lingkungan.jsx`.
- Offset lateral 0,32 m / −0,30 m (di dalam lebar jalan 1,5 m) agar tidak bertumpuk; arah berlawanan.
- Tidak memotong kolam (jarak cincin ke pusat 6,7 m vs radius 3 m), bangunan, pagar, atau unit limbah.
- Animasi: 1 `useFrame` untuk dua orang, tanpa alokasi objek per frame; ayunan kaki/tangan + bob halus.
- Label nama memakai sprite canvas 256×64 (tidak menambah dependency).
- Biaya: draw call 374 → 390, FPS desktop tetap 60,1.

## Perbaikan flicker permukaan jalan (z-fighting)

Akar masalah: tiga bidang tanah hampir koplanar (plane 240×240 @ y −0,01 dan tanah luar 520×520 @ y −0,03) + jalan hanya 12 mm di atasnya + kamera default `near 0,1 / far 1000`. Resolusi depth 24-bit: `dz ≈ 1,19e-7 · z²` → 0,048 mm @20 m, 0,322 mm @52 m, sehingga garis jalan jatuh di dalam noise depth saat kamera bergerak. Polygon offset jalan dan peron identik (−2/−4) sehingga saling meniadakan.

Perbaikan:
- `Tanah` (240×240) dihapus; tanah luar jadi satu-satunya bidang (y −0,02, polygonOffset +2/+4).
- Kamera `near 0,5 / far 800` (rasio 1.600× vs 10.000×).
- Jalan y 0,030 (polygonOffset −2/−4); peron y 0,048 (offset −3/−6, dibedakan); pasir tepi 0,010; teks papan nama 0,095; cincin pilih 0,036; cincin isolasi digeser radial (r+0,24) agar tidak berimpit dengan cincin pilih (r+0,46…0,62).

Verifikasi: audit depth — tidak ada pasangan ΔY < 30 mm dengan bbox bertumpuk kecuali dua yang margin >200× resolusi depth; regresi 9 rute 0 error; deploy staging.
Keterbatasan: uji gerak otomatis di Chrome headless tidak valid (input orbit tidak sampai ke canvas; 15 frame identik), sehingga verifikasi gerak bergantung pada pengujian manual dan worker QA independen.
