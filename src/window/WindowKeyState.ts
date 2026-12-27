import { Graphics } from 'pixi.js';
import G from '../Global';
import { CYBER_THEME } from '../Theme';
import WindowBase from './WindowBase';

const KEY_NAMES: Record<number, string> = {
    16: 'SHIFT',
    17: 'CTRL',
    18: 'ALT',
    32: 'SPACE',
    37: 'LEFT',
    38: 'UP',
    39: 'RIGHT',
    40: 'DOWN',
    68: 'D',
    70: 'F',
    72: 'H',
    74: 'J',
    75: 'K',
    90: 'Z'
};

export default class WindowKeyState extends WindowBase {
    title!: ReturnType<typeof G.graphics.createText>;
    content!: ReturnType<typeof G.graphics.createText>;

    constructor() {
        super();
        // Compact single-row pill sitting cleanly in the top header strip (y = 9..43),
        // completely above the mini hit-object overview lane (y = 68) and beat ruler (y = 80..100).
        const pillW = 280;
        const pillH = 34;
        const card = new Graphics();
        card.label = 'KEY_STATE_CARD';
        card.roundRect(0, 0, pillW, pillH, 9);
        card.fill({ color: CYBER_THEME.panelBg, alpha: 0.78 });
        card.stroke({ width: 1, color: CYBER_THEME.panelBorder, alpha: 0.4 });
        card.moveTo(106, 8).lineTo(106, pillH - 8);
        card.stroke({ width: 1, color: CYBER_THEME.panelBorderMuted, alpha: 0.7 });
        this.stage.addChild(card);

        this.title = G.graphics.createText('ACTIVE KEYS', {
            fontFamily: CYBER_THEME.fontMono,
            fontSize: 10.5,
            fontWeight: '700',
            letterSpacing: 1.3,
            fill: CYBER_THEME.textCyan
        }, { x: 12, y: 11 });
        this.content = G.graphics.createText('—', {
            fontFamily: CYBER_THEME.fontMono,
            fontSize: 12.5,
            fill: CYBER_THEME.textPrimary
        }, { x: 118, y: 10 });
        this.stage.addChild(this.title);
        this.stage.addChild(this.content);
        G.graphics.setPosition(this.stage, (w: number) => ({ x: w - pillW - 16, y: 9 }));
    }

    update() {
        const keys = G.input.getRepeatedKeys();
        this.content.text = keys.length
            ? keys.map((code: number) => KEY_NAMES[code] || String.fromCharCode(code)).join(' · ')
            : '—';
    }
}
