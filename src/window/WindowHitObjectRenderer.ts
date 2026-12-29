import { Container, Graphics, Text } from 'pixi.js';
import G from '../Global';
import { CYBER_THEME } from '../Theme';
import type { HitObject, HitObjectSprite } from '../types';
import { calculateHitObjectX } from './WindowHitObjectLayout';

const { HITOBJ_CIRCLE_RADIUS } = G.constant;

type RenderContext = {
    colors: Record<number, string>;
    lastUpdated: number;
    defaultRailY: (height: number) => number;
};

type NotePalette = {
    glow: number;
    core: number;
    ring: number;
    inner: number;
    stream: number;
};

const ORANGE_PALETTE: NotePalette = {
    glow: CYBER_THEME.amber,
    core: CYBER_THEME.amberDark,
    ring: CYBER_THEME.amber,
    inner: CYBER_THEME.amberBright,
    stream: 0xfed7aa
};

const GREEN_PALETTE: NotePalette = {
    glow: CYBER_THEME.emerald,
    core: CYBER_THEME.emeraldDark,
    ring: CYBER_THEME.emerald,
    inner: CYBER_THEME.emeraldBright,
    stream: 0xa7f3d0
};

const BONUS_RADIUS = HITOBJ_CIRCLE_RADIUS * 0.72;

export function getNotePalette(color?: number): NotePalette {
    // Taiko-aligned: color === 1 (F / J, Don) -> Orange, color === 0 (D / K, Ka) -> Green
    return color === 1 ? ORANGE_PALETTE : GREEN_PALETTE;
}

function getPaletteFromColorPath(colorPath: string): NotePalette {
    return colorPath.includes('green') ? GREEN_PALETTE : ORANGE_PALETTE;
}

function createBaseContainer(
    obj: HitObject,
    bpm1000: number,
    velocityMultiplier: number,
    context: RenderContext,
    labelPrefix: string
): HitObjectSprite {
    const positionX = calculateHitObjectX(bpm1000, obj.pos1000, context.lastUpdated, velocityMultiplier);
    const container = new Container() as HitObjectSprite;
    container.label = `${labelPrefix}_${obj.pos1000}`;
    container.bpm1000 = bpm1000;
    container.velocityMultiplier = velocityMultiplier;
    container.hitDone = false;
    container.railIndex = 0;
    container.railY = 0;
    const size = obj.type === 2 ? BONUS_RADIUS * 2 : HITOBJ_CIRCLE_RADIUS * 2;
    container.pivot.set(size * 0.5, size * 0.5);
    container.x = positionX;
    container.y = context.defaultRailY(G.viewport.height);
    return container;
}

function createCircleBody(palette: NotePalette, labelSuffix: string): Container {
    const body = new Container();
    body.label = `BODY_${labelSuffix}`;
    const r = HITOBJ_CIRCLE_RADIUS;
    const g = new Graphics();

    // Outer ambient glow
    g.circle(r, r, r + 6).fill({ color: palette.glow, alpha: 0.16 });
    g.circle(r, r, r + 2.5).fill({ color: palette.glow, alpha: 0.28 });

    // Frosted dark core fill
    g.circle(r, r, r - 1).fill({ color: palette.core, alpha: 0.9 });
    // Luminous inner gradient feel
    g.circle(r, r, r * 0.68).fill({ color: palette.ring, alpha: 0.42 });

    // Primary neon outer ring
    g.circle(r, r, r - 1.5).stroke({ width: 3.2, color: palette.ring, alpha: 0.98 });
    // Crisp bright inner rim
    g.circle(r, r, r * 0.62).stroke({ width: 1.5, color: palette.inner, alpha: 0.85 });
    // Specular core dot
    g.circle(r, r, r * 0.16).fill({ color: 0xffffff, alpha: 0.92 });

    body.addChild(g);
    return body;
}

export function populateSliderMiddle(middle: Container, colorPath: string, width: number, activeHold = false) {
    const children = middle.removeChildren();
    for (const child of children) {
        child.destroy();
    }
    if (width <= 1) {
        return;
    }
    const safeWidth = Math.max(width, 2);
    const palette = getPaletteFromColorPath(colorPath);
    const r = HITOBJ_CIRCLE_RADIUS;
    const g = new Graphics();

    // Soft outer glow (brighter while actively held)
    g.rect(0, -r - (activeHold ? 6 : 3), safeWidth, (r + (activeHold ? 6 : 3)) * 2).fill({
        color: palette.glow,
        alpha: activeHold ? 0.28 : 0.14
    });
    // Translucent dark body
    g.rect(0, -r + 2, safeWidth, (r - 2) * 2).fill({
        color: palette.core,
        alpha: activeHold ? 0.82 : 0.72
    });
    // Center energy conduit
    g.rect(0, -r * 0.34, safeWidth, r * 0.68).fill({
        color: palette.ring,
        alpha: activeHold ? 0.56 : 0.34
    });
    g.rect(0, activeHold ? -2.5 : -1.5, safeWidth, activeHold ? 5 : 3).fill({
        color: activeHold ? 0xffffff : palette.stream,
        alpha: activeHold ? 0.95 : 0.8
    });

    // Top & bottom neon rails
    g.rect(0, -r + 1, safeWidth, 2.5).fill({ color: palette.ring, alpha: 0.98 });
    g.rect(0, r - 3.5, safeWidth, 2.5).fill({ color: palette.ring, alpha: 0.98 });
    g.rect(0, -r + 3.5, safeWidth, 1).fill({ color: palette.inner, alpha: activeHold ? 0.92 : 0.65 });
    g.rect(0, r - 4.5, safeWidth, 1).fill({ color: palette.inner, alpha: activeHold ? 0.92 : 0.65 });

    middle.addChild(g);
}

function createSliderMiddle(colorPath: string, width: number): Container {
    const middle = new Container();
    middle.label = 'SLIDER_MIDDLE';
    populateSliderMiddle(middle, colorPath, width);
    return middle;
}

function createCircleHitObject(obj: HitObject, bpm1000: number, velocityMultiplier: number, context: RenderContext): HitObjectSprite {
    const sprite = createBaseContainer(obj, bpm1000, velocityMultiplier, context, 'CIRCLE');
    const palette = getNotePalette(obj.color);
    sprite.addChild(createCircleBody(palette, obj.color === 1 ? 'orange' : 'green'));
    return sprite;
}

function createSliderHitObject(obj: HitObject, bpm1000: number, velocityMultiplier: number, context: RenderContext): HitObjectSprite {
    const slider = createBaseContainer(obj, bpm1000, velocityMultiplier, context, 'SLIDER');
    const palette = getNotePalette(obj.color);
    const colorPath = obj.color === 1 ? 'orange' : 'green';
    const body = createCircleBody(palette, `${colorPath}_head`);
    const endCap = createCircleBody(palette, `${colorPath}_tail`);
    const tailTime1000 = obj.pos1000 + (obj.last || 0);
    const tailPositionX = calculateHitObjectX(bpm1000, tailTime1000, context.lastUpdated, velocityMultiplier);
    const length = Math.max(HITOBJ_CIRCLE_RADIUS * 2, tailPositionX - slider.x);
    const bar = createSliderMiddle(colorPath, Math.max(0, length));
    bar.label = `SLIDER_BAR_${obj.pos1000}`;
    bar.x = HITOBJ_CIRCLE_RADIUS;
    bar.y = HITOBJ_CIRCLE_RADIUS;
    endCap.x = length;
    slider.addChild(bar);
    slider.addChild(body);
    slider.addChild(endCap);
    return slider;
}

function createBonusHitObject(obj: HitObject, bpm1000: number, velocityMultiplier: number, context: RenderContext): HitObjectSprite {
    const bonus = createBaseContainer(obj, bpm1000, velocityMultiplier, context, 'BONUS');
    const r = BONUS_RADIUS;

    const diamond = new Graphics();
    diamond.label = `BONUS_DIAMOND_${obj.pos1000}`;
    // Outer golden halo
    diamond.poly([0, -(r + 8), r + 8, 0, 0, r + 8, -(r + 8), 0]).fill({ color: CYBER_THEME.bonusGold, alpha: 0.18 });
    diamond.poly([0, -(r + 3), r + 3, 0, 0, r + 3, -(r + 3), 0]).fill({ color: CYBER_THEME.bonusGold, alpha: 0.3 });
    // Dark amber core
    diamond.poly([0, -r, r, 0, 0, r, -r, 0]).fill({ color: 0x422006, alpha: 0.92 });
    // Crisp golden border
    diamond.poly([0, -r, r, 0, 0, r, -r, 0]).stroke({ width: 2.8, color: CYBER_THEME.bonusGold, alpha: 1 });
    // Inner glowing diamond
    const innerR = r * 0.52;
    diamond.poly([0, -innerR, innerR, 0, 0, innerR, -innerR, 0]).fill({ color: CYBER_THEME.bonusGoldBright, alpha: 0.92 });

    const tag = new Text({
        text: 'BONUS',
        style: {
            fontFamily: CYBER_THEME.fontMono,
            fontSize: 9,
            fontWeight: '700',
            fill: CYBER_THEME.textGold,
            letterSpacing: 1
        }
    });
    tag.label = `BONUS_TAG_${obj.pos1000}`;
    tag.anchor.set(0.5, 0);
    tag.x = 0;
    tag.y = r + 5;

    bonus.addChild(diamond);
    bonus.addChild(tag);
    bonus.pivot.set(0, 0);
    return bonus;
}

export function renderHitObjectSprite(
    obj: HitObject,
    bpm1000: number,
    velocityMultiplier: number,
    context: RenderContext
): HitObjectSprite {
    if (obj.type === 1) {
        return createSliderHitObject(obj, bpm1000, velocityMultiplier, context);
    }
    if (obj.type === 2) {
        return createBonusHitObject(obj, bpm1000, velocityMultiplier, context);
    }
    return createCircleHitObject(obj, bpm1000, velocityMultiplier, context);
}
