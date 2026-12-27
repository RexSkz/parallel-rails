/// <reference types="vite/client" />

declare global {
    const actx: AudioContext | undefined;
    const sounds: any;
    const makeSound: ((
        source: string,
        loadHandler?: ((source: string) => void) | undefined,
        loadSound?: boolean,
        xhr?: XMLHttpRequest | false,
        failHandler?: ((source: string, error: unknown) => void) | undefined
    ) => any) | undefined;

    type WindowG = import('./Global').GlobalState;
    type WindowDebug = import('./types').DebugApi;

    interface Window {
        _G?: WindowG;
        Debug?: WindowDebug;
    }
}

export {};
