import G from '../Global';
import type { HitObjectSprite } from '../types';

export function animateHitObjectJudgement(sprite: HitObjectSprite, hitJudgement: number, circleDefaultScale: number) {
    if (!sprite) {
        return;
    }
    const currentX = sprite.x;
    const currentY = sprite.y;
    sprite.hitDone = true;
    if (hitJudgement > 0) {
        sprite.transformScale = circleDefaultScale;
        G.animation.set(sprite, () => ({
            x: currentX,
            y: currentY,
            transformScale: 2.6 * circleDefaultScale,
            alpha: 0
        }), 18, G.animation.EASE_OUT_QUAD);
    } else {
        // Miss: cleanly shrink & dissolve in place at the judgement zone instead of flying left
        sprite.transformScale = circleDefaultScale;
        G.animation.set(sprite, () => ({
            x: currentX,
            y: currentY,
            transformScale: 0.62 * circleDefaultScale,
            alpha: 0
        }), 14, G.animation.EASE_OUT_QUAD);
    }
}
