import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// `npm run build` → dist/index.html tunggal (semua JS/CSS di-inline) sehingga
// bisa dibuka offline saat pitching, sekaligus siap di-deploy statis ke Vercel/Railway.
export default defineConfig({
  plugins: [react(), viteSingleFile()],
  build: { chunkSizeWarningLimit: 4000 },
});
