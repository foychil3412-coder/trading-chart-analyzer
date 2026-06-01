import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // Apply HMR overlay false to prevent visual disconnect notices
      hmr: {
        overlay: false,
      },
      // Keep file watching disabled if DISABLE_HMR is set, saving container resources
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
