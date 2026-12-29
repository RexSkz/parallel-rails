/**
 * Hit object window in editor
 * @author Rex Zeng
 */

import { Container, Graphics, Text } from 'pixi.js';
import G from '../Global';
import { CYBER_THEME } from '../Theme';
import type { BeatmapData, HitObject, HitObjectSprite, TickCursor, TimingPoint } from '../types';
import WindowBase from './WindowBase';
import type { KiaiVisualState } from './WindowKiaiVfx';
import {
    calculateEditorGhostProgress,
    calculateHitObjectX,
    easeOutRailSwitch,
    findBpmAtTime,
    findTimingPointAtTime,
    findVelocityMultiplierAtTime,
    getTimingPointVelocityMultiplier,
    shouldShowEditorGhost
} from './WindowHitObjectLayout';
import { animateHitObjectJudgement } from './WindowHitObjectAnimation';
import { buildHitObjectInsertCommand, findHitObjectIndex } from './WindowHitObjectEditorCommands';
import { advanceHitObjectCursor, rewindHitObjectCursor } from './WindowHitObjectUpdate';
import { populateSliderMiddle, renderHitObjectSprite } from './WindowHitObjectRenderer';

const {
    DEFAULT_FONT,
    HITOBJ_CIRCLE_RADIUS,
    HITOBJ_WINDOW_PADDING,
    JUDGEMENT_LINE_LEFT,
    RAIL_MARGIN,
    TIMING_WINDOW_HEIGHT,
    TIME_RULER_WINDOW_HEIGHT
} = G.constant;

const BONUS_RADIUS = HITOBJ_CIRCLE_RADIUS * 0.72;

type RailSwitchState = {
    startTime1000: number;
    duration1000: number;
    fromRail: number;
    toRail: number;
};

type RailGuideDefinition = {
    sprite: Graphics;
    indexLabel: Text;
    railIndex: number;
};

type BonusDurationGuide = {
    line: Graphics;
    startAnchor: Graphics;
    endAnchor: Graphics;
};

type EditableHighlight = {
    frame: Graphics;
    targetIndex: number | null;
};

export default class WindowHitObject extends WindowBase {
    isEditMode: boolean;
    hitObjects: HitObject[];
    timingPoints: TimingPoint[];
    hitObjectSpriteList: HitObjectSprite[];
    currentIndex: number;
    lastUpdated: number;
    colors: Record<number, string>;
    hitObjectStage!: ReturnType<typeof G.graphics.createSprite>;
    circleDefaultScale!: number;
    currentRailIndex: number;
    railSwitchState: RailSwitchState | null;
    railDeltaText: Map<number, Text>;
    railGuideLines: RailGuideDefinition[];
    bonusDurationGuides: Map<number, BonusDurationGuide>;
    editableHighlight: EditableHighlight;
    primaryBeatGuides: Graphics[];
    currentMode: string;
    judgementLine: Graphics;
    judgementRing: Graphics;
    ringPulse: number;
    ringPulseColor: number;
    kiaiState: KiaiVisualState;
    activeHeldSliders: Set<number>;
    sliderHoldAura: Graphics;

    constructor(data: BeatmapData) {
        super();
        this.isEditMode = data.isEditMode;
        this.hitObjects = data.hitObjects;
        this.timingPoints = data.timingPoints;
        this.hitObjectSpriteList = [];
        this.currentIndex = 0;
        this.lastUpdated = 0;
        this.colors = {
            0: 'green',
            1: 'orange'
        };
        this.currentRailIndex = 0;
        this.railSwitchState = null;
        this.railDeltaText = new Map();
        this.railGuideLines = [];
        this.bonusDurationGuides = new Map();
        this.editableHighlight = {
            frame: new Graphics(),
            targetIndex: null
        };
        this.primaryBeatGuides = [];
        this.currentMode = 'hitObject';
        this.ringPulse = 0;
        this.ringPulseColor = CYBER_THEME.railCyan;
        this.kiaiState = {
            isKiai: false,
            intensity: 0,
            beatPhase: 0,
            beatPulse: 0,
            downbeatPulse: 0
        };
        this.activeHeldSliders = new Set();

        this.judgementLine = new Graphics();
        this.judgementLine.label = 'LINE_JUDGEMENT';
        this.stage.addChild(this.judgementLine);

        this.judgementRing = new Graphics();
        this.judgementRing.label = 'RING_JUDGEMENT';
        this.stage.addChild(this.judgementRing);

        this.sliderHoldAura = new Graphics();
        this.sliderHoldAura.label = 'SLIDER_HOLD_AURA';
        this.stage.addChild(this.sliderHoldAura);

        this.editableHighlight.frame.label = 'EDITABLE_HITOBJECT_FRAME';
        this.stage.addChild(this.editableHighlight.frame);
        this.initObjects();
        this.repaintJudgementZone();
    }

    pulseJudgementRing(color: number = CYBER_THEME.railCyan) {
        this.ringPulse = 1;
        this.ringPulseColor = color;
    }

    initObjects() {
        this.hitObjectStage = G.graphics.createSprite({ x: 0, y: 0 });
        this.hitObjectStage.label = 'SPRITE_HITOBJECTS';
        this.drawRailGuides();
        this.stage.addChild(this.hitObjectStage);
        for (const objIndex in this.hitObjects) {
            const obj = this.hitObjects[objIndex];
            const timingPoint = findTimingPointAtTime(this.timingPoints, obj.pos1000);
            const hitObj = this.createRenderedHitObject(
                obj,
                timingPoint?.bpm1000 || 0,
                getTimingPointVelocityMultiplier(timingPoint)
            );
            this.hitObjectSpriteList[objIndex] = hitObj;
            this.hitObjectStage.addChild(hitObj);
            this.hitObjectStage.setChildIndex(hitObj, 0);
            this.attachBonusEditorLabel(obj, hitObj, Number(objIndex));
            this.attachBonusDurationGuide(obj, Number(objIndex));
        }
        this.refreshRailIndices();
        this.refreshAllObjectPositions(this.lastUpdated);
    }

    drawRailGuides() {
        for (const guide of this.railGuideLines) {
            this.stage.removeChild(guide.sprite);
            this.stage.removeChild(guide.indexLabel);
            guide.sprite.destroy();
            guide.indexLabel.destroy();
        }
        this.railGuideLines = [];
        const renderedRailIndex = this.getRenderedRailIndex(this.lastUpdated);
        const centerWorldRailIndex = Math.round(renderedRailIndex);
        const visibleCount = Math.ceil(G.viewport.height / RAIL_MARGIN) + 4;
        for (let offset = -visibleCount; offset <= visibleCount; offset++) {
            const railIndex = centerWorldRailIndex + offset;
            const guide = new Graphics();
            guide.label = `RAIL_GUIDE_${railIndex}`;
            const indexLabel = new Text({
                text: '',
                style: {
                    fontFamily: CYBER_THEME.fontMono,
                    fontSize: 10,
                    fill: CYBER_THEME.textMuted
                }
            });
            indexLabel.label = `RAIL_IDX_${railIndex}`;
            indexLabel.anchor.set(0, 0.5);
            this.railGuideLines.push({ sprite: guide, indexLabel, railIndex });
            this.stage.addChildAt(guide, 1);
            this.stage.addChildAt(indexLabel, 2);
        }
    }

    update(time: number, kiaiState?: KiaiVisualState) {
        if (kiaiState) {
            this.kiaiState = kiaiState;
        }
        this.ringPulse *= 0.82;
        if (this.ringPulse < 0.01) {
            this.ringPulse = 0;
        }
        const time1000 = time * 1000;
        this.syncRailStateToTime(time1000);
        if (time1000 > this.lastUpdated) {
            this.lastUpdated = time1000;
            for (const index in this.hitObjects) {
                this.updateObjectPos(Number(index), time1000);
            }
            this.currentIndex = advanceHitObjectCursor(this.hitObjects, this.currentIndex, time1000);
        } else if (time1000 < this.lastUpdated) {
            this.lastUpdated = time1000;
            for (const index in this.hitObjects) {
                this.updateObjectPos(Number(index), time1000);
            }
            this.currentIndex = rewindHitObjectCursor(this.hitObjects, this.currentIndex, time1000);
        }
        this.repaintRailGuides();
        this.repaintJudgementZone();
        this.repaintEditableHighlight();
        this.repaintPrimaryBeatGuides();
    }

    refreshAllObjectPositions(time1000: number) {
        for (let index = 0; index < this.hitObjects.length; index++) {
            this.updateObjectPos(index, time1000);
        }
        for (const [index, guide] of this.bonusDurationGuides.entries()) {
            const obj = this.hitObjects[index];
            const sprite = this.hitObjectSpriteList[index];
            if (obj && sprite) {
                this.updateBonusDurationGuide(index, obj, sprite, guide, time1000);
            }
        }
        this.repaintRailGuides();
        this.repaintEditableHighlight();
        this.repaintPrimaryBeatGuides();
    }

    syncRailStateToTime(time1000: number) {
        let currentRailIndex = 0;
        let railSwitchState: RailSwitchState | null = null;
        for (const obj of this.hitObjects) {
            if (obj.type !== 2) {
                continue;
            }
            const delta = obj.delta || 0;
            const duration1000 = Math.max(obj.duration1000 || 0, 1);
            if (time1000 >= obj.pos1000 + duration1000) {
                currentRailIndex += delta;
                continue;
            }
            if (time1000 >= obj.pos1000) {
                railSwitchState = {
                    startTime1000: obj.pos1000,
                    duration1000,
                    fromRail: currentRailIndex,
                    toRail: currentRailIndex + delta
                };
            }
            break;
        }
        this.currentRailIndex = currentRailIndex;
        this.railSwitchState = railSwitchState;
    }

    repaintRailGuides() {
        const w = G.viewport.width;
        const h = G.viewport.height;
        const renderedRailIndex = this.getRenderedRailIndex(this.lastUpdated);
        const centerWorldRailIndex = Math.round(renderedRailIndex);
        const visibleCount = Math.ceil(h / RAIL_MARGIN) + 4;
        if (this.railGuideLines.length !== visibleCount * 2 + 1) {
            this.drawRailGuides();
        }
        const kiaiIntensity = this.kiaiState.intensity;
        const beatPulse = this.kiaiState.beatPulse;
        const downbeatPulse = this.kiaiState.downbeatPulse;

        for (let i = 0; i < this.railGuideLines.length; i++) {
            const guide = this.railGuideLines[i];
            guide.railIndex = centerWorldRailIndex + (i - visibleCount);
            const relIndex = guide.railIndex - renderedRailIndex;
            const distance = Math.abs(relIndex);
            const alpha = Math.max(0.14, 1 - Math.pow(distance / 6.8, 1.15));
            // Strictly highlight only rail 0 (radius < 1 so ±1 rails never get bolded or glowing)
            const highlight = Math.max(0, 1 - Math.pow(distance / 0.85, 2));
            const y = this.getRailY(relIndex, h);

            guide.sprite.clear();
            guide.sprite.x = 0;
            guide.sprite.y = y;
            guide.sprite.alpha = alpha;

            // In editor mode, keep rails completely clear of the top DAW header & mini overview track
            if (this.isEditMode && y <= TIME_RULER_WINDOW_HEIGHT + 4) {
                guide.indexLabel.visible = false;
                continue;
            }

            if (highlight > 0.02) {
                const kiaiBoost = kiaiIntensity * (0.25 + beatPulse * 0.45);
                const haloColor = downbeatPulse > 0.3 && kiaiIntensity > 0.2 ? CYBER_THEME.kiaiGold : 0xffffff;
                // Wide ambient glow behind pure white active rail (rail 0 only)
                guide.sprite.moveTo(0, 0).lineTo(w, 0);
                guide.sprite.stroke({ width: 14 + kiaiBoost * 10, color: haloColor, alpha: (0.06 + kiaiBoost * 0.08) * highlight });
                guide.sprite.moveTo(0, 0).lineTo(w, 0);
                guide.sprite.stroke({ width: 5 + kiaiBoost * 3, color: 0xffffff, alpha: (0.16 + kiaiBoost * 0.14) * highlight });
                guide.sprite.moveTo(0, 0).lineTo(w, 0);
                guide.sprite.stroke({ width: 2, color: 0xffffff, alpha: Math.min(1, 0.88 + 0.12 * highlight) });
            } else {
                // All non-zero parallel rails share the same crisp 1px weight and smoothly fade with distance
                const strokeAlpha = 0.52;
                guide.sprite.moveTo(0, 0).lineTo(w, 0);
                guide.sprite.stroke({ width: 1, color: 0xffffff, alpha: strokeAlpha });
                // Subtle white station tick marks along inactive rails
                for (let tx = JUDGEMENT_LINE_LEFT + 120; tx < w - 40; tx += 120) {
                    guide.sprite.moveTo(tx, -3).lineTo(tx, 3);
                }
                guide.sprite.stroke({ width: 1, color: 0xffffff, alpha: strokeAlpha * 0.55 });
            }

            // Left-margin relative rail indicator (+4..+1, 00, -1..-4)
            const roundedRel = Math.round(relIndex);
            const showLabel = Math.abs(roundedRel) <= 4 && y > TIME_RULER_WINDOW_HEIGHT + 16 && y < h - TIMING_WINDOW_HEIGHT - 24;
            guide.indexLabel.visible = showLabel;
            if (showLabel) {
                guide.indexLabel.text = roundedRel === 0 ? '00' : (roundedRel > 0 ? `+${roundedRel}` : `${roundedRel}`);
                guide.indexLabel.x = 18;
                guide.indexLabel.y = y;
                guide.indexLabel.alpha = highlight > 0.3 ? 0.92 : Math.max(0.28, alpha * 0.72);
                guide.indexLabel.style.fill = '#ffffff';
            }
        }
    }

    repaintJudgementZone() {
        const h = G.viewport.height;
        const top = TIME_RULER_WINDOW_HEIGHT + HITOBJ_WINDOW_PADDING;
        const bottom = h - TIMING_WINDOW_HEIGHT - HITOBJ_WINDOW_PADDING * 1.4;
        const activeY = this.getRailY(0, h);
        const kiaiBoost = this.kiaiState.intensity * (0.25 + this.kiaiState.beatPulse * 0.55);
        const lineColor = this.kiaiState.downbeatPulse > 0.3 && this.kiaiState.intensity > 0.2
            ? CYBER_THEME.kiaiGold
            : CYBER_THEME.railCyan;

        // Vertical glowing judgement line
        this.judgementLine.clear();
        this.judgementLine.moveTo(JUDGEMENT_LINE_LEFT, top).lineTo(JUDGEMENT_LINE_LEFT, bottom);
        this.judgementLine.stroke({ width: 8 + kiaiBoost * 4, color: lineColor, alpha: 0.14 + kiaiBoost * 0.12 });
        this.judgementLine.moveTo(JUDGEMENT_LINE_LEFT, top).lineTo(JUDGEMENT_LINE_LEFT, bottom);
        this.judgementLine.stroke({ width: 2, color: CYBER_THEME.railWhite, alpha: 0.92 });

        // Concentric magnetic target ring on active rail
        const pulseScale = 1 + this.ringPulse * 0.22 + this.kiaiState.intensity * this.kiaiState.beatPulse * 0.08;
        const r = HITOBJ_CIRCLE_RADIUS * pulseScale;
        const ringAccent = this.ringPulse > 0.1 ? this.ringPulseColor : lineColor;

        this.judgementRing.clear();
        this.judgementRing.circle(JUDGEMENT_LINE_LEFT, activeY, r + 9).fill({
            color: ringAccent,
            alpha: 0.1 + this.ringPulse * 0.18 + kiaiBoost * 0.12
        });
        this.judgementRing.circle(JUDGEMENT_LINE_LEFT, activeY, r + 4).stroke({
            width: 1.5,
            color: ringAccent,
            alpha: 0.48 + this.ringPulse * 0.35 + kiaiBoost * 0.25
        });
        this.judgementRing.circle(JUDGEMENT_LINE_LEFT, activeY, r).stroke({
            width: 2.6,
            color: CYBER_THEME.railWhite,
            alpha: 0.92
        });
        this.judgementRing.circle(JUDGEMENT_LINE_LEFT, activeY, r * 0.42).stroke({
            width: 1.4,
            color: ringAccent,
            alpha: 0.72
        });
        this.judgementRing.circle(JUDGEMENT_LINE_LEFT, activeY, 3.5).fill({
            color: 0xffffff,
            alpha: 0.95
        });

        // Subtle luminous active-hold aura when holding a slider (or when flowing in editor)
        this.sliderHoldAura.clear();
        let activeSliderColor: number | null = null;
        if (!this.isEditMode && this.activeHeldSliders.size > 0) {
            for (const idx of this.activeHeldSliders) {
                const obj = this.hitObjects[idx];
                if (obj) {
                    activeSliderColor = obj.color === 1 ? CYBER_THEME.amber : CYBER_THEME.emerald;
                    break;
                }
            }
        } else if (this.isEditMode) {
            for (const obj of this.hitObjects) {
                if (obj.type === 1 && this.lastUpdated >= obj.pos1000 && this.lastUpdated <= obj.pos1000 + (obj.last || 0)) {
                    activeSliderColor = obj.color === 1 ? CYBER_THEME.amber : CYBER_THEME.emerald;
                    break;
                }
            }
        }
        if (activeSliderColor !== null) {
            const breathe = 0.5 + 0.5 * Math.sin(performance.now() * 0.018);
            const auraR = HITOBJ_CIRCLE_RADIUS + 8 + breathe * 6;
            this.sliderHoldAura.circle(JUDGEMENT_LINE_LEFT, activeY, auraR + 6).fill({
                color: activeSliderColor,
                alpha: 0.14 + breathe * 0.08
            });
            this.sliderHoldAura.circle(JUDGEMENT_LINE_LEFT, activeY, auraR).stroke({
                width: 2.2,
                color: activeSliderColor,
                alpha: 0.65 + breathe * 0.25
            });
            this.sliderHoldAura.circle(JUDGEMENT_LINE_LEFT, activeY, HITOBJ_CIRCLE_RADIUS + 2).stroke({
                width: 1.5,
                color: 0xffffff,
                alpha: 0.72
            });
        }
    }

    getRenderedRailIndex(time1000: number): number {
        if (!this.railSwitchState) {
            return this.currentRailIndex;
        }
        const { duration1000, fromRail, startTime1000, toRail } = this.railSwitchState;
        const progress = Math.min(Math.max((time1000 - startTime1000) / duration1000, 0), 1);
        return fromRail + (toRail - fromRail) * easeOutRailSwitch(progress);
    }

    getRailY(railIndex: number, height: number): number {
        return 0.5 * height + railIndex * RAIL_MARGIN;
    }

    updateObjectPos(index: number, time1000: number) {
        const obj = this.hitObjects[index];
        const sprite = this.hitObjectSpriteList[index];
        if (!obj || !sprite) {
            return;
        }
        const renderedRailIndex = this.getRenderedRailIndex(time1000);
        const railY = this.getRailY(sprite.railIndex - renderedRailIndex, G.viewport.height);
        const positionX = calculateHitObjectX(sprite.bpm1000, obj.pos1000, time1000, sprite.velocityMultiplier);
        sprite.railY = railY;

        if (obj.type === 1) {
            const tailTime1000 = obj.pos1000 + (obj.last || 0);
            const tailX = calculateHitObjectX(sprite.bpm1000, tailTime1000, time1000, sprite.velocityMultiplier);
            const isHeldInPlay = !this.isEditMode && this.activeHeldSliders.has(index);
            const isFlowingInEdit = this.isEditMode && positionX <= JUDGEMENT_LINE_LEFT && tailX >= JUDGEMENT_LINE_LEFT;
            const isClippedAtJudgement = (isHeldInPlay || isFlowingInEdit) && !sprite.hitDone;

            if (this.isEditMode && tailX < JUDGEMENT_LINE_LEFT) {
                // Editor ghost: expand swiftly into a large, fast-fading outer halo so dense bursts stay crystal-clear
                this.refreshSliderGeometry(sprite, obj, time1000, true, 0);
                const t = calculateEditorGhostProgress(sprite.bpm1000, tailX, sprite.velocityMultiplier);
                if (t <= 1) {
                    const eased = 1 - Math.pow(1 - t, 3);
                    const scale = this.circleDefaultScale * (1 + 3.8 * eased);
                    sprite.scale.set(scale, scale);
                    sprite.alpha = 0.85 * Math.pow(1 - t, 2.2);
                    sprite.x = JUDGEMENT_LINE_LEFT;
                    sprite.y = railY;
                    sprite.visible = true;
                } else {
                    sprite.visible = false;
                }
            } else if (isClippedAtJudgement) {
                // Flowing smoothly into judgement ring: hide passed left portion, show subtle hold glow
                const visibleStartX = Math.max(positionX, JUDGEMENT_LINE_LEFT);
                const remainingLen = Math.max(0, tailX - visibleStartX);
                this.refreshSliderGeometry(sprite, obj, time1000, true, remainingLen);
                sprite.x = visibleStartX;
                sprite.y = railY;
                sprite.scale.set(this.circleDefaultScale, this.circleDefaultScale);
                sprite.alpha = 1;
                sprite.visible = true;
            } else if (!sprite.hitDone) {
                const fullLen = Math.max(0, tailX - positionX);
                this.refreshSliderGeometry(sprite, obj, time1000, false, fullLen);
                sprite.x = positionX;
                sprite.y = railY;
                sprite.scale.set(this.circleDefaultScale, this.circleDefaultScale);
                sprite.alpha = 1;
                sprite.visible = true;
            } else if (time1000 > tailTime1000 + 450) {
                sprite.visible = false;
            }
        } else {
            if (shouldShowEditorGhost(positionX) && this.isEditMode) {
                const t = calculateEditorGhostProgress(sprite.bpm1000, positionX, sprite.velocityMultiplier);
                if (t <= 1) {
                    const eased = 1 - Math.pow(1 - t, 3);
                    const scale = this.circleDefaultScale * (1 + 3.8 * eased);
                    sprite.scale.set(scale, scale);
                    sprite.alpha = 0.85 * Math.pow(1 - t, 2.2);
                    sprite.x = JUDGEMENT_LINE_LEFT;
                    sprite.y = railY;
                    sprite.visible = true;
                } else {
                    sprite.visible = false;
                }
            } else if (!sprite.hitDone) {
                sprite.x = positionX;
                sprite.y = railY;
                sprite.scale.set(this.circleDefaultScale, this.circleDefaultScale);
                sprite.alpha = 1;
                sprite.visible = true;
            }
        }
        const label = this.railDeltaText.get(index);
        if (label) {
            label.x = sprite.x;
            label.y = railY - BONUS_RADIUS - 8;
            label.visible = this.isEditMode && obj.type === 2 && sprite.visible;
            label.alpha = sprite.alpha;
        }
        const durationGuide = this.bonusDurationGuides.get(index);
        if (durationGuide) {
            this.updateBonusDurationGuide(index, obj, sprite, durationGuide, time1000);
        }
    }

    repaintEditableHighlight() {
        const targetIndex = this.isEditMode ? this.findObj(this.lastUpdated) : -1;
        this.editableHighlight.targetIndex = targetIndex >= 0 ? targetIndex : null;
        const sprite = targetIndex >= 0 ? this.hitObjectSpriteList[targetIndex] : null;
        if (!sprite || !sprite.visible) {
            this.editableHighlight.frame.visible = false;
            return;
        }
        const width = Math.max(sprite.width || HITOBJ_CIRCLE_RADIUS * 2, HITOBJ_CIRCLE_RADIUS * 2);
        const height = HITOBJ_CIRCLE_RADIUS * 2;
        this.editableHighlight.frame.clear();
        this.editableHighlight.frame.rect(sprite.x - width * 0.5 - 4, sprite.y - height * 0.5 - 4, width + 8, height + 8);
        this.editableHighlight.frame.stroke({ width: 1.5, color: 0xe4c15c, alpha: 0.95 });
        this.editableHighlight.frame.visible = true;
    }

    repaintPrimaryBeatGuides() {
        for (const guide of this.primaryBeatGuides) {
            this.stage.removeChild(guide);
            guide.destroy();
        }
        this.primaryBeatGuides = [];
        const ticks = this.collectVisiblePrimaryBeatTicks();
        for (const tick of ticks) {
            this.primaryBeatGuides.push(this.createPrimaryBeatGuide(tick.time, tick.isMeasureStart));
        }
    }

    collectVisiblePrimaryBeatTicks() {
        if (!this.timingPoints.length) {
            return [] as Array<{ time: number; isMeasureStart: boolean }>;
        }
        let cursor = G.tick.createCursorByTime(this.lastUpdated);
        while (cursor.time > 0 && cursor.mod.divisor !== 0) {
            cursor = G.tick.prevCursor(cursor, true);
        }
        const maxSteps = 600;
        const visibleTicks: Array<{ time: number; isMeasureStart: boolean }> = [];
        const backwardTicks: Array<{ time: number; isMeasureStart: boolean }> = [];
        let backwardCursor: TickCursor = cursor;
        let backwardSteps = 0;
        while (backwardSteps < maxSteps) {
            backwardSteps += 1;
            const x = calculateHitObjectX(
                findBpmAtTime(this.timingPoints, backwardCursor.time),
                backwardCursor.time,
                this.lastUpdated,
                findVelocityMultiplierAtTime(this.timingPoints, backwardCursor.time)
            );
            if (x < 0) {
                break;
            }
            backwardTicks.push({ time: backwardCursor.time, isMeasureStart: backwardCursor.mod.tick === 0 });
            if (backwardCursor.time <= 0) {
                break;
            }
            backwardCursor = this.getPreviousPrimaryTick(backwardCursor);
            if (backwardCursor.time === -Infinity) {
                break;
            }
        }
        backwardTicks.reverse();
        visibleTicks.push(...backwardTicks);

        let minFutureEffectiveBpm = Infinity;
        for (const tp of this.timingPoints) {
            const eff = Math.max(1, tp.bpm1000 || 0) * getTimingPointVelocityMultiplier(tp);
            if (eff < minFutureEffectiveBpm) {
                minFutureEffectiveBpm = eff;
            }
        }
        if (!Number.isFinite(minFutureEffectiveBpm) || minFutureEffectiveBpm <= 0) {
            minFutureEffectiveBpm = 1;
        }

        let forwardCursor: TickCursor = cursor;
        let forwardSteps = 0;
        while (forwardSteps < maxSteps) {
            forwardSteps += 1;
            forwardCursor = this.getNextPrimaryTick(forwardCursor);
            if (!Number.isFinite(forwardCursor.time)) {
                break;
            }
            const x = calculateHitObjectX(
                findBpmAtTime(this.timingPoints, forwardCursor.time),
                forwardCursor.time,
                this.lastUpdated,
                findVelocityMultiplierAtTime(this.timingPoints, forwardCursor.time)
            );
            if (x <= G.viewport.width) {
                visibleTicks.push({ time: forwardCursor.time, isMeasureStart: forwardCursor.mod.tick === 0 });
            } else {
                const minPossibleX = calculateHitObjectX(minFutureEffectiveBpm, forwardCursor.time, this.lastUpdated, 1);
                if (minPossibleX > G.viewport.width) {
                    break;
                }
            }
        }
        return visibleTicks;
    }

    getPreviousPrimaryTick(cursor: TickCursor) {
        let nextCursor = G.tick.prevCursor(cursor, true);
        while (Number.isFinite(nextCursor.time) && nextCursor.time >= 0 && nextCursor.mod.divisor !== 0) {
            nextCursor = G.tick.prevCursor(nextCursor, true);
        }
        return nextCursor;
    }

    getNextPrimaryTick(cursor: TickCursor) {
        let nextCursor = G.tick.nextCursor(cursor);
        while (Number.isFinite(nextCursor.time) && nextCursor.mod.divisor !== 0) {
            nextCursor = G.tick.nextCursor(nextCursor);
        }
        return nextCursor;
    }

    createPrimaryBeatGuide(tickTime1000: number, isMeasureStart: boolean) {
        const x = calculateHitObjectX(
            findBpmAtTime(this.timingPoints, tickTime1000),
            tickTime1000,
            this.lastUpdated,
            findVelocityMultiplierAtTime(this.timingPoints, tickTime1000)
        );
        if (!Number.isFinite(x)) {
            return new Graphics();
        }
        const guide = new Graphics();
        guide.label = `${isMeasureStart ? 'MEASURE' : 'PRIMARY_BEAT'}_GUIDE_${tickTime1000}`;
        const top = TIME_RULER_WINDOW_HEIGHT + HITOBJ_WINDOW_PADDING;
        const bottom = G.viewport.height - TIMING_WINDOW_HEIGHT - HITOBJ_WINDOW_PADDING;
        if (isMeasureStart) {
            // Highlight every M-start vertical barline cleanly without text clutter
            guide.moveTo(x, top).lineTo(x, bottom);
            guide.stroke({ width: 5, color: 0xffffff, alpha: 0.1 });
            guide.moveTo(x, top).lineTo(x, bottom);
            guide.stroke({ width: 1.8, color: 0xffffff, alpha: 0.56 });
        } else {
            guide.moveTo(x, top).lineTo(x, bottom);
            guide.stroke({ width: 1, color: 0xffffff, alpha: 0.16 });
        }
        this.stage.addChildAt(guide, 2);
        return guide;
    }

    objectHit(index: number, hitJudgement: number) {
        const obj = this.hitObjects[index];
        const sprite = this.hitObjectSpriteList[index];
        const wasHeldSlider = this.activeHeldSliders.has(index);
        this.activeHeldSliders.delete(index);
        if (obj?.type === 1 && sprite && wasHeldSlider && hitJudgement > 0) {
            // Collapse remaining bar to zero right at judgement ring so tail burst expands cleanly from the ring
            this.refreshSliderGeometry(sprite, obj, this.lastUpdated, true, 0);
            sprite.x = JUDGEMENT_LINE_LEFT;
        }
        animateHitObjectJudgement(sprite, hitJudgement, this.circleDefaultScale);
    }

    markSliderHeadHit(index: number) {
        this.activeHeldSliders.add(index);
        const sprite = this.hitObjectSpriteList[index];
        if (!sprite) {
            return;
        }
        sprite.alpha = 1;
    }

    insertHitObjectAt(index: number, obj: HitObject) {
        this.currentIndex = index;
        this.hitObjects.splice(index, 0, obj);
        const bpm1000 = findBpmAtTime(this.timingPoints, obj.pos1000);
        const velocityMultiplier = findVelocityMultiplierAtTime(this.timingPoints, obj.pos1000);
        const hitObj = this.createRenderedHitObject(obj, bpm1000, velocityMultiplier);
        this.hitObjectSpriteList.splice(index, 0, hitObj);
        this.hitObjectStage.addChild(hitObj);
        this.hitObjectStage.setChildIndex(hitObj, 0);
        this.shiftBonusLabelMap(index, 1);
        this.attachBonusEditorLabel(obj, hitObj, index);
        this.attachBonusDurationGuide(obj, index);
        this.refreshRailIndices();
        this.refreshAllObjectPositions(this.lastUpdated);
        return true;
    }

    removeHitObjectAt(index: number) {
        if (index < 0 || index >= this.hitObjects.length) {
            return null;
        }
        const removedObject = this.hitObjects[index];
        const sprite = this.hitObjectSpriteList[index];
        if (sprite) {
            this.hitObjectStage.removeChild(sprite);
            sprite.destroy({ children: true });
        }
        const label = this.railDeltaText.get(index);
        if (label) {
            this.stage.removeChild(label);
            label.destroy();
        }
        const durationGuide = this.bonusDurationGuides.get(index);
        if (durationGuide) {
            this.stage.removeChild(durationGuide.line);
            this.stage.removeChild(durationGuide.startAnchor);
            this.stage.removeChild(durationGuide.endAnchor);
            durationGuide.line.destroy();
            durationGuide.startAnchor.destroy();
            durationGuide.endAnchor.destroy();
            this.bonusDurationGuides.delete(index);
        }
        this.hitObjects.splice(index, 1);
        this.hitObjectSpriteList.splice(index, 1);
        this.shiftBonusLabelMap(index, -1);
        this.currentIndex = Math.min(index, Math.max(this.hitObjects.length - 1, 0));
        this.refreshRailIndices();
        this.refreshAllObjectPositions(this.lastUpdated);
        return removedObject;
    }

    shiftBonusLabelMap(index: number, delta: number) {
        const entries = Array.from(this.railDeltaText.entries());
        const guideEntries = Array.from(this.bonusDurationGuides.entries());
        this.railDeltaText.clear();
        this.bonusDurationGuides.clear();
        for (const [currentIndex, label] of entries) {
            if (currentIndex < index) {
                this.railDeltaText.set(currentIndex, label);
                continue;
            }
            if (delta < 0 && currentIndex === index) {
                continue;
            }
            this.railDeltaText.set(currentIndex + delta, label);
        }
        for (const [currentIndex, guide] of guideEntries) {
            if (currentIndex < index) {
                this.bonusDurationGuides.set(currentIndex, guide);
                continue;
            }
            if (delta < 0 && currentIndex === index) {
                continue;
            }
            this.bonusDurationGuides.set(currentIndex + delta, guide);
        }
    }

    attachBonusEditorLabel(obj: HitObject, sprite: HitObjectSprite, index: number) {
        if (!this.isEditMode || obj.type !== 2) {
            return;
        }
        const existing = this.railDeltaText.get(index);
        if (existing) {
            this.stage.removeChild(existing);
            existing.destroy();
        }
        const label = new Text({
            text: String(obj.delta || 0),
            style: {
                fontFamily: DEFAULT_FONT,
                fontSize: 32,
                fill: '#ffffff',
                align: 'center'
            }
        });
        label.label = `BONUS_EDITOR_LABEL_${obj.pos1000}`;
        label.anchor.set(0.5, 1);
        label.x = sprite.x;
        label.y = sprite.y - BONUS_RADIUS - 8;
        this.railDeltaText.set(index, label);
        this.stage.addChild(label);
    }

    refreshBonusEditorLabel(index: number) {
        const obj = this.hitObjects[index];
        const label = this.railDeltaText.get(index);
        if (!obj || !label) {
            return;
        }
        label.text = String(obj.delta || 0);
    }

    attachBonusDurationGuide(obj: HitObject, index: number) {
        if (obj.type !== 2) {
            return;
        }
        const existing = this.bonusDurationGuides.get(index);
        if (existing) {
            this.stage.removeChild(existing.line);
            this.stage.removeChild(existing.startAnchor);
            this.stage.removeChild(existing.endAnchor);
            existing.line.destroy();
            existing.startAnchor.destroy();
            existing.endAnchor.destroy();
        }
        const line = new Graphics();
        line.label = `BONUS_DURATION_LINE_${obj.pos1000}`;
        const startAnchor = new Graphics();
        startAnchor.label = `BONUS_DURATION_START_${obj.pos1000}`;
        const endAnchor = new Graphics();
        endAnchor.label = `BONUS_DURATION_END_${obj.pos1000}`;
        this.bonusDurationGuides.set(index, { line, startAnchor, endAnchor });
        this.stage.addChild(line);
        this.stage.addChild(startAnchor);
        this.stage.addChild(endAnchor);
    }

    updateBonusDurationGuide(_index: number, obj: HitObject, sprite: HitObjectSprite, guide: BonusDurationGuide, time1000: number) {
        if (obj.type !== 2) {
            guide.line.visible = false;
            guide.startAnchor.visible = false;
            guide.endAnchor.visible = false;
            return;
        }
        const duration1000 = Math.max(1, obj.duration1000 || 1000);
        const startX = calculateHitObjectX(sprite.bpm1000, obj.pos1000, time1000, sprite.velocityMultiplier);
        const targetX = calculateHitObjectX(sprite.bpm1000, obj.pos1000 + duration1000, time1000, sprite.velocityMultiplier);
        const viewW = G.viewport.width;
        const viewH = G.viewport.height;

        // Cull curves completely outside horizontal viewport or long after switch finishes in gameplay
        const postSwitchFade = !this.isEditMode && targetX < JUDGEMENT_LINE_LEFT
            ? Math.max(0, 1 - (JUDGEMENT_LINE_LEFT - targetX) / 140)
            : 1;
        if (targetX < -60 || startX > viewW + 60 || postSwitchFade <= 0.01) {
            guide.line.visible = false;
            guide.startAnchor.visible = false;
            guide.endAnchor.visible = false;
            return;
        }

        const renderedRailIndex = this.getRenderedRailIndex(time1000);
        const startY = this.getRailY(sprite.railIndex - renderedRailIndex, viewH);
        const targetRailY = this.getRailY(sprite.railIndex + (obj.delta || 0) - renderedRailIndex, viewH);
        const dx = targetX - startX;
        const dy = targetRailY - startY;

        // Sample the exact rail-switch easing curve so the judgement ring center (JUDGEMENT_LINE_LEFT, 0.5 * H)
        // lies mathematically on the curve at every moment during [pos1000, pos1000 + duration1000].
        const approxLen = Math.abs(dx) + Math.abs(dy);
        const steps = Math.min(220, Math.max(48, Math.ceil(approxLen / 10)));
        const ptsX: number[] = [];
        const ptsY: number[] = [];
        for (let i = 0; i <= steps; i++) {
            const u = i / steps;
            ptsX.push(startX + dx * u);
            ptsY.push(startY + dy * easeOutRailSwitch(u));
        }

        const dash = 12;
        const gap = 8;
        const cycle = dash + gap;
        const baseAlpha = (this.isEditMode ? 0.88 : 0.78) * postSwitchFade;
        const pad = 48;

        guide.line.clear();

        // Subtle continuous luminous underlay so the tangent landing reads effortlessly
        let glowDrawing = false;
        for (let i = 0; i < ptsX.length; i++) {
            const px = ptsX[i];
            const py = ptsY[i];
            const inView = px >= -pad && px <= viewW + pad && py >= -pad && py <= viewH + pad;
            if (inView) {
                if (!glowDrawing) {
                    guide.line.moveTo(px, py);
                    glowDrawing = true;
                } else {
                    guide.line.lineTo(px, py);
                }
            } else {
                glowDrawing = false;
            }
        }
        guide.line.stroke({ width: 5, color: CYBER_THEME.bonusGold, alpha: baseAlpha * 0.14 });

        // True arc-length dashed curve anchored at u = 0 so dashes never shimmer while scrolling
        let distAcc = 0;
        for (let i = 0; i < ptsX.length - 1; i++) {
            const x0 = ptsX[i];
            const y0 = ptsY[i];
            const x1 = ptsX[i + 1];
            const y1 = ptsY[i + 1];
            const segLen = Math.hypot(x1 - x0, y1 - y0);
            if (segLen < 0.001) {
                continue;
            }
            const segVisible = Math.max(x0, x1) >= -pad && Math.min(x0, x1) <= viewW + pad
                && Math.max(y0, y1) >= -pad && Math.min(y0, y1) <= viewH + pad;

            if (segVisible) {
                let localPos = 0;
                while (localPos < segLen) {
                    const phase = (distAcc + localPos) % cycle;
                    if (phase < dash) {
                        const drawLen = Math.min(dash - phase, segLen - localPos);
                        const t0 = localPos / segLen;
                        const t1 = (localPos + drawLen) / segLen;
                        guide.line.moveTo(x0 + (x1 - x0) * t0, y0 + (y1 - y0) * t0);
                        guide.line.lineTo(x0 + (x1 - x0) * t1, y0 + (y1 - y0) * t1);
                        localPos += drawLen;
                    } else {
                        localPos += Math.min(cycle - phase, segLen - localPos);
                    }
                }
            }
            distAcc += segLen;
        }
        guide.line.stroke({ width: 2.4, color: CYBER_THEME.bonusGold, alpha: baseAlpha });
        guide.line.visible = true;

        guide.startAnchor.clear();
        guide.startAnchor.circle(startX, startY, 4).fill({ color: CYBER_THEME.bonusGold, alpha: baseAlpha });
        guide.startAnchor.visible = this.isEditMode && startX >= -pad && startX <= viewW + pad;

        guide.endAnchor.clear();
        guide.endAnchor.circle(targetX, targetRailY, this.isEditMode ? 4.5 : 5).fill({
            color: CYBER_THEME.bonusGoldBright,
            alpha: baseAlpha
        });
        guide.endAnchor.visible = targetX >= -pad && targetX <= viewW + pad;
    }

    refreshRailIndices() {
        let railIndex = 0;
        for (let index = 0; index < this.hitObjects.length; index++) {
            const obj = this.hitObjects[index];
            const sprite = this.hitObjectSpriteList[index];
            sprite.railIndex = railIndex;
            if (obj.type === 2) {
                railIndex += obj.delta || 0;
            }
        }
    }

    findObj(time1000: number) {
        return findHitObjectIndex(this.hitObjects, time1000);
    }

    insertHitObject({ type, color, last, delta, duration1000 }: { type: number; color?: number; last?: number; delta?: number; duration1000?: number }) {
        if (this.findObj(this.lastUpdated) >= 0) {
            return false;
        }
        const { obj, insertIndex } = buildHitObjectInsertCommand(this.hitObjects, this.currentIndex, this.lastUpdated, { type, color, last, delta, duration1000 });
        this.insertHitObjectAt(insertIndex, obj);
        return true;
    }

    updateCurrentBonusHitObject(delta?: number, duration1000?: number) {
        const index = this.findObj(this.lastUpdated);
        const obj = index >= 0 ? this.hitObjects[index] : null;
        if (!obj || obj.type !== 2) {
            return false;
        }
        if (typeof delta === 'number') {
            obj.delta = delta;
        }
        if (typeof duration1000 === 'number') {
            obj.duration1000 = duration1000;
        }
        this.refreshBonusEditorLabel(index);
        this.refreshRailIndices();
        this.refreshAllObjectPositions(this.lastUpdated);
        return true;
    }

    getSliderDraft() {
        const index = this.findObj(this.lastUpdated);
        const obj = index >= 0 ? this.hitObjects[index] : null;
        if (!obj || obj.type !== 1) {
            return null;
        }
        return { index, obj };
    }

    getCurrentNormalHitObject() {
        const index = this.findObj(this.lastUpdated);
        const obj = index >= 0 ? this.hitObjects[index] : null;
        if (!obj || obj.type !== 0) {
            return null;
        }
        return { index, obj };
    }

    convertCurrentHitObjectToSlider(last: number) {
        const draft = this.getCurrentNormalHitObject();
        if (!draft) {
            return null;
        }
        draft.obj.type = 1;
        draft.obj.last = last;
        const sprite = this.hitObjectSpriteList[draft.index];
        if (sprite) {
            this.hitObjectStage.removeChild(sprite);
            sprite.destroy({ children: true });
        }
        const bpm1000 = findBpmAtTime(this.timingPoints, draft.obj.pos1000);
        const velocityMultiplier = findVelocityMultiplierAtTime(this.timingPoints, draft.obj.pos1000);
        const nextSprite = this.createRenderedHitObject(draft.obj, bpm1000, velocityMultiplier);
        this.hitObjectSpriteList[draft.index] = nextSprite;
        this.hitObjectStage.addChild(nextSprite);
        this.hitObjectStage.setChildIndex(nextSprite, 0);
        this.refreshCurrentLayout();
        return draft;
    }

    refreshSliderGeometry(sprite: HitObjectSprite, obj: HitObject, time1000: number, activeHold = false, overrideLength?: number) {
        const tailX = calculateHitObjectX(sprite.bpm1000, obj.pos1000 + (obj.last || 0), time1000, sprite.velocityMultiplier);
        const headX = calculateHitObjectX(sprite.bpm1000, obj.pos1000, time1000, sprite.velocityMultiplier);
        const length = overrideLength !== undefined
            ? Math.max(0, overrideLength)
            : Math.max(0, tailX - headX);
        const bar = sprite.children.find(child => child.label === `SLIDER_BAR_${obj.pos1000}`) as Container | undefined;
        const endCap = sprite.children[2] || null;
        if (bar) {
            const colorPath = this.colors[obj.color ?? 0];
            populateSliderMiddle(bar, colorPath, length, activeHold);
        }
        if (endCap) {
            endCap.x = length;
            endCap.visible = length > 2;
        }
    }

    refreshObjectScrollVelocities() {
        for (let index = 0; index < this.hitObjects.length; index++) {
            const obj = this.hitObjects[index];
            const sprite = this.hitObjectSpriteList[index];
            if (!obj || !sprite) {
                continue;
            }
            const timingPoint = findTimingPointAtTime(this.timingPoints, obj.pos1000);
            sprite.bpm1000 = timingPoint?.bpm1000 || 0;
            sprite.velocityMultiplier = getTimingPointVelocityMultiplier(timingPoint);
        }
    }

    refreshCurrentLayout() {
        this.refreshObjectScrollVelocities();
        this.refreshRailIndices();
        this.refreshAllObjectPositions(this.lastUpdated);
    }

    getCurrentBonusHitObject() {
        const index = this.findObj(this.lastUpdated);
        const obj = index >= 0 ? this.hitObjects[index] : null;
        if (!obj || obj.type !== 2) {
            return null;
        }
        return { index, obj };
    }

    syncCurrentTimeToObjectTime(index: number) {
        const obj = this.hitObjects[index];
        if (!obj) {
            return null;
        }
        this.lastUpdated = obj.pos1000;
        this.currentIndex = index;
        this.refreshAllObjectPositions(this.lastUpdated);
        return obj.pos1000;
    }

    removeHitObject() {
        const pos = this.findObj(this.lastUpdated);
        if (pos >= 0) {
            this.removeHitObjectAt(pos);
            return true;
        }
        return false;
    }

    beginRailSwitch(obj: HitObject, startTime1000: number) {
        const delta = obj.delta || 0;
        if (!delta) {
            return;
        }
        const duration1000 = Math.max(obj.duration1000 || 0, 1);
        this.railSwitchState = {
            startTime1000,
            duration1000,
            fromRail: this.currentRailIndex,
            toRail: this.currentRailIndex + delta
        };
    }

    isRailSwitching(time1000?: number) {
        if (!this.railSwitchState) {
            return false;
        }
        if (typeof time1000 === 'number') {
            return time1000 < this.railSwitchState.startTime1000 + this.railSwitchState.duration1000;
        }
        return true;
    }

    canAcceptGameplayInput(time1000: number) {
        return !this.isRailSwitching(time1000);
    }

    createRenderedHitObject(obj: HitObject, bpm1000: number, velocityMultiplier = 1): HitObjectSprite {
        const sprite = renderHitObjectSprite(obj, bpm1000, velocityMultiplier, {
            colors: this.colors,
            lastUpdated: this.lastUpdated,
            defaultRailY: (height) => this.getRailY(0, height)
        });
        this.circleDefaultScale = sprite.scale.x || 1;
        return sprite;
    }
}
