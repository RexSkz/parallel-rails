/**
 * Help overlay window (Cyber Transit frosted glass card)
 */

import { Graphics, type TextStyleAlign } from 'pixi.js';
import G from '../Global';
import { CYBER_THEME } from '../Theme';
import WindowBase from './WindowBase';

const {
    DEFAULT_FONT_SIZE,
    HELP_WINDOW_PADDING
} = G.constant;

export default class WindowHelp extends WindowBase {
    constructor(helpTexts: string[], align: TextStyleAlign = 'left', onClose?: () => void) {
        super();
        const lines = onClose ? [...helpTexts, '', 'Click or tap anywhere (or press H) to close.'] : helpTexts;
        const cardH = lines.length * (DEFAULT_FONT_SIZE + 5) + HELP_WINDOW_PADDING * 4;
        const cardW = 740;

        // Fullscreen dark scrim
        const scrim = G.graphics.createRect({
            background: CYBER_THEME.bgDeep,
            width: 9999,
            height: 9999,
            opacity: 0.72
        });
        this.stage.addChild(scrim);

        // Frosted cyber card
        const card = new Graphics();
        card.label = 'HELP_CARD';
        card.roundRect(0, 0, cardW, cardH, 12);
        card.fill({ color: CYBER_THEME.panelBg, alpha: 0.92 });
        card.stroke({ width: 1.5, color: CYBER_THEME.panelBorder, alpha: 0.55 });
        G.graphics.setPosition(card, (w: number, h: number) => ({
            x: 0.5 * (w - cardW),
            y: 0.5 * (h - cardH)
        }));
        this.stage.addChild(card);

        const title = G.graphics.createText('EDITOR SHORTCUTS // CYBER TRANSIT', {
            fontFamily: CYBER_THEME.fontMono,
            fontSize: 13,
            fontWeight: '700',
            letterSpacing: 1.5,
            fill: CYBER_THEME.textCyan
        }, (w: number, h: number) => ({
            x: 0.5 * (w - cardW) + 22,
            y: 0.5 * (h - cardH) + 14
        }));
        this.stage.addChild(title);

        this.stage.addChild(G.graphics.createText(lines.join('\n'), {
            fontFamily: CYBER_THEME.fontMono,
            fontSize: 13.5,
            fill: CYBER_THEME.textPrimary,
            align
        }, (w: number, h: number) => ({
            x: 0.5 * (w - cardW) + 22,
            y: 0.5 * (h - cardH) + 40
        })));

        if (onClose) {
            this.stage.eventMode = 'static';
            this.stage.cursor = 'pointer';
            this.stage.on('pointertap', () => {
                onClose();
            });
        }
        this.stage.visible = false;
    }
}
