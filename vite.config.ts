import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { version } from './package.json';

// Ngày build (giờ VN, dd/mm/yyyy) — gắn lúc build để UI hiện đúng bản đang chạy.
const buildDate = new Date().toLocaleDateString('en-GB', { timeZone: 'Asia/Ho_Chi_Minh' });

// base: './' để Electron load qua file:// chạy được. Port 5179 để không đụng app khác trong repo.
export default defineConfig({
  plugins: [react()],
  base: './',
  define: { __APP_VERSION__: JSON.stringify(version), __BUILD_DATE__: JSON.stringify(buildDate) },
  server: { host: '127.0.0.1', port: 5179, strictPort: true },
  build: { outDir: 'dist' },
});
