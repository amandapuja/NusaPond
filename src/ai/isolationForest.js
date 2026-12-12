// =============================================================
// isolationForest.js — Isolation Forest murni JavaScript (PRD FR-09)
// Liu, Ting & Zhou (2008): titik anomali paling cepat "terisolasi" oleh
// partisi acak. Panjang jalur h(x) dirata-rata di semua pohon, lalu
//     s(x) = 2^( −E[h(x)] / c(ψ) )
// s → 1 = sangat anomali, s ≈ 0,5 = tidak ada struktur anomali, s < 0,5 = normal.
// Dipakai pada pelatihan (ml/latih_anomali.mjs) dan inferensi di gateway
// (src/sim/keamanan.js) — meniru Edge AI ringan di MPU Arduino Uno Q.
// Tanpa Math.random: RNG ber-seed diberikan pemanggil (src/sim/acak.js).
// =============================================================

const EULER = 0.5772156649015329;

/** c(n): rata-rata panjang jalur pencarian gagal pada BST berukuran n (normalisasi skor). */
export function cRata(n) {
  if (n <= 1) return 0;
  if (n === 2) return 1;
  return 2 * (Math.log(n - 1) + EULER) - (2 * (n - 1)) / n;
}

// Ambang split dibulatkan ke 3 desimal agar model hasil ekspor ringkas.
// Fitur dari keamanan.js juga dibulatkan 3 desimal, jadi split tetap sah.
const SKALA_BULAT = 1000;
const bulat3 = (v) => Math.round(v * SKALA_BULAT) / SKALA_BULAT;

/**
 * Bangun satu iTree secara rekursif dalam urutan pre-order.
 * simpul internal → [f, v]   (kiri: x[f] < v, kanan: x[f] ≥ v)
 * daun            → [-1, n]  (n = jumlah sampel latih yang jatuh di daun)
 */
function bangunPohon(data, idx, kedalaman, tinggiMaks, rng, nFitur, keluaran) {
  const n = idx.length;
  if (kedalaman >= tinggiMaks || n <= 1) {
    keluaran.push(-1, n);
    return;
  }
  // Kumpulkan fitur yang tidak konstan pada simpul ini
  const kandidat = [];
  const lo = [];
  const hi = [];
  for (let f = 0; f < nFitur; f++) {
    let a = Infinity;
    let b = -Infinity;
    for (let j = 0; j < n; j++) {
      const v = data[idx[j]][f];
      if (v < a) a = v;
      if (v > b) b = v;
    }
    if (b > a) { kandidat.push(f); lo.push(a); hi.push(b); }
  }
  if (!kandidat.length) {
    keluaran.push(-1, n);
    return;
  }
  const k = Math.floor(rng() * kandidat.length) % kandidat.length;
  const f = kandidat[k];
  let v = bulat3(lo[k] + (hi[k] - lo[k]) * rng());
  if (v <= lo[k]) v = bulat3(lo[k] + 1 / SKALA_BULAT);
  if (v > hi[k]) v = hi[k];
  const kiri = [];
  const kanan = [];
  for (let j = 0; j < n; j++) {
    const i = idx[j];
    if (data[i][f] < v) kiri.push(i); else kanan.push(i);
  }
  keluaran.push(f, v);
  bangunPohon(data, kiri, kedalaman + 1, tinggiMaks, rng, nFitur, keluaran);
  bangunPohon(data, kanan, kedalaman + 1, tinggiMaks, rng, nFitur, keluaran);
}

/** Ambil `m` indeks acak tanpa pengembalian (Fisher–Yates parsial). */
function sampelTanpaKembali(n, m, rng) {
  const pool = Array.from({ length: n }, (_, i) => i);
  const k = Math.min(m, n);
  for (let i = 0; i < k; i++) {
    const j = i + (Math.floor(rng() * (n - i)) % (n - i));
    const tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
  }
  return pool.slice(0, k);
}

/**
 * Latih Isolation Forest.
 * @param {number[][]} data  baris fitur (sudah dibulatkan 3 desimal)
 * @param {{nPohon?:number, ukuranSampel?:number, tinggiMaks?:number, rng:()=>number}} opsi
 * @returns {{nPohon:number, ukuranSampel:number, tinggiMaks:number, nFitur:number, cPsi:number, pohon:string[]}}
 *          pohon dikodekan sebagai teks pre-order ringkas (lihat kodekanPohon)
 */
export function latihIsolationForest(data, opsi) {
  const { nPohon = 100, ukuranSampel = 256, rng } = opsi;
  if (typeof rng !== 'function') throw new Error('latihIsolationForest butuh opsi.rng (RNG ber-seed)');
  if (!data.length) throw new Error('Data latih kosong');
  const psi = Math.min(ukuranSampel, data.length);
  const tinggiMaks = opsi.tinggiMaks ?? Math.ceil(Math.log2(psi));
  const nFitur = data[0].length;
  const pohon = [];
  for (let t = 0; t < nPohon; t++) {
    const idx = sampelTanpaKembali(data.length, psi, rng);
    const simpul = [];
    bangunPohon(data, idx, 0, tinggiMaks, rng, nFitur, simpul);
    pohon.push(kodekanPohon(simpul));
  }
  return { nPohon, ukuranSampel: psi, tinggiMaks, nFitur, cPsi: cRata(psi), pohon };
}

/** Pre-order [f, v, f, v, ...] → teks "f:v;f:v;n;n;..." (daun hanya berisi ukuran n). */
export function kodekanPohon(simpul) {
  const token = [];
  for (let i = 0; i < simpul.length; i += 2) {
    const f = simpul[i];
    const v = simpul[i + 1];
    token.push(f < 0 ? String(v) : `${f}:${v}`);
  }
  return token.join(';');
}

/**
 * Kompilasi model (pohon berkode teks) ke typed array datar untuk inferensi cepat.
 * Semua pohon digabung: fitur[i] (−1 = daun), ambang[i], kanan[i] (indeks absolut anak kanan;
 * anak kiri selalu i+1), nilai[i] = kedalaman + c(n) pada daun. akar[t] = indeks akar pohon t.
 */
export function muatModel(model) {
  if (!model || !Array.isArray(model.pohon) || !model.pohon.length) return null;
  const daftarToken = model.pohon.map((s) => s.split(';'));
  const total = daftarToken.reduce((a, t) => a + t.length, 0);
  const fitur = new Int8Array(total);
  const ambang = new Float64Array(total);
  const kanan = new Int32Array(total);
  const nilai = new Float64Array(total);
  const akar = new Int32Array(daftarToken.length);
  let pos = 0;
  for (let t = 0; t < daftarToken.length; t++) {
    const tok = daftarToken[t];
    const basis = pos;
    akar[t] = basis;
    let k = 0;
    const baca = (kedalaman) => {
      const i = basis + k;
      const s = tok[k++];
      const c = s.indexOf(':');
      if (c < 0) {
        fitur[i] = -1;
        nilai[i] = kedalaman + cRata(Number(s));
        return;
      }
      fitur[i] = Number(s.slice(0, c));
      ambang[i] = Number(s.slice(c + 1));
      baca(kedalaman + 1); // kiri = i + 1
      kanan[i] = basis + k;
      baca(kedalaman + 1);
    };
    baca(0);
    pos += tok.length;
  }
  return {
    nPohon: akar.length,
    cPsi: model.cPsi || cRata(model.ukuranSampel || 256),
    nFitur: model.nFitur || (model.fitur ? model.fitur.length : 0),
    fitur, ambang, kanan, nilai, akar,
  };
}

/**
 * Skor anomali s(x) ∈ (0, 1).
 * opsi.batasCepat: evaluasi bertahap — setelah `pohonCepat` pohon (default 25), bila skor parsial
 * sudah jelas di bawah batasCepat, kembalikan skor parsial (hemat ±75% komputasi untuk trafik normal;
 * galat baku estimasi ±0,015 — jauh di bawah jarak ke ambang isolasi).
 */
export function skorIsolationForest(mk, x, opsi = null) {
  const { fitur, ambang, kanan, nilai, akar, nPohon, cPsi } = mk;
  const batasCepat = opsi && opsi.batasCepat != null ? opsi.batasCepat : -1;
  const kCepat = (opsi && opsi.pohonCepat) || 25;
  let total = 0;
  for (let t = 0; t < nPohon; t++) {
    let i = akar[t];
    while (fitur[i] >= 0) i = x[fitur[i]] < ambang[i] ? i + 1 : kanan[i];
    total += nilai[i];
    if (t + 1 === kCepat && batasCepat > 0 && kCepat < nPohon) {
      const sParsial = 2 ** (-(total / kCepat) / cPsi);
      if (sParsial < batasCepat) return sParsial;
    }
  }
  return 2 ** (-(total / nPohon) / cPsi);
}

/** Rata-rata panjang jalur E[h(x)] (untuk penjelasan di UI). */
export function rataPanjangJalur(mk, x) {
  const { fitur, ambang, kanan, nilai, akar, nPohon } = mk;
  let total = 0;
  for (let t = 0; t < nPohon; t++) {
    let i = akar[t];
    while (fitur[i] >= 0) i = x[fitur[i]] < ambang[i] ? i + 1 : kanan[i];
    total += nilai[i];
  }
  return total / nPohon;
}

/**
 * Kontribusi fitur pada jalur isolasi (penjelasan AI): fitur yang dipakai memisah x
 * di kedalaman dangkal mendapat bobot 1/(d+1). Hasil dinormalisasi (jumlah = 1).
 */
export function kontribusiJalur(mk, x) {
  const { fitur, ambang, kanan, akar, nPohon } = mk;
  const n = mk.nFitur || x.length;
  const c = new Array(n).fill(0);
  for (let t = 0; t < nPohon; t++) {
    let i = akar[t];
    let d = 0;
    while (fitur[i] >= 0) {
      c[fitur[i]] += 1 / (d + 1);
      i = x[fitur[i]] < ambang[i] ? i + 1 : kanan[i];
      d++;
    }
  }
  const jumlah = c.reduce((a, b) => a + b, 0) || 1;
  return c.map((v) => v / jumlah);
}

/** ROC AUC berbasis peringkat (Mann–Whitney U); positif = jendela serangan. */
export function hitungAUC(skorPositif, skorNegatif) {
  const semua = [];
  for (const s of skorPositif) semua.push([s, 1]);
  for (const s of skorNegatif) semua.push([s, 0]);
  if (!skorPositif.length || !skorNegatif.length) return null;
  semua.sort((a, b) => a[0] - b[0]);
  let jumlahPeringkatPos = 0;
  let i = 0;
  while (i < semua.length) {
    let j = i;
    while (j + 1 < semua.length && semua[j + 1][0] === semua[i][0]) j++;
    const peringkat = (i + j) / 2 + 1; // peringkat rata-rata untuk nilai seri
    for (let k = i; k <= j; k++) if (semua[k][1] === 1) jumlahPeringkatPos += peringkat;
    i = j + 1;
  }
  const nP = skorPositif.length;
  const nN = skorNegatif.length;
  return (jumlahPeringkatPos - (nP * (nP + 1)) / 2) / (nP * nN);
}
