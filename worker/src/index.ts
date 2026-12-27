import * as Sentry from '@sentry/cloudflare';

export interface Env {
    DB: D1Database;
    EDITOR_TOKEN?: string;
    ALLOWED_ORIGINS?: string;
    SENTRY_DSN?: string;
    SENTRY_ENVIRONMENT?: string;
    SENTRY_RELEASE?: string;
    SENTRY_TRACES_SAMPLE_RATE?: string;
    CF_VERSION_METADATA?: WorkerVersionMetadata;
}

type BeatmapRow = {
    song_id: string;
    timing_points_json: string;
    hit_objects_json: string;
    version: number;
    updated_at: string;
};

type SaveBeatmapBody = {
    timingPoints?: unknown;
    hitObjects?: unknown;
    expectedVersion?: number | null;
    force?: boolean;
};

const SONG_ID_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/i;
const MAX_BODY_BYTES = 1024 * 1024; // 1 MB

function getAllowedOrigins(env: Env): string[] {
    return (env.ALLOWED_ORIGINS || '')
        .split(',')
        .map(item => item.trim())
        .filter(Boolean);
}

function buildCorsHeaders(request: Request, env: Env): Record<string, string> {
    const origin = request.headers.get('Origin') || '';
    const allowed = getAllowedOrigins(env);
    const headers: Record<string, string> = {
        'Access-Control-Allow-Methods': 'GET, PUT, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, Authorization, sentry-trace, baggage',
        'Access-Control-Max-Age': '86400',
        'Vary': 'Origin'
    };
    if (origin && (allowed.includes('*') || allowed.includes(origin))) {
        headers['Access-Control-Allow-Origin'] = origin;
    }
    return headers;
}

function jsonResponse(
    data: unknown,
    status: number,
    corsHeaders: Record<string, string>
): Response {
    return new Response(JSON.stringify(data), {
        status,
        headers: {
            'Content-Type': 'application/json; charset=utf-8',
            'Cache-Control': 'no-store',
            ...corsHeaders
        }
    });
}

async function sha256Bytes(value: string): Promise<Uint8Array> {
    const encoded = new TextEncoder().encode(value);
    const digest = await crypto.subtle.digest('SHA-256', encoded);
    return new Uint8Array(digest);
}

async function verifyToken(provided: string, expected: string): Promise<boolean> {
    const [a, b] = await Promise.all([sha256Bytes(provided), sha256Bytes(expected)]);
    if (a.length !== b.length) {
        return false;
    }
    let diff = 0;
    for (let i = 0; i < a.length; i++) {
        diff |= a[i] ^ b[i];
    }
    return diff === 0;
}

function extractBearerToken(request: Request): string {
    const auth = request.headers.get('Authorization') || '';
    const match = auth.match(/^Bearer\s+(.+)$/i);
    return match ? match[1].trim() : '';
}

function parseSongId(raw: string): string | null {
    const decoded = decodeURIComponent(raw).trim();
    return SONG_ID_RE.test(decoded) ? decoded : null;
}

async function handleGetBeatmap(
    songId: string,
    env: Env,
    cors: Record<string, string>
): Promise<Response> {
    const row = await env.DB.prepare(
        'SELECT song_id, timing_points_json, hit_objects_json, version, updated_at FROM beatmaps WHERE song_id = ?'
    ).bind(songId).first<BeatmapRow>();

    if (!row) {
        Sentry.metrics.count('api.beatmap.get', 1, {
            attributes: {
                song_id: songId,
                result: 'not_found'
            }
        });
        return jsonResponse({ error: 'Beatmap not found in cloud storage', songId }, 404, cors);
    }

    Sentry.metrics.count('api.beatmap.get', 1, {
        attributes: {
            song_id: songId,
            result: 'hit'
        }
    });
    return jsonResponse({
        songId: row.song_id,
        timingPoints: JSON.parse(row.timing_points_json),
        hitObjects: JSON.parse(row.hit_objects_json),
        version: row.version,
        updatedAt: row.updated_at
    }, 200, cors);
}

async function handleGetRevisions(
    songId: string,
    env: Env,
    cors: Record<string, string>
): Promise<Response> {
    const result = await env.DB.prepare(
        'SELECT id, version, created_at FROM beatmap_revisions WHERE song_id = ? ORDER BY version DESC LIMIT 20'
    ).bind(songId).all<{ id: number; version: number; created_at: string }>();

    return jsonResponse({
        songId,
        revisions: (result.results || []).map(row => ({
            id: row.id,
            version: row.version,
            createdAt: row.created_at
        }))
    }, 200, cors);
}

async function handlePutBeatmap(
    songId: string,
    request: Request,
    env: Env,
    cors: Record<string, string>
): Promise<Response> {
    if (!env.EDITOR_TOKEN) {
        Sentry.metrics.count('api.beatmap.save', 1, {
            attributes: { song_id: songId, result: 'unconfigured', force: false }
        });
        return jsonResponse({ error: 'EDITOR_TOKEN secret is not configured on Worker' }, 503, cors);
    }
    const providedToken = extractBearerToken(request);
    if (!providedToken || !(await verifyToken(providedToken, env.EDITOR_TOKEN))) {
        Sentry.metrics.count('api.beatmap.save', 1, {
            attributes: { song_id: songId, result: 'unauthorized', force: false }
        });
        return jsonResponse({ error: 'Invalid or missing editor token' }, 401, cors);
    }

    const rawText = await request.text();
    if (rawText.length > MAX_BODY_BYTES) {
        Sentry.metrics.count('api.beatmap.save', 1, {
            attributes: { song_id: songId, result: 'payload_too_large', force: false }
        });
        return jsonResponse({ error: 'Beatmap payload exceeds 1MB limit' }, 413, cors);
    }

    let body: SaveBeatmapBody;
    try {
        body = JSON.parse(rawText) as SaveBeatmapBody;
    } catch {
        Sentry.metrics.count('api.beatmap.save', 1, {
            attributes: { song_id: songId, result: 'invalid_json', force: false }
        });
        return jsonResponse({ error: 'Invalid JSON payload' }, 400, cors);
    }

    const force = Boolean(body.force);
    if (!Array.isArray(body.timingPoints) || !Array.isArray(body.hitObjects)) {
        Sentry.metrics.count('api.beatmap.save', 1, {
            attributes: { song_id: songId, result: 'invalid_body', force }
        });
        return jsonResponse({ error: 'timingPoints and hitObjects must both be arrays' }, 400, cors);
    }

    const existing = await env.DB.prepare(
        'SELECT version, updated_at FROM beatmaps WHERE song_id = ?'
    ).bind(songId).first<{ version: number; updated_at: string }>();

    const currentVersion = existing?.version ?? 0;
    if (
        !force
        && typeof body.expectedVersion === 'number'
        && existing
        && body.expectedVersion !== currentVersion
    ) {
        Sentry.metrics.count('api.beatmap.save', 1, {
            attributes: { song_id: songId, result: 'conflict', force }
        });
        Sentry.logger.warn('Beatmap save version conflict', {
            song_id: songId,
            expected_version: body.expectedVersion,
            current_version: currentVersion
        });
        return jsonResponse({
            error: 'Version conflict: a newer beatmap exists in cloud storage',
            currentVersion,
            updatedAt: existing.updated_at
        }, 409, cors);
    }

    const nextVersion = currentVersion + 1;
    const now = new Date().toISOString();
    const timingPointsJson = JSON.stringify(body.timingPoints);
    const hitObjectsJson = JSON.stringify(body.hitObjects);

    await env.DB.batch([
        env.DB.prepare(
            `INSERT INTO beatmaps (song_id, timing_points_json, hit_objects_json, version, updated_at)
             VALUES (?, ?, ?, ?, ?)
             ON CONFLICT(song_id) DO UPDATE SET
               timing_points_json = excluded.timing_points_json,
               hit_objects_json = excluded.hit_objects_json,
               version = excluded.version,
               updated_at = excluded.updated_at`
        ).bind(songId, timingPointsJson, hitObjectsJson, nextVersion, now),
        env.DB.prepare(
            `INSERT INTO beatmap_revisions (song_id, version, timing_points_json, hit_objects_json, created_at)
             VALUES (?, ?, ?, ?, ?)`
        ).bind(songId, nextVersion, timingPointsJson, hitObjectsJson, now)
    ]);

    Sentry.metrics.count('api.beatmap.save', 1, {
        attributes: { song_id: songId, result: 'saved', force }
    });
    Sentry.metrics.distribution('api.beatmap.payload_size', rawText.length, {
        unit: 'byte',
        attributes: { song_id: songId }
    });
    Sentry.logger.info('Beatmap saved to D1', {
        song_id: songId,
        version: nextVersion,
        payload_bytes: rawText.length,
        force
    });

    return jsonResponse({
        ok: true,
        songId,
        version: nextVersion,
        updatedAt: now
    }, 200, cors);
}

export default Sentry.withSentry(
    (env: Env) => {
        const environment = env.SENTRY_ENVIRONMENT?.trim() || 'production';
        const parsedRate = Number(env.SENTRY_TRACES_SAMPLE_RATE);
        const tracesSampleRate = Number.isFinite(parsedRate)
            ? parsedRate
            : (environment === 'development' ? 1.0 : 0.1);

        return {
            dsn: env.SENTRY_DSN?.trim() || undefined,
            environment,
            release: env.SENTRY_RELEASE?.trim() || env.CF_VERSION_METADATA?.id,
            tracesSampleRate,
            integrations: [
                Sentry.consoleLoggingIntegration({
                    levels: ['warn', 'error']
                })
            ]
        };
    },
    {
        async fetch(request: Request, env: Env): Promise<Response> {
            const cors = buildCorsHeaders(request, env);
            if (request.method === 'OPTIONS') {
                return new Response(null, { status: 204, headers: cors });
            }

            const url = new URL(request.url);
            const path = url.pathname.replace(/\/+$/, '');

            if (request.method === 'GET' && path === '/api/health') {
                return jsonResponse({ ok: true, service: 'parallel-rails-api' }, 200, cors);
            }

            const revisionsMatch = path.match(/^\/api\/beatmaps\/([^/]+)\/revisions$/);
            if (revisionsMatch && request.method === 'GET') {
                const songId = parseSongId(revisionsMatch[1]);
                if (!songId) {
                    return jsonResponse({ error: 'Invalid songId' }, 400, cors);
                }
                return handleGetRevisions(songId, env, cors);
            }

            const beatmapMatch = path.match(/^\/api\/beatmaps\/([^/]+)$/);
            if (beatmapMatch) {
                const songId = parseSongId(beatmapMatch[1]);
                if (!songId) {
                    return jsonResponse({ error: 'Invalid songId' }, 400, cors);
                }
                if (request.method === 'GET') {
                    return handleGetBeatmap(songId, env, cors);
                }
                if (request.method === 'PUT') {
                    return handlePutBeatmap(songId, request, env, cors);
                }
            }

            return jsonResponse({ error: 'Not found' }, 404, cors);
        }
    }
);
