/**
 * Responsive viewport controller anchored to the 1280x960 design baseline.
 * Scales PixiJS rootStage uniformly so all game objects keep consistent proportions
 * across landscape resolutions while stretching edge-to-edge without letterboxing.
 */

import G from './Global';

export const DESIGN_WIDTH = 1280;
export const DESIGN_HEIGHT = 960;
const RESIZE_THROTTLE_MS = 80;

export default class Viewport {
    realWidth: number;
    realHeight: number;
    width: number;
    height: number;
    scale: number;

    private bound: boolean;
    private lastRunAt: number;
    private trailingTimer: number | null;
    private listeners: Set<() => void>;
    private portraitOverlay: HTMLDivElement | null;
    private portraitDismissed: boolean;

    constructor() {
        this.realWidth = DESIGN_WIDTH;
        this.realHeight = DESIGN_HEIGHT;
        this.width = DESIGN_WIDTH;
        this.height = DESIGN_HEIGHT;
        this.scale = 1;
        this.bound = false;
        this.lastRunAt = 0;
        this.trailingTimer = null;
        this.listeners = new Set();
        this.portraitOverlay = null;
        this.portraitDismissed = false;
        this.recomputeMetrics();
    }

    private recomputeMetrics() {
        const realW = typeof window !== 'undefined' ? Math.max(1, window.innerWidth) : DESIGN_WIDTH;
        const realH = typeof window !== 'undefined' ? Math.max(1, window.innerHeight) : DESIGN_HEIGHT;
        const rawScale = Math.min(realW / DESIGN_WIDTH, realH / DESIGN_HEIGHT);
        const scale = Math.min(4, Math.max(0.15, Number.isFinite(rawScale) ? rawScale : 1));

        this.realWidth = realW;
        this.realHeight = realH;
        this.scale = scale;
        // Logical dimensions are always >= 1280x960, filling the entire landscape screen cleanly
        this.width = realW / scale;
        this.height = realH / scale;
    }

    private syncCssVars() {
        if (typeof document === 'undefined' || !document.documentElement) {
            return;
        }
        const root = document.documentElement.style;
        root.setProperty('--pr-scale', this.scale.toFixed(4));
        // Exact real-pixel offsets aligned with scaled PixiJS chrome (1280x960 logical baseline)
        root.setProperty('--pr-header-top', `${Math.round(14 * this.scale)}px`);
        root.setProperty('--pr-gaming-hud-bottom', `${Math.round(78 * this.scale)}px`);
        root.setProperty('--pr-editor-bar-top', `${Math.round(126 * this.scale)}px`);
        root.setProperty('--pr-timeline-clearance', `${Math.round(68 * this.scale)}px`);
    }

    private isMobileDevice(): boolean {
        if (typeof navigator === 'undefined' || typeof window === 'undefined') {
            return false;
        }
        if (/Android|iPhone|iPad|iPod|Mobile|HarmonyOS|MicroMessenger/i.test(navigator.userAgent)) {
            return true;
        }
        const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
        const fine = window.matchMedia?.('(pointer: fine)').matches ?? false;
        if (coarse && !fine) {
            return true;
        }
        const hoverNone = window.matchMedia?.('(hover: none)').matches ?? false;
        return hoverNone && navigator.maxTouchPoints > 0;
    }

    private syncPortraitOverlay() {
        if (typeof document === 'undefined' || !document.body) {
            return;
        }
        const isPortrait = this.realHeight > this.realWidth * 1.02;
        if (!isPortrait) {
            // Reset dismissal once rotated to landscape so rotating back prompts again
            this.portraitDismissed = false;
            if (this.portraitOverlay) {
                this.portraitOverlay.hidden = true;
            }
            return;
        }
        if (!this.isMobileDevice() || this.portraitDismissed) {
            if (this.portraitOverlay) {
                this.portraitOverlay.hidden = true;
            }
            return;
        }
        if (!this.portraitOverlay || !document.body.contains(this.portraitOverlay)) {
            const overlay = document.createElement('div');
            overlay.id = 'parallel-rails-portrait-guard';
            overlay.className = 'portrait-guard-overlay';
            overlay.innerHTML = `
                <div class="portrait-guard-card">
                    <div class="portrait-guard-badge">ORIENTATION // LANDSCAPE</div>
                    <div class="portrait-guard-icon" aria-hidden="true">
                        <div class="portrait-guard-phone">
                            <span class="portrait-guard-screen"></span>
                        </div>
                    </div>
                    <h2 class="portrait-guard-title">请将设备切换为横屏</h2>
                    <p class="portrait-guard-desc">横屏模式下可展示完整的多轨视野与更舒适的触控键盘布局</p>
                    <button type="button" class="portrait-guard-dismiss">暂以竖屏继续</button>
                </div>
            `;
            const dismissBtn = overlay.querySelector('.portrait-guard-dismiss') as HTMLButtonElement | null;
            dismissBtn?.addEventListener('click', (event) => {
                event.stopPropagation();
                this.portraitDismissed = true;
                overlay.hidden = true;
            });
            document.body.appendChild(overlay);
            this.portraitOverlay = overlay;
        }
        this.portraitOverlay.hidden = false;
    }

    syncNow() {
        this.recomputeMetrics();
        this.syncCssVars();
        this.syncPortraitOverlay();
        if (G.renderer) {
            const dpr = typeof window !== 'undefined' ? Math.min(3, Math.max(1, window.devicePixelRatio || 1)) : 1;
            G.renderer.resize(this.realWidth, this.realHeight, dpr);
            const canvas = G.renderer.canvas;
            if (canvas) {
                canvas.style.width = `${this.realWidth}px`;
                canvas.style.height = `${this.realHeight}px`;
            }
        }
        if (G.rootStage) {
            G.rootStage.scale.set(this.scale, this.scale);
        }
        G.windowResized = true;
        this.lastRunAt = performance.now();
        for (const listener of this.listeners) {
            listener();
        }
    }

    bindResizeListener() {
        if (this.bound || typeof window === 'undefined') {
            return;
        }
        this.bound = true;

        const handleResize = () => {
            const now = performance.now();
            const elapsed = now - this.lastRunAt;
            if (elapsed >= RESIZE_THROTTLE_MS) {
                if (this.trailingTimer !== null) {
                    window.clearTimeout(this.trailingTimer);
                    this.trailingTimer = null;
                }
                this.syncNow();
            } else if (this.trailingTimer === null) {
                this.trailingTimer = window.setTimeout(() => {
                    this.trailingTimer = null;
                    this.syncNow();
                }, RESIZE_THROTTLE_MS - elapsed);
            }
        };

        const handleOrientationChange = () => {
            if (this.trailingTimer !== null) {
                window.clearTimeout(this.trailingTimer);
                this.trailingTimer = null;
            }
            // Mobile browsers often update innerWidth/innerHeight asynchronously after
            // orientationchange; sync immediately and re-sync after rotation layout settles.
            this.syncNow();
            window.requestAnimationFrame(() => this.syncNow());
            window.setTimeout(() => this.syncNow(), 160);
            window.setTimeout(() => this.syncNow(), 400);
        };

        window.addEventListener('resize', handleResize, { passive: true });
        window.addEventListener('orientationchange', handleOrientationChange, { passive: true });
        window.screen?.orientation?.addEventListener?.('change', handleOrientationChange);
        window.visualViewport?.addEventListener('resize', handleResize, { passive: true });
        document.addEventListener('fullscreenchange', handleOrientationChange);
        document.addEventListener('webkitfullscreenchange', handleOrientationChange);
    }

    onResize(listener: () => void): () => void {
        this.listeners.add(listener);
        return () => {
            this.listeners.delete(listener);
        };
    }
}
