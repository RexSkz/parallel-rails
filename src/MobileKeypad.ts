/**
 * Draggable QWERTY-aligned floating keypad for mobile browsers (including Desktop Mode)
 */

import G from './Global';

type KeyTone = 'default' | 'orange' | 'green' | 'bonus' | 'modifier' | 'danger' | 'accent';

type KeySpec = {
    label: string;
    sublabel?: string;
    keyCode: number;
    row: number;
    colStart: number;
    colSpan: number;
    zone?: 'main' | 'nav';
    tone?: KeyTone;
    modifier?: boolean;
};

type SceneKeypadLayout = {
    sceneTitle: string;
    variant: 'compact' | 'gaming' | 'editor';
    mainCols: number;
    mainRows: number;
    navCols?: number;
    navRows?: number;
    keys: KeySpec[];
};

type ActivePointerState = {
    keyCode: number;
    button: HTMLButtonElement;
    modifier: boolean;
    wasLatchedBeforeDown: boolean;
    usedAsChord: boolean;
};

type SavedPosition = {
    xRatio: number;
    yRatio: number;
};

const KEYPAD_ID = 'parallel-rails-mobile-keypad';
const POSITION_STORAGE_KEY = 'parallel-rails-mobile-keypad-pos';
const VIEWPORT_MARGIN = 10;

function parseForcedMode(): boolean | null {
    try {
        const params = new URLSearchParams(window.location.search);
        const value = params.get('keypad') ?? params.get('mobileKeypad');
        if (value === '1' || value === 'true' || value === 'on') {
            return true;
        }
        if (value === '0' || value === 'false' || value === 'off') {
            return false;
        }
    } catch {
        // ignore URL parsing issues
    }
    return null;
}

function detectInitialMobileBrowser(): boolean {
    if (/Android|iPhone|iPad|iPod|Mobile|HarmonyOS|MicroMessenger/i.test(navigator.userAgent)) {
        return true;
    }
    const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false;
    const fine = window.matchMedia?.('(pointer: fine)').matches ?? false;
    const hoverNone = window.matchMedia?.('(hover: none)').matches ?? false;
    if (coarse && !fine) {
        return true;
    }
    if (hoverNone && navigator.maxTouchPoints > 0) {
        return true;
    }
    return false;
}

function getLayoutForScene(sceneName: string): SceneKeypadLayout | null {
    const K = G.input;
    switch (sceneName) {
        case 'SceneTitle':
            return {
                sceneTitle: 'Title',
                variant: 'compact',
                mainCols: 12,
                mainRows: 1,
                keys: [
                    { label: 'P', sublabel: 'Play', keyCode: K.P, row: 1, colStart: 1, colSpan: 4, tone: 'green' },
                    { label: 'E', sublabel: 'Edit', keyCode: K.E, row: 1, colStart: 5, colSpan: 4, tone: 'accent' },
                    { label: 'S', sublabel: 'Config', keyCode: K.S, row: 1, colStart: 9, colSpan: 4, tone: 'bonus' }
                ]
            };
        case 'SceneSettings':
            return {
                sceneTitle: 'Settings',
                variant: 'compact',
                mainCols: 12,
                mainRows: 1,
                keys: [
                    { label: 'Esc', keyCode: K.ESC, row: 1, colStart: 1, colSpan: 4, tone: 'danger' },
                    { label: 'Enter', keyCode: K.ENTER, row: 1, colStart: 8, colSpan: 5, tone: 'accent' }
                ]
            };
        case 'SceneOffsetCalibration':
            return {
                sceneTitle: 'Offset',
                variant: 'compact',
                mainCols: 12,
                mainRows: 1,
                keys: [
                    { label: 'Esc', keyCode: K.ESC, row: 1, colStart: 1, colSpan: 4, tone: 'danger' },
                    { label: 'Space', sublabel: 'Tap', keyCode: K.SPACE, row: 1, colStart: 6, colSpan: 7, tone: 'bonus' }
                ]
            };
        case 'SceneMusicSelect':
            return {
                sceneTitle: 'Select',
                variant: 'compact',
                mainCols: 12,
                mainRows: 3,
                keys: [
                    { label: 'Esc', keyCode: K.ESC, row: 1, colStart: 1, colSpan: 3, tone: 'danger' },
                    { label: 'Enter', keyCode: K.ENTER, row: 1, colStart: 8, colSpan: 5, tone: 'accent' },
                    { label: '↑', keyCode: K.UP, row: 2, colStart: 9, colSpan: 2 },
                    { label: '←', keyCode: K.LEFT, row: 3, colStart: 7, colSpan: 2 },
                    { label: '↓', keyCode: K.DOWN, row: 3, colStart: 9, colSpan: 2 },
                    { label: '→', keyCode: K.RIGHT, row: 3, colStart: 11, colSpan: 2 }
                ]
            };
        case 'SceneScore':
            return {
                sceneTitle: 'Result',
                variant: 'compact',
                mainCols: 12,
                mainRows: 1,
                keys: [
                    { label: 'Esc', keyCode: K.ESC, row: 1, colStart: 1, colSpan: 3, tone: 'danger' },
                    { label: 'R', sublabel: 'Replay', keyCode: K.R, row: 1, colStart: 4, colSpan: 4, tone: 'bonus' },
                    { label: 'Enter', keyCode: K.ENTER, row: 1, colStart: 8, colSpan: 5, tone: 'accent' }
                ]
            };
        case 'SceneGaming':
            return {
                sceneTitle: 'Play',
                variant: 'gaming',
                mainCols: 10,
                mainRows: 3,
                keys: [
                    { label: 'Esc', keyCode: K.ESC, row: 1, colStart: 1, colSpan: 2, tone: 'danger' },
                    { label: 'D', keyCode: K.D, row: 2, colStart: 1, colSpan: 2, tone: 'green' },
                    { label: 'F', keyCode: K.F, row: 2, colStart: 3, colSpan: 2, tone: 'orange' },
                    { label: 'J', keyCode: K.J, row: 2, colStart: 7, colSpan: 2, tone: 'orange' },
                    { label: 'K', keyCode: K.K, row: 2, colStart: 9, colSpan: 2, tone: 'green' },
                    { label: 'Space', sublabel: 'Bonus', keyCode: K.SPACE, row: 3, colStart: 2, colSpan: 8, tone: 'bonus' }
                ]
            };
        case 'SceneEditor':
            return {
                sceneTitle: 'Editor',
                variant: 'editor',
                mainCols: 16,
                mainRows: 5,
                navCols: 6,
                navRows: 5,
                keys: [
                    // Row 1: Esc, `, F12 | Home, End
                    { label: 'Esc', keyCode: K.ESC, row: 1, colStart: 1, colSpan: 2, zone: 'main', tone: 'danger' },
                    { label: '`', keyCode: K.APOSTROPHE, row: 1, colStart: 3, colSpan: 2, zone: 'main', tone: 'accent' },
                    { label: 'F12', keyCode: K.F12, row: 1, colStart: 15, colSpan: 2, zone: 'main' },
                    { label: 'Home', keyCode: K.HOME, row: 1, colStart: 1, colSpan: 3, zone: 'nav' },
                    { label: 'End', keyCode: K.END, row: 1, colStart: 4, colSpan: 3, zone: 'nav' },
                    // Row 2 (QWERTY row): Y (above G/H) | Del
                    { label: 'Y', keyCode: K.Y, row: 2, colStart: 10, colSpan: 2, zone: 'main' },
                    { label: 'Del', keyCode: K.DELETE, row: 2, colStart: 1, colSpan: 3, zone: 'nav', tone: 'danger' },
                    // Row 3 (ASDF row): S, D, F, [G gap], H, J, K
                    { label: 'S', keyCode: K.S, row: 3, colStart: 3, colSpan: 2, zone: 'main' },
                    { label: 'D', keyCode: K.D, row: 3, colStart: 5, colSpan: 2, zone: 'main', tone: 'green' },
                    { label: 'F', keyCode: K.F, row: 3, colStart: 7, colSpan: 2, zone: 'main', tone: 'orange' },
                    { label: 'H', keyCode: K.H, row: 3, colStart: 11, colSpan: 2, zone: 'main', tone: 'accent' },
                    { label: 'J', keyCode: K.J, row: 3, colStart: 13, colSpan: 2, zone: 'main', tone: 'orange' },
                    { label: 'K', keyCode: K.K, row: 3, colStart: 15, colSpan: 2, zone: 'main', tone: 'green' },
                    // Row 4 (ZXCV row): Shift, Z | Up
                    { label: 'Shift', keyCode: K.SHIFT, row: 4, colStart: 1, colSpan: 3, zone: 'main', tone: 'modifier', modifier: true },
                    { label: 'Z', keyCode: K.Z, row: 4, colStart: 4, colSpan: 2, zone: 'main' },
                    { label: '↑', keyCode: K.UP, row: 4, colStart: 3, colSpan: 2, zone: 'nav' },
                    // Row 5 (Bottom row): Ctrl, Alt, Space | Left, Down, Right
                    { label: 'Ctrl', keyCode: K.CTRL, row: 5, colStart: 1, colSpan: 3, zone: 'main', tone: 'modifier', modifier: true },
                    { label: 'Alt', keyCode: K.ALT, row: 5, colStart: 4, colSpan: 3, zone: 'main', tone: 'modifier', modifier: true },
                    { label: 'Space', keyCode: K.SPACE, row: 5, colStart: 7, colSpan: 9, zone: 'main', tone: 'bonus' },
                    { label: '←', keyCode: K.LEFT, row: 5, colStart: 1, colSpan: 2, zone: 'nav' },
                    { label: '↓', keyCode: K.DOWN, row: 5, colStart: 3, colSpan: 2, zone: 'nav' },
                    { label: '→', keyCode: K.RIGHT, row: 5, colStart: 5, colSpan: 2, zone: 'nav' }
                ]
            };
        default:
            return null;
    }
}

export default class MobileKeypad {
    private root: HTMLDivElement;
    private header: HTMLDivElement;
    private titleSpan: HTMLSpanElement;
    private collapseBtn: HTMLButtonElement;
    private body: HTMLDivElement;

    private forcedMode: boolean | null;
    private enabled: boolean;
    private collapsed: boolean;
    private lastRenderKey: string;
    private currentSceneName: string;

    private activePointers: Map<number, ActivePointerState>;
    private latchedModifiers: Set<number>;
    private modifierButtons: Map<number, HTMLButtonElement>;

    private position: SavedPosition;
    private dragging: {
        pointerId: number;
        startX: number;
        startY: number;
        originLeft: number;
        originTop: number;
        moved: boolean;
        fromCollapsed: boolean;
    } | null;

    constructor() {
        this.forcedMode = parseForcedMode();
        this.enabled = this.forcedMode !== null ? this.forcedMode : detectInitialMobileBrowser();
        this.collapsed = false;
        this.lastRenderKey = '';
        this.currentSceneName = '';
        this.activePointers = new Map();
        this.latchedModifiers = new Set();
        this.modifierButtons = new Map();
        this.position = this.loadSavedPosition();
        this.dragging = null;

        const existing = document.getElementById(KEYPAD_ID);
        if (existing) {
            existing.remove();
        }

        this.root = document.createElement('div');
        this.root.id = KEYPAD_ID;
        this.root.className = 'mobile-keypad';
        this.root.hidden = true;

        this.header = document.createElement('div');
        this.header.className = 'mobile-keypad-header';
        this.header.title = 'Drag keypad';

        const grip = document.createElement('span');
        grip.className = 'mobile-keypad-grip';
        grip.textContent = '⋮⋮';

        this.titleSpan = document.createElement('span');
        this.titleSpan.className = 'mobile-keypad-title';
        this.titleSpan.textContent = 'Keys';

        this.collapseBtn = document.createElement('button');
        this.collapseBtn.type = 'button';
        this.collapseBtn.className = 'mobile-keypad-toggle';
        this.collapseBtn.setAttribute('aria-label', 'Toggle keypad');
        this.collapseBtn.textContent = '−';

        this.header.appendChild(grip);
        this.header.appendChild(this.titleSpan);
        this.header.appendChild(this.collapseBtn);

        this.body = document.createElement('div');
        this.body.className = 'mobile-keypad-body';

        this.root.appendChild(this.header);
        this.root.appendChild(this.body);
        document.body.appendChild(this.root);

        this.bindEvents();
    }

    isEnabled(): boolean {
        return this.enabled;
    }

    setEnabled(force?: boolean): boolean {
        this.enabled = typeof force === 'boolean' ? force : !this.enabled;
        this.forcedMode = this.enabled;
        if (!this.enabled) {
            this.releaseAllKeys();
        }
        this.lastRenderKey = '';
        this.sync();
        return this.enabled;
    }

    sync() {
        const sceneName = G.sceneName || '';
        if (sceneName !== this.currentSceneName) {
            this.releaseAllKeys();
            this.currentSceneName = sceneName;
        }

        const layout = getLayoutForScene(sceneName);
        const overlayOpen = this.hasBlockingOverlay();
        const shouldShow = this.enabled && Boolean(layout) && !overlayOpen;

        if (!shouldShow) {
            if (!this.root.hidden) {
                this.releaseAllKeys();
                this.root.hidden = true;
            }
            this.lastRenderKey = `${sceneName}|hidden|${this.enabled}|${overlayOpen}`;
            return;
        }

        const renderKey = `${sceneName}|visible|${this.collapsed}`;
        if (renderKey === this.lastRenderKey) {
            return;
        }
        this.lastRenderKey = renderKey;

        this.root.hidden = false;
        this.root.classList.toggle('is-collapsed', this.collapsed);
        this.root.dataset.variant = layout!.variant;
        this.root.dataset.scene = sceneName;
        this.titleSpan.textContent = this.collapsed ? `⌨ ${layout!.sceneTitle}` : layout!.sceneTitle;
        this.collapseBtn.textContent = this.collapsed ? '+' : '−';

        if (!this.collapsed) {
            this.renderKeys(layout!);
        } else {
            this.releaseAllKeys();
        }

        requestAnimationFrame(() => {
            this.applyPosition();
        });
    }

    private hasBlockingOverlay(): boolean {
        if (G.nativeInputFocused) {
            return true;
        }
        const scene = G.scene as {
            paused?: boolean;
            isReplay?: boolean;
            helpWindow?: { stage?: { visible?: boolean } };
            tpWindow?: HTMLDivElement;
        } | null;
        if (!scene) {
            return false;
        }
        if (scene.paused || scene.isReplay) {
            return true;
        }
        if (scene.helpWindow?.stage?.visible) {
            return true;
        }
        if (scene.tpWindow) {
            const visible = scene.tpWindow.style.visibility === 'visible'
                || Number(scene.tpWindow.style.opacity || 0) > 0;
            if (visible && scene.tpWindow.style.display !== 'none') {
                return true;
            }
        }
        return false;
    }

    private renderKeys(layout: SceneKeypadLayout) {
        this.body.innerHTML = '';
        this.modifierButtons.clear();

        const mainGrid = document.createElement('div');
        mainGrid.className = 'mobile-keypad-grid mobile-keypad-grid-main';
        mainGrid.style.setProperty('--cols', String(layout.mainCols));
        mainGrid.style.setProperty('--rows', String(layout.mainRows));

        let navGrid: HTMLDivElement | null = null;
        if (layout.navCols && layout.navRows) {
            navGrid = document.createElement('div');
            navGrid.className = 'mobile-keypad-grid mobile-keypad-grid-nav';
            navGrid.style.setProperty('--cols', String(layout.navCols));
            navGrid.style.setProperty('--rows', String(layout.navRows));
        }

        for (const spec of layout.keys) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = `mobile-keypad-key tone-${spec.tone || 'default'}`;
            btn.dataset.keycode = String(spec.keyCode);
            btn.style.gridColumn = `${spec.colStart} / span ${spec.colSpan}`;
            btn.style.gridRow = String(spec.row);

            const mainText = document.createElement('span');
            mainText.className = 'mobile-keypad-key-label';
            mainText.textContent = spec.label;
            btn.appendChild(mainText);

            if (spec.sublabel) {
                const subText = document.createElement('span');
                subText.className = 'mobile-keypad-key-sub';
                subText.textContent = spec.sublabel;
                btn.appendChild(subText);
            }

            if (spec.modifier) {
                this.modifierButtons.set(spec.keyCode, btn);
                if (this.latchedModifiers.has(spec.keyCode)) {
                    btn.classList.add('is-latched');
                }
            }

            btn.addEventListener('pointerdown', (event) => this.handleKeyPointerDown(event, spec, btn));
            btn.addEventListener('pointerup', (event) => this.handleKeyPointerUp(event));
            btn.addEventListener('pointercancel', (event) => this.handleKeyPointerUp(event));
            btn.addEventListener('lostpointercapture', (event) => this.handleKeyPointerUp(event));

            if (spec.zone === 'nav' && navGrid) {
                navGrid.appendChild(btn);
            } else {
                mainGrid.appendChild(btn);
            }
        }

        this.body.appendChild(mainGrid);
        if (navGrid) {
            this.body.appendChild(navGrid);
        }
    }

    private handleKeyPointerDown(event: PointerEvent, spec: KeySpec, button: HTMLButtonElement) {
        event.preventDefault();
        event.stopPropagation();
        G.audio.ensureAudioContext();

        if (this.activePointers.has(event.pointerId)) {
            return;
        }

        try {
            button.setPointerCapture(event.pointerId);
        } catch {
            // ignore capture errors on synthetic events
        }

        if (!spec.modifier) {
            for (const state of this.activePointers.values()) {
                if (state.modifier) {
                    state.usedAsChord = true;
                }
            }
        }

        const wasLatchedBeforeDown = Boolean(spec.modifier && this.latchedModifiers.has(spec.keyCode));
        this.activePointers.set(event.pointerId, {
            keyCode: spec.keyCode,
            button,
            modifier: Boolean(spec.modifier),
            wasLatchedBeforeDown,
            usedAsChord: false
        });

        button.classList.add('is-pressed');
        if (!wasLatchedBeforeDown) {
            G.input.pressVirtualKey(spec.keyCode);
        }
    }

    private handleKeyPointerUp(event: PointerEvent) {
        const state = this.activePointers.get(event.pointerId);
        if (!state) {
            return;
        }
        event.preventDefault();
        event.stopPropagation();
        this.activePointers.delete(event.pointerId);
        state.button.classList.remove('is-pressed');

        if (state.modifier) {
            if (state.wasLatchedBeforeDown) {
                this.latchedModifiers.delete(state.keyCode);
                state.button.classList.remove('is-latched');
                G.input.releaseVirtualKey(state.keyCode);
                return;
            }
            if (!state.usedAsChord) {
                this.latchedModifiers.add(state.keyCode);
                state.button.classList.add('is-latched');
                return;
            }
        }

        G.input.releaseVirtualKey(state.keyCode);
    }

    private releaseAllKeys() {
        for (const state of this.activePointers.values()) {
            state.button.classList.remove('is-pressed');
        }
        this.activePointers.clear();
        for (const keyCode of this.latchedModifiers) {
            this.modifierButtons.get(keyCode)?.classList.remove('is-latched');
        }
        this.latchedModifiers.clear();
        G.input.clearVirtualKeys();
    }

    private bindEvents() {
        this.root.addEventListener('contextmenu', (event) => {
            event.preventDefault();
        });

        this.collapseBtn.addEventListener('pointerdown', (event) => {
            event.stopPropagation();
        });

        this.collapseBtn.addEventListener('click', (event) => {
            event.preventDefault();
            event.stopPropagation();
            this.collapsed = !this.collapsed;
            this.lastRenderKey = '';
            this.sync();
        });

        this.header.addEventListener('pointerdown', (event) => {
            if (event.target === this.collapseBtn) {
                return;
            }
            event.preventDefault();
            event.stopPropagation();
            const rect = this.root.getBoundingClientRect();
            this.dragging = {
                pointerId: event.pointerId,
                startX: event.clientX,
                startY: event.clientY,
                originLeft: rect.left,
                originTop: rect.top,
                moved: false,
                fromCollapsed: this.collapsed
            };
            this.root.classList.add('is-dragging');
            try {
                this.header.setPointerCapture(event.pointerId);
            } catch {
                // ignore
            }
        });

        this.header.addEventListener('pointermove', (event) => {
            if (!this.dragging || this.dragging.pointerId !== event.pointerId) {
                return;
            }
            event.preventDefault();
            const dx = event.clientX - this.dragging.startX;
            const dy = event.clientY - this.dragging.startY;
            if (!this.dragging.moved && Math.hypot(dx, dy) > 5) {
                this.dragging.moved = true;
            }
            if (!this.dragging.moved) {
                return;
            }
            this.setPixelPosition(this.dragging.originLeft + dx, this.dragging.originTop + dy);
        });

        const endDrag = (event: PointerEvent) => {
            if (!this.dragging || this.dragging.pointerId !== event.pointerId) {
                return;
            }
            const { moved, fromCollapsed } = this.dragging;
            this.dragging = null;
            this.root.classList.remove('is-dragging');
            if (moved) {
                this.savePosition();
            } else if (fromCollapsed) {
                this.collapsed = false;
                this.lastRenderKey = '';
                this.sync();
            }
        };

        this.header.addEventListener('pointerup', endDrag);
        this.header.addEventListener('pointercancel', endDrag);

        G.viewport.onResize(() => {
            this.applyPosition();
        });

        window.addEventListener('blur', () => {
            this.releaseAllKeys();
        });

        document.addEventListener('visibilitychange', () => {
            if (document.hidden) {
                this.releaseAllKeys();
            }
        });

        // Auto-enable on first touch interaction (handles mobile browsers in Desktop Mode reliably)
        window.addEventListener('pointerdown', (event) => {
            if (event.pointerType === 'touch' && this.forcedMode !== false && !this.enabled) {
                this.enabled = true;
                this.lastRenderKey = '';
                this.sync();
            }
        }, { passive: true });
    }

    private setPixelPosition(left: number, top: number) {
        const rect = this.root.getBoundingClientRect();
        const width = rect.width || this.root.offsetWidth || 220;
        const height = rect.height || this.root.offsetHeight || 120;
        const maxLeft = Math.max(VIEWPORT_MARGIN, window.innerWidth - width - VIEWPORT_MARGIN);
        const maxTop = Math.max(VIEWPORT_MARGIN, window.innerHeight - height - VIEWPORT_MARGIN);
        const clampedLeft = Math.min(Math.max(left, VIEWPORT_MARGIN), maxLeft);
        const clampedTop = Math.min(Math.max(top, VIEWPORT_MARGIN), maxTop);

        this.root.style.left = `${Math.round(clampedLeft)}px`;
        this.root.style.top = `${Math.round(clampedTop)}px`;
        this.root.style.right = 'auto';
        this.root.style.bottom = 'auto';

        const travelX = Math.max(1, maxLeft - VIEWPORT_MARGIN);
        const travelY = Math.max(1, maxTop - VIEWPORT_MARGIN);
        this.position = {
            xRatio: Math.min(Math.max((clampedLeft - VIEWPORT_MARGIN) / travelX, 0), 1),
            yRatio: Math.min(Math.max((clampedTop - VIEWPORT_MARGIN) / travelY, 0), 1)
        };
    }

    private applyPosition() {
        if (this.root.hidden) {
            return;
        }
        const rect = this.root.getBoundingClientRect();
        const width = rect.width || this.root.offsetWidth || 220;
        const height = rect.height || this.root.offsetHeight || 120;
        const maxLeft = Math.max(VIEWPORT_MARGIN, window.innerWidth - width - VIEWPORT_MARGIN);
        const maxTop = Math.max(VIEWPORT_MARGIN, window.innerHeight - height - VIEWPORT_MARGIN);
        const left = VIEWPORT_MARGIN + (maxLeft - VIEWPORT_MARGIN) * this.position.xRatio;
        const top = VIEWPORT_MARGIN + (maxTop - VIEWPORT_MARGIN) * this.position.yRatio;

        this.root.style.left = `${Math.round(left)}px`;
        this.root.style.top = `${Math.round(top)}px`;
        this.root.style.right = 'auto';
        this.root.style.bottom = 'auto';
    }

    private loadSavedPosition(): SavedPosition {
        try {
            const raw = localStorage.getItem(POSITION_STORAGE_KEY);
            if (raw) {
                const parsed = JSON.parse(raw) as Partial<SavedPosition>;
                if (typeof parsed.xRatio === 'number' && typeof parsed.yRatio === 'number'
                    && Number.isFinite(parsed.xRatio) && Number.isFinite(parsed.yRatio)) {
                    return {
                        xRatio: Math.min(Math.max(parsed.xRatio, 0), 1),
                        yRatio: Math.min(Math.max(parsed.yRatio, 0), 1)
                    };
                }
            }
        } catch {
            // ignore storage errors
        }
        // Default: bottom-right corner
        return { xRatio: 1, yRatio: 1 };
    }

    private savePosition() {
        try {
            localStorage.setItem(POSITION_STORAGE_KEY, JSON.stringify(this.position));
        } catch {
            // ignore storage errors
        }
    }
}
