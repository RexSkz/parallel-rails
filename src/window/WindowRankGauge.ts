/**
 * Top horizontal rank progress gauge with flying hit orbs (Cyber Transit)
 */

import { Graphics, Text } from 'pixi.js';
import G from '../Global';
import { CYBER_THEME } from '../Theme';
import WindowBase from './WindowBase';

type RankTier = {
    label: string;
    threshold: number;
    color: number;
    textColor: string;
};

const RANK_TIERS: RankTier[] = [
    { label: 'C', threshold: 0, color: 0x64748b, textColor: '#94a3b8' },
    { label: 'B', threshold: 0.5, color: 0xfb923c, textColor: '#fdba74' },
    { label: 'A', threshold: 0.7, color: 0x34d399, textColor: '#4ade80' },
    { label: 'S', threshold: 0.85, color: 0x38e8ff, textColor: '#67e8f9' },
    { label: 'SS', threshold: 0.95, color: 0xfde047, textColor: '#fde047' }
];

type FlyingOrb = {
    startX: number;
    startY: number;
    ctrlX: number;
    ctrlY: number;
    progress: number;
    duration: number;
    color: number;
    contribution: number;
};

type ImpactFlash = {
    x: number;
    y: number;
    radius: number;
    alpha: number;
    color: number;
};

function getTierForProgress(progress: number): RankTier {
    let active = RANK_TIERS[0];
    for (const tier of RANK_TIERS) {
        if (progress >= tier.threshold) {
            active = tier;
        }
    }
    return active;
}

export default class WindowRankGauge extends WindowBase {
    private totalObjects: number;
    private targetProgress: number;
    private displayProgress: number;
    private lastTierLabel: string;
    private tierPulse: number;

    private barGraphics: Graphics;
    private orbGraphics: Graphics;
    private thresholdLabels: Array<{ tier: RankTier; text: Text }>;
    private currentRankText: Text;

    private orbs: FlyingOrb[];
    private flashes: ImpactFlash[];

    constructor(totalObjects: number) {
        super();
        this.stage.label = 'WINDOW_RANK_GAUGE';
        this.totalObjects = Math.max(1, totalObjects);
        this.targetProgress = 0;
        this.displayProgress = 0;
        this.lastTierLabel = 'C';
        this.tierPulse = 0;
        this.orbs = [];
        this.flashes = [];

        this.barGraphics = new Graphics();
        this.barGraphics.label = 'RANK_GAUGE_BAR';
        this.orbGraphics = new Graphics();
        this.orbGraphics.label = 'RANK_GAUGE_ORBS';
        this.stage.addChild(this.barGraphics);
        this.stage.addChild(this.orbGraphics);

        this.currentRankText = new Text({
            text: 'C',
            style: {
                fontFamily: CYBER_THEME.fontMono,
                fontSize: 13,
                fontWeight: '800',
                fill: RANK_TIERS[0].textColor
            }
        });
        this.currentRankText.anchor.set(1, 0.5);
        this.stage.addChild(this.currentRankText);

        this.thresholdLabels = [];
        for (const tier of RANK_TIERS) {
            if (tier.threshold <= 0) {
                continue;
            }
            const text = new Text({
                text: tier.label,
                style: {
                    fontFamily: CYBER_THEME.fontMono,
                    fontSize: 10,
                    fontWeight: '700',
                    fill: CYBER_THEME.textMuted
                }
            });
            text.anchor.set(0.5, 0);
            this.stage.addChild(text);
            this.thresholdLabels.push({ tier, text });
        }

        this.repaint();
    }

    private getGeometry() {
        const w = G.viewport.width;
        const barW = Math.max(240, Math.min(440, w * 0.36));
        const barH = 10;
        const x = Math.round((w - barW) * 0.5);
        const y = 24;
        return { x, y, barW, barH };
    }

    /**
     * Launches a glowing orb from the hit position that shrinks as it arcs into the gauge tip.
     * `weight` is 1 for normal/bonus notes, 0.5 for slider head + 0.5 for slider tail.
     */
    launchHitOrb(startX: number, startY: number, color: number, weight = 1) {
        const { x, y, barW, barH } = this.getGeometry();
        const tipX = x + barW * Math.min(1, this.targetProgress);
        const tipY = y + barH * 0.5;
        const contribution = weight / this.totalObjects;
        this.orbs.push({
            startX,
            startY,
            ctrlX: startX + (tipX - startX) * 0.32 + (Math.random() - 0.5) * 40,
            ctrlY: Math.min(startY, tipY) - 60 - Math.random() * 45,
            progress: 0,
            duration: 20,
            color,
            contribution
        });
    }

    update() {
        const { x, y, barW, barH } = this.getGeometry();
        const tipY = y + barH * 0.5;

        this.orbGraphics.clear();
        for (let i = this.orbs.length - 1; i >= 0; i--) {
            const orb = this.orbs[i];
            orb.progress += 1 / orb.duration;
            const tipX = x + barW * Math.min(1, this.displayProgress);

            if (orb.progress >= 1) {
                this.targetProgress = Math.min(1, this.targetProgress + orb.contribution);
                this.flashes.push({
                    x: tipX,
                    y: tipY,
                    radius: 6,
                    alpha: 0.92,
                    color: orb.color
                });
                this.orbs.splice(i, 1);
                continue;
            }

            const t = orb.progress;
            const eased = 1 - Math.pow(1 - t, 2.2);
            const inv = 1 - eased;
            const px = inv * inv * orb.startX + 2 * inv * eased * orb.ctrlX + eased * eased * tipX;
            const py = inv * inv * orb.startY + 2 * inv * eased * orb.ctrlY + eased * eased * tipY;
            const radius = 14 * (1 - eased * 0.72); // shrinks smoothly as it flies to the gauge

            // Subtle trailing tail
            const prevEased = Math.max(0, eased - 0.12);
            const pInv = 1 - prevEased;
            const tx = pInv * pInv * orb.startX + 2 * pInv * prevEased * orb.ctrlX + prevEased * prevEased * tipX;
            const ty = pInv * pInv * orb.startY + 2 * pInv * prevEased * orb.ctrlY + prevEased * prevEased * tipY;
            this.orbGraphics.moveTo(tx, ty).lineTo(px, py);
            this.orbGraphics.stroke({ width: Math.max(2, radius * 0.8), color: orb.color, alpha: 0.35 });

            this.orbGraphics.circle(px, py, radius + 4).fill({ color: orb.color, alpha: 0.25 });
            this.orbGraphics.circle(px, py, radius).fill({ color: orb.color, alpha: 0.92 });
            this.orbGraphics.circle(px, py, radius * 0.45).fill({ color: 0xffffff, alpha: 0.95 });
        }

        for (let i = this.flashes.length - 1; i >= 0; i--) {
            const f = this.flashes[i];
            f.radius += 1.6;
            f.alpha *= 0.82;
            if (f.alpha < 0.03) {
                this.flashes.splice(i, 1);
                continue;
            }
            this.orbGraphics.circle(f.x, f.y, f.radius).stroke({ width: 2, color: f.color, alpha: f.alpha });
        }

        this.displayProgress += (this.targetProgress - this.displayProgress) * 0.24;
        if (Math.abs(this.targetProgress - this.displayProgress) < 0.0005) {
            this.displayProgress = this.targetProgress;
        }

        const tier = getTierForProgress(this.displayProgress);
        if (tier.label !== this.lastTierLabel) {
            this.lastTierLabel = tier.label;
            this.tierPulse = 1;
        }
        this.tierPulse *= 0.88;
        if (this.tierPulse < 0.01) {
            this.tierPulse = 0;
        }

        this.repaint();
    }

    repaint() {
        const { x, y, barW, barH } = this.getGeometry();
        const tier = getTierForProgress(this.displayProgress);
        const fillW = barW * Math.min(1, Math.max(0, this.displayProgress));

        this.barGraphics.clear();
        // Outer glass container
        this.barGraphics.roundRect(x - 36, y - 8, barW + 46, barH + 30, 10);
        this.barGraphics.fill({ color: CYBER_THEME.panelBg, alpha: 0.7 });
        this.barGraphics.stroke({
            width: 1 + this.tierPulse,
            color: this.tierPulse > 0.1 ? tier.color : CYBER_THEME.panelBorderMuted,
            alpha: 0.55 + this.tierPulse * 0.45
        });

        // Empty track
        this.barGraphics.roundRect(x, y, barW, barH, 5).fill({ color: 0xffffff, alpha: 0.12 });

        // Filled progress bar (shifts color smoothly per rank threshold!)
        if (fillW > 1) {
            this.barGraphics.roundRect(x, y - 2, fillW, barH + 4, 6).fill({
                color: tier.color,
                alpha: 0.24 + this.tierPulse * 0.2
            });
            this.barGraphics.roundRect(x, y, fillW, barH, 5).fill({
                color: tier.color,
                alpha: 0.92
            });
            this.barGraphics.circle(x + fillW, y + barH * 0.5, 4.5).fill({ color: 0xffffff, alpha: 0.96 });
        }

        // Threshold tick notches & labels below the bar
        for (const item of this.thresholdLabels) {
            const tx = x + barW * item.tier.threshold;
            const reached = this.displayProgress >= item.tier.threshold;
            this.barGraphics.moveTo(tx, y).lineTo(tx, y + barH + 4);
            this.barGraphics.stroke({
                width: 1.2,
                color: reached ? item.tier.color : 0xffffff,
                alpha: reached ? 0.95 : 0.35
            });
            item.text.x = tx;
            item.text.y = y + barH + 5;
            item.text.style.fill = reached ? item.tier.textColor : CYBER_THEME.textMuted;
            item.text.alpha = reached ? 1 : 0.65;
        }

        // Current rank badge on the left of the bar
        this.currentRankText.text = tier.label;
        this.currentRankText.style.fill = tier.textColor;
        this.currentRankText.x = x - 10;
        this.currentRankText.y = y + barH * 0.5 + 1;
        this.currentRankText.scale.set(1 + this.tierPulse * 0.25);
    }
}
