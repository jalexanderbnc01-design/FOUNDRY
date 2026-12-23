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
        // Toolkit modules outside FOUNDRY must share FOUNDRY's React instance.
        'react': path.resolve(__dirname, 'node_modules/react'),
        'react-dom': path.resolve(__dirname, 'node_modules/react-dom'),
        // Design-engine modules outside FOUNDRY import these; resolve them from FOUNDRY's node_modules (AI Studio export).
        'lucide-react': path.resolve(__dirname, 'node_modules/lucide-react'),
        'jszip': path.resolve(__dirname, 'node_modules/jszip'),
        'pptxgenjs': path.resolve(__dirname, 'node_modules/pptxgenjs'),
      },
      dedupe: ['react', 'react-dom'],
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modifyâfile watching is disabled to prevent flickering during agent edits.
      // Keep FOUNDRY isolated from Slate's default Vite HMR channel.
      hmr: process.env.DISABLE_HMR === 'true' ? false : { port: Number(process.env.FOUNDRY_HMR_PORT) || 24679 },
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
