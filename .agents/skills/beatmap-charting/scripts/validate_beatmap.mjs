#!/usr/bin/env node
/**
 * Validates a Parallel Rails (.pr) beatmap for schema integrity,
 * engine playability clearances, percussion alignment, and rail telemetry.
 *
 * Usage:
 *   node .agents/skills/beatmap-charting/scripts/validate_beatmap.mjs game/songs/liquid/liquid.pr
 */

import fs from 'node:fs';
import path from 'node:path';

const targetPath = process.argv[2];
if (!targetPath) {
    console.error('Usage: node validate_beatmap.mjs <path-to-beatmap.pr>');
    process.exit(1);
}

const resolved = path.resolve(targetPath);
const raw = fs.readFileSync(resolved, 'utf8');
const data = JSON.parse(raw);

const errors = [];
const warnings = [];

if (!Array.isArray(data.timingPoints) || data.timingPoints.length === 0) {
    errors.push('timingPoints must be a non-empty array');
}
if (!Array.isArray(data.hitObjects)) {
    errors.push('hitObjects must be an array');
}

const tps = data.timingPoints || [];
const objs = data.hitObjects || [];

function findTp(pos1000) {
    let idx = 0;
    while (idx < tps.length - 1 && pos1000 >= tps[idx + 1].pos1000) {
        idx++;
    }
    return tps[idx];
}

let tapCount = 0;
let sliderCount = 0;
let bonusCount = 0;
let orangeCount = 0;
let greenCount = 0;
let minGap = Infinity;
let minSliderClearance = Infinity;
let minBonusClearance = Infinity;
let railPos = 0;
let minRail = 0;
let maxRail = 0;

const beatColorStats = {
    1: { orange: 0, green: 0 },
    2: { orange: 0, green: 0 },
    3: { orange: 0, green: 0 },
    4: { orange: 0, green: 0 }
};

for (let i = 0; i < objs.length; i++) {
    const obj = objs[i];
    const next = objs[i + 1];

    if (typeof obj.pos1000 !== 'number' || !Number.isFinite(obj.pos1000) || obj.pos1000 < 0) {
        errors.push(`obj[${i}]: invalid pos1000=${obj.pos1000}`);
    }
    if (i > 0 && obj.pos1000 <= objs[i - 1].pos1000) {
        errors.push(`obj[${i}]: non-increasing pos1000 (${obj.pos1000} <= ${objs[i - 1].pos1000})`);
    }
    if (next) {
        const gap = next.pos1000 - obj.pos1000;
        if (gap < minGap) minGap = gap;
    }

    if (obj.type === 0) {
        tapCount++;
        if (obj.color !== 0 && obj.color !== 1) {
            errors.push(`obj[${i}]: tap note invalid color=${obj.color}`);
        } else if (obj.color === 1) {
            orangeCount++;
        } else {
            greenCount++;
        }

        const tp = findTp(obj.pos1000);
        if (tp && tp.bpm1000 > 0) {
            const beatMs = 60_000_000 / tp.bpm1000;
            const beatsFromTp = (obj.pos1000 - tp.pos1000) / beatMs;
            const nearestBeat = Math.round(beatsFromTp);
            if (Math.abs(beatsFromTp - nearestBeat) < 0.04) {
                const metro = tp.metronome || 4;
                const beatInBar = ((nearestBeat % metro) + metro) % metro + 1;
                if (beatColorStats[beatInBar]) {
                    if (obj.color === 1) beatColorStats[beatInBar].orange++;
                    else beatColorStats[beatInBar].green++;
                }
            }
        }
    } else if (obj.type === 1) {
        sliderCount++;
        if (obj.color !== 0 && obj.color !== 1) {
            errors.push(`obj[${i}]: slider invalid color=${obj.color}`);
        } else if (obj.color === 1) {
            orangeCount++;
        } else {
            greenCount++;
        }
        if (typeof obj.last !== 'number' || obj.last <= 0) {
            errors.push(`obj[${i}]: slider invalid last=${obj.last}`);
        } else if (next) {
            const clearance = next.pos1000 - (obj.pos1000 + obj.last);
            if (clearance < minSliderClearance) minSliderClearance = clearance;
            if (clearance < 180) {
                errors.push(`obj[${i}]: slider tail clearance too tight (${clearance}ms < 180ms) at pos1000=${obj.pos1000}`);
            } else if (clearance < 220) {
                warnings.push(`obj[${i}]: slider tail clearance slightly tight (${clearance}ms) at pos1000=${obj.pos1000}`);
            }
        }
    } else if (obj.type === 2) {
        bonusCount++;
        if (typeof obj.delta !== 'number' || !Number.isInteger(obj.delta) || obj.delta === 0) {
            errors.push(`obj[${i}]: bonus invalid delta=${obj.delta}`);
        } else {
            railPos += obj.delta;
            if (railPos < minRail) minRail = railPos;
            if (railPos > maxRail) maxRail = railPos;
        }
        if (typeof obj.duration1000 !== 'number' || obj.duration1000 <= 0) {
            errors.push(`obj[${i}]: bonus invalid duration1000=${obj.duration1000}`);
        } else if (next) {
            const clearance = next.pos1000 - (obj.pos1000 + obj.duration1000);
            if (clearance < minBonusClearance) minBonusClearance = clearance;
            if (clearance < 0) {
                errors.push(`obj[${i}]: bonus duration overlaps next note by ${-clearance}ms at pos1000=${obj.pos1000}`);
            }
        }
    } else {
        errors.push(`obj[${i}]: unknown type=${obj.type}`);
    }
}

console.log(`Beatmap: ${resolved}`);
console.log(`Timing points: ${tps.length}`);
console.log(`Hit objects: ${objs.length} (taps=${tapCount}, sliders=${sliderCount}, bonus=${bonusCount})`);
console.log(`Colors: orange(1)=${orangeCount}, green(0)=${greenCount}`);
console.log(`On-beat tap alignment (4/4):`,
    Object.entries(beatColorStats)
        .map(([b, s]) => `B${b}(O:${s.orange}/G:${s.green})`)
        .join('  ')
);
console.log(`Rail travel: min=${minRail}, max=${maxRail}, end=${railPos}`);
console.log(`Min gaps: tap=${Number.isFinite(minGap) ? minGap + 'ms' : 'n/a'}, sliderTail=${Number.isFinite(minSliderClearance) ? minSliderClearance + 'ms' : 'n/a'}, bonusEnd=${Number.isFinite(minBonusClearance) ? minBonusClearance + 'ms' : 'n/a'}`);

if (warnings.length) {
    console.log(`\nWarnings (${warnings.length}):`);
    for (const w of warnings) console.log(`  - ${w}`);
}
if (errors.length) {
    console.error(`\nErrors (${errors.length}):`);
    for (const e of errors) console.error(`  - ${e}`);
    process.exit(1);
}

console.log('\nValidation passed!');
