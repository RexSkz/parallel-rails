/**
 * Timing window in editor
 * @author Rex Zeng
 */

import type { TextStyleAlign } from 'pixi.js';
import G from '../Global';
import WindowBase from './WindowBase';

const {
    DEFAULT_FONT_SIZE,
    HELP_WINDOW_PADDING
} = G.constant;

export default class WindowHelp extends WindowBase {
    constructor(helpTexts: string[], align: TextStyleAlign = 'left', onClose?: () => void) {
        super();
        const lines = onClose ? [...helpTexts, '', 'Click or tap here (or press H) to close.'] : helpTexts;
        const height = lines.length * (DEFAULT_FONT_SIZE + 4) + HELP_WINDOW_PADDING * 2;
        // shadow
        const backdrop = G.graphics.createRect({
            background: 0x000000,
            width: 9999,
            height,
            opacity: 0.72
        });
        this.stage.addChild(backdrop);
        // help text
        this.stage.addChild(G.graphics.createText(lines.join('\n'), { align }, () => ({
            positionX: 'center',
            y: HELP_WINDOW_PADDING
        })));
        G.graphics.setPosition(this.stage, { x: 0, positionY: 'center' });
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
