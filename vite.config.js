import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { writeFileSync, readFileSync } from 'fs';
import { resolve } from 'path';

// ── package.json = única fuente de verdad de versión ──────────────────────
const pkg = JSON.parse(readFileSync('./package.json', 'utf-8'));
// Id corto por build: se muestra en Inicio y va en dist/version.json
const BUILD_ID = Math.random().toString(36).slice(2, 8);

// ── Auto-Version Plugin ────────────────────────────────────────────────────
// Solo en `vite build`: escribe en dist/ (nunca en public/, así git no se ensucia)
//   · dist/version.json   → AutoUpdateGuard (main.jsx) detecta versiones nuevas
//   · dist/changelog.json → notas de public/changelog.json + versión actual
// Para publicar una versión nueva solo cambia "version" en package.json
// y las notas en public/changelog.json.
const autoVersionPlugin = () => {
  let outDir = 'dist';
  return {
    name: 'auto-version',
    apply: 'build',
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    writeBundle() {
      const buildId = BUILD_ID;
      writeFileSync(
        resolve(outDir, 'version.json'),
        JSON.stringify({ version: pkg.version, timestamp: Date.now(), buildId }, null, 2)
      );

      let notes = [];
      try {
        notes = JSON.parse(readFileSync('./public/changelog.json', 'utf-8')).notes || [];
      } catch {
        // Sin changelog.json no es bloqueante
      }
      writeFileSync(
        resolve(outDir, 'changelog.json'),
        JSON.stringify({ version: pkg.version, notes }, null, 2)
      );

      console.log(`[auto-version] ✓ ${pkg.version} (build: ${buildId})`);
    }
  };
};

export default defineConfig({
  // ── Versión disponible en cualquier componente como __APP_VERSION__ ───────
  // Nunca hardcodear números de versión en archivos .jsx / .js
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
    __BUILD_ID__: JSON.stringify(BUILD_ID),
  },

  plugins: [
    autoVersionPlugin(),
    react(),
    tailwindcss(),
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.js',
      registerType: 'autoUpdate',
      injectManifest: {
        swDest: 'dist/sw.js',
        globPatterns: ['**/*.{js,css,html,ico,png,svg,webmanifest}'],
        // index.html se sirve red-primero desde sw.js (si se precachea, Safari queda en la versión vieja)
        globIgnores: ['**/index.html'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024
      },
      manifest: false,
      devOptions: { enabled: false }
    })
  ],

  optimizeDeps: {
    exclude: ['@huggingface/transformers']
  },
  worker: {
    format: 'es'
  },
  server: {
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    }
  },
  preview: {
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    }
  },
  build: {
    target: 'esnext',
    minify: 'terser',
    rollupOptions: {
      output: {
        chunkFileNames: 'js/[name]-[hash].js',
        entryFileNames: 'js/[name]-[hash].js',
        assetFileNames: 'assets/[name]-[hash].[ext]'
      }
    }
  },
  test: {
    globals: true,
    environment: 'node',
    setupFiles: ['./src/__tests__/setup.js'],
  }
});
