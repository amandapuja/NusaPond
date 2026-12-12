// =============================================================
// Gateway Lokal — Master Smart Security Gateway Arduino Uno Q 4GB:
// mockup layar TFT 3,5"/5", LED & buzzer, tombol fisik Manual Feed,
// Dual Online/Offline + antrean sinkron cloud, Internal Bus RPC MPU↔STM32, MQTT.
// =============================================================
import { useState } from 'react';
import Kartu from '../../ui/Kartu.jsx';
import Ikon from '../../ui/Ikon.jsx';
import Led from '../../ui/Led.jsx';
import Lencana from '../../ui/Lencana.jsx';
import Saklar from '../../ui/Saklar.jsx';
import Segmen from '../../ui/Segmen.jsx';
import StatTile from '../../ui/StatTile.jsx';
import Tabel from '../../ui/Tabel.jsx';
import Tombol from '../../ui/Tombol.jsx';
import PanelSkenario from '../../ui/PanelSkenario.jsx';
import { angka, jamMenit, jamMenitDetik, hariJam, ms, durasi } from '../../ui/format.js';
import { GATEWAY, INFO_STATE } from '../../sim/konstanta.js';
import './gateway.css';

function LayarTft({ sim }) {
  const gw = sim.gateway;
  const layar = GATEWAY.LAYAR.find((l) => l.id === gw.layarId) || GATEWAY.LAYAR[1];
  const besar = layar.id === '5';
  const L = sim.limbah.ringkasan();
  const rk = sim.keamanan.ringkasan;
  const hang = gw.mpu.status === 'HANG';
  return (
    <div className="v-gateway-bingkai" data-ukuran={layar.id}>
      <div className="v-gateway-layar" style={{ aspectRatio: `${layar.w} / ${layar.h}` }} role="img" aria-label={`Layar ${layar.nama}`}>
        {hang ? (
          <div className="v-gateway-hang">
            <Ikon nama="sinkron" ukuran={besar ? 40 : 28} />
            <strong>MPU REBOOT…</strong>
            <span>STM32 memegang kunci pakan · watchdog ESP32 aktif</span>
          </div>
        ) : (
          <>
            <div className="v-gateway-bar">
              <span>{jamMenit(sim.t)} · Hari {sim.hari} · DOC {sim.doc}</span>
              <span data-on={gw.internet.online ? 'true' : 'false'}>{gw.internet.online ? `ONLINE ${angka(gw.internet.mbpsWan, 1)} Mbps` : `OFFLINE · ${gw.cloud.antrean} antre`}</span>
            </div>
            <div className="v-gateway-kolam" data-n={sim.kolam.length}>
              {sim.kolam.map((k) => {
                const info = INFO_STATE[k.fsm.state];
                return (
                  <div key={k.id} className="v-gateway-sel" data-nada={info?.nada}>
                    <div className="v-gateway-sel-kepala"><b>K{k.id}</b><span>{info?.label}</span></div>
                    <p>{sim.teksLayar(k)}</p>
                    <div className="v-gateway-sel-angka">
                      <span>pH {k.ukur.ph == null ? 'NULL' : angka(k.ukur.ph, 2)}</span>
                      <span>TDS {k.ukur.tds == null ? 'NULL' : angka(k.ukur.tds, 0)}</span>
                      {besar && <span>{angka(k.ukur.suhu, 1)}°C</span>}
                      {sim.adaDo && <span>DO {k.ukur.do == null ? 'NULL' : angka(k.ukur.do, 1)}</span>}
                      <span>R {angka(k.ai.risiko, 2)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
            <div className="v-gateway-bawah">
              <span data-nada={L.nada}>LIMBAH: {L.layar}</span>
              {besar && <span data-nada={rk.insidenAktif ? 'keamanan' : 'normal'}>KEAMANAN: {rk.insidenAktif ? `${rk.insidenAktif} insiden · ${rk.terisolasi} node terisolasi` : `aman · ${rk.totalPerangkat} perangkat`}</span>}
            </div>
          </>
        )}
      </div>
      <div className="v-gateway-label">{layar.nama}</div>
    </div>
  );
}

function PanelFisik({ sim, aksi }) {
  const gw = sim.gateway;
  const tekan = (k) => {
    const r = sim.tekanPakanManual(k.id, 'fisik');
    aksi.toast({ level: r.diterima ? 'aman' : 'peringatan', judul: `Tombol fisik K${k.id}: ${r.diterima ? 'DITERIMA' : 'DITOLAK'}`, isi: `${r.alasan}${r.latensiMs != null ? ` · ${ms(r.latensiMs)}` : ''}` });
    aksi.segarkan();
  };
  const led = [
    { id: 'normal', label: 'Normal', nada: 'normal', nyala: gw.led.normal },
    { id: 'peringatan', label: 'Warning', nada: 'aerasi', nyala: gw.led.peringatan },
    { id: 'lockout', label: 'Lockout', nada: 'cleaning', nyala: gw.led.lockout },
    { id: 'keamanan', label: 'Security Alert', nada: 'keamanan', nyala: gw.led.keamanan, kedip: gw.led.keamanan },
  ];
  return (
    <div className="v-gateway-panel">
      <div className="v-gateway-led">
        {led.map((l) => <Led key={l.id} nada={l.nada} nyala={l.nyala} kedip={l.kedip} label={l.label} ukuran={14} />)}
      </div>
      <div className="v-gateway-tombol">
        {sim.kolam.map((k) => (
          <button key={k.id} type="button" className="v-gateway-tombol-fisik" data-kunci={sim.terkunci(k) ? 'true' : 'false'} onClick={() => tekan(k)} title={`Manual Feed Kolam ${k.id}${sim.terkunci(k) ? ' (terkunci)' : ''}`}>
            <span /> FEED K{k.id}
          </button>
        ))}
      </div>
      <div className="v-gateway-buzzer" data-aktif={gw.buzzer.aktif && !gw.buzzer.bisu ? 'true' : 'false'}>
        <Ikon nama={gw.buzzer.bisu ? 'bisu' : 'buzzer'} ukuran={20} />
        <div>
          <strong>Buzzer {gw.buzzer.aktif ? (gw.buzzer.bisu ? '(dibisukan)' : 'BERBUNYI') : 'diam'}</strong>
          <small>{gw.buzzer.alasan || 'Tidak ada alarm'} · {gw.buzzer.hitung} kali</small>
        </div>
        <Saklar kecil aktif={gw.buzzer.bisu} onUbah={(v) => { sim.aturBisu(v); aksi.segarkan(); }} label="Bisu" />
      </div>
    </div>
  );
}

export default function GatewayView({ sim, aksi, idKolam }) {
  const gw = sim.gateway;
  const [log, setLog] = useState('rpc');
  const kpi = sim.kpi();
  const online = gw.internet.online;
  return (
    <div className="halaman v-gateway">
      <div className="v-gateway-stat">
        <StatTile label="MPU (Debian Linux)" nilai={gw.mpu.status} nada={gw.mpu.status === 'OK' ? 'normal' : 'cleaning'} ikon="server" sub={`reboot ${gw.mpu.reboot}×`} />
        <StatTile label="STM32 (real-time)" nilai={gw.stm32.status} nada="normal" ikon="chip" sub={gw.stm32.kunciDipegang.length ? `memegang kunci K${gw.stm32.kunciDipegang.join(', K')}` : 'tidak memegang kunci'} />
        <StatTile label="Internet" nilai={online ? 'Online' : 'Offline'} nada={online ? 'normal' : 'aerasi'} ikon={online ? 'wifi' : 'wifi-mati'} sub={online ? `${angka(gw.internet.mbpsWan, 1)} Mbps · ${angka(gw.internet.latensiMs, 0)} ms` : `offline ${durasi(kpi.detikOffline, { ringkas: true })}`} />
        <StatTile label="Antrean mirror web" nilai={gw.cloud.antrean} ikon="cloud" sub={`${gw.cloud.status} · gratis Rp0 (opsional)`} nada={gw.cloud.antrean ? 'limbah' : undefined} />
        <StatTile label="Fungsi saat offline" nilai={kpi.fungsiOfflinePersen} des={0} satuan="%" sub="evaluasi AI & interlock lokal" nada="normal" ikon="perisai-cek" />
      </div>

      <div className="v-gateway-dua">
        <Kartu judul="Layar gateway" sub="Status multi-kolam, badge FSM, limbah & keamanan" ikon="layar"
          aksi={<Segmen ukuran="kecil" nilai={gw.layarId} onUbah={(id) => { sim.aturLayar(id); aksi.segarkan(); }} ariaLabel="Ukuran layar" opsi={GATEWAY.LAYAR.map((l) => ({ nilai: l.id, label: `${l.id.replace('.', ',')}"` }))} />}>
          <LayarTft sim={sim} />
        </Kartu>
        <Kartu judul="Panel fisik gateway" sub="LED indikator, tombol Manual Feed per kolam, buzzer" ikon="gateway"
          aksi={<Tombol ukuran="kecil" varian="garis" ikon="chip" onClick={() => aksi.bukaPerangkat({ ruang: 'gateway' })}>Lihat UNO Q 3D</Tombol>}>
          <PanelFisik sim={sim} aksi={aksi} />
        </Kartu>
      </div>

      <div className="v-gateway-dua">
        <Kartu judul="Dual Online/Offline" sub="Inti AI, database lokal & interlock tetap jalan tanpa internet" ikon="sinkron" nada={online ? undefined : 'aerasi'}>
          <div className="tumpuk">
            <Saklar aktif={online} onUbah={(v) => { sim.aturInternet(v); aksi.segarkan(); }} label={online ? 'Internet tersambung' : 'Internet terputus'} sub="Matikan untuk menguji mode offline (data mengantre lalu dikirim ulang)" />
            <div className="v-gateway-alur" data-online={online ? 'true' : 'false'}>
              <span><Ikon nama="sensor" ukuran={16} /> Node ESP32</span>
              <i />
              <span><Ikon nama="gateway" ukuran={16} /> Gateway (MQTT lokal + SQLite)</span>
              <i data-putus={online ? undefined : 'true'} />
              <span><Ikon nama={online ? 'cloud' : 'cloud-mati'} ukuran={16} /> Web Twin Gratis ({gw.cloud.platform} · Rp0)</span>
            </div>
            <div className="grid-3">
              <StatTile kecil label="Tersinkron web" nilai={gw.cloud.terkirim} />
              <StatTile kecil label="Sinkron terakhir" nilai={jamMenit(gw.cloud.terakhirSinkronT)} />
              <StatTile kecil label="Biaya langganan" nilai={`Rp${angka(kpi.biayaCloudRp ?? 0, 0)}/bln`} sub="100% proses lokal di UNO Q 4GB" />
            </div>
          </div>
        </Kartu>
        <Kartu judul="Skenario sistem" ikon="play">
          <PanelSkenario sim={sim} aksi={aksi} idKolam={idKolam} kategori={['sistem', 'koneksi']} />
          <p className="v-gateway-catatan">MPU hang saat kuras: STM32 tetap memegang kunci pakan dan watchdog ESP32 menutup drain bila batas volume tercapai.</p>
        </Kartu>
      </div>

      <Kartu judul="Log komunikasi" ikon="tabel" tanpaPad
        aksi={<Segmen ukuran="kecil" nilai={log} onUbah={setLog} ariaLabel="Jenis log" opsi={[{ nilai: 'rpc', label: 'Internal Bus RPC' }, { nilai: 'mqtt', label: 'MQTT' }, { nilai: 'sistem', label: 'Log sistem' }]} />}>
        {log === 'rpc' && (
          <Tabel padat zebra maksTinggi={320} data={sim.rpc.slice(0, 80)} kunciBaris="id" kosong="Belum ada pesan RPC"
            kolom={[
              { kunci: 't', label: 'Waktu', mono: true, render: (v) => jamMenitDetik(v) },
              { kunci: 'arah', label: 'Arah', render: (v) => <Lencana nada={v.startsWith('MPU') ? 'limbah' : 'teal'} kecil>{v}</Lencana> },
              { kunci: 'metode', label: 'Metode', mono: true },
              { kunci: 'data', label: 'Data', mono: true, render: (v) => <code className="v-gateway-json">{JSON.stringify(v)}</code> },
            ]} />
        )}
        {log === 'mqtt' && (
          <Tabel padat zebra maksTinggi={320} data={sim.mqtt.slice(0, 80)} kunciBaris="id" kosong="Belum ada pesan MQTT"
            kolom={[
              { kunci: 't', label: 'Waktu', mono: true, render: (v) => jamMenitDetik(v) },
              { kunci: 'topik', label: 'Topik', mono: true },
              { kunci: 'arah', label: 'Arah' },
              { kunci: 'qos', label: 'QoS', rata: 'kanan', render: (v, b) => `${v ?? 1}${b.retain ? ' · R' : ''}` },
              { kunci: 'payload', label: 'Payload', mono: true, render: (v) => <code className="v-gateway-json">{JSON.stringify(v)}</code> },
            ]} />
        )}
        {log === 'sistem' && (
          <Tabel padat zebra maksTinggi={320} data={sim.log.slice(0, 100)} kunciBaris={(b, i) => b.id ?? i} kosong="Belum ada log"
            kolom={[
              { kunci: 't', label: 'Waktu', render: (v) => hariJam(v) },
              { kunci: 'level', label: 'Level', render: (v) => <Lencana nada={v === 'kritis' ? 'cleaning' : v === 'peringatan' ? 'aerasi' : v === 'aman' ? 'normal' : 'netral'} kecil>{v}</Lencana> },
              { kunci: 'sumber', label: 'Sumber', mono: true },
              { kunci: 'teks', label: 'Pesan' },
            ]} />
        )}
      </Kartu>
    </div>
  );
}
