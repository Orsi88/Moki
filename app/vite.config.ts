import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// UI of the desktop app, built into app/dist and loaded by Electron (desktop/main.ts).
export default defineConfig({
  root: 'app',
  base: './', // loaded from disk by Electron
  plugins: [react()],
  // The chat's speech recognition (app/src/voice-worker.ts) runs ONNX with its loader built in (WebGPU, or
  // WebAssembly without a graphics card): nothing is fetched from a CDN, and the .wasm comes from moki-voice://runtime.
  // Electron 43 runs Chromium 150: modern syntax ships as written (scripts/build-desktop.mjs targets its Node).
  build: { outDir: 'dist', emptyOutDir: true, target: 'chrome150' },
});
