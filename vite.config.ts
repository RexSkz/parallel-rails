import { defineConfig, loadEnv, type Plugin } from 'vite';
import { sentryVitePlugin } from '@sentry/bundler-plugins/vite';
import pkg from './package.json' with { type: 'json' };

function fullReloadOnSrcChange(): Plugin {
  return {
    name: 'parallel-rails-full-reload',
    handleHotUpdate({ file, server }) {
      const normalized = file.replace(/\\/g, '/');
      if (normalized.includes('/src/') && !normalized.endsWith('.css')) {
        server.ws.send({ type: 'full-reload' });
        return [];
      }
    }
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  const defaultRelease = env.VITE_SENTRY_RELEASE
    || (env.GITHUB_SHA
      ? `${pkg.name}@${env.GITHUB_SHA}`
      : `${pkg.name}@${pkg.version}`);
  const sentryAuthToken = env.SENTRY_AUTH_TOKEN?.trim();

  return {
    base: './',
    publicDir: 'game',
    define: {
      __SENTRY_RELEASE__: JSON.stringify(defaultRelease)
    },
    plugins: [
      fullReloadOnSrcChange(),
      sentryVitePlugin({
        org: 'rex-0q',
        project: 'parallel-rails-frontend',
        authToken: sentryAuthToken,
        release: {
          name: defaultRelease,
          setCommits: {
            auto: true,
            ignoreMissing: true,
            ignoreEmpty: true
          },
          deploy: env.GITHUB_ACTIONS
            ? {
                env: 'production',
                name: env.GITHUB_RUN_NUMBER ? `GitHub Pages #${env.GITHUB_RUN_NUMBER}` : 'GitHub Pages',
                url: 'https://parallel-rails.rexskz.info'
              }
            : false
        },
        disable: !sentryAuthToken
      })
    ],
    server: {
      strictPort: false
    },
    build: {
      target: 'es2022',
      ...(sentryAuthToken ? {} : { sourcemap: false }),
      chunkSizeWarningLimit: 700
    }
  };
});
