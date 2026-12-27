/**
 * Timing progress bar window (Cyber Transit sleek glowing timeline)
 */

import { Graphics, Text } from 'pixi.js';
import G from '../Global';
import { formatTime } from '../Functions';
import { CYBER_THEME } from '../Theme';
import WindowBase from './WindowBase';

const {
    TIMING_WINDOW_WIDTH_PERCENT,
    TIMING_WINDOW_HEIGHT,
    TIMING_NUMBER_FONT_SIZE
} = G.constant;

export default class WindowTiming extends WindowBase {
    currentTime: number;
    duration: number;
    barGraphics: Graphics;
    timingTextSprite: Text;

    constructor(currentTime = 0, duration = 1) {
        super();
        this.currentTime = currentTime;
        this.duration = Math.max(duration, 0.001);

        this.barGraphics = new Graphics();
        this.barGraphics.label = 'CYBER_TIMING_BAR';
        this.stage.addChild(this.barGraphics);

        this.timingTextSprite = G.graphics.createText(
            `${formatTime(this.currentTime)} / ${formatTime(this.duration)}`,
            {
                fontFamily: CYBER_THEME.fontMono,
                fontSize: TIMING_NUMBER_FONT_SIZE,
                fill: CYBER_THEME.textSecondary
            },
            (w: number, h: number, self: any) => ({
                x: w * (1 - TIMING_WINDOW_WIDTH_PERCENT) * 0.5 + w * TIMING_WINDOW_WIDTH_PERCENT - self.width,
                y: h - TIMING_WINDOW_HEIGHT - 16
            })
        );
        this.stage.addChild(this.timingTextSprite);
        this.repaintBar(false);
    }

    update(currentTime: number, isKiai = false) {
        this.currentTime = Math.max(0, Math.min(currentTime, this.duration));
        this.timingTextSprite.text = `${formatTime(this.currentTime)} / ${formatTime(this.duration)}`;
        const w = window.innerWidth;
        const h = window.innerHeight;
        const marginX = w * (1 - TIMING_WINDOW_WIDTH_PERCENT) * 0.5;
        const trackW = w * TIMING_WINDOW_WIDTH_PERCENT;
        this.timingTextSprite.x = marginX + trackW - this.timingTextSprite.width;
        this.timingTextSprite.y = h - TIMING_WINDOW_HEIGHT - 16;
        this.repaintBar(isKiai);
    }

    private repaintBar(isKiai: boolean) {
        const w = window.innerWidth;
        const h = window.innerHeight;
        const marginX = w * (1 - TIMING_WINDOW_WIDTH_PERCENT) * 0.5;
        const trackW = w * TIMING_WINDOW_WIDTH_PERCENT;
        const trackY = h - TIMING_WINDOW_HEIGHT + 4;
        const progress = Math.max(0, Math.min(1, this.currentTime / this.duration));
        const fillW = trackW * progress;
        const accentColor = isKiai ? CYBER_THEME.kiaiGold : CYBER_THEME.railCyan;

        this.barGraphics.clear();
        // Frosted track backdrop
        this.barGraphics.roundRect(marginX - 4, trackY - 6, trackW + 8, 12, 6).fill({
            color: CYBER_THEME.panelBg,
            alpha: 0.65
        });
        // Base rail track
        this.barGraphics.roundRect(marginX, trackY - 2, trackW, 4, 2).fill({
            color: 0xffffff,
            alpha: 0.16
        });
        // Glowing progress fill
        if (fillW > 1) {
            this.barGraphics.roundRect(marginX, trackY - 4, fillW, 8, 4).fill({
                color: accentColor,
                alpha: 0.25
            });
            this.barGraphics.roundRect(marginX, trackY - 2, fillW, 4, 2).fill({
                color: accentColor,
                alpha: 0.95
            });
        }
        // Playhead orb
        const headX = marginX + fillW;
        this.barGraphics.circle(headX, trackY, 7).fill({ color: accentColor, alpha: 0.35 });
        this.barGraphics.circle(headX, trackY, 4).fill({ color: 0xffffff, alpha: 1 });
    }
}
