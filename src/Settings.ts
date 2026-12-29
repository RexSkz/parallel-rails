/**
 * Player display settings (Background Brightness) with live HUD popover
 */

import G from './Global';

const BRIGHTNESS_STORAGE_KEY = 'parallel-rails-bg-brightness';
const AUDIO_OFFSET_STORAGE_KEY = 'parallel-rails-audio-offset';
const CONTROL_ID = 'parallel-rails-bg-control';

const DEFAULT_BRIGHTNESS = 0.55;
const MIN_BRIGHTNESS = 0.1;
const MAX_BRIGHTNESS = 1.0;

export type AudioOffsetPresetId = 'wireless' | 'wired';
export type AudioOffsetState = {
    activePreset: AudioOffsetPresetId;
    presets: Record<AudioOffsetPresetId, number>;
};

export const MIN_AUDIO_OFFSET_MS = -500;
export const MAX_AUDIO_OFFSET_MS = 500;
export const HIT_OBJECT_SOUND_MAX_OFFSET_MS = 30;
const DEFAULT_AUDIO_OFFSET_STATE: AudioOffsetState = {
    activePreset: 'wired',
    presets: {
        wireless: 180,
        wired: 0
    }
};

type BrightnessListener = (brightness: number, dimAlpha: number) => void;
type AudioOffsetListener = (state: AudioOffsetState) => void;

const PRESETS = [
    { label: '专注', value: 0.22 },
    { label: '均衡', value: 0.55 },
    { label: '炫技', value: 0.85 }
] as const;

export default class Settings {
    private bgBrightness: number;
    private audioOffsetState: AudioOffsetState;
    private listeners: Set<BrightnessListener>;
    private offsetListeners: Set<AudioOffsetListener>;
    private root: HTMLDivElement | null;
    private triggerBtn: HTMLButtonElement | null;
    private fullscreenBtn: HTMLButtonElement | null;
    private popover: HTMLDivElement | null;
    private slider: HTMLInputElement | null;
    private valueLabel: HTMLSpanElement | null;
    private presetButtons: HTMLButtonElement[];
    private open: boolean;
    private lastScene: string;

    constructor() {
        this.bgBrightness = this.loadBrightness();
        this.audioOffsetState = this.loadAudioOffsetState();
        this.listeners = new Set();
        this.offsetListeners = new Set();
        this.root = null;
        this.triggerBtn = null;
        this.fullscreenBtn = null;
        this.popover = null;
        this.slider = null;
        this.valueLabel = null;
        this.presetButtons = [];
        this.open = false;
        this.lastScene = '';
    }

    mount() {
        if (this.root && document.body.contains(this.root)) {
            return;
        }
        const existing = document.getElementById(CONTROL_ID);
        if (existing) {
            existing.remove();
        }

        const root = document.createElement('div');
        root.id = CONTROL_ID;
        root.className = 'bg-brightness-control';

        const trigger = document.createElement('button');
        trigger.type = 'button';
        trigger.className = 'bg-brightness-trigger';
        trigger.title = '调节背景亮度';

        const popover = document.createElement('div');
        popover.className = 'bg-brightness-popover';
        popover.hidden = true;

        const header = document.createElement('div');
        header.className = 'bg-brightness-header';
        const title = document.createElement('span');
        title.textContent = '背景亮度';
        const valueLabel = document.createElement('span');
        valueLabel.className = 'bg-brightness-value';
        header.appendChild(title);
        header.appendChild(valueLabel);

        const slider = document.createElement('input');
        slider.type = 'range';
        slider.className = 'bg-brightness-slider';
        slider.min = String(Math.round(MIN_BRIGHTNESS * 100));
        slider.max = String(Math.round(MAX_BRIGHTNESS * 100));
        slider.step = '1';
        slider.value = String(Math.round(this.bgBrightness * 100));

        const presetsRow = document.createElement('div');
        presetsRow.className = 'bg-brightness-presets';
        this.presetButtons = [];
        for (const preset of PRESETS) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'bg-brightness-preset';
            btn.dataset.value = String(preset.value);
            btn.textContent = `${preset.label} ${Math.round(preset.value * 100)}%`;
            btn.addEventListener('click', (event) => {
                event.stopPropagation();
                this.setBgBrightness(preset.value);
                btn.blur();
            });
            presetsRow.appendChild(btn);
            this.presetButtons.push(btn);
        }

        popover.appendChild(header);
        popover.appendChild(slider);
        popover.appendChild(presetsRow);

        root.appendChild(trigger);

        const fullscreenBtn = document.createElement('button');
        fullscreenBtn.type = 'button';
        fullscreenBtn.className = 'fullscreen-toggle-btn';
        fullscreenBtn.hidden = !this.isFullscreenSupported();
        root.appendChild(fullscreenBtn);

        root.appendChild(popover);
        document.body.appendChild(root);

        this.root = root;
        this.triggerBtn = trigger;
        this.fullscreenBtn = fullscreenBtn;
        this.popover = popover;
        this.slider = slider;
        this.valueLabel = valueLabel;

        trigger.addEventListener('click', (event) => {
            event.stopPropagation();
            this.setOpen(!this.open);
            trigger.blur();
        });

        fullscreenBtn.addEventListener('click', (event) => {
            event.stopPropagation();
            void this.toggleFullscreen();
            fullscreenBtn.blur();
        });

        const syncFs = () => this.updateFullscreenUi();
        document.addEventListener('fullscreenchange', syncFs);
        document.addEventListener('webkitfullscreenchange', syncFs);

        slider.addEventListener('input', () => {
            const pct = Number(slider.value) / 100;
            this.setBgBrightness(pct);
        });
        slider.addEventListener('change', () => {
            slider.blur();
        });
        slider.addEventListener('focus', () => {
            G.nativeInputFocused = true;
        });
        slider.addEventListener('blur', () => {
            G.nativeInputFocused = false;
        });

        popover.addEventListener('pointerdown', (event) => {
            event.stopPropagation();
        });

        window.addEventListener('pointerdown', (event) => {
            if (!this.open || !this.root) {
                return;
            }
            if (!this.root.contains(event.target as Node)) {
                this.setOpen(false);
            }
        });

        this.updateUi();
        this.updateFullscreenUi();
    }

    private isFullscreenSupported(): boolean {
        if (typeof document === 'undefined') {
            return false;
        }
        const doc = document as Document & { webkitFullscreenEnabled?: boolean };
        const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> | void };
        return Boolean(doc.fullscreenEnabled || doc.webkitFullscreenEnabled || el.requestFullscreen || el.webkitRequestFullscreen);
    }

    private isFullscreenActive(): boolean {
        if (typeof document === 'undefined') {
            return false;
        }
        const doc = document as Document & { webkitFullscreenElement?: Element | null };
        return Boolean(doc.fullscreenElement || doc.webkitFullscreenElement);
    }

    private async toggleFullscreen() {
        const doc = document as Document & {
            webkitFullscreenElement?: Element | null;
            webkitExitFullscreen?: () => Promise<void> | void;
        };
        const el = document.documentElement as HTMLElement & {
            webkitRequestFullscreen?: () => Promise<void> | void;
        };
        try {
            if (this.isFullscreenActive()) {
                if (doc.exitFullscreen) {
                    await doc.exitFullscreen();
                } else if (doc.webkitExitFullscreen) {
                    await doc.webkitExitFullscreen();
                }
            } else {
                if (el.requestFullscreen) {
                    await el.requestFullscreen({ navigationUI: 'hide' });
                } else if (el.webkitRequestFullscreen) {
                    await el.webkitRequestFullscreen();
                }
                // Best-effort landscape lock on mobile browsers once fullscreen is granted
                const orientation = window.screen?.orientation as (ScreenOrientation & {
                    lock?: (mode: string) => Promise<void>;
                }) | undefined;
                if (orientation?.lock) {
                    void orientation.lock('landscape').catch(() => {});
                }
            }
        } catch {
            // Ignore browser policy rejections
        } finally {
            this.updateFullscreenUi();
            G.viewport.syncNow();
        }
    }

    private updateFullscreenUi() {
        if (!this.fullscreenBtn) {
            return;
        }
        const active = this.isFullscreenActive();
        this.fullscreenBtn.classList.toggle('is-active', active);
        this.fullscreenBtn.title = active ? '退出全屏' : '进入全屏';
        this.fullscreenBtn.setAttribute('aria-label', active ? '退出全屏' : '进入全屏');
        this.fullscreenBtn.innerHTML = active
            ? '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2v4H2M10 2v4h4M6 14v-4H2M10 14v-4h4"/></svg>'
            : '<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M2 6V2h4M14 6V2h-4M2 10v4h4M14 10v4h-4"/></svg>';
    }

    syncScene() {
        if (!this.root) {
            return;
        }
        const sceneName = G.sceneName || '';
        if (sceneName !== this.lastScene) {
            this.lastScene = sceneName;
            this.root.dataset.scene = sceneName;
            this.setOpen(false);
        }
    }

    getBgBrightness(): number {
        return this.bgBrightness;
    }

    /**
     * Converts brightness (0.1..1.0) into dark scrim opacity (0.91..0.14).
     * Low brightness = dark scrim (focus mode), high brightness = vivid artwork (showcase mode).
     */
    getBgDimAlpha(): number {
        const clamped = Math.min(MAX_BRIGHTNESS, Math.max(MIN_BRIGHTNESS, this.bgBrightness));
        return Number((0.99 - clamped * 0.85).toFixed(3));
    }

    setBgBrightness(value: number) {
        const clamped = Math.min(MAX_BRIGHTNESS, Math.max(MIN_BRIGHTNESS, value));
        this.bgBrightness = Math.round(clamped * 100) / 100;
        this.saveBrightness();
        this.updateUi();
        const dimAlpha = this.getBgDimAlpha();
        for (const listener of this.listeners) {
            listener(this.bgBrightness, dimAlpha);
        }
    }

    onBrightnessChange(listener: BrightnessListener): () => void {
        this.listeners.add(listener);
        listener(this.bgBrightness, this.getBgDimAlpha());
        return () => {
            this.listeners.delete(listener);
        };
    }

    private setOpen(next: boolean) {
        this.open = next;
        if (this.popover) {
            this.popover.hidden = !next;
        }
        if (this.root) {
            this.root.classList.toggle('is-open', next);
        }
    }

    private updateUi() {
        const pct = Math.round(this.bgBrightness * 100);
        if (this.triggerBtn) {
            this.triggerBtn.innerHTML = `<span class="bg-brightness-icon">☀</span><span>${pct}%</span>`;
        }
        if (this.valueLabel) {
            this.valueLabel.textContent = `${pct}%`;
        }
        if (this.slider && Number(this.slider.value) !== pct) {
            this.slider.value = String(pct);
        }
        for (const btn of this.presetButtons) {
            const presetVal = Number(btn.dataset.value);
            btn.classList.toggle('is-active', Math.abs(presetVal - this.bgBrightness) <= 0.03);
        }
    }

    private loadBrightness(): number {
        try {
            const raw = localStorage.getItem(BRIGHTNESS_STORAGE_KEY);
            if (raw !== null) {
                const parsed = Number(raw);
                if (Number.isFinite(parsed)) {
                    return Math.min(MAX_BRIGHTNESS, Math.max(MIN_BRIGHTNESS, parsed));
                }
            }
        } catch {
            // ignore storage errors
        }
        return DEFAULT_BRIGHTNESS;
    }

    getAudioOffsetMs(): number {
        return this.audioOffsetState.presets[this.audioOffsetState.activePreset];
    }

    shouldPlayHitObjectSound(): boolean {
        return Math.abs(this.getAudioOffsetMs()) <= HIT_OBJECT_SOUND_MAX_OFFSET_MS;
    }

    getAudioOffsetState(): AudioOffsetState {
        return {
            activePreset: this.audioOffsetState.activePreset,
            presets: {
                wireless: this.audioOffsetState.presets.wireless,
                wired: this.audioOffsetState.presets.wired
            }
        };
    }

    applyAudioOffset(preset: AudioOffsetPresetId, offsetMs: number): AudioOffsetState {
        const clamped = this.clampAudioOffset(offsetMs);
        this.audioOffsetState = {
            activePreset: preset,
            presets: {
                ...this.audioOffsetState.presets,
                [preset]: clamped
            }
        };
        this.saveAudioOffsetState();
        const snapshot = this.getAudioOffsetState();
        for (const listener of this.offsetListeners) {
            listener(snapshot);
        }
        return snapshot;
    }

    onAudioOffsetChange(listener: AudioOffsetListener): () => void {
        this.offsetListeners.add(listener);
        listener(this.getAudioOffsetState());
        return () => {
            this.offsetListeners.delete(listener);
        };
    }

    private clampAudioOffset(value: unknown): number {
        const parsed = Number(value);
        if (!Number.isFinite(parsed)) {
            return 0;
        }
        return Math.min(MAX_AUDIO_OFFSET_MS, Math.max(MIN_AUDIO_OFFSET_MS, Math.round(parsed)));
    }

    private loadAudioOffsetState(): AudioOffsetState {
        try {
            const raw = localStorage.getItem(AUDIO_OFFSET_STORAGE_KEY);
            if (raw) {
                const parsed = JSON.parse(raw) as Partial<AudioOffsetState>;
                const activePreset: AudioOffsetPresetId = parsed.activePreset === 'wireless' ? 'wireless' : 'wired';
                const wireless = parsed.presets?.wireless !== undefined
                    ? this.clampAudioOffset(parsed.presets.wireless)
                    : DEFAULT_AUDIO_OFFSET_STATE.presets.wireless;
                const wired = parsed.presets?.wired !== undefined
                    ? this.clampAudioOffset(parsed.presets.wired)
                    : DEFAULT_AUDIO_OFFSET_STATE.presets.wired;
                return {
                    activePreset,
                    presets: { wireless, wired }
                };
            }
        } catch {
            // ignore storage errors
        }
        return {
            activePreset: DEFAULT_AUDIO_OFFSET_STATE.activePreset,
            presets: { ...DEFAULT_AUDIO_OFFSET_STATE.presets }
        };
    }

    private saveAudioOffsetState() {
        try {
            localStorage.setItem(AUDIO_OFFSET_STORAGE_KEY, JSON.stringify(this.audioOffsetState));
        } catch {
            // ignore storage errors
        }
    }

    private saveBrightness() {
        try {
            localStorage.setItem(BRIGHTNESS_STORAGE_KEY, String(this.bgBrightness));
        } catch {
            // ignore storage errors
        }
    }
}
