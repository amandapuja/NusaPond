# ROLLBACK

1. Staging: `systemctl --user stop nusapond-stage.service` (atau ganti `index.html` dengan build lama).
2. Tunnel: `cloudflared tunnel delete nusapond-preview` lalu hapus `~/.cloudflared/nusapond-preview.yml` dan record DNS `nusapond-preview`.
3. Kode: `git checkout f482c18 -- .` atau `git reset --hard f482c18` pada branch feature (main tidak pernah diubah).
4. Tidak ada perubahan pada tunnel/service lain; tidak ada merge ke main.
