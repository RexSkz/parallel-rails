/**
 * Game Bootstrap file
 * @author Rex Zeng
 */

import { autoDetectRenderer } from 'pixi.js';
import { Sentry } from './Sentry';
import G from './Global';
import SceneTitle from './scene/SceneTitle';
import MobileKeypad from './MobileKeypad';

import Debug from './Debug';

class ParallelRails {
    constructor(opt: { el: HTMLElement }) {
        // check if parameter is valid
        if (!(opt && opt.el && opt.el.nodeName)) {
            console.error('Parameter el must be an html element'); // eslint-disable-line no-console
            return;
        }
        void this.init(opt.el);
    }

    async init(target: HTMLElement) {
        await this.setupRender(target);
        G.settings.mount();
        if (!G.mobileKeypad) {
            G.mobileKeypad = new MobileKeypad();
        }
        this.setupDebugShortcuts();
        window.Debug?.log('boot', 'Renderer initialized');
        try {
            G.scene = new SceneTitle();
        } catch (e) {
            Sentry.captureException(e);
            console.error(e); // eslint-disable-line no-console
            alert('Script error, open console to get more info.');
        }
    }

    async setupRender(target: HTMLElement) {
        G.renderer = await autoDetectRenderer({
            width: window.innerWidth,
            height: window.innerHeight,
            antialias: false,
            backgroundAlpha: 0,
            autoDensity: true,
            resolution: Math.min(3, Math.max(1, window.devicePixelRatio || 1))
        });
        const canvas = G.renderer.canvas;
        // set renderer to fullscreen
        canvas.style.position = 'fixed';
        canvas.style.top = '0';
        canvas.style.left = '0';
        canvas.style.display = 'block';
        G.viewport.syncNow();
        G.viewport.bindResizeListener();
        // append the canvas of renderer's view to page
        target.appendChild(canvas);
    }

    setupDebugShortcuts() {
        window.addEventListener('keydown', (event) => {
            if (G.nativeInputFocused || !event.ctrlKey || !event.shiftKey) {
                return;
            }
            if (event.code === 'KeyD') {
                if (G.input.isRepeated(G.input.D)) {
                    return;
                }
                event.preventDefault();
                const visible = window.Debug?.toggleHud();
                window.Debug?.log('debug', `Debug HUD ${visible ? 'enabled' : 'disabled'}`);
            } else if (event.code === 'KeyJ') {
                if (G.input.isRepeated(G.input.J)) {
                    return;
                }
                event.preventDefault();
                const json = window.Debug?.openSnapshotWindow();
                if (json) {
                    window.Debug?.log('debug', 'Opened runtime snapshot window');
                }
            }
        });
    }
}

window.Debug = new Debug();

export default ParallelRails;
