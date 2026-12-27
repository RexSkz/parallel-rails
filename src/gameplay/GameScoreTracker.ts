import type { GameplayScoreState } from '../types';

export function createScoreState(): GameplayScoreState {
    return {
        scorePoints: {},
        hitResults: {
            '0': 0,
            '50': 0,
            '100': 0,
            '200': 0,
            '300': 0,
            '300g': 0
        },
        currentScore: 0,
        currentCombo: 0,
        maxCombo: 0
    };
}

export function applyScore(state: GameplayScoreState, score: number, type: string, currentTime: number, preserveCombo = false) {
    state.scorePoints[currentTime] = score;
    // Skipped optional bonus notes preserve combo and do not count as a miss
    if (!(preserveCombo && score === 0)) {
        state.hitResults[type] = (state.hitResults[type] || 0) + 1;
    }
    if (score > 0) {
        if (++state.currentCombo > state.maxCombo) {
            state.maxCombo = state.currentCombo;
        }
        state.currentScore += Math.min(3000, score * (Math.floor(state.currentCombo / 20) + 1));
    } else if (!preserveCombo) {
        state.currentCombo = 0;
    }
}

/**
 * Calculates weighted accuracy across all judgements:
 * - PERFECT+ ('300g') & PERFECT ('300'): 100% (300)
 * - GREAT ('200'): 66.67% (200)
 * - GOOD ('100'): 33.33% (100)
 * - NORMAL ('50'): 16.67% (50)
 * - MISS ('0', '-1', '-2'): 0% (0)
 */
export function calculateAccuracy(hitResults: Record<string, number>, emptyDefault = 100): number {
    const perfectPlus = hitResults['300g'] || 0;
    const perfect = hitResults['300'] || 0;
    const great = hitResults['200'] || 0;
    const good = hitResults['100'] || 0;
    const normal = hitResults['50'] || 0;
    const miss = (hitResults['0'] || 0) + (hitResults['-1'] || 0) + (hitResults['-2'] || 0);
    const totalJudged = perfectPlus + perfect + great + good + normal + miss;
    if (totalJudged <= 0) {
        return emptyDefault;
    }
    const weighted = (perfectPlus + perfect) * 300 + great * 200 + good * 100 + normal * 50;
    return Math.min(100, Math.max(0, (weighted / (totalJudged * 300)) * 100));
}
