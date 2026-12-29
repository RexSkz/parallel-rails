/**
 * Gaming scene (Cyber Transit HUD + Beat-Synced Kiai Time VFX + Adjustable Background Brightness)
 * @author Rex Zeng
 */

import { Container, Graphics, Text } from 'pixi.js';
import G from '../Global';
import { CYBER_THEME } from '../Theme';
import WindowHitObject from '../window/WindowHitObject';
import WindowTiming from '../window/WindowTiming';
import WindowHitScore from '../window/WindowHitScore';
import WindowKiaiVfx from '../window/WindowKiaiVfx';
import WindowRankGauge from '../window/WindowRankGauge';
import SceneBase from './SceneBase';
import SceneMusicSelect from './SceneMusicSelect';
import SceneScore from './SceneScore';
import type { BeatmapData, GameplayScoreState, HitInputState, MusicMeta, SceneDebugSnapshot, SoundHandle, TickCursor } from '../types';
import { loadBeatmap } from '../BeatmapApi';
import { getHitObjectEndTime1000, sanitizeBeatmapData } from '../gameplay/BeatmapSanitizer';
import { judgeHit, judgeSliderTail } from '../gameplay/GameHitJudge';
import { applyScore, calculateAccuracy, createScoreState } from '../gameplay/GameScoreTracker';
import type { GameplayReplay, ReplayInputEvent } from '../gameplay/GameplayReplay';

type PauseButtonEntry = {
    container: Container;
    bg: Graphics;
    chevron: Text;
    label: Text;
    hint: Text;
    accentColor: number;
    action: 'continue' | 'retry' | 'result' | 'select';
};

export default class SceneGaming extends SceneBase {
    static readonly sceneName = 'SceneGaming';
    musicId: number;
    music: MusicMeta;
    audio!: SoundHandle;
    audioUrl: string;
    bgUrl: string;
    prUrl: string;
    data: BeatmapData;
    hitIndex: number;
    scoreState: GameplayScoreState;
    timingWindow!: WindowTiming;
    hitScoreWindow!: WindowHitScore;
    hitObjectWindow!: WindowHitObject;
    kiaiVfx!: WindowKiaiVfx;
    rankGaugeWindow!: WindowRankGauge;
    dimOverlay!: Graphics;
    scoreText!: Text;
    accuracyText!: Text;
    comboText!: Text;
    comboPopScale: number;
    countDownTime!: number | null;
    timingCursor: TickCursor | null;
    activeSliderIndex: number | null;
    unsubscribeBrightness: (() => void) | null;
    paused: boolean;
    pausedAtTime: number;
    pauseSelectedIndex: number;
    pauseOverlay!: Container;
    pausePanel!: Container;
    pauseStatsText!: Text;
    pauseButtons: PauseButtonEntry[];
    skipDelayedAudioStop: boolean;
    isReplay: boolean;
    replay: GameplayReplay | null;
    replayCursor: number;
    replayGreenHeld: boolean;
    replayOrangeHeld: boolean;
    recordedEvents: ReplayInputEvent[];
    lastRecordedGreenHeld: boolean;
    lastRecordedOrangeHeld: boolean;

    constructor(musicId: number, replay: GameplayReplay | null = null) {
        super();
        this.musicId = musicId;
        this.replay = replay;
        this.isReplay = Boolean(replay);
        this.replayCursor = 0;
        this.replayGreenHeld = false;
        this.replayOrangeHeld = false;
        this.recordedEvents = [];
        this.lastRecordedGreenHeld = false;
        this.lastRecordedOrangeHeld = false;
        this.music = G.musics[musicId] as MusicMeta;
        this.audioUrl = `songs/${this.music.audio}`;
        this.bgUrl = `songs/${this.music.bg}`;
        this.prUrl = `songs/${this.music.pr}`;
        this.data = {
            artist: this.music.artist,
            name: this.music.name,
            creator: this.music.creator,
            timingPoints: [],
            hitObjects: [],
            currentTime: 0,
            duration: 1,
            playFromTime: -1,
            detail: 4,
            isEditMode: false
        };
        this.hitIndex = 0;
        this.scoreState = createScoreState();
        this.timingCursor = null;
        this.activeSliderIndex = null;
        this.comboPopScale = 1;
        this.unsubscribeBrightness = null;
        this.paused = false;
        this.pausedAtTime = 0;
        this.pauseSelectedIndex = 0;
        this.pauseButtons = [];
        this.skipDelayedAudioStop = false;
        this.resourceToLoad = {
            audio: [
                'se/menu-cursor.mp3',
                'se/menu-click.mp3',
                'se/menu-back.mp3',
                this.audioUrl
            ],
            graphics: [
                this.bgUrl
            ]
        };
    }

    async onInitialize() {
        G.audio.pauseBGM();
        this.audio = G.resource.audio(this.audioUrl);
        if (!this.audio) {
            window.Debug?.log('gameplay', 'Audio resource missing, aborting gameplay', { audioUrl: this.audioUrl });
            G.scene = new SceneMusicSelect();
            return;
        }
        // Background
        this.stage.addChild(G.graphics.createImage(this.bgUrl, (_w: number, _h: number, _self: any) => ({
            position: 'center',
            size: 'cover'
        })));
        // Adjustable background dim scrim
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

        // Kiai Time & hit VFX layer (behind rails/notes so note readability stays crystal-clear)
        this.kiaiVfx = new WindowKiaiVfx();
        this.addWindow(this.kiaiVfx);

        // Load beatmap (replay snapshot in replay mode; cloud first, static .pr fallback in live play)
        this.data.duration = this.audio.buffer.duration;
        if (this.replay) {
            const sanitized = sanitizeBeatmapData({
                ...this.data,
                timingPoints: this.replay.timingPoints.map(tp => ({ ...tp })),
                hitObjects: this.replay.hitObjects.map(obj => ({ ...obj })),
                duration: this.audio.buffer.duration
            });
            this.data.timingPoints = sanitized.timingPoints;
            this.data.hitObjects = sanitized.hitObjects;
            if (this.data.timingPoints.length > 0) {
                G.tick.tp = this.data.timingPoints;
                this.timingCursor = G.tick.createCursorByTime(0);
            }
        } else {
            const loaded = await loadBeatmap(this.music);
            if (loaded) {
                const sanitized = sanitizeBeatmapData({
                    ...this.data,
                    timingPoints: loaded.timingPoints,
                    hitObjects: loaded.hitObjects,
                    duration: this.audio.buffer.duration
                });
                this.data.timingPoints = sanitized.timingPoints;
                this.data.hitObjects = sanitized.hitObjects;
                if (this.data.timingPoints.length > 0) {
                    G.tick.tp = this.data.timingPoints;
                    this.timingCursor = G.tick.createCursorByTime(0);
                }
            } else {
                window.Debug?.log('gameplay', 'Failed to load beatmap file', {
                    artist: this.data.artist,
                    name: this.data.name
                });
            }
        }

        // Hit objects & rails
        this.hitObjectWindow = new WindowHitObject(this.data);
        this.addWindow(this.hitObjectWindow);

        // Judgement text, rank progress gauge & bottom timeline
        this.hitScoreWindow = new WindowHitScore();
        this.addWindow(this.hitScoreWindow);
        this.rankGaugeWindow = new WindowRankGauge(this.data.hitObjects.length);
        this.addWindow(this.rankGaugeWindow);
        this.timingWindow = new WindowTiming(0, this.data.duration);
        this.addWindow(this.timingWindow);

        // Cyber Transit top HUD (song pill, score, accuracy, combo)
        this.buildGameplayHud();
        this.buildPauseOverlay();

        // Make sure all hit objects' start position greater than 2000
        const firstHitObject = this.data.hitObjects[0] || null;
        if (firstHitObject && firstHitObject.pos1000 < 2000) {
            this.countDownTime = (firstHitObject.pos1000 - 2000) / 1000;
            this.hitObjectWindow.hitObjectStage.alpha = 0;
        } else {
            this.countDownTime = 1;
            this.hitObjectWindow.hitObjectStage.alpha = 1;
        }
    }

    private buildGameplayHud() {
        // Top-left frosted song pill
        const songPill = new Container();
        songPill.label = 'HUD_SONG_PILL';
        const songTitle = G.graphics.createText(`♪  ${this.music.artist} - ${this.music.name}`, {
            fontFamily: CYBER_THEME.fontSans,
            fontSize: 13,
            fontWeight: '600',
            fill: CYBER_THEME.textPrimary
        }, { x: 14, y: 10 });
        const pillW = Math.min(420, Math.max(180, songTitle.width + 28));
        const pillBg = new Graphics();
        pillBg.roundRect(0, 0, pillW, 36, 9);
        pillBg.fill({ color: CYBER_THEME.panelBg, alpha: 0.72 });
        pillBg.stroke({ width: 1, color: CYBER_THEME.panelBorder, alpha: 0.42 });
        songPill.addChild(pillBg);
        songPill.addChild(songTitle);
        G.graphics.setPosition(songPill, { x: 16, y: 14 });
        this.stage.addChild(songPill);

        if (this.isReplay) {
            const replayPill = new Container();
            replayPill.label = 'HUD_REPLAY_BADGE';
            const badgeText = G.graphics.createText('● REPLAY   ·   ESC PAUSE', {
                fontFamily: CYBER_THEME.fontMono,
                fontSize: 11,
                fontWeight: '700',
                letterSpacing: 1.4,
                fill: CYBER_THEME.textGold
            }, { x: 12, y: 7 });
            const badgeW = badgeText.width + 24;
            const badgeBg = new Graphics();
            badgeBg.roundRect(0, 0, badgeW, 28, 8);
            badgeBg.fill({ color: CYBER_THEME.panelBg, alpha: 0.82 });
            badgeBg.stroke({ width: 1.2, color: CYBER_THEME.bonusGold, alpha: 0.85 });
            replayPill.addChild(badgeBg);
            replayPill.addChild(badgeText);
            G.graphics.setPosition(replayPill, { x: 16, y: 58 });
            this.stage.addChild(replayPill);
        }

        // Top-right frosted score & accuracy card
        const scoreHud = new Container();
        scoreHud.label = 'HUD_SCORE_CARD';
        const hudW = 212;
        const hudH = 56;
        const scoreBg = new Graphics();
        scoreBg.roundRect(0, 0, hudW, hudH, 10);
        scoreBg.fill({ color: CYBER_THEME.panelBg, alpha: 0.72 });
        scoreBg.stroke({ width: 1, color: CYBER_THEME.panelBorder, alpha: 0.42 });
        scoreHud.addChild(scoreBg);

        const scoreLabel = G.graphics.createText('SCORE', {
            fontFamily: CYBER_THEME.fontMono,
            fontSize: 10,
            letterSpacing: 1.2,
            fill: CYBER_THEME.textMuted
        }, { x: 14, y: 9 });
        this.scoreText = G.graphics.createText('0000000', {
            fontFamily: CYBER_THEME.fontMono,
            fontSize: 20,
            fontWeight: '700',
            fill: CYBER_THEME.textPrimary
        }, { x: 14, y: 24 });

        const accLabel = G.graphics.createText('ACC', {
            fontFamily: CYBER_THEME.fontMono,
            fontSize: 10,
            letterSpacing: 1.2,
            fill: CYBER_THEME.textMuted
        }, { x: 138, y: 9 });
        this.accuracyText = G.graphics.createText('100.0%', {
            fontFamily: CYBER_THEME.fontMono,
            fontSize: 14,
            fontWeight: '700',
            fill: CYBER_THEME.textCyan
        }, { x: 138, y: 28 });

        scoreHud.addChild(scoreLabel);
        scoreHud.addChild(this.scoreText);
        scoreHud.addChild(accLabel);
        scoreHud.addChild(this.accuracyText);
        G.graphics.setPosition(scoreHud, (w: number) => ({ x: w - hudW - 16, y: 14 }));
        this.stage.addChild(scoreHud);

        // Live Combo text near judgement ring
        this.comboText = G.graphics.createText('', {
            fontFamily: CYBER_THEME.fontMono,
            fontSize: 15,
            fontWeight: '700',
            letterSpacing: 1.2,
            fill: CYBER_THEME.textCyan
        }, (_w: number, h: number) => ({
            x: G.constant.JUDGEMENT_LINE_LEFT,
            y: h * 0.5 + 52
        }));
        this.comboText.anchor.set(0.5, 0.5);
        this.stage.addChild(this.comboText);
    }

    private buildPauseOverlay() {
        this.pauseOverlay = new Container();
        this.pauseOverlay.label = 'PAUSE_OVERLAY';
        this.pauseOverlay.visible = false;

        // Fullscreen dark frosted scrim that intercepts clicks behind the modal
        const scrim = G.graphics.createRect({
            top: 0,
            left: 0,
            width: 9999,
            height: 9999,
            background: CYBER_THEME.bgDeep,
            opacity: 0.74
        });
        scrim.eventMode = 'static';
        this.pauseOverlay.addChild(scrim);

        const panelW = 368;
        const panelH = this.isReplay ? 422 : 356;
        this.pausePanel = new Container();
        this.pausePanel.label = 'PAUSE_PANEL';

        const panelBg = new Graphics();
        panelBg.roundRect(0, 0, panelW, panelH, 16);
        panelBg.fill({ color: CYBER_THEME.panelBg, alpha: 0.94 });
        panelBg.stroke({ width: 1.5, color: CYBER_THEME.panelBorder, alpha: 0.52 });
        // Top luminous accent bar
        panelBg.roundRect(24, 0, panelW - 48, 3, 2);
        panelBg.fill({ color: this.isReplay ? CYBER_THEME.bonusGold : CYBER_THEME.railCyan, alpha: 0.9 });
        this.pausePanel.addChild(panelBg);

        const titleText = G.graphics.createText(this.isReplay ? 'REPLAY PAUSED' : 'PAUSED', {
            fontFamily: CYBER_THEME.fontMono,
            fontSize: 28,
            fontWeight: '700',
            letterSpacing: 4,
            fill: this.isReplay ? CYBER_THEME.textGold : CYBER_THEME.textPrimary
        }, { x: panelW * 0.5, y: 28 });
        titleText.anchor.set(0.5, 0);
        this.pausePanel.addChild(titleText);

        const songLabel = G.graphics.createText(`${this.music.artist} - ${this.music.name}`, {
            fontFamily: CYBER_THEME.fontSans,
            fontSize: 13,
            fontWeight: '600',
            fill: CYBER_THEME.textCyan
        }, { x: panelW * 0.5, y: 66 });
        songLabel.anchor.set(0.5, 0);
        this.pausePanel.addChild(songLabel);

        this.pauseStatsText = G.graphics.createText('', {
            fontFamily: CYBER_THEME.fontMono,
            fontSize: 11,
            letterSpacing: 0.8,
            fill: CYBER_THEME.textMuted
        }, { x: panelW * 0.5, y: 88 });
        this.pauseStatsText.anchor.set(0.5, 0);
        this.pausePanel.addChild(this.pauseStatsText);

        const divider = new Graphics();
        divider.moveTo(28, 114).lineTo(panelW - 28, 114);
        divider.stroke({ width: 1, color: CYBER_THEME.panelBorderMuted, alpha: 0.7 });
        this.pausePanel.addChild(divider);

        const buttonSpecs: Array<{
            action: 'continue' | 'retry' | 'result' | 'select';
            label: string;
            hint: string;
            accentColor: number;
        }> = this.isReplay
            ? [
                { action: 'continue', label: 'Continue', hint: 'ESC', accentColor: CYBER_THEME.emerald },
                { action: 'retry', label: 'Restart Replay', hint: 'REPLAY', accentColor: CYBER_THEME.bonusGold },
                { action: 'result', label: 'Result Screen', hint: 'SCORE', accentColor: CYBER_THEME.railCyan },
                { action: 'select', label: 'Song select', hint: 'EXIT', accentColor: CYBER_THEME.danger }
            ]
            : [
                { action: 'continue', label: 'Continue', hint: 'ESC', accentColor: CYBER_THEME.emerald },
                { action: 'retry', label: 'Retry', hint: 'RESTART', accentColor: CYBER_THEME.amber },
                { action: 'select', label: 'Song select', hint: 'EXIT', accentColor: CYBER_THEME.danger }
            ];

        const btnW = panelW - 56;
        const btnH = 52;
        const btnGap = 14;
        const startY = 132;

        this.pauseButtons = [];
        buttonSpecs.forEach((spec, idx) => {
            const btnContainer = new Container();
            btnContainer.x = 28;
            btnContainer.y = startY + idx * (btnH + btnGap);
            btnContainer.eventMode = 'static';
            btnContainer.cursor = 'pointer';

            const bg = new Graphics();
            btnContainer.addChild(bg);

            const chevron = G.graphics.createText('▸', {
                fontFamily: CYBER_THEME.fontMono,
                fontSize: 16,
                fontWeight: '700',
                fill: CYBER_THEME.textPrimary
            }, { x: 18, y: btnH * 0.5 });
            chevron.anchor.set(0, 0.5);
            btnContainer.addChild(chevron);

            const label = G.graphics.createText(spec.label, {
                fontFamily: CYBER_THEME.fontSans,
                fontSize: 17,
                fontWeight: '600',
                fill: CYBER_THEME.textPrimary
            }, { x: 40, y: btnH * 0.5 });
            label.anchor.set(0, 0.5);
            btnContainer.addChild(label);

            const hint = G.graphics.createText(spec.hint, {
                fontFamily: CYBER_THEME.fontMono,
                fontSize: 11,
                fontWeight: '600',
                letterSpacing: 1,
                fill: CYBER_THEME.textMuted
            }, { x: btnW - 18, y: btnH * 0.5 });
            hint.anchor.set(1, 0.5);
            btnContainer.addChild(hint);

            btnContainer.on('pointerover', () => {
                if (this.paused && this.pauseSelectedIndex !== idx) {
                    this.pauseSelectedIndex = idx;
                    G.audio.playSE('se/menu-cursor.mp3');
                    this.refreshPauseButtons();
                }
            });
            btnContainer.on('pointertap', () => {
                if (this.paused) {
                    this.pauseSelectedIndex = idx;
                    this.activatePauseOption(idx);
                }
            });

            this.pausePanel.addChild(btnContainer);
            this.pauseButtons.push({
                container: btnContainer,
                bg,
                chevron,
                label,
                hint,
                accentColor: spec.accentColor,
                action: spec.action
            });
        });

        const footerHint = G.graphics.createText('ESC Resume   ·   ↑↓ Select   ·   ENTER Confirm', {
            fontFamily: CYBER_THEME.fontMono,
            fontSize: 11,
            fill: CYBER_THEME.textMuted
        }, { x: panelW * 0.5, y: panelH - 22 });
        footerHint.anchor.set(0.5, 0.5);
        this.pausePanel.addChild(footerHint);

        G.graphics.setPosition(this.pausePanel, (w: number, h: number) => ({
            x: Math.round((w - panelW) * 0.5),
            y: Math.round((h - panelH) * 0.5)
        }));

        this.pauseOverlay.addChild(this.pausePanel);
        this.stage.addChild(this.pauseOverlay);
        this.refreshPauseButtons();
    }

    private refreshPauseButtons() {
        const btnW = 368 - 56;
        const btnH = 52;
        this.pauseButtons.forEach((btn, idx) => {
            const selected = idx === this.pauseSelectedIndex;
            btn.bg.clear();
            btn.bg.roundRect(0, 0, btnW, btnH, 10);
            btn.bg.fill({
                color: selected ? btn.accentColor : CYBER_THEME.panelBgAlt,
                alpha: selected ? 0.18 : 0.72
            });
            btn.bg.stroke({
                width: selected ? 2 : 1,
                color: selected ? btn.accentColor : CYBER_THEME.panelBorderMuted,
                alpha: selected ? 0.95 : 0.55
            });
            if (selected) {
                btn.bg.roundRect(0, 8, 4, btnH - 16, 2);
                btn.bg.fill({ color: btn.accentColor, alpha: 0.98 });
            }
            btn.chevron.visible = selected;
            btn.chevron.style.fill = `#${btn.accentColor.toString(16).padStart(6, '0')}`;
            btn.label.style.fill = selected ? CYBER_THEME.textPrimary : CYBER_THEME.textSecondary;
            btn.hint.style.fill = selected ? CYBER_THEME.textPrimary : CYBER_THEME.textMuted;
        });
    }

    private enterPause() {
        if (this.paused) {
            return;
        }
        this.paused = true;
        this.pauseSelectedIndex = 0;
        if (this.countDownTime === null) {
            if (this.audio?.playing) {
                this.pausedAtTime = G.audio.getCurrentPlayTime(this.audio);
                this.audio.pause();
            } else {
                this.pausedAtTime = this.data.currentTime;
            }
        }
        this.pauseStatsText.text = `SCORE ${this.scoreText.text}   ·   ACC ${this.accuracyText.text}   ·   MAX COMBO ${this.scoreState.maxCombo}`;
        this.pauseOverlay.visible = true;
        this.refreshPauseButtons();
        G.audio.playSE('se/menu-back.mp3');
        G.mobileKeypad?.sync();
        window.Debug?.log('gameplay', 'Paused gameplay', { musicId: this.musicId, pausedAtTime: this.pausedAtTime });
    }

    private resumeFromPause() {
        if (!this.paused) {
            return;
        }
        this.paused = false;
        this.pauseOverlay.visible = false;
        G.audio.playSE('se/menu-click.mp3');
        if (this.countDownTime === null && this.audio) {
            this.audio.playFrom(this.pausedAtTime);
            this.audio.fadeIn(0);
        }
        G.mobileKeypad?.sync();
        window.Debug?.log('gameplay', 'Resumed gameplay', { musicId: this.musicId, resumedAtTime: this.pausedAtTime });
    }

    private activatePauseOption(index: number) {
        const entry = this.pauseButtons[index];
        if (!entry) {
            return;
        }
        if (entry.action === 'continue') {
            this.resumeFromPause();
            return;
        }
        if (entry.action === 'retry') {
            G.audio.playSE('se/menu-click.mp3');
            this.skipDelayedAudioStop = true;
            this.paused = false;
            if (this.audio) {
                this.audio.pause();
            }
            window.Debug?.log('gameplay', this.isReplay ? 'Restart replay from pause menu' : 'Retry song from pause menu', { musicId: this.musicId });
            G.scene = new SceneGaming(this.musicId, this.isReplay ? this.replay : null);
            return;
        }
        if (entry.action === 'result' && this.replay) {
            G.audio.playSE('se/menu-back.mp3');
            this.skipDelayedAudioStop = true;
            this.paused = false;
            if (this.audio) {
                this.audio.pause();
            }
            const summary = this.replay.summary;
            G.scene = new SceneScore(
                this.bgUrl,
                this.music,
                {},
                summary.hitResults,
                summary.score,
                summary.maxCombo,
                this.replay.hitObjects.length,
                this.replay
            );
            return;
        }
        G.audio.playSE('se/menu-back.mp3');
        this.skipDelayedAudioStop = true;
        this.paused = false;
        if (this.audio) {
            this.audio.pause();
        }
        window.Debug?.log('gameplay', 'Return to song select from pause menu', { musicId: this.musicId });
        G.scene = new SceneMusicSelect();
    }

    private updatePauseMenu() {
        if (G.input.isPressed(G.input.ESC)) {
            this.resumeFromPause();
            return;
        }
        if (G.input.isPressed(G.input.UP)) {
            this.pauseSelectedIndex = (this.pauseSelectedIndex + this.pauseButtons.length - 1) % this.pauseButtons.length;
            G.audio.playSE('se/menu-cursor.mp3');
            this.refreshPauseButtons();
            return;
        }
        if (G.input.isPressed(G.input.DOWN)) {
            this.pauseSelectedIndex = (this.pauseSelectedIndex + 1) % this.pauseButtons.length;
            G.audio.playSE('se/menu-cursor.mp3');
            this.refreshPauseButtons();
            return;
        }
        if (G.input.isPressed(G.input.ENTER) || G.input.isPressed(G.input.SPACE)) {
            this.activatePauseOption(this.pauseSelectedIndex);
        }
    }

    private updateHudReadout(isKiai: boolean) {
        this.scoreText.text = this.scoreState.currentScore.toString().padStart(7, '0');
        const accuracy = calculateAccuracy(this.scoreState.hitResults, 100);
        this.accuracyText.text = `${accuracy.toFixed(1)}%`;

        this.comboPopScale += (1 - this.comboPopScale) * 0.2;
        if (this.scoreState.currentCombo >= 2) {
            this.comboText.visible = true;
            this.comboText.text = `${this.scoreState.currentCombo} COMBO`;
            this.comboText.style.fill = isKiai ? CYBER_THEME.textGold : CYBER_THEME.textCyan;
            this.comboText.scale.set(this.comboPopScale, this.comboPopScale);
        } else {
            this.comboText.visible = false;
        }
    }

    private triggerVisualHitFeedback(judgement: number, objectColor?: number, isBonus = false, orbWeight = 1) {
        if (judgement <= 0) {
            return;
        }
        const activeY = this.hitObjectWindow.getRailY(0, G.viewport.height);
        const burstColor = isBonus
            ? CYBER_THEME.bonusGold
            : (objectColor === 1 ? CYBER_THEME.amber : CYBER_THEME.emerald);
        this.hitObjectWindow.pulseJudgementRing(burstColor);
        this.kiaiVfx.triggerHitBurst(G.constant.JUDGEMENT_LINE_LEFT, activeY, burstColor, isBonus);
        if (orbWeight > 0) {
            this.rankGaugeWindow.launchHitOrb(G.constant.JUDGEMENT_LINE_LEFT, activeY, burstColor, orbWeight);
        }
        this.comboPopScale = 1.24;
    }

    update() {
        if (this.paused) {
            this.updatePauseMenu();
            return;
        }
        if (G.input.isPressed(G.input.ESC)) {
            this.enterPause();
            return;
        }
        const audioOffsetSec = G.settings.getAudioOffsetMs() / 1000;
        let rawTime = 0;
        if (this.countDownTime === null) {
            rawTime = G.audio.getCurrentPlayTime(this.audio);
        } else if (this.countDownTime >= 0) {
            this.audio.playFrom(0);
            this.audio.fadeIn(0);
            this.countDownTime = null;
            rawTime = 0;
        } else if (this.countDownTime < 0) {
            rawTime = this.countDownTime;
            this.countDownTime += 1 / 60;
            if (this.countDownTime >= -1) {
                this.hitObjectWindow.hitObjectStage.alpha = 1;
            } else {
                this.hitObjectWindow.hitObjectStage.alpha = 2 + this.countDownTime;
            }
        }
        const time = rawTime - audioOffsetSec;
        if (this.countDownTime === null) {
            this.updateTimingCursor(Math.max(0, time * 1000));
        }

        const activeRailY = this.hitObjectWindow.getRailY(0, G.viewport.height);
        this.kiaiVfx.update(time * 1000, this.data.timingPoints, activeRailY, this.audio);
        const kiaiState = this.kiaiVfx.getState();

        this.hitObjectWindow.update(time, kiaiState);

        if (this.isReplay && this.replay) {
            const now1000 = time * 1000;
            let ended = false;
            while (this.replayCursor < this.replay.events.length && this.replay.events[this.replayCursor].time1000 <= now1000) {
                const ev = this.replay.events[this.replayCursor++];
                this.replayGreenHeld = ev.greenHeld;
                this.replayOrangeHeld = ev.orangeHeld;
                const replayInput: HitInputState = {
                    greenPressed: ev.greenPressed,
                    orangePressed: ev.orangePressed,
                    greenReleased: ev.greenReleased,
                    orangeReleased: ev.orangeReleased,
                    greenHeld: ev.greenHeld,
                    orangeHeld: ev.orangeHeld,
                    bonusPressed: ev.bonusPressed,
                    notePressed: ev.greenPressed || ev.orangePressed,
                    anyPressed: ev.greenPressed || ev.orangePressed || ev.bonusPressed
                };
                if (this.processGameplayStep(ev.time1000 / 1000, replayInput)) {
                    ended = true;
                    break;
                }
            }
            if (!ended) {
                const idleInput: HitInputState = {
                    greenPressed: false,
                    orangePressed: false,
                    greenReleased: false,
                    orangeReleased: false,
                    greenHeld: this.replayGreenHeld,
                    orangeHeld: this.replayOrangeHeld,
                    bonusPressed: false,
                    notePressed: false,
                    anyPressed: false
                };
                this.processGameplayStep(time, idleInput);
            }
        } else {
            const hitInput = this.getHitInputState();
            this.recordInputEventIfNeeded(time, hitInput);
            this.processGameplayStep(time, hitInput);
        }

        this.updateTimingWindow(kiaiState.isKiai);
        this.hitScoreWindow.update();
        this.rankGaugeWindow.update();
        this.updateHudReadout(kiaiState.isKiai);
    }

    private recordInputEventIfNeeded(time: number, hitInput: HitInputState) {
        const hasEdge = hitInput.anyPressed || hitInput.greenReleased || hitInput.orangeReleased;
        const heldChanged = hitInput.greenHeld !== this.lastRecordedGreenHeld || hitInput.orangeHeld !== this.lastRecordedOrangeHeld;
        if (!hasEdge && !heldChanged) {
            return;
        }
        this.lastRecordedGreenHeld = hitInput.greenHeld;
        this.lastRecordedOrangeHeld = hitInput.orangeHeld;
        this.recordedEvents.push({
            time1000: Math.round(time * 1000),
            greenPressed: hitInput.greenPressed,
            orangePressed: hitInput.orangePressed,
            greenReleased: hitInput.greenReleased,
            orangeReleased: hitInput.orangeReleased,
            bonusPressed: hitInput.bonusPressed,
            greenHeld: hitInput.greenHeld,
            orangeHeld: hitInput.orangeHeld
        });
    }

    private buildReplaySnapshot(): GameplayReplay {
        if (this.replay) {
            return this.replay;
        }
        const hitResultsCopy: Record<string, number> = { ...this.scoreState.hitResults };
        return {
            musicId: this.musicId,
            recordedAt: new Date().toISOString(),
            timingPoints: this.data.timingPoints.map(tp => ({ ...tp })),
            hitObjects: this.data.hitObjects.map(obj => ({ ...obj })),
            events: this.recordedEvents.slice(),
            summary: {
                score: this.scoreState.currentScore,
                maxCombo: this.scoreState.maxCombo,
                accuracy: calculateAccuracy(hitResultsCopy, 0),
                hitResults: hitResultsCopy
            }
        };
    }

    private processGameplayStep(time: number, hitInput: HitInputState): boolean {
        const hitObject = this.data.hitObjects[this.hitIndex] || null;
        const imminentNote = hitObject !== null && Math.abs(time * 1000 - hitObject.pos1000) <= 160;
        const gameplayInputEnabled = this.hitObjectWindow.canAcceptGameplayInput(time * 1000) || imminentNote;
        const isIncomingSlider = hitObject?.type === 1 && Math.abs(time * 1000 - hitObject.pos1000) <= 240;

        const hitObjectSoundEnabled = G.settings.shouldPlayHitObjectSound();

        if (gameplayInputEnabled && hitInput.greenPressed) {
            if (hitObjectSoundEnabled) {
                G.audio.playHitSound(isIncomingSlider && hitObject?.color === 1 ? 'slider' : 'orange');
            }
            this.hitObjectWindow.pulseJudgementRing(CYBER_THEME.amber);
        } else if (gameplayInputEnabled && hitInput.orangePressed) {
            if (hitObjectSoundEnabled) {
                G.audio.playHitSound(isIncomingSlider && hitObject?.color === 0 ? 'slider' : 'green');
            }
            this.hitObjectWindow.pulseJudgementRing(CYBER_THEME.emerald);
        } else if (gameplayInputEnabled && hitInput.bonusPressed) {
            if (hitObjectSoundEnabled) {
                G.audio.playHitSound('bonus');
            }
            this.hitObjectWindow.pulseJudgementRing(CYBER_THEME.bonusGold);
        }

        const effectiveInput: HitInputState = gameplayInputEnabled ? hitInput : {
            ...hitInput,
            greenPressed: false,
            orangePressed: false,
            greenReleased: false,
            orangeReleased: false,
            greenHeld: false,
            orangeHeld: false,
            bonusPressed: false,
            notePressed: false,
            anyPressed: false
        };

        if (this.activeSliderIndex !== null) {
            const activeSliderObject = this.data.hitObjects[this.activeSliderIndex] || null;
            const sliderTailResult = activeSliderObject
                ? judgeSliderTail(activeSliderObject, time, effectiveInput)
                : null;
            if (sliderTailResult) {
                if (sliderTailResult.judgement > 0 && hitObjectSoundEnabled) {
                    G.audio.playHitSound('sliderRelease');
                }
                this.hitObjectWindow.objectHit(this.activeSliderIndex, sliderTailResult.judgement);
                this.hitScoreWindow.objectHit(
                    sliderTailResult.judgement,
                    sliderTailResult.type === '300g' ? '300g' : undefined
                );
                this.triggerVisualHitFeedback(sliderTailResult.judgement, activeSliderObject?.color, false, 0.5);
                this.updateRecords(Math.max(sliderTailResult.judgement, 0), sliderTailResult.type, Math.trunc(time * 1000));
                if (sliderTailResult.consumeObject !== false) {
                    const sliderSprite = this.hitObjectWindow.hitObjectSpriteList[this.activeSliderIndex];
                    if (sliderSprite) {
                        sliderSprite.hitDone = true;
                    }
                    this.hitIndex = this.activeSliderIndex + 1;
                    this.activeSliderIndex = null;
                }
            }
            return false;
        }

        const result = judgeHit(hitObject, time, effectiveInput);
        if (hitObject && result && this.hitIndex < this.data.hitObjects.length) {
            window.Debug?.log('gameplay-hit', `Judged ${result.type}`, {
                objectIndex: this.hitIndex,
                judgement: result.judgement,
                type: result.type,
                timing: result.context,
                cursor: this.timingCursor ? {
                    timingPointIndex: this.timingCursor.timingPointIndex,
                    tickIndex: this.timingCursor.tickIndex,
                    startTime: this.timingCursor.startTime,
                    endTime: this.timingCursor.endTime,
                    mod: this.timingCursor.mod
                } : null
            });
            if (result.showFeedback !== false) {
                const isSliderHead = hitObject.type === 1 && result.judgement > 0 && result.consumeObject === false;
                if (isSliderHead) {
                    this.hitObjectWindow.markSliderHeadHit(this.hitIndex);
                } else {
                    this.hitObjectWindow.objectHit(this.hitIndex, result.judgement);
                }
                const scoreTextKey = hitObject.type === 2 && result.judgement > 0
                    ? 'bonus'
                    : (result.type === '300g' ? '300g' : undefined);
                this.hitScoreWindow.objectHit(result.judgement, scoreTextKey);
                this.triggerVisualHitFeedback(result.judgement, hitObject.color, hitObject.type === 2, isSliderHead ? 0.5 : 1);
            }
            this.updateRecords(Math.max(result.judgement, 0), result.type, Math.trunc(time * 1000), Boolean(result.preserveCombo));
            if (hitObject.type === 2) {
                this.hitObjectWindow.beginRailSwitch(hitObject, hitObject.pos1000);
            }
            if (hitObject.type === 1 && result.judgement > 0 && result.consumeObject === false) {
                this.activeSliderIndex = this.hitIndex;
            } else {
                ++this.hitIndex;
            }
        } else if (!hitObject) {
            const lastHitObject = this.data.hitObjects[this.hitIndex - 1] || null;
            const endTime1000 = getHitObjectEndTime1000(lastHitObject);
            if (!lastHitObject || time * 1000 > endTime1000 + 1000) {
                const replay = this.buildReplaySnapshot();
                window.Debug?.log('gameplay', this.isReplay ? 'Finished replay and returning to result scene' : 'Finished song and entering result scene', {
                    score: this.scoreState.currentScore,
                    maxCombo: this.scoreState.maxCombo,
                    recordedEvents: replay.events.length
                });
                G.scene = new SceneScore(
                    this.bgUrl,
                    this.music,
                    this.scoreState.scorePoints,
                    this.scoreState.hitResults,
                    this.scoreState.currentScore,
                    this.scoreState.maxCombo,
                    this.data.hitObjects.length,
                    replay
                );
                return true;
            }
        }
        return false;
    }

    updateTimingWindow(isKiai = false) {
        if (this.audio?.playing) {
            this.data.currentTime = G.audio.getCurrentPlayTime(this.audio);
        }
        this.timingWindow.update(this.data.currentTime, isKiai);
    }

    updateRecords(score: number, type: string, currentTime: number, preserveCombo = false) {
        applyScore(this.scoreState, score, type, currentTime, preserveCombo);
    }

    updateTimingCursor(currentTime1000: number) {
        if (!this.data.timingPoints.length) {
            this.timingCursor = null;
            return;
        }
        if (!this.timingCursor) {
            this.timingCursor = G.tick.createCursorByTime(currentTime1000);
            return;
        }
        while (this.timingCursor && currentTime1000 >= this.timingCursor.endTime) {
            this.timingCursor = G.tick.nextCursor(this.timingCursor);
        }
        while (this.timingCursor && currentTime1000 < this.timingCursor.startTime) {
            this.timingCursor = G.tick.prevCursor(this.timingCursor, true);
        }
    }

    getHitInputState(): HitInputState {
        const greenPressed = Boolean(G.input.isPressed(G.input.F) || G.input.isPressed(G.input.J));
        const orangePressed = Boolean(G.input.isPressed(G.input.D) || G.input.isPressed(G.input.K));
        const greenReleased = Boolean(G.input.isReleased(G.input.F) || G.input.isReleased(G.input.J));
        const orangeReleased = Boolean(G.input.isReleased(G.input.D) || G.input.isReleased(G.input.K));
        const greenHeld = Boolean(G.input.isRepeated(G.input.F) || G.input.isRepeated(G.input.J));
        const orangeHeld = Boolean(G.input.isRepeated(G.input.D) || G.input.isRepeated(G.input.K));
        const bonusPressed = Boolean(G.input.isPressed(G.input.SPACE));
        const notePressed = greenPressed || orangePressed;
        return {
            greenPressed,
            orangePressed,
            greenReleased,
            orangeReleased,
            greenHeld,
            orangeHeld,
            bonusPressed,
            notePressed,
            anyPressed: notePressed || bonusPressed
        };
    }

    onResize() {
        const currentTime = this.paused && this.countDownTime === null ? this.pausedAtTime : this.data.currentTime;
        const activeRailY = this.hitObjectWindow?.getRailY(0, G.viewport.height) ?? (G.viewport.height * 0.5);
        this.kiaiVfx?.update(currentTime * 1000, this.data.timingPoints, activeRailY, this.paused ? null : this.audio);
        this.hitObjectWindow?.refreshCurrentLayout();
        this.rankGaugeWindow?.repaint();
        this.timingWindow?.update(currentTime, Boolean(this.kiaiVfx?.getState().isKiai));
    }

    onTerminate() {
        this.unsubscribeBrightness?.();
        this.unsubscribeBrightness = null;
        if (this.audio) {
            if (this.skipDelayedAudioStop || this.paused) {
                this.audio.pause();
            } else {
                this.audio.fadeOut(0.5);
                setTimeout(() => this.audio.pause(), 500);
            }
        }
    }

    debugSnapshot(): SceneDebugSnapshot {
        return {
            ...super.debugSnapshot(),
            scene: this.getSceneName(),
            summary: this.debugSummary(),
            beatmap: {
                artist: this.data.artist,
                name: this.data.name,
                hitObjects: this.data.hitObjects.length,
                timingPoints: this.data.timingPoints.length
            },
            playback: {
                currentTime: Number(this.data.currentTime.toFixed(3)),
                duration: Number(this.data.duration.toFixed(3)),
                audioOffsetMs: G.settings.getAudioOffsetMs(),
                hitObjectSoundsEnabled: G.settings.shouldPlayHitObjectSound(),
                audioPlaying: Boolean(this.audio?.playing),
                countDownTime: this.countDownTime === null ? null : Number(this.countDownTime.toFixed(3))
            },
            timing: this.timingCursor ? {
                cursor: {
                    timingPointIndex: this.timingCursor.timingPointIndex,
                    tickIndex: this.timingCursor.tickIndex,
                    startTime: this.timingCursor.startTime,
                    endTime: this.timingCursor.endTime,
                    metronome: this.timingCursor.metronome,
                    divisor: this.timingCursor.divisor,
                    mod: this.timingCursor.mod
                }
            } : null,
            scoring: {
                hitIndex: this.hitIndex,
                score: this.scoreState.currentScore,
                combo: this.scoreState.currentCombo,
                maxCombo: this.scoreState.maxCombo,
                hitResults: this.scoreState.hitResults
            },
            nextObject: this.data.hitObjects[this.hitIndex] || null
        };
    }

    protected debugSummary(): string[] {
        return [
            `time=${this.data.currentTime.toFixed(3)} / ${this.data.duration.toFixed(3)}`,
            `hitIndex=${this.hitIndex}/${this.data.hitObjects.length}`,
            `score=${this.scoreState.currentScore}, combo=${this.scoreState.currentCombo}, maxCombo=${this.scoreState.maxCombo}`,
            `kiai=${Boolean(this.kiaiVfx?.getState().isKiai)}, brightness=${Math.round(G.settings.getBgBrightness() * 100)}%`
        ];
    }
}
