/**
 * Audio Offset Calibration scene (Spacious Combined A+B, English Cyber Transit UI)
 * - BGM strictly muted throughout the scene
 * - 90 BPM slow-cruise auto-hit gold BONUS preview rail (no dashed switch line)
 * - Deviation ruler (Early <- 0ms -> Late)
 * - 4-round DON · DON · BONUS! rhythm tap calibration (SPACE) linked with fine-tuning
 * - Wireless / Wired device presets with strict Applied vs Unapplied state
 */

import { Graphics } from 'pixi.js';
import G from '../Global';
import { CYBER_THEME } from '../Theme';
import {
    MAX_AUDIO_OFFSET_MS,
    MIN_AUDIO_OFFSET_MS,
    type AudioOffsetPresetId
} from '../Settings';
import SceneBase from './SceneBase';
import SceneSettings from './SceneSettings';
import type { SceneDebugSnapshot } from '../types';

const OVERLAY_ID = 'parallel-rails-offset-calibration';
const PREVIEW_BEAT_MS = 60000 / 90; // 90 BPM (~666.67ms per beat)
const PREVIEW_SPEED_PX_PER_S = 170;
const PREVIEW_SPACING_PX = PREVIEW_SPEED_PX_PER_S * (PREVIEW_BEAT_MS / 1000);
const PREVIEW_JUDGE_X = 108;
const PREVIEW_POOL_SIZE = 10;

const CALIB_READY_DELAY_MS = 1000;
const CALIB_BEAT_MS = 60000 / 90; // 90 BPM (~666.67ms per beat)
const CALIB_ROUNDS = 4;
const CALIB_AUDIO_LOOKAHEAD_MS = 45;
const CALIB_HIT_WINDOW_MS = 500;

type ScheduledCalibCue = {
    timeMs: number;
    kind: 'orange' | 'bonus';
    round: number;
    beatInRound: number;
    played: boolean;
};

function formatSignedMs(value: number): string {
    return `${value > 0 ? '+' : ''}${value} ms`;
}

function clampOffset(value: number): number {
    if (!Number.isFinite(value)) {
        return 0;
    }
    return Math.min(MAX_AUDIO_OFFSET_MS, Math.max(MIN_AUDIO_OFFSET_MS, Math.round(value)));
}

export default class SceneOffsetCalibration extends SceneBase {
    static readonly sceneName = 'SceneOffsetCalibration';

    dimOverlay!: Graphics;
    unsubscribeBrightness: (() => void) | null;

    // Presets & state (strictly separate editing selection vs actually applied values)
    presets: Record<AudioOffsetPresetId, number>;
    selectedPreset: AudioOffsetPresetId;
    draftOffset: number;
    appliedPreset: AudioOffsetPresetId;
    appliedOffset: number;

    // DOM overlay elements
    overlayEl: HTMLDivElement | null;
    railBoxEl: HTMLDivElement | null;
    livePillEl: HTMLSpanElement | null;
    judgeRingEl: HTMLDivElement | null;
    notesLayerEl: HTMLDivElement | null;
    barPool: HTMLDivElement[];
    notePool: HTMLDivElement[];
    rulerSummaryEl: HTMLSpanElement | null;
    rulerPins: HTMLDivElement[];
    rulerAvgEl: HTMLDivElement | null;
    calibStatusEl: HTMLSpanElement | null;
    beatDotEls: HTMLDivElement[];
    sampleChipEls: HTMLDivElement[];
    calibBtnEl: HTMLButtonElement | null;
    saveStateEl: HTMLSpanElement | null;
    presetCardEls: Record<AudioOffsetPresetId, HTMLButtonElement | null>;
    presetValEls: Record<AudioOffsetPresetId, HTMLSpanElement | null>;
    offsetInputEl: HTMLInputElement | null;
    applyBtnEl: HTMLButtonElement | null;

    // 90 BPM live preview rail clock
    previewStartMs: number;
    lastScheduledPreviewBeat: number;

    // 4-round rhythm tap calibration state
    calibrating: boolean;
    calibStartedMs: number;
    calibCues: ScheduledCalibCue[];
    calibBonusTargetMs: number[];
    calibSamples: Array<number | null>;
    calibEndMs: number;
    lastCompletedSamples: number[];

    boundKeyDown: (event: KeyboardEvent) => void;

    constructor() {
        super();
        const initial = G.settings.getAudioOffsetState();
        this.presets = {
            wireless: initial.presets.wireless,
            wired: initial.presets.wired
        };
        this.appliedPreset = initial.activePreset;
        this.appliedOffset = initial.presets[initial.activePreset];
        this.selectedPreset = initial.activePreset;
        this.draftOffset = this.appliedOffset;

        this.unsubscribeBrightness = null;
        this.overlayEl = null;
        this.railBoxEl = null;
        this.livePillEl = null;
        this.judgeRingEl = null;
        this.notesLayerEl = null;
        this.barPool = [];
        this.notePool = [];
        this.rulerSummaryEl = null;
        this.rulerPins = [];
        this.rulerAvgEl = null;
        this.calibStatusEl = null;
        this.beatDotEls = [];
        this.sampleChipEls = [];
        this.calibBtnEl = null;
        this.saveStateEl = null;
        this.presetCardEls = { wireless: null, wired: null };
        this.presetValEls = { wireless: null, wired: null };
        this.offsetInputEl = null;
        this.applyBtnEl = null;

        this.previewStartMs = performance.now();
        this.lastScheduledPreviewBeat = -1;

        this.calibrating = false;
        this.calibStartedMs = 0;
        this.calibCues = [];
        this.calibBonusTargetMs = [];
        this.calibSamples = [null, null, null, null];
        this.calibEndMs = 0;
        this.lastCompletedSamples = [];

        this.boundKeyDown = (event: KeyboardEvent) => this.handleKeyDown(event);

        this.loadResource({
            audio: [
                'se/menu-click.mp3',
                'se/menu-back.mp3'
            ],
            graphics: [
                'graphics/title-bg.jpg'
            ]
        });
    }

    onInitialize() {
        // Strictly mute BGM throughout offset calibration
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

        this.mountOverlay();
        this.resetPreviewClock(performance.now());
        this.renderState();

        window.addEventListener('keydown', this.boundKeyDown);
    }

    private mountOverlay() {
        document.getElementById(OVERLAY_ID)?.remove();

        const root = document.createElement('div');
        root.id = OVERLAY_ID;
        root.className = 'offset-calib-overlay';
        root.innerHTML = `
            <div class="offset-calib-shell">
                <div class="offset-calib-header">
                    <div class="offset-calib-title">PARALLEL RAILS // AUDIO OFFSET CALIBRATION</div>
                    <button type="button" class="offset-calib-back" id="offset-back-btn">← ESC BACK</button>
                </div>

                <div class="offset-rail-box" id="offset-rail-box">
                    <div class="offset-rail-top-bar">
                        <span class="offset-rail-label">LIVE FEEL PREVIEW // AUTO-HIT BONUS RAIL</span>
                        <span class="offset-rail-pill" id="offset-live-pill"></span>
                    </div>
                    <div class="offset-rail-track-sub" style="top:32%;"></div>
                    <div class="offset-rail-track-sub" style="top:80%;"></div>
                    <div class="offset-rail-track"></div>
                    <div class="offset-judge-line"></div>
                    <div class="offset-judge-ring" id="offset-judge-ring"></div>
                    <div class="offset-notes-layer" id="offset-notes-layer"></div>
                </div>

                <div class="offset-ruler-strip">
                    <div class="offset-ruler-labels">
                        <span>← EARLY (-300 ms)</span>
                        <span class="offset-ruler-summary" id="offset-ruler-summary"></span>
                        <span>LATE (+300 ms) →</span>
                    </div>
                    <div class="offset-ruler-bar" id="offset-ruler-bar">
                        <div class="offset-ruler-zero"></div>
                        <div class="offset-ruler-pin" data-pin="0" hidden></div>
                        <div class="offset-ruler-pin" data-pin="1" hidden></div>
                        <div class="offset-ruler-pin" data-pin="2" hidden></div>
                        <div class="offset-ruler-pin" data-pin="3" hidden></div>
                        <div class="offset-ruler-avg" id="offset-ruler-avg"></div>
                    </div>
                </div>

                <div class="offset-two-col">
                    <div class="offset-panel">
                        <div class="offset-panel-title">
                            <span>01 // RHYTHM TAP CALIBRATION</span>
                            <span class="offset-calib-status" id="offset-calib-status">READY</span>
                        </div>

                        <div class="offset-guide-box">
                            <strong>How to calibrate:</strong><br/>
                            1. Click <strong>Start</strong> — the preview rail pauses automatically.<br/>
                            2. Listen to 4 loops of <strong>DON · DON · BONUS!</strong>.<br/>
                            3. Press <span class="offset-kbd">SPACE</span> right on every <strong>BONUS!</strong> chime.
                        </div>

                        <div class="offset-beat-dots">
                            <div class="offset-beat-dot don" data-beat="0">1 · DON</div>
                            <div class="offset-beat-dot don" data-beat="1">2 · DON</div>
                            <div class="offset-beat-dot bonus" data-beat="2">3 · BONUS!</div>
                            <div class="offset-beat-dot" data-beat="3">4 · REST</div>
                        </div>

                        <div class="offset-samples-row">
                            <div class="offset-sample-chip" data-sample="0"><small>ROUND 1</small><span>--</span></div>
                            <div class="offset-sample-chip" data-sample="1"><small>ROUND 2</small><span>--</span></div>
                            <div class="offset-sample-chip" data-sample="2"><small>ROUND 3</small><span>--</span></div>
                            <div class="offset-sample-chip" data-sample="3"><small>ROUND 4</small><span>--</span></div>
                        </div>

                        <button type="button" class="offset-action-btn" id="offset-calib-btn">▶ START 4-ROUND CALIBRATION</button>
                    </div>

                    <div class="offset-panel">
                        <div class="offset-panel-title">
                            <span>02 // PRESETS &amp; FINE-TUNE</span>
                            <span class="offset-save-state" id="offset-save-state">APPLIED</span>
                        </div>

                        <div class="offset-preset-grid">
                            <button type="button" class="offset-preset-card" data-preset="wireless">
                                <div class="offset-preset-top">
                                    <span class="offset-preset-icon" aria-hidden="true">
                                        <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">
                                            <path d="M6.5 6.5l11 11L12 23V1l5.5 5.5-11 11"/>
                                        </svg>
                                    </span>
                                    <span class="offset-preset-name">WIRELESS</span>
                                </div>
                                <div class="offset-preset-foot">
                                    <span class="offset-preset-val" id="offset-preset-val-wireless"></span>
                                    <span class="offset-preset-active-dot">ACTIVE</span>
                                </div>
                            </button>

                            <button type="button" class="offset-preset-card" data-preset="wired">
                                <div class="offset-preset-top">
                                    <span class="offset-preset-icon" aria-hidden="true">
                                        <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                                            <path d="M4 14v-2a8 8 0 0 1 16 0v2"/>
                                            <rect x="2" y="13" width="4" height="7" rx="1.5"/>
                                            <rect x="18" y="13" width="4" height="7" rx="1.5"/>
                                            <path d="M6 20v1a2 2 0 0 0 2 2h2"/>
                                        </svg>
                                    </span>
                                    <span class="offset-preset-name">WIRED</span>
                                </div>
                                <div class="offset-preset-foot">
                                    <span class="offset-preset-val" id="offset-preset-val-wired"></span>
                                    <span class="offset-preset-active-dot">ACTIVE</span>
                                </div>
                            </button>
                        </div>

                        <div class="offset-input-row">
                            <input type="number" class="offset-num-input" id="offset-num-input" min="${MIN_AUDIO_OFFSET_MS}" max="${MAX_AUDIO_OFFSET_MS}" step="1" />
                            <span class="offset-unit">ms</span>
                            <button type="button" class="offset-action-btn cyan" id="offset-apply-btn">APPLY</button>
                        </div>

                        <div class="offset-nudge-row">
                            <button type="button" class="offset-mini-btn" data-nudge="-20">-20</button>
                            <button type="button" class="offset-mini-btn" data-nudge="-5">-5</button>
                            <button type="button" class="offset-mini-btn" data-nudge="-1">-1</button>
                            <button type="button" class="offset-mini-btn" data-nudge="1">+1</button>
                            <button type="button" class="offset-mini-btn" data-nudge="5">+5</button>
                            <button type="button" class="offset-mini-btn" data-nudge="20">+20</button>
                        </div>

                        <div class="offset-hint-text">
                            Selecting a preset loads its saved value for editing. Click <strong>APPLY</strong> to activate it on the preview rail and save to localStorage.
                        </div>
                    </div>
                </div>
            </div>
        `;

        document.body.appendChild(root);
        this.overlayEl = root;
        this.railBoxEl = root.querySelector('#offset-rail-box');
        this.livePillEl = root.querySelector('#offset-live-pill');
        this.judgeRingEl = root.querySelector('#offset-judge-ring');
        this.notesLayerEl = root.querySelector('#offset-notes-layer');
        this.rulerSummaryEl = root.querySelector('#offset-ruler-summary');
        this.rulerPins = Array.from(root.querySelectorAll('.offset-ruler-pin'));
        this.rulerAvgEl = root.querySelector('#offset-ruler-avg');
        this.calibStatusEl = root.querySelector('#offset-calib-status');
        this.beatDotEls = Array.from(root.querySelectorAll('.offset-beat-dot'));
        this.sampleChipEls = Array.from(root.querySelectorAll('.offset-sample-chip'));
        this.calibBtnEl = root.querySelector('#offset-calib-btn');
        this.saveStateEl = root.querySelector('#offset-save-state');
        this.presetCardEls = {
            wireless: root.querySelector('.offset-preset-card[data-preset="wireless"]'),
            wired: root.querySelector('.offset-preset-card[data-preset="wired"]')
        };
        this.presetValEls = {
            wireless: root.querySelector('#offset-preset-val-wireless'),
            wired: root.querySelector('#offset-preset-val-wired')
        };
        this.offsetInputEl = root.querySelector('#offset-num-input');
        this.applyBtnEl = root.querySelector('#offset-apply-btn');

        // Build pooled gold BONUS diamonds (strictly without dashed switch curves)
        this.barPool = [];
        this.notePool = [];
        if (this.notesLayerEl) {
            for (let i = 0; i < PREVIEW_POOL_SIZE; i++) {
                const bar = document.createElement('div');
                bar.className = 'offset-beat-barline';
                this.notesLayerEl.appendChild(bar);
                this.barPool.push(bar);

                const note = document.createElement('div');
                note.className = 'offset-bonus-note';
                note.innerHTML = '<div class="offset-bonus-diamond"></div><span class="offset-bonus-tag">BONUS</span>';
                this.notesLayerEl.appendChild(note);
                this.notePool.push(note);
            }
        }

        // Bind DOM interactions
        const backBtn = root.querySelector('#offset-back-btn') as HTMLButtonElement | null;
        backBtn?.addEventListener('click', () => {
            backBtn.blur();
            this.goBack();
        });

        this.calibBtnEl?.addEventListener('click', () => {
            this.calibBtnEl?.blur();
            if (this.calibrating) {
                this.cancelCalibration();
            } else {
                this.startCalibration();
            }
        });

        (['wireless', 'wired'] as const).forEach((presetId) => {
            const card = this.presetCardEls[presetId];
            card?.addEventListener('click', () => {
                card.blur();
                this.selectedPreset = presetId;
                this.draftOffset = this.presets[presetId];
                this.renderState();
            });
        });

        this.offsetInputEl?.addEventListener('focus', () => {
            G.nativeInputFocused = true;
            G.mobileKeypad?.sync();
        });
        this.offsetInputEl?.addEventListener('blur', () => {
            G.nativeInputFocused = false;
            if (this.offsetInputEl) {
                this.draftOffset = clampOffset(Number(this.offsetInputEl.value));
                this.renderState();
            }
            G.mobileKeypad?.sync();
        });
        this.offsetInputEl?.addEventListener('input', () => {
            if (!this.offsetInputEl) {
                return;
            }
            const parsed = Number(this.offsetInputEl.value);
            if (Number.isFinite(parsed)) {
                this.draftOffset = clampOffset(parsed);
                this.renderState(false);
            }
        });
        this.offsetInputEl?.addEventListener('keydown', (event) => {
            event.stopPropagation();
            if (event.key === 'Enter') {
                event.preventDefault();
                this.draftOffset = clampOffset(Number(this.offsetInputEl?.value));
                this.applyCurrentSelection();
                this.offsetInputEl?.blur();
            } else if (event.key === 'Escape') {
                event.preventDefault();
                this.offsetInputEl?.blur();
            }
        });

        this.applyBtnEl?.addEventListener('click', () => {
            this.applyBtnEl?.blur();
            if (this.offsetInputEl) {
                this.draftOffset = clampOffset(Number(this.offsetInputEl.value));
            }
            this.applyCurrentSelection();
        });

        root.querySelectorAll('.offset-mini-btn[data-nudge]').forEach((btn) => {
            btn.addEventListener('click', () => {
                (btn as HTMLButtonElement).blur();
                const delta = Number((btn as HTMLButtonElement).dataset.nudge);
                this.draftOffset = clampOffset(this.draftOffset + delta);
                this.renderState();
            });
        });
    }

    private resetPreviewClock(nowMs: number) {
        this.previewStartMs = nowMs;
        // Initialize lastScheduledPreviewBeat to the latest beat whose audio time is already in the past
        const passedBeats = Math.floor((nowMs + this.appliedOffset - this.previewStartMs) / PREVIEW_BEAT_MS);
        this.lastScheduledPreviewBeat = passedBeats;
    }

    private applyCurrentSelection(fromCalibration = false) {
        const nextOffset = clampOffset(this.draftOffset);
        this.draftOffset = nextOffset;
        this.appliedPreset = this.selectedPreset;
        this.appliedOffset = nextOffset;
        this.presets[this.appliedPreset] = nextOffset;
        G.settings.applyAudioOffset(this.appliedPreset, this.appliedOffset);
        this.resetPreviewClock(performance.now());
        if (!fromCalibration) {
            G.audio.playSE('se/menu-click.mp3');
            this.updateRulerSummary(`APPLIED ${this.appliedPreset.toUpperCase()} OFFSET: ${formatSignedMs(this.appliedOffset)}`);
        }
        this.renderState();
    }

    private startCalibration() {
        G.audio.ensureAudioContext();
        G.audio.pauseBGM();
        const now = performance.now();
        this.calibrating = true;
        this.calibStartedMs = now;
        this.calibSamples = [null, null, null, null];
        this.calibCues = [];
        this.calibBonusTargetMs = [];

        const firstBeatMs = now + CALIB_READY_DELAY_MS;
        for (let r = 0; r < CALIB_ROUNDS; r++) {
            const roundStart = firstBeatMs + r * 4 * CALIB_BEAT_MS;
            this.calibCues.push(
                { timeMs: roundStart, kind: 'orange', round: r, beatInRound: 0, played: false },
                { timeMs: roundStart + CALIB_BEAT_MS, kind: 'orange', round: r, beatInRound: 1, played: false },
                { timeMs: roundStart + 2 * CALIB_BEAT_MS, kind: 'bonus', round: r, beatInRound: 2, played: false }
            );
            this.calibBonusTargetMs.push(roundStart + 2 * CALIB_BEAT_MS);
        }
        this.calibEndMs = this.calibBonusTargetMs[CALIB_ROUNDS - 1] + 650;

        this.clearRulerPins();
        this.renderSamples();
        this.updateRulerSummary('LISTENING · PRESS SPACE ON EVERY BONUS! CHIME');
        this.renderState();
    }

    private cancelCalibration() {
        this.calibrating = false;
        this.calibCues = [];
        this.clearBeatDotHighlights();
        this.resetPreviewClock(performance.now());
        if (this.calibStatusEl) {
            this.calibStatusEl.textContent = 'READY';
        }
        this.updateRulerSummary(`APPLIED ${this.appliedPreset.toUpperCase()} OFFSET: ${formatSignedMs(this.appliedOffset)}`);
        this.renderState();
    }

    private finishCalibration() {
        this.calibrating = false;
        this.clearBeatDotHighlights();
        const valid = this.calibSamples.filter((v): v is number => v !== null);
        this.lastCompletedSamples = valid;

        if (valid.length > 0) {
            const sum = valid.reduce((acc, v) => acc + v, 0);
            const avg = clampOffset(sum / valid.length);
            const min = Math.min(...valid);
            const max = Math.max(...valid);
            const spread = Math.round((max - min) * 0.5);
            const stability = spread <= 15 ? 'STABLE' : (spread <= 35 ? 'GOOD' : 'RETRY RECOMMENDED');

            this.draftOffset = avg;
            this.applyCurrentSelection(true);
            if (this.calibStatusEl) {
                this.calibStatusEl.textContent = `DONE (${valid.length}/${CALIB_ROUNDS})`;
            }
            const prefix = valid.length === CALIB_ROUNDS ? '4-ROUND AVG' : `${valid.length}/${CALIB_ROUNDS} TAPS AVG`;
            this.updateRulerSummary(`${prefix}: ${formatSignedMs(avg)} (SPREAD ±${spread} ms · ${stability})`);
            window.Debug?.log('offset-calibration', 'Completed 4-round calibration', {
                preset: this.appliedPreset,
                samples: valid,
                averageMs: avg,
                spreadMs: spread
            });
        } else {
            this.resetPreviewClock(performance.now());
            if (this.calibStatusEl) {
                this.calibStatusEl.textContent = 'NO TAPS';
            }
            this.updateRulerSummary('NO TAPS DETECTED — CLICK START AND PRESS SPACE ON BONUS!');
            this.renderState();
        }
    }

    private recordCalibrationSpaceTap(nowMs: number) {
        if (!this.calibrating || this.calibBonusTargetMs.length === 0) {
            return;
        }
        let bestRound = -1;
        let bestAbs = Infinity;
        let bestDelta = 0;

        for (let r = 0; r < this.calibBonusTargetMs.length; r++) {
            if (this.calibSamples[r] !== null) {
                continue;
            }
            const delta = nowMs - this.calibBonusTargetMs[r];
            const abs = Math.abs(delta);
            if (abs <= CALIB_HIT_WINDOW_MS && abs < bestAbs) {
                bestAbs = abs;
                bestRound = r;
                bestDelta = Math.round(delta);
            }
        }

        if (bestRound < 0) {
            return;
        }

        this.calibSamples[bestRound] = clampOffset(bestDelta);
        this.renderSamples();
        this.renderRulerPins();

        const valid = this.calibSamples.filter((v): v is number => v !== null);
        const avg = Math.round(valid.reduce((acc, v) => acc + v, 0) / valid.length);
        this.updateRulerSummary(`RECORDED ${valid.length}/${CALIB_ROUNDS} · RUNNING AVG: ${formatSignedMs(avg)}`);
    }

    private handleKeyDown(event: KeyboardEvent) {
        if (G.scene !== this || G.nativeInputFocused) {
            return;
        }
        if (event.code === 'Space' && !event.repeat) {
            event.preventDefault();
            if (this.calibrating) {
                this.recordCalibrationSpaceTap(performance.now());
            } else {
                this.startCalibration();
            }
            return;
        }
        if (event.key === 'Escape') {
            event.preventDefault();
            this.goBack();
        }
    }

    private updateRulerSummary(text: string) {
        if (this.rulerSummaryEl) {
            this.rulerSummaryEl.textContent = text;
        }
    }

    private offsetToRulerPercent(offsetMs: number): number {
        return Math.max(3, Math.min(97, 50 + (offsetMs / 300) * 50));
    }

    private clearRulerPins() {
        for (const pin of this.rulerPins) {
            pin.hidden = true;
        }
    }

    private renderRulerPins() {
        for (let i = 0; i < this.rulerPins.length; i++) {
            const sample = this.calibSamples[i];
            const pin = this.rulerPins[i];
            if (sample === null || sample === undefined) {
                pin.hidden = true;
            } else {
                pin.hidden = false;
                pin.style.left = `${this.offsetToRulerPercent(sample).toFixed(1)}%`;
            }
        }
    }

    private renderSamples() {
        for (let i = 0; i < this.sampleChipEls.length; i++) {
            const chip = this.sampleChipEls[i];
            const valueSpan = chip.querySelector('span');
            const sample = this.calibSamples[i];
            if (valueSpan) {
                valueSpan.textContent = sample === null ? '--' : `${sample > 0 ? '+' : ''}${sample}`;
            }
            chip.classList.toggle('is-recorded', sample !== null);
        }
    }

    private clearBeatDotHighlights() {
        for (const dot of this.beatDotEls) {
            dot.classList.remove('is-lit');
        }
    }

    private setBeatDotHighlight(activeBeatIndex: number) {
        for (let i = 0; i < this.beatDotEls.length; i++) {
            this.beatDotEls[i].classList.toggle('is-lit', i === activeBeatIndex);
        }
    }

    private renderState(syncInputValue = true) {
        const isPending = this.selectedPreset !== this.appliedPreset || this.draftOffset !== this.appliedOffset;

        (['wireless', 'wired'] as const).forEach((presetId) => {
            const card = this.presetCardEls[presetId];
            if (card) {
                card.classList.toggle('selected', presetId === this.selectedPreset);
                card.classList.toggle('is-applied', presetId === this.appliedPreset);
            }
            const valEl = this.presetValEls[presetId];
            if (valEl) {
                valEl.textContent = formatSignedMs(this.presets[presetId]);
            }
        });

        if (syncInputValue && this.offsetInputEl) {
            this.offsetInputEl.value = String(this.draftOffset);
        }

        if (this.saveStateEl && this.applyBtnEl) {
            if (isPending) {
                this.saveStateEl.textContent = 'UNAPPLIED';
                this.saveStateEl.classList.add('is-pending');
                this.applyBtnEl.classList.add('pending');
                this.applyBtnEl.textContent = 'APPLY NOW';
            } else {
                this.saveStateEl.textContent = 'APPLIED';
                this.saveStateEl.classList.remove('is-pending');
                this.applyBtnEl.classList.remove('pending');
                this.applyBtnEl.textContent = 'APPLY';
            }
        }

        if (this.livePillEl) {
            if (this.calibrating) {
                this.livePillEl.textContent = 'PAUSED FOR CALIBRATION';
                this.livePillEl.classList.add('is-paused');
            } else {
                this.livePillEl.textContent = `APPLIED: ${this.appliedPreset.toUpperCase()} · ${formatSignedMs(this.appliedOffset)}`;
                this.livePillEl.classList.remove('is-paused');
            }
        }

        if (this.calibBtnEl) {
            this.calibBtnEl.textContent = this.calibrating
                ? '■ CANCEL CALIBRATION'
                : '▶ START 4-ROUND CALIBRATION';
            this.calibBtnEl.classList.toggle('is-running', this.calibrating);
        }

        if (this.rulerAvgEl) {
            this.rulerAvgEl.style.left = `${this.offsetToRulerPercent(this.appliedOffset).toFixed(1)}%`;
        }

        if (this.rulerSummaryEl && !this.rulerSummaryEl.textContent) {
            this.rulerSummaryEl.textContent = `APPLIED ${this.appliedPreset.toUpperCase()} OFFSET: ${formatSignedMs(this.appliedOffset)}`;
        }
    }

    private updateCalibration(nowMs: number) {
        const firstBeatMs = this.calibStartedMs + CALIB_READY_DELAY_MS;
        if (nowMs < firstBeatMs) {
            if (this.calibStatusEl) {
                this.calibStatusEl.textContent = 'GET READY...';
            }
            this.clearBeatDotHighlights();
        } else {
            const elapsedBeats = Math.floor((nowMs - firstBeatMs) / CALIB_BEAT_MS);
            const round = Math.min(CALIB_ROUNDS - 1, Math.floor(elapsedBeats / 4));
            const beatInRound = elapsedBeats % 4;
            if (this.calibStatusEl) {
                this.calibStatusEl.textContent = `ROUND ${round + 1}/${CALIB_ROUNDS}`;
            }
            // Highlight DON 1 & DON 2 as rhythmic lead-in; keep BONUS beat un-spoiled until heard
            if (beatInRound === 0 || beatInRound === 1) {
                this.setBeatDotHighlight(beatInRound);
            } else {
                this.clearBeatDotHighlights();
            }
        }

        for (const cue of this.calibCues) {
            if (cue.played) {
                continue;
            }
            const deltaMs = cue.timeMs - nowMs;
            if (deltaMs <= CALIB_AUDIO_LOOKAHEAD_MS) {
                cue.played = true;
                if (deltaMs >= -40) {
                    G.audio.playHitSound(cue.kind, Math.max(0, deltaMs / 1000));
                }
            }
        }

        if (nowMs >= this.calibEndMs) {
            this.finishCalibration();
        }
    }

    private updatePreviewRail(nowMs: number) {
        if (!this.railBoxEl || !this.judgeRingEl) {
            return;
        }

        if (this.calibrating) {
            this.judgeRingEl.classList.remove('hit');
            for (let i = 0; i < PREVIEW_POOL_SIZE; i++) {
                this.barPool[i].style.display = 'none';
                this.notePool[i].style.display = 'none';
            }
            return;
        }

        // Schedule auto-hit BONUS chime at (visualHitTime - appliedOffsetMs)
        // so positive appliedOffsetMs compensates Bluetooth/wireless output latency.
        const elapsedMs = nowMs - this.previewStartMs;
        const maxAudioBeat = Math.floor((elapsedMs + this.appliedOffset + CALIB_AUDIO_LOOKAHEAD_MS) / PREVIEW_BEAT_MS);
        for (let k = this.lastScheduledPreviewBeat + 1; k <= maxAudioBeat; k++) {
            const visualHitMs = this.previewStartMs + k * PREVIEW_BEAT_MS;
            const soundPlayMs = visualHitMs - this.appliedOffset;
            const delayMs = soundPlayMs - nowMs;
            if (delayMs >= -35) {
                G.audio.playHitSound('bonus', Math.max(0, delayMs / 1000));
            }
            this.lastScheduledPreviewBeat = k;
        }

        // Visual position of 90 BPM slow-cruise gold BONUS diamonds
        const beatPhase = (((elapsedMs % PREVIEW_BEAT_MS) + PREVIEW_BEAT_MS) % PREVIEW_BEAT_MS) / PREVIEW_BEAT_MS;
        const hitFlash = beatPhase < 0.16;
        this.judgeRingEl.classList.toggle('hit', hitFlash);

        const boxW = this.railBoxEl.clientWidth || 720;
        for (let i = 0; i < PREVIEW_POOL_SIZE; i++) {
            const distBeats = (1 - beatPhase) + i;
            const x = PREVIEW_JUDGE_X + distBeats * PREVIEW_SPACING_PX;
            const visible = x >= PREVIEW_JUDGE_X - 4 && x <= boxW + 32;
            const bar = this.barPool[i];
            const note = this.notePool[i];
            if (!visible) {
                bar.style.display = 'none';
                note.style.display = 'none';
                continue;
            }
            bar.style.display = 'block';
            bar.style.left = `${x.toFixed(1)}px`;
            note.style.display = 'block';
            note.style.left = `${x.toFixed(1)}px`;
            const fadeIn = x > boxW - 56 ? Math.max(0, (boxW + 24 - x) / 80) : 1;
            note.style.opacity = fadeIn.toFixed(2);
        }
    }

    private goBack() {
        if (G.scene !== this) {
            return;
        }
        G.audio.playSE('se/menu-back.mp3');
        G.scene = new SceneSettings();
    }

    update() {
        const now = performance.now();
        if (this.calibrating) {
            this.updateCalibration(now);
        }
        this.updatePreviewRail(now);
    }

    onTerminate() {
        window.removeEventListener('keydown', this.boundKeyDown);
        this.unsubscribeBrightness?.();
        this.unsubscribeBrightness = null;
        this.calibrating = false;
        this.calibCues = [];
        G.nativeInputFocused = false;
        this.overlayEl?.remove();
        this.overlayEl = null;
    }

    debugSnapshot(): SceneDebugSnapshot {
        return {
            ...super.debugSnapshot(),
            scene: this.getSceneName(),
            summary: this.debugSummary(),
            offsetCalibration: {
                selectedPreset: this.selectedPreset,
                draftOffset: this.draftOffset,
                appliedPreset: this.appliedPreset,
                appliedOffset: this.appliedOffset,
                presets: { ...this.presets },
                calibrating: this.calibrating,
                samples: [...this.calibSamples]
            }
        };
    }

    protected debugSummary(): string[] {
        return [
            `applied=${this.appliedPreset}:${formatSignedMs(this.appliedOffset)}`,
            `draft=${this.selectedPreset}:${formatSignedMs(this.draftOffset)}`,
            `calibrating=${this.calibrating}`
        ];
    }
}
