/**
 * Settings menu scene (Cyber Transit English UI, BGM muted)
 */

import { Container, Graphics, Text } from 'pixi.js';
import G from '../Global';
import { CYBER_THEME } from '../Theme';
import SceneBase from './SceneBase';
import SceneTitle from './SceneTitle';
import SceneOffsetCalibration from './SceneOffsetCalibration';
import type { SceneDebugSnapshot } from '../types';

type MenuEntry = {
    container: Container;
    bg: Graphics;
    titleText: Text;
    subText: Text;
    arrowText: Text;
    accent: number;
    action: () => void;
};

function formatSignedMs(value: number): string {
    return `${value > 0 ? '+' : ''}${value} ms`;
}

export default class SceneSettings extends SceneBase {
    static readonly sceneName = 'SceneSettings';
    dimOverlay!: Graphics;
    railAmbient!: Graphics;
    ambientPhase: number;
    unsubscribeBrightness: (() => void) | null;
    menuEntries: MenuEntry[];
    selectedIndex: number;

    constructor() {
        super();
        this.ambientPhase = 0;
        this.unsubscribeBrightness = null;
        this.menuEntries = [];
        this.selectedIndex = 0;
        this.loadResource({
            audio: [
                'se/menu-cursor.mp3',
                'se/menu-click.mp3',
                'se/menu-back.mp3'
            ],
            graphics: [
                'graphics/title-bg.jpg'
            ]
        });
    }

    onInitialize() {
        // Keep BGM muted across Settings & Offset Calibration
        G.audio.pauseBGM();

        this.stage.addChild(G.graphics.createImage('graphics/title-bg.jpg', {
            position: 'center',
            size: 'cover'
        }));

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

        this.railAmbient = new Graphics();
        this.railAmbient.label = 'SETTINGS_AMBIENT_RAILS';
        this.stage.addChild(this.railAmbient);

        const cardW = 540;
        const cardH = 312;
        const card = new Container();
        card.label = 'SETTINGS_MENU_CARD';

        const cardBg = new Graphics();
        cardBg.roundRect(0, 0, cardW, cardH, 16);
        cardBg.fill({ color: CYBER_THEME.panelBg, alpha: 0.82 });
        cardBg.stroke({ width: 1.5, color: CYBER_THEME.panelBorder, alpha: 0.5 });
        cardBg.roundRect(24, 0, cardW - 48, 2.5, 2).fill({ color: CYBER_THEME.railCyan, alpha: 0.92 });
        cardBg.moveTo(36, 108).lineTo(cardW - 36, 108).stroke({ width: 1, color: CYBER_THEME.railCyan, alpha: 0.28 });
        card.addChild(cardBg);

        const eyebrow = G.graphics.createText('SYSTEM CONFIGURATION // BGM MUTED', {
            fontFamily: CYBER_THEME.fontMono,
            fontSize: 11,
            fontWeight: '700',
            letterSpacing: 2,
            fill: CYBER_THEME.textCyan
        }, { x: 0, y: 24 });
        eyebrow.x = (cardW - eyebrow.width) * 0.5;
        card.addChild(eyebrow);

        const title = G.graphics.createText('Settings', {
            fontFamily: CYBER_THEME.fontSans,
            fontSize: 34,
            fontWeight: '800',
            letterSpacing: 1.4,
            fill: CYBER_THEME.textPrimary
        }, { x: 0, y: 50 });
        title.x = (cardW - title.width) * 0.5;
        card.addChild(title);

        const offsetState = G.settings.getAudioOffsetState();
        const activeOffsetMs = offsetState.presets[offsetState.activePreset];
        const offsetSummary = `APPLIED: ${offsetState.activePreset.toUpperCase()} (${formatSignedMs(activeOffsetMs)})`;

        this.menuEntries = [
            this.createMenuItem(
                card,
                0,
                36,
                130,
                cardW - 72,
                68,
                'AUDIO OFFSET CALIBRATION',
                offsetSummary,
                'OPEN →',
                CYBER_THEME.railCyan,
                () => this.openAudioOffset()
            ),
            this.createMenuItem(
                card,
                1,
                36,
                214,
                cardW - 72,
                62,
                'BACK TO TITLE',
                'KEY [ESC]',
                '← ESC',
                CYBER_THEME.panelBorderMuted,
                () => this.goBack()
            )
        ];

        G.graphics.setPosition(card, (w: number, h: number) => ({
            x: 0.5 * (w - cardW),
            y: 0.5 * (h - cardH)
        }));
        this.stage.addChild(card);

        this.refreshMenuSelection();
        this.drawAmbientRails();
    }

    private createMenuItem(
        parent: Container,
        index: number,
        x: number,
        y: number,
        w: number,
        h: number,
        title: string,
        sub: string,
        arrow: string,
        accent: number,
        action: () => void
    ): MenuEntry {
        const container = new Container();
        container.label = `SETTINGS_ITEM_${index}`;
        container.x = x;
        container.y = y;
        container.eventMode = 'static';
        container.cursor = 'pointer';

        const bg = new Graphics();
        container.addChild(bg);

        const titleText = G.graphics.createText(title, {
            fontFamily: CYBER_THEME.fontSans,
            fontSize: 15,
            fontWeight: '700',
            letterSpacing: 0.8,
            fill: CYBER_THEME.textPrimary
        }, { x: 24, y: 14 });
        const subText = G.graphics.createText(sub, {
            fontFamily: CYBER_THEME.fontMono,
            fontSize: 11,
            fill: CYBER_THEME.textCyan
        }, { x: 24, y: 38 });
        const arrowText = G.graphics.createText(arrow, {
            fontFamily: CYBER_THEME.fontMono,
            fontSize: 12,
            fontWeight: '700',
            fill: CYBER_THEME.textCyan
        }, { x: w - 18, y: h * 0.5 });
        arrowText.anchor.set(1, 0.5);

        container.addChild(titleText);
        container.addChild(subText);
        container.addChild(arrowText);

        container.on('pointerover', () => {
            if (this.selectedIndex !== index) {
                this.selectedIndex = index;
                G.audio.playSE('se/menu-cursor.mp3');
                this.refreshMenuSelection();
            }
        });
        container.on('pointertap', () => action());

        parent.addChild(container);
        return { container, bg, titleText, subText, arrowText, accent, action };
    }

    private refreshMenuSelection() {
        const cardW = 540 - 72;
        this.menuEntries.forEach((entry, index) => {
            const isSelected = index === this.selectedIndex;
            const h = index === 0 ? 68 : 62;
            const borderColor = isSelected ? CYBER_THEME.railCyan : entry.accent;

            entry.bg.clear();
            entry.bg.roundRect(0, 0, cardW, h, 10);
            entry.bg.fill({
                color: isSelected ? CYBER_THEME.railCyan : CYBER_THEME.panelBgAlt,
                alpha: isSelected ? 0.18 : 0.86
            });
            entry.bg.stroke({
                width: isSelected ? 1.8 : 1.1,
                color: borderColor,
                alpha: isSelected ? 0.98 : 0.65
            });
            if (isSelected) {
                entry.bg.roundRect(10, 14, 4, h - 28, 2).fill({ color: CYBER_THEME.railCyan, alpha: 0.95 });
            }

            entry.titleText.style.fill = isSelected ? CYBER_THEME.textPrimary : CYBER_THEME.textSecondary;
            entry.subText.style.fill = index === 0 ? CYBER_THEME.textCyan : CYBER_THEME.textMuted;
            entry.arrowText.style.fill = isSelected ? CYBER_THEME.textCyan : CYBER_THEME.textMuted;
        });
    }

    private drawAmbientRails() {
        const w = G.viewport.width;
        const h = G.viewport.height;
        this.railAmbient.clear();
        const centerY = h * 0.5;
        for (let i = -2; i <= 2; i++) {
            const y = centerY + i * 96;
            const isCenter = i === 0;
            this.railAmbient.moveTo(0, y).lineTo(w, y);
            this.railAmbient.stroke({
                width: isCenter ? 2 : 1,
                color: CYBER_THEME.railCyan,
                alpha: isCenter ? 0.22 : 0.08
            });
            const pulseX = ((this.ambientPhase * (isCenter ? 2.6 : 1.6) + (i + 3) * 260) % (w + 260)) - 130;
            this.railAmbient.roundRect(pulseX, y - 1.5, 96, 3, 2).fill({
                color: CYBER_THEME.railCyan,
                alpha: isCenter ? 0.34 : 0.14
            });
        }
    }

    private openAudioOffset() {
        if (G.scene !== this) {
            return;
        }
        G.audio.playSE('se/menu-click.mp3');
        G.scene = new SceneOffsetCalibration();
    }

    private goBack() {
        if (G.scene !== this) {
            return;
        }
        G.audio.playSE('se/menu-back.mp3');
        G.scene = new SceneTitle();
    }

    update() {
        this.ambientPhase += 1;
        this.drawAmbientRails();

        if (G.input.isPressed(G.input.ESC)) {
            this.goBack();
        } else if (G.input.isPressed(G.input.UP) || G.input.isPressed(G.input.LEFT)) {
            this.selectedIndex = (this.selectedIndex - 1 + this.menuEntries.length) % this.menuEntries.length;
            G.audio.playSE('se/menu-cursor.mp3');
            this.refreshMenuSelection();
        } else if (G.input.isPressed(G.input.DOWN) || G.input.isPressed(G.input.RIGHT)) {
            this.selectedIndex = (this.selectedIndex + 1) % this.menuEntries.length;
            G.audio.playSE('se/menu-cursor.mp3');
            this.refreshMenuSelection();
        } else if (G.input.isPressed(G.input.ENTER)) {
            this.menuEntries[this.selectedIndex]?.action();
        }
    }

    onTerminate() {
        this.unsubscribeBrightness?.();
        this.unsubscribeBrightness = null;
    }

    debugSnapshot(): SceneDebugSnapshot {
        const offsetState = G.settings.getAudioOffsetState();
        return {
            ...super.debugSnapshot(),
            scene: this.getSceneName(),
            summary: this.debugSummary(),
            settings: {
                selectedIndex: this.selectedIndex,
                activePreset: offsetState.activePreset,
                audioOffsetMs: offsetState.presets[offsetState.activePreset]
            }
        };
    }

    protected debugSummary(): string[] {
        const offsetState = G.settings.getAudioOffsetState();
        return [
            `selected=${this.selectedIndex}`,
            `offset=${offsetState.activePreset}:${formatSignedMs(offsetState.presets[offsetState.activePreset])}`
        ];
    }
}
