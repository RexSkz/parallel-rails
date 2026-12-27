/**
 * All global vars such as Data, Scene and something else
 * Required by nearly every single file
 * @author Rex Zeng
 */

import Animation from './Animation';
import Audio from './Audio';
import Graphics from './Graphics';
import Input from './Input';
import Resource from './Resource';
import Settings from './Settings';
import Tick from './Tick';
import Viewport from './Viewport';
import DataConstants from './data/DataConstants';
import { Container } from 'pixi.js';
import type { RepaintRenderer } from './types';

function createGlobalState() {
    return {
        // data structure objects
        constant: DataConstants,
        // animation controller
        animation: new Animation(),
        // input state
        input: new Input(),
        // audio
        audio: new Audio(),
        // graphics
        graphics: new Graphics(),
        // root stage
        rootStage: new Container(),
        // resource loader
        resource: new Resource(),
        // display settings
        settings: new Settings(),
        // tick
        tick: new Tick(),
        // responsive 1280x960 viewport controller
        viewport: new Viewport(),
        // for window resizing
        windowResized: false,
        repaintList: {} as Record<string, RepaintRenderer<any>>,
        // locks
        lock: {
            pixiLoader: false,
            soundLoader: false,
            sceneSwitch: false
        },
        // current scene
        scene: null as any,
        // global renderer
        renderer: null as any,
        // music list
        musics: null as any,
        // current pr data
        currentPr: null as any,
        // last selected music
        lastSelectMusic: -1,
        // game mode
        mode: 'play',
        // current scene name
        sceneName: '',
        // whether a native input element is focused
        nativeInputFocused: false,
        // mobile floating keypad controller
        mobileKeypad: null as import('./MobileKeypad').default | null
    };
}

export type GlobalState = ReturnType<typeof createGlobalState>;

// prevent repeat assignment for window._G
if (!window._G) {
    window._G = createGlobalState();
}

const G: GlobalState = window._G;

export default G;
