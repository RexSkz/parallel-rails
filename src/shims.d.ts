/// <reference types="vite/client" />

declare global {
    const actx: AudioContext | undefined;
    const sounds: any;

    type WindowG = import('./Global').GlobalState;
    type WindowDebug = import('./types').DebugApi;

    interface Window {
        _G?: WindowG;
        Debug?: WindowDebug;
    }
}

export {};
