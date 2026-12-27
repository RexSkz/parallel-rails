/**
 * Music select scene (Cyber Transit Station Terminal)
 * @author Rex Zeng
 */

import { Container, Graphics, Sprite, Text } from 'pixi.js';
import G from '../Global';
import { CYBER_THEME } from '../Theme';
import SceneBase from './SceneBase';
import SceneTitle from './SceneTitle';
import SceneEditor from './SceneEditor';
import SceneGaming from './SceneGaming';
import type { MusicMeta, SceneDebugSnapshot } from '../types';

type StationCardEntry = {
    container: Container;
    bg: Graphics;
    node: Graphics;
    titleText: Text;
    metaText: Text;
    badgeBg: Graphics;
    badgeText: Text;
    index: number;
};

export default class SceneMusicSelect extends SceneBase {
    static readonly sceneName = 'SceneMusicSelect';
    selected: number;
    loadingTextSprite!: ReturnType<typeof G.graphics.createText>;
    musicListSprite!: Container;
    dimOverlay!: Graphics;
    railLine!: Graphics;
    stationCards: StationCardEntry[];

    // Featured left album card
    featuredCard!: Container;
    coverContainer!: Container;
    coverSprite: Sprite | null;
    coverMask!: Graphics;
    featuredTitle!: Text;
    featuredArtist!: Text;
    featuredCreator!: Text;
    modePillBg!: Graphics;
    modePillText!: Text;
    launchBtnBg!: Graphics;
    launchBtnText!: Text;
    headerModeText!: Text;
    unsubscribeBrightness: (() => void) | null;
    coverLoadToken: number;

    constructor() {
        super();
        this.selected = 0;
        this.stationCards = [];
        this.coverSprite = null;
        this.unsubscribeBrightness = null;
        this.coverLoadToken = 0;
        this.loadResource({
            audio: [
                'se/menu-cursor.mp3',
                'se/menu-click.mp3',
                'se/menu-back.mp3'
            ],
            graphics: [
                'graphics/music-select-bg.jpg'
            ]
        });
    }

    async onInitialize() {
        if (G.resource.audio('bgm/voltexes-ii.mp3')) {
            G.audio.playBGM('bgm/voltexes-ii.mp3');
        } else {
            void G.resource.loadAudio('bgm/voltexes-ii.mp3').then((loaded) => {
                if (loaded && G.scene === this) {
                    G.audio.playBGM('bgm/voltexes-ii.mp3');
                }
            });
        }
        this.stage.addChild(G.graphics.createImage('graphics/music-select-bg.jpg', {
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

        if (!G.musics) {
            this.stage.addChild(this.loadingTextSprite = G.graphics.createText('Loading transit directory...', {
                fontFamily: CYBER_THEME.fontMono,
                fontSize: 20,
                fill: CYBER_THEME.textCyan
            }, (w: number, h: number, self: any) => ({
                x: 0.5 * (w - self.width),
                y: 0.5 * (h - self.height)
            })));
            const res = await fetch('api/musics.json');
            if (res.ok) {
                G.musics = await res.json();
                this.stage.removeChild(this.loadingTextSprite);
                window.Debug?.log('music-select', 'Loaded music list', { total: G.musics.length });
            } else {
                console.error(`Get music info failed, code ${res.status}.`);
                window.Debug?.log('music-select', 'Failed to load music list', { status: res.status });
            }
        }

        if (G.lastSelectMusic !== -1 && G.musics?.length) {
            this.selected = Math.min(G.lastSelectMusic, G.musics.length - 1);
        }

        this.buildHeader();
        this.buildFeaturedCard();
        this.buildTransitRailAndStations();
        this.syncSelectionVisuals(true);
    }

    private buildHeader() {
        const headerBar = new Graphics();
        headerBar.label = 'SELECT_HEADER_BAR';
        G.graphics.setPosition(headerBar, (w: number) => {
            headerBar.clear();
            headerBar.rect(0, 0, w, 60).fill({ color: CYBER_THEME.panelBg, alpha: 0.72 });
            headerBar.moveTo(0, 60).lineTo(w, 60).stroke({ width: 1, color: CYBER_THEME.railCyan, alpha: 0.35 });
            return { x: 0, y: 0 };
        });
        this.stage.addChild(headerBar);

        this.stage.addChild(G.graphics.createText('PARALLEL RAILS // TRANSIT TERMINAL', {
            fontFamily: CYBER_THEME.fontMono,
            fontSize: 13,
            fontWeight: '700',
            letterSpacing: 2,
            fill: CYBER_THEME.textCyan
        }, { x: 24, y: 14 }));

        this.headerModeText = G.graphics.createText('', {
            fontFamily: CYBER_THEME.fontMono,
            fontSize: 11,
            fill: CYBER_THEME.textSecondary
        }, { x: 24, y: 36 });
        this.stage.addChild(this.headerModeText);

        // Back button
        const backBtn = new Container();
        backBtn.label = 'BTN_BACK_TITLE';
        backBtn.eventMode = 'static';
        backBtn.cursor = 'pointer';
        const backBg = new Graphics();
        backBg.roundRect(0, 0, 88, 28, 7);
        backBg.fill({ color: CYBER_THEME.panelBgAlt, alpha: 0.85 });
        backBg.stroke({ width: 1, color: CYBER_THEME.panelBorderMuted, alpha: 0.9 });
        backBtn.addChild(backBg);
        backBtn.addChild(G.graphics.createText('← ESC', {
            fontFamily: CYBER_THEME.fontMono,
            fontSize: 11,
            fontWeight: '700',
            fill: CYBER_THEME.textSecondary
        }, { x: 22, y: 7 }));
        backBtn.on('pointertap', () => this.goBack());
        G.graphics.setPosition(backBtn, (w: number) => ({ x: Math.max(360, w - 210), y: 16 }));
        this.stage.addChild(backBtn);
    }

    private buildFeaturedCard() {
        const cardW = 340;
        const cardH = 428;
        this.featuredCard = new Container();
        this.featuredCard.label = 'FEATURED_TRACK_CARD';

        const cardBg = new Graphics();
        cardBg.roundRect(0, 0, cardW, cardH, 16);
        cardBg.fill({ color: CYBER_THEME.panelBg, alpha: 0.82 });
        cardBg.stroke({ width: 1.5, color: CYBER_THEME.panelBorder, alpha: 0.5 });
        cardBg.roundRect(20, 0, cardW - 40, 2.5, 2).fill({ color: CYBER_THEME.railCyan, alpha: 0.92 });
        this.featuredCard.addChild(cardBg);

        // Cover artwork frame
        const coverX = 20;
        const coverY = 20;
        const coverW = cardW - 40;
        const coverH = 186;
        const coverFrame = new Graphics();
        coverFrame.roundRect(coverX, coverY, coverW, coverH, 10);
        coverFrame.fill({ color: CYBER_THEME.bgDeep, alpha: 0.9 });
        coverFrame.stroke({ width: 1, color: CYBER_THEME.panelBorder, alpha: 0.45 });
        this.featuredCard.addChild(coverFrame);

        this.coverContainer = new Container();
        this.coverContainer.label = 'COVER_ART_CONTAINER';
        this.coverContainer.x = coverX;
        this.coverContainer.y = coverY;
        this.coverMask = new Graphics();
        this.coverMask.roundRect(coverX, coverY, coverW, coverH, 10).fill(0xffffff);
        this.featuredCard.addChild(this.coverMask);
        this.coverContainer.mask = this.coverMask;
        this.featuredCard.addChild(this.coverContainer);

        this.featuredTitle = G.graphics.createText('', {
            fontFamily: CYBER_THEME.fontSans,
            fontSize: 21,
            fontWeight: '700',
            fill: CYBER_THEME.textPrimary,
            wordWrap: true,
            wordWrapWidth: cardW - 40
        }, { x: 20, y: 222 });
        this.featuredCard.addChild(this.featuredTitle);

        this.featuredArtist = G.graphics.createText('', {
            fontFamily: CYBER_THEME.fontMono,
            fontSize: 13,
            fill: CYBER_THEME.textCyan
        }, { x: 20, y: 274 });
        this.featuredCard.addChild(this.featuredArtist);

        this.featuredCreator = G.graphics.createText('', {
            fontFamily: CYBER_THEME.fontMono,
            fontSize: 11.5,
            fill: CYBER_THEME.textMuted
        }, { x: 20, y: 298 });
        this.featuredCard.addChild(this.featuredCreator);

        // Mode switch pill (PLAY / EDIT)
        const modePill = new Container();
        modePill.label = 'BTN_MODE_TOGGLE';
        modePill.x = 20;
        modePill.y = 330;
        modePill.eventMode = 'static';
        modePill.cursor = 'pointer';
        this.modePillBg = new Graphics();
        this.modePillText = G.graphics.createText('', {
            fontFamily: CYBER_THEME.fontMono,
            fontSize: 11.5,
            fontWeight: '700',
            letterSpacing: 1,
            fill: CYBER_THEME.textPrimary
        }, { x: 12, y: 8 });
        modePill.addChild(this.modePillBg);
        modePill.addChild(this.modePillText);
        modePill.on('pointertap', () => {
            G.audio.playSE('se/menu-cursor.mp3');
            G.mode = G.mode === 'play' ? 'edit' : 'play';
            this.refreshModeLabels();
        });
        this.featuredCard.addChild(modePill);

        // Primary launch button
        const launchBtn = new Container();
        launchBtn.label = 'BTN_LAUNCH_SONG';
        launchBtn.x = 20;
        launchBtn.y = 370;
        launchBtn.eventMode = 'static';
        launchBtn.cursor = 'pointer';
        this.launchBtnBg = new Graphics();
        this.launchBtnText = G.graphics.createText('', {
            fontFamily: CYBER_THEME.fontSans,
            fontSize: 14,
            fontWeight: '700',
            letterSpacing: 1.2,
            fill: CYBER_THEME.textPrimary
        }, { x: 0, y: 11 });
        launchBtn.addChild(this.launchBtnBg);
        launchBtn.addChild(this.launchBtnText);
        launchBtn.on('pointertap', () => this.launchSelected());
        this.featuredCard.addChild(launchBtn);

        G.graphics.setPosition(this.featuredCard, (w: number, h: number) => ({
            x: Math.max(24, w * 0.08),
            y: Math.max(76, 0.5 * (h - cardH) + 20)
        }));
        this.stage.addChild(this.featuredCard);
    }

    private buildTransitRailAndStations() {
        this.railLine = new Graphics();
        this.railLine.label = 'TRANSIT_VERTICAL_RAIL';
        G.graphics.setPosition(this.railLine, (w: number, h: number) => {
            const railX = this.getRailLineX(w);
            this.railLine.clear();
            this.railLine.moveTo(railX, 88).lineTo(railX, h - 32);
            this.railLine.stroke({ width: 7, color: CYBER_THEME.railCyan, alpha: 0.14 });
            this.railLine.moveTo(railX, 88).lineTo(railX, h - 32);
            this.railLine.stroke({ width: 2, color: CYBER_THEME.railCyan, alpha: 0.72 });
            return { x: 0, y: 0 };
        });
        this.stage.addChild(this.railLine);

        this.musicListSprite = new Container();
        this.musicListSprite.label = 'TRANSIT_STATION_LIST';
        this.stage.addChild(this.musicListSprite);

        this.stationCards = [];
        const musics = (G.musics || []) as MusicMeta[];
        musics.forEach((music, index) => {
            const card = new Container();
            card.label = `STATION_CARD_${index}`;
            card.eventMode = 'static';
            card.cursor = 'pointer';

            const bg = new Graphics();
            const node = new Graphics();
            const badgeBg = new Graphics();

            const num = String(index + 1).padStart(2, '0');
            const titleText = G.graphics.createText(`${num}.  ${music.name}`, {
                fontFamily: CYBER_THEME.fontSans,
                fontSize: 16,
                fontWeight: '700',
                fill: CYBER_THEME.textPrimary
            }, { x: 24, y: 15 });

            const metaText = G.graphics.createText(`${music.artist}  ·  ${music.creator}`, {
                fontFamily: CYBER_THEME.fontMono,
                fontSize: 11.5,
                fill: CYBER_THEME.textSecondary
            }, { x: 24, y: 42 });

            const badgeText = G.graphics.createText('SELECTED', {
                fontFamily: CYBER_THEME.fontMono,
                fontSize: 10,
                fontWeight: '700',
                letterSpacing: 1,
                fill: '#04121f'
            }, { x: 0, y: 17 });

            card.addChild(node);
            card.addChild(bg);
            card.addChild(titleText);
            card.addChild(metaText);
            card.addChild(badgeBg);
            card.addChild(badgeText);

            card.on('pointertap', () => {
                if (this.selected === index) {
                    this.launchSelected();
                } else {
                    this.selected = index;
                    G.audio.playSE('se/menu-cursor.mp3');
                    this.syncSelectionVisuals(false);
                }
            });

            this.musicListSprite.addChild(card);
            this.stationCards.push({
                container: card,
                bg,
                node,
                titleText,
                metaText,
                badgeBg,
                badgeText,
                index
            });
        });
    }

    private getRailLineX(w: number): number {
        const leftEnd = Math.max(24, w * 0.08) + 340;
        return Math.max(leftEnd + 46, w * 0.45);
    }

    private getStationCardWidth(w: number): number {
        const railX = this.getRailLineX(w);
        return Math.max(300, Math.min(540, w - railX - 52));
    }

    private refreshModeLabels() {
        const isPlay = G.mode === 'play';
        const accent = isPlay ? CYBER_THEME.emerald : CYBER_THEME.railCyan;
        this.headerModeText.text = isPlay
            ? 'MODE: PLAY  ·  Select a track station and press ENTER'
            : 'MODE: EDIT  ·  Select a track station to open Beatmap Editor';

        this.modePillBg.clear();
        this.modePillBg.roundRect(0, 0, 300, 30, 8);
        this.modePillBg.fill({ color: CYBER_THEME.panelBgAlt, alpha: 0.9 });
        this.modePillBg.stroke({ width: 1, color: accent, alpha: 0.65 });
        this.modePillText.text = isPlay ? '● MODE: PLAY   (Tap to switch to EDIT)' : '● MODE: EDIT   (Tap to switch to PLAY)';
        this.modePillText.style.fill = isPlay ? CYBER_THEME.textEmerald : CYBER_THEME.textCyan;

        this.launchBtnBg.clear();
        this.launchBtnBg.roundRect(0, 0, 300, 40, 10);
        this.launchBtnBg.fill({ color: accent, alpha: 0.22 });
        this.launchBtnBg.stroke({ width: 1.5, color: accent, alpha: 0.95 });
        this.launchBtnText.text = isPlay ? '▶  START TRACK  [ENTER]' : '✎  OPEN EDITOR  [ENTER]';
        this.launchBtnText.x = (300 - this.launchBtnText.width) * 0.5;
    }

    private syncSelectionVisuals(immediate: boolean) {
        const musics = (G.musics || []) as MusicMeta[];
        const current = musics[this.selected];
        if (current) {
            this.featuredTitle.text = current.name;
            this.featuredArtist.text = current.artist;
            this.featuredCreator.text = `MAPPER · ${current.creator}`;
            void this.loadCoverArtwork(`songs/${current.bg}`);
        }
        this.refreshModeLabels();

        const cardH = 72;
        const rowStep = 86;

        for (const entry of this.stationCards) {
            const isSelected = entry.index === this.selected;
            const offset = entry.index - this.selected;
            const w = G.viewport.width;
            const cardW = this.getStationCardWidth(w);

            entry.bg.clear();
            entry.bg.roundRect(0, 0, cardW, cardH, 10);
            entry.bg.fill({
                color: isSelected ? CYBER_THEME.panelBgAlt : CYBER_THEME.panelBg,
                alpha: isSelected ? 0.92 : 0.68
            });
            entry.bg.stroke({
                width: isSelected ? 1.8 : 1,
                color: isSelected ? CYBER_THEME.railCyan : CYBER_THEME.panelBorderMuted,
                alpha: isSelected ? 0.98 : 0.7
            });
            if (isSelected) {
                entry.bg.roundRect(0, 12, 4, cardH - 24, 2).fill({ color: CYBER_THEME.railCyan, alpha: 1 });
            }

            // Station node on the vertical transit rail
            entry.node.clear();
            const connectorLen = isSelected ? 26 : 38;
            entry.node.moveTo(-connectorLen, cardH * 0.5).lineTo(0, cardH * 0.5);
            entry.node.stroke({ width: isSelected ? 2 : 1, color: CYBER_THEME.railCyan, alpha: isSelected ? 0.9 : 0.35 });
            if (isSelected) {
                entry.node.circle(-connectorLen, cardH * 0.5, 10).fill({ color: CYBER_THEME.railCyan, alpha: 0.25 });
                entry.node.circle(-connectorLen, cardH * 0.5, 5.5).fill({ color: CYBER_THEME.railWhite, alpha: 1 });
            } else {
                entry.node.circle(-connectorLen, cardH * 0.5, 4).fill({ color: CYBER_THEME.panelBg, alpha: 1 });
                entry.node.circle(-connectorLen, cardH * 0.5, 4).stroke({ width: 1.5, color: CYBER_THEME.railCyan, alpha: 0.55 });
            }

            entry.titleText.style.fill = isSelected ? CYBER_THEME.textPrimary : CYBER_THEME.textSecondary;
            entry.metaText.style.fill = isSelected ? CYBER_THEME.textCyan : CYBER_THEME.textMuted;

            entry.badgeBg.clear();
            entry.badgeBg.visible = isSelected;
            entry.badgeText.visible = isSelected;
            if (isSelected) {
                const bw = 72;
                const bh = 20;
                entry.badgeBg.roundRect(cardW - bw - 14, 14, bw, bh, 10).fill({ color: CYBER_THEME.railCyan, alpha: 0.95 });
                entry.badgeText.x = cardW - bw - 14 + (bw - entry.badgeText.width) * 0.5;
                entry.badgeText.y = 18;
            }

            const posSpec = (vw: number, vh: number) => {
                const railX = this.getRailLineX(vw);
                const xOffset = isSelected ? 26 : 38;
                return {
                    x: railX + xOffset,
                    y: Math.max(92, vh * 0.5 - cardH * 0.5 + offset * rowStep + 18)
                };
            };

            if (immediate) {
                G.graphics.setPosition(entry.container, posSpec);
            } else {
                G.animation.set(entry.container, posSpec, 18);
            }
        }
    }

    private async loadCoverArtwork(src: string) {
        const token = ++this.coverLoadToken;
        try {
            const texture = await G.resource.loadTexture(src);
            if (!texture || token !== this.coverLoadToken || G.scene !== this) {
                return;
            }
            if (this.coverSprite) {
                this.coverContainer.removeChild(this.coverSprite);
                this.coverSprite.destroy();
                this.coverSprite = null;
            }
            const sprite = new Sprite(texture);
            const coverW = 300;
            const coverH = 186;
            const ratio = Math.max(coverW / Math.max(1, sprite.width), coverH / Math.max(1, sprite.height));
            sprite.width = sprite.width * ratio;
            sprite.height = sprite.height * ratio;
            sprite.x = (coverW - sprite.width) * 0.5;
            sprite.y = (coverH - sprite.height) * 0.5;
            this.coverSprite = sprite;
            this.coverContainer.addChild(sprite);
        } catch {
            // keep dark placeholder frame if cover fails to load
        }
    }

    private goBack() {
        if (G.scene !== this) {
            return;
        }
        G.audio.playSE('se/menu-back.mp3');
        G.lastSelectMusic = this.selected;
        G.scene = new SceneTitle();
    }

    private launchSelected() {
        if (G.scene !== this || !G.musics?.length) {
            return;
        }
        G.audio.playSE('se/menu-click.mp3');
        G.lastSelectMusic = this.selected;
        switch (G.mode) {
            case 'play':
                G.scene = new SceneGaming(this.selected);
                break;
            case 'edit':
                G.scene = new SceneEditor(this.selected);
                break;
            default:
                break;
        }
    }

    update() {
        if (!G.musics?.length) {
            return;
        }
        if (G.input.isPressed(G.input.ESC)) {
            this.goBack();
        } else if (G.input.isPressed(G.input.UP) || G.input.isPressed(G.input.LEFT)) {
            this.selected = (this.selected - 1 + G.musics.length) % G.musics.length;
            G.audio.playSE('se/menu-cursor.mp3');
            this.syncSelectionVisuals(false);
        } else if (G.input.isPressed(G.input.DOWN) || G.input.isPressed(G.input.RIGHT)) {
            this.selected = (this.selected + 1) % G.musics.length;
            G.audio.playSE('se/menu-cursor.mp3');
            this.syncSelectionVisuals(false);
        } else if (G.input.isPressed(G.input.ENTER)) {
            this.launchSelected();
        }
    }

    onResize() {
        if (this.stationCards.length > 0) {
            this.syncSelectionVisuals(true);
        }
    }

    onTerminate() {
        this.unsubscribeBrightness?.();
        this.unsubscribeBrightness = null;
    }

    debugSnapshot(): SceneDebugSnapshot {
        const current = G.musics?.[this.selected] as MusicMeta | undefined;
        return {
            ...super.debugSnapshot(),
            scene: this.getSceneName(),
            summary: this.debugSummary(),
            selected: {
                index: this.selected,
                total: G.musics?.length || 0,
                artist: current?.artist || '',
                name: current?.name || '',
                creator: current?.creator || ''
            }
        };
    }

    protected debugSummary(): string[] {
        const current = G.musics?.[this.selected] as MusicMeta | undefined;
        return [
            `selected=${this.selected}/${Math.max((G.musics?.length || 1) - 1, 0)}`,
            `mode=${G.mode}`,
            `music=${current ? `${current.artist} - ${current.name}` : 'loading'}`
        ];
    }
}
