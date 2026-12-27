/**
 * Cyber Transit cloud save bar & editor token modal for SceneEditor
 */

import { DateTime } from 'luxon';
import G from './Global';
import {
    clearEditorToken,
    getEditorToken,
    saveBeatmapToCloud,
    setEditorToken
} from './BeatmapApi';
import type { BeatmapData, MusicMeta } from './types';

const BAR_ID = 'parallel-rails-editor-cloud-bar';
const MODAL_ID = 'parallel-rails-editor-token-modal';
const TOAST_ID = 'parallel-rails-editor-toast';

type EditorCloudTarget = {
    music: MusicMeta;
    data: BeatmapData;
    storageKey: string;
    uncached: boolean;
    cloudVersion: number | null;
    cloudSource: 'cloud' | 'static';
};

export default class EditorCloudBar {
    private target: EditorCloudTarget;
    private root: HTMLDivElement;
    private saveBtn: HTMLButtonElement;
    private saveLabel: HTMLSpanElement;
    private dirtyDot: HTMLSpanElement;
    private tokenBtn: HTMLButtonElement;
    private toastEl: HTMLDivElement;
    private modalEl: HTMLDivElement | null;
    private saving: boolean;
    private toastTimer: number | null;

    constructor(target: EditorCloudTarget) {
        this.target = target;
        this.saving = false;
        this.toastTimer = null;
        this.modalEl = null;

        document.getElementById(BAR_ID)?.remove();
        document.getElementById(MODAL_ID)?.remove();
        document.getElementById(TOAST_ID)?.remove();

        const root = document.createElement('div');
        root.id = BAR_ID;
        root.className = 'editor-cloud-bar';

        const saveBtn = document.createElement('button');
        saveBtn.type = 'button';
        saveBtn.className = 'editor-cloud-save-btn';
        saveBtn.title = '保存谱面至云端 (Ctrl+S)';

        const dirtyDot = document.createElement('span');
        dirtyDot.className = 'editor-cloud-dirty-dot';

        const saveLabel = document.createElement('span');
        saveLabel.textContent = '☁ 云端保存';

        saveBtn.appendChild(dirtyDot);
        saveBtn.appendChild(saveLabel);

        const tokenBtn = document.createElement('button');
        tokenBtn.type = 'button';
        tokenBtn.className = 'editor-cloud-token-btn';
        tokenBtn.title = '配置云端保存口令 (EDITOR_TOKEN)';
        tokenBtn.textContent = '🔑';

        root.appendChild(saveBtn);
        root.appendChild(tokenBtn);
        document.body.appendChild(root);

        const toastEl = document.createElement('div');
        toastEl.id = TOAST_ID;
        toastEl.className = 'editor-cloud-toast';
        toastEl.hidden = true;
        document.body.appendChild(toastEl);

        this.root = root;
        this.saveBtn = saveBtn;
        this.saveLabel = saveLabel;
        this.dirtyDot = dirtyDot;
        this.tokenBtn = tokenBtn;
        this.toastEl = toastEl;

        saveBtn.addEventListener('click', (event) => {
            event.stopPropagation();
            saveBtn.blur();
            void this.triggerSave();
        });

        tokenBtn.addEventListener('click', (event) => {
            event.stopPropagation();
            tokenBtn.blur();
            this.openTokenModal();
        });

        this.syncStatus();
    }

    syncStatus() {
        this.dirtyDot.hidden = !this.target.uncached;
        if (this.saving) {
            this.saveLabel.textContent = '☁ 保存中...';
            this.saveBtn.disabled = true;
            return;
        }
        this.saveBtn.disabled = false;
        const versionTag = this.target.cloudVersion !== null ? ` v${this.target.cloudVersion}` : '';
        this.saveLabel.textContent = `☁ 保存${versionTag}`;
        this.tokenBtn.classList.toggle('has-token', Boolean(getEditorToken()));
    }

    async triggerSave(force = false): Promise<boolean> {
        if (this.saving) {
            return false;
        }
        const token = getEditorToken();
        if (!token) {
            this.openTokenModal('请先输入云端保存口令（与 Worker 中的 EDITOR_TOKEN 一致）', () => {
                void this.triggerSave(force);
            });
            return false;
        }

        this.saving = true;
        this.syncStatus();

        const timingPoints = this.target.data.timingPoints.filter(tp => !tp.inferred);
        const result = await saveBeatmapToCloud(
            this.target.music,
            {
                timingPoints: timingPoints.length ? timingPoints : this.target.data.timingPoints,
                hitObjects: this.target.data.hitObjects
            },
            {
                token,
                expectedVersion: this.target.cloudVersion ?? 0,
                force
            }
        );

        this.saving = false;

        if (result.ok) {
            this.target.cloudVersion = result.version;
            this.target.cloudSource = 'cloud';
            this.target.uncached = false;
            localStorage.removeItem(this.target.storageKey);
            this.syncStatus();
            this.showToast(`已同步至云端 (v${result.version})`, 'success');
            return true;
        }

        if (result.reason === 'unauthorized') {
            this.syncStatus();
            this.openTokenModal('口令验证失败（401），请重新输入正确的 EDITOR_TOKEN', () => {
                void this.triggerSave(force);
            });
            return false;
        }

        if (result.reason === 'conflict') {
            this.syncStatus();
            const overwrite = confirm(
                `云端已有更新版本 (v${result.currentVersion ?? '?'})，是否用当前编辑器内容强制覆盖？`
            );
            if (overwrite) {
                return this.triggerSave(true);
            }
            this.showToast('已取消覆盖，云端版本保持不变', 'warn');
            return false;
        }

        // Network or unconfigured Worker: save local draft backup so no work is lost
        const dt = DateTime.now().toFormat('yyyy-M-d H:m:s');
        try {
            localStorage.setItem(this.target.storageKey, JSON.stringify({ time: dt, data: this.target.data }));
            this.target.uncached = false;
        } catch {
            // ignore storage quota errors
        }
        this.syncStatus();
        this.showToast(`云端暂不可用（${result.message}），已备份到本地缓存`, 'warn');
        return false;
    }

    openTokenModal(notice?: string, onSaved?: () => void) {
        this.closeTokenModal();

        const overlay = document.createElement('div');
        overlay.id = MODAL_ID;
        overlay.className = 'editor-token-modal-backdrop';

        const card = document.createElement('div');
        card.className = 'editor-token-modal';
        card.innerHTML = `
            <div class="editor-token-modal-head">
                <span>CLOUD EDITOR TOKEN</span>
                <button type="button" class="editor-token-close" aria-label="Close">×</button>
            </div>
            <p class="editor-token-desc">输入 Cloudflare Worker 中配置的 <code>EDITOR_TOKEN</code> 口令。口令仅保存在当前浏览器本地，不会上传到仓库。</p>
            ${notice ? `<p class="editor-token-notice">${notice}</p>` : ''}
            <div class="editor-token-input-row">
                <input type="password" class="editor-token-input" placeholder="输入 EDITOR_TOKEN 口令..." autocomplete="off" />
                <button type="button" class="editor-token-eye">显示</button>
            </div>
            <div class="editor-token-actions">
                <button type="button" class="editor-token-clear">清除本地口令</button>
                <div class="editor-token-actions-right">
                    <button type="button" class="editor-token-cancel">取消</button>
                    <button type="button" class="editor-token-confirm">确认并保存</button>
                </div>
            </div>
        `;

        overlay.appendChild(card);
        document.body.appendChild(overlay);
        this.modalEl = overlay;

        G.nativeInputFocused = true;
        G.mobileKeypad?.sync();

        const input = card.querySelector('.editor-token-input') as HTMLInputElement;
        const eyeBtn = card.querySelector('.editor-token-eye') as HTMLButtonElement;
        const closeBtn = card.querySelector('.editor-token-close') as HTMLButtonElement;
        const cancelBtn = card.querySelector('.editor-token-cancel') as HTMLButtonElement;
        const clearBtn = card.querySelector('.editor-token-clear') as HTMLButtonElement;
        const confirmBtn = card.querySelector('.editor-token-confirm') as HTMLButtonElement;

        input.value = getEditorToken();
        requestAnimationFrame(() => input.focus());

        const submit = () => {
            const val = input.value.trim();
            if (!val) {
                input.focus();
                return;
            }
            setEditorToken(val);
            this.closeTokenModal();
            this.syncStatus();
            if (onSaved) {
                onSaved();
            } else {
                this.showToast('口令已保存到本机浏览器', 'success');
            }
        };

        eyeBtn.addEventListener('click', () => {
            const nextType = input.type === 'password' ? 'text' : 'password';
            input.type = nextType;
            eyeBtn.textContent = nextType === 'password' ? '显示' : '隐藏';
            input.focus();
        });

        input.addEventListener('keydown', (event) => {
            event.stopPropagation();
            if (event.key === 'Enter') {
                event.preventDefault();
                submit();
            } else if (event.key === 'Escape') {
                event.preventDefault();
                this.closeTokenModal();
            }
        });

        closeBtn.addEventListener('click', () => this.closeTokenModal());
        cancelBtn.addEventListener('click', () => this.closeTokenModal());
        clearBtn.addEventListener('click', () => {
            clearEditorToken();
            input.value = '';
            this.syncStatus();
            this.showToast('已清除本机保存的口令', 'warn');
            this.closeTokenModal();
        });
        confirmBtn.addEventListener('click', () => submit());

        overlay.addEventListener('pointerdown', (event) => {
            if (event.target === overlay) {
                this.closeTokenModal();
            }
        });
    }

    closeTokenModal() {
        if (this.modalEl) {
            this.modalEl.remove();
            this.modalEl = null;
        }
        G.nativeInputFocused = false;
        G.mobileKeypad?.sync();
    }

    showToast(message: string, tone: 'success' | 'warn' = 'success') {
        if (this.toastTimer !== null) {
            window.clearTimeout(this.toastTimer);
        }
        this.toastEl.textContent = message;
        this.toastEl.dataset.tone = tone;
        this.toastEl.hidden = false;
        this.toastTimer = window.setTimeout(() => {
            this.toastEl.hidden = true;
            this.toastTimer = null;
        }, 3200);
    }

    destroy() {
        this.closeTokenModal();
        if (this.toastTimer !== null) {
            window.clearTimeout(this.toastTimer);
            this.toastTimer = null;
        }
        this.root.remove();
        this.toastEl.remove();
    }
}
