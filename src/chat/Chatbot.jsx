// =============================================================
// Chatbot — asisten lokal melayang + panel narasi Demo Juri.
// =============================================================
import { useEffect, useRef, useState } from 'react';
import Ikon from '../ui/Ikon.jsx';
import Tombol from '../ui/Tombol.jsx';
import BatasGalat from '../ui/BatasGalat.jsx';
import { jawab, SARAN_AWAL } from './otak.js';
import { DURASI_DEMO_DTK } from './demo.js';
import { BRAND } from '../config/brand.js';
import './chat.css';

let nomor = 0;
const pesan = (dari, teks, saran) => ({ id: ++nomor, dari, teks, saran });

export default function Chatbot({ sim, aksi, buka, teksAwal, nAwal, narasi, demo, onBuka, onTutup, idKolam }) {
  const [daftar, setDaftar] = useState(() => [pesan('bot', `Halo! Saya asisten lokal ${BRAND.nama} — berjalan di perangkat tanpa API berbayar. Tanya status kolam, cuaca, atau minta saya menjalankan skenario.`, SARAN_AWAL)]);
  const [isi, setIsi] = useState('');
  const bawah = useRef(null);
  const input = useRef(null);

  const kirim = (teks) => {
    const t = String(teks || '').trim();
    if (!t) return;
    let r;
    try { r = jawab(t, { sim, aksi, idKolam }); } catch (e) { r = { teks: `Perintah gagal dijalankan: ${e.message}` }; }
    setDaftar((d) => [...d.slice(-60), pesan('saya', t), pesan('bot', r.teks, r.saran)]);
    setIsi('');
  };

  useEffect(() => { if (nAwal && teksAwal) kirim(teksAwal); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [nAwal]);
  useEffect(() => { bawah.current?.scrollIntoView({ block: 'end' }); }, [daftar.length, narasi.length, buka]);
  useEffect(() => { if (buka) setTimeout(() => input.current?.focus(), 50); }, [buka]);

  if (!buka) {
    return (
      <div className="chat-fab">
        <Tombol varian="utama" ikon="chat" onClick={onBuka} title="Buka asisten lokal" className="v-chat-fab">
          {demo ? `Tur ${demo.i + 1}/${demo.total}` : 'Asisten'}
        </Tombol>
      </div>
    );
  }
  return (
    <section className="chat-panel v-chat" aria-label="Asisten lokal">
      <header className="v-chat-kepala">
        <span className="v-chat-ikon"><Ikon nama="chat" ukuran={18} /></span>
        <div><strong>Asisten lokal</strong><small>berbasis aturan · offline · Rp0</small></div>
        <button type="button" className="tombol hantu ikon-saja" onClick={onTutup} aria-label="Tutup asisten" title="Tutup"><Ikon nama="tutup" ukuran={17} /></button>
      </header>
      {demo && (
        <div className="v-chat-demo">
          <div className="v-chat-demo-kepala">
            <strong>Tur 4 Kolam · langkah {Math.min(demo.i + 1, demo.total)}/{demo.total}</strong>
            <button type="button" className="tombol kecil bahaya-garis" onClick={aksi.hentikanDemo}>Hentikan</button>
          </div>
          <div className="v-chat-demo-progres"><span style={{ width: `${(100 * demo.i) / demo.total}%` }} /></div>
          <small>Total ±{Math.round(DURASI_DEMO_DTK / 60)} menit</small>
        </div>
      )}
      <BatasGalat nama="Asisten" kecil kunciReset={daftar.length}>
        <div className="v-chat-isi" aria-live="polite">
          {daftar.map((m) => (
            <div key={m.id} className="v-chat-pesan" data-dari={m.dari}>
              <p>{m.teks}</p>
              {m.saran && m.dari === 'bot' && (
                <div className="v-chat-saran">
                  {m.saran.map((s) => <button key={s} type="button" onClick={() => kirim(s)}>{s}</button>)}
                </div>
              )}
            </div>
          ))}
          {narasi.map((n) => (
            <div key={`n${n.id}`} className="v-chat-pesan v-chat-narasi" data-dari="demo">
              <b>{n.pilar} · {n.judul}</b>
              <p>{n.teks}</p>
            </div>
          ))}
          <div ref={bawah} />
        </div>
      </BatasGalat>
      <form className="v-chat-form" onSubmit={(e) => { e.preventDefault(); kirim(isi); }}>
        <input ref={input} className="input" value={isi} onChange={(e) => setIsi(e.target.value)} placeholder="mis. status kolam 2" aria-label="Pesan untuk asisten" />
        <button type="submit" className="tombol utama ikon-saja" aria-label="Kirim" title="Kirim"><Ikon nama="kirim" ukuran={16} /></button>
      </form>
    </section>
  );
}
