/// <reference types="vite/client" />

interface ImportMetaEnv {
    readonly VITE_BEATMAP_API_BASE?: string;
    readonly VITE_SENTRY_DSN?: string;
    readonly VITE_SENTRY_ENVIRONMENT?: string;
    readonly VITE_SENTRY_RELEASE?: string;
}

declare global {
    const __SENTRY_RELEASE__: string;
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
