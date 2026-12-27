/**
 * Cyber Transit beat-synced Kiai Time & hit feedback VFX layer
 */

import { Graphics, Text } from 'pixi.js';
import G from '../Global';
import { CYBER_THEME } from '../Theme';
import type { TimingPoint } from '../types';
import WindowBase from './WindowBase';
import { findTimingPointIndex } from './WindowHitObjectLayout';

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

const SPECTRUM_BAR_COUNT = 40;

export default class WindowKiaiVfx extends WindowBase {
    private auraGraphics: Graphics;
    private streaksGraphics: Graphics;
    private spectrumGraphics: Graphics;
    private shockwaveGraphics: Graphics;
    private sparkGraphics: Graphics;
    private badgeBg: Graphics;
    private badgeText: Text;

    private intensity: number;
    private lastBeatNumber: number;
    private hitEnergy: number;
    private shockwaves: Shockwave[];
    private streaks: RailStreak[];
    private sparks: SparkParticle[];
    private spectrumHeights: number[];
    private state: KiaiVisualState;

    constructor() {
        super();
        this.stage.label = 'WINDOW_KIAI_VFX';

        this.auraGraphics = new Graphics();
        this.auraGraphics.label = 'KIAI_AURA';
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
        this.stage.addChild(this.streaksGraphics);
        this.stage.addChild(this.spectrumGraphics);
        this.stage.addChild(this.shockwaveGraphics);
        this.stage.addChild(this.sparkGraphics);
        this.stage.addChild(this.badgeBg);
        this.stage.addChild(this.badgeText);

        this.intensity = 0;
        this.lastBeatNumber = Number.MIN_SAFE_INTEGER;
        this.hitEnergy = 0;
        this.shockwaves = [];
        this.streaks = [];
        this.sparks = [];
        this.spectrumHeights = Array.from({ length: SPECTRUM_BAR_COUNT }, () => 0);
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

    update(time1000: number, timingPoints: TimingPoint[], activeRailY: number) {
        const w = window.innerWidth;
        const h = window.innerHeight;

        const tp = timingPoints.length
            ? (timingPoints[findTimingPointIndex(timingPoints, time1000)] || timingPoints[0])
            : null;
        const isKiai = Boolean(tp?.kiai);
        const targetIntensity = isKiai ? 1 : 0;
        this.intensity += (targetIntensity - this.intensity) * (isKiai ? 0.1 : 0.06);
        if (Math.abs(targetIntensity - this.intensity) < 0.002) {
            this.intensity = targetIntensity;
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

            if (isKiai && beatNumber !== this.lastBeatNumber && time1000 >= 0) {
                this.onKiaiBeat(w, activeRailY, beatInMeasure === 0);
            }
            this.lastBeatNumber = beatNumber;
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
        this.drawRailStreaks(w, activeRailY);
        this.drawSpectrum(w, h, time1000, beatPulse);
        this.drawShockwaves();
        this.drawSparks();
        this.drawKiaiBadge(w, beatPulse);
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

        // Traveling high-speed light streaks along parallel rails
        const streakCount = isDownbeat ? 4 : 2;
        for (let i = 0; i < streakCount; i++) {
            const railOffset = Math.floor(Math.random() * 5) - 2; // -2..+2
            const fromLeft = i % 2 === 0;
            this.streaks.push({
                x: fromLeft ? -120 : w + 120,
                railOffset,
                speed: 18 + Math.random() * 14,
                length: 90 + Math.random() * 130,
                alpha: (railOffset === 0 ? 0.52 : 0.32) * (isDownbeat ? 1.2 : 0.9),
                color: isDownbeat && i === 0 ? CYBER_THEME.kiaiGold : CYBER_THEME.railCyan,
                direction: fromLeft ? 1 : -1
            });
        }
    }

    private drawEdgeAura(w: number, h: number, beatPulse: number, downbeatPulse: number) {
        this.auraGraphics.clear();
        if (this.intensity <= 0.01) {
            return;
        }
        const k = this.intensity;
        const bandHeight = 72 + beatPulse * 38;
        const layers = 6;
        for (let i = 0; i < layers; i++) {
            const t = i / layers;
            const sliceH = bandHeight / layers;
            const fade = Math.pow(1 - t, 1.8);
            const alpha = (0.11 + beatPulse * 0.14 + downbeatPulse * 0.08) * fade * k;
            const color = i < 2 && downbeatPulse > 0.25 ? CYBER_THEME.kiaiGold : CYBER_THEME.kiaiCyan;
            // Top edge glow
            this.auraGraphics.rect(0, i * sliceH, w, sliceH + 1).fill({ color, alpha });
            // Bottom edge glow
            this.auraGraphics.rect(0, h - (i + 1) * sliceH, w, sliceH + 1).fill({ color, alpha: alpha * 1.1 });
        }

        // Crisp neon top/bottom trim line
        const trimAlpha = (0.35 + beatPulse * 0.45) * k;
        this.auraGraphics.rect(0, 0, w, 2).fill({ color: CYBER_THEME.kiaiCyan, alpha: trimAlpha });
        this.auraGraphics.rect(0, h - 2, w, 2).fill({ color: CYBER_THEME.kiaiGold, alpha: trimAlpha });
    }

    private drawRailStreaks(w: number, activeRailY: number) {
        this.streaksGraphics.clear();
        for (let i = this.streaks.length - 1; i >= 0; i--) {
            const s = this.streaks[i];
            s.x += s.speed * s.direction;
            s.alpha *= 0.965;
            if (s.alpha < 0.02 || s.x < -s.length - 200 || s.x > w + s.length + 200) {
                this.streaks.splice(i, 1);
                continue;
            }
            const y = activeRailY + s.railOffset * RAIL_MARGIN;
            const x0 = s.direction > 0 ? s.x - s.length : s.x;
            const alpha = s.alpha * Math.max(this.intensity, 0.2);
            this.streaksGraphics.roundRect(x0, y - 2, s.length, 4, 2).fill({ color: s.color, alpha: alpha * 0.45 });
            this.streaksGraphics.roundRect(x0 + s.length * 0.2, y - 1, s.length * 0.6, 2, 1).fill({ color: 0xffffff, alpha: alpha * 0.85 });
        }
    }

    private drawSpectrum(w: number, h: number, time1000: number, beatPulse: number) {
        this.spectrumGraphics.clear();
        const activeEnergy = this.intensity * 0.85 + this.hitEnergy * 0.25;
        if (activeEnergy <= 0.02) {
            return;
        }
        const marginX = w * 0.05;
        const totalWidth = w - marginX * 2;
        const slotW = totalWidth / SPECTRUM_BAR_COUNT;
        const barW = Math.max(3, slotW * 0.56);
        const baseY = h - TIMING_WINDOW_HEIGHT - 16;
        const t = time1000 * 0.004;

        for (let i = 0; i < SPECTRUM_BAR_COUNT; i++) {
            const norm = i / (SPECTRUM_BAR_COUNT - 1);
            const centerWeight = 1 - Math.abs(norm - 0.5) * 1.15;
            const wave = 0.5 + 0.5 * Math.sin(t + i * 0.65) * Math.cos(t * 0.6 - i * 0.35);
            const targetH = (8 + (28 * wave + 34 * beatPulse) * Math.max(0.25, centerWeight)) * activeEnergy;
            this.spectrumHeights[i] += (targetH - this.spectrumHeights[i]) * 0.28;

            const barH = this.spectrumHeights[i];
            if (barH < 1.5) {
                continue;
            }
            const x = marginX + i * slotW + (slotW - barW) * 0.5;
            const color = i % 5 === 0 ? CYBER_THEME.kiaiGold : CYBER_THEME.kiaiCyan;
            const alpha = (0.18 + beatPulse * 0.22) * Math.min(1, activeEnergy);
            this.spectrumGraphics.roundRect(x, baseY - barH, barW, barH, 2).fill({ color, alpha });
            this.spectrumGraphics.rect(x, baseY - barH, barW, 2).fill({ color: 0xffffff, alpha: alpha * 1.35 });
        }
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
        const cy = 28;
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
