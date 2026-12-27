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
import { applyScore, createScoreState } from '../gameplay/GameScoreTracker';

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

    constructor(musicId: number) {
        super();
        this.musicId = musicId;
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
        this.resourceToLoad = {
            audio: [
                'se/hit-00.mp3',
                'se/hit-01.mp3',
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

        // Load beatmap (cloud first, static .pr fallback)
        this.data.duration = this.audio.buffer.duration;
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

    private updateHudReadout(isKiai: boolean) {
        this.scoreText.text = this.scoreState.currentScore.toString().padStart(7, '0');

        const hits = this.scoreState.hitResults;
        const totalJudged = Object.values(hits).reduce((sum, v) => sum + v, 0);
        const accuracy = totalJudged <= 0
            ? 100
            : Math.min(100, (
                ((hits['50'] || 0) * 50
                + (hits['100'] || 0) * 100
                + (hits['200'] || 0) * 200
                + ((hits['300'] || 0) + (hits['300g'] || 0)) * 300)
                / (totalJudged * 300) * 100
            ));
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
        const activeY = this.hitObjectWindow.getRailY(0, window.innerHeight);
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
        if (G.input.isPressed(G.input.ESC)) {
            G.audio.playSE('se/menu-back.mp3');
            window.Debug?.log('gameplay', 'Exit gameplay scene via ESC', { musicId: this.musicId });
            G.scene = new SceneMusicSelect();
        }
        let time = 0;
        if (this.countDownTime === null) {
            time = G.audio.getCurrentPlayTime(this.audio);
            this.updateTimingCursor(time * 1000);
        } else if (this.countDownTime >= 0) {
            this.audio.playFrom(0);
            this.audio.fadeIn(0);
            this.countDownTime = null;
            this.updateTimingCursor(0);
        } else if (this.countDownTime < 0) {
            time = this.countDownTime;
            this.countDownTime += 1 / 60;
            if (this.countDownTime >= -1) {
                this.hitObjectWindow.hitObjectStage.alpha = 1;
            } else {
                this.hitObjectWindow.hitObjectStage.alpha = 2 + this.countDownTime;
            }
        }

        const activeRailY = this.hitObjectWindow.getRailY(0, window.innerHeight);
        this.kiaiVfx.update(time * 1000, this.data.timingPoints, activeRailY);
        const kiaiState = this.kiaiVfx.getState();

        this.hitObjectWindow.update(time, kiaiState);
        const hitObject = this.data.hitObjects[this.hitIndex] || null;
        const imminentNote = hitObject !== null && Math.abs(time * 1000 - hitObject.pos1000) <= 160;
        const gameplayInputEnabled = this.hitObjectWindow.canAcceptGameplayInput(time * 1000) || imminentNote;
        const hitInput = this.getHitInputState();
        const isIncomingSlider = hitObject?.type === 1 && Math.abs(time * 1000 - hitObject.pos1000) <= 240;

        if (gameplayInputEnabled && hitInput.greenPressed) {
            G.audio.playHitSound(isIncomingSlider && hitObject?.color === 1 ? 'slider' : 'orange');
            this.hitObjectWindow.pulseJudgementRing(CYBER_THEME.amber);
        } else if (gameplayInputEnabled && hitInput.orangePressed) {
            G.audio.playHitSound(isIncomingSlider && hitObject?.color === 0 ? 'slider' : 'green');
            this.hitObjectWindow.pulseJudgementRing(CYBER_THEME.emerald);
        } else if (gameplayInputEnabled && hitInput.bonusPressed) {
            G.audio.playHitSound('bonus');
            this.hitObjectWindow.pulseJudgementRing(CYBER_THEME.bonusGold);
        }

        if (this.activeSliderIndex !== null) {
            const activeSliderObject = this.data.hitObjects[this.activeSliderIndex] || null;
            const sliderTailResult = activeSliderObject
                ? judgeSliderTail(activeSliderObject, time, gameplayInputEnabled ? hitInput : {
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
                })
                : null;
            if (sliderTailResult) {
                if (sliderTailResult.judgement > 0) {
                    G.audio.playHitSound('sliderRelease');
                }
                this.hitObjectWindow.objectHit(this.activeSliderIndex, sliderTailResult.judgement);
                this.hitScoreWindow.objectHit(sliderTailResult.judgement);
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
            this.updateTimingWindow(kiaiState.isKiai);
            this.hitScoreWindow.update();
            this.rankGaugeWindow.update();
            this.updateHudReadout(kiaiState.isKiai);
            return;
        }
        const result = judgeHit(hitObject, time, gameplayInputEnabled ? hitInput : {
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
        });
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
                this.hitScoreWindow.objectHit(result.judgement, hitObject.type === 2 && result.judgement > 0 ? 'bonus' : undefined);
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
                window.Debug?.log('gameplay', 'Finished song and entering result scene', {
                    score: this.scoreState.currentScore,
                    maxCombo: this.scoreState.maxCombo,
                    timingCursor: this.timingCursor ? {
                        timingPointIndex: this.timingCursor.timingPointIndex,
                        tickIndex: this.timingCursor.tickIndex,
                        startTime: this.timingCursor.startTime,
                        endTime: this.timingCursor.endTime,
                        mod: this.timingCursor.mod
                    } : null
                });
                G.scene = new SceneScore(this.bgUrl, this.music, this.scoreState.scorePoints, this.scoreState.hitResults, this.scoreState.currentScore, this.scoreState.maxCombo, this.data.hitObjects.length);
            }
        }
        this.updateTimingWindow(kiaiState.isKiai);
        this.hitScoreWindow.update();
        this.rankGaugeWindow.update();
        this.updateHudReadout(kiaiState.isKiai);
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

    onTerminate() {
        this.unsubscribeBrightness?.();
        this.unsubscribeBrightness = null;
        if (this.audio) {
            this.audio.fadeOut(0.5);
            setTimeout(() => this.audio.pause(), 500);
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
