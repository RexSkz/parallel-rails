/**
 * Persistent media-cached resource loader (Browser Cache Storage + in-memory dedupe)
 * @author Rex Zeng
 */

import { Assets, Texture } from 'pixi.js';
import type { SoundHandle } from './types';

const MEDIA_CACHE_NAME = 'parallel-rails-media-v1';

async function openMediaCache(): Promise<Cache | null> {
    if (typeof window === 'undefined' || !('caches' in window)) {
        return null;
    }
    try {
        return await window.caches.open(MEDIA_CACHE_NAME);
    } catch {
        return null;
    }
}

/**
 * Fetches an immutable media asset (image/audio) with persistent Cache Storage first,
 * eliminating GitHub Pages' 10-minute max-age revalidation & repeat downloads on reload.
 */
async function fetchMediaWithCache(src: string): Promise<Response> {
    const canonicalUrl = new URL(src, window.location.href).href;
    const cache = await openMediaCache();
    if (cache) {
        try {
            const cached = await cache.match(canonicalUrl);
            if (cached && cached.ok) {
                return cached;
            }
        } catch {
            // Fall through to network fetch
        }
    }

    const response = await fetch(canonicalUrl, { cache: 'force-cache' });
    if (!response.ok) {
        throw new Error(`Failed to fetch media '${src}' (HTTP ${response.status})`);
    }
    if (cache) {
        // Store a clone in persistent Cache Storage for instant zero-network loads across reloads
        void cache.put(canonicalUrl, response.clone()).catch(() => {});
    }
    return response;
}

export default class Resource {
    remains: number;
    currentLoad: string;
    loadedGraphics: Set<string>;
    private loadedTextures: Map<string, Texture>;
    private inFlightGraphics: Map<string, Promise<Texture | null>>;
    private inFlightAudio: Map<string, Promise<SoundHandle | null>>;

    constructor() {
        this.remains = 0;
        this.currentLoad = '';
        this.loadedGraphics = new Set<string>();
        this.loadedTextures = new Map<string, Texture>();
        this.inFlightGraphics = new Map<string, Promise<Texture | null>>();
        this.inFlightAudio = new Map<string, Promise<SoundHandle | null>>();
        if (typeof sounds !== 'undefined' && sounds) {
            sounds.onProgress = this.updateLoaderData.bind(this);
            sounds.onFailed = this.setLoaderErrorMsg.bind(this);
            sounds.whenLoaded = () => {};
        }
    }

    load(res: { audio?: string[]; graphics?: string[] }) {
        const audioList = res.audio ? Array.from(new Set(res.audio)).filter(src => !this.audio(src)) : [];
        const graphicsList = res.graphics ? Array.from(new Set(res.graphics)).filter(src => !this.loadedGraphics.has(src)) : [];
        this.remains = audioList.length + graphicsList.length;

        for (const src of audioList) {
            void this.loadAudio(src)
                .then(() => {
                    this.updateLoaderData(null, { url: src });
                })
                .catch((err) => {
                    this.setLoaderErrorMsg(err);
                    this.updateLoaderData(null, { url: src });
                });
        }

        for (const src of graphicsList) {
            void this.loadTexture(src)
                .then(() => {
                    this.updateLoaderData(null, { url: src });
                })
                .catch((err) => {
                    this.setLoaderErrorMsg(err);
                    this.updateLoaderData(null, { url: src });
                });
        }
    }

    loadTexture(src: string): Promise<Texture | null> {
        const existing = this.loadedTextures.get(src);
        if (existing) {
            return Promise.resolve(existing);
        }
        const pending = this.inFlightGraphics.get(src);
        if (pending) {
            return pending;
        }
        const task = this.loadTextureInternal(src).finally(() => {
            this.inFlightGraphics.delete(src);
        });
        this.inFlightGraphics.set(src, task);
        return task;
    }

    private async loadTextureInternal(src: string): Promise<Texture | null> {
        const isBitmapImage = /\.(png|jpe?g|webp|gif|avif)(\?.*)?$/i.test(src);
        if (isBitmapImage && typeof createImageBitmap === 'function') {
            try {
                const res = await fetchMediaWithCache(src);
                const blob = await res.blob();
                const bitmap = await createImageBitmap(blob);
                const texture = Texture.from(bitmap);
                this.loadedGraphics.add(src);
                this.loadedTextures.set(src, texture);
                return texture;
            } catch {
                // Fall back to Pixi Assets.load if bitmap path fails
            }
        }
        const loaded = await Assets.load<Texture>(src);
        this.loadedGraphics.add(src);
        if (loaded) {
            this.loadedTextures.set(src, loaded);
        }
        return loaded || null;
    }

    loadAudio(src: string): Promise<SoundHandle | null> {
        const existing = this.audio(src);
        if (existing) {
            return Promise.resolve(existing);
        }
        const pending = this.inFlightAudio.get(src);
        if (pending) {
            return pending;
        }
        const task = this.loadAudioInternal(src).finally(() => {
            this.inFlightAudio.delete(src);
        });
        this.inFlightAudio.set(src, task);
        return task;
    }

    private async loadAudioInternal(src: string): Promise<SoundHandle | null> {
        if (typeof actx === 'undefined' || !actx || typeof makeSound !== 'function' || typeof sounds === 'undefined') {
            return null;
        }
        const response = await fetchMediaWithCache(src);
        const arrayBuffer = await response.arrayBuffer();
        const audioBuffer = await actx.decodeAudioData(arrayBuffer);

        const soundSprite = makeSound(src, undefined, false, false, this.setLoaderErrorMsg.bind(this));
        soundSprite.name = src;
        soundSprite.buffer = audioBuffer;
        soundSprite.hasLoaded = true;
        sounds[src] = soundSprite;
        return soundSprite as SoundHandle;
    }

    updateLoaderData(_: unknown, url: string | { url: string } | null) {
        this.remains = Math.max(0, this.remains - 1);
        this.currentLoad = typeof url === 'string' ? url : (url?.url || '');
    }

    setLoaderErrorMsg(msg: unknown) {
        console.error(msg);
    }

    graphics(resourceName: string): Texture | null {
        const cached = this.loadedTextures.get(resourceName);
        if (cached) {
            return cached;
        }
        if (!this.loadedGraphics.has(resourceName)) {
            return null;
        }
        const res = Texture.from(resourceName);
        return res || null;
    }

    audio(resourceName: string) {
        const res = typeof sounds !== 'undefined' ? sounds[resourceName] : null;
        return (res && res.hasLoaded) ? res : null;
    }
}
