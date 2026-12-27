import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const SENTRY_ORG = 'rex-0q';
const SENTRY_PROJECT = 'parallel-rails-api';
const WORKER_URL = 'https://parallel-rails-api.rexskz.info';
const OUT_DIR = 'dist';

function run(command, args, options = {}) {
    return execFileSync(command, args, {
        stdio: 'inherit',
        shell: process.platform === 'win32',
        ...options
    });
}

function capture(command, args) {
    return execFileSync(command, args, {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
        shell: process.platform === 'win32'
    }).trim();
}

function resolveLocalBin(name) {
    const localBin = resolve(
        process.cwd(),
        'node_modules',
        '.bin',
        process.platform === 'win32' ? `${name}.cmd` : name
    );
    return existsSync(localBin) ? localBin : name;
}

function resolveRelease(sentryBin) {
    if (process.env.SENTRY_RELEASE?.trim()) {
        return process.env.SENTRY_RELEASE.trim();
    }
    try {
        const proposed = capture(sentryBin, ['release', 'propose-version']);
        if (proposed) {
            return proposed;
        }
    } catch {
        // fallback to git sha
    }
    try {
        return capture('git', ['rev-parse', 'HEAD']);
    } catch {
        return `parallel-rails-api@${Date.now()}`;
    }
}

const wranglerBin = resolveLocalBin('wrangler');
const sentryBin = resolveLocalBin('sentry');
const release = resolveRelease(sentryBin);
const releaseTarget = `${SENTRY_ORG}/${release}`;

run(wranglerBin, [
    'deploy',
    '--outdir',
    OUT_DIR,
    '--upload-source-maps',
    '--var',
    `SENTRY_RELEASE:${release}`
]);

try {
    run(sentryBin, ['release', 'create', releaseTarget, '--project', SENTRY_PROJECT]);
    try {
        run(sentryBin, ['release', 'set-commits', releaseTarget, '--auto']);
    } catch (commitError) {
        console.warn(
            '[sentry] Could not associate commits with release; continuing source map upload.',
            commitError instanceof Error ? commitError.message : commitError
        );
    }
    run(sentryBin, [
        'sourcemap',
        'upload',
        `${SENTRY_ORG}/${SENTRY_PROJECT}`,
        '--release',
        release,
        '--strip-prefix',
        `${OUT_DIR}/..`,
        OUT_DIR
    ]);
    run(sentryBin, ['release', 'finalize', releaseTarget]);
    run(sentryBin, ['release', 'deploy', releaseTarget, 'production', '--url', WORKER_URL]);
} catch (error) {
    console.warn(
        '[sentry] Worker deployed, but source map upload failed. Ensure SENTRY_AUTH_TOKEN is set or run `sentry auth login`.',
        error instanceof Error ? error.message : error
    );
    process.exitCode = 1;
}
