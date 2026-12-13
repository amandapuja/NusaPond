# ADAPTIVE_GRAPHICS_REPORT

Tier 0..3: dpr 0,65/0,8/1,0/1,6 · partikel 0,35/0,6/1,0/1,25 · vegetasi 0,35/0,65/1,0/1,0 · segmen air 24/40/56/72.

Aturan: EMA frame time, ambang 1,22× dan 0,86× anggaran 16,7 ms.
- Turun tier setelah 3 jendela (400 ms) berat berturut-turut → ~1,2 s.
- Naik tier setelah 8 jendela ringan berturut-turut → ~3,2 s.
- Tidak ada perubahan saat `document.hidden`.
- DPR dihitung relatif CSS pixel (bug awal: mengalikan devicePixelRatio sehingga perangkat DPR 3 justru menaikkan resolusi; sudah diperbaiki di f0c2012).

Objek esensial (4 kolam, biota, sensor, feeder, gateway, limbah) tidak pernah dihilangkan; hanya detail non-esensial (vegetasi, partikel, segmen air) yang diskalakan.
