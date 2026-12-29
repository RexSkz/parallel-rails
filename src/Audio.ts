import type { SoundHandle } from './types';

export type HitSoundKind = 'orange' | 'green' | 'slider' | 'sliderRelease' | 'bonus';

export default class Audio {
    bgm: SoundHandle;
    private noiseBuffer: AudioBuffer | null;
    private analyser: AnalyserNode | null;
    private freqData: Uint8Array<ArrayBuffer> | null;
    private tappedNodes: WeakSet<AudioNode>;
    private spectrumScratch: Float32Array;

    constructor() {
        this.noiseBuffer = null;
        this.analyser = null;
        this.freqData = null;
        this.tappedNodes = new WeakSet<AudioNode>();
        this.spectrumScratch = new Float32Array(64);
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

    getAudioContextTime(): number | null {
        this.ensureAudioContext();
        if (typeof actx === 'undefined' || !actx) {
            return null;
        }
        return actx.currentTime;
    }

    /**
     * Synthesizes 4 distinct Cyber Transit WebAudio hit sounds with zero latency:
     * - orange (F/J): punchy electronic sub-bass pulse
     * - green  (D/K): crisp crystalline high-frequency snap
     * - slider / sliderRelease: smooth futuristic magnetic chord lock & chime release
     * - bonus  (Space): ascending harmonic warp arpeggio
     */
    playHitSound(kind: HitSoundKind, delaySeconds = 0) {
        this.ensureAudioContext();
        if (typeof actx === 'undefined' || !actx) {
            return false;
        }
        const now = actx.currentTime + Math.max(0, delaySeconds);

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

    /**
     * Taps a playing SoundHandle's WebAudio output node into a shared AnalyserNode
     * without altering audio routing or volume.
     */
    private ensureSpectrumAnalyser(audio?: SoundHandle | null): AnalyserNode | null {
        if (typeof actx === 'undefined' || !actx) {
            return null;
        }
        if (!this.analyser) {
            try {
                const analyser = actx.createAnalyser();
                analyser.fftSize = 256;
                analyser.minDecibels = -86;
                analyser.maxDecibels = -12;
                // Low smoothing for crisp, high-refresh visual response to fast percussion & synth transients
                analyser.smoothingTimeConstant = 0.36;
                this.analyser = analyser;
                this.freqData = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
            } catch {
                return null;
            }
        }
        const tapNode = audio?.panNode || audio?.volumeNode;
        if (tapNode && !this.tappedNodes.has(tapNode)) {
            try {
                tapNode.connect(this.analyser);
                this.tappedNodes.add(tapNode);
            } catch {
                // Ignore nodes belonging to a different AudioContext
            }
        }
        return this.analyser;
    }

    /**
     * Returns real-time normalized [0..1] audio spectrum magnitudes mirrored from center (bass)
     * out to edges (treble), or null when audio is not actively playing.
     */
    sampleSpectrum(barCount: number, audio?: SoundHandle | null): Float32Array | null {
        if (!audio?.playing) {
            return null;
        }
        const analyser = this.ensureSpectrumAnalyser(audio);
        if (!analyser || !this.freqData) {
            return null;
        }
        analyser.getByteFrequencyData(this.freqData);
        if (this.spectrumScratch.length !== barCount) {
            this.spectrumScratch = new Float32Array(barCount);
        }

        const binCount = this.freqData.length; // 128 bins up to Nyquist (~22-24kHz)
        const half = barCount * 0.5;
        const usableMaxBin = Math.min(binCount - 1, 78); // Focus on musically active 40Hz..13kHz range

        for (let i = 0; i < barCount; i++) {
            // Distance from center [0 = bass center, 1 = high-frequency edges]
            const distNorm = Math.min(1, Math.abs(i + 0.5 - half) / Math.max(1, half));
            // Perceptual logarithmic bin mapping
            const startRatio = Math.pow(distNorm, 1.65);
            const endRatio = Math.pow(Math.min(1, distNorm + 1 / Math.max(1, half)), 1.65);
            const binStart = Math.max(1, Math.floor(1 + startRatio * (usableMaxBin - 1)));
            const binEnd = Math.max(binStart, Math.min(usableMaxBin, Math.ceil(1 + endRatio * (usableMaxBin - 1))));

            let peak = 0;
            let sum = 0;
            let count = 0;
            for (let b = binStart; b <= binEnd; b++) {
                const v = this.freqData[b] / 255;
                if (v > peak) peak = v;
                sum += v;
                count++;
            }
            const avg = count > 0 ? sum / count : 0;
            // Emphasize peaks slightly + lift treble slightly so high-hats pop cleanly
            const trebleBoost = 1 + distNorm * 0.35;
            const raw = Math.min(1, (peak * 0.65 + avg * 0.35) * trebleBoost);
            // Gentle contrast curve so quiet floors stay clean while transients snap high
            this.spectrumScratch[i] = Math.pow(raw, 1.15);
        }
        return this.spectrumScratch;
    }

    getCurrentPlayTime(audio: SoundHandle): number {
        return audio.soundNode ? (audio.startOffset + audio.soundNode.context.currentTime - audio.startTime) : 0;
    }
}
