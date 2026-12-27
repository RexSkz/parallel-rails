/**
 * Beatmap cloud storage client (Cloudflare Workers + D1) with static .pr fallback
 */

import { Sentry } from './Sentry';
import type { HitObject, MusicMeta, TimingPoint } from './types';

const DEFAULT_API_BASE = 'https://parallel-rails-api.rexskz.info';
const API_BASE_STORAGE_KEY = 'parallel-rails-api-base';
const TOKEN_STORAGE_KEY = 'parallel-rails-editor-token';
const CLOUD_LOAD_TIMEOUT_MS = 4000;

export type LoadedBeatmapResult = {
    timingPoints: TimingPoint[];
    hitObjects: HitObject[];
    source: 'cloud' | 'static';
    version: number | null;
    updatedAt: string | null;
};

export type SaveBeatmapResult =
    | { ok: true; version: number; updatedAt: string }
    | {
        ok: false;
        reason: 'unauthorized' | 'conflict' | 'unconfigured' | 'network' | 'error';
        message: string;
        currentVersion?: number;
    };

export function getBeatmapApiBase(): string {
    try {
        const override = localStorage.getItem(API_BASE_STORAGE_KEY);
        if (override && override.trim()) {
            return override.trim().replace(/\/+$/, '');
        }
    } catch {
        // ignore storage errors
    }
    const envBase = (import.meta.env.VITE_BEATMAP_API_BASE as string | undefined) || DEFAULT_API_BASE;
    return envBase.replace(/\/+$/, '');
}

export function getSongId(music: MusicMeta): string {
    const firstSegment = (music.pr || '').split('/')[0]?.trim();
    if (firstSegment && /^[a-z0-9][a-z0-9_-]*$/i.test(firstSegment)) {
        return firstSegment;
    }
    return `${music.artist}-${music.name}`
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '') || 'untitled';
}

export function getEditorToken(): string {
    try {
        return localStorage.getItem(TOKEN_STORAGE_KEY) || '';
    } catch {
        return '';
    }
}

export function setEditorToken(token: string) {
    try {
        const trimmed = token.trim();
        if (trimmed) {
            localStorage.setItem(TOKEN_STORAGE_KEY, trimmed);
        } else {
            localStorage.removeItem(TOKEN_STORAGE_KEY);
        }
    } catch {
        // ignore storage errors
    }
}

export function clearEditorToken() {
    try {
        localStorage.removeItem(TOKEN_STORAGE_KEY);
    } catch {
        // ignore storage errors
    }
}

type CloudFetchOutcome = 'hit' | 'not_found' | 'http_error' | 'invalid_payload' | 'timeout' | 'network_error';

type CloudFetchAttempt =
    | { ok: true; result: LoadedBeatmapResult }
    | { ok: false; reason: Exclude<CloudFetchOutcome, 'hit'> };

async function fetchCloudBeatmap(songId: string): Promise<CloudFetchAttempt> {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), CLOUD_LOAD_TIMEOUT_MS);
    const startedAt = performance.now();
    let outcome: CloudFetchOutcome = 'network_error';
    let httpStatus = 0;

    try {
        const res = await fetch(`${getBeatmapApiBase()}/api/beatmaps/${encodeURIComponent(songId)}`, {
            method: 'GET',
            cache: 'no-store',
            signal: controller.signal
        });
        httpStatus = res.status;
        if (!res.ok) {
            outcome = res.status === 404 ? 'not_found' : 'http_error';
            return { ok: false, reason: outcome };
        }
        const data = await res.json() as {
            timingPoints?: TimingPoint[];
            hitObjects?: HitObject[];
            version?: number;
            updatedAt?: string;
        };
        if (!Array.isArray(data.timingPoints) || !Array.isArray(data.hitObjects)) {
            outcome = 'invalid_payload';
            return { ok: false, reason: outcome };
        }
        outcome = 'hit';
        return {
            ok: true,
            result: {
                timingPoints: data.timingPoints,
                hitObjects: data.hitObjects,
                source: 'cloud',
                version: typeof data.version === 'number' ? data.version : null,
                updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : null
            }
        };
    } catch (error) {
        outcome = error instanceof DOMException && error.name === 'AbortError'
            ? 'timeout'
            : 'network_error';
        return { ok: false, reason: outcome };
    } finally {
        window.clearTimeout(timer);
        const durationMs = Math.round(performance.now() - startedAt);
        Sentry.metrics.distribution('beatmap.cloud_load_duration', durationMs, {
            unit: 'millisecond',
            attributes: {
                song_id: songId,
                outcome,
                http_status: httpStatus
            }
        });
        if (outcome !== 'hit' && outcome !== 'not_found') {
            Sentry.logger.warn('Cloud beatmap fetch failed, falling back to static', {
                song_id: songId,
                outcome,
                http_status: httpStatus,
                duration_ms: durationMs
            });
        }
    }
}

export function getRequestedBeatmapSource(): 'cloud' | 'static' {
    try {
        const params = new URLSearchParams(window.location.search);
        const source = (params.get('source') || '').toLowerCase();
        if (source === 'static' || source === 'repo' || source === 'local') {
            return 'static';
        }
    } catch {
        // ignore URL parsing errors
    }
    return 'cloud';
}

export async function loadBeatmap(music: MusicMeta): Promise<LoadedBeatmapResult | null> {
    const songId = getSongId(music);
    const requestedSource = getRequestedBeatmapSource();
    let fallbackReason: 'none' | 'requested_static' | Exclude<CloudFetchOutcome, 'hit'> = 'requested_static';

    if (requestedSource !== 'static') {
        const cloud = await fetchCloudBeatmap(songId);
        if (cloud.ok) {
            Sentry.metrics.count('beatmap.load', 1, {
                attributes: {
                    song_id: songId,
                    source: 'cloud',
                    requested_source: requestedSource,
                    fallback_reason: 'none'
                }
            });
            window.Debug?.log('beatmap-api', 'Loaded beatmap from cloud', {
                songId,
                version: cloud.result.version,
                updatedAt: cloud.result.updatedAt
            });
            return cloud.result;
        }
        fallbackReason = cloud.reason;
    }

    const staticUrl = `songs/${music.pr}${music.pr.includes('?') ? '&' : '?'}t=${Date.now()}`;
    const res = await fetch(staticUrl, { cache: 'no-store' });
    if (!res.ok) {
        Sentry.metrics.count('beatmap.load_error', 1, {
            attributes: {
                song_id: songId,
                source: 'static',
                http_status: res.status
            }
        });
        Sentry.logger.error('Failed to load static beatmap fallback', {
            song_id: songId,
            http_status: res.status,
            fallback_reason: fallbackReason
        });
        console.error(`Get PR file '${music.artist} - ${music.name}' failed, code ${res.status}`);
        return null;
    }
    const rawData = await res.json() as {
        timingPoints?: TimingPoint[];
        hitObjects?: HitObject[];
    };
    Sentry.metrics.count('beatmap.load', 1, {
        attributes: {
            song_id: songId,
            source: 'static',
            requested_source: requestedSource,
            fallback_reason: fallbackReason
        }
    });
    window.Debug?.log('beatmap-api', 'Loaded static beatmap fallback', { songId });
    return {
        timingPoints: Array.isArray(rawData.timingPoints) ? rawData.timingPoints : [],
        hitObjects: Array.isArray(rawData.hitObjects) ? rawData.hitObjects : [],
        source: 'static',
        version: null,
        updatedAt: null
    };
}

export async function saveBeatmapToCloud(
    music: MusicMeta,
    payload: { timingPoints: TimingPoint[]; hitObjects: HitObject[] },
    options: { token: string; expectedVersion?: number | null; force?: boolean }
): Promise<SaveBeatmapResult> {
    const songId = getSongId(music);
    const force = Boolean(options.force);
    const startedAt = performance.now();

    const recordSaveMetric = (result: 'ok' | 'unauthorized' | 'conflict' | 'unconfigured' | 'network' | 'error') => {
        const durationMs = Math.round(performance.now() - startedAt);
        Sentry.metrics.distribution('beatmap.cloud_save_duration', durationMs, {
            unit: 'millisecond',
            attributes: {
                song_id: songId,
                result,
                force
            }
        });
        Sentry.metrics.count('beatmap.cloud_save', 1, {
            attributes: {
                song_id: songId,
                result,
                force
            }
        });
        return durationMs;
    };

    try {
        const res = await fetch(`${getBeatmapApiBase()}/api/beatmaps/${encodeURIComponent(songId)}`, {
            method: 'PUT',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${options.token}`
            },
            body: JSON.stringify({
                timingPoints: payload.timingPoints,
                hitObjects: payload.hitObjects,
                expectedVersion: options.expectedVersion ?? undefined,
                force
            })
        });

        const data = await res.json().catch(() => ({})) as {
            version?: number;
            updatedAt?: string;
            error?: string;
            currentVersion?: number;
        };

        if (res.ok && typeof data.version === 'number') {
            const durationMs = recordSaveMetric('ok');
            Sentry.logger.info('Saved beatmap to cloud', {
                song_id: songId,
                version: data.version,
                duration_ms: durationMs,
                force
            });
            window.Debug?.log('beatmap-api', 'Saved beatmap to cloud', {
                songId,
                version: data.version,
                updatedAt: data.updatedAt
            });
            return {
                ok: true,
                version: data.version,
                updatedAt: data.updatedAt || new Date().toISOString()
            };
        }

        if (res.status === 401) {
            const durationMs = recordSaveMetric('unauthorized');
            Sentry.logger.warn('Beatmap cloud save unauthorized', { song_id: songId, duration_ms: durationMs });
            return { ok: false, reason: 'unauthorized', message: data.error || '口令无效或未授权' };
        }
        if (res.status === 409) {
            const durationMs = recordSaveMetric('conflict');
            Sentry.logger.warn('Beatmap cloud save version conflict', {
                song_id: songId,
                expected_version: options.expectedVersion ?? -1,
                current_version: data.currentVersion ?? -1,
                duration_ms: durationMs
            });
            return {
                ok: false,
                reason: 'conflict',
                message: data.error || '云端存在更新版本',
                currentVersion: data.currentVersion
            };
        }
        if (res.status === 503) {
            const durationMs = recordSaveMetric('unconfigured');
            Sentry.logger.warn('Beatmap cloud save rejected: worker unconfigured', {
                song_id: songId,
                duration_ms: durationMs
            });
            return { ok: false, reason: 'unconfigured', message: data.error || 'Worker 尚未配置 EDITOR_TOKEN' };
        }
        const durationMs = recordSaveMetric('error');
        Sentry.logger.warn('Beatmap cloud save failed', {
            song_id: songId,
            http_status: res.status,
            duration_ms: durationMs
        });
        return { ok: false, reason: 'error', message: data.error || `保存失败 (HTTP ${res.status})` };
    } catch (error) {
        const durationMs = recordSaveMetric('network');
        Sentry.logger.warn('Beatmap cloud save network error', {
            song_id: songId,
            duration_ms: durationMs
        });
        return {
            ok: false,
            reason: 'network',
            message: error instanceof Error ? error.message : '无法连接云端 API'
        };
    }
}
