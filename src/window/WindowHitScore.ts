/**
 * Hit score window (Cyber Transit glowing judgement popups)
 */

import G from '../Global';
import { CYBER_THEME } from '../Theme';
import type { ScoreTextSprite } from '../types';
import WindowBase from './WindowBase';

export default class WindowHitScore extends WindowBase {
    sprites: ScoreTextSprite[];
    numberToText: Record<string, string>;
    numberToColor: Record<string, string>;

    constructor() {
        super();
        this.sprites = [];
        this.numberToText = {
            '-2': 'MISS',
            '-1': 'MISS',
            '0': 'MISS',
            '50': 'NORMAL',
            '100': 'GOOD',
            '200': 'GREAT',
            '300': 'PERFECT',
            '300g': 'PERFECT+',
            bonus: 'BONUS!'
        };
        this.numberToColor = {
            '-2': '#f87171',
            '-1': '#f87171',
            '0': '#f87171',
            '50': '#94a3b8',
            '100': '#38bdf8',
            '200': '#34d399',
            '300': '#67e8f9',
            '300g': '#fde047',
            bonus: '#fde047'
        };
    }

    objectHit(hitJudgement: number, textKey?: string) {
        const key = textKey || String(hitJudgement);
        const hitText = this.numberToText[key] || this.numberToText[String(hitJudgement)] || '';
        const fill = this.numberToColor[key] || this.numberToColor[String(hitJudgement)] || CYBER_THEME.textPrimary;
        const sprite = G.graphics.createText(hitText, {
            fontFamily: CYBER_THEME.fontSans,
            fontSize: key === '300g' || key === '300' || key === 'bonus' ? 26 : 22,
            fontWeight: '800',
            letterSpacing: 2,
            fill
        }, (_w: number, h: number, self: any) => ({
            x: G.constant.JUDGEMENT_LINE_LEFT - self.width * 0.5,
            y: h * 0.5 - 64
        })) as ScoreTextSprite;
        sprite.expireFrames = G.constant.SCORE_SPRITE_EXPIRE_FRAMES + 4;
        this.sprites.push(sprite);
        this.stage.addChild(sprite);
    }

    update() {
        for (let i = this.sprites.length - 1; i >= 0; i--) {
            const sprite = this.sprites[i];
            --sprite.expireFrames;
            if (sprite.expireFrames > 0) {
                sprite.y -= 1.3;
                sprite.alpha = Math.min(1, sprite.expireFrames / (G.constant.SCORE_SPRITE_EXPIRE_FRAMES * 0.75));
            } else {
                this.stage.removeChild(sprite);
                sprite.destroy();
                this.sprites.splice(i, 1);
            }
        }
    }
}
