import type { BeatmapData, HitObject, TimingPoint } from '../types';

export const DEFAULT_VELOCITY_MULTIPLIER = 1;
export const MIN_VELOCITY_MULTIPLIER = 0.1;
export const MAX_VELOCITY_MULTIPLIER = 10;

export function sanitizeVelocityMultiplier(value: unknown): number {
    const numeric = Number(value);
    if (!Number.isFinite(numeric) || numeric <= 0) {
        return DEFAULT_VELOCITY_MULTIPLIER;
    }
    const clamped = Math.min(MAX_VELOCITY_MULTIPLIER, Math.max(MIN_VELOCITY_MULTIPLIER, numeric));
    return Math.round(clamped * 100) / 100;
}

export function formatVelocityMultiplierValue(value: unknown): string {
    const normalized = sanitizeVelocityMultiplier(value);
    return Math.round(normalized * 100) % 10 !== 0
        ? normalized.toFixed(2)
        : normalized.toFixed(1);
}

export function formatVelocityMultiplierLabel(value: unknown): string {
    return `${formatVelocityMultiplierValue(value)}x`;
}

const DEFAULT_TIMING_POINT: TimingPoint = {
    bpm1000: 120000,
    pos1000: 0,
    metronome: 4,
    velocityMultiplier: DEFAULT_VELOCITY_MULTIPLIER,
    kiai: false
};

function sanitizeTimingPoint(input: Partial<TimingPoint> | null | undefined): TimingPoint {
    const bpm1000 = Math.max(1, Math.round(Number(input?.bpm1000) || DEFAULT_TIMING_POINT.bpm1000));
    const pos1000 = Math.round(Number(input?.pos1000) || 0);
    const metronome = Math.min(4, Math.max(2, Math.round(Number(input?.metronome) || DEFAULT_TIMING_POINT.metronome)));
    const velocityMultiplier = sanitizeVelocityMultiplier(input?.velocityMultiplier);
    return {
        bpm1000,
        pos1000,
        metronome,
        velocityMultiplier,
        kiai: Boolean(input?.kiai),
        inferred: Boolean(input?.inferred)
    };
}

function extendTimingPointsBackward(timingPoints: TimingPoint[]) {
    if (!timingPoints.length) {
        return [DEFAULT_TIMING_POINT];
    }
    if (timingPoints[0].pos1000 <= 0) {
        return timingPoints;
    }
    const first = timingPoints[0];
    const measureLength1000 = Math.max(1, Math.round(60000000 / first.bpm1000 * first.metronome));
    let pos1000 = first.pos1000;
    while (pos1000 > 0) {
        pos1000 -= measureLength1000;
    }
    const inferred = {
        ...first,
        pos1000,
        inferred: true
    };
    return [inferred, ...timingPoints];
}

function sanitizeHitObject(input: Partial<HitObject> | null | undefined): HitObject {
    const type = [0, 1, 2].includes(Number(input?.type)) ? Number(input?.type) : 0;
    const pos1000 = Math.max(0, Math.round(Number(input?.pos1000) || 0));
    if (type === 2) {
        return {
            type,
            pos1000,
            delta: Math.round(Number(input?.delta) || 0),
            duration1000: Math.max(1, Math.round(Number(input?.duration1000) || 1000))
        };
    }
    return {
        type,
        pos1000,
        color: Number(input?.color) === 0 ? 0 : 1,
        last: type === 1 ? Math.max(1, Math.round(Number(input?.last) || 1)) : undefined
    };
}

export function sanitizeBeatmapData(data: Partial<BeatmapData> | null | undefined): BeatmapData {
    const timingPoints = Array.isArray(data?.timingPoints) ? data.timingPoints.map(item => sanitizeTimingPoint(item)) : [];
    timingPoints.sort((left, right) => left.pos1000 - right.pos1000);
    const normalizedTimingPoints = extendTimingPointsBackward(timingPoints);
    const dedupedTimingPoints: TimingPoint[] = [];
    for (const point of normalizedTimingPoints) {
        if (dedupedTimingPoints.length && dedupedTimingPoints[dedupedTimingPoints.length - 1].pos1000 === point.pos1000) {
            dedupedTimingPoints[dedupedTimingPoints.length - 1] = point;
        } else {
            dedupedTimingPoints.push(point);
        }
    }

    const hitObjects = Array.isArray(data?.hitObjects) ? data.hitObjects.map(item => sanitizeHitObject(item)) : [];
    hitObjects.sort((left, right) => left.pos1000 - right.pos1000);
    const dedupedHitObjects: HitObject[] = [];
    for (const obj of hitObjects) {
        if (dedupedHitObjects.length && dedupedHitObjects[dedupedHitObjects.length - 1].pos1000 === obj.pos1000) {
            continue;
        }
        dedupedHitObjects.push(obj);
    }

    return {
        artist: String(data?.artist || ''),
        name: String(data?.name || ''),
        creator: String(data?.creator || ''),
        timingPoints: dedupedTimingPoints,
        hitObjects: dedupedHitObjects,
        currentTime: Math.max(0, Number(data?.currentTime) || 0),
        duration: Math.max(0, Number(data?.duration) || 0),
        playFromTime: Number(data?.playFromTime) || 0,
        detail: Math.max(1, Math.round(Number(data?.detail) || 4)),
        isEditMode: Boolean(data?.isEditMode)
    };
}

export function getHitObjectEndTime1000(hitObject: HitObject | null | undefined): number {
    if (!hitObject) {
        return 0;
    }
    if (hitObject.type === 1) {
        return hitObject.pos1000 + Math.max(1, hitObject.last || 1);
    }
    return hitObject.pos1000;
}
