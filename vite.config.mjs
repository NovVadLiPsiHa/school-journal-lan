import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    strictPort: true,
    // Не следить за папкой резервных копий и серверными файлами:
    // SQL Server блокирует .bak на время записи, и слежение Vite падало с ошибкой EBUSY.
    watch: {
      ignored: ['**/backups/**', '**/*.bak', '**/server/**', '**/sql/**', '**/backup-original-source/**'],
    },
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:3001',
        changeOrigin: false,
      },
    },
  },
});
