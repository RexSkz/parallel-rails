/**
 * Title scene (Cyber Transit)
 * @author Rex Zeng
 */

import { Container, Graphics } from 'pixi.js';
import G from '../Global';
import { CYBER_THEME } from '../Theme';
import SceneBase from './SceneBase';
import SceneMusicSelect from './SceneMusicSelect';
import SceneSettings from './SceneSettings';
import type { SceneDebugSnapshot } from '../types';

export default class SceneTitle extends SceneBase {
    static readonly sceneName = 'SceneTitle';
    titleTextTimer: number;
    titleText: string;
    randomChr: { pos: number; bak: string };
    titleTextSprite!: ReturnType<typeof G.graphics.createText>;
    railAmbient!: Graphics;
    dimOverlay!: Graphics;
    ambientPhase: number;
    unsubscribeBrightness: (() => void) | null;

    constructor() {
        super();
        this.titleTextTimer = 0;
        this.titleText = 'Parallel Rails';
        this.randomChr = {
            pos: -1,
            bak: ''
        };
        this.ambientPhase = 0;
        this.unsubscribeBrightness = null;
        this.loadResource({
            audio: ['se/menu-click.mp3'],
            graphics: ['graphics/title-bg.jpg']
        });
    }

    onInitialize() {
        if (G.resource.audio('bgm/sedap-malam.mp3')) {
            G.audio.playBGM('bgm/sedap-malam.mp3', 2);
        } else {
            void G.resource.loadAudio('bgm/sedap-malam.mp3').then((loaded) => {
                if (loaded && G.scene === this) {
                    G.audio.playBGM('bgm/sedap-malam.mp3', 2);
                }
            });
        }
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

        // Subtle animated parallel cyber rails across backdrop
        this.railAmbient = new Graphics();
        this.railAmbient.label = 'TITLE_CYBER_RAILS';
        this.stage.addChild(this.railAmbient);

        // Centered frosted Cyber Transit hero card
        const cardW = 540;
        const cardH = 382;
        const hero = new Container();
        hero.label = 'TITLE_HERO_CARD';

        const cardBg = new Graphics();
        cardBg.roundRect(0, 0, cardW, cardH, 16);
        cardBg.fill({ color: CYBER_THEME.panelBg, alpha: 0.78 });
        cardBg.stroke({ width: 1.5, color: CYBER_THEME.panelBorder, alpha: 0.48 });
        // Top glowing rail trim
        cardBg.roundRect(24, 0, cardW - 48, 2.5, 2).fill({ color: CYBER_THEME.railCyan, alpha: 0.9 });
        // Center divider rail with glowing node
        cardBg.moveTo(40, 154).lineTo(cardW - 40, 154).stroke({ width: 1, color: CYBER_THEME.railCyan, alpha: 0.35 });
        cardBg.circle(cardW * 0.5, 154, 4).fill({ color: CYBER_THEME.railCyan, alpha: 0.95 });
        hero.addChild(cardBg);

        const eyebrow = G.graphics.createText('CYBER TRANSIT // PARALLEL RHYTHM SYSTEM', {
            fontFamily: CYBER_THEME.fontMono,
            fontSize: 11,
            fontWeight: '700',
            letterSpacing: 2.2,
            fill: CYBER_THEME.textCyan
        }, { x: 0, y: 26 });
        eyebrow.x = (cardW - eyebrow.width) * 0.5;
        hero.addChild(eyebrow);

        this.titleTextSprite = G.graphics.createText(this.titleText, {
            fontFamily: CYBER_THEME.fontSans,
            fontSize: 50,
            fontWeight: '800',
            letterSpacing: 2,
            fill: CYBER_THEME.textPrimary
        }, { x: 0, y: 54 });
        this.titleTextSprite.x = (cardW - this.titleTextSprite.width) * 0.5;
        hero.addChild(this.titleTextSprite);

        const subtitle = G.graphics.createText('INFINITE PARALLEL RAILS · MADE BY REX ZENG', {
            fontFamily: CYBER_THEME.fontMono,
            fontSize: 11.5,
            letterSpacing: 1.5,
            fill: CYBER_THEME.textSecondary
        }, { x: 0, y: 120 });
        subtitle.x = (cardW - subtitle.width) * 0.5;
        hero.addChild(subtitle);

        // Interactive PLAY and EDIT buttons
        const playBtn = this.createActionButton('PLAY BEATMAP', 'KEY [P]', CYBER_THEME.emerald, () => this.enterMode('play'));
        playBtn.x = 42;
        playBtn.y = 184;
        hero.addChild(playBtn);

        const editBtn = this.createActionButton('EDIT BEATMAP', 'KEY [E]', CYBER_THEME.railCyan, () => this.enterMode('edit'));
        editBtn.x = cardW - 42 - 216;
        editBtn.y = 184;
        hero.addChild(editBtn);

        const offsetState = G.settings.getAudioOffsetState();
        const activeOffsetMs = offsetState.presets[offsetState.activePreset];
        const offsetBadge = `${activeOffsetMs > 0 ? '+' : ''}${activeOffsetMs} ms →`;
        const settingsBtn = this.createWideActionButton(
            'SETTINGS',
            'AUDIO OFFSET & SYSTEM · KEY [S]',
            offsetBadge,
            CYBER_THEME.bonusGold,
            cardW - 84,
            () => this.enterSettings()
        );
        settingsBtn.x = 42;
        settingsBtn.y = 266;
        hero.addChild(settingsBtn);

        const footer = G.graphics.createText('Press [P], [E], or [S], or click a terminal mode above', {
            fontFamily: CYBER_THEME.fontMono,
            fontSize: 11,
            fill: CYBER_THEME.textMuted
        }, { x: 0, y: 344 });
        footer.x = (cardW - footer.width) * 0.5;
        hero.addChild(footer);

        G.graphics.setPosition(hero, (w: number, h: number) => ({
            x: 0.5 * (w - cardW),
            y: 0.5 * (h - cardH)
        }));
        this.stage.addChild(hero);
        this.drawAmbientRails();
    }

    private createActionButton(title: string, hint: string, accent: number, onClick: () => void): Container {
        const btnW = 216;
        const btnH = 68;
        const btn = new Container();
        btn.label = `BTN_${title}`;
        btn.eventMode = 'static';
        btn.cursor = 'pointer';

        const bg = new Graphics();
        const drawBg = (hovered: boolean) => {
            bg.clear();
            bg.roundRect(0, 0, btnW, btnH, 10);
            bg.fill({ color: hovered ? accent : CYBER_THEME.panelBgAlt, alpha: hovered ? 0.24 : 0.85 });
            bg.stroke({ width: hovered ? 2 : 1.2, color: accent, alpha: hovered ? 0.98 : 0.65 });
            bg.roundRect(12, 14, 4, btnH - 28, 2).fill({ color: accent, alpha: 0.95 });
        };
        drawBg(false);
        btn.addChild(bg);

        const titleTxt = G.graphics.createText(title, {
            fontFamily: CYBER_THEME.fontSans,
            fontSize: 16,
            fontWeight: '700',
            letterSpacing: 1,
            fill: CYBER_THEME.textPrimary
        }, { x: 28, y: 15 });
        const hintTxt = G.graphics.createText(hint, {
            fontFamily: CYBER_THEME.fontMono,
            fontSize: 11,
            fill: CYBER_THEME.textSecondary
        }, { x: 28, y: 40 });
        btn.addChild(titleTxt);
        btn.addChild(hintTxt);

        btn.on('pointerover', () => drawBg(true));
        btn.on('pointerout', () => drawBg(false));
        btn.on('pointertap', () => onClick());
        return btn;
    }

    private createWideActionButton(
        title: string,
        hint: string,
        rightLabel: string,
        accent: number,
        btnW: number,
        onClick: () => void
    ): Container {
        const btnH = 58;
        const btn = new Container();
        btn.label = `BTN_${title}`;
        btn.eventMode = 'static';
        btn.cursor = 'pointer';

        const bg = new Graphics();
        const drawBg = (hovered: boolean) => {
            bg.clear();
            bg.roundRect(0, 0, btnW, btnH, 10);
            bg.fill({ color: hovered ? accent : CYBER_THEME.panelBgAlt, alpha: hovered ? 0.2 : 0.85 });
            bg.stroke({ width: hovered ? 2 : 1.2, color: accent, alpha: hovered ? 0.98 : 0.68 });
            bg.roundRect(12, 12, 4, btnH - 24, 2).fill({ color: accent, alpha: 0.95 });
        };
        drawBg(false);
        btn.addChild(bg);

        const titleTxt = G.graphics.createText(title, {
            fontFamily: CYBER_THEME.fontSans,
            fontSize: 15,
            fontWeight: '700',
            letterSpacing: 1,
            fill: CYBER_THEME.textPrimary
        }, { x: 28, y: 11 });
        const hintTxt = G.graphics.createText(hint, {
            fontFamily: CYBER_THEME.fontMono,
            fontSize: 10.5,
            fill: CYBER_THEME.textSecondary
        }, { x: 28, y: 34 });
        const rightTxt = G.graphics.createText(rightLabel, {
            fontFamily: CYBER_THEME.fontMono,
            fontSize: 12,
            fontWeight: '700',
            fill: CYBER_THEME.textGold
        }, { x: btnW - 18, y: btnH * 0.5 });
        rightTxt.anchor.set(1, 0.5);

        btn.addChild(titleTxt);
        btn.addChild(hintTxt);
        btn.addChild(rightTxt);

        btn.on('pointerover', () => drawBg(true));
        btn.on('pointerout', () => drawBg(false));
        btn.on('pointertap', () => onClick());
        return btn;
    }

    private enterMode(mode: 'play' | 'edit') {
        if (G.scene !== this) {
            return;
        }
        G.audio.playSE('se/menu-click.mp3');
        G.mode = mode;
        G.scene = new SceneMusicSelect();
    }

    private enterSettings() {
        if (G.scene !== this) {
            return;
        }
        G.audio.playSE('se/menu-click.mp3');
        G.scene = new SceneSettings();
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
                alpha: isCenter ? 0.26 : 0.1
            });
            const pulseX = ((this.ambientPhase * (isCenter ? 3.4 : 2.1) + (i + 3) * 260) % (w + 260)) - 130;
            this.railAmbient.roundRect(pulseX, y - 1.5, 110, 3, 2).fill({
                color: isCenter ? CYBER_THEME.railCyan : CYBER_THEME.emerald,
                alpha: isCenter ? 0.45 : 0.2
            });
        }
    }

    update() {
        this.ambientPhase += 1;
        this.drawAmbientRails();
        this.updateTitleTextContent();
        if (G.input.isPressed(G.input.P)) {
            this.enterMode('play');
        } else if (G.input.isPressed(G.input.E)) {
            this.enterMode('edit');
        } else if (G.input.isPressed(G.input.S)) {
            this.enterSettings();
        }
    }

    onTerminate() {
        this.unsubscribeBrightness?.();
        this.unsubscribeBrightness = null;
    }

    updateTitleTextContent() {
        this.titleTextTimer++;
        if (this.titleTextTimer < 20) {
            let rnd = 0;
            let t = 0;
            do {
                rnd = Math.random();
                t = Math.trunc(rnd * this.titleText.length);
            } while (t === this.randomChr.pos || this.titleText[t] === ' ');
            if (this.randomChr.bak.length === 0) {
                this.randomChr.pos = t;
                this.randomChr.bak = this.titleText[t];
            }
            this.titleText = this.titleText.slice(0, this.randomChr.pos)
                + String.fromCharCode(Math.trunc(rnd * 26 + (rnd > 0.5 ? 65 : 97)))
                + this.titleText.slice(this.randomChr.pos + 1);
            this.titleTextSprite.text = this.titleText;
        } else if (this.titleTextTimer === 20) {
            this.titleText = this.titleText.slice(0, this.randomChr.pos) + this.randomChr.bak + this.titleText.slice(this.randomChr.pos + 1);
            this.titleTextSprite.text = this.titleText;
            this.randomChr.bak = '';
        } else if (this.titleTextTimer >= 120) {
            this.titleTextTimer = 0;
        }
    }

    debugSnapshot(): SceneDebugSnapshot {
        return {
            ...super.debugSnapshot(),
            scene: this.getSceneName(),
            summary: this.debugSummary(),
            title: {
                timer: this.titleTextTimer,
                text: this.titleText,
                randomCharPosition: this.randomChr.pos
            }
        };
    }

    protected debugSummary(): string[] {
        return [
            `titleTimer=${this.titleTextTimer}`,
            `titleText=${this.titleText}`,
            'shortcuts=P(play), E(edit), S(settings)'
        ];
    }
}
