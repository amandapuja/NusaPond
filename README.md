# AquaSentra — Web Digital Twin Akuakultur Cerdas (KLIKSTART 4.0)

> “AquaSentra” hanya nama kerja (lihat `src/config/brand.js`). Kebutuhan dari `docs/PRD.txt`, kontrak teknis di `docs/SPEC.md`.

Simulasi deterministik (seed) klaster tambak udang/ikan dengan 5 pilar demo PRD Tahap 2:
Digital Twin 3D · Safety Interlock pakan 3 lapis · Smart Security Gateway · Unit pemisah limbah anti-mampet · AI Prakiraan Cuaca.
Semua AI (risiko NH₃ GBDT, Isolation Forest, regresi logistik cuaca) berjalan lokal di browser — tanpa API berbayar dan tanpa panggilan jaringan.

## Menjalankan
```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # dist/index.html (satu file, bisa dibuka offline)
npm run uji        # uji perilaku SPEC §5.1 tanpa UI (LULUS/GAGAL)
```

## Melatih ulang model (opsional, ±15–30 menit)
```bash
npm run dataset:nh3 -- 72   # dataset dari digital twin → ml/data/nh3.csv
npm run latih:nh3           # GBDT → src/ai/model/nh3.js
npm run latih:anomali       # Isolation Forest → src/ai/model/anomali.js
npm run latih:cuaca         # regresi logistik → src/ai/model/cuaca.js
```

## Struktur
- `src/sim/` — mesin simulasi (fisika air, FSM PRD §7, limbah, keamanan, cuaca, notifikasi)
- `src/ai/` — inferensi lokal + model terlatih (`model/*.js`, hasil generate)
- `src/views/<id>/` — 9 tampilan (twin, budidaya, ai, keamanan, limbah, gateway, kalibrasi, notifikasi, bisnis)
- `src/chat/` — asisten lokal berbasis aturan + Demo Juri (±3 menit, 5 pilar)
- `src/ui/` — komponen bersama & shell; `src/styles/` — token & gaya global
- `ml/` — skrip dataset, pelatihan, dan uji skenario

## Status uji (seed default, `npm run uji`)
9/10 target LULUS. **#10 belum tercapai:** F1 model risiko NH₃ pada data uji = 0,863 (target PRD ≥ 0,88; presisi 0,90, recall 0,83, AUC 0,983).
Penyebab utama: TAN tidak diukur langsung oleh 7 sensor PRD, hanya tersirat lewat TDS, pH & beban pakan.
Metrik dilaporkan apa adanya di tampilan AI & Cuaca dan Bisnis.

Semua angka bertanda **(asumsi)** di `src/sim/konstanta.js` adalah asumsi simulasi dan wajib divalidasi pada prototipe fisik.
