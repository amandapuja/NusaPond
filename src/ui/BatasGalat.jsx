// =============================================================
// BatasGalat.jsx — Error boundary: satu tampilan/komponen yang galat
// tidak mematikan seluruh aplikasi. Menampilkan pesan + "Coba lagi".
// =============================================================
import { Component } from 'react';
import Ikon from './Ikon.jsx';

/**
 * @extends {Component<{nama?:string, kunciReset?:any, kecil?:boolean, onKembali?:()=>void, children?:any}>}
 * props.nama        nama bagian untuk pesan (mis. "Digital Twin")
 * props.kunciReset  bila berubah, galat direset otomatis (mis. id tampilan / versi simulator)
 * props.kecil       versi ringkas (untuk widget kecil seperti chatbot)
 * props.onKembali   tombol sekunder (mis. kembali ke Digital Twin)
 */
export default class BatasGalat extends Component {
  constructor(props) {
    super(props);
    this.state = { galat: null, kunci: props.kunciReset, percobaan: 0 };
    this.cobaLagi = this.cobaLagi.bind(this);
  }

  static getDerivedStateFromError(galat) {
    return { galat };
  }

  static getDerivedStateFromProps(props, state) {
    if (props.kunciReset !== state.kunci) return { galat: null, kunci: props.kunciReset };
    return null;
  }

  componentDidCatch(galat, info) {
    // Tetap dicatat agar pengembang tahu sumbernya (konsol pengembang).
    console.error(`[${this.props.nama || 'Tampilan'}] galat render:`, galat, info?.componentStack);
  }

  cobaLagi() {
    this.setState((s) => ({ galat: null, percobaan: s.percobaan + 1 }));
  }

  render() {
    const { galat, percobaan } = this.state;
    if (!galat) return <PembungkusKunci key={percobaan}>{this.props.children}</PembungkusKunci>;
    const { nama = 'Tampilan', kecil, onKembali } = this.props;
    return (
      <div className={`kartu batas-galat ${kecil ? 'padat' : ''}`} data-nada="cleaning" role="alert">
        <div className="kosong" data-nada="cleaning" style={kecil ? { padding: 12 } : undefined}>
          <span className="kosong-ikon">
            <Ikon nama="peringatan" ukuran={22} />
          </span>
          <div className="kosong-judul">{nama} mengalami galat</div>
          <div className="kosong-isi">
            Bagian lain aplikasi tetap berjalan normal. Pesan teknis:{' '}
            <code>{String(galat?.message || galat).slice(0, 220)}</code>
          </div>
          <div className="baris" style={{ justifyContent: 'center', marginTop: 6 }}>
            <button type="button" className="tombol utama kecil" onClick={this.cobaLagi}>
              <Ikon nama="reset" ukuran={15} />
              Coba lagi
            </button>
            {onKembali && (
              <button type="button" className="tombol garis kecil" onClick={onKembali}>
                <Ikon nama="twin" ukuran={15} />
                Ke Digital Twin
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }
}

/** Pembungkus netral agar "Coba lagi" memasang ulang (remount) anak-anaknya. */
function PembungkusKunci({ children }) {
  return children;
}

export { BatasGalat };
