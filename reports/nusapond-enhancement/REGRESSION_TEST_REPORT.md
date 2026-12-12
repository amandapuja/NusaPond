# REGRESSION_TEST_REPORT

Metode: `smoke.mjs` (CDP) — buka build produksi, kunjungi 9 rute hash, hitung error console/exception per rute, ukur teks dan canvas.

| Rute | Teks | Canvas | Error baru |
|---|---|---|---|
#/twin | 1.234 | 1 | 0 |
#/budidaya | 5.697 | 0 | 0 |
#/ai | 3.997 | 0 | 0 |
#/keamanan | 3.413 | 0 | 0 |
#/limbah | 2.752 | 0 | 0 |
#/gateway | 2.376 | 0 | 0 |
#/perangkat | 2.276 | 1 | 0 |
#/kalibrasi | 2.017 | 0 | 0 |
#/notifikasi | 1.042 | 0 | 0 |

Total error: **0**.

Temuan penting: sebelum perbaikan fog uniform, halaman twin menghasilkan **599 exception `refreshFogUniforms`** (TypeError) — itu penyebab regresi FPS mobile 48,5 → 37,4. Setelah `UniformsLib.fog` digabung: 0 error, mobile 57,0 FPS.

Belum diuji: interaksi klik per fitur (feed manual, tur, kamera fly-to), perangkat fisik, offline mode.

## Uji interaksi (CDP, build produksi)

| Aksi | Hasil |
|---|---|
Klik "Tur Animasi 4 Kolam" | berhasil, HUD menampilkan "Langkah …" |
Klik "Hentikan tur" | berhasil, tur berhenti |
Klik tab K2 | panel berganti ke Kolam 2 |
Klik "Manual Feed" | toast muncul (diterima/ditolak) |
Exception selama uji | **0** |

## Offline

Seluruh benchmark dan uji interaksi dijalankan dari `file:///D:/nusapond/dist/index.html`
tanpa server dan tanpa jaringan — bukti build single-file tetap berfungsi offline.
