/**
 * Beatmap cloud storage client (Cloudflare Workers + D1) with static .pr fallback
 */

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

async function fetchCloudBeatmap(songId: string): Promise<LoadedBeatmapResult | null> {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), CLOUD_LOAD_TIMEOUT_MS);
    try {
        const res = await fetch(`${getBeatmapApiBase()}/api/beatmaps/${encodeURIComponent(songId)}`, {
            method: 'GET',
            cache: 'no-store',
            signal: controller.signal
        });
        if (!res.ok) {
            return null;
        }
        const data = await res.json() as {
            timingPoints?: TimingPoint[];
            hitObjects?: HitObject[];
            version?: number;
            updatedAt?: string;
        };
        if (!Array.isArray(data.timingPoints) || !Array.isArray(data.hitObjects)) {
            return null;
        }
        return {
            timingPoints: data.timingPoints,
            hitObjects: data.hitObjects,
            source: 'cloud',
            version: typeof data.version === 'number' ? data.version : null,
            updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : null
        };
    } catch {
        return null;
    } finally {
        window.clearTimeout(timer);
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
    if (getRequestedBeatmapSource() !== 'static') {
        const cloud = await fetchCloudBeatmap(songId);
        if (cloud) {
            window.Debug?.log('beatmap-api', 'Loaded beatmap from cloud', {
                songId,
                version: cloud.version,
                updatedAt: cloud.updatedAt
            });
            return cloud;
        }
    }

    const staticUrl = `songs/${music.pr}${music.pr.includes('?') ? '&' : '?'}t=${Date.now()}`;
    const res = await fetch(staticUrl, { cache: 'no-store' });
    if (!res.ok) {
        console.error(`Get PR file '${music.artist} - ${music.name}' failed, code ${res.status}`);
        return null;
    }
    const rawData = await res.json() as {
        timingPoints?: TimingPoint[];
        hitObjects?: HitObject[];
    };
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
                force: Boolean(options.force)
            })
        });

        const data = await res.json().catch(() => ({})) as {
            version?: number;
            updatedAt?: string;
            error?: string;
            currentVersion?: number;
        };

        if (res.ok && typeof data.version === 'number') {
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
            return { ok: false, reason: 'unauthorized', message: data.error || '口令无效或未授权' };
        }
        if (res.status === 409) {
            return {
                ok: false,
                reason: 'conflict',
                message: data.error || '云端存在更新版本',
                currentVersion: data.currentVersion
            };
        }
        if (res.status === 503) {
            return { ok: false, reason: 'unconfigured', message: data.error || 'Worker 尚未配置 EDITOR_TOKEN' };
        }
        return { ok: false, reason: 'error', message: data.error || `保存失败 (HTTP ${res.status})` };
    } catch (error) {
        return {
            ok: false,
            reason: 'network',
            message: error instanceof Error ? error.message : '无法连接云端 API'
        };
    }
}
