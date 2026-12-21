import gsap from 'gsap';
import Konva from 'konva';
import type { DesignElement, AnimationKeyframe } from '../../store/designStore';
import { setLivePlayhead } from '../../utils/livePlayhead';
import { getElementBaseState, getElementKeyframes, getElementTransformOffset, getLoopPlays, getSpinPlan, presetToKeyframes } from '../../utils/keyframes';
import { NO_CAST, castAfter, castShadowCss, castVisible, hasCast, setsCast, type CastShadow } from '../../utils/castShadow';

/**
 * Shows an animated cast shadow (Shadow Drop / Pop presets) on a Konva node:
 * a black shadow in place of the layer's own while it is visible, the
 * layer's own shadow again once it has faded out. Rich-text layers draw as
 * an HTML overlay, which reads the `castShadow` attribute as a CSS filter.
 */
export const applyCastShadow = (node: Konva.Node, el: DesignElement, cast: CastShadow) => {
    const shape = node as Konva.Shape;
    if (typeof shape.shadowBlur !== 'function') return;
    if (castVisible(cast)) {
        shape.shadowEnabled(true);
        shape.shadowColor('#000000');
        shape.shadowBlur(Math.max(0, cast.blur));
        shape.shadowOffset({ x: cast.x, y: cast.y });
        shape.shadowOpacity(Math.min(1, cast.alpha));
    } else {
        restoreOwnShadow(node, el);
    }
    node.setAttr('castShadow', castShadowCss(cast));
};

/** Puts the layer's own shadow (or none) back on its node. */
export const restoreOwnShadow = (node: Konva.Node, el: DesignElement) => {
    const shape = node as Konva.Shape;
    if (typeof shape.shadowBlur !== 'function') return;
    shape.shadowBlur(el.shadowBlur || 0);
    shape.shadowColor(el.shadowColor as string);
    shape.shadowOffset({ x: el.shadowOffsetX || 0, y: el.shadowOffsetY || 0 });
    shape.shadowOpacity(el.shadowOpacity ?? 1);
    node.setAttr('castShadow', '');
};

// Registry of per-board master-timeline seek callbacks so the Timeline can drive
// every visible artboard's canvas at 60fps without forcing a global store update
// on every animation frame (which made playback feel jerky).
const masterSeekers = new Map<string, (time: number) => void>();
export const registerMasterSeeker = (id: string, seek: (time: number) => void) => {
    masterSeekers.set(id, seek);
};
export const unregisterMasterSeeker = (id: string) => {
    masterSeekers.delete(id);
};
export const seekAllMasters = (time: number) => {
    setLivePlayhead(time);
    masterSeekers.forEach((seek) => seek(time));
};


export interface BuiltElementTimeline {
    timeline: gsap.core.Timeline;
    endTime: number;
    loop: boolean;
}

/**
 * Builds a GSAP timeline for a single Konva node driven by keyframes.
 */
export const buildElementTimeline = (
    node: Konva.Node,
    el: DesignElement,
    totalDuration?: number,
    customFrames?: AnimationKeyframe[],
): BuiltElementTimeline => {
    const base = getElementBaseState(el);
    // Empty array + undefined both mean "no keyframes": settle the node at its
    // resting base state instead of playing stale/phantom tweens.
    const frames = customFrames && customFrames.length > 0 ? customFrames : getElementKeyframes(el, totalDuration);

    const blurProxy = { val: base.blur || 0 };

    // A spin (el.spin) plays on top of the keyframes: the keyframe rotation
    // and the spin angle are tweened separately and summed on every update,
    // so the element keeps turning while it moves / scales / fades. Isolated
    // preset previews (customFrames) leave the spin out.
    const spin = customFrames && customFrames.length > 0 ? null : getSpinPlan(el, totalDuration);
    const rotProxy = { val: base.rotation || 0 };
    const spinProxy = { val: 0 };

    // Animated cast shadow: tweened on a proxy, drawn on every update.
    const castFrames = hasCast(frames);
    const castProxy: CastShadow = { ...NO_CAST };

    const timeline = gsap.timeline({
        defaults: { overwrite: 'auto' },
        smoothChildTiming: true,
        onUpdate: () => {
            if (spin) node.rotation(rotProxy.val + spinProxy.val);
            if (castFrames) applyCastShadow(node, el, castProxy);
            const layer = node.getLayer();
            layer?.batchDraw();
        },
    });

    const baseStateVars = {
        x: base.x,
        y: base.y,
        opacity: (base.opacity ?? 100) / 100,
        rotation: base.rotation || 0,
        scaleX: base.scaleX || 1,
        scaleY: base.scaleY || 1,
    };

    // Apply the element's transform-origin (rotation pivot) as Konva offsetX/offsetY
    // so spin/rotate animations pivot around the chosen center point, not the top-left.
    // Set directly on the node (not via GSAP tween) so GSAP doesn't complain about
    // unregistered Konva offset properties.
    const { offsetX: baseOffsetX, offsetY: baseOffsetY } = getElementTransformOffset(el);
    if (typeof node.offsetX === 'function') {
        node.offsetX(baseOffsetX);
        node.offsetY(baseOffsetY);
    }

    // If the animation starts from a hidden/offset state (e.g. an entrance with a
    // delay), hold that pre-animation state from t=0 so the element stays hidden
    // until its entrance actually begins. Otherwise the element would show its
    // resting state first and then replay the entrance at the delay time.
    const first = frames[0];
    const restingOpacity = (base.opacity ?? 100) / 100;
    const firstOpacity = first && first.opacity !== undefined ? first.opacity / 100 : restingOpacity;
    const startsHidden = firstOpacity < 0.02;
    const preHidden = first && startsHidden && first.time > 0.05;
    const initial = first
        ? {
            x: first.x ?? base.x,
            y: first.y ?? base.y,
            opacity: startsHidden ? 0 : (first.opacity ?? base.opacity ?? 100) / 100,
            rotation: first.rotation ?? base.rotation ?? 0,
            scaleX: first.scaleX ?? base.scaleX ?? 1,
            scaleY: first.scaleY ?? base.scaleY ?? 1,
        }
        : baseStateVars;

    // Full pre-hidden span for delayed entrances: when the entrance starts at
    // delay > 0 with a hidden/offset state, hold that state from t=0
    // (fill backwards) so the element never flashes its resting state
    // first and then replays the entrance -- that flash+replay was the
    // reported "animation happens twice" bug.
    rotProxy.val = initial.rotation;
    if (preHidden) {
        timeline.set(node, { ...initial, immediateRender: true }, 0);
        timeline.to(node, { ...initial, duration: first.time, ease: 'none' }, 0);
    } else {
        timeline.set(node, initial, 0);
    }
    if (spin) {
        timeline.set(rotProxy, { val: initial.rotation }, 0);
        timeline.set(spinProxy, { val: 0 }, 0);
        timeline.to(spinProxy, { val: spin.degrees, duration: spin.end - spin.start, ease: 'none', immediateRender: false }, spin.start);
        if (spin.stopEnd > spin.end) {
            timeline.to(spinProxy, {
                val: spin.degrees + spin.stopDegrees,
                duration: spin.stopEnd - spin.end,
                ease: 'power1.out',
                immediateRender: false,
            }, spin.end);
        }
    }

    // The shadow before the first frame is that frame's; each later frame
    // that sets any part of it tweens from the previous frame's shadow.
    let castState = frames[0] ? castAfter(NO_CAST, frames[0]) : NO_CAST;
    if (castFrames) timeline.set(castProxy, { ...castState }, 0);

    let cursor = 0;
    for (let i = 0; i < frames.length; i++) {
        const kf = frames[i];
        if (castFrames && i > 0 && setsCast(kf)) {
            const next = castAfter(castState, kf);
            timeline.fromTo(castProxy, { ...castState }, {
                ...next,
                duration: Math.max(0.01, kf.time - cursor),
                ease: kf.easing || 'power1.inOut',
                immediateRender: false,
            }, cursor);
            castState = next;
        }
        // When the pre-hidden hold tween already covers 0 -> first.time holding
        // the exact same state, or when the first keyframe is at t=0 (already set by
        // timeline.set at line 99), skip the redundant first tween so it never conflicts
        // with subsequent tweens or glitches on scrub.
        if (i === 0 && (preHidden || kf.time <= 0.001)) {
            cursor = kf.time;
            continue;
        }
        const dur = Math.max(0.01, kf.time - cursor);
        const ease = kf.easing || 'power1.inOut';

        // NOTE: no `overwrite` here on purpose. The master timeline is driven by
        // seek(), so every tween renders on scrub/loop; `overwrite: true` would
        // permanently kill sibling tweens of the node the first time they init,
        // leaving nothing to animate on the next loop/scrub. The timeline
        // default `overwrite: 'auto'` already resolves any real overlap.
        const vars: Record<string, unknown> = {
            duration: dur,
            ease,
            immediateRender: false,
        };
        if (kf.x !== undefined) vars.x = kf.x;
        if (kf.y !== undefined) vars.y = kf.y;
        if (kf.opacity !== undefined) vars.opacity = kf.opacity / 100;
        if (kf.rotation !== undefined) {
            if (spin) {
                // Summed with the spin angle in the timeline's onUpdate.
                timeline.to(rotProxy, { val: kf.rotation, duration: dur, ease, immediateRender: false }, cursor);
            } else {
                vars.rotation = kf.rotation;
            }
        }
        if (kf.scaleX !== undefined) vars.scaleX = kf.scaleX;
        if (kf.scaleY !== undefined) vars.scaleY = kf.scaleY;
        if (kf.letterSpacing !== undefined && 'letterSpacing' in (node as any)) {
            vars.letterSpacing = kf.letterSpacing;
        }

        if (kf.blur !== undefined) {
            timeline.to(blurProxy, {
                val: kf.blur,
                duration: dur,
                ease,
                onUpdate: () => {
                    const anyNode = node as any;
                    if (el.type === 'image') {
                        // Images draw a real blur (see the image sceneFunc in DesignCanvas).
                        node.setAttr('animBlur', Math.max(0, blurProxy.val));
                    } else if (typeof anyNode.shadowBlur === 'function') {
                        if (blurProxy.val > 0) {
                            // Other shapes fake the blur with a same-colour glow.
                            anyNode.shadowBlur(blurProxy.val);
                            anyNode.shadowColor(anyNode.fill?.() || '#000000');
                            anyNode.shadowOffset({ x: 0, y: 0 });
                        } else {
                            // Back to the element's own shadow (none if it has none).
                            anyNode.shadowBlur(el.shadowBlur || 0);
                            anyNode.shadowColor(el.shadowColor);
                            anyNode.shadowOffset({ x: el.shadowOffsetX || 0, y: el.shadowOffsetY || 0 });
                        }
                    }
                    node.getLayer()?.batchDraw();
                },
            }, cursor);
        }

        timeline.to(node, vars, cursor);
        cursor = kf.time;
    }

    const endTime = Math.max(...frames.map((f) => f.time), 0);
    const loop = el.anim?.loop === true || el.animationLoop === true;
    return { timeline, endTime, loop };
};

/**
 * Builds a master timeline for every element in a design.
 */
export const buildMasterTimeline = (
    nodes: Map<string, Konva.Node>,
    elements: DesignElement[],
    totalDuration: number,
    loop: boolean,
): gsap.core.Timeline => {
    const master = gsap.timeline({
        // The master timeline is driven exclusively by the shared playhead
        // (DesignCanvas seeks it on every playhead change). It must NOT
        // self-play, otherwise the canvas animates on its own while paused
        // and fights the scrubbing/playback loop.
        paused: true,
        repeat: loop ? -1 : 0,
        repeatDelay: 0,
        onUpdate: () => {
            const drawnLayers = new Set<Konva.Layer>();
            nodes.forEach((node) => {
                const layer = node.getLayer();
                if (layer && !drawnLayers.has(layer)) {
                    drawnLayers.add(layer);
                    layer.batchDraw();
                }
            });
        },
    });

    elements.forEach((el) => {
        const node = nodes.get(el.id);
        if (!node) return;
        const built = buildElementTimeline(node, el, totalDuration);
        // When animationLoop is enabled via the Animation Studio, the keyframes in
        // getElementKeyframes are already unrolled across totalDuration (see buildLoopMainKeyframes).
        // Applying repeat(-1) here would double-loop the animation, so we skip it in that case.
        const isLoopViaAnimationFlag = el.animationLoop === true && !(el.anim && el.anim.keyframes.length > 0);
        if (built.loop && built.endTime > 0 && !isLoopViaAnimationFlag) {
            // N plays = the first run + (N - 1) repeats; unset / 0 = forever.
            const plays = getLoopPlays(el.animationLoopCount);
            built.timeline.repeat(plays > 0 ? plays - 1 : -1);
            built.timeline.repeatDelay(0);
            master.add(built.timeline, 0);
        } else {
            master.add(built.timeline, 0);
        }
    });

    master.totalDuration(Math.max(totalDuration, 0.1));
    return master;
};

// Global active preview tracker so we can cancel isolated previews anytime
let activePreviewTimeline: gsap.core.Timeline | null = null;
let activePreviewNode: Konva.Node | null = null;
let activePreviewElement: DesignElement | null = null;
let activePreviewBaseState: { x: number; y: number; opacity: number; rotation: number; scaleX: number; scaleY: number; shadowBlur: number; offsetX: number; offsetY: number } | null = null;

/**
 * Executes an instant real-time live preview of an animation directly on the canvas element.
 */
export const previewElementOnCanvas = (
    node: Konva.Node,
    el: DesignElement,
    preset: string,
    duration: number = 0.8,
    delay: number = 0,
    easing?: string,
    loop: boolean = false,
    onComplete?: () => void,
): gsap.core.Timeline => {
    stopActivePreview();

    const base = getElementBaseState(el);
    const anyNode = node as any;
    activePreviewNode = node;
    activePreviewElement = el;
    activePreviewBaseState = {
        x: node.x(),
        y: node.y(),
        opacity: node.opacity(),
        rotation: node.rotation(),
        scaleX: node.scaleX(),
        scaleY: node.scaleY(),
        shadowBlur: typeof anyNode.shadowBlur === 'function' ? anyNode.shadowBlur() : 0,
        offsetX: typeof node.offsetX === 'function' ? node.offsetX() : 0,
        offsetY: typeof node.offsetY === 'function' ? node.offsetY() : 0,
    };

    const frames = presetToKeyframes(el, preset, delay, duration, easing);
    if (frames.length === 0) {
        return gsap.timeline();
    }

    const { timeline } = buildElementTimeline(node, el, duration + delay, frames);
    if (loop) {
        timeline.repeat(-1);
        timeline.repeatDelay(0.3);
    } else {
        timeline.eventCallback('onComplete', () => {
            if (onComplete) onComplete();
            // Restore resting state smoothly
            gsap.to(node, {
                x: base.x,
                y: base.y,
                opacity: (base.opacity ?? 100) / 100,
                rotation: base.rotation || 0,
                scaleX: base.scaleX || 1,
                scaleY: base.scaleY || 1,
                duration: 0.3,
                ease: 'power2.out',
                onUpdate: () => {
                    node.getLayer()?.batchDraw();
                },
                onComplete: () => {
                    // The layer's own shadow (a blur or cast-shadow preview
                    // borrowed the node's shadow while it ran).
                    restoreOwnShadow(node, el);
                    node.getLayer()?.batchDraw();
                },
            });
        });
    }

    activePreviewTimeline = timeline;
    timeline.play(0);
    return timeline;
};

/**
 * Stops any active element animation preview and restores node properties.
 */
export const stopActivePreview = () => {
    if (activePreviewTimeline) {
        activePreviewTimeline.kill();
        activePreviewTimeline = null;
    }
    if (activePreviewNode && activePreviewBaseState) {
        const anyNode = activePreviewNode as any;
        activePreviewNode.x(activePreviewBaseState.x);
        activePreviewNode.y(activePreviewBaseState.y);
        activePreviewNode.opacity(activePreviewBaseState.opacity);
        activePreviewNode.rotation(activePreviewBaseState.rotation);
        activePreviewNode.scaleX(activePreviewBaseState.scaleX);
        activePreviewNode.scaleY(activePreviewBaseState.scaleY);
        if (typeof activePreviewNode.offsetX === 'function') {
            activePreviewNode.offsetX(activePreviewBaseState.offsetX);
            activePreviewNode.offsetY(activePreviewBaseState.offsetY);
        }
        if (activePreviewElement) {
            restoreOwnShadow(activePreviewNode, activePreviewElement);
        } else if (typeof anyNode.shadowBlur === 'function') {
            anyNode.shadowBlur(activePreviewBaseState.shadowBlur);
        }
        activePreviewNode.getLayer()?.batchDraw();
        activePreviewNode = null;
        activePreviewElement = null;
        activePreviewBaseState = null;
    }
};

