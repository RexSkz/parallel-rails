/**
 * Editor scene
 * @author Rex Zeng
 */

import { Graphics } from 'pixi.js';
import G from '../Global';
import { CYBER_THEME } from '../Theme';
import { loadBeatmap } from '../BeatmapApi';
import EditorCloudBar from '../EditorCloudBar';
import { appendTimingPointEditingWindow, formatTime } from '../Functions';
import {
    formatVelocityMultiplierLabel,
    sanitizeBeatmapData,
    sanitizeVelocityMultiplier
} from '../gameplay/BeatmapSanitizer';
import WindowHelp from '../window/WindowHelp';
import WindowHitObject from '../window/WindowHitObject';
import WindowKeyState from '../window/WindowKeyState';
import WindowKiaiVfx from '../window/WindowKiaiVfx';
import WindowTimeRuler from '../window/WindowTimeRuler';
import WindowTiming from '../window/WindowTiming';
import SceneBase from './SceneBase';
import SceneMusicSelect from './SceneMusicSelect';
import type { BeatmapData, MusicMeta, SceneDebugSnapshot, SoundHandle, TickCursor, TimingEditorWindow, TimingPoint } from '../types';
import SceneEditorCommandHistory from './SceneEditorCommandHistory';
import { runSceneEditorCommands } from './SceneEditorCommands';
import { syncTimingPointDetailForm } from './SceneEditorUiCommands';

function formatTimingPointRows(timingPoints: TimingPoint[], selectedIndex = 0) {
    return timingPoints.map((item, index) => {
        const kiai = item.kiai ? 'Yes' : '';
        const selectedAttr = index === selectedIndex ? ' class="selected" aria-selected="true"' : '';
        const posDisplay = item.inferred ? 'Start' : formatTime(Math.max(0, item.pos1000) / 1000);
        const velocityDisplay = formatVelocityMultiplierLabel(item.velocityMultiplier);
        return [
            `<tr${selectedAttr}>`,
            `<td><button id="timing-point-remove" ${item.inferred ? 'disabled' : ''}>${item.inferred ? 'Inferred' : 'Remove'}</button></td>`,
            `<td>${posDisplay}</td>`,
            `<td>${item.bpm1000 / 1000}</td>`,
            `<td>${velocityDisplay}</td>`,
            `<td>${item.metronome}/4</td>`,
            `<td>${kiai}</td>`,
            '</tr>'
        ].join('');
    }).join('');
}

export default class SceneEditor extends SceneBase {
    static readonly sceneName = 'SceneEditor';
    name: string;
    musicId: number;
    music: MusicMeta;
    audio!: SoundHandle;
    audioUrl: string;
    bgUrl: string;
    prUrl: string;
    data: BeatmapData;
    storageKey: string;
    uncached: boolean;
    cloudVersion: number | null;
    cloudSource: 'cloud' | 'static';
    cloudBar: EditorCloudBar | null;
    atEdge: boolean;
    currentMode: string;
    timeRulerWindow!: WindowTimeRuler;
    timingWindow!: WindowTiming;
    tpWindow!: TimingEditorWindow;
    hitObjectWindow!: WindowHitObject;
    kiaiVfx!: WindowKiaiVfx;
    dimOverlay!: Graphics;
    unsubscribeBrightness: (() => void) | null;
    helpWindow!: WindowHelp;
    keyStateWindow!: WindowKeyState;
    pos!: TickCursor;
    commandHistory: SceneEditorCommandHistory;
    leftScrubStartedAt: number;
    leftScrubLastStepAt: number;
    rightScrubStartedAt: number;
    rightScrubLastStepAt: number;
    sliderAdjustStartedAt: number;
    sliderAdjustLastStepAt: number;
    lastPlaybackAudioTime1000: number | null;
    private playbackPreRoll: { startPerfMs: number; startLogicalTime: number; startAudioAtLogical: number } | null;
    private playbackTail: { startPerfMs: number; startLogicalTime: number } | null;

    constructor(musicId: number) {
        super();
        this.name = 'editor';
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
            playFromTime: 0,
            detail: 4,
            isEditMode: true
        };
        this.storageKey = `${this.music.creator}-${this.music.artist}-${this.music.name}-${this.music.version}`;
        this.uncached = false;
        this.cloudVersion = null;
        this.cloudSource = 'static';
        this.cloudBar = null;
        this.atEdge = false;
        this.currentMode = 'hitObject';
        this.commandHistory = new SceneEditorCommandHistory();
        this.leftScrubStartedAt = 0;
        this.leftScrubLastStepAt = 0;
        this.rightScrubStartedAt = 0;
        this.rightScrubLastStepAt = 0;
        this.sliderAdjustStartedAt = 0;
        this.sliderAdjustLastStepAt = 0;
        this.lastPlaybackAudioTime1000 = null;
        this.playbackPreRoll = null;
        this.playbackTail = null;
        this.unsubscribeBrightness = null;
        this.resourceToLoad = {
            audio: [
                'se/metronome-1.mp3',
                'se/metronome-2.mp3',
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
            window.Debug?.log('editor', 'Audio resource missing, aborting editor', { audioUrl: this.audioUrl });
            G.scene = new SceneMusicSelect();
            return;
        }
        this.stage.addChild(G.graphics.createImage(this.bgUrl, (_w: number, _h: number, _self: any) => ({
            position: 'center',
            size: 'cover'
        })));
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
        this.kiaiVfx = new WindowKiaiVfx();
        this.addWindow(this.kiaiVfx);
        this.timingWindow = new WindowTiming(0, this.data.duration = this.audio.buffer.duration);
        this.addWindow(this.timingWindow);
        const loaded = await loadBeatmap(this.music);
        if (loaded) {
            const sanitized = sanitizeBeatmapData({
                ...this.data,
                timingPoints: loaded.timingPoints,
                hitObjects: loaded.hitObjects,
                duration: this.audio.buffer.duration
            });
            this.data = sanitized;
            this.cloudVersion = loaded.version;
            this.cloudSource = loaded.source;
        } else {
            window.Debug?.log('editor', 'Failed to load beatmap file', {
                artist: this.data.artist,
                name: this.data.name
            });
        }
        this.cloudBar = new EditorCloudBar(this);
        const updateTimingPoint = (t: TimingPoint[]) => { this.data.timingPoints = t; };
        const updateDivisor = (t: number) => {
            if (G.tick.divisor !== t) {
                G.tick.divisor = t;
                this.timeRulerWindow.repaintAllTimingPoints(this.data.currentTime * 1000);
            }
        };
        this.tpWindow = appendTimingPointEditingWindow(updateTimingPoint, updateDivisor);
        this.tpWindow.style.opacity = '0';
        this.tpWindow.style.visibility = 'hidden';
        this.hitObjectWindow = new WindowHitObject(this.data);
        this.addWindow(this.hitObjectWindow);
        // Layer the top DAW ruler + header text + key-state pill ABOVE hitObjectWindow
        // so scrolling rails, notes, and bonus curves never cross over the mini overview track.
        this.addWindow(this.timeRulerWindow = new WindowTimeRuler());
        this.stage.addChild(G.graphics.createText(`EDITING // ${this.music.artist} - ${this.music.name}\n[H] Help  ·  [\`] Timing  ·  [SPACE] Play/Pause`, {
            fontFamily: CYBER_THEME.fontMono,
            fontSize: 12,
            fill: CYBER_THEME.textCyan
        }, { x: 18, y: 10 }));
        this.keyStateWindow = new WindowKeyState();
        this.addWindow(this.keyStateWindow);
        this.helpWindow = new WindowHelp([
            '      H: Toggle this window.',
            '      T: Timing current timing object\'s BPM.',
            '      `: Toggle timing point editing window.',
            ' Timing panel Add/Remove buttons are undoable.',
            ' Timing panel Apply button is undoable.',
            ' F/J or D/K + arrow: Add slider on current rail.',
            '   F, J: Add orange note.',
            '   D, K: Add green note.',
            'Ctrl+SPACE: Add bonus switch object.',
            'Alt+LEFT/RIGHT: normal note -> slider, or adjust slider/bonus duration.',
            'Alt+UP/DOWN: adjust bonus delta.',
            '    DEL: Delete current hit object.',
            ' Ctrl+Z: Undo last beatmap command.',
            ' Ctrl+Y: Redo last undone beatmap command.',
            '   LEFT: Time back (SHIFT: 10x, CTRL: in millisecond unit).',
            '  RIGHT: Time move (SHIFT: 10x, CTRL: in millisecond unit).',
            '   HOME: Jump to music start.',
            '    END: Jump to music end.',
            '  SPACE: Toggle play / pause.',
            'Ctrl+Shift+D: Toggle debug HUD.',
            'Ctrl+Shift+J: Open runtime debug snapshot.',
            '    ESC: Return to music select scene or cancel slider edition.'
        ], 'left', () => {
            this.helpWindow.stage.visible = false;
            this.tpWindow.style.display = 'block';
            G.mobileKeypad?.sync();
        });
        this.addWindow(this.helpWindow);
        const savedData = localStorage.getItem(this.storageKey);
        if (savedData) {
            const parsed = JSON.parse(savedData) as { time: string; data: any };
            if (confirm(`Found cached data at ${parsed.time}, would you like to load it?`)) {
                this.data = sanitizeBeatmapData({ ...parsed.data, duration: this.audio.buffer.duration, isEditMode: true });
                this.updateFromCachedData();
                localStorage.removeItem(this.storageKey);
                window.Debug?.log('editor', 'Restored beatmap from local cache', { storageKey: this.storageKey });
                alert('Data loaded, cache has been erased, you have to press Ctrl+S to cache it again.');
            } else {
                if (confirm('Would you like to erase this cache?')) {
                    localStorage.removeItem(this.storageKey);
                    window.Debug?.log('editor', 'Removed local beatmap cache', { storageKey: this.storageKey });
                    alert('Cached data has been erased.');
                }
                this.updateFromCachedData();
            }
        } else {
            this.updateFromCachedData();
        }
    }

    update() {
        if (this.data.currentTime >= this.data.duration) {
            if (this.isPlaybackActive()) {
                this.pausePlayback();
            }
            this.data.currentTime = this.data.duration;
        }
        if (this.isPlaybackActive() && this.pos && this.data.currentTime * 1000 >= this.pos.endTime) {
            this.pos = G.tick.nextCursor(this.pos, Boolean(G.input.isRepeated(G.input.CTRL)));
            if (this.tpWindow.style.opacity === '1') {
                const index = this.pos.mod;
                if (index.divisor === 0) {
                    const soundName = (index.tick === 0) ? 2 : 1;
                    G.audio.playSE(`se/metronome-${soundName}.mp3`);
                }
            }
        }
        if (this.isPlaybackActive()) {
            this.timeRulerWindow.paintTpRightTo(this.data.currentTime * 1000);
        }
        if (!this.pos) {
            this.updateTimingWindow();
            this.keyStateWindow.update();
            return;
        }
        this.updateInputs();
        this.updatePlayFromTime();
        const activeRailY = this.hitObjectWindow.getRailY(0, G.viewport.height);
        this.kiaiVfx.update(this.data.currentTime * 1000, this.data.timingPoints, activeRailY, this.audio);
        const kiaiState = this.kiaiVfx.getState();
        this.updateTimingWindow(kiaiState.isKiai);
        this.timeRulerWindow.renderMiniHitObjects(this.data.currentTime * 1000, this.data.hitObjects);
        this.updatePlaybackHitSounds();
        this.hitObjectWindow.update(this.data.currentTime, kiaiState);
        this.keyStateWindow.update();
        this.cloudBar?.syncStatus();
    }

    onResize() {
        const currentTime1000 = this.data.currentTime * 1000;
        const activeRailY = this.hitObjectWindow?.getRailY(0, G.viewport.height) ?? (G.viewport.height * 0.5);
        this.kiaiVfx?.update(currentTime1000, this.data.timingPoints, activeRailY, this.audio);
        this.timeRulerWindow?.repaintAllTimingPoints(currentTime1000);
        this.timeRulerWindow?.renderMiniHitObjects(currentTime1000, this.data.hitObjects);
        this.hitObjectWindow?.refreshCurrentLayout();
        this.timingWindow?.update(this.data.currentTime, Boolean(this.kiaiVfx?.getState().isKiai));
    }

    onTerminate() {
        this.playbackPreRoll = null;
        this.playbackTail = null;
        this.unsubscribeBrightness?.();
        this.unsubscribeBrightness = null;
        this.cloudBar?.destroy();
        this.cloudBar = null;
        if (this.audio) {
            this.audio.fadeOut(0.5);
        }
        this.tpWindow?.destroy();
        setTimeout(() => this.audio?.pause(), 500);
    }

    saveToCloud() {
        void this.cloudBar?.triggerSave();
    }

    updateFromCachedData() {
        this.data = sanitizeBeatmapData({ ...this.data, duration: this.audio.buffer.duration, isEditMode: true });
        G.tick.tp = this.data.timingPoints;
        const currentTime1000 = this.data.currentTime * 1000;
        this.pos = G.tick.createCursorByTime(currentTime1000);
        this.timingWindow.setTimingPoints(this.data.timingPoints);
        this.timeRulerWindow.repaintAllTimingPoints(currentTime1000);
        this.timeRulerWindow.renderMiniHitObjects(currentTime1000, this.data.hitObjects);
        if (this.hitObjectWindow) {
            this.hitObjectWindow.timingPoints = this.data.timingPoints;
            this.hitObjectWindow.hitObjects = this.data.hitObjects;
            this.hitObjectWindow.refreshCurrentLayout();
        }
        this.tpWindow.timingPoints = this.data.timingPoints;
        this.tpWindow.selectedTimingPointIndex = Math.min(this.tpWindow.selectedTimingPointIndex ?? 0, Math.max(this.data.timingPoints.length - 1, 0));
        const selectedTimingPoint = this.data.timingPoints[this.tpWindow.selectedTimingPointIndex] || this.data.timingPoints[0];
        if (!selectedTimingPoint) {
            return;
        }
        (this.tpWindow.querySelector('tbody') as HTMLTableSectionElement).innerHTML = formatTimingPointRows(
            this.data.timingPoints,
            this.tpWindow.selectedTimingPointIndex
        );
        syncTimingPointDetailForm(this, this.tpWindow.selectedTimingPointIndex);
    }

    updateInputs() {
        runSceneEditorCommands(this);
    }

    private getAudioOffsetSec(): number {
        return G.settings.getAudioOffsetMs() / 1000;
    }

    isPlaybackActive(): boolean {
        return Boolean(this.audio?.playing) || this.playbackPreRoll !== null || this.playbackTail !== null;
    }

    private advancePlaybackLogicalTime(): number {
        const offsetSec = this.getAudioOffsetSec();
        if (this.playbackPreRoll) {
            const elapsedSec = (performance.now() - this.playbackPreRoll.startPerfMs) / 1000;
            const logicalTime = this.playbackPreRoll.startLogicalTime + elapsedSec;
            if (logicalTime >= this.playbackPreRoll.startAudioAtLogical) {
                const overshoot = Math.max(0, logicalTime - this.playbackPreRoll.startAudioAtLogical);
                this.playbackPreRoll = null;
                if (overshoot < this.data.duration) {
                    this.audio.playFrom(overshoot);
                    this.audio.fadeIn(0);
                }
                return Math.min(this.data.duration, Math.max(0, logicalTime));
            }
            return Math.min(this.data.duration, Math.max(0, logicalTime));
        }
        if (this.playbackTail) {
            const elapsedSec = (performance.now() - this.playbackTail.startPerfMs) / 1000;
            return Math.min(this.data.duration, Math.max(0, this.playbackTail.startLogicalTime + elapsedSec));
        }
        if (this.audio?.playing) {
            const rawTime = G.audio.getCurrentPlayTime(this.audio);
            return Math.min(this.data.duration, Math.max(0, rawTime - offsetSec));
        }
        return this.data.currentTime;
    }

    startPlayback(logicalTime: number) {
        if (!this.audio) {
            return;
        }
        const clampedLogical = Math.min(this.data.duration, Math.max(0, logicalTime));
        if (clampedLogical >= this.data.duration) {
            this.pausePlayback();
            this.data.currentTime = this.data.duration;
            this.data.playFromTime = this.data.duration;
            return;
        }
        if (this.audio.playing) {
            this.audio.pause();
        }
        this.playbackPreRoll = null;
        this.playbackTail = null;

        const offsetSec = this.getAudioOffsetSec();
        const audioStart = clampedLogical + offsetSec;
        if (audioStart < 0) {
            this.playbackPreRoll = {
                startPerfMs: performance.now(),
                startLogicalTime: clampedLogical,
                startAudioAtLogical: -offsetSec
            };
        } else if (audioStart >= this.data.duration) {
            this.playbackTail = {
                startPerfMs: performance.now(),
                startLogicalTime: clampedLogical
            };
        } else {
            this.audio.playFrom(audioStart);
            this.audio.fadeIn(0);
        }
        this.data.currentTime = clampedLogical;
        this.data.playFromTime = -1;
        this.lastPlaybackAudioTime1000 = null;
    }

    pausePlayback() {
        if (this.isPlaybackActive()) {
            this.data.currentTime = this.advancePlaybackLogicalTime();
        }
        if (this.audio?.playing) {
            this.audio.pause();
        }
        this.playbackPreRoll = null;
        this.playbackTail = null;
        this.data.playFromTime = Math.min(this.data.duration, Math.max(0, this.data.currentTime));
        this.lastPlaybackAudioTime1000 = null;
    }

    togglePlayback() {
        if (this.isPlaybackActive()) {
            this.pausePlayback();
        } else if (this.data.currentTime < this.data.duration) {
            const startAt = this.data.playFromTime >= 0 ? this.data.playFromTime : this.data.currentTime;
            this.startPlayback(startAt);
        }
    }

    updateTimingWindow(isKiai = false) {
        if (this.isPlaybackActive()) {
            this.data.currentTime = this.advancePlaybackLogicalTime();
        }
        this.timingWindow.update(this.data.currentTime, isKiai);
    }

    updatePlayFromTime() {
        if (!this.audio) {
            this.data.playFromTime = -1;
            return;
        }
        if (this.data.playFromTime >= 0) {
            const wasPlaying = this.isPlaybackActive();
            const targetTime = this.data.playFromTime;
            if (wasPlaying) {
                if (targetTime < this.data.duration) {
                    this.startPlayback(targetTime);
                } else {
                    this.pausePlayback();
                    this.data.currentTime = this.data.duration;
                    this.data.playFromTime = this.data.duration;
                }
            }
        }
    }

    setPlayFrom(time: number) {
        if (time < 0) {
            time = 0;
        } else if (time > this.data.duration) {
            time = this.data.duration;
        }
        this.data.playFromTime = time;
        this.data.currentTime = time;
        this.lastPlaybackAudioTime1000 = null;
    }

    private updatePlaybackHitSounds() {
        if (!this.isPlaybackActive()) {
            this.lastPlaybackAudioTime1000 = null;
            return;
        }
        const now1000 = this.data.currentTime * 1000;
        const prev1000 = this.lastPlaybackAudioTime1000;
        this.lastPlaybackAudioTime1000 = now1000;

        if (!G.settings.shouldPlayHitObjectSound()) {
            return;
        }

        if (prev1000 === null) {
            // If playback starts directly on top of a hit object, trigger its sound once
            for (const obj of this.data.hitObjects) {
                if (Math.abs(obj.pos1000 - now1000) <= 20) {
                    this.playEditorHitObjectSound(obj);
                }
            }
            return;
        }

        const delta1000 = now1000 - prev1000;
        if (delta1000 <= 0 || delta1000 > 250) {
            return;
        }

        for (const obj of this.data.hitObjects) {
            if (obj.pos1000 > prev1000 && obj.pos1000 <= now1000) {
                this.playEditorHitObjectSound(obj);
            }
            if (obj.type === 1 && (obj.last || 0) > 0) {
                const tail1000 = obj.pos1000 + (obj.last || 0);
                if (tail1000 > prev1000 && tail1000 <= now1000) {
                    G.audio.playHitSound('sliderRelease');
                }
            }
        }
    }

    private playEditorHitObjectSound(obj: BeatmapData['hitObjects'][number]) {
        if (!G.settings.shouldPlayHitObjectSound()) {
            return;
        }
        if (obj.type === 2) {
            G.audio.playHitSound('bonus');
        } else if (obj.type === 1) {
            G.audio.playHitSound('slider');
        } else {
            G.audio.playHitSound(obj.color === 1 ? 'orange' : 'green');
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
                timingPoints: this.data.timingPoints.length,
                hitObjects: this.data.hitObjects.length,
                uncached: this.uncached,
                timingPointPreview: this.data.timingPoints.slice(0, 5).map(item => ({
                    pos1000: item.pos1000,
                    bpm1000: item.bpm1000,
                    metronome: item.metronome,
                    velocityMultiplier: sanitizeVelocityMultiplier(item.velocityMultiplier),
                    kiai: Boolean(item.kiai)
                }))
            },
            playback: {
                currentTime: Number(this.data.currentTime.toFixed(3)),
                duration: Number(this.data.duration.toFixed(3)),
                playFromTime: Number(this.data.playFromTime.toFixed(3)),
                audioOffsetMs: G.settings.getAudioOffsetMs(),
                hitObjectSoundsEnabled: G.settings.shouldPlayHitObjectSound(),
                audioPlaying: this.isPlaybackActive(),
                rawAudioTime: this.audio?.playing ? Number(G.audio.getCurrentPlayTime(this.audio).toFixed(3)) : null
            },
            cursor: this.pos ? {
                timingPointIndex: this.pos.timingPointIndex,
                tickIndex: this.pos.tickIndex,
                leftEdge: this.pos.startTime,
                rightEdge: this.pos.endTime,
                metronome: this.pos.metronome,
                divisor: this.pos.divisor,
                mod: this.pos.mod
            } : null,
            ui: {
                helpVisible: Boolean(this.helpWindow?.stage.visible),
                timingPanelVisible: this.tpWindow?.style.visibility === 'visible',
                currentMode: this.currentMode,
                commandHistory: this.commandHistory.snapshot(10)
            }
        };
    }

    protected debugSummary(): string[] {
        return [
            `time=${this.data.currentTime.toFixed(3)} / ${this.data.duration.toFixed(3)}`,
            `hitObjects=${this.data.hitObjects.length}, timingPoints=${this.data.timingPoints.length}`,
            `cursor=tp${this.pos?.timingPointIndex ?? '-'} tick${this.pos?.tickIndex ?? '-'}`,
            `audioPlaying=${this.isPlaybackActive()}, offset=${G.settings.getAudioOffsetMs()}ms, uncached=${this.uncached}`
        ];
    }
}
