import G from '../Global';
import { sanitizeVelocityMultiplier } from '../gameplay/BeatmapSanitizer';
import type { TimingPoint } from '../types';

const { HITOBJ_MARGIN_SIZE, JUDGEMENT_LINE_LEFT } = G.constant;

export function findTimingPointIndex(timingPoints: TimingPoint[], time1000: number): number {
    let timingIndex = 0;
    while (timingIndex < timingPoints.length - 1 && time1000 >= timingPoints[timingIndex + 1].pos1000) {
        ++timingIndex;
    }
    return timingIndex;
}

export function findTimingPointAtTime(timingPoints: TimingPoint[], time1000: number): TimingPoint | undefined {
    return timingPoints[findTimingPointIndex(timingPoints, time1000)] || timingPoints[0];
}

export function findBpmAtTime(timingPoints: TimingPoint[], time1000: number): number {
    return findTimingPointAtTime(timingPoints, time1000)?.bpm1000 || 0;
}

export function getTimingPointVelocityMultiplier(timingPoint?: TimingPoint | null): number {
    return sanitizeVelocityMultiplier(timingPoint?.velocityMultiplier);
}

export function findVelocityMultiplierAtTime(timingPoints: TimingPoint[], time1000: number): number {
    return getTimingPointVelocityMultiplier(findTimingPointAtTime(timingPoints, time1000));
}

export function calculateHitObjectX(
    bpm1000: number,
    objectTime1000: number,
    currentTime1000: number,
    velocityMultiplier = 1
): number {
    const safeBpm1000 = Math.max(1, bpm1000 || 0);
    const safeVelocity = sanitizeVelocityMultiplier(velocityMultiplier);
    return safeBpm1000 * safeVelocity * (objectTime1000 - currentTime1000) / 1e6 * HITOBJ_MARGIN_SIZE + JUDGEMENT_LINE_LEFT;
}

export function shouldShowEditorGhost(positionX: number): boolean {
    return positionX < JUDGEMENT_LINE_LEFT;
}

export function calculateEditorGhostProgress(
    bpm1000: number,
    positionX: number,
    velocityMultiplier = 1
): number {
    // 2.3x faster (~158ms total) so dense note bursts never stack muddily over the judgement ring
    const effectiveBpm1000 = Math.max(0.1, Math.max(1, bpm1000 || 0) * sanitizeVelocityMultiplier(velocityMultiplier));
    return (JUDGEMENT_LINE_LEFT - positionX) / effectiveBpm1000 * 2.3e3;
}

/**
 * Dramatic, silky quartic ease-out for rail switches.
 * Derivative, curvature, and jerk all reach 0 at progress = 1 so the switch
 * settles gently and visibly tangent to the destination rail with no abrupt halt.
 */
export function easeOutRailSwitch(progress: number): number {
    const clamped = Math.min(Math.max(progress, 0), 1);
    return 1 - Math.pow(1 - clamped, 4);
}
