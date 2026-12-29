import G from '../Global';
import { formatTime } from '../Functions';
import {
    formatVelocityMultiplierValue,
    MAX_VELOCITY_MULTIPLIER,
    MIN_VELOCITY_MULTIPLIER,
    sanitizeVelocityMultiplier
} from '../gameplay/BeatmapSanitizer';
import type { TimingPointDraft } from '../types';
import type { SceneEditorCommandTarget } from './SceneEditorCommands';
import { createAddTimingPointCommand, createRemoveTimingPointCommand, createUpdateTimingPointCommand } from './SceneEditorTimingPointCommandFactory';

function updateTimingPointPosPreview(tpWindow: SceneEditorCommandTarget['tpWindow'], pos1000: number, inferred = false) {
    const posFormatted = tpWindow.querySelector('#pos-formatted') as HTMLSpanElement | null;
    if (posFormatted) {
        posFormatted.textContent = inferred ? 'Start' : formatTime(Math.max(0, pos1000) / 1000);
    }
}

function updateSelectedRowHighlight(
    tpWindow: SceneEditorCommandTarget['tpWindow'],
    selectedIndex: number,
    scrollIntoView = false
) {
    const rows = tpWindow.querySelectorAll('tbody tr');
    for (let i = 0; i < rows.length; i++) {
        const isSelected = i === selectedIndex;
        rows[i].classList.toggle('selected', isSelected);
        if (isSelected) {
            rows[i].setAttribute('aria-selected', 'true');
            if (scrollIntoView && tpWindow.style.visibility === 'visible') {
                rows[i].scrollIntoView({ block: 'nearest' });
            }
        } else {
            rows[i].removeAttribute('aria-selected');
        }
    }
}

function syncVelocityMultiplierPresetHighlight(
    tpWindow: SceneEditorCommandTarget['tpWindow'],
    velocityMultiplier: number
) {
    const presetButtons = tpWindow.querySelectorAll('.velocity-preset-btn');
    let matchedPreset = false;
    for (let i = 0; i < presetButtons.length; i++) {
        const btn = presetButtons[i] as HTMLButtonElement;
        const presetValue = Number(btn.dataset.velocityPreset);
        const isActive = Number.isFinite(presetValue) && Math.abs(presetValue - velocityMultiplier) < 1e-6;
        btn.classList.toggle('is-active', isActive);
        btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
        if (isActive) {
            matchedPreset = true;
        }
    }
    const customBadge = tpWindow.querySelector('#velocity-custom-badge') as HTMLSpanElement | null;
    if (customBadge) {
        customBadge.classList.toggle('is-active', !matchedPreset);
    }
}

function syncVelocityMultiplierControls(
    tpWindow: SceneEditorCommandTarget['tpWindow'],
    velocityMultiplier: number,
    readOnly: boolean
) {
    const normalized = sanitizeVelocityMultiplier(velocityMultiplier);
    const numberInput = tpWindow.querySelector('#velocity-multiplier') as HTMLInputElement | null;
    const rangeInput = tpWindow.querySelector('#velocity-multiplier-range') as HTMLInputElement | null;
    if (numberInput) {
        numberInput.value = formatVelocityMultiplierValue(normalized);
        numberInput.disabled = readOnly;
    }
    if (rangeInput) {
        rangeInput.value = String(normalized);
        rangeInput.disabled = readOnly;
    }
    const presetButtons = tpWindow.querySelectorAll('.velocity-preset-btn');
    for (let i = 0; i < presetButtons.length; i++) {
        (presetButtons[i] as HTMLButtonElement).disabled = readOnly;
    }
    syncVelocityMultiplierPresetHighlight(tpWindow, normalized);
}

export function syncTimingPointDetailForm(
    scene: SceneEditorCommandTarget,
    index: number,
    scrollIntoView = false
) {
    const point = scene.data.timingPoints[index];
    if (!point) {
        return;
    }
    scene.tpWindow.selectedTimingPointIndex = index;
    (scene.tpWindow.querySelector('#bpm') as HTMLInputElement).value = String(point.bpm1000);
    (scene.tpWindow.querySelector('#pos') as HTMLInputElement).value = String(point.pos1000);
    updateTimingPointPosPreview(scene.tpWindow, point.pos1000, Boolean(point.inferred));
    (scene.tpWindow.querySelector('#metronome') as HTMLInputElement).value = String(point.metronome);
    (scene.tpWindow.querySelector('#kiai-time') as HTMLInputElement).checked = Boolean(point.kiai);
    const readOnly = Boolean(point.inferred);
    (scene.tpWindow.querySelector('#bpm') as HTMLInputElement).disabled = readOnly;
    (scene.tpWindow.querySelector('#pos') as HTMLInputElement).disabled = readOnly;
    (scene.tpWindow.querySelector('#metronome') as HTMLInputElement).disabled = readOnly;
    (scene.tpWindow.querySelector('#kiai-time') as HTMLInputElement).disabled = readOnly;
    (scene.tpWindow.querySelector('#timing-point-apply') as HTMLButtonElement).disabled = readOnly;
    syncVelocityMultiplierControls(
        scene.tpWindow,
        sanitizeVelocityMultiplier(point.velocityMultiplier),
        readOnly
    );
    updateSelectedRowHighlight(scene.tpWindow, index, scrollIntoView);
}

function readTimingPointDraft(scene: SceneEditorCommandTarget): TimingPointDraft | null {
    const index = scene.tpWindow.selectedTimingPointIndex ?? 0;
    if (!scene.data.timingPoints[index]) {
        return null;
    }
    const velocityInput = scene.tpWindow.querySelector('#velocity-multiplier') as HTMLInputElement | null;
    return {
        index,
        bpm1000: Number((scene.tpWindow.querySelector('#bpm') as HTMLInputElement).value),
        pos1000: Number((scene.tpWindow.querySelector('#pos') as HTMLInputElement).value),
        metronome: Number((scene.tpWindow.querySelector('#metronome') as HTMLInputElement).value),
        velocityMultiplier: sanitizeVelocityMultiplier(velocityInput?.value),
        kiai: Boolean((scene.tpWindow.querySelector('#kiai-time') as HTMLInputElement).checked)
    };
}

function commitTimingPointDraft(scene: SceneEditorCommandTarget) {
    const draft = readTimingPointDraft(scene);
    if (!draft) {
        return;
    }
    if (scene.data.timingPoints[draft.index]?.inferred) {
        syncTimingPointDetailForm(scene, draft.index);
        return;
    }
    const command = createUpdateTimingPointCommand(scene, draft);
    scene.commandHistory.execute(command);
}

function ensureTimingPointCommandBindings(scene: SceneEditorCommandTarget) {
    if (scene.tpWindow.dataset.commandBindings === 'true') {
        return;
    }
    scene.tpWindow.addEventListener('click', (event) => {
        const target = event.target as HTMLElement | null;
        if (!target) {
            return;
        }
        const button = target.closest('button');
        if (!button) {
            return;
        }
        if (button.id === 'timing-point-close') {
            scene.hitObjectWindow.stage.visible = true;
            scene.tpWindow.style.opacity = '0';
            scene.tpWindow.style.visibility = 'hidden';
            G.nativeInputFocused = false;
            if (document.activeElement instanceof HTMLElement) {
                document.activeElement.blur();
            }
            G.mobileKeypad?.sync();
            return;
        }
        if (button.classList.contains('velocity-preset-btn')) {
            const index = scene.tpWindow.selectedTimingPointIndex ?? 0;
            if (scene.data.timingPoints[index]?.inferred) {
                return;
            }
            const presetValue = sanitizeVelocityMultiplier(button.dataset.velocityPreset);
            syncVelocityMultiplierControls(scene.tpWindow, presetValue, false);
            button.blur();
            commitTimingPointDraft(scene);
            return;
        }
        if (button.id === 'timing-point-apply') {
            commitTimingPointDraft(scene);
            return;
        }
        if (button.id === 'timing-point-add') {
            const addedPos1000 = Math.round(scene.data.currentTime * 1000);
            const command = createAddTimingPointCommand(scene);
            scene.commandHistory.execute(command);
            let addedIndex = scene.data.timingPoints.length - 1;
            for (let i = scene.data.timingPoints.length - 1; i >= 0; i--) {
                if (!scene.data.timingPoints[i].inferred && scene.data.timingPoints[i].pos1000 === addedPos1000) {
                    addedIndex = i;
                    break;
                }
            }
            syncTimingPointDetailForm(scene, addedIndex, true);
            return;
        }
        if (button.id === 'timing-point-remove') {
            const row = button.closest('tr');
            const tbody = scene.tpWindow.querySelector('tbody');
            if (!row || !tbody) {
                return;
            }
            const rows = Array.from(tbody.querySelectorAll('tr'));
            const index = rows.indexOf(row as HTMLTableRowElement);
            if (index < 0) {
                return;
            }
            if (scene.data.timingPoints[index]?.inferred) {
                return;
            }
            const command = createRemoveTimingPointCommand(scene, index);
            scene.commandHistory.execute(command);
            syncTimingPointDetailForm(scene, Math.max(index - 1, 0), true);
            return;
        }
        if (button.id === 'use-current-time') {
            const pos1000 = Math.round(scene.data.currentTime * 1000);
            (scene.tpWindow.querySelector('#pos') as HTMLInputElement).value = String(pos1000);
            updateTimingPointPosPreview(scene.tpWindow, pos1000);
        }
    });
    scene.tpWindow.addEventListener('click', (event) => {
        const target = event.target as HTMLElement | null;
        if (!target) {
            return;
        }
        const row = target.closest('tr');
        const tbody = scene.tpWindow.querySelector('tbody');
        if (!row || !tbody) {
            return;
        }
        const rows = Array.from(tbody.querySelectorAll('tr'));
        const index = rows.indexOf(row as HTMLTableRowElement);
        if (index >= 0) {
            syncTimingPointDetailForm(scene, index);
        }
    });
    scene.tpWindow.addEventListener('input', (event) => {
        const target = event.target as HTMLElement | null;
        if (!(target instanceof HTMLInputElement)) {
            return;
        }
        if (target.id === 'pos') {
            const val = Number(target.value);
            if (Number.isFinite(val)) {
                updateTimingPointPosPreview(scene.tpWindow, val);
            }
            return;
        }
        if (target.id === 'velocity-multiplier-range') {
            const val = sanitizeVelocityMultiplier(target.value);
            const numberInput = scene.tpWindow.querySelector('#velocity-multiplier') as HTMLInputElement | null;
            if (numberInput) {
                numberInput.value = formatVelocityMultiplierValue(val);
            }
            syncVelocityMultiplierPresetHighlight(scene.tpWindow, val);
            return;
        }
        if (target.id === 'velocity-multiplier') {
            const raw = Number(target.value);
            if (Number.isFinite(raw) && raw >= MIN_VELOCITY_MULTIPLIER && raw <= MAX_VELOCITY_MULTIPLIER) {
                const normalized = sanitizeVelocityMultiplier(raw);
                const rangeInput = scene.tpWindow.querySelector('#velocity-multiplier-range') as HTMLInputElement | null;
                if (rangeInput) {
                    rangeInput.value = String(normalized);
                }
                syncVelocityMultiplierPresetHighlight(scene.tpWindow, normalized);
            }
        }
    });
    scene.tpWindow.addEventListener('change', (event) => {
        const target = event.target as HTMLElement | null;
        if (!(target instanceof HTMLInputElement)) {
            return;
        }
        if (target.id === 'velocity-multiplier-range') {
            const val = sanitizeVelocityMultiplier(target.value);
            syncVelocityMultiplierControls(scene.tpWindow, val, false);
            target.blur();
            commitTimingPointDraft(scene);
            return;
        }
        if (target.id === 'velocity-multiplier') {
            const val = sanitizeVelocityMultiplier(target.value);
            syncVelocityMultiplierControls(scene.tpWindow, val, false);
            commitTimingPointDraft(scene);
            return;
        }
        if (!['bpm', 'pos', 'metronome', 'kiai-time'].includes(target.id)) {
            return;
        }
        commitTimingPointDraft(scene);
    });
    scene.tpWindow.dataset.commandBindings = 'true';
}

export function handleSceneEditorUiCommands(scene: SceneEditorCommandTarget): boolean {
    ensureTimingPointCommandBindings(scene);
    if (G.input.isPressed(G.input.H)) {
        scene.helpWindow.stage.visible = !scene.helpWindow.stage.visible;
        scene.tpWindow.style.display = scene.helpWindow.stage.visible ? 'none' : 'block';
        return true;
    }
    if (G.input.isPressed(G.input.APOSTROPHE)) {
        scene.hitObjectWindow.stage.visible = !scene.hitObjectWindow.stage.visible;
        scene.tpWindow.style.opacity = String(1 - Number(scene.tpWindow.style.opacity));
        scene.tpWindow.style.visibility = Number(scene.tpWindow.style.opacity) ? 'visible' : 'hidden';
        return true;
    }
    if (G.input.isRepeated(G.input.CTRL) && G.input.isPressed(G.input.S)) {
        scene.saveToCloud();
        return true;
    }
    if (G.input.isPressed(G.input.F12)) {
        alert('Now I will show current data in a new window and assume you will save them into the .pr file.');
        const exportedData = {
            timingPoints: scene.data.timingPoints,
            hitObjects: scene.data.hitObjects
        };
        const data = window.Debug?.openJsonWindow(`Content of beatmap '${scene.storageKey}'`, exportedData)
            || JSON.stringify(exportedData, null, 2);
        window.Debug?.log('editor', 'Opened beatmap export window', {
            storageKey: scene.storageKey,
            length: data.length
        });
        scene.uncached = false;
        return true;
    }
    return false;
}
