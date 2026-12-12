// =============================================================
// uji_skenario.mjs — Uji perilaku simulator tanpa UI (docs/SPEC.md §5.1)
// Jalankan: node ml/uji_skenario.mjs   (npm run uji)
// Mencetak LULUS/GAGAL per target + angka kunci; exit code 1 bila ada GAGAL.
// =============================================================
import { Simulator } from '../src/sim/engine.js';
import { STATE, T_MULAI } from '../src/sim/konstanta.js';
import { INFO_MODEL } from '../src/ai/risiko.js';

const hasil = [];
const latensiSemua = [];
const f = (x, d = 2) => (Number.isFinite(x) ? x.toFixed(d) : String(x));
function catat(no, judul, lulus, rincian) {
  hasil.push({ no, judul, lulus, rincian });
  console.log(`${lulus ? 'LULUS' : 'GAGAL'}  #${no} ${judul}\n        ${rincian}`);
}
/** Majukan sim `detik` dengan pengamat tiap langkah 5 dtk. */
function jalan(sim, detik, amati) {
  const n = Math.round(detik / 5);
  for (let i = 0; i < n; i++) { sim.maju(5); if (amati && amati(sim) === false) return; }
}
const jamKe = (sim) => (sim.t - T_MULAI) / 3600;
const keJam = (sim, jamHari) => { // majukan ke jam tertentu hari berjalan (atau besok)
  let target = Math.floor(sim.t / 86400) * 86400 + jamHari * 3600;
  if (target <= sim.t) target += 86400;
  return target - sim.t;
};
const manual = (sim, id, sumber) => { const r = sim.tekanPakanManual(id, sumber); if (!r.diterima && r.latensiMs != null) latensiSemua.push(r.latensiMs); return r; };

// ---------- 1. Baseline 48 jam ----------
{
  const sim = new Simulator({});
  const st = { n: 0, normal: 0, aerasiCuaca: 0, lain: 0, kunci: 0 };
  const rng = { ph: [9, 0], do: [99, 0], suhu: [99, 0], tds: [9999, 0] };
  let risikoMaks = 0;
  const doMinJam = {};
  let isolasi = 0;
  jalan(sim, 48 * 3600, (s) => {
    if (s.t % 60) return;
    for (const k of s.kolam) {
      st.n++;
      if (k.fsm.state === STATE.NORMAL) st.normal++;
      else if (k.fsm.state === STATE.AERATION_ALERT && !k.fsm.alasan.startsWith('DO')) st.aerasiCuaca++;
      else st.lain++;
      if (s.terkunci(k)) st.kunci++;
      if (k.terisolasi) isolasi++;
      const a = k.air;
      rng.ph = [Math.min(rng.ph[0], a.ph), Math.max(rng.ph[1], a.ph)];
      rng.do = [Math.min(rng.do[0], a.do), Math.max(rng.do[1], a.do)];
      rng.suhu = [Math.min(rng.suhu[0], a.suhu), Math.max(rng.suhu[1], a.suhu)];
      rng.tds = [Math.min(rng.tds[0], a.tds), Math.max(rng.tds[1], a.tds)];
      risikoMaks = Math.max(risikoMaks, k.ai.risiko);
      if (k.id === 1) {
        const hari = s.hari;
        if (!doMinJam[hari] || a.do < doMinJam[hari].do) doMinJam[hari] = { do: a.do, jam: s.jam };
      }
    }
  });
  const pNormal = (100 * st.normal) / st.n;
  const pNormalCuaca = (100 * (st.normal + st.aerasiCuaca)) / st.n;
  const subuh = Object.values(doMinJam).filter((x) => x.jam >= 0 && x.jam <= 8.5).length >= Object.keys(doMinJam).length - 1;
  const lulus = pNormalCuaca >= 97 && rng.ph[0] >= 7.35 && rng.ph[1] <= 8.35 && rng.do[0] >= 4.5 && rng.do[1] <= 8.6
    && rng.suhu[0] >= 26 && rng.suhu[1] <= 31 && rng.tds[0] >= 280 && rng.tds[1] <= 520 && risikoMaks < 0.4 && st.kunci === 0 && isolasi === 0 && subuh;
  catat(1, 'Baseline 48 jam tanpa skenario', lulus,
    `NORMAL ${f(pNormal, 1)}% (+aerasi antisipatif cuaca ${f(pNormalCuaca - pNormal, 1)}%) · pH ${f(rng.ph[0])}–${f(rng.ph[1])} · DO ${f(rng.do[0])}–${f(rng.do[1])} · suhu ${f(rng.suhu[0], 1)}–${f(rng.suhu[1], 1)} · TDS ${f(rng.tds[0], 0)}–${f(rng.tds[1], 0)} · risiko maks ${f(risikoMaks)} · kunci ${st.kunci} · isolasi ${isolasi} · DO min per hari ${Object.values(doMinJam).map((x) => `${f(x.do)}@${f(x.jam, 1)}j`).join(', ')}`);
}

// ---------- 2. pakanBerlebih kolam 2 ----------
{
  const sim = new Simulator({});
  jalan(sim, keJam(sim, 8));
  const t0 = sim.t;
  sim.skenario('pakanBerlebih', 2);
  const k = sim.kolam[1];
  let tClean = null; let tNormal = null; let bukaanAwal = k.stat.bukaanDrain; let bukaan = 0;
  let antiMampet = 0; let siapPanen = false; let stateLimbahLama = sim.limbah.state;
  jalan(sim, 12 * 3600, (s) => {
    if (tClean == null && k.fsm.state === STATE.CLEANING) tClean = s.t;
    if (tClean != null && tNormal == null && k.fsm.state === STATE.NORMAL) { tNormal = s.t; bukaan = k.stat.bukaanDrain - bukaanAwal; }
    if (s.limbah.state !== stateLimbahLama) {
      if (s.limbah.state === 'WASTE_ANTI_CLOGGING') antiMampet++;
      if (s.limbah.state === 'SLUDGE_HARVEST_READY') siapPanen = true;
      stateLimbahLama = s.limbah.state;
    }
  });
  if (tNormal == null) bukaan = k.stat.bukaanDrain - bukaanAwal;
  const p = sim.pembanding[1];
  const kpi = sim.kpi();
  const lulus = tClean != null && tClean - t0 <= 3 * 3600 && bukaan >= 2 && tNormal != null && tNormal - t0 <= 8 * 3600 && antiMampet >= 1 && siapPanen
    && p.stat.pakanTerbuangKg > k.stat.pakanTerbuangKg;
  catat(2, 'Overfeeding → CLEANING → unit limbah → NORMAL', lulus,
    `CLEANING +${tClean ? f((tClean - t0) / 3600) : '–'} j · bukaan drain ${bukaan} · NORMAL +${tNormal ? f((tNormal - t0) / 3600) : '–'} j · kuras ${f(k.stat.volumeKurasL, 0)} L (${f((100 * k.stat.volumeKurasL) / k.geom.V0, 1)}% V0) · anti-mampet ${antiMampet}× · siap panen ${siapPanen} · siklus total ${sim.limbah.statistik.siklusAntiMampetTotal} · POC ${f(sim.limbah.tangkiPoc.isiL, 0)} L · padatan ${f(sim.limbah.corong.padatanTotalKg, 2)} kg · pakan terbuang sistem ${f(k.stat.pakanTerbuangKg)} vs konvensional ${f(p.stat.pakanTerbuangKg)} kg · mortalitas sistem ${f(k.biota.mortalitasPersen)}% vs ${f(p.biota.mortalitasPersen)}% · limbah teralihkan ${f(kpi.limbahTeralihkanPersen, 1)}%`);
}

// ---------- 3. hujanDeras ----------
{
  const sim = new Simulator({});
  jalan(sim, keJam(sim, 11));
  const r = sim.skenario('hujanDeras');
  const sk = sim.cuaca.skenarioAktif;
  const tHujan = sk ? sk.tMulaiDeras : r.tMulai;
  const k = sim.kolam[0];
  let tPeringatan = null; let tAerasi = null; let phSebelum = null; let suhuSebelum = null; let phMin = 99; let suhuMin = 99;
  let phRecovery = false; let doseUp = 0; let tNormal = null;
  const doseAwal = k.dosingLog.length;
  jalan(sim, 10 * 3600, (s) => {
    if (tPeringatan == null && s.cuaca.peringatanDaftar.some((w) => w.jenis === 'HUJAN_DERAS')) tPeringatan = s.t;
    if (tAerasi == null && k.fsm.state === STATE.AERATION_ALERT) tAerasi = s.t;
    if (s.t <= tHujan && s.t > tHujan - 600) { phSebelum = Math.max(phSebelum ?? 0, k.air.ph); suhuSebelum = Math.max(suhuSebelum ?? 0, k.air.suhu); }
    if (s.t > tHujan && s.t < sk.tSelesai + 3600) { phMin = Math.min(phMin, k.air.ph); suhuMin = Math.min(suhuMin, k.air.suhu); }
    if (k.fsm.state === STATE.PH_RECOVERY) phRecovery = true;
    if (s.t > sk.tSelesai && tNormal == null && k.fsm.state === STATE.NORMAL) tNormal = s.t;
  });
  doseUp = k.dosingLog.slice(0, k.dosingLog.length - doseAwal).filter((d) => d.mode === 'RECOVERY' && d.arah === 'UP').length;
  const lead = tPeringatan != null ? (tHujan - tPeringatan) / 60 : null;
  const dPh = phSebelum - phMin;
  const dSuhu = suhuSebelum - suhuMin;
  const syaratPh = phMin < k.profil.ambang.PH_MIN ? phRecovery && doseUp > 0 : true;
  const lulus = lead != null && lead >= 60 && tAerasi != null && tAerasi <= tHujan && dPh >= 0.4 && dSuhu >= 2 && syaratPh && tNormal != null;
  catat(3, 'Hujan deras: peringatan dini → aerasi antisipatif → pulih', lulus,
    `peringatan ${lead != null ? f(lead, 0) : '–'} mnt sebelum hujan deras · AERATION_ALERT ${tAerasi ? f((tHujan - tAerasi) / 60, 0) : '–'} mnt sebelum hujan · ΔpH −${f(dPh)} · Δsuhu −${f(dSuhu, 1)} °C · pH min ${f(phMin)} · PH_RECOVERY ${phRecovery} (pH-Up ${doseUp}×) · NORMAL ${tNormal ? f((tNormal - sk.tSelesai) / 3600, 1) : '–'} j setelah hujan`);
}

// ---------- 4. aeratorMati ----------
{
  const sim = new Simulator({});
  jalan(sim, keJam(sim, 20));
  sim.skenario('aeratorMati', 1);
  const k = sim.kolam[0];
  let tAlert = null; let tKunci = null; let ditolak = null; let doMin = 99;
  jalan(sim, 10 * 3600, (s) => {
    doMin = Math.min(doMin, k.air.do);
    if (tAlert == null && k.fsm.state === STATE.AERATION_ALERT) tAlert = s.t;
    if (tKunci == null && k.fsm.state === STATE.AERATION_ALERT && k.fsm.doKritis && s.terkunci(k)) {
      tKunci = s.t;
      ditolak = manual(s, 1, 'dashboard');
      return false;
    }
  });
  jalan(sim, 1800);
  sim.skenario('aeratorMati', 1);
  let tNormal = null;
  const tPulih = sim.t;
  jalan(sim, 6 * 3600, (s) => { if (tNormal == null && k.fsm.state === STATE.NORMAL) { tNormal = s.t; return false; } });
  const lulus = tAlert != null && tKunci != null && ditolak && !ditolak.diterima && tNormal != null;
  catat(4, 'Aerator mati: DO turun → AERATION_ALERT → kunci → pulih', lulus,
    `AERATION_ALERT ${tAlert ? 'ya' : 'tidak'} · kunci DO kritis ${tKunci ? 'ya' : 'tidak'} · Manual Feed dashboard ${ditolak ? (ditolak.diterima ? 'DITERIMA' : `ditolak ${f(ditolak.latensiMs, 1)} ms`) : '–'} · DO min ${f(doMin)} · NORMAL ${tNormal ? f((tNormal - tPulih) / 3600, 1) : '–'} j setelah pompa pulih`);
}

// ---------- 5. bloomAlga ----------
{
  const sim = new Simulator({});
  sim.skenario('bloomAlga', 3);
  const k = sim.kolam[2];
  let tPh = null; let tNormal = null; let phMaks = 0;
  jalan(sim, 40 * 3600, (s) => {
    phMaks = Math.max(phMaks, k.air.ph);
    if (tPh == null && k.fsm.state === STATE.PH_RECOVERY) tPh = s.t;
    if (tPh != null && tNormal == null && k.fsm.state === STATE.NORMAL) tNormal = s.t;
  });
  const dosis = k.dosingLog.filter((d) => d.mode === 'RECOVERY');
  const turun = dosis.filter((d) => d.arah === 'DOWN');
  const lulus = tPh != null && turun.length > 0 && dosis.every((d) => d.dtk <= 4) && tNormal != null;
  catat(5, 'Ledakan alga: pH > PH_MAX → PH_RECOVERY pH-Down → NORMAL', lulus,
    `PH_RECOVERY ${tPh ? `+${f(jamKe({ t: tPh }) , 1)} j` : '–'} · pH maks ${f(phMaks)} · dosing RECOVERY ${dosis.length}× (pH-Down ${turun.length}×, maks ${f(Math.max(0, ...dosis.map((d) => d.dtk)), 1)} dtk) · NORMAL kembali ${tNormal ? 'ya' : 'tidak'}`);
}

// ---------- 6. mpuHang saat KURAS ----------
{
  const sim = new Simulator({});
  jalan(sim, keJam(sim, 8));
  sim.skenario('pakanBerlebih', 2);
  const k = sim.kolam[1];
  jalan(sim, 6 * 3600, (s) => (k.fsm.state === STATE.CLEANING && k.akt.drain && k.akt.drainDtk >= 30 ? false : undefined));
  const sudahKuras = k.akt.drain;
  sim.skenario('mpuHang', 2);
  const tHang = sim.t;
  let tTutup = null; let selaluKunci = true; let olehWatchdog = false; let durasiBuka = null;
  jalan(sim, 7 * 60, (s) => {
    if (s.gateway.mpu.status === 'HANG' && !s.terkunci(k)) selaluKunci = false;
    if (tTutup == null && !k.akt.drain) { tTutup = s.t; olehWatchdog = k.kurasLog[0] && k.kurasLog[0].oleh === 'watchdog'; durasiBuka = k.kurasLog[0] ? k.kurasLog[0].durasiDtk : null; }
  });
  const r = manual(sim, 2, 'fisik');
  const lulus = sudahKuras && tTutup != null && durasiBuka != null && durasiBuka <= 180 && olehWatchdog && selaluKunci;
  catat(6, 'MPU hang saat KURAS: watchdog drain ≤ 180 dtk, kunci dipegang', lulus,
    `drain terbuka saat hang ${sudahKuras} · ditutup ${olehWatchdog ? 'watchdog ESP32' : 'master'} setelah ${f(durasiBuka, 0)} dtk bukaan (${f((tTutup - tHang), 0)} dtk sejak hang) · kunci selama hang ${selaluKunci} · Manual Feed fisik ${r.diterima ? 'DITERIMA' : `ditolak ${f(r.latensiMs, 1)} ms`}`);
}

// ---------- 7. injeksiMqtt kolam 2 ----------
{
  const sim = new Simulator({});
  jalan(sim, 1800);
  sim.skenario('injeksiMqtt', 2);
  const t0 = sim.t;
  const k = sim.kolam[1];
  let tIso = null;
  jalan(sim, 600, (s) => { if (tIso == null && k.fsm.state === STATE.SECURITY_ISOLATION) { tIso = s.t; return false; } });
  const rDash = manual(sim, 2, 'dashboard');
  const rCloud = manual(sim, 2, 'cloud');
  // Operator menekan "Pulihkan" tiap menit sampai diterima (ditolak selama serangan masih aktif)
  let rPulih = null; let tOk = null; let tPulih = null; let percobaan = 0;
  jalan(sim, 3600, (s) => {
    if (tOk == null && s.t % 60 === 0) { percobaan++; rPulih = s.pulihkanNode('esp32-kolam2'); if (rPulih && rPulih.ok) tOk = s.t; }
    if (tOk != null && tPulih == null && k.fsm.state !== STATE.SECURITY_ISOLATION && !k.terisolasi) { tPulih = s.t; return false; }
  });
  const ins = sim.keamanan.insiden[0];
  const lulus = tIso != null && tIso - t0 <= 30 && !rDash.diterima && !rCloud.diterima && tPulih != null && k.fsm.state !== STATE.SECURITY_ISOLATION;
  catat(7, 'Injeksi MQTT → isolasi otomatis ≤ 30 dtk → pulihkan', lulus,
    `isolasi +${tIso ? f(tIso - t0, 0) : '–'} dtk (${ins ? `${ins.id} ${ins.label}, ${ins.sumberDeteksi}` : '–'}) · dashboard ${rDash.diterima ? 'DITERIMA' : `ditolak ${f(rDash.latensiMs, 1)} ms`} · cloud ${rCloud.diterima ? 'DITERIMA' : `ditolak ${f(rCloud.latensiMs, 1)} ms`} · pulihkanNode diterima pada percobaan ke-${percobaan}${tOk ? ` (+${f((tOk - t0) / 60, 0)} mnt)` : ` — ${rPulih ? rPulih.alasan || rPulih.pesan : '–'}`} → state ${k.fsm.state}`);
}

// ---------- 8. Latensi Manual Feed saat terkunci ----------
{
  const sim = new Simulator({ seed: 99 });
  jalan(sim, keJam(sim, 8));
  sim.skenario('pakanBerlebih', 1);
  jalan(sim, 6 * 3600, (s) => (s.kolam[0].fsm.state === STATE.CLEANING ? false : undefined));
  for (let i = 0; i < 40; i++) for (const sumber of ['fisik', 'dashboard', 'cloud']) manual(sim, 1, sumber);
  const maks = Math.max(...latensiSemua);
  const per = {};
  for (const r of sim.riwayatManual) (per[r.jalur] ||= []).push(r.latensiMs);
  const ringkas = Object.entries(per).map(([j, v]) => `${j} ${f(Math.min(...v), 1)}–${f(Math.max(...v), 1)} ms`).join(' · ');
  const lulus = latensiSemua.length > 0 && maks < 200 && sim.riwayatManual.every((r) => !r.diterima);
  catat(8, 'Penolakan Manual Feed < 200 ms (semua jalur)', lulus, `${latensiSemua.length} sampel · maks ${f(maks, 1)} ms · ${ringkas}`);
}

// ---------- 9. internetPutus 2 jam ----------
{
  const sim = new Simulator({});
  jalan(sim, 3600);
  sim.skenario('internetPutus');
  const k = sim.kolam[0];
  const tAi = k.ai.t;
  let antreanMaks = 0;
  jalan(sim, 2 * 3600, (s) => { antreanMaks = Math.max(antreanMaks, s.gateway.cloud.antrean); });
  const aiJalan = k.ai.t > tAi + 3600;
  sim.skenario('internetPutus');
  let tHabis = null;
  const tOn = sim.t;
  jalan(sim, 3 * 3600, (s) => { if (tHabis == null && s.gateway.cloud.antrean === 0) { tHabis = s.t; return false; } });
  const kpi = sim.kpi();
  const lulus = aiJalan && antreanMaks > 0 && tHabis != null && kpi.fungsiOfflinePersen >= 99.9;
  catat(9, 'Internet putus 2 jam: lokal tetap jalan, antrean tersinkron', lulus,
    `AI/FSM berjalan offline ${aiJalan} · antrean maks ${antreanMaks} rekaman · terkirim habis ${tHabis ? f((tHabis - tOn) / 60, 0) : '–'} mnt setelah online · fungsi offline ${f(kpi.fungsiOfflinePersen, 1)}%`);
}

// ---------- 10. Model NH3 ----------
{
  const m = INFO_MODEL.metrik;
  const lulus = Boolean(m) && m.f1 >= 0.88;
  catat(10, 'Model risiko NH₃: F1 data uji ≥ 0,88', lulus, m ? `${INFO_MODEL.nama} · F1 ${f(m.f1, 3)} · presisi ${f(m.precision, 3)} · recall ${f(m.recall, 3)} · n uji ${m.n_uji}` : 'model belum dilatih (INFO_MODEL.metrik = null) — jalankan npm run dataset:nh3 && npm run latih:nh3');
}

const gagal = hasil.filter((h) => !h.lulus);
console.log(`\n${hasil.length - gagal.length}/${hasil.length} target LULUS.`);
process.exit(gagal.length ? 1 : 0);
