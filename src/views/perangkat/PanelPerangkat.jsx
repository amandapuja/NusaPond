// =============================================================
// PanelPerangkat.jsx — Panel kontrol kanan tampilan Perangkat & Skematik
// Mendukung 2 sumber data (Live Sinkron Klaster & Bench/HIL Slider) dan
// 3 ruang (Node Kolam 3D, Skematik ESP32 BOM 8.2, Master Gateway UNO Q BOM 8.1).
// Menggunakan komponen bersama NusaPond + native <details> (Find-in-Page aksesibel).
// =============================================================
import { useMemo, useRef, useState } from 'react';
import Led from '../../ui/Led.jsx';
import Lencana from '../../ui/Lencana.jsx';
import Saklar from '../../ui/Saklar.jsx';
import Segmen from '../../ui/Segmen.jsx';
import Tombol from '../../ui/Tombol.jsx';
import { angka } from '../../ui/format.js';
import { NETRAL, PALET } from '../../ui/warna.js';
import { INFO_STATE, STATE } from '../../sim/konstanta.js';
import {
  AMBANG_NODE,
  presetNormalUntuk,
} from '../../perangkat/firmware.js';
import {
  ANAK,
  GRUP,
  INDUK,
  INFO,
  OBJEK_ADEGAN,
  PETA_PIN,
  WARNA_KABEL,
  daftarPerGrup,
  koneksiPart,
  objekUntuk,
} from '../../perangkat/komponen.js';
import {
  ALUR_INTEGRASI,
  MODUL_GW,
  PINOUT_UNO_Q,
  RPC_BRIDGE_LIST,
  SPEK_UNO_Q,
  TOPIK_MQTT_GW,
  UNO_Q_URL,
  daftarModulGwPerGrup,
} from '../../perangkat/gateway.js';
import sketchEspRaw from '../../../firmware/node-esp32/sketch.ino?raw';
import unoqPyRaw from '../../../firmware/gateway-unoq/gateway_mpu.py?raw';
import unoqStmRaw from '../../../firmware/gateway-unoq/gateway_stm32.ino?raw';

const TAB_NODE = [
  { id: 'kontrol', label: 'Kontrol & Uji' },
  { id: 'aktuator', label: 'Aktuator & FSM' },
  { id: 'komponen', label: 'Komponen 3D' },
  { id: 'serial', label: 'Serial & Kode' },
];

const TAB_GW = [
  { id: 'integrasi', label: 'Integrasi & Uji' },
  { id: 'protokol', label: 'Jalur & Protokol' },
  { id: 'modul', label: 'Modul UNO Q' },
  { id: 'kode', label: 'Log & Kode' },
];

const KODE_SUMBER = [
  { id: 'py', label: 'MPU · Python', file: 'firmware/gateway-unoq/gateway_mpu.py', isi: unoqPyRaw },
  { id: 'stm', label: 'STM32 · Zephyr', file: 'firmware/gateway-unoq/gateway_stm32.ino', isi: unoqStmRaw },
  { id: 'esp', label: 'ESP32 · Node', file: 'firmware/node-esp32/sketch.ino', isi: sketchEspRaw },
];

function buatPresetBench(profil, A) {
  const n = presetNormalUntuk(profil);
  const phAsam = +(A.phMin - 0.7).toFixed(1);
  const phBasa = +(A.phMax + 0.5).toFixed(1);
  return [
    { id: 'normal', label: 'NORMAL (100%)', sub: `pH ${angka(n.ph, 1)} · TDS ${n.tdsRaw}`, nada: 'normal', v: { ...n }, isolasi: false },
    { id: 'normal50', label: 'NORMAL (50%)', sub: `T ${A.suhuDingin - 2} °C / TDS 510`, nada: 'normal', v: { ...n, tdsRaw: 510, temp: A.suhuDingin - 2 }, isolasi: false },
    { id: 'aerasi', label: 'AERATION_ALERT', sub: `DO ${angka(A.doKritis + 0.4, 1)} mg/L · Aerator MAKS`, nada: 'aerasi', v: { ...n, doVal: +(A.doKritis + 0.4).toFixed(1) }, isolasi: false },
    { id: 'clean_drain', label: 'CLEANING · Kuras', sub: `TDS > ${A.tds} · Corong Limbah`, nada: 'cleaning', v: { ...n, tdsRaw: A.tds + 180, distCm: 28 }, isolasi: false },
    { id: 'clean_inlet', label: 'CLEANING · Inlet', sub: `TDS > ${A.tds} · Jarak 52 cm`, nada: 'cleaning', v: { ...n, tdsRaw: A.tds + 140, distCm: 52 }, isolasi: false },
    { id: 'ph_up', label: 'PH_RECOVERY · Up', sub: `pH ${angka(phAsam, 1)} (asam)`, nada: 'ph', v: { ...n, ph: phAsam }, isolasi: false },
    { id: 'ph_down', label: 'PH_RECOVERY · Down', sub: `pH ${angka(phBasa, 1)} (basa)`, nada: 'ph', v: { ...n, ph: phBasa }, isolasi: false },
    { id: 'isolasi', label: 'SECURITY_ISOLATION', sub: 'Karantina VLAN + Failsafe', nada: 'keamanan', v: { ...n }, isolasi: true },
  ];
}

function TabBarPanel({ daftar, aktif, onUbah, ariaLabel }) {
  const ref = useRef(null);
  const pilih = (id) => {
    onUbah(id);
    const el = ref.current?.querySelector(`[data-tab-id="${id}"]`);
    el?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  };
  const onKeyDown = (e) => {
    const idx = daftar.findIndex((t) => t.id === aktif);
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      const next = daftar[(idx + 1) % daftar.length];
      pilih(next.id);
      ref.current?.querySelector(`[data-tab-id="${next.id}"]`)?.focus();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const prev = daftar[(idx - 1 + daftar.length) % daftar.length];
      pilih(prev.id);
      ref.current?.querySelector(`[data-tab-id="${prev.id}"]`)?.focus();
    }
  };
  return (
    <div ref={ref} className="v-perangkat-tabs" role="tablist" aria-label={ariaLabel} onKeyDown={onKeyDown}>
      {daftar.map((t) => {
        const selected = t.id === aktif;
        return (
          <button
            key={t.id}
            type="button"
            role="tab"
            data-tab-id={t.id}
            aria-selected={selected}
            tabIndex={selected ? 0 : -1}
            onClick={() => pilih(t.id)}
          >
            {t.label}
          </button>
        );
      })}
    </div>
  );
}

export default function PanelPerangkat({
  sim, fw, ruang, sumberMode, onAturSumberMode,
  xray, setXray, tampilDaya, setTampilDaya, tampilUart, setTampilUart,
  tabNode, setTabNode, tabGw, setTabGw,
  dipilih, onPilihPart, onLompat, onFokusKameraGw,
  onSlider, onPreset, onFeed, onToggleFisika, onToggleMpuHang, onSetIntegrasiMode,
  onToggleInternet, onKosongkanPoc, onReset, onSkipBooting,
  suara, setSuara, aksi,
}) {
  const [tampilKodeEsp, setTampilKodeEsp] = useState(false);
  const [jedaSerial, setJedaSerial] = useState(false);
  const [bekuSerial, setBekuSerial] = useState([]);
  const [jedaLog, setJedaLog] = useState(false);
  const [bekuLog, setBekuLog] = useState([]);
  const [pilihKode, setPilihKode] = useState('py');
  const [salinOk, setSalinOk] = useState(false);

  const modeGateway = ruang === 'gateway';
  const A = fw.ambang || AMBANG_NODE;
  const profil = fw.komoditas;
  const presetDaftar = useMemo(() => buatPresetBench(profil, A), [profil, A]);
  const daftarGrupEsp = useMemo(() => daftarPerGrup(), []);
  const daftarGrupGw = useMemo(() => daftarModulGwPerGrup(), []);

  const infoSt = fw.state === 'BOOTING'
    ? { label: 'BOOTING', nada: 'limbah', layar: `Memuat patokan ${fw.booting?.targetNama || profil.nama} (${Math.ceil(fw.booting?.sisaDtk || 0)} dtk) — pakan & aktuator ditahan` }
    : (INFO_STATE[fw.state] || INFO_STATE.NORMAL);
  const phRangeTeks = `${angka(A.phMin, 1)}–${angka(A.phMax, 1)}`;

  const idEfektifEsp = dipilih && INFO[dipilih] ? dipilih : null;
  const infoDipilihEsp = idEfektifEsp ? INFO[idEfektifEsp] : null;
  const koneksiDipilih = useMemo(() => (idEfektifEsp ? koneksiPart(idEfektifEsp) : []), [idEfektifEsp]);
  const objekTerkait = idEfektifEsp ? objekUntuk(idEfektifEsp) : null;
  const anakDipilih = idEfektifEsp ? (ANAK[idEfektifEsp] || []) : [];

  const infoDipilihGw = dipilih && MODUL_GW[dipilih] ? MODUL_GW[dipilih] : null;
  const daftarSerial = jedaSerial ? bekuSerial : [...fw.serial].reverse();
  const daftarLog = jedaLog ? bekuLog : [...(fw.integrasiLog || [])].reverse();
  const kodeAktif = KODE_SUMBER.find((k) => k.id === pilihKode) || KODE_SUMBER[0];

  const langkahAktif = fw.mpuHang || fw.feedLocked ? 5 : 4;

  function salin(teks) {
    navigator.clipboard?.writeText(teks).then(() => {
      setSalinOk(true);
      setTimeout(() => setSalinOk(false), 1800);
    }).catch(() => {});
  }

  return (
    <aside className="v-perangkat-panel" aria-label="Panel kontrol perangkat dan skematik">
      {/* ===== Kepala Panel (Selalu Terlihat) ===== */}
      <div className="v-perangkat-panel-kepala">
        <div className="v-perangkat-sumber-bar">
          <Segmen
            ukuran="kecil"
            penuh
            ariaLabel="Sumber data twin perangkat"
            nilai={sumberMode}
            onUbah={onAturSumberMode}
            opsi={[
              { nilai: 'sim', label: `Live · ${fw.kolamNama}`, title: 'Sinkron satu sumber kebenaran dengan Simulator klaster utama' },
              { nilai: 'bench', label: 'Bench / HIL (Slider)', title: 'Mode uji mandiri firmware ESP32 & UNO Q dengan slider sensor' },
            ]}
          />
        </div>

        {/* Banner status FSM PRD §7 */}
        <div className="v-perangkat-banner" data-nada={fw.mpuHang ? 'cleaning' : infoSt.nada}>
          <div className="v-perangkat-banner-atas">
            <Lencana nada={fw.mpuHang ? 'cleaning' : infoSt.nada} solid kecil kedip={fw.state === STATE.SECURITY_ISOLATION || fw.mpuHang}>
              {fw.mpuHang ? 'MPU HANG · FAILSAFE' : infoSt.label}
            </Lencana>
            <Lencana nada={fw.feedLocked || fw.mpuHang ? 'cleaning' : 'normal'} kecil ikon={fw.feedLocked || fw.mpuHang ? 'kunci' : 'pakan'}>
              {fw.booting ? `BOOT ${Math.ceil(fw.booting.sisaDtk)}s` : fw.mpuHang ? 'STM32 LOCK · 0%' : fw.feedLocked ? 'LOCKED · 0%' : `SIAP · ${fw.feedPortion}%`}
            </Lencana>
          </div>
          <p className="v-perangkat-banner-ket">
            {fw.mpuHang
              ? 'MPU QRB2210 sedang reboot — MCU STM32U585 tetap menahan kunci pakan secara deterministik.'
              : infoSt.layar.replace('{porsi}', `${fw.feedPortion}%`)}
          </p>
        </div>

        {/* 4 LED Status Gateway PRD FR-15 */}
        <div className="v-perangkat-led-strip" aria-label="4 LED status Master Gateway FR-15">
          <Led nada="normal" nyala={fw.ledGw.normal} label="Normal" ukuran={10} />
          <Led nada="aerasi" nyala={fw.ledGw.warning} label="Warning" ukuran={10} />
          <Led nada="cleaning" nyala={fw.ledGw.lockout} label="Lockout" ukuran={10} />
          <Led nada="keamanan" nyala={fw.ledGw.security} kedip={fw.ledGw.security} label="Security" ukuran={10} />
        </div>

        {/* Aksi utama: Tombol Manual Feed STM32 D4 + kontrol panggung */}
        <div className="v-perangkat-aksi-utama">
          {fw.booting && onSkipBooting ? (
            <Tombol varian="utama" penuh ikon="maju-cepat" onClick={onSkipBooting}>
              Booting {Math.ceil(fw.booting.sisaDtk)} dtk · Skip Booting →
            </Tombol>
          ) : (
            <Tombol
              varian={fw.feedLocked || fw.mpuHang ? 'bahaya' : 'daun'}
              penuh
              ikon={fw.feedLocked || fw.mpuHang ? 'kunci' : 'pakan'}
              onClick={onFeed}
            >
              {fw.feedLocked || fw.mpuHang
                ? 'Uji Tombol D4 Gateway (Interlock < 200 ms)'
                : `Tekan D4 Manual Feed (${fw.feedPortion}%)`}
            </Tombol>
          )}

          <div className="v-perangkat-aksi-baris">
            {ruang === 'kolam' && (
              <Tombol ukuran="kecil" varian={xray ? 'utama' : 'garis'} onClick={() => setXray((v) => !v)}>
                {xray ? '✓ X-Ray Wiring' : 'Mode X-Ray'}
              </Tombol>
            )}
            {ruang === 'skematik' && (
              <Tombol ukuran="kecil" varian={tampilDaya ? 'utama' : 'garis'} onClick={() => setTampilDaya((v) => !v)}>
                {tampilDaya ? '✓ Kabel 3V3/5V/GND' : 'Kabel Daya'}
              </Tombol>
            )}
            {ruang === 'gateway' && (
              <Tombol ukuran="kecil" varian={tampilUart ? 'utama' : 'garis'} onClick={() => setTampilUart((v) => !v)}>
                {tampilUart ? '✓ Kabel UART 3.3V' : 'Kabel UART'}
              </Tombol>
            )}
            <Tombol
              ukuran="kecil"
              ikonSaja
              ikon={suara ? 'buzzer' : 'bisu'}
              title={suara ? 'Matikan bunyi buzzer 1200 Hz' : 'Nyalakan bunyi buzzer 1200 Hz'}
              onClick={() => setSuara((v) => !v)}
            />
            {sumberMode === 'bench' && (
              <Tombol ukuran="kecil" ikonSaja ikon="reset" title="Reset state Bench / HIL" onClick={onReset} />
            )}
          </div>
        </div>

        <TabBarPanel
          daftar={modeGateway ? TAB_GW : TAB_NODE}
          aktif={modeGateway ? tabGw : tabNode}
          onUbah={modeGateway ? setTabGw : setTabNode}
          ariaLabel={modeGateway ? 'Tab panel Master Gateway' : 'Tab panel Node ESP32'}
        />
      </div>

      {/* ===== Isi Tab ===== */}
      <div className="v-perangkat-panel-isi" role="tabpanel">
        {!modeGateway ? (
          <>
            {/* ---------- NODE TAB 1: KONTROL & UJI ---------- */}
            {tabNode === 'kontrol' && (
              <>
                <section className="v-perangkat-kartu">
                  <div className="v-perangkat-kartu-judul">
                    <h3>Profil {profil.ikon} {profil.nama}</h3>
                    <Lencana nada={sumberMode === 'sim' ? 'teal' : 'limbah'} kecil>
                      {sumberMode === 'sim' ? 'Sinkron Live' : 'Bench / HIL'}
                    </Lencana>
                  </div>
                  <div className="v-perangkat-chip-param">
                    <code>pH {phRangeTeks}</code>
                    <code>TDS ≤ {A.tds}</code>
                    <code>DO ≥ {angka(A.doWaspada, 1)}</code>
                    <code>T ≥ {A.suhuDingin}°C</code>
                  </div>
                </section>

                {sumberMode === 'sim' ? (
                  <section className="v-perangkat-kartu">
                    <div className="v-perangkat-kartu-judul">
                      <h3>Telemetri Live ({fw.kolamNama})</h3>
                      <Tombol ukuran="kecil" varian="garis" onClick={() => onAturSumberMode('bench')}>
                        Uji Slider (Bench)
                      </Tombol>
                    </div>
                    <div className="v-perangkat-grid-2">
                      <div className="v-perangkat-metrik"><span>pH (ADS1115 A0)</span><b>{angka(fw.baca.ph, 2)}</b></div>
                      <div className="v-perangkat-metrik"><span>TDS komp. (A1)</span><b>{angka(fw.baca.tds, 0)} ppm</b></div>
                      <div className="v-perangkat-metrik"><span>Suhu DS18B20</span><b>{angka(fw.baca.temp, 1)} °C</b></div>
                      <div className="v-perangkat-metrik"><span>DO (A2)</span><b>{fw.adaDo && fw.baca.doVal != null ? `${angka(fw.baca.doVal, 1)} mg/L` : 'Pra-hibah'}</b></div>
                      <div className="v-perangkat-metrik"><span>Level JSN-SR04T</span><b>{angka(fw.levelCm, 0)} cm</b></div>
                      <div className="v-perangkat-metrik"><span>Risiko NH₃ (AI)</span><b>{angka(fw.risikoNh3, 2)}</b></div>
                    </div>
                    <p className="v-perangkat-catatan">
                      Mode Live membaca langsung dari <b>Simulator utama</b> (satu sumber kebenaran). Picu skenario cepat di bawah atau pindah ke <b>Bench / HIL</b> untuk menggeser sensor secara manual.
                    </p>
                    <div className="v-perangkat-preset-grid">
                      {[
                        { id: 'pakanBerlebih', label: 'Overfeeding → Cleaning', sub: 'Kuras ke corong limbah' },
                        { id: 'bloomAlga', label: 'Bloom Alga → pH', sub: 'pH tinggi → dosing' },
                        { id: 'aeratorMati', label: 'Aerator Mati → DO', sub: 'AERATION_ALERT' },
                        { id: 'injeksiMqtt', label: 'Injeksi MQTT → Isolasi', sub: 'SECURITY_ISOLATION' },
                      ].map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          className="v-perangkat-preset"
                          onClick={() => {
                            const r = sim.skenario(s.id, fw.kolamId);
                            aksi.toast({ level: r.ok ? 'info' : 'peringatan', judul: s.label, isi: r.pesan });
                            aksi.segarkan();
                          }}
                        >
                          <b>{s.label}</b>
                          <span>{s.sub}</span>
                        </button>
                      ))}
                    </div>
                  </section>
                ) : (
                  <>
                    <section className="v-perangkat-kartu">
                      <div className="v-perangkat-kartu-judul">
                        <h3>1. Slider Sensor Bench / HIL</h3>
                        <span className="v-perangkat-badge">ADS1115 16-bit</span>
                      </div>

                      <div className="v-perangkat-slider">
                        <div className="v-perangkat-slider-atas">
                          <label htmlFor="sl-ph">pH Air <small>(aman {phRangeTeks})</small></label>
                          <strong data-nada={fw.baca.ph < A.phMin || fw.baca.ph > A.phMax ? 'cleaning' : 'normal'}>{angka(fw.baca.ph, 2)}</strong>
                        </div>
                        <input id="sl-ph" type="range" min="4.0" max="10.0" step="0.05" value={fw.input.ph} onChange={(e) => onSlider('ph', Number(e.target.value))} />
                      </div>

                      <div className="v-perangkat-slider">
                        <div className="v-perangkat-slider-atas">
                          <label htmlFor="sl-tds">TDS Sensor <small>(batas &gt; {A.tds} ppm)</small></label>
                          <strong data-nada={fw.baca.tds > A.tds ? 'cleaning' : fw.baca.tds > A.tdsPorsi ? 'aerasi' : 'normal'}>{angka(fw.baca.tds, 0)} ppm</strong>
                        </div>
                        <input id="sl-tds" type="range" min="100" max="950" step="5" value={fw.input.tdsRaw} onChange={(e) => onSlider('tdsRaw', Number(e.target.value))} />
                      </div>

                      <div className="v-perangkat-slider">
                        <div className="v-perangkat-slider-atas">
                          <label htmlFor="sl-do">Oksigen Terlarut DO <small>(&lt; {angka(A.doWaspada, 1)} waspada)</small></label>
                          <strong data-nada={fw.adaDo && fw.baca.doVal < A.doKritis ? 'cleaning' : fw.adaDo && fw.baca.doVal < A.doWaspada ? 'aerasi' : 'normal'}>
                            {fw.adaDo && fw.baca.doVal != null ? `${angka(fw.baca.doVal, 1)} mg/L` : 'Pra-hibah'}
                          </strong>
                        </div>
                        <input id="sl-do" type="range" min="1.5" max="9.0" step="0.1" disabled={!fw.adaDo} value={fw.input.doVal ?? 6.2} onChange={(e) => onSlider('doVal', Number(e.target.value))} />
                      </div>

                      <div className="v-perangkat-slider">
                        <div className="v-perangkat-slider-atas">
                          <label htmlFor="sl-temp">Suhu DS18B20 <small>(&lt; {A.suhuDingin}°C → 50%)</small></label>
                          <strong data-nada={fw.baca.temp < A.suhuDingin ? 'aerasi' : 'normal'}>{angka(fw.baca.temp, 1)} °C</strong>
                        </div>
                        <input id="sl-temp" type="range" min="20" max="34" step="0.5" value={fw.input.temp} onChange={(e) => onSlider('temp', Number(e.target.value))} />
                      </div>

                      <div className="v-perangkat-slider">
                        <div className="v-perangkat-slider-atas">
                          <label htmlFor="sl-dist">Jarak JSN-SR04T <small>(&lt; 45 kuras / ≥ 45 isi)</small></label>
                          <strong>{angka(fw.baca.distCm, 1)} cm</strong>
                        </div>
                        <input id="sl-dist" type="range" min="15" max="80" step="1" value={fw.input.distCm} onChange={(e) => onSlider('distCm', Number(e.target.value))} />
                      </div>
                    </section>

                    <section className="v-perangkat-kartu">
                      <div className="v-perangkat-kartu-judul">
                        <h3>2. Preset State FSM PRD §7</h3>
                        <span className="v-perangkat-badge">8 skenario</span>
                      </div>
                      <div className="v-perangkat-preset-grid">
                        {presetDaftar.map((p) => (
                          <button key={p.id} type="button" className="v-perangkat-preset" data-nada={p.nada} onClick={() => onPreset(p)}>
                            <b>{p.label}</b>
                            <span>{p.sub}</span>
                          </button>
                        ))}
                      </div>
                    </section>
                  </>
                )}

                {/* Ringkasan Unit Corong Pemisah Limbah & POC */}
                <section className="v-perangkat-kartu">
                  <div className="v-perangkat-kartu-judul">
                    <h3>Unit Corong Pemisah Limbah (FR-19..21)</h3>
                    {sumberMode === 'bench' && (
                      <Saklar kecil aktif={fw.fisika} onUbah={onToggleFisika} label="Fisika" />
                    )}
                  </div>
                  <div className="v-perangkat-grid-2">
                    <div className="v-perangkat-metrik"><span>Status Corong</span><b>{fw.limbah.state}</b></div>
                    <div className="v-perangkat-metrik"><span>Debit Waterflow</span><b>{angka(fw.limbah.debitLpm, 1)} L/mnt</b></div>
                    <div className="v-perangkat-metrik"><span>Tangki POC (B2B)</span><b>{angka(fw.limbah.pocL, 0)} / {fw.limbah.pocKapL} L</b></div>
                    <div className="v-perangkat-metrik"><span>Pupuk Padat</span><b>{angka(fw.limbah.padatKg, 2)} kg</b></div>
                  </div>
                  <div className="v-perangkat-kaki-row">
                    <span>Feed OK: <b>{fw.stat.feedOk}×</b> · Ditolak: <b className="teks-bahaya">{fw.stat.feedBlok}×</b></span>
                    {sumberMode === 'bench' ? (
                      <Tombol ukuran="kecil" onClick={onKosongkanPoc} disabled={fw.limbah.pocL < 1 && fw.limbah.padatKg < 0.05}>Kosongkan</Tombol>
                    ) : (
                      <Tombol ukuran="kecil" ikon="panah-kanan" onClick={() => aksi.navigasi('limbah')}>Buka Unit Limbah</Tombol>
                    )}
                  </div>
                </section>
              </>
            )}

            {/* ---------- NODE TAB 2: AKTUATOR & FSM ---------- */}
            {tabNode === 'aktuator' && (
              <>
                <section className="v-perangkat-kartu">
                  <div className="v-perangkat-kartu-judul">
                    <h3>Sequential Reading (FR-02)</h3>
                    <Lencana nada={fw.mosfet ? 'teal' : 'netral'} kecil>MOSFET {fw.mosfet ? 'ON' : 'OFF'}</Lencana>
                  </div>
                  <p className="v-perangkat-catatan">
                    <code>GPIO25</code> menyalakan probe TDS 150 ms → baca <code>ADS1115 A1</code> → matikan total 100 ms → baca <code>pH (A0)</code>, <code>DO (A2)</code>, <code>DS18B20 (GPIO4)</code> &amp; <code>JSN-SR04T (5/18)</code>.
                  </p>
                </section>

                <section className="v-perangkat-kartu">
                  <div className="v-perangkat-kartu-judul">
                    <h3>Aktuator Node ESP32 (BOM 8.2)</h3>
                    <span className="v-perangkat-badge">6 kanal</span>
                  </div>
                  <div className="v-perangkat-daftar-akt">
                    {[
                      { nama: 'Servo Auto-Feeder MG996R', pin: 'GPIO13', on: fw.servoBuka, ket: `Sudut ${fw.servoSudut}° · porsi ${fw.feedPortion}%` },
                      { nama: 'Pompa Udara & Batu Aerator', pin: 'GPIO14', on: fw.out.aerator !== 'MATI', ket: `Mode ${fw.out.aerator} · sirkulasi kolam cekung` },
                      { nama: 'Motorized Ball Valve Drain', pin: 'GPIO26', on: fw.out.drain, ket: `Ke Unit Corong · watchdog ${angka(fw.drainDtk, 0)}/180 dtk` },
                      { nama: 'Solenoid Valve Inlet Air Bersih', pin: 'GPIO27', on: fw.out.inlet, ket: 'Isi ulang hingga level normal' },
                      { nama: 'Pompa Dosing pH-Up (≤ 4 dtk)', pin: 'GPIO32', on: fw.out.up, ket: `Dosing basa saat pH < ${angka(A.phMin, 1)}` },
                      { nama: 'Pompa Dosing pH-Down (≤ 4 dtk)', pin: 'GPIO33', on: fw.out.down, ket: `Dosing asam saat pH > ${angka(A.phMax, 1)}` },
                      { nama: 'LED Failsafe Lock Lokal', pin: 'GPIO23', on: fw.out.ledLock, ket: 'Redundansi kunci pakan FR-05' },
                    ].map((a) => (
                      <div key={a.pin} className="v-perangkat-akt-item" data-on={a.on ? 'true' : 'false'}>
                        <Led nada={a.on ? 'normal' : 'netral'} nyala={a.on} ukuran={10} />
                        <div>
                          <b>{a.nama} <code>{a.pin}</code></b>
                          <small>{a.ket}</small>
                        </div>
                        <em>{a.on ? 'ON' : 'OFF'}</em>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="v-perangkat-kartu">
                  <div className="v-perangkat-kartu-judul">
                    <h3>Prioritas FSM PRD §7</h3>
                  </div>
                  <div className="v-perangkat-fsm-list">
                    {[
                      { id: STATE.SECURITY_ISOLATION, label: '1. SECURITY_ISOLATION', ket: 'Node dikarantina Gateway · failsafe lokal aktif' },
                      { id: STATE.CLEANING, label: '2. CLEANING', ket: `TDS > ${A.tds} ppm atau NH₃ ≥ 0,70 → kuras ke corong limbah` },
                      { id: STATE.PH_RECOVERY, label: '3. PH_RECOVERY', ket: `pH di luar ${phRangeTeks} → dosing ≤ 4 dtk/siklus` },
                      { id: STATE.AERATION_ALERT, label: '4. AERATION_ALERT', ket: `DO < ${angka(A.doWaspada, 1)} / cuaca ekstrem → aerasi MAKS` },
                      { id: STATE.NORMAL, label: '5. NORMAL', ket: 'Air sehat · auto-feeder aktif sesuai porsi AI' },
                    ].map((st) => (
                      <div key={st.id} className="v-perangkat-fsm-row" data-aktif={fw.state === st.id ? 'true' : 'false'} data-nada={INFO_STATE[st.id]?.nada}>
                        <b>{st.label}</b>
                        <span>{st.ket}</span>
                      </div>
                    ))}
                  </div>
                </section>
              </>
            )}

            {/* ---------- NODE TAB 3: KOMPONEN 3D ---------- */}
            {tabNode === 'komponen' && (
              <>
                {infoDipilihEsp ? (
                  <section className="v-perangkat-kartu v-perangkat-detail">
                    <div className="v-perangkat-kartu-judul">
                      <div>
                        <small className="v-perangkat-subid"><code>{idEfektifEsp}</code> · {infoDipilihEsp.peran}</small>
                        <h3>{infoDipilihEsp.nama}</h3>
                      </div>
                      <Tombol ukuran="kecil" varian="hantu" onClick={() => onPilihPart(null)}>Tutup</Tombol>
                    </div>
                    <div className="v-perangkat-nilai-live">Status live: <b>{infoDipilihEsp.nilai(fw)}</b></div>
                    <p className="v-perangkat-catatan">{infoDipilihEsp.fungsi}</p>
                    {anakDipilih.length > 0 && (
                      <div className="v-perangkat-subchip">Terkait: {anakDipilih.map((a) => <code key={a}>{a}</code>)}</div>
                    )}
                    {koneksiDipilih.length > 0 && (
                      <div className="v-perangkat-koneksi">
                        <span>Wiring <code>firmware/node-esp32/diagram.json</code>:</span>
                        <ul>
                          {koneksiDipilih.map((k, i) => (
                            <li key={i}>
                              <i style={{ background: WARNA_KABEL[k.warna] || NETRAL.ink3 }} />
                              <code>{k.pin}</code> → <code>{k.ke}</code>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    <div className="v-perangkat-aksi-baris">
                      <Tombol ukuran="kecil" onClick={() => onLompat('skematik', infoDipilihEsp.grup)}>Lihat di Skematik</Tombol>
                      {objekTerkait && (
                        <Tombol ukuran="kecil" onClick={() => onLompat('kolam', OBJEK_ADEGAN[objekTerkait].kamera)}>Fokus di Kolam 3D</Tombol>
                      )}
                    </div>
                  </section>
                ) : (
                  <p className="v-perangkat-tip">Klik komponen di adegan 3D atau daftar di bawah untuk inspeksi fungsi dan jalur kabel.</p>
                )}

                {daftarGrupEsp.map((g) => (
                  <details key={g.id} open className="v-perangkat-kartu v-perangkat-akordeon">
                    <summary className="v-perangkat-akordeon-kepala">
                      <span className="v-perangkat-grup-tanda" style={{ background: g.warna }} />
                      <b>{g.judul}</b>
                      <small>{g.item.length} modul</small>
                    </summary>
                    <div className="v-perangkat-akordeon-isi">
                      {g.item.map((id) => {
                        const info = INFO[id];
                        const aktif = idEfektifEsp === id || INDUK[idEfektifEsp] === id;
                        return (
                          <button key={id} type="button" className="v-perangkat-part-row" data-aktif={aktif ? 'true' : 'false'} onClick={() => onPilihPart(id)}>
                            <div>
                              <b>{info.nama}</b>
                              <small>{info.peran}</small>
                            </div>
                            <span>{info.nilai(fw)}</span>
                          </button>
                        );
                      })}
                    </div>
                  </details>
                ))}

                <section className="v-perangkat-kartu">
                  <div className="v-perangkat-kartu-judul">
                    <h3>Peta Pin ESP32 (BOM 8.2)</h3>
                    <span className="v-perangkat-badge">13 GPIO aktif</span>
                  </div>
                  <div className="v-perangkat-pin-tabel">
                    {PETA_PIN.map((p) => {
                      const on = fw.levelPin(p.gpio);
                      const warna = GRUP.find((g) => g.id === p.grup)?.warna || PALET.biru;
                      return (
                        <div key={p.gpio} className="v-perangkat-pin-row" data-nyala={on ? 'true' : 'false'}>
                          <span className="v-perangkat-gpio" style={{ borderColor: warna }}>GPIO{p.gpio}</span>
                          <span className="v-perangkat-mode">{p.mode}</span>
                          <span className="v-perangkat-ket" title={p.fungsi}>{p.ke}</span>
                        </div>
                      );
                    })}
                  </div>
                </section>
              </>
            )}

            {/* ---------- NODE TAB 4: SERIAL & KODE ---------- */}
            {tabNode === 'serial' && (
              <>
                <section className="v-perangkat-kartu">
                  <div className="v-perangkat-kartu-judul">
                    <h3>Serial Telemetri · 115200 baud</h3>
                    <Tombol ukuran="kecil" onClick={() => { if (!jedaSerial) setBekuSerial([...fw.serial].reverse()); setJedaSerial((v) => !v); }}>
                      {jedaSerial ? '▶ Lanjut' : '⏸ Jeda'}
                    </Tombol>
                  </div>
                  <div className="v-perangkat-serial" role="log" aria-live="polite">
                    {daftarSerial.length === 0 ? (
                      <div className="v-perangkat-serial-kosong">Menunggu output JSON…</div>
                    ) : (
                      daftarSerial.map((s) => (
                        <div key={s.id} className="v-perangkat-serial-line" data-jenis={s.jenis}>
                          <span>{s.t.toFixed(1)}s</span>
                          <code>{s.teks}</code>
                        </div>
                      ))
                    )}
                  </div>
                </section>

                <section className="v-perangkat-kartu">
                  <div className="v-perangkat-kartu-judul">
                    <h3>Firmware (<code>firmware/node-esp32/sketch.ino</code>)</h3>
                    <div className="v-perangkat-aksi-inline">
                      <Tombol ukuran="kecil" onClick={() => salin(sketchEspRaw)}>{salinOk ? '✓ Tersalin' : 'Salin'}</Tombol>
                      <Tombol ukuran="kecil" onClick={() => setTampilKodeEsp((v) => !v)}>{tampilKodeEsp ? 'Tutup' : 'Buka'}</Tombol>
                    </div>
                  </div>
                  {tampilKodeEsp ? (
                    <pre className="v-perangkat-kode">{sketchEspRaw}</pre>
                  ) : (
                    <p className="v-perangkat-catatan">
                      Kode C++ ESP32 sesuai BOM 8.2: ADS1115 16-bit, MOSFET Sequential Reading, DS18B20, JSN-SR04T, sensor DO, aerator, Watchdog Drain 180 dtk, dan failsafe lokal.
                    </p>
                  )}
                </section>
              </>
            )}
          </>
        ) : (
          <>
            {/* ---------- GATEWAY TAB 1: INTEGRASI & UJI ---------- */}
            {tabGw === 'integrasi' && (
              <>
                <section className="v-perangkat-kartu">
                  <div className="v-perangkat-kartu-judul">
                    <h3>Master Smart Security Gateway</h3>
                    <a className="v-perangkat-ext" href={UNO_Q_URL} target="_blank" rel="noopener noreferrer">
                      Arduino UNO Q ↗
                    </a>
                  </div>
                  <p className="v-perangkat-catatan">
                    Arsitektur <b>Dual-Brain</b> (BOM 8.1): <b>Qualcomm Dragonwing™ QRB2210</b> menjalankan Edge AI GBDT + Keamanan Siber + MQTT lokal, sedangkan <b>STM32U585</b> memegang Hard Safety Interlock (&lt; 200 ms), Layar TFT 3,5–5", 4 LED FR-15, dan buzzer.
                  </p>
                  <div className="v-perangkat-grid-2">
                    <div className="v-perangkat-brain" data-nada={fw.mpuHang ? 'cleaning' : 'limbah'}>
                      <span>MPU · QRB2210 Linux</span>
                      <strong>{fw.mpuHang ? 'HANG / REBOOT' : 'ONLINE · AI & SEC'}</strong>
                      <small>{fw.mpuHang ? 'MQTT & Bridge diam' : `MQTT ${fw.mqttRx}↑/${fw.mqttTx}↓ · RPC ${fw.rpcCount}×`}</small>
                    </div>
                    <div className="v-perangkat-brain" data-nada={fw.feedLocked || fw.mpuHang ? 'cleaning' : 'normal'}>
                      <span>MCU · STM32U585 Zephyr</span>
                      <strong>{fw.mpuHang ? 'FAILSAFE LOCK' : fw.feedLocked ? 'LOCKED (0%)' : `SIAP (${fw.feedPortion}%)`}</strong>
                      <small>TFT {fw.layarId.replace('.', ',')}" · 4 LED · D4</small>
                    </div>
                  </div>
                </section>

                <section className="v-perangkat-kartu">
                  <div className="v-perangkat-kartu-judul">
                    <h3>1. Uji Failsafe, Jalur &amp; Dual Online/Offline</h3>
                  </div>
                  <Segmen
                    ukuran="kecil"
                    penuh
                    ariaLabel="Jalur integrasi ESP32 ke UNO Q"
                    nilai={fw.integrasiMode}
                    onUbah={onSetIntegrasiMode}
                    opsi={[
                      { nilai: 'mqtt', label: 'Wi-Fi Privat + MQTT' },
                      { nilai: 'uart', label: 'UART 3.3V (Bench)' },
                    ]}
                  />
                  <div className="v-perangkat-aksi-tumpuk">
                    <Tombol varian={fw.mpuHang ? 'daun' : 'bahaya-garis'} penuh ikon="peringatan" onClick={onToggleMpuHang}>
                      {fw.mpuHang ? 'Pulihkan MPU Linux (QRB2210 Online)' : 'Simulasi MPU Linux Hang (Uji Failsafe STM32)'}
                    </Tombol>
                    <Saklar
                      kecil
                      aktif={fw.internetOnline}
                      onUbah={onToggleInternet}
                      label={fw.internetOnline ? `Internet Online (${angka(fw.mbpsWan, 1)} Mbps)` : `Mode Offline (${fw.cloudAntrean} antre)`}
                      sub="FR-14: 100% operasi lokal tetap berjalan tanpa internet"
                    />
                  </div>
                </section>

                <section className="v-perangkat-kartu">
                  <div className="v-perangkat-kartu-judul">
                    <h3>2. Alur Integrasi 5 Tahap (PRD §4)</h3>
                  </div>
                  <ol className="v-perangkat-alur">
                    {ALUR_INTEGRASI.map((s) => (
                      <li key={s.no} data-aktif={s.no === langkahAktif ? 'true' : 'false'}>
                        <span>{s.no}</span>
                        <div>
                          <b>{s.judul}</b>
                          <small>{s.jalur}</small>
                          <p>{s.isi}</p>
                        </div>
                      </li>
                    ))}
                  </ol>
                </section>

                <section className="v-perangkat-kartu">
                  <div className="v-perangkat-kartu-judul">
                    <h3>3. Spesifikasi Arduino UNO Q 4GB</h3>
                    <Tombol ukuran="kecil" ikon="panah-kanan" onClick={() => aksi.navigasi('gateway')}>Panel Gateway</Tombol>
                  </div>
                  <dl className="v-perangkat-spek">
                    {SPEK_UNO_Q.map((sp) => (
                      <div key={sp.label}><dt>{sp.label}</dt><dd>{sp.nilai}</dd></div>
                    ))}
                  </dl>
                </section>
              </>
            )}

            {/* ---------- GATEWAY TAB 2: JALUR & PROTOKOL ---------- */}
            {tabGw === 'protokol' && (
              <>
                <section className="v-perangkat-kartu">
                  <div className="v-perangkat-kartu-judul">
                    <h3>1. Topik MQTT Lokal Privat (192.168.50.1)</h3>
                    <span className="v-perangkat-badge">0 IP Publik</span>
                  </div>
                  <div className="v-perangkat-proto-list">
                    {TOPIK_MQTT_GW.map((t) => (
                      <div key={t.topik} className="v-perangkat-proto-row">
                        <div><code>{t.topik}</code><span>{t.arah} · {t.qos}</span></div>
                        <small>{t.isi}</small>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="v-perangkat-kartu">
                  <div className="v-perangkat-kartu-judul">
                    <h3>2. Internal Bus Bridge (MessagePack-RPC)</h3>
                    <span className="v-perangkat-badge">MPU ↔ STM32</span>
                  </div>
                  <div className="v-perangkat-proto-list">
                    {RPC_BRIDGE_LIST.map((r) => (
                      <div key={r.method} className="v-perangkat-proto-row">
                        <div><code>{r.method}</code><span>{r.arah}</span></div>
                        <small>{r.fungsi}</small>
                      </div>
                    ))}
                  </div>
                </section>

                <section className="v-perangkat-kartu v-perangkat-peringatan">
                  <div className="v-perangkat-kartu-judul">
                    <h3>3. Bench-Test UART 3.3V (Opsional)</h3>
                    <Lencana nada="aerasi" kecil>3.3V ONLY</Lencana>
                  </div>
                  <p className="v-perangkat-catatan">
                    Header STM32 UNO Q murni <b>3.3V</b> dan tidak toleran 5V. Hubungkan langsung <code>GPIO17→D0</code>, <code>GPIO16←D1</code>, dan <code>GND↔GND</code>.
                  </p>
                </section>
              </>
            )}

            {/* ---------- GATEWAY TAB 3: MODUL UNO Q ---------- */}
            {tabGw === 'modul' && (
              <>
                {infoDipilihGw ? (
                  <section className="v-perangkat-kartu v-perangkat-detail">
                    <div className="v-perangkat-kartu-judul">
                      <div>
                        <small className="v-perangkat-subid"><code>{dipilih}</code> · {infoDipilihGw.peran}</small>
                        <h3>{infoDipilihGw.nama}</h3>
                      </div>
                      <Tombol ukuran="kecil" varian="hantu" onClick={() => onPilihPart(null)}>Tutup</Tombol>
                    </div>
                    <div className="v-perangkat-nilai-live">Status live: <b>{infoDipilihGw.nilai(fw)}</b></div>
                    <div className="v-perangkat-subchip">Bus: <code>{infoDipilihGw.bus}</code></div>
                    <p className="v-perangkat-catatan">{infoDipilihGw.fungsi}</p>
                    <div className="v-perangkat-aksi-baris">
                      <Tombol ukuran="kecil" onClick={() => onFokusKameraGw(infoDipilihGw.kamera)}>Fokus di 3D</Tombol>
                      {dipilih === 'esp32_link' && (
                        <Tombol ukuran="kecil" varian="utama" onClick={() => onLompat('skematik', 'overview')}>Buka Skematik ESP32 →</Tombol>
                      )}
                    </div>
                  </section>
                ) : (
                  <p className="v-perangkat-tip">Klik modul di 3D (QRB2210, STM32U585, Bridge RPC, Layar TFT 3,5–5", 4 LED FR-15, atau Cloud) untuk melihat detailnya.</p>
                )}

                {daftarGrupGw.map((g) => (
                  <details key={g.id} open className="v-perangkat-kartu v-perangkat-akordeon">
                    <summary className="v-perangkat-akordeon-kepala">
                      <span className="v-perangkat-grup-tanda" style={{ background: g.warna }} />
                      <b>{g.judul}</b>
                      <small>{g.item.length} modul</small>
                    </summary>
                    <div className="v-perangkat-akordeon-isi">
                      {g.item.map((id) => {
                        const info = MODUL_GW[id];
                        return (
                          <button
                            key={id}
                            type="button"
                            className="v-perangkat-part-row"
                            data-aktif={dipilih === id ? 'true' : 'false'}
                            onClick={() => { onPilihPart(id); onFokusKameraGw(info.kamera); }}
                          >
                            <div><b>{info.nama}</b><small>{info.peran}</small></div>
                            <span>{info.nilai(fw)}</span>
                          </button>
                        );
                      })}
                    </div>
                  </details>
                ))}

                <section className="v-perangkat-kartu">
                  <div className="v-perangkat-kartu-judul">
                    <h3>Pinout &amp; Bus UNO Q 4GB (BOM 8.1)</h3>
                    <span className="v-perangkat-badge">3.3V Logic</span>
                  </div>
                  <div className="v-perangkat-pin-tabel">
                    {PINOUT_UNO_Q.map((p) => (
                      <div key={p.pin} className="v-perangkat-pin-row">
                        <span className="v-perangkat-gpio">{p.pin}</span>
                        <span className="v-perangkat-mode">{p.domain}</span>
                        <span className="v-perangkat-ket" title={p.fungsi}>{p.ke} — {p.fungsi}</span>
                      </div>
                    ))}
                  </div>
                </section>
              </>
            )}

            {/* ---------- GATEWAY TAB 4: LOG & KODE ---------- */}
            {tabGw === 'kode' && (
              <>
                <section className="v-perangkat-kartu">
                  <div className="v-perangkat-kartu-judul">
                    <h3>Monitor Integrasi Live</h3>
                    <Tombol ukuran="kecil" onClick={() => { if (!jedaLog) setBekuLog([...(fw.integrasiLog || [])].reverse()); setJedaLog((v) => !v); }}>
                      {jedaLog ? '▶ Lanjut' : '⏸ Jeda'}
                    </Tombol>
                  </div>
                  <div className="v-perangkat-serial" role="log" aria-live="polite">
                    {daftarLog.length === 0 ? (
                      <div className="v-perangkat-serial-kosong">Menunggu paket MQTT &amp; Bridge RPC…</div>
                    ) : (
                      daftarLog.map((s) => (
                        <div key={s.id} className="v-perangkat-serial-line" data-jenis={s.jenis}>
                          <span className="v-perangkat-logtag">{s.jalur}</span>
                          <code>[{s.arah}] {s.teks}</code>
                        </div>
                      ))
                    )}
                  </div>
                </section>

                <section className="v-perangkat-kartu">
                  <div className="v-perangkat-kartu-judul">
                    <h3>Kode Sumber (<code>{kodeAktif.file}</code>)</h3>
                    <Tombol ukuran="kecil" onClick={() => salin(kodeAktif.isi)}>{salinOk ? '✓ Tersalin' : 'Salin'}</Tombol>
                  </div>
                  <Segmen
                    ukuran="kecil"
                    penuh
                    ariaLabel="Pilih file kode firmware"
                    nilai={pilihKode}
                    onUbah={setPilihKode}
                    opsi={KODE_SUMBER.map((k) => ({ nilai: k.id, label: k.label }))}
                  />
                  <pre className="v-perangkat-kode">{kodeAktif.isi}</pre>
                </section>
              </>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
