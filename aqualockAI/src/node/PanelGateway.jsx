// =============================================================
// PanelGateway.jsx — Panel kontrol kanan khusus Bagian 2 Skematik:
// Integrasi Sensor Node ESP32 ↔ Master Gateway Arduino UNO Q 4GB
// Referensi: https://store-usa.arduino.cc/products/uno-q-4gb
// =============================================================
import { useMemo, useState } from 'react';
import {
  ALUR_INTEGRASI, MODUL_GW, PINOUT_UNO_Q, RPC_BRIDGE_LIST,
  SPEK_UNO_Q, TOPIK_MQTT_GW, UNO_Q_URL, daftarModulGwPerGrup,
} from './gatewayData.js';
import sketchEspRaw from '../../wokwi/sketch.ino?raw';
import unoqPyRaw from '../../wokwi/gateway_unoq_python.py?raw';
import unoqStmRaw from '../../wokwi/gateway_unoq_stm32.ino?raw';

const TAB_GW = [
  { id: 'integrasi', label: 'Integrasi & Uji' },
  { id: 'protokol', label: 'Jalur & Protokol' },
  { id: 'modul', label: 'Modul UNO Q' },
  { id: 'kode', label: 'Log & Kode' },
];

const KODE_SUMBER = [
  { id: 'py', label: 'UNO Q · Python MPU', file: 'wokwi/gateway_unoq_python.py', isi: unoqPyRaw },
  { id: 'stm', label: 'UNO Q · STM32 Sketch', file: 'wokwi/gateway_unoq_stm32.ino', isi: unoqStmRaw },
  { id: 'esp', label: 'ESP32 · Node Sketch', file: 'wokwi/sketch.ino', isi: sketchEspRaw },
];

function buatPresetCepat(profil, A) {
  const n = profil.presetNormal;
  return [
    { id: 'normal', label: 'NORMAL (100%)', sub: `pH ${n.ph.toFixed(1).replace('.', ',')} · TDS ${n.tdsRaw}`, nada: 'normal', v: { ...n } },
    { id: 'normal50', label: 'NORMAL (50%)', sub: `Suhu ${A.suhuDingin - 2} °C (dingin)`, nada: 'normal', v: { ph: n.ph, tdsRaw: A.tdsPorsi + 30, temp: A.suhuDingin - 2, distCm: 30 } },
    { id: 'clean', label: 'CLEANING · Kuras', sub: `TDS > ${A.tds} ppm · Lock aktif`, nada: 'cleaning', v: { ph: n.ph, tdsRaw: A.tds + 180, temp: n.temp, distCm: 25 } },
    { id: 'ph_up', label: 'PH_RECOVERY · Up', sub: `pH ${(A.phMin - 0.8).toFixed(1).replace('.', ',')} · Dosing basa`, nada: 'recovery', v: { ph: +(A.phMin - 0.8).toFixed(1), tdsRaw: n.tdsRaw, temp: n.temp, distCm: 30 } },
  ];
}

export default function PanelGateway({
  fw, tab, setTab, dipilih, onPilihPart, onFokusKamera, onBukaEsp32,
  onPreset, onToggleMpuHang, onSetIntegrasiMode,
}) {
  const [bukaGrup, setBukaGrup] = useState({ esp32: true, link: true, unoq: true, periferal: true });
  const [jedaLog, setJedaLog] = useState(false);
  const [bekuLog, setBekuLog] = useState([]);
  const [pilihKode, setPilihKode] = useState('py');
  const [salinOk, setSalinOk] = useState(false);

  const A = fw.ambang;
  const profil = fw.komoditas;
  const presetDaftar = useMemo(() => buatPresetCepat(profil, A), [profil, A]);
  const daftarGrup = useMemo(() => daftarModulGwPerGrup(), []);
  const infoDipilih = dipilih && MODUL_GW[dipilih] ? MODUL_GW[dipilih] : null;
  const daftarLog = jedaLog ? bekuLog : [...(fw.integrasiLog || [])].reverse();
  const kodeAktif = KODE_SUMBER.find((k) => k.id === pilihKode) || KODE_SUMBER[0];

  // Sorot langkah aktif pada alur integrasi 5 tahap
  const langkahAktif = fw.mpuHang ? 5 : (fw.feedLocked ? 5 : 4);

  function toggleJedaLog() {
    if (!jedaLog) setBekuLog([...(fw.integrasiLog || [])].reverse());
    setJedaLog((v) => !v);
  }

  function salinKode() {
    navigator.clipboard?.writeText(kodeAktif.isi).then(() => {
      setSalinOk(true);
      setTimeout(() => setSalinOk(false), 1800);
    }).catch(() => {});
  }

  return (
    <>
      <div className="nd-tab-bar nd-tab-bar-gw" role="tablist" aria-label="Tab integrasi Master Gateway UNO Q">
        {TAB_GW.map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={tab === t.id}
            className={tab === t.id ? 'aktif' : ''}
            onClick={() => setTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="nd-isi" role="tabpanel">
        {/* ---------- TAB 1: INTEGRASI & UJI ---------- */}
        {tab === 'integrasi' && (
          <>
            {/* Kartu referensi resmi Arduino UNO Q 4GB */}
            <section className="nd-kartu gw-hero-kartu">
              <div className="nd-kartu-judul">
                <h3>Master Gateway · Arduino UNO Q 4GB</h3>
                <a className="gw-ref-link" href={UNO_Q_URL} target="_blank" rel="noopener noreferrer">
                  Referensi Resmi ↗
                </a>
              </div>
              <p className="nd-catatan">
                Arsitektur <b>Dual-Brain</b> dalam form-factor UNO: <b>Qualcomm Dragonwing™ QRB2210</b> (Debian Linux, 4 GB RAM, 32 GB eMMC, Wi-Fi 5) menjalankan MQTT + XGBoost AI, sementara <b>STM32U585</b> (Zephyr OS 160 MHz) memegang Hard Safety Interlock, 8×13 LED Matrix, dan Qwiic OLED secara real-time.
              </p>
              <div className="gw-brain-grid">
                <div className={`gw-brain-pil ${fw.mpuHang ? 'hang' : 'ok'}`}>
                  <span>MPU · QRB2210 Linux</span>
                  <strong>{fw.mpuHang ? 'HANG / REBOOT' : 'ONLINE · AI AKTIF'}</strong>
                  <small>{fw.mpuHang ? 'MQTT & Bridge terhenti' : `MQTT ${fw.mqttRx}↑/${fw.mqttTx}↓ · RPC ${fw.rpcCount}×`}</small>
                </div>
                <div className={`gw-brain-pil ${fw.feedLocked || fw.mpuHang ? 'lock' : 'ok'}`}>
                  <span>MCU · STM32U585 Zephyr</span>
                  <strong>{fw.mpuHang ? 'FAILSAFE LOCK' : fw.feedLocked ? 'LOCKED (0%)' : `READY (${fw.feedPortion}%)`}</strong>
                  <small>{fw.mpuHang ? 'Tetap hidup jaga tombol D4!' : 'Qwiic OLED + Matrix 8×13'}</small>
                </div>
              </div>
            </section>

            {/* Kontrol Uji Dual-Brain Failsafe & Mode Link */}
            <section className="nd-kartu">
              <div className="nd-kartu-judul">
                <h3>1. Uji Failsafe &amp; Jalur ESP32 ↔ UNO Q</h3>
                <span className="nd-badge-kecil">Interaktif</span>
              </div>
              <div className="gw-mode-link" role="group" aria-label="Pilih jalur integrasi ESP32 ke UNO Q">
                <button
                  type="button"
                  className={fw.integrasiMode === 'mqtt' ? 'aktif' : ''}
                  onClick={() => onSetIntegrasiMode('mqtt')}
                >
                  <b>Wi-Fi 5 AP + MQTT</b>
                  <span>Produksi (1–4 kolam · Rp0)</span>
                </button>
                <button
                  type="button"
                  className={fw.integrasiMode === 'uart' ? 'aktif' : ''}
                  onClick={() => onSetIntegrasiMode('uart')}
                >
                  <b>UART Serial1 3.3V</b>
                  <span>Bench-test kabel langsung</span>
                </button>
              </div>

              <button
                type="button"
                className={`gw-btn-hang ${fw.mpuHang ? 'aktif' : ''}`}
                onClick={onToggleMpuHang}
              >
                {fw.mpuHang
                  ? '↻ Pulihkan MPU Linux (QRB2210 Online)'
                  : '⚡ Simulasi MPU Linux Hang (Uji Failsafe STM32)'}
              </button>
              <p className="nd-catatan">
                {fw.mpuHang
                  ? 'MPU QRB2210 sedang simulasi hang! Coba tekan tombol merah MANUAL FEED di 3D atau panel atas — STM32U585 langsung menolak (< 200 ms) dengan buzzer 1200 Hz meski Linux mati.'
                  : 'Aktifkan simulasi MPU Hang untuk membuktikan ke juri bahwa Safety Interlock di STM32U585 tetap hidup walaupun Linux sedang reboot.'}
              </p>
            </section>

            {/* Uji Cepat State untuk melihat perubahan paket di 3D */}
            <section className="nd-kartu">
              <div className="nd-kartu-judul">
                <h3>2. Uji Reaksi Integrasi End-to-End</h3>
                <span className="nd-badge-kecil">Mode {profil.nama}</span>
              </div>
              <div className="nd-preset-grid">
                {presetDaftar.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`nd-preset nd-preset-${p.nada}`}
                    onClick={() => onPreset(p.v)}
                  >
                    <b>{p.label}</b>
                    <span>{p.sub}</span>
                  </button>
                ))}
              </div>
            </section>

            {/* Alur Integrasi 5 Langkah */}
            <section className="nd-kartu">
              <div className="nd-kartu-judul">
                <h3>3. Alur Integrasi ESP32 → Arduino UNO Q</h3>
                <span className="nd-badge-kecil">5 tahap</span>
              </div>
              <ol className="gw-alur-list">
                {ALUR_INTEGRASI.map((s) => (
                  <li key={s.no} className={s.no === langkahAktif ? 'aktif' : ''}>
                    <span className="gw-alur-no">{s.no}</span>
                    <div>
                      <b>{s.judul}</b>
                      <small className="gw-alur-jalur">{s.jalur}</small>
                      <p>{s.isi}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </section>

            {/* Tabel Spesifikasi Resmi Arduino UNO Q 4GB */}
            <section className="nd-kartu">
              <div className="nd-kartu-judul">
                <h3>4. Spesifikasi Arduino UNO Q 4GB</h3>
                <span className="nd-badge-kecil">Datasheet</span>
              </div>
              <dl className="gw-spek-list">
                {SPEK_UNO_Q.map((sp) => (
                  <div key={sp.label}>
                    <dt>{sp.label}</dt>
                    <dd>{sp.nilai}</dd>
                  </div>
                ))}
              </dl>
            </section>
          </>
        )}

        {/* ---------- TAB 2: JALUR & PROTOKOL ---------- */}
        {tab === 'protokol' && (
          <>
            <section className="nd-kartu">
              <div className="nd-kartu-judul">
                <h3>1. Wi-Fi 5 AP Lokal &amp; Topik MQTT (Port 1883)</h3>
                <span className="nd-badge-kecil">QoS 1 · Rp0 Cloud</span>
              </div>
              <p className="nd-catatan">
                Modul <b>WCBN3536A</b> pada UNO Q 4GB membuka Wi-Fi AP lokal (<code>AQUA-LOCK-AP</code>) dan broker <b>Mosquitto</b>. Satu Master Gateway melayani hingga 4 Sensor Node ESP32 tanpa internet.
              </p>
              <div className="gw-tabel-list">
                {TOPIK_MQTT_GW.map((t) => (
                  <div key={t.topik} className="gw-proto-row">
                    <div className="gw-proto-atas">
                      <code>{t.topik}</code>
                      <span>{t.arah} · {t.qos}</span>
                    </div>
                    <small>{t.isi}</small>
                  </div>
                ))}
              </div>
            </section>

            <section className="nd-kartu">
              <div className="nd-kartu-judul">
                <h3>2. Internal Dual-Brain Bridge (MessagePack-RPC)</h3>
                <span className="nd-badge-kecil">arduino-router</span>
              </div>
              <p className="nd-catatan">
                Di dalam board UNO Q, Python App Lab (MPU QRB2210) berbicara ke sketch Zephyr OS (STM32U585) lewat daemon <code>arduino-router</code> — tanpa parsing serial manual.
              </p>
              <div className="gw-tabel-list">
                {RPC_BRIDGE_LIST.map((r) => (
                  <div key={r.method} className="gw-proto-row">
                    <div className="gw-proto-atas">
                      <code>{r.method}</code>
                      <span>{r.arah} · {r.jenis}</span>
                    </div>
                    <small>{r.fungsi}</small>
                  </div>
                ))}
              </div>
            </section>

            <section className="nd-kartu gw-warn-kartu">
              <div className="nd-kartu-judul">
                <h3>3. Wiring Bench-Test UART 3.3V (Opsional)</h3>
                <span className="nd-badge-kecil">3.3V ONLY!</span>
              </div>
              <p className="nd-catatan">
                Untuk uji meja tanpa Wi-Fi, hubungkan 3 kabel langsung antara ESP32 &amp; UNO Q:
              </p>
              <div className="nd-pin-tabel">
                <div className="nd-pin-row">
                  <span className="nd-gpio-pil">GPIO17</span>
                  <span className="nd-pin-mode">TX2 → RX</span>
                  <span className="nd-pin-ket">UNO Q D0 (Serial1 RX · 3.3V)</span>
                </div>
                <div className="nd-pin-row">
                  <span className="nd-gpio-pil">GPIO16</span>
                  <span className="nd-pin-mode">RX2 ← TX</span>
                  <span className="nd-pin-ket">UNO Q D1 (Serial1 TX · 3.3V)</span>
                </div>
                <div className="nd-pin-row">
                  <span className="nd-gpio-pil">GND</span>
                  <span className="nd-pin-mode">Common</span>
                  <span className="nd-pin-ket">UNO Q GND (referensi tegangan)</span>
                </div>
              </div>
              <p className="gw-warn-teks">
                ⚠️ <b>Peringatan Level Tegangan:</b> Header Arduino UNO Q (STM32U585) bekerja murni di <b>3.3V</b> dan <b>tidak toleran 5V</b>. Karena ESP32 juga 3.3V, jalur UART aman tanpa level shifter — tetapi jangan pernah menyambungkan sinyal 5V ke pin I/O UNO Q.
              </p>
            </section>
          </>
        )}

        {/* ---------- TAB 3: MODUL UNO Q ---------- */}
        {tab === 'modul' && (
          <>
            {infoDipilih ? (
              <section className="nd-kartu nd-detail-part">
                <div className="nd-kartu-judul">
                  <div>
                    <span className="nd-sub-id"><code>{dipilih}</code> · {infoDipilih.peran}</span>
                    <h3>{infoDipilih.nama}</h3>
                  </div>
                  <button type="button" className="nd-btn-mini" onClick={() => onPilihPart(null)}>Tutup</button>
                </div>
                <div className="nd-nilai-live">Status live: <b>{infoDipilih.nilai(fw)}</b></div>
                <div className="gw-bus-chip">Bus/Interface: <code>{infoDipilih.bus}</code></div>
                <p className="nd-fungsi-teks">{infoDipilih.fungsi}</p>
                <div className="nd-aksi-baris">
                  <button type="button" className="nd-btn-sek" onClick={() => onFokusKamera(infoDipilih.kamera)}>
                    Fokus di 3D Gateway
                  </button>
                  {dipilih === 'esp32_link' && (
                    <button type="button" className="nd-btn-sek aktif" onClick={onBukaEsp32}>
                      Buka Bagian 1 · Skematik ESP32 →
                    </button>
                  )}
                </div>
              </section>
            ) : (
              <p className="nd-tip-atas">Klik chip/modul di adegan 3D (QRB2210, STM32U585, Bridge RPC, Wi-Fi 5, 8×13 Matrix, OLED Qwiic, atau Node ESP32) untuk melihat detail integrasinya.</p>
            )}

            {daftarGrup.map((g) => {
              const terbuka = bukaGrup[g.id];
              return (
                <section key={g.id} className="nd-kartu nd-akordeon">
                  <button
                    type="button"
                    className="nd-akordeon-kepala"
                    aria-expanded={terbuka}
                    onClick={() => setBukaGrup((s) => ({ ...s, [g.id]: !s[g.id] }))}
                  >
                    <span className="nd-grup-tanda" style={{ background: g.warna }} />
                    <b>{g.judul}</b>
                    <small>{g.item.length} modul</small>
                    <span className="nd-panah">{terbuka ? '▾' : '▸'}</span>
                  </button>
                  {terbuka && (
                    <div className="nd-akordeon-isi">
                      {g.item.map((id) => {
                        const info = MODUL_GW[id];
                        return (
                          <button
                            key={id}
                            type="button"
                            className={`nd-part-row ${dipilih === id ? 'aktif' : ''}`}
                            onClick={() => { onPilihPart(id); onFokusKamera(info.kamera); }}
                          >
                            <div>
                              <b>{info.nama}</b>
                              <small>{info.peran}</small>
                            </div>
                            <span className="nd-part-val">{info.nilai(fw)}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </section>
              );
            })}

            <section className="nd-kartu">
              <div className="nd-kartu-judul">
                <h3>Peta Pin &amp; Bus Master Gateway (UNO Q 4GB)</h3>
                <span className="nd-badge-kecil">3.3V Logic</span>
              </div>
              <div className="nd-pin-tabel">
                {PINOUT_UNO_Q.map((p) => (
                  <div key={p.pin} className="nd-pin-row gw-pin-row">
                    <span className="nd-gpio-pil">{p.pin}</span>
                    <span className="nd-pin-mode">{p.domain}</span>
                    <span className="nd-pin-ket" title={p.fungsi}>{p.ke} — {p.fungsi}</span>
                  </div>
                ))}
              </div>
            </section>
          </>
        )}

        {/* ---------- TAB 4: LOG & KODE INTEGRASI ---------- */}
        {tab === 'kode' && (
          <>
            <section className="nd-kartu">
              <div className="nd-kartu-judul">
                <h3>Monitor Integrasi Live (MQTT · Bridge RPC · STM32)</h3>
                <button type="button" className="nd-btn-mini" onClick={toggleJedaLog}>
                  {jedaLog ? '▶ Lanjut' : '⏸ Jeda'}
                </button>
              </div>
              <div className="nd-serial-box" role="log" aria-live="polite">
                {daftarLog.length === 0 ? (
                  <div className="nd-serial-kosong">Menunggu paket MQTT &amp; Bridge RPC...</div>
                ) : (
                  daftarLog.map((s) => (
                    <div key={s.id} className={`nd-serial-line ${s.jenis}`}>
                      <span className={`gw-log-tag tag-${s.jalur.toLowerCase()}`}>{s.jalur}</span>
                      <code>[{s.arah}] {s.teks}</code>
                    </div>
                  ))
                )}
              </div>
            </section>

            <section className="nd-kartu">
              <div className="nd-kartu-judul">
                <h3>Kode Integrasi ({kodeAktif.file})</h3>
                <button type="button" className="nd-btn-mini" onClick={salinKode}>
                  {salinOk ? '✓ Tersalin' : 'Salin'}
                </button>
              </div>
              <div className="gw-kode-tabs" role="tablist" aria-label="Pilih file kode integrasi">
                {KODE_SUMBER.map((k) => (
                  <button
                    key={k.id}
                    type="button"
                    role="tab"
                    aria-selected={pilihKode === k.id}
                    className={pilihKode === k.id ? 'aktif' : ''}
                    onClick={() => setPilihKode(k.id)}
                  >
                    {k.label}
                  </button>
                ))}
              </div>
              <pre className="nd-kode-box">{kodeAktif.isi}</pre>
            </section>
          </>
        )}
      </div>
    </>
  );
}
