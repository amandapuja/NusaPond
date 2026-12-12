// =============================================================
// layar.js — Tekstur kanvas 3D Layar LCD/TFT 3,5–5 Inci Master Gateway
// (PRD FR-13..FR-15 — upgrade dari OLED 1,3"):
// Menampilkan grid status multi-kolam, badge FSM PRD §7, status limbah,
// peringatan keamanan, dan status Dual Online/Offline + kecepatan Mbps.
// Warna seluruhnya memakai token dari src/ui/warna.js.
// =============================================================
import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { BRAND } from '../config/brand.js';
import { INFO_STATE } from '../sim/konstanta.js';
import { MALAM, PALET, STATUS, warnaNada } from '../ui/warna.js';

function gambarKotakBundar(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export function useTeksturTftGateway(fwRef) {
  const { kanvas, tekstur } = useMemo(() => {
    const kanvas = document.createElement('canvas');
    kanvas.width = 480;
    kanvas.height = 320;
    const tekstur = new THREE.CanvasTexture(kanvas);
    tekstur.colorSpace = THREE.SRGBColorSpace;
    tekstur.anisotropy = 4;
    return { kanvas, tekstur };
  }, []);

  useEffect(() => () => tekstur.dispose(), [tekstur]);

  const kunciRef = useMemo(() => ({ v: '' }), []);

  useFrame(() => {
    const fw = fwRef.current;
    if (!fw) return;
    const kolam = fw.kolamRingkas || [];
    const sidik = [
      fw.mpuHang ? 1 : 0,
      fw.state,
      fw.internetOnline ? 1 : 0,
      fw.mbpsWan.toFixed(1),
      fw.cloudAntrean,
      fw.limbah.state,
      fw.limbah.pocL.toFixed(0),
      fw.terisolasi ? 1 : 0,
      fw.layarId,
      kolam.map((c) => `${c.id}:${c.state}:${(c.ph ?? 0).toFixed(1)}:${(c.tds ?? 0).toFixed(0)}`).join(','),
    ].join('|');

    if (sidik === kunciRef.v) return;
    kunciRef.v = sidik;

    const c = kanvas.getContext('2d');
    const W = kanvas.width;
    const H = kanvas.height;

    // Latar gelap "air dalam" (tokens.css --malam-900)
    c.fillStyle = MALAM[900];
    c.fillRect(0, 0, W, H);

    if (fw.mpuHang) {
      c.fillStyle = '#2A0B10';
      c.fillRect(0, 0, W, H);
      c.strokeStyle = STATUS.cleaning.solid;
      c.lineWidth = 6;
      c.strokeRect(8, 8, W - 16, H - 16);
      c.fillStyle = STATUS.cleaning.solid;
      c.font = '700 28px "JetBrains Mono", Consolas, monospace';
      c.textAlign = 'center';
      c.fillText('MPU LINUX REBOOT / HANG', W / 2, 118);
      c.fillStyle = MALAM.ink;
      c.font = '600 18px "Inter", sans-serif';
      c.fillText('STM32U585 FAILSAFE AKTIF', W / 2, 160);
      c.fillStyle = MALAM.ink2;
      c.font = '500 15px "JetBrains Mono", Consolas, monospace';
      c.fillText('feed_lock = TRUE · LED D8 ON · Tombol D4 DITOLAK', W / 2, 200);
      c.fillText('Watchdog Drain ESP32 ≤ 180 detik aktif', W / 2, 230);
      c.textAlign = 'left';
      tekstur.needsUpdate = true;
      return;
    }

    // Bilah atas: merek + Dual Online/Offline & Mbps (FR-14, FR-15)
    c.fillStyle = MALAM[800];
    c.fillRect(0, 0, W, 38);
    c.fillStyle = PALET.hijau;
    c.fillRect(0, 36, W, 2);

    c.font = '700 14px "Inter", sans-serif';
    c.fillStyle = MALAM.ink;
    c.fillText(`${BRAND.nama.toUpperCase()} · TFT ${fw.layarId.replace('.', ',')}"`, 14, 24);

    const teksNet = fw.internetOnline
      ? `ONLINE · ${fw.mbpsWan.toFixed(1)} Mbps`
      : `OFFLINE · ${fw.cloudAntrean} antre`;
    const warnaNet = fw.internetOnline ? STATUS.normal.solid : STATUS.aerasi.solid;
    c.font = '700 12.5px "JetBrains Mono", Consolas, monospace';
    const wNet = c.measureText(teksNet).width + 20;
    gambarKotakBundar(c, W - wNet - 12, 8, wNet, 22, 11);
    c.fillStyle = fw.internetOnline ? 'rgba(135,166,70,0.22)' : 'rgba(233,161,12,0.24)';
    c.fill();
    c.strokeStyle = warnaNet;
    c.lineWidth = 1.2;
    c.stroke();
    c.fillStyle = warnaNet;
    c.fillText(teksNet, W - wNet - 2, 23);

    // Grid status kolam (1 kolam besar atau 2x2 klaster 4 kolam)
    const daftar = kolam.length ? kolam : [{ id: fw.kolamId, state: fw.state, ph: fw.baca.ph, tds: fw.baca.tds, temp: fw.baca.temp, doVal: fw.baca.doVal, risiko: fw.risikoNh3, terkunci: fw.feedLocked }];
    const n = daftar.length;
    const cols = n > 1 ? 2 : 1;
    const rows = Math.ceil(n / cols);
    const padX = 12;
    const padY = 48;
    const gap = 8;
    const areaH = H - padY - 56;
    const cellW = (W - padX * 2 - gap * (cols - 1)) / cols;
    const cellH = (areaH - gap * (rows - 1)) / rows;

    daftar.forEach((k, idx) => {
      const col = idx % cols;
      const row = Math.floor(idx / cols);
      const x = padX + col * (cellW + gap);
      const y = padY + row * (cellH + gap);
      const info = INFO_STATE[k.state] || INFO_STATE.NORMAL;
      const wTok = k.state === 'BOOTING' ? { solid: PALET.biru } : warnaNada(info.nada);

      gambarKotakBundar(c, x, y, cellW, cellH, 10);
      c.fillStyle = MALAM[700];
      c.fill();
      c.strokeStyle = wTok.solid;
      c.lineWidth = 2;
      c.stroke();

      // Header sel kolam + badge FSM
      c.fillStyle = MALAM.ink;
      c.font = `700 ${n === 1 ? 18 : 14}px "Inter", sans-serif`;
      c.fillText(`Kolam ${k.id}`, x + 10, y + (n === 1 ? 26 : 20));

      const lbl = k.state === 'BOOTING' ? 'BOOTING' : info.label;
      c.font = `700 ${n === 1 ? 12 : 10}px "JetBrains Mono", Consolas, monospace`;
      const bw = c.measureText(lbl).width + 12;
      gambarKotakBundar(c, x + cellW - bw - 8, y + 6, bw, n === 1 ? 22 : 18, 6);
      c.fillStyle = wTok.solid;
      c.fill();
      c.fillStyle = '#FFFFFF';
      c.fillText(lbl, x + cellW - bw - 2, y + (n === 1 ? 21 : 18));

      // Angka sensor
      const phStr = k.ph == null ? 'NULL' : k.ph.toFixed(2);
      const tdsStr = k.tds == null ? 'NULL' : `${k.tds.toFixed(0)} ppm`;
      const doStr = fw.adaDo ? (k.doVal == null ? 'NULL' : `${k.doVal.toFixed(1)}`) : '—';
      c.fillStyle = MALAM.ink2;
      c.font = `600 ${n === 1 ? 15 : 11.5}px "JetBrains Mono", Consolas, monospace`;
      c.fillText(`pH ${phStr}  ·  TDS ${tdsStr}`, x + 10, y + (n === 1 ? 66 : 44));
      c.fillText(`DO ${doStr} mg/L  ·  NH₃ R ${(k.risiko ?? 0).toFixed(2)}`, x + 10, y + (n === 1 ? 94 : 62));

      c.fillStyle = k.terkunci ? STATUS.cleaning.solid : PALET.hijau;
      c.font = `700 ${n === 1 ? 14 : 11}px "JetBrains Mono", Consolas, monospace`;
      c.fillText(k.terkunci ? 'LOCK: AKTIF (0%)' : 'PAKAN: SIAP', x + 10, y + cellH - 12);
    });

    // Bilah bawah: status Unit Limbah & Keamanan Siber (FR-15)
    c.fillStyle = MALAM[800];
    c.fillRect(0, H - 46, W, 46);
    const infoL = INFO_STATE[fw.limbah.state] || INFO_STATE.SIAGA;
    c.fillStyle = warnaNada(infoL.nada).solid;
    c.font = '700 11.5px "JetBrains Mono", Consolas, monospace';
    c.fillText(`LIMBAH: ${infoL.label} · POC ${fw.limbah.pocL.toFixed(0)} L`, 12, H - 27);

    c.fillStyle = fw.ledGw.security ? STATUS.keamanan.solid : PALET.teal;
    c.fillText(
      fw.ledGw.security ? 'SEC ALERT: NODE TERISOLASI' : 'KEAMANAN: AMAN · 0 IP PUBLIK · DEVICE DNA OK',
      12,
      H - 10,
    );

    tekstur.needsUpdate = true;
  });

  return tekstur;
}
