# DEPLOYMENT_REPORT

Domain: `sangcakapuniverse.my.id` (ditemukan dari config tunnel existing, bukan ditebak).
Hostname: **nusapond-preview.sangcakapuniverse.my.id**

- Tunnel baru: `nusapond-preview` (`0c612e12-fc54-4089-ab7b-4b4644855c6f`), config terpisah `~/.cloudflared/nusapond-preview.yml`.
- Tunnel existing **tidak diubah**: `doa-ibuu` (apk/doaibu), `pc-lab`, `labiot`, `lucifer-comfy`, `hound`, `hermes-office`.
- Server statis: systemd user `nusapond-stage.service`, port 127.0.0.1:8097, menyajikan `~/work/nusapond-stage/index.html`.
- HTTPS: Cloudflare edge, HTTP 200, ukuran 3.023.913 B, SHA-256 halaman live = file lokal.
- DNS: A record via Cloudflare (104.21.26.125 / 172.67.136.66), dibuat dengan `cloudflared tunnel route dns`.
- Build dari branch feature (bukan main).

Verifikasi: `curl --resolve` → 200; hash identik; 9 rute diuji tanpa error.
