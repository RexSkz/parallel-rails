import { defineConfig, type Plugin } from 'vite';

function fullReloadOnSrcChange(): Plugin {
  return {
    name: 'parallel-rails-full-reload',
    handleHotUpdate({ file, server }) {
      const normalized = file.replace(/\\/g, '/');
      if (normalized.includes('/src/') || normalized.endsWith('/game/style.css')) {
        server.ws.send({ type: 'full-reload' });
        return [];
      }
    }
  };
}

export default defineConfig({
  base: './',
  publicDir: 'game',
  plugins: [fullReloadOnSrcChange()],
  server: {
    strictPort: false
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    rollupOptions: {
      output: {
        entryFileNames: 'parallel-rails.min.js'
      }
    }
  }
});
