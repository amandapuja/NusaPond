// =============================================================
// Header.jsx — Bilah atas: judul tampilan, kapsul jam simulasi
// (jeda/lanjut + "Hari X · DOC Y · HH.MM" + kecepatan/timelapse),
// chip cuaca · internet · keamanan, lonceng notifikasi, Demo Juri,
// dan menu lainnya (skala, konfigurasi, timelapse, reset, opsi).
// Responsif lewat container query (lebar header), < 900 px dua baris.
// =============================================================
import Ikon from '../Ikon.jsx';
import Chip from '../Chip.jsx';
import Tombol from '../Tombol.jsx';
import Segmen from '../Segmen.jsx';
import Saklar from '../Saklar.jsx';
import Popover from '../Popover.jsx';
import { LogoMark } from '../Logo.jsx';
import { angka, persenDari } from '../format.js';
import { BRAND } from '../../config/brand.js';
import { KECEPATAN, SKALA, KONFIGURASI } from '../../sim/konstanta.js';

/** Label kecepatan: dari KECEPATAN, atau dibangkitkan untuk nilai kustom (timelapse/saran modul). */
export function labelKecepatan(v) {
  const ada = KECEPATAN.find((k) => k.v === v);
  if (ada) return ada.label;
  if (v >= 3600) return `${angka(v / 3600, v % 3600 ? 1 : 0)} jam/dtk`;
  if (v >= 60) return `${angka(v / 60, v % 60 ? 1 : 0)} mnt/dtk`;
  return `${angka(v, 0)}×`;
}

function MenuLain({ tutup, aksi, opsiSim, autoLambat, onAturAutoLambat, timelapse }) {
  return (
    <>
      <div className="menu-label">Simulasi</div>
      <div className="menu-blok">
        <Segmen
          label="Skala kolam"
          ukuran="kecil"
          penuh
          opsi={Object.values(SKALA).map((s) => ({ nilai: s.id, label: s.id === 'klaster' ? 'Klaster 4 kolam' : 'Prototipe 5×5 m', title: `${s.nama} — ${s.ringkas}` }))}
          nilai={opsiSim?.skala}
          onUbah={(v) => {
            aksi.aturSkala(v);
            tutup();
          }}
        />
        <Segmen
          label="Sensor DO (konfigurasi pengadaan)"
          ukuran="kecil"
          penuh
          opsi={Object.values(KONFIGURASI).map((k) => ({ nilai: k.id, label: k.nama, title: k.ringkas }))}
          nilai={opsiSim?.konfigurasi}
          onUbah={(v) => {
            aksi.aturKonfigurasi(v);
            tutup();
          }}
        />
      </div>
      <div className="menu-garis" />
      <div className="menu-label">Timelapse</div>
      <button
        type="button"
        className="menu-item"
        disabled={Boolean(timelapse)}
        onClick={() => {
          aksi.timelapse(24);
          tutup();
        }}
      >
        <Ikon nama="maju-cepat" />
        Percepat 24 jam
        <span className="menu-item-sub">±24 dtk</span>
      </button>
      <button
        type="button"
        className="menu-item"
        disabled={Boolean(timelapse)}
        onClick={() => {
          aksi.timelapse(168);
          tutup();
        }}
      >
        <Ikon nama="maju-cepat" />
        Percepat 7 hari
        <span className="menu-item-sub">±30 dtk</span>
      </button>
      <div className="menu-garis" />
      <div className="menu-blok">
        <Saklar
          kecil
          aktif={autoLambat}
          onUbah={onAturAutoLambat}
          label="Perlambat otomatis"
          sub="Waktu melambat saat serangan/insiden agar deteksi terlihat"
        />
      </div>
      <div className="menu-garis" />
      <button
        type="button"
        className="menu-item bahaya"
        onClick={() => {
          aksi.reset();
          tutup();
        }}
      >
        <Ikon nama="reset" />
        Ulang simulasi
        <span className="menu-item-sub">seed baru</span>
      </button>
      <div className="menu-garis" />
      <div className="menu-catatan">
        <span>
          <kbd>Spasi</kbd> jeda/lanjut · seed {angka(opsiSim?.seed, 0)}
        </span>
        <span>
          {BRAND.nama} · {BRAND.program}
        </span>
      </div>
    </>
  );
}

/**
 * @param {object} props
 * @param {{id:string,label:string,deskripsi?:string,ikon:string}} props.tampilan  info tampilan aktif
 * @param {ReturnType<import('./status.js').infoHeader>} props.info                  data chip
 * @param {number} props.kecepatan
 * @param {boolean} props.jalan
 * @param {null|{jam:number, mulaiT:number, selesaiT:number}} props.timelapse
 * @param {null|object} props.demo
 * @param {number} props.belumDibaca
 * @param {boolean} props.adaKritis      ada notifikasi kritis belum dibaca
 * @param {number} props.tSim            sim.t (progres timelapse)
 * @param {object} props.aksi            objek aksi App
 * @param {{seed:number, skala:string, konfigurasi:string}} props.opsiSim
 * @param {boolean} props.autoLambat
 * @param {(b:boolean)=>void} props.onAturAutoLambat
 */
export default function Header({ tampilan, info, kecepatan, jalan, timelapse, demo, belumDibaca = 0, adaKritis, tSim, aksi, opsiSim, autoLambat, onAturAutoLambat }) {
  const opsiKecepatan = KECEPATAN.some((k) => k.v === kecepatan) ? KECEPATAN : [...KECEPATAN, { v: kecepatan, label: labelKecepatan(kecepatan) }].sort((a, b) => a.v - b.v);
  const progres = timelapse ? Math.max(0, Math.min(1, (tSim - timelapse.mulaiT) / Math.max(1, timelapse.selesaiT - timelapse.mulaiT))) : 0;
  const { jam, cuaca, internet, keamanan } = info;

  return (
    <header className="header">
      <div className="header-judul">
        <a href="#/twin" className="header-mark" aria-label={`${BRAND.nama} — ke Digital Twin`}>
          <LogoMark ukuran={30} />
        </a>
        <div className="header-judul-teks">
          <h1>{tampilan?.label || BRAND.nama}</h1>
          {tampilan?.deskripsi && <p className="header-desk">{tampilan.deskripsi}</p>}
        </div>
      </div>

      <div className="header-status">
        <div className="kapsul-sim" role="group" aria-label="Kontrol waktu simulasi">
          <button
            type="button"
            className="kapsul-tombol"
            onClick={jalan ? aksi.jeda : aksi.lanjut}
            aria-label={jalan ? 'Jeda simulasi (Spasi)' : 'Lanjutkan simulasi (Spasi)'}
            title={jalan ? 'Jeda (Spasi)' : 'Lanjut (Spasi)'}
            data-jalan={jalan ? 'true' : 'false'}
          >
            <Ikon nama={jalan ? 'pause' : 'play'} ukuran={15} />
          </button>
          <span className="kapsul-jam" title="Waktu simulasi: hari ke-, Day of Culture, jam" aria-live="off">
            <Ikon nama={jam.malam ? 'bulan' : 'matahari'} ukuran={15} />
            <span className="kapsul-jam-teks">
              <span className="kapsul-hari">Hari {jam.hari}</span>
              <span className="kapsul-pemisah" aria-hidden="true">·</span>
              <span className="kapsul-doc">DOC {jam.doc}</span>
              <span className="kapsul-pemisah" aria-hidden="true">·</span>
              <strong>{jam.jamMenit}</strong>
            </span>
          </span>
          {timelapse ? (
            <span className="kapsul-timelapse" title="Timelapse berjalan — waktu akan kembali normal saat selesai">
              <Ikon nama="maju-cepat" ukuran={13} />
              {timelapse.jam >= 48 ? `${angka(timelapse.jam / 24, 0)} hari` : `${angka(timelapse.jam, 0)} jam`} · {persenDari(progres, 0)}
              <button type="button" className="kapsul-batal" onClick={() => aksi.batalTimelapse?.()} aria-label="Batalkan timelapse" title="Batalkan timelapse">
                <Ikon nama="tutup" ukuran={12} />
              </button>
            </span>
          ) : (
            <label className="kapsul-kecepatan" title="Kecepatan simulasi">
              <span className="sr-only">Kecepatan simulasi</span>
              <Ikon nama="kecepatan" ukuran={14} />
              <select value={kecepatan} onChange={(e) => aksi.aturKecepatan(Number(e.target.value))}>
                {opsiKecepatan.map((k) => (
                  <option key={k.v} value={k.v}>
                    {k.label}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        <Chip ikon={cuaca.ikon} nada={cuaca.nada} onClick={() => aksi.navigasi('ai')} title={cuaca.judul} className="chip-cuaca">
          {cuaca.teks}
        </Chip>
        <Chip ikon={internet.ikon} nada={internet.online ? undefined : 'aerasi'} onClick={() => aksi.navigasi('gateway')} title={internet.judul} className="chip-internet">
          <span className="chip-internet-status" data-online={internet.online ? 'true' : 'false'}>
            {internet.online ? 'Online' : 'Offline'}
          </span>
          <span className="chip-internet-sisa">{internet.teks.replace(/^(Online|Offline)/, '')}</span>
        </Chip>
        <Chip ikon={keamanan.ikon} nada={keamanan.nada} kedip={keamanan.kedip} onClick={() => aksi.navigasi('keamanan')} title={keamanan.judul} className="chip-keamanan">
          {keamanan.teks}
        </Chip>
      </div>

      <div className="header-aksi">
        <button
          type="button"
          className="tombol hantu ikon-saja tombol-lonceng"
          onClick={aksi.bukaNotifikasi}
          aria-label={`Notifikasi: ${belumDibaca} belum dibaca`}
          title="Notifikasi"
        >
          <Ikon nama="lonceng" ukuran={19} />
          {belumDibaca > 0 && (
            <span className="lonceng-badge" data-nada={adaKritis ? 'cleaning' : 'limbah'}>
              {belumDibaca > 99 ? '99+' : belumDibaca}
            </span>
          )}
        </button>
        <Tombol
          varian={demo ? 'bahaya-garis' : 'daun'}
          ikon={demo ? 'pause' : 'play'}
          className="tombol-demo"
          onClick={demo ? aksi.hentikanDemo : aksi.jalankanDemo}
          title={demo ? 'Hentikan Tur Animasi 4 Kolam' : 'Jalankan Tur Animasi Simulasi Klaster 4 Kolam di Digital Twin 3D'}
        >
          <span className="tombol-demo-teks">{demo ? 'Hentikan tur' : 'Tur 4 Kolam'}</span>
        </Tombol>
        <Popover tombol={{ ikon: 'lainnya', ikonSaja: true, title: 'Menu lainnya', varian: 'hantu' }} rata="kanan" lebar={312} label="Menu lainnya">
          {(tutup) => (
            <MenuLain tutup={tutup} aksi={aksi} opsiSim={opsiSim} autoLambat={autoLambat} onAturAutoLambat={onAturAutoLambat} timelapse={timelapse} />
          )}
        </Popover>
      </div>
    </header>
  );
}
