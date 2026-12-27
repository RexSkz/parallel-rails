import * as Sentry from '@sentry/browser';

let initialized = false;

export function initSentry() {
    if (initialized) {
        return;
    }

    const dsn = import.meta.env.VITE_SENTRY_DSN?.trim();
    if (!dsn) {
        return;
    }

    const environment = import.meta.env.VITE_SENTRY_ENVIRONMENT?.trim()
        || (import.meta.env.DEV ? 'development' : 'production');
    const release = import.meta.env.VITE_SENTRY_RELEASE?.trim() || __SENTRY_RELEASE__;

    Sentry.init({
        dsn,
        environment,
        release,
        integrations: [
            Sentry.browserTracingIntegration(),
            Sentry.replayIntegration(),
            Sentry.consoleLoggingIntegration({
                levels: ['warn', 'error']
            })
        ],
        tracesSampleRate: import.meta.env.DEV ? 1.0 : 0.1,
        tracePropagationTargets: [
            'localhost',
            '127.0.0.1',
            /^https:\/\/parallel-rails-api\.rexskz\.info\/api/
        ],
        replaysSessionSampleRate: 0.1,
        replaysOnErrorSampleRate: 1.0
    });

    initialized = true;
}

export { Sentry };
