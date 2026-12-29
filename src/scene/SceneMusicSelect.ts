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
    cardBody: Container;
    bg: Graphics;
    node: Graphics;
    titleText: Text;
    metaText: Text;
    badgeBg: Graphics;
    badgeText: Text;
    index: number;
};

const STATION_CARD_HEIGHT = 72;
const STATION_HEADER_CLEARANCE = 76;
const STATION_BOTTOM_CLEARANCE = 28;
const STATION_MAX_VISIBLE_OFFSET = 5;
const STATION_SCALES = [1.0, 0.85, 0.72, 0.60, 0.50, 0.42];
const STATION_GAPS = [14, 11, 8, 6, 4];
const STATION_ALPHAS = [1.0, 0.88, 0.70, 0.50, 0.30, 0.12, 0];

export default class SceneMusicSelect extends SceneBase {
    static readonly sceneName = 'SceneMusicSelect';
    selected: number;
    loadingTextSprite!: ReturnType<typeof G.graphics.createText>;
    musicListSprite!: Container;
    dimOverlay!: Graphics;
    railLine!: Graphics;
    miniScrollTrack!: Graphics;
    miniScrollThumb!: Graphics;
    trackCounterText!: Text;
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
    wheelDeltaAccum: number;
    lastWheelTime: number;
    lastNotchStepTime: number;
    boundHandleWheel: (event: WheelEvent) => void;

    constructor() {
        super();
        this.selected = 0;
        this.stationCards = [];
        this.coverSprite = null;
        this.unsubscribeBrightness = null;
        this.coverLoadToken = 0;
        this.wheelDeltaAccum = 0;
        this.lastWheelTime = 0;
        this.lastNotchStepTime = 0;
        this.boundHandleWheel = (event: WheelEvent) => this.handleWheel(event);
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
        window.addEventListener('wheel', this.boundHandleWheel, { passive: false });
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
            const top = STATION_HEADER_CLEARANCE;
            const bottom = Math.max(top + 160, h - STATION_BOTTOM_CLEARANCE);
            const fadeLen = Math.min(56, (bottom - top) * 0.16);
            this.railLine.clear();
            // Main glowing rail core
            this.railLine.moveTo(railX, top + fadeLen).lineTo(railX, bottom - fadeLen);
            this.railLine.stroke({ width: 7, color: CYBER_THEME.railCyan, alpha: 0.14 });
            this.railLine.moveTo(railX, top + fadeLen).lineTo(railX, bottom - fadeLen);
            this.railLine.stroke({ width: 2, color: CYBER_THEME.railCyan, alpha: 0.72 });
            // Soft tapered ends matching the edge fade of stations
            this.railLine.moveTo(railX, top).lineTo(railX, top + fadeLen);
            this.railLine.stroke({ width: 2, color: CYBER_THEME.railCyan, alpha: 0.22 });
            this.railLine.moveTo(railX, bottom - fadeLen).lineTo(railX, bottom);
            this.railLine.stroke({ width: 2, color: CYBER_THEME.railCyan, alpha: 0.22 });
            return { x: 0, y: 0 };
        });
        this.stage.addChild(this.railLine);

        this.musicListSprite = new Container();
        this.musicListSprite.label = 'TRANSIT_STATION_LIST';
        this.musicListSprite.sortableChildren = true;
        this.stage.addChild(this.musicListSprite);

        this.stationCards = [];
        const musics = (G.musics || []) as MusicMeta[];
        musics.forEach((music, index) => {
            const card = new Container();
            card.label = `STATION_CARD_${index}`;
            card.pivot.set(0, STATION_CARD_HEIGHT * 0.5);
            card.eventMode = 'static';
            card.cursor = 'pointer';

            const cardBody = new Container();
            cardBody.label = `STATION_BODY_${index}`;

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

            cardBody.addChild(bg);
            cardBody.addChild(titleText);
            cardBody.addChild(metaText);
            cardBody.addChild(badgeBg);
            cardBody.addChild(badgeText);

            card.addChild(node);
            card.addChild(cardBody);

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
                cardBody,
                bg,
                node,
                titleText,
                metaText,
                badgeBg,
                badgeText,
                index
            });
        });

        // Right-side mini progress rail & track counter (Proposal C)
        this.miniScrollTrack = new Graphics();
        this.miniScrollTrack.label = 'TRANSIT_MINI_SCROLL_TRACK';
        this.stage.addChild(this.miniScrollTrack);

        this.miniScrollThumb = new Graphics();
        this.miniScrollThumb.label = 'TRANSIT_MINI_SCROLL_THUMB';
        this.stage.addChild(this.miniScrollThumb);

        this.trackCounterText = G.graphics.createText('', {
            fontFamily: CYBER_THEME.fontMono,
            fontSize: 10.5,
            fontWeight: '700',
            letterSpacing: 1,
            fill: CYBER_THEME.textCyan
        }, { x: 0, y: 0 });
        this.trackCounterText.anchor.set(1, 1);
        this.stage.addChild(this.trackCounterText);
    }

    private getRailLineX(w: number): number {
        const leftEnd = Math.max(24, w * 0.08) + 340;
        return Math.max(leftEnd + 46, w * 0.45);
    }

    private getStationCardWidth(w: number): number {
        const railX = this.getRailLineX(w);
        return Math.max(280, Math.min(520, w - railX - 78));
    }

    private getMiniScrollMetrics(w: number, h: number, total: number) {
        const railX = this.getRailLineX(w);
        const cardW = this.getStationCardWidth(w);
        const trackX = Math.min(w - 22, railX + 38 + cardW + 20);
        const trackTop = STATION_HEADER_CLEARANCE + 28;
        const trackBottom = Math.max(trackTop + 80, h - STATION_BOTTOM_CLEARANCE - 16);
        const trackHeight = trackBottom - trackTop;
        const thumbHeight = Math.max(24, Math.min(64, (trackHeight / Math.max(1, total)) * 2.2));
        const progress = total > 1 ? this.selected / (total - 1) : 0;
        const thumbY = trackTop + progress * (trackHeight - thumbHeight);
        return { trackX, trackTop, trackHeight, thumbHeight, thumbY };
    }

    private computeStationLayout(offset: number, vw: number, vh: number) {
        const railX = this.getRailLineX(vw);
        const topBound = STATION_HEADER_CLEARANCE;
        const bottomBound = Math.max(topBound + 160, vh - STATION_BOTTOM_CLEARANCE);
        const centerY = (topBound + bottomBound) * 0.5;
        const halfSpan = (bottomBound - topBound) * 0.5;

        const abs = Math.abs(offset);
        const sign = Math.sign(offset);
        const scale = STATION_SCALES[Math.min(abs, STATION_SCALES.length - 1)];
        const gapFactor = Math.min(1, Math.max(0.55, halfSpan / 330));

        // Zero-overlap tapered stack: accumulate actual scaled card heights + tapering gaps
        let dy = 0;
        for (let step = 1; step <= abs; step++) {
            const prevScale = STATION_SCALES[Math.min(step - 1, STATION_SCALES.length - 1)];
            const curScale = STATION_SCALES[Math.min(step, STATION_SCALES.length - 1)];
            const baseGap = STATION_GAPS[Math.min(step - 1, STATION_GAPS.length - 1)];
            dy += (STATION_CARD_HEIGHT * prevScale) * 0.5
                + (STATION_CARD_HEIGHT * curScale) * 0.5
                + baseGap * gapFactor;
        }

        const baseAlpha = abs <= STATION_MAX_VISIBLE_OFFSET
            ? STATION_ALPHAS[Math.min(abs, STATION_ALPHAS.length - 1)]
            : 0;
        const outerEdge = dy + STATION_CARD_HEIGHT * scale * 0.5;
        const edgeClearance = halfSpan - outerEdge;
        const edgeFade = abs === 0
            ? 1
            : edgeClearance <= 0
                ? 0
                : Math.min(1, edgeClearance / 40);
        const alpha = baseAlpha * edgeFade;

        return {
            x: railX,
            y: centerY + sign * dy,
            transformScale: scale,
            alpha
        };
    }

    private formatTruncatedLabel(text: string, maxChars: number): string {
        if (text.length <= maxChars) {
            return text;
        }
        return `${text.slice(0, Math.max(1, maxChars - 1))}…`;
    }

    private syncMiniScrollbar(immediate: boolean) {
        const total = (G.musics || []).length;
        const showTrack = total > 1;
        this.miniScrollTrack.visible = showTrack;
        this.miniScrollThumb.visible = showTrack;
        this.trackCounterText.visible = total > 0;

        if (total <= 0) {
            return;
        }

        const currentNum = String(this.selected + 1).padStart(2, '0');
        const totalNum = String(total).padStart(2, '0');
        this.trackCounterText.text = `${currentNum} / ${totalNum}`;

        G.graphics.setPosition(this.miniScrollTrack, (w: number, h: number) => {
            const { trackX, trackTop, trackHeight } = this.getMiniScrollMetrics(w, h, total);
            this.miniScrollTrack.clear();
            this.miniScrollTrack.roundRect(trackX - 2, trackTop, 4, trackHeight, 2);
            this.miniScrollTrack.fill({ color: CYBER_THEME.panelBorderMuted, alpha: 0.34 });
            return { x: 0, y: 0 };
        });

        G.graphics.setPosition(this.trackCounterText, (w: number, h: number) => {
            const { trackX, trackTop } = this.getMiniScrollMetrics(w, h, total);
            return { x: trackX + 2, y: trackTop - 10 };
        });

        const drawThumb = (thumbHeight: number) => {
            this.miniScrollThumb.clear();
            this.miniScrollThumb.roundRect(-5, -3, 10, thumbHeight + 6, 5);
            this.miniScrollThumb.fill({ color: CYBER_THEME.railCyan, alpha: 0.22 });
            this.miniScrollThumb.roundRect(-2, 0, 4, thumbHeight, 2);
            this.miniScrollThumb.fill({ color: CYBER_THEME.railCyan, alpha: 0.96 });
        };

        const initialMetrics = this.getMiniScrollMetrics(G.viewport.width, G.viewport.height, total);
        drawThumb(initialMetrics.thumbHeight);

        const thumbSpec = (w: number, h: number) => {
            const metrics = this.getMiniScrollMetrics(w, h, total);
            return { x: metrics.trackX, y: metrics.thumbY };
        };

        if (immediate) {
            G.graphics.setPosition(this.miniScrollThumb, thumbSpec);
        } else {
            G.animation.set(this.miniScrollThumb, thumbSpec, 16);
        }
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

        const cardH = STATION_CARD_HEIGHT;
        const w = G.viewport.width;
        const h = G.viewport.height;
        const cardW = this.getStationCardWidth(w);
        const total = this.stationCards.length;

        for (const entry of this.stationCards) {
            const isSelected = entry.index === this.selected;
            const offset = entry.index - this.selected;
            const absOffset = Math.abs(offset);
            const targetLayout = this.computeStationLayout(offset, w, h);
            const connectorLen = isSelected
                ? 24
                : Math.round(36 / Math.max(0.4, targetLayout.transformScale));
            const music = musics[entry.index];

            entry.container.zIndex = total - absOffset;
            entry.cardBody.x = connectorLen;

            entry.bg.clear();
            entry.bg.roundRect(0, 0, cardW, cardH, 10);
            entry.bg.fill({
                color: isSelected ? CYBER_THEME.panelBgAlt : CYBER_THEME.panelBg,
                alpha: isSelected ? 0.94 : 0.82
            });
            entry.bg.stroke({
                width: isSelected ? 1.8 : 1,
                color: isSelected ? CYBER_THEME.railCyan : CYBER_THEME.panelBorderMuted,
                alpha: isSelected ? 0.98 : 0.78
            });
            if (isSelected) {
                entry.bg.roundRect(0, 12, 4, cardH - 24, 2).fill({ color: CYBER_THEME.railCyan, alpha: 1 });
            }

            // Station node anchored at (0, cardH * 0.5) on the vertical transit rail
            entry.node.clear();
            entry.node.moveTo(0, cardH * 0.5).lineTo(connectorLen, cardH * 0.5);
            entry.node.stroke({ width: isSelected ? 2 : 1, color: CYBER_THEME.railCyan, alpha: isSelected ? 0.9 : 0.42 });
            if (isSelected) {
                entry.node.circle(0, cardH * 0.5, 10).fill({ color: CYBER_THEME.railCyan, alpha: 0.25 });
                entry.node.circle(0, cardH * 0.5, 5.5).fill({ color: CYBER_THEME.railWhite, alpha: 1 });
            } else {
                entry.node.circle(0, cardH * 0.5, 4).fill({ color: CYBER_THEME.panelBg, alpha: 1 });
                entry.node.circle(0, cardH * 0.5, 4).stroke({ width: 1.5, color: CYBER_THEME.railCyan, alpha: 0.6 });
            }

            if (music) {
                const num = String(entry.index + 1).padStart(2, '0');
                const maxTitleChars = Math.max(16, Math.floor((cardW - (isSelected ? 116 : 44)) / 9.2));
                const maxMetaChars = Math.max(20, Math.floor((cardW - 44) / 7.2));
                entry.titleText.text = this.formatTruncatedLabel(`${num}.  ${music.name}`, maxTitleChars);
                entry.metaText.text = this.formatTruncatedLabel(`${music.artist}  ·  ${music.creator}`, maxMetaChars);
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

            const willBeVisible = targetLayout.alpha > 0.01;
            const wasVisible = entry.container.visible && entry.container.alpha > 0.01;
            entry.container.eventMode = targetLayout.alpha >= 0.14 ? 'static' : 'none';

            const posSpec = (vw: number, vh: number) => this.computeStationLayout(offset, vw, vh);

            if (immediate) {
                entry.container.visible = willBeVisible;
                G.graphics.setPosition(entry.container, posSpec);
            } else if (!wasVisible && !willBeVisible) {
                entry.container.visible = false;
                G.graphics.setPosition(entry.container, posSpec);
            } else {
                if (!wasVisible && willBeVisible) {
                    const entryStart = this.computeStationLayout(offset + (offset >= 0 ? 1 : -1), w, h);
                    entry.container.x = entryStart.x;
                    entry.container.y = entryStart.y;
                    entry.container.scale.set(entryStart.transformScale, entryStart.transformScale);
                    entry.container.alpha = 0;
                    entry.container.visible = true;
                } else {
                    entry.container.visible = true;
                }
                G.animation.set(entry.container, posSpec, 18, G.animation.EASE_OUT_EXPO, false, () => {
                    if (entry.container.alpha <= 0.01) {
                        entry.container.visible = false;
                    }
                });
            }
        }

        this.syncMiniScrollbar(immediate);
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

    private stepSelection(delta: -1 | 1) {
        if (!G.musics?.length) {
            return;
        }
        this.selected = (this.selected + delta + G.musics.length) % G.musics.length;
        G.audio.playSE('se/menu-cursor.mp3');
        this.syncSelectionVisuals(false);
    }

    private handleWheel(event: WheelEvent) {
        if (G.scene !== this || !G.musics?.length || G.nativeInputFocused) {
            return;
        }
        const target = event.target as HTMLElement | null;
        if (target?.closest('.bg-brightness-control, .mobile-keypad')) {
            return;
        }
        const deltaPx = event.deltaMode === 1
            ? event.deltaY * 40
            : event.deltaMode === 2
                ? event.deltaY * 400
                : event.deltaY;
        if (deltaPx === 0) {
            return;
        }
        event.preventDefault();

        const now = performance.now();
        if (now - this.lastWheelTime > 160 || Math.sign(deltaPx) !== Math.sign(this.wheelDeltaAccum)) {
            this.wheelDeltaAccum = 0;
        }
        this.lastWheelTime = now;

        // Discrete mouse wheel notch: 1 notch = 1 track
        if (Math.abs(deltaPx) >= 48) {
            if (now - this.lastNotchStepTime < 40) {
                return;
            }
            this.lastNotchStepTime = now;
            this.wheelDeltaAccum = 0;
            this.stepSelection(deltaPx > 0 ? 1 : -1);
            return;
        }

        // Precision trackpad: accumulate smooth delta until one step threshold
        this.wheelDeltaAccum += deltaPx;
        const stepThreshold = 56;
        if (Math.abs(this.wheelDeltaAccum) >= stepThreshold) {
            const dir: -1 | 1 = this.wheelDeltaAccum > 0 ? 1 : -1;
            this.wheelDeltaAccum -= dir * stepThreshold;
            this.stepSelection(dir);
        }
    }

    update() {
        if (!G.musics?.length) {
            return;
        }
        if (G.input.isPressed(G.input.ESC)) {
            this.goBack();
        } else if (G.input.isPressed(G.input.UP) || G.input.isPressed(G.input.LEFT)) {
            this.stepSelection(-1);
        } else if (G.input.isPressed(G.input.DOWN) || G.input.isPressed(G.input.RIGHT)) {
            this.stepSelection(1);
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
        window.removeEventListener('wheel', this.boundHandleWheel);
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
