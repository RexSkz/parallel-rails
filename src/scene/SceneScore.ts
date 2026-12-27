/**
 * Result scene (Cyber Transit)
 * @author Rex Zeng
 */

import { Container, Graphics } from 'pixi.js';
import G from '../Global';
import { CYBER_THEME } from '../Theme';
import SceneBase from './SceneBase';
import SceneMusicSelect from './SceneMusicSelect';
import type { MusicMeta, SceneDebugSnapshot } from '../types';

function getRank(score: number, totalObjects: number, hitResults: Record<string, number>) {
    if (totalObjects <= 0) {
        return 'N/A';
    }
    const perfect = (hitResults['300g'] || 0) + (hitResults['300'] || 0);
    const accuracy = score <= 0 ? 0 : perfect / totalObjects;
    if (accuracy >= 0.95) return 'SS';
    if (accuracy >= 0.85) return 'S';
    if (accuracy >= 0.7) return 'A';
    if (accuracy >= 0.5) return 'B';
    return 'C';
}

const RANK_COLORS: Record<string, string> = {
    SS: '#fde047',
    S: '#67e8f9',
    A: '#4ade80',
    B: '#fb923c',
    C: '#f87171',
    'N/A': '#94a3b8'
};

export default class SceneScore extends SceneBase {
    static readonly sceneName = 'SceneScore';
    bgUrl: string;
    music: MusicMeta;
    scorePoints: Record<number, number>;
    hitResults: Record<string, number>;
    score: number;
    combo: number;
    totalObjects: number;
    dimOverlay!: Graphics;
    unsubscribeBrightness: (() => void) | null;

    constructor(bgUrl: string, music: MusicMeta, scorePoints: Record<number, number>, hitResults: Record<string, number>, score: number, combo: number, totalObjects: number) {
        super();
        this.bgUrl = bgUrl;
        this.music = music;
        this.scorePoints = scorePoints;
        this.hitResults = hitResults;
        this.score = score;
        this.combo = combo;
        this.totalObjects = totalObjects;
        this.unsubscribeBrightness = null;
    }

    async onInitialize() {
        const rank = getRank(this.score, this.totalObjects, this.hitResults);
        const totalHits = Object.values(this.hitResults).reduce((sum, value) => sum + value, 0);
        const accuracyBase = this.totalObjects > 0 ? Math.min(100, totalHits <= 0 ? 0 : (
            ((this.hitResults['50'] || 0) * 50
            + (this.hitResults['100'] || 0) * 100
            + (this.hitResults['200'] || 0) * 200
            + ((this.hitResults['300'] || 0) + (this.hitResults['300g'] || 0)) * 300)
            / (this.totalObjects * 300) * 100
        )) : 0;

        this.stage.addChild(G.graphics.createImage(this.bgUrl, (_w: number, _h: number, _self: any) => ({
            position: 'center',
            size: 'cover'
        })));
        this.dimOverlay = G.graphics.createRect({
            top: 0,
            left: 0,
            width: 9999,
            height: 9999,
            background: CYBER_THEME.bgDeep,
            opacity: G.settings.getBgDimAlpha()
        });
        this.stage.addChild(this.dimOverlay);
        this.unsubscribeBrightness = G.settings.onBrightnessChange((_b, dimAlpha) => {
            this.dimOverlay.alpha = dimAlpha;
        });

        const cardW = 860;
        const cardH = 540;
        const card = new Container();
        card.label = 'SCORE_RESULT_CARD';

        const bg = new Graphics();
        bg.roundRect(0, 0, cardW, cardH, 16);
        bg.fill({ color: CYBER_THEME.panelBg, alpha: 0.86 });
        bg.stroke({ width: 1.5, color: CYBER_THEME.panelBorder, alpha: 0.55 });
        bg.roundRect(28, 0, cardW - 56, 2.5, 2).fill({ color: CYBER_THEME.railCyan, alpha: 0.92 });
        card.addChild(bg);

        card.addChild(G.graphics.createText('SESSION COMPLETE // TRANSIT RESULT', {
            fontFamily: CYBER_THEME.fontMono,
            fontSize: 11.5,
            fontWeight: '700',
            letterSpacing: 2,
            fill: CYBER_THEME.textCyan
        }, { x: 36, y: 26 }));

        card.addChild(G.graphics.createText(`${this.music.artist} - ${this.music.name}`, {
            fontFamily: CYBER_THEME.fontSans,
            fontSize: 28,
            fontWeight: '700',
            fill: CYBER_THEME.textPrimary
        }, { x: 36, y: 50 }));

        // Rank badge
        const rankText = G.graphics.createText(rank, {
            fontFamily: CYBER_THEME.fontSans,
            fontSize: 132,
            fontWeight: '800',
            fill: RANK_COLORS[rank] || CYBER_THEME.textCyan
        }, { x: 0, y: 20 });
        rankText.x = cardW - 44 - rankText.width;
        card.addChild(rankText);

        // Stat tiles on left
        const statTiles: Array<[string, string, string]> = [
            ['FINAL SCORE', this.score.toString().padStart(7, '0'), CYBER_THEME.textPrimary],
            ['MAX COMBO', `${this.combo}x`, CYBER_THEME.textGold],
            ['ACCURACY', `${accuracyBase.toFixed(2)}%`, CYBER_THEME.textEmerald]
        ];
        statTiles.forEach(([label, value, color], idx) => {
            const tileY = 128 + idx * 102;
            const tile = new Graphics();
            tile.roundRect(36, tileY, 370, 84, 10);
            tile.fill({ color: CYBER_THEME.panelBgAlt, alpha: 0.85 });
            tile.stroke({ width: 1, color: CYBER_THEME.panelBorderMuted, alpha: 0.85 });
            card.addChild(tile);

            card.addChild(G.graphics.createText(label, {
                fontFamily: CYBER_THEME.fontMono,
                fontSize: 11,
                letterSpacing: 1.5,
                fill: CYBER_THEME.textMuted
            }, { x: 54, y: tileY + 14 }));

            card.addChild(G.graphics.createText(value, {
                fontFamily: CYBER_THEME.fontMono,
                fontSize: 30,
                fontWeight: '700',
                fill: color
            }, { x: 54, y: tileY + 34 }));
        });

        // Judgement breakdown on right
        const buckets: Array<[string, number, string, number]> = [
            ['PERFECT+', this.hitResults['300g'] || 0, '#fde047', 0xfde047],
            ['PERFECT', this.hitResults['300'] || 0, '#67e8f9', 0x67e8f9],
            ['GREAT', this.hitResults['200'] || 0, '#34d399', 0x34d399],
            ['GOOD', this.hitResults['100'] || 0, '#38bdf8', 0x38bdf8],
            ['NORMAL', this.hitResults['50'] || 0, '#94a3b8', 0x94a3b8],
            ['MISS', (this.hitResults['0'] || 0) + (this.hitResults['-1'] || 0) + (this.hitResults['-2'] || 0), '#f87171', 0xf87171]
        ];

        const maxBucket = Math.max(1, ...buckets.map(([, v]) => v));
        buckets.forEach(([label, value, color, hex], index) => {
            const rowY = 188 + index * 46;
            const rowX = 444;
            const barW = 376;

            const bar = new Graphics();
            bar.roundRect(rowX, rowY + 24, barW, 5, 3).fill({ color: 0xffffff, alpha: 0.1 });
            if (value > 0) {
                bar.roundRect(rowX, rowY + 24, Math.max(6, barW * (value / maxBucket)), 5, 3).fill({ color: hex, alpha: 0.88 });
            }
            card.addChild(bar);

            card.addChild(G.graphics.createText(label, {
                fontFamily: CYBER_THEME.fontMono,
                fontSize: 13,
                fontWeight: '700',
                fill: color
            }, { x: rowX, y: rowY }));

            const valText = G.graphics.createText(String(value), {
                fontFamily: CYBER_THEME.fontMono,
                fontSize: 15,
                fontWeight: '700',
                fill: CYBER_THEME.textPrimary
            }, { x: 0, y: rowY - 1 });
            valText.x = rowX + barW - valText.width;
            card.addChild(valText);
        });

        // Clickable return button
        const returnBtn = new Container();
        returnBtn.label = 'BTN_RETURN_SELECT';
        returnBtn.x = 36;
        returnBtn.y = cardH - 68;
        returnBtn.eventMode = 'static';
        returnBtn.cursor = 'pointer';
        const retBg = new Graphics();
        retBg.roundRect(0, 0, cardW - 72, 42, 10);
        retBg.fill({ color: CYBER_THEME.railCyan, alpha: 0.18 });
        retBg.stroke({ width: 1.4, color: CYBER_THEME.railCyan, alpha: 0.85 });
        returnBtn.addChild(retBg);
        const retText = G.graphics.createText('RETURN TO TRANSIT TERMINAL  [ESC / ENTER]', {
            fontFamily: CYBER_THEME.fontMono,
            fontSize: 13,
            fontWeight: '700',
            letterSpacing: 1.2,
            fill: CYBER_THEME.textPrimary
        }, { x: 0, y: 13 });
        retText.x = (cardW - 72 - retText.width) * 0.5;
        returnBtn.addChild(retText);
        returnBtn.on('pointertap', () => this.returnToSelect());
        card.addChild(returnBtn);

        G.graphics.setPosition(card, (w: number, h: number) => ({
            x: 0.5 * (w - cardW),
            y: 0.5 * (h - cardH)
        }));
        this.stage.addChild(card);
    }

    private returnToSelect() {
        if (G.scene !== this) {
            return;
        }
        G.audio.playSE('se/menu-back.mp3');
        G.mode = 'play';
        G.scene = new SceneMusicSelect();
    }

    update() {
        if (G.input.isPressed(G.input.ESC) || G.input.isPressed(G.input.ENTER)) {
            this.returnToSelect();
        }
    }

    onTerminate() {
        this.unsubscribeBrightness?.();
        this.unsubscribeBrightness = null;
    }

    debugSnapshot(): SceneDebugSnapshot {
        return {
            ...super.debugSnapshot(),
            scene: this.getSceneName(),
            summary: this.debugSummary(),
            result: {
                score: this.score,
                combo: this.combo,
                totalObjects: this.totalObjects,
                hitResults: this.hitResults,
                scorePointCount: Object.keys(this.scorePoints).length
            }
        };
    }

    protected debugSummary(): string[] {
        return [
            `score=${this.score}`,
            `combo=${this.combo}`,
            `totalObjects=${this.totalObjects}`,
            `resultBuckets=${Object.keys(this.hitResults).length}`
        ];
    }
}
