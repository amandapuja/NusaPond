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
