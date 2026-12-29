import G from './Global';
import type { AnimatableSprite, PositionSpec, RepaintRenderer, TimingEditorWindow, TimingPoint } from './types';

export function renderLoop(func: () => boolean | void) {
    const l = () => {
        G.input.update();
        G.audio.update();
        G.animation.update();
        G.settings.syncScene();
        G.mobileKeypad?.sync();
        if (func() !== false) {
            G.renderer.render({ container: G.rootStage });
            requestAnimationFrame(l);
        }
    };
    l();
}

export function setPosition<T extends AnimatableSprite>(sprite: T, func: PositionSpec<T>, forceUpdate = false, global = false) {
    if (sprite.label && !forceUpdate) {
        // avoid adding to queue again
        return;
    }
    const painter: RepaintRenderer<T> = Object.assign(() => {
        const result = typeof func === 'function' ? func(G.viewport.width, G.viewport.height, sprite) : func;
        if (result) {
            for (const key in result) {
                Reflect.set(sprite, key, result[key]);
            }
        }
    }, { sprite, sceneName: G.sceneName });
    // add to repaint list
    G.repaintList[sprite.label] = painter;
    // paint once
    painter();
}

export function getPr(url: string) {
    fetch(url).then(res => {
        if (res.ok) {
            res.json().then(data => {
                G.currentPr = data;
            });
        } else {
            console.error(`Get pr failed, code ${res.status}`); // eslint-disable-line no-console
        }
    });
}

export function formatTime(time: number): string {
    const minuteNum = Math.floor(time / 60);
    let minute = String(minuteNum);
    if (minuteNum < 10) minute = '0' + minute;
    time %= 60;
    const secondNum = Math.floor(time);
    let second = String(secondNum);
    if (secondNum < 10) second = '0' + second;
    // fix float error
    time = (time * 1000 - secondNum * 1000) / 1000;
    const millsecNum = Math.floor(time * 1000);
    let millsec = String(millsecNum);
    if (millsecNum < 10) {
        millsec = '00' + millsec;
    } else if (millsecNum < 100) {
        millsec = '0' + millsec;
    }
    return `${minute}:${second}:${millsec}`;
}

export function appendTimingPointEditingWindow(timFunc: (timingPoints: TimingPoint[]) => void, divFunc: (divisor: number) => void): TimingEditorWindow {
    const w = document.createElement('div') as TimingEditorWindow;
    w.className = 'timing-editor-wrapper';
    w.timingPoints = [];
    w.innerHTML = `
        <div class="timing-editor-header">
            <span class="timing-editor-title">Timing Point Editor</span>
            <button type="button" id="timing-point-close">Close (\`)</button>
        </div>
        <fieldset class="timing-list-fieldset">
            <legend>Timing point list</legend>
            <div class="timing-point-table-scroll">
                <table width="100%" cellpadding="5" cellspacing="0">
                    <thead>
                        <tr>
                            <th width="15%">Action</th>
                            <th width="19%">Pos</th>
                            <th width="17%">BPM</th>
                            <th width="17%">Velocity</th>
                            <th width="17%">Metronome</th>
                            <th width="15%">Kiai</th>
                        </tr>
                    </thead>
                    <tbody></tbody>
                </table>
            </div>
            <button id="timing-point-add">Add new timing point</button>
        </fieldset>
        <fieldset>
            <legend>Timing point detail</legend>
            <div class="timing-detail-grid">
                <fieldset>
                    <legend>BPM and position</legend>
                    <p><span>BPM(×1000): </span><input type="number" min="1" id="bpm"></p>
                    <p><span>POS(×1000): </span><input type="number" min="0" id="pos"> <span id="pos-formatted" class="timing-pos-preview">00:00:000</span></p>
                    <p><button id="use-current-time">Use current time</button></p>
                </fieldset>
                <fieldset class="velocity-multiplier-fieldset">
                    <legend>Velocity Multiplier</legend>
                    <div class="velocity-preset-group" role="group" aria-label="Velocity multiplier presets">
                        <button type="button" class="velocity-preset-btn" data-velocity-preset="0.75">0.75x</button>
                        <button type="button" class="velocity-preset-btn" data-velocity-preset="1">1.0x</button>
                        <button type="button" class="velocity-preset-btn" data-velocity-preset="1.5">1.5x</button>
                        <span class="velocity-custom-badge" id="velocity-custom-badge">Custom</span>
                    </div>
                    <div class="velocity-custom-row">
                        <input type="range" min="0.1" max="10" step="0.1" value="1" id="velocity-multiplier-range" aria-label="Velocity multiplier slider">
                        <div class="velocity-input-wrap">
                            <input type="number" min="0.1" max="10" step="0.1" value="1.0" id="velocity-multiplier" aria-label="Velocity multiplier value">
                            <span class="velocity-unit">x</span>
                        </div>
                    </div>
                </fieldset>
                <fieldset>
                    <legend>Metronome</legend>
                    <input type="number" min="2" max="4" id="metronome" value="4"><span> / 4 (For instance, 4 for common and 3 for waltz)</span>
                </fieldset>
                <fieldset>
                    <legend>Kiai setting</legend>
                    <label for="kiai-time">
                        <input type="checkbox" id="kiai-time" onchange="this.blur()">
                        <span>It's kiai time!</span>
                    </label>
                </fieldset>
            </div>
            <p><button id="timing-point-apply">Apply timing point changes</button></p>
        </fieldset>
        <fieldset>
            <legend>Beat snap divisor (1/<span id="divisor-show">4</span>)</legend>
            <p><input type="range" min="1" max="12" step="0.01" value="4" id="divisor" onchange="this.blur()"></p>
            <button id="scale-up">&lt;- Timeline zoom+ -&gt;</button>
            <button id="scale-down">-&gt; Timeline zoom- &lt;-</button>
        </fieldset>
    `;
    const listener = () => {
        timFunc(w.timingPoints);
    };
    w.addEventListener('keydown', listener);
    const divisor = w.querySelector('#divisor') as HTMLInputElement;
    const divisorShow = w.querySelector('#divisor-show') as HTMLSpanElement;
    const changeDivisor = () => {
        let value = 1;
        const currentValue = Number(divisor.value);
        if (currentValue <= 1.5) {
            value = 1;
        } else if (currentValue <= 3) {
            value = 2;
        } else if (currentValue <= 5) {
            value = 4;
        } else if (currentValue <= 7) {
            value = 6;
        } else if (currentValue <= 10) {
            value = 8;
        } else {
            value = 12;
        }
        divisorShow.innerText = String(value);
        divFunc(value);
    };
    divisor.addEventListener('input', changeDivisor);
    w.selectedTimingPointIndex = 0;
    w.destroy = () => {
        divisor.removeEventListener('input', changeDivisor);
        w.removeEventListener('keydown', listener);
        document.body.removeChild(w);
    };
    const controls = w.querySelectorAll('input, select, button');
    for (let i = 0; i < controls.length; i++) {
        const control = controls[i] as HTMLInputElement | HTMLSelectElement | HTMLButtonElement;
        control.onfocus = () => G.nativeInputFocused = true;
        control.onblur = () => G.nativeInputFocused = false;
    }
    document.body.appendChild(w);
    return w;
}
