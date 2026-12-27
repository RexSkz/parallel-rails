/**
 * Cyber Transit beat-synced Kiai Time & hit feedback VFX layer
 */

import { Graphics, Text } from 'pixi.js';
import G from '../Global';
import { CYBER_THEME } from '../Theme';
import type { SoundHandle, TimingPoint } from '../types';
import WindowBase from './WindowBase';

const { JUDGEMENT_LINE_LEFT, RAIL_MARGIN, TIMING_WINDOW_HEIGHT } = G.constant;

export type KiaiVisualState = {
    isKiai: boolean;
    intensity: number;
    beatPhase: number;
    beatPulse: number;
    downbeatPulse: number;
};

type Shockwave = {
    x: number;
    y: number;
    radius: number;
    maxRadius: number;
    alpha: number;
    color: number;
    lineWidth: number;
};

type RailStreak = {
    x: number;
    railOffset: number;
    speed: number;
    length: number;
    alpha: number;
    color: number;
    direction: -1 | 1;
};

type SparkParticle = {
    x: number;
    y: number;
    vx: number;
    vy: number;
    size: number;
    life: number;
    maxLife: number;
    color: number;
};

type CornerStarParticle = {
    x: number;
    y: number;
    vx: number;
    vy: number;
    drag: number;
    size: number;
    points: 4 | 5;
    rotation: number;
    rotSpeed: number;
    baseAlpha: number;
    twinklePhase: number;
    twinkleSpeed: number;
    life: number;
    maxLife: number;
};

type CornerMistPuff = {
    x: number;
    y: number;
    vx: number;
    vy: number;
    drag: number;
    radius: number;
    growRate: number;
    baseAlpha: number;
    life: number;
    maxLife: number;
};

const SPECTRUM_BAR_COUNT = 52;

export default class WindowKiaiVfx extends WindowBase {
    private auraGraphics: Graphics;
    private mistGraphics: Graphics;
    private streaksGraphics: Graphics;
    private spectrumGraphics: Graphics;
    private shockwaveGraphics: Graphics;
    private sparkGraphics: Graphics;
    private badgeBg: Graphics;
    private badgeText: Text;

    private intensity: number;
    private edgeGlowIntensity: number;
    private lastKiaiTpKey: string | null;
    private lastTime1000: number;
    private lastBeatNumber: number;
    private lastHalfBeatNumber: number;
    private hitEnergy: number;
    private shockwaves: Shockwave[];
    private streaks: RailStreak[];
    private sparks: SparkParticle[];
    private cornerStars: CornerStarParticle[];
    private cornerMistPuffs: CornerMistPuff[];
    private spectrumHeights: number[];
    private spectrumPeaks: number[];
    private state: KiaiVisualState;

    constructor() {
        super();
        this.stage.label = 'WINDOW_KIAI_VFX';

        this.auraGraphics = new Graphics();
        this.auraGraphics.label = 'KIAI_AURA';
        this.mistGraphics = new Graphics();
        this.mistGraphics.label = 'KIAI_CORNER_MIST';
        this.streaksGraphics = new Graphics();
        this.streaksGraphics.label = 'KIAI_STREAKS';
        this.spectrumGraphics = new Graphics();
        this.spectrumGraphics.label = 'KIAI_SPECTRUM';
        this.shockwaveGraphics = new Graphics();
        this.shockwaveGraphics.label = 'KIAI_SHOCKWAVES';
        this.sparkGraphics = new Graphics();
        this.sparkGraphics.label = 'KIAI_SPARKS';

        this.badgeBg = new Graphics();
        this.badgeBg.label = 'KIAI_BADGE_BG';
        this.badgeText = new Text({
            text: '✦ KIAI TIME ✦',
            style: {
                fontFamily: CYBER_THEME.fontMono,
                fontSize: 12,
                fontWeight: '700',
                fill: CYBER_THEME.textGold,
                letterSpacing: 2.5
            }
        });
        this.badgeText.label = 'KIAI_BADGE_TEXT';
        this.badgeText.anchor.set(0.5, 0.5);
        this.badgeBg.visible = false;
        this.badgeText.visible = false;

        this.stage.addChild(this.auraGraphics);
        this.stage.addChild(this.mistGraphics);
        this.stage.addChild(this.streaksGraphics);
        this.stage.addChild(this.spectrumGraphics);
        this.stage.addChild(this.shockwaveGraphics);
        this.stage.addChild(this.sparkGraphics);
        this.stage.addChild(this.badgeBg);
        this.stage.addChild(this.badgeText);

        this.intensity = 0;
        this.edgeGlowIntensity = 0;
        this.lastKiaiTpKey = null;
        this.lastTime1000 = -Infinity;
        this.lastBeatNumber = Number.MIN_SAFE_INTEGER;
        this.lastHalfBeatNumber = Number.MIN_SAFE_INTEGER;
        this.hitEnergy = 0;
        this.shockwaves = [];
        this.streaks = [];
        this.sparks = [];
        this.cornerStars = [];
        this.cornerMistPuffs = [];
        this.spectrumHeights = Array.from({ length: SPECTRUM_BAR_COUNT }, () => 0);
        this.spectrumPeaks = Array.from({ length: SPECTRUM_BAR_COUNT }, () => 0);
        this.state = {
            isKiai: false,
            intensity: 0,
            beatPhase: 0,
            beatPulse: 0,
            downbeatPulse: 0
        };
    }

    getState(): KiaiVisualState {
        return this.state;
    }

    triggerHitBurst(x: number, y: number, color: number, isBonus = false) {
        this.hitEnergy = Math.min(1, this.hitEnergy + (isBonus ? 0.55 : 0.35));
        const inKiai = this.intensity > 0.15;
        const count = isBonus ? (inKiai ? 22 : 14) : (inKiai ? 14 : 7);

        for (let i = 0; i < count; i++) {
            const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
            const speed = (isBonus ? 3.2 : 2.1) + Math.random() * (inKiai ? 4.8 : 2.6);
            const sparkColor = isBonus
                ? CYBER_THEME.bonusGold
                : (inKiai && i % 3 === 0 ? CYBER_THEME.kiaiGold : color);
            const maxLife = 18 + Math.floor(Math.random() * 14);
            this.sparks.push({
                x,
                y,
                vx: Math.cos(angle) * speed,
                vy: Math.sin(angle) * speed,
                size: (isBonus ? 4.5 : 3.2) + Math.random() * (inKiai ? 2.5 : 1.2),
                life: maxLife,
                maxLife,
                color: sparkColor
            });
        }

        this.shockwaves.push({
            x,
            y,
            radius: 20,
            maxRadius: isBonus ? 115 : (inKiai ? 88 : 62),
            alpha: isBonus ? 0.9 : (inKiai ? 0.72 : 0.48),
            color: isBonus ? CYBER_THEME.bonusGold : color,
            lineWidth: isBonus ? 3 : 2
        });
    }

    private findActiveTimingPointIndex(timingPoints: TimingPoint[], time1000: number): number {
        if (!timingPoints.length) {
            return -1;
        }
        let timingIndex = 0;
        while (timingIndex < timingPoints.length - 1 && time1000 >= timingPoints[timingIndex + 1].pos1000) {
            ++timingIndex;
        }
        return timingIndex;
    }

    update(time1000: number, timingPoints: TimingPoint[], activeRailY: number, audio?: SoundHandle | null) {
        const w = window.innerWidth;
        const h = window.innerHeight;

        const tpIndex = this.findActiveTimingPointIndex(timingPoints, time1000);
        const tp = tpIndex >= 0 ? timingPoints[tpIndex] : null;
        const isKiai = Boolean(tp?.kiai);

        // Fire the 4-corner star-mist burst whenever crossing into ANY Kiai timing point
        // (including consecutive Kiai timing points — never merge distinct Kiai points).
        const isForwardEntry = this.lastTime1000 === -Infinity || time1000 >= this.lastTime1000 - 40;
        const currentKiaiTpKey = isKiai && tp && time1000 >= tp.pos1000
            ? `${tpIndex}:${tp.pos1000}`
            : null;
        if (currentKiaiTpKey !== null && currentKiaiTpKey !== this.lastKiaiTpKey && isForwardEntry && time1000 >= 0) {
            this.triggerKiaiEntryBurst(w, h);
        }
        this.lastKiaiTpKey = currentKiaiTpKey;
        this.lastTime1000 = time1000;

        const targetIntensity = isKiai ? 1 : 0;
        this.intensity += (targetIntensity - this.intensity) * (isKiai ? 0.1 : 0.06);
        if (Math.abs(targetIntensity - this.intensity) < 0.002) {
            this.intensity = targetIntensity;
        }

        // Screen edge soft glow slowly illuminates over ~2 seconds as Kiai unfolds
        this.edgeGlowIntensity += (targetIntensity - this.edgeGlowIntensity) * (isKiai ? 0.024 : 0.045);
        if (Math.abs(targetIntensity - this.edgeGlowIntensity) < 0.001) {
            this.edgeGlowIntensity = targetIntensity;
        }

        let beatPhase = 0;
        let beatPulse = 0;
        let downbeatPulse = 0;

        if (tp && tp.bpm1000 > 0) {
            const beatDuration = 60000000 / tp.bpm1000;
            const beatFloat = (time1000 - tp.pos1000) / beatDuration;
            const beatNumber = Math.floor(beatFloat);
            beatPhase = ((beatFloat % 1) + 1) % 1;
            beatPulse = Math.pow(1 - beatPhase, 2.6);

            const metronome = Math.max(2, tp.metronome || 4);
            const beatInMeasure = ((beatNumber % metronome) + metronome) % metronome;
            downbeatPulse = beatInMeasure === 0 ? beatPulse : 0;

            const halfBeatNumber = Math.floor(beatFloat * 2);
            if (isKiai && beatNumber !== this.lastBeatNumber && time1000 >= 0) {
                this.onKiaiBeat(w, activeRailY, beatInMeasure === 0);
            } else if (isKiai && halfBeatNumber !== this.lastHalfBeatNumber && (halfBeatNumber & 1) === 1 && time1000 >= 0) {
                this.spawnParallelRailStreaks(w, 2, false);
            }
            this.lastBeatNumber = beatNumber;
            this.lastHalfBeatNumber = halfBeatNumber;
        }

        this.hitEnergy *= 0.88;

        this.state = {
            isKiai,
            intensity: this.intensity,
            beatPhase,
            beatPulse,
            downbeatPulse
        };

        this.drawEdgeAura(w, h, beatPulse, downbeatPulse);
        this.drawCornerMist();
        this.drawRailStreaks(w, activeRailY);
        this.drawSpectrum(w, h, time1000, beatPulse, audio);
        this.drawShockwaves();
        this.drawSparks();
        this.drawKiaiBadge(w, beatPulse);
    }

    /**
     * Sprays an ultra-delicate white star-mist burst inward from all 4 screen corners,
     * reaching roughly 1/4 of the way across the viewport before softly dispersing.
     */
    private triggerKiaiEntryBurst(w: number, h: number) {
        const halfDiag = Math.hypot(w * 0.5, h * 0.5);
        // Target travel distance: ~1/4 of the viewport span from each corner toward center
        const targetTravel = halfDiag * 0.48; // ~0.24 of full screen diagonal (~1/4 screen inward)

        const corners: Array<{ x: number; y: number; angle: number }> = [
            { x: -12, y: -12, angle: Math.atan2(h, w) },
            { x: w + 12, y: -12, angle: Math.atan2(h, -w) },
            { x: -12, y: h + 12, angle: Math.atan2(-h, w) },
            { x: w + 12, y: h + 12, angle: Math.atan2(-h, -w) }
        ];

        for (const corner of corners) {
            // Layer 1: Ethereal translucent mist puffs drifting inward
            const puffCount = 13;
            for (let i = 0; i < puffCount; i++) {
                const spread = (Math.random() - 0.5) * 0.86;
                const dir = corner.angle + spread;
                const drag = 0.942 + Math.random() * 0.018;
                const desiredDist = targetTravel * (0.42 + Math.random() * 0.68);
                // Geometric series sum: dist ~= v0 / (1 - drag)
                const speed = desiredDist * (1 - drag);
                const maxLife = 88 + Math.floor(Math.random() * 46);
                this.cornerMistPuffs.push({
                    x: corner.x + Math.cos(dir) * (Math.random() * 14),
                    y: corner.y + Math.sin(dir) * (Math.random() * 14),
                    vx: Math.cos(dir) * speed,
                    vy: Math.sin(dir) * speed,
                    drag,
                    radius: 32 + Math.random() * 52,
                    growRate: 0.5 + Math.random() * 0.6,
                    baseAlpha: 0.036 + Math.random() * 0.038,
                    life: maxLife,
                    maxLife
                });
            }

            // Layer 2: Cloud of tiny high-transparency white stars forming the mist spray
            const starCount = 58;
            for (let i = 0; i < starCount; i++) {
                const spread = (Math.random() - 0.5) * 1.0;
                const dir = corner.angle + spread;
                const drag = 0.935 + Math.random() * 0.026;
                const desiredDist = targetTravel * (0.26 + Math.pow(Math.random(), 0.72) * 0.92);
                const speed = desiredDist * (1 - drag);
                const maxLife = 78 + Math.floor(Math.random() * 60);
                this.cornerStars.push({
                    x: corner.x + Math.cos(dir) * (Math.random() * 18),
                    y: corner.y + Math.sin(dir) * (Math.random() * 18),
                    vx: Math.cos(dir) * speed,
                    vy: Math.sin(dir) * speed,
                    drag,
                    size: 2.6 + Math.random() * 5.2,
                    points: i % 3 === 0 ? 5 : 4,
                    rotation: Math.random() * Math.PI * 2,
                    rotSpeed: (Math.random() - 0.5) * 0.075,
                    baseAlpha: 0.18 + Math.random() * 0.28,
                    twinklePhase: Math.random() * Math.PI * 2,
                    twinkleSpeed: 0.14 + Math.random() * 0.18,
                    life: maxLife,
                    maxLife
                });
            }
        }

        // Launch an immediate opening salvo of high-speed light streaks along parallel rails
        this.spawnParallelRailStreaks(w, 8, true);
    }

    private drawCornerMist() {
        this.mistGraphics.clear();
        if (this.cornerMistPuffs.length === 0 && this.cornerStars.length === 0) {
            return;
        }

        // Draw soft translucent white mist puffs behind the tiny stars
        for (let i = this.cornerMistPuffs.length - 1; i >= 0; i--) {
            const puff = this.cornerMistPuffs[i];
            puff.x += puff.vx;
            puff.y += puff.vy;
            puff.vx *= puff.drag;
            puff.vy *= puff.drag;
            puff.radius += puff.growRate;
            puff.life--;
            if (puff.life <= 0) {
                this.cornerMistPuffs.splice(i, 1);
                continue;
            }
            const progress = 1 - puff.life / puff.maxLife;
            const fadeIn = Math.min(1, progress / 0.16);
            const fadeOut = Math.pow(1 - progress, 1.55);
            const alpha = puff.baseAlpha * fadeIn * fadeOut;
            if (alpha <= 0.002) {
                continue;
            }
            this.mistGraphics.circle(puff.x, puff.y, puff.radius).fill({ color: 0xffffff, alpha });
            this.mistGraphics.circle(puff.x, puff.y, puff.radius * 0.56).fill({ color: 0xe6f8ff, alpha: alpha * 1.1 });
        }

        // Draw delicate, high-transparency tiny white stars spraying from the corners
        for (let i = this.cornerStars.length - 1; i >= 0; i--) {
            const s = this.cornerStars[i];
            s.x += s.vx;
            s.y += s.vy;
            s.vx *= s.drag;
            s.vy *= s.drag;
            s.rotation += s.rotSpeed;
            s.twinklePhase += s.twinkleSpeed;
            s.life--;
            if (s.life <= 0) {
                this.cornerStars.splice(i, 1);
                continue;
            }
            const progress = 1 - s.life / s.maxLife;
            const fadeIn = Math.min(1, progress / 0.1);
            const fadeOut = Math.pow(1 - progress, 1.45);
            const twinkle = 0.72 + 0.28 * Math.sin(s.twinklePhase);
            const alpha = s.baseAlpha * fadeIn * fadeOut * twinkle;
            if (alpha <= 0.004) {
                continue;
            }
            const outerR = s.size * (0.75 + 0.35 * (1 - progress * 0.5));
            const innerR = outerR * (s.points === 4 ? 0.34 : 0.42);
            this.drawStarPolygon(this.mistGraphics, s.x, s.y, s.points, outerR, innerR, s.rotation, alpha);
        }
    }

    private drawStarPolygon(
        g: Graphics,
        cx: number,
        cy: number,
        points: number,
        outerR: number,
        innerR: number,
        rotation: number,
        alpha: number
    ) {
        const verts: number[] = [];
        const total = points * 2;
        const step = Math.PI / points;
        for (let i = 0; i < total; i++) {
            const r = i % 2 === 0 ? outerR : innerR;
            const a = rotation + i * step;
            verts.push(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
        }
        g.poly(verts).fill({ color: 0xffffff, alpha });
    }

    private spawnParallelRailStreaks(w: number, count: number, emphasizeGold: boolean) {
        const candidateRails = [-4, -3, -2, -1, 1, 2, 3, 4];
        // Shuffle rails so simultaneous streaks spread cleanly across different parallel tracks
        for (let i = candidateRails.length - 1; i > 0; i--) {
            const j = Math.floor(Math.random() * (i + 1));
            const tmp = candidateRails[i];
            candidateRails[i] = candidateRails[j];
            candidateRails[j] = tmp;
        }
        for (let i = 0; i < count; i++) {
            const railOffset = candidateRails[i % candidateRails.length];
            const fromLeft = Math.random() < 0.5;
            const useGold = (emphasizeGold && i % 2 === 0) || (!emphasizeGold && Math.random() < 0.24);
            const distanceFade = Math.max(0.62, 1 - (Math.abs(railOffset) - 1) * 0.11);
            this.streaks.push({
                x: fromLeft ? -40 - Math.random() * 140 : w + 40 + Math.random() * 140,
                railOffset,
                speed: 22 + Math.random() * 18,
                length: 165 + Math.random() * 185,
                alpha: (0.72 + Math.random() * 0.22) * distanceFade * (emphasizeGold ? 1.08 : 0.96),
                color: useGold ? CYBER_THEME.kiaiGold : (i % 3 === 0 ? 0x7dd3fc : CYBER_THEME.railCyan),
                direction: fromLeft ? 1 : -1
            });
        }
    }

    private onKiaiBeat(w: number, activeRailY: number, isDownbeat: boolean) {
        // Harmonic shockwave on judgement target
        this.shockwaves.push({
            x: JUDGEMENT_LINE_LEFT,
            y: activeRailY,
            radius: 26,
            maxRadius: isDownbeat ? 150 : 105,
            alpha: isDownbeat ? 0.65 : 0.38,
            color: isDownbeat ? CYBER_THEME.kiaiGold : CYBER_THEME.kiaiCyan,
            lineWidth: isDownbeat ? 2.5 : 1.5
        });

        // High-speed neon light streaks racing along non-zero parallel rails
        this.spawnParallelRailStreaks(w, isDownbeat ? 6 : 4, isDownbeat);
    }

    private drawEdgeAura(w: number, h: number, beatPulse: number, downbeatPulse: number) {
        this.auraGraphics.clear();
        if (this.edgeGlowIntensity <= 0.005) {
            return;
        }
        // Smooth ease-in curve so the full-perimeter soft glow gently blooms after Kiai starts
        const g = Math.pow(this.edgeGlowIntensity, 1.15);
        const topBottomSpan = (96 + beatPulse * 34) * (0.65 + 0.35 * g);
        const sideSpan = (84 + beatPulse * 28) * (0.65 + 0.35 * g);
        const layers = 9;

        for (let i = 0; i < layers; i++) {
            const t = i / layers;
            const fade = Math.pow(1 - t, 2.25);
            const sliceY = topBottomSpan / layers;
            const sliceX = sideSpan / layers;

            const baseAlpha = (0.095 + beatPulse * 0.09 + downbeatPulse * 0.055) * fade * g;
            const edgeColor = i < 2 && downbeatPulse > 0.28
                ? CYBER_THEME.kiaiGold
                : (i === 0 ? 0xdff8ff : CYBER_THEME.kiaiCyan);

            // Top & bottom soft feathered glow
            this.auraGraphics.rect(0, i * sliceY, w, sliceY + 1).fill({ color: edgeColor, alpha: baseAlpha });
            this.auraGraphics.rect(0, h - (i + 1) * sliceY, w, sliceY + 1).fill({ color: edgeColor, alpha: baseAlpha * 1.08 });

            // Left & right soft feathered glow completing the full-screen perimeter halo
            const sideAlpha = baseAlpha * 0.85;
            this.auraGraphics.rect(i * sliceX, 0, sliceX + 1, h).fill({ color: edgeColor, alpha: sideAlpha });
            this.auraGraphics.rect(w - (i + 1) * sliceX, 0, sliceX + 1, h).fill({ color: edgeColor, alpha: sideAlpha });
        }

        // Delicate luminous perimeter rim
        const rimAlpha = (0.26 + beatPulse * 0.34) * g;
        this.auraGraphics.rect(0, 0, w, 2).fill({ color: CYBER_THEME.kiaiCyan, alpha: rimAlpha });
        this.auraGraphics.rect(0, h - 2, w, 2).fill({ color: CYBER_THEME.kiaiGold, alpha: rimAlpha });
        this.auraGraphics.rect(0, 0, 2, h).fill({ color: CYBER_THEME.kiaiCyan, alpha: rimAlpha * 0.72 });
        this.auraGraphics.rect(w - 2, 0, 2, h).fill({ color: CYBER_THEME.kiaiCyan, alpha: rimAlpha * 0.72 });
    }

    private drawRailStreaks(w: number, activeRailY: number) {
        this.streaksGraphics.clear();
        for (let i = this.streaks.length - 1; i >= 0; i--) {
            const s = this.streaks[i];
            s.x += s.speed * s.direction;
            s.alpha *= 0.984;
            if (s.alpha < 0.03 || s.x < -s.length - 260 || s.x > w + s.length + 260) {
                this.streaks.splice(i, 1);
                continue;
            }
            const y = activeRailY + s.railOffset * RAIL_MARGIN;
            const alpha = Math.min(1, s.alpha * Math.max(this.intensity, 0.25));
            const headX = s.x;

            // Segmented tapered neon comet tail (bright near leading tip, fading smoothly behind)
            const segments = 4;
            const segLen = s.length / segments;
            for (let seg = 0; seg < segments; seg++) {
                const segRatio = 1 - seg / segments; // 1.0 at head -> 0.25 at tail
                const segStart = s.direction > 0
                    ? headX - (seg + 1) * segLen
                    : headX + seg * segLen;
                const haloH = 3 + segRatio * 6;
                const coreH = 1 + segRatio * 1.8;
                const segFade = Math.pow(segRatio, 1.5);

                this.streaksGraphics
                    .roundRect(segStart, y - haloH * 0.5, segLen + 1.5, haloH, haloH * 0.5)
                    .fill({ color: s.color, alpha: alpha * 0.28 * segFade });
                this.streaksGraphics
                    .roundRect(segStart, y - coreH * 0.5, segLen + 1, coreH, coreH * 0.5)
                    .fill({ color: 0xffffff, alpha: alpha * 0.72 * segFade });
            }

            // Luminous leading photon head
            this.streaksGraphics.circle(headX, y, 6).fill({ color: s.color, alpha: alpha * 0.34 });
            this.streaksGraphics.circle(headX, y, 2.4).fill({ color: 0xffffff, alpha: Math.min(1, alpha * 0.95) });
        }
    }

    private drawSpectrum(w: number, h: number, time1000: number, beatPulse: number, audio?: SoundHandle | null) {
        this.spectrumGraphics.clear();
        const activeEnergy = this.intensity * 0.92 + this.hitEnergy * 0.28;
        if (activeEnergy <= 0.02) {
            return;
        }
        const marginX = w * 0.04;
        const totalWidth = w - marginX * 2;
        const slotW = totalWidth / SPECTRUM_BAR_COUNT;
        const barW = Math.max(3, slotW * 0.58);
        const baseY = h - TIMING_WINDOW_HEIGHT - 16;

        // Sample live WebAudio FFT spectrum for rapid, genuine audio-reactive motion
        const liveBins = G.audio.sampleSpectrum(SPECTRUM_BAR_COUNT, audio);
        const fastT = time1000 * 0.0115;

        for (let i = 0; i < SPECTRUM_BAR_COUNT; i++) {
            const norm = i / (SPECTRUM_BAR_COUNT - 1);
            const centerWeight = 1 - Math.abs(norm - 0.5) * 0.9;

            let targetH: number;
            if (liveBins) {
                const audioMag = liveBins[i];
                // Combine high-refresh real audio spectrum with crisp BPM beat pulse lift
                const beatLift = beatPulse * (16 + 22 * centerWeight) * (0.45 + 0.55 * audioMag);
                const audioH = audioMag * (66 + 24 * centerWeight);
                targetH = (5 + audioH + beatLift) * activeEnergy;
            } else {
                // Fast rhythmic fallback when paused / scrubbing in editor
                const wave = 0.5 + 0.5 * Math.sin(fastT + i * 0.72) * Math.cos(fastT * 0.78 - i * 0.41);
                targetH = (7 + (34 * wave + 38 * beatPulse) * Math.max(0.28, centerWeight)) * activeEnergy;
            }

            // Snappy attack (0.74) & crisp decay (0.40) for noticeably faster refresh feel
            const prevH = this.spectrumHeights[i];
            const lerp = targetH > prevH ? 0.74 : 0.4;
            const barH = prevH + (targetH - prevH) * lerp;
            this.spectrumHeights[i] = barH;

            // Peak-hold cap tracks transients and glides gently downward
            if (barH >= this.spectrumPeaks[i]) {
                this.spectrumPeaks[i] = barH;
            } else {
                this.spectrumPeaks[i] = Math.max(barH, this.spectrumPeaks[i] - 1.35);
            }

            if (barH < 1.5) {
                continue;
            }
            const x = marginX + i * slotW + (slotW - barW) * 0.5;
            const isGoldAccent = i % 4 === 0 || barH > 58;
            const color = isGoldAccent ? CYBER_THEME.kiaiGold : CYBER_THEME.kiaiCyan;
            const alpha = (0.2 + beatPulse * 0.24) * Math.min(1, activeEnergy);

            this.spectrumGraphics.roundRect(x, baseY - barH, barW, barH, 2).fill({ color, alpha });
            this.spectrumGraphics.rect(x, baseY - barH, barW, 2).fill({ color: 0xffffff, alpha: alpha * 1.45 });

            const peakY = baseY - this.spectrumPeaks[i] - 3;
            if (this.spectrumPeaks[i] - barH > 2.5) {
                this.spectrumGraphics.rect(x, peakY, barW, 2).fill({
                    color: isGoldAccent ? 0xfff3c4 : 0xd8f9ff,
                    alpha: Math.min(0.85, alpha * 1.55)
                });
            }
        }

        // Launch an immediate opening salvo of high-speed light streaks along parallel rails
        this.spawnParallelRailStreaks(w, 8, true);
    }

    private drawShockwaves() {
        this.shockwaveGraphics.clear();
        for (let i = this.shockwaves.length - 1; i >= 0; i--) {
            const sw = this.shockwaves[i];
            sw.radius += (sw.maxRadius - sw.radius) * 0.15 + 1.4;
            sw.alpha *= 0.89;
            if (sw.alpha < 0.02 || sw.radius >= sw.maxRadius) {
                this.shockwaves.splice(i, 1);
                continue;
            }
            this.shockwaveGraphics.circle(sw.x, sw.y, sw.radius);
            this.shockwaveGraphics.stroke({ width: sw.lineWidth, color: sw.color, alpha: sw.alpha });
        }
    }

    private drawSparks() {
        this.sparkGraphics.clear();
        for (let i = this.sparks.length - 1; i >= 0; i--) {
            const p = this.sparks[i];
            p.x += p.vx;
            p.y += p.vy;
            p.vx *= 0.93;
            p.vy *= 0.93;
            p.life--;
            if (p.life <= 0) {
                this.sparks.splice(i, 1);
                continue;
            }
            const ratio = p.life / p.maxLife;
            const r = p.size * (0.4 + 0.6 * ratio);
            this.sparkGraphics
                .poly([p.x, p.y - r, p.x + r, p.y, p.x, p.y + r, p.x - r, p.y])
                .fill({ color: p.color, alpha: ratio * 0.9 });
        }
    }

    private drawKiaiBadge(w: number, beatPulse: number) {
        if (this.intensity <= 0.05) {
            this.badgeBg.visible = false;
            this.badgeText.visible = false;
            return;
        }
        const cx = w * 0.5;
        const cy = 68;
        const pillW = 148;
        const pillH = 24;
        this.badgeBg.clear();
        this.badgeBg.roundRect(cx - pillW * 0.5, cy - pillH * 0.5, pillW, pillH, 12);
        this.badgeBg.fill({ color: CYBER_THEME.panelBg, alpha: 0.78 * this.intensity });
        this.badgeBg.stroke({
            width: 1.5,
            color: CYBER_THEME.kiaiGold,
            alpha: (0.65 + beatPulse * 0.35) * this.intensity
        });
        this.badgeBg.visible = true;
        this.badgeText.x = cx;
        this.badgeText.y = cy;
        this.badgeText.alpha = (0.85 + beatPulse * 0.15) * this.intensity;
        this.badgeText.scale.set(1 + beatPulse * 0.05);
        this.badgeText.visible = true;
    }
}
