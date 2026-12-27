import type { HitObject, TimingPoint } from '../types';

export type ReplayInputEvent = {
    time1000: number;
    greenPressed: boolean;
    orangePressed: boolean;
    greenReleased: boolean;
    orangeReleased: boolean;
    bonusPressed: boolean;
    greenHeld: boolean;
    orangeHeld: boolean;
};

export type GameplayReplay = {
    musicId: number;
    recordedAt: string;
    timingPoints: TimingPoint[];
    hitObjects: HitObject[];
    events: ReplayInputEvent[];
    summary: {
        score: number;
        maxCombo: number;
        accuracy: number;
        hitResults: Record<string, number>;
    };
};
