/**
 * Time ruler window in editor (Cyber Transit DAW header)
 */

import { Container, Graphics, Text } from 'pixi.js';
import G from '../Global';
import { setPosition } from '../Functions';
import { CYBER_THEME } from '../Theme';
import type { HitObject, TimelineTick } from '../types';
import WindowBase from './WindowBase';

const {
    TIME_RULER_WINDOW_HEIGHT,
    TIME_RULER_LINE_TOP,
    TIME_RULER_LINE_HEIGHT,
    TIME_RULER_COLORS,
    JUDGEMENT_LINE_LEFT
} = G.constant;

export default class WindowTimeRuler extends WindowBase {
    zoom: number;
    timeLineObject: TimelineTick[];
    shadow: Graphics;
    shadowBorder: Graphics;
    timeLinesInner: Container;
    miniObjectsGraphics: Graphics;

    constructor() {
        super();
        this.zoom = 0.2;
        this.timeLineObject = [];
        this.shadow = new Graphics();
        this.shadow.label = 'RECT_SHADOW';
        this.shadow.rect(0, 0, 10000, TIME_RULER_WINDOW_HEIGHT).fill(CYBER_THEME.panelBg);
        this.shadow.alpha = 0.9;
        this.stage.addChild(this.shadow);
        this.shadowBorder = new Graphics();
        this.shadowBorder.label = 'LINE_SHADOW_BORDER_BOTTOM';
        // Subtle divider separating top header chrome (y=0..50) from the unobstructed mini-note lane (y=50..80)
        this.shadowBorder.moveTo(0, 50);
        this.shadowBorder.lineTo(10000, 50);
        this.shadowBorder.stroke({ width: 1, color: CYBER_THEME.panelBorder, alpha: 0.22 });
        this.shadowBorder.moveTo(0, TIME_RULER_WINDOW_HEIGHT);
        this.shadowBorder.lineTo(10000, TIME_RULER_WINDOW_HEIGHT);
        this.shadowBorder.stroke({ width: 1.5, color: CYBER_THEME.railCyan, alpha: 0.45 });
        this.stage.addChild(this.shadowBorder);
        this.timeLinesInner = new Container();
        this.timeLinesInner.label = 'SPRITE_TIME_LINES_INNER';
        this.timeLinesInner.width = 1000;
        this.timeLinesInner.height = TIME_RULER_LINE_HEIGHT;
        setPosition(this.timeLinesInner, () => ({ x: JUDGEMENT_LINE_LEFT }), true);
        const currentTimeLine = new Graphics();
        currentTimeLine.label = 'LINE_CURRENT_TIME';
        currentTimeLine.moveTo(0, 50);
        currentTimeLine.lineTo(0, TIME_RULER_WINDOW_HEIGHT);
        currentTimeLine.stroke({ width: 5, color: CYBER_THEME.railCyan, alpha: 0.28 });
        currentTimeLine.moveTo(0, 50);
        currentTimeLine.lineTo(0, TIME_RULER_WINDOW_HEIGHT);
        currentTimeLine.stroke({ width: 2, color: CYBER_THEME.railCyan, alpha: 0.98 });
        currentTimeLine.x = JUDGEMENT_LINE_LEFT;
        currentTimeLine.y = -80;
        const timeLines = new Container();
        timeLines.label = 'SPRITE_TIME_LINES_CONTAINER';
        timeLines.addChild(this.timeLinesInner);
        this.miniObjectsGraphics = new Graphics();
        this.miniObjectsGraphics.label = 'MINI_HIT_OBJECTS';
        timeLines.addChild(this.miniObjectsGraphics);
        timeLines.addChild(currentTimeLine);
        timeLines.y = TIME_RULER_LINE_TOP;
        this.stage.addChild(timeLines);
    }

    /**
     * Renders miniature notes, sliders, and bonuses along the wide top ruler lane
     * so the charter can see rhythmic structure across many measures at once.
     */
    renderMiniHitObjects(relativeTime: number, hitObjects: HitObject[]) {
        const g = this.miniObjectsGraphics;
        g.clear();
        const w = G.viewport.width;
        const laneY = -15;

        // Subtle horizontal overview track rail
        g.moveTo(0, laneY).lineTo(w, laneY);
        g.stroke({ width: 1, color: 0xffffff, alpha: 0.14 });

        if (!hitObjects.length || this.zoom <= 0) {
            return;
        }

        const minVisibleTime = relativeTime - (JUDGEMENT_LINE_LEFT + 60) / this.zoom;
        const maxVisibleTime = relativeTime + (w - JUDGEMENT_LINE_LEFT + 60) / this.zoom;

        // Binary search to jump near the first potentially visible object (with generous lookback for long sliders)
        const searchStartTime = minVisibleTime - 15000;
        let lo = 0;
        let hi = hitObjects.length;
        while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (hitObjects[mid].pos1000 < searchStartTime) {
                lo = mid + 1;
            } else {
                hi = mid;
            }
        }

        // Pass 1: Sliders (so taps & bonuses sit crisply above slider bodies)
        for (let i = lo; i < hitObjects.length; i++) {
            const obj = hitObjects[i];
            if (obj.pos1000 > maxVisibleTime) {
                break;
            }
            if (obj.type !== 1) {
                continue;
            }
            const endTime = obj.pos1000 + (obj.last || 0);
            if (endTime < minVisibleTime) {
                continue;
            }
            const x0 = JUDGEMENT_LINE_LEFT + (obj.pos1000 - relativeTime) * this.zoom;
            const x1 = JUDGEMENT_LINE_LEFT + (endTime - relativeTime) * this.zoom;
            const color = obj.color === 1 ? CYBER_THEME.amber : CYBER_THEME.emerald;
            const bodyW = Math.max(3, x1 - x0);

            g.rect(x0, laneY - 3.5, bodyW, 7).fill({ color, alpha: 0.55 });
            g.rect(x0, laneY - 1, bodyW, 2).fill({ color: 0xffffff, alpha: 0.55 });
            g.circle(x0, laneY, 4.2).fill({ color, alpha: 0.96 });
            g.circle(x0, laneY, 4.2).stroke({ width: 1, color: 0xffffff, alpha: 0.85 });
            g.circle(x1, laneY, 3.2).fill({ color, alpha: 0.92 });
            g.circle(x1, laneY, 3.2).stroke({ width: 1, color: 0xffffff, alpha: 0.7 });
        }

        // Pass 2: Tap notes & Bonus switches
        for (let i = lo; i < hitObjects.length; i++) {
            const obj = hitObjects[i];
            if (obj.pos1000 > maxVisibleTime) {
                break;
            }
            if (obj.type === 1) {
                continue;
            }
            const endTime = obj.type === 2 ? obj.pos1000 + (obj.duration1000 || 0) : obj.pos1000;
            if (endTime < minVisibleTime) {
                continue;
            }
            const x = JUDGEMENT_LINE_LEFT + (obj.pos1000 - relativeTime) * this.zoom;

            if (obj.type === 2) {
                const xEnd = JUDGEMENT_LINE_LEFT + (endTime - relativeTime) * this.zoom;
                const spanW = Math.max(2, xEnd - x);
                // Switch duration ribbon
                g.rect(x, laneY - 1.5, spanW, 3).fill({ color: CYBER_THEME.bonusGold, alpha: 0.45 });
                // Gold diamond marker
                g.poly([x, laneY - 6, x + 5.2, laneY, x, laneY + 6, x - 5.2, laneY])
                    .fill({ color: CYBER_THEME.bonusGold, alpha: 0.96 });
                g.poly([x, laneY - 6, x + 5.2, laneY, x, laneY + 6, x - 5.2, laneY])
                    .stroke({ width: 1, color: 0xffffff, alpha: 0.9 });
                // Tiny directional pip indicating rail shift up (<0) or down (>0)
                if (obj.delta) {
                    const dirY = obj.delta < 0 ? laneY - 9 : laneY + 9;
                    g.circle(x, dirY, 1.5).fill({ color: CYBER_THEME.bonusGold, alpha: 0.9 });
                }
            } else {
                const color = obj.color === 1 ? CYBER_THEME.amber : CYBER_THEME.emerald;
                g.circle(x, laneY, 4.2).fill({ color, alpha: 0.96 });
                g.circle(x, laneY, 4.2).stroke({ width: 1, color: 0xffffff, alpha: 0.85 });
            }
        }
    }

    paintTpLeftTo(relativeTime: number) {
        if (!G.tick.tp.length) {
            return;
        }
        if (this.timeLineObject.length === 0) {
            this.repaintAllTimingPoints(relativeTime);
            return;
        }
        setPosition(this.timeLinesInner, () => ({ x: Math.floor(-relativeTime * this.zoom) }), true);
        let position = -Infinity;
        while (this.timeLineObject.length > 0) {
            position = JUDGEMENT_LINE_LEFT + Math.floor(this.zoom * this.timeLineObject[this.timeLineObject.length - 1].time);
            if (Math.floor(-relativeTime * this.zoom) + position > G.viewport.width) {
                this.timeLineObject.pop();
                const removed = this.timeLinesInner.removeChildAt(this.timeLinesInner.children.length - 1);
                removed?.destroy({ children: true });
            } else {
                break;
            }
        }
        const first = this.timeLineObject[0];
        if (!first) {
            this.repaintAllTimingPoints(relativeTime);
            return;
        }
        let prevPos = G.tick.createCursor(first.timingPointIndex, first.tickIndex);
        let timingPointIndex = prevPos.timingPointIndex;
        let tickIndex = prevPos.tickIndex;
        let time = prevPos.time;
        position = JUDGEMENT_LINE_LEFT + Math.floor(this.zoom * time);
        while (Math.floor(-relativeTime * this.zoom) + position >= 0) {
            const nextPrev = G.tick.prevCursor(prevPos, true);
            if (!Number.isFinite(nextPrev.time) || nextPrev.time >= time) {
                break;
            }
            prevPos = nextPrev;
            timingPointIndex = prevPos.timingPointIndex;
            tickIndex = prevPos.tickIndex;
            time = prevPos.time;
            position = JUDGEMENT_LINE_LEFT + Math.floor(this.zoom * time);
            const o = { x: position, mod: prevPos.mod, timingPointIndex, tickIndex, time };
            this.timeLineObject.unshift(o);
            this.timeLinesInner.addChildAt(this.getLineByObj(o), 0);
        }
    }

    paintTpRightTo(relativeTime: number) {
        if (!G.tick.tp.length) {
            return;
        }
        if (this.timeLineObject.length === 0) {
            this.repaintAllTimingPoints(relativeTime);
            return;
        }
        setPosition(this.timeLinesInner, () => ({ x: Math.floor(-relativeTime * this.zoom) }), true);
        let position = -Infinity;
        while (this.timeLineObject.length > 0) {
            position = JUDGEMENT_LINE_LEFT + Math.floor(this.zoom * this.timeLineObject[0].time);
            if (Math.floor(-relativeTime * this.zoom) + position < 0) {
                this.timeLineObject.shift();
                const removed = this.timeLinesInner.removeChildAt(0);
                removed?.destroy({ children: true });
            } else {
                break;
            }
        }
        const last = this.timeLineObject[this.timeLineObject.length - 1];
        if (!last) {
            this.repaintAllTimingPoints(relativeTime);
            return;
        }
        let nextPos = G.tick.createCursor(last.timingPointIndex, last.tickIndex);
        let timingPointIndex = nextPos.timingPointIndex;
        let tickIndex = nextPos.tickIndex;
        let time = nextPos.time;
        position = JUDGEMENT_LINE_LEFT + Math.floor(this.zoom * time);
        while (Math.floor(-relativeTime * this.zoom) + position <= G.viewport.width) {
            const stepped = G.tick.nextCursor(nextPos);
            if (!Number.isFinite(stepped.time) || stepped.time <= time) {
                break;
            }
            nextPos = stepped;
            timingPointIndex = nextPos.timingPointIndex;
            tickIndex = nextPos.tickIndex;
            time = nextPos.time;
            position = JUDGEMENT_LINE_LEFT + Math.floor(this.zoom * time);
            const o = { x: position, mod: nextPos.mod, timingPointIndex, tickIndex, time };
            this.timeLineObject.push(o);
            this.timeLinesInner.addChild(this.getLineByObj(o));
        }
    }

    getLineByObj(item: TimelineTick) {
        const isMeasureStart = item.mod.divisor === 0 && item.mod.tick === 0;
        let height = 0;
        const palette = TIME_RULER_COLORS[G.tick.divisor as keyof typeof TIME_RULER_COLORS] || TIME_RULER_COLORS[4];
        const color = palette[Math.abs(item.mod.divisor)] ?? 0xFFFFFF;
        if (item.mod.divisor === 0) {
            height = isMeasureStart ? 20 : 11;
        } else {
            height = 6;
        }
        const holder = new Container();
        holder.label = 'LINE_TICK_' + item.mod.tick + '_' + item.mod.divisor + '_' + item.time;
        holder.x = item.x;

        const line = new Graphics();
        line.moveTo(0, 0);
        line.lineTo(0, height);
        line.stroke({ width: isMeasureStart ? 1.5 : 1, color, alpha: 0.95 });
        line.y = 20 - height;
        holder.addChild(line);

        if (isMeasureStart) {
            const measureNum = G.tick.getMeasureNumber(item.timingPointIndex, item.tickIndex);
            if (measureNum >= 1) {
                const label = new Text({
                    text: `M${measureNum}`,
                    style: {
                        fontFamily: CYBER_THEME.fontMono,
                        fontSize: 10,
                        fontWeight: '700',
                        fill: CYBER_THEME.textCyan
                    }
                });
                label.anchor.set(0.5, 0);
                label.x = 0;
                label.y = 23;
                label.alpha = 0.85;
                holder.addChild(label);
            }
        }
        return holder;
    }

    repaintAllTimingPoints(relativeTime: number) {
        for (const child of this.timeLinesInner.removeChildren()) {
            child.destroy({ children: true });
        }
        if (!G.tick.tp.length) {
            this.timeLineObject = [];
            return;
        }
        setPosition(this.timeLinesInner, () => ({ x: Math.floor(-relativeTime * this.zoom) }), true);
        const pos = G.tick.createCursorByTime(relativeTime);
        let timingPointIndex = pos.timingPointIndex;
        let tickIndex = pos.tickIndex;
        let time = pos.time;
        let position = JUDGEMENT_LINE_LEFT + Math.floor(this.zoom * time);
        this.timeLineObject = [{ x: position, mod: pos.mod, timingPointIndex, tickIndex, time }];
        position = JUDGEMENT_LINE_LEFT + Math.floor(this.zoom * time);
        let prevPos = pos;
        let prevTime = time;
        while (Math.floor(-relativeTime * this.zoom) + position >= -JUDGEMENT_LINE_LEFT) {
            const nextPrev = G.tick.prevCursor(prevPos, true);
            if (!Number.isFinite(nextPrev.time) || nextPrev.time >= prevTime) {
                break;
            }
            prevPos = nextPrev;
            timingPointIndex = prevPos.timingPointIndex;
            tickIndex = prevPos.tickIndex;
            prevTime = prevPos.time;
            position = JUDGEMENT_LINE_LEFT + Math.floor(this.zoom * prevTime);
            this.timeLineObject.unshift({ x: position, mod: prevPos.mod, timingPointIndex, tickIndex, time: prevTime });
        }
        position = JUDGEMENT_LINE_LEFT + Math.floor(this.zoom * time);
        let nextPos = pos;
        let nextTime = time;
        while (Math.floor(-relativeTime * this.zoom) + position <= G.viewport.width) {
            const stepped = G.tick.nextCursor(nextPos);
            if (!Number.isFinite(stepped.time) || stepped.time <= nextTime) {
                break;
            }
            nextPos = stepped;
            timingPointIndex = nextPos.timingPointIndex;
            tickIndex = nextPos.tickIndex;
            nextTime = nextPos.time;
            position = JUDGEMENT_LINE_LEFT + Math.floor(this.zoom * nextTime);
            this.timeLineObject.push({ x: position, mod: nextPos.mod, timingPointIndex, tickIndex, time: nextTime });
        }
        for (const item of this.timeLineObject) {
            this.timeLinesInner.addChild(this.getLineByObj(item));
        }
    }
}
