import type { SoundHandle } from './types';

export type HitSoundKind = 'orange' | 'green' | 'slider' | 'sliderRelease' | 'bonus';

export default class Audio {
    bgm: SoundHandle;
    private noiseBuffer: AudioBuffer | null;

    constructor() {
        this.noiseBuffer = null;
        this.bgm = {
            name: '',
            playing: false,
            buffer: { duration: 0 },
            startOffset: 0,
            startTime: 0,
            fadeOut: () => {},
            fadeIn: () => {},
            playFrom: () => {},
            play: () => {},
            pause: () => {}
        };
        this.bindAudioContextUnlock();
    }

    bindAudioContextUnlock() {
        const unlock = () => {
            if (typeof actx !== 'undefined' && actx && actx.state === 'suspended') {
                void actx.resume().catch(() => {});
            }
        };
        window.addEventListener('pointerdown', unlock, { passive: true });
        window.addEventListener('touchstart', unlock, { passive: true });
        window.addEventListener('keydown', unlock, { passive: true });
    }

    ensureAudioContext() {
        if (typeof actx !== 'undefined' && actx && actx.state === 'suspended') {
            void actx.resume().catch(() => {});
        }
    }

    playBGM(src: string, startTime = 0) {
        this.ensureAudioContext();
        if (!sounds[src]) {
            console.error(`Resource ${src} not loaded!`);
            return false;
        }
        if (src === this.bgm.name && this.bgm.playing) {
            return false;
        }
        this.bgm.fadeOut(1);
        this.bgm = sounds[src] as SoundHandle;
        this.bgm.loop = true;
        this.bgm.playFrom(startTime);
        this.bgm.fadeIn(1);
        return true;
    }

    pauseBGM() {
        this.bgm.pause();
    }

    playSE(src: string) {
        this.ensureAudioContext();
        if (!sounds[src]) {
            console.error(`Resource ${src} not loaded!`);
            return false;
        }
        sounds[src].loop = false;
        sounds[src].play();
        return true;
    }

    /**
     * Synthesizes 4 distinct Cyber Transit WebAudio hit sounds with zero latency:
     * - orange (F/J): punchy electronic sub-bass pulse
     * - green  (D/K): crisp crystalline high-frequency snap
     * - slider / sliderRelease: smooth futuristic magnetic chord lock & chime release
     * - bonus  (Space): ascending harmonic warp arpeggio
     */
    playHitSound(kind: HitSoundKind) {
        this.ensureAudioContext();
        if (typeof actx === 'undefined' || !actx) {
            return false;
        }
        const now = actx.currentTime;

        if (kind === 'orange') {
            // Tight electronic bass punch (low frequency body + clean transient click)
            const bodyOsc = actx.createOscillator();
            const bodyGain = actx.createGain();
            bodyOsc.type = 'triangle';
            bodyOsc.frequency.setValueAtTime(175, now);
            bodyOsc.frequency.exponentialRampToValueAtTime(54, now + 0.085);
            bodyGain.gain.setValueAtTime(0.42, now);
            bodyGain.gain.exponentialRampToValueAtTime(0.001, now + 0.105);
            bodyOsc.connect(bodyGain);
            bodyGain.connect(actx.destination);
            bodyOsc.start(now);
            bodyOsc.stop(now + 0.11);

            const subOsc = actx.createOscillator();
            const subGain = actx.createGain();
            subOsc.type = 'sine';
            subOsc.frequency.setValueAtTime(115, now);
            subOsc.frequency.exponentialRampToValueAtTime(46, now + 0.09);
            subGain.gain.setValueAtTime(0.35, now);
            subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
            subOsc.connect(subGain);
            subGain.connect(actx.destination);
            subOsc.start(now);
            subOsc.stop(now + 0.12);
            return true;
        }

        if (kind === 'green') {
            // Crisp crystalline high-frequency rim/hat snap
            const noise = this.getNoiseBuffer(actx);
            if (noise) {
                const src = actx.createBufferSource();
                src.buffer = noise;
                const filter = actx.createBiquadFilter();
                filter.type = 'highpass';
                filter.frequency.setValueAtTime(3400, now);
                const gain = actx.createGain();
                gain.gain.setValueAtTime(0.24, now);
                gain.gain.exponentialRampToValueAtTime(0.001, now + 0.048);
                src.connect(filter);
                filter.connect(gain);
                gain.connect(actx.destination);
                src.start(now);
                src.stop(now + 0.055);
            }

            const ping1 = actx.createOscillator();
            const ping1Gain = actx.createGain();
            ping1.type = 'sine';
            ping1.frequency.setValueAtTime(1280, now);
            ping1.frequency.exponentialRampToValueAtTime(920, now + 0.055);
            ping1Gain.gain.setValueAtTime(0.22, now);
            ping1Gain.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
            ping1.connect(ping1Gain);
            ping1Gain.connect(actx.destination);
            ping1.start(now);
            ping1.stop(now + 0.07);

            const ping2 = actx.createOscillator();
            const ping2Gain = actx.createGain();
            ping2.type = 'triangle';
            ping2.frequency.setValueAtTime(2150, now);
            ping2Gain.gain.setValueAtTime(0.11, now);
            ping2Gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
            ping2.connect(ping2Gain);
            ping2Gain.connect(actx.destination);
            ping2.start(now);
            ping2.stop(now + 0.05);
            return true;
        }

        if (kind === 'slider') {
            // Futuristic magnetic lock harmonic fifth (C5 + G5)
            const freqs = [523.25, 783.99];
            freqs.forEach((freq, idx) => {
                const osc = actx.createOscillator();
                const gain = actx.createGain();
                osc.type = idx === 0 ? 'triangle' : 'sine';
                osc.frequency.setValueAtTime(freq * 0.94, now);
                osc.frequency.exponentialRampToValueAtTime(freq, now + 0.04);
                gain.gain.setValueAtTime(idx === 0 ? 0.2 : 0.14, now);
                gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
                osc.connect(gain);
                gain.connect(actx.destination);
                osc.start(now);
                osc.stop(now + 0.15);
            });
            return true;
        }

        if (kind === 'sliderRelease') {
            // Clean crystal tail-release chime (C6)
            const osc = actx.createOscillator();
            const gain = actx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(1046.5, now);
            osc.frequency.exponentialRampToValueAtTime(1318.5, now + 0.06);
            gain.gain.setValueAtTime(0.18, now);
            gain.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
            osc.connect(gain);
            gain.connect(actx.destination);
            osc.start(now);
            osc.stop(now + 0.1);
            return true;
        }

        if (kind === 'bonus') {
            // Sparkling ascending warp triad (D5 -> A5 -> D6)
            const notes = [587.33, 880.0, 1174.66];
            notes.forEach((freq, idx) => {
                const start = now + idx * 0.028;
                const osc = actx.createOscillator();
                const gain = actx.createGain();
                osc.type = 'sine';
                osc.frequency.setValueAtTime(freq, start);
                osc.frequency.exponentialRampToValueAtTime(freq * 1.04, start + 0.14);
                gain.gain.setValueAtTime(0.001, start);
                gain.gain.linearRampToValueAtTime(0.18 - idx * 0.02, start + 0.01);
                gain.gain.exponentialRampToValueAtTime(0.001, start + 0.18);
                osc.connect(gain);
                gain.connect(actx.destination);
                osc.start(start);
                osc.stop(start + 0.19);
            });
            return true;
        }

        return false;
    }

    private getNoiseBuffer(context: AudioContext): AudioBuffer | null {
        if (this.noiseBuffer) {
            return this.noiseBuffer;
        }
        try {
            const length = Math.floor(context.sampleRate * 0.08);
            const buffer = context.createBuffer(1, length, context.sampleRate);
            const data = buffer.getChannelData(0);
            for (let i = 0; i < length; i++) {
                data[i] = Math.random() * 2 - 1;
            }
            this.noiseBuffer = buffer;
            return buffer;
        } catch {
            return null;
        }
    }

    update() {}

    getCurrentPlayTime(audio: SoundHandle): number {
        return audio.soundNode ? (audio.startOffset + audio.soundNode.context.currentTime - audio.startTime) : 0;
    }
}
