import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';
import { writeFileSync, readFileSync } from 'fs';
import { resolve } from 'path';

// ── package.json = única fuente de verdad de versión ──────────────────────
const pkg = JSON.parse(readFileSync('./package.json', 'utf-8'));

// ── Auto-Version Plugin ────────────────────────────────────────────────────
// En cada build, sincroniza la versión de package.json hacia:
//   · public/version.json  → AutoUpdateGuard (fuerza reload en todos los dispositivos)
//   · public/changelog.json → versión en el changelog de la app
// Nunca toques version.json ni changelog.version manualmente.
const autoVersionPlugin = () => ({
  name: 'auto-version',
  buildStart() {
    const buildId = Math.random().toString(36).slice(2, 8);

    // 1. version.json — leído por AutoUpdateGuard en main.jsx
    writeFileSync(
      resolve('./public/version.json'),
      JSON.stringify({
        version: pkg.version,
        timestamp: Date.now(),
        buildId,
      }, null, 2)
    );

    // 2. changelog.json — solo actualiza el campo version, preserva las notes
    try {
      const changelog = JSON.parse(readFileSync('./public/changelog.json', 'utf-8'));
      changelog.version = pkg.version;
      writeFileSync(resolve('./public/changelog.json'), JSON.stringify(changelog, null, 2));
    } catch (e) {
      // Si no existe changelog.json, no es bloqueante
    }

    console.log(`[auto-version] ✓ ${pkg.version} (build: ${buildId})`);
  }
});

export default defineConfig({
  // ── Versión disponible en React como import.meta.env.VITE_APP_VERSION ───
  // Úsala en cualquier componente: import.meta.env.VITE_APP_VERSION
  // Nunca hardcodear números de versión en archivos .jsx / .js
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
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
