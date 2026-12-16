import React, { useLayoutEffect, useRef, useState } from 'react';

/** Slide timing shared by the editor's side panels and drawers. */
export const PANEL_SLIDE_MS = 240;
export const PANEL_SLIDE_EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';

/**
 * Window event fired when a docked panel starts (detail true) and stops
 * (detail false) sliding. The canvas holds its pasteboard still meanwhile, so
 * the board glides aside in one piece instead of being re-fitted every frame.
 */
export const PANEL_SLIDE_EVENT = 'side-panel-slide';
const announceSlide = (active: boolean) =>
    window.dispatchEvent(new CustomEvent<boolean>(PANEL_SLIDE_EVENT, { detail: active }));

const prefersReducedMotion = () =>
    typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

interface SidePanelSlotProps<K extends string> {
    /** The panel to show, or null to close. */
    panelKey: K | null;
    /** Docked (wide screens): the panel pushes the canvas aside. Otherwise it slides over it. */
    docked: boolean;
    /** Tap on the dimmed backdrop (overlay mode). */
    onDismiss: () => void;
    render: (key: K) => React.ReactNode;
}

/**
 * The left side panel (Insert, Layers, Assets…), opened and closed with a
 * slide instead of popping in and out. Docked, its width grows from 0 so the
 * canvas eases aside; as an overlay it slides in from the left over a
 * fading backdrop. On close the panel stays mounted until the slide ends.
 */
export function SidePanelSlot<K extends string>({ panelKey, docked, onDismiss, render }: SidePanelSlotProps<K>) {
    // The panel on screen: the requested one, or the closing one until its slide ends.
    const [shownKey, setShownKey] = useState<K | null>(panelKey);
    if (panelKey && panelKey !== shownKey) setShownKey(panelKey);
    const open = panelKey !== null;

    const slotRef = useRef<HTMLDivElement>(null);
    const panelRef = useRef<HTMLDivElement>(null);
    const backdropRef = useRef<HTMLDivElement>(null);

    useLayoutEffect(() => {
        const slot = slotRef.current;
        const panel = panelRef.current;
        if (!slot || !panel) return;
        const instant = prefersReducedMotion();
        const transition = instant ? 'none' : `${docked ? 'width' : 'transform'} ${PANEL_SLIDE_MS}ms ${PANEL_SLIDE_EASE}`;

        // Only a docked panel that really changes width moves the canvas.
        let sliding = false;
        if (docked) {
            // From wherever it is now (mid-slide included) to the panel's width or 0.
            const from = slot.getBoundingClientRect().width;
            const to = open ? panel.offsetWidth : 0;
            sliding = !instant && Math.abs(from - to) > 0.5;
            if (sliding) announceSlide(true);
            slot.style.overflow = 'hidden'; // clip only while sliding
            slot.style.transition = 'none';
            slot.style.transform = '';
            slot.style.width = `${from}px`;
            void slot.offsetWidth; // commit the start before animating
            slot.style.transition = transition;
            slot.style.width = `${to}px`;
        } else {
            slot.style.width = '';
            if (open && slot.style.transform === '') {
                slot.style.transition = 'none';
                slot.style.transform = 'translateX(-100%)';
                void slot.offsetWidth;
            }
            slot.style.transition = transition;
            slot.style.transform = open ? 'translateX(0)' : 'translateX(-100%)';
        }
        const backdrop = backdropRef.current;
        if (backdrop) {
            if (open && backdrop.style.opacity === '') {
                backdrop.style.opacity = '0';
                void backdrop.offsetWidth;
            }
            backdrop.style.transition = instant ? 'none' : `opacity ${PANEL_SLIDE_MS}ms ease-out`;
            backdrop.style.opacity = open ? '1' : '0';
        }

        // Settle once the slide is over (a timer, not transitionend, so it
        // also settles when motion is reduced or the tab is in the background).
        const timer = window.setTimeout(() => {
            if (open) {
                // Open: let the docked panel size itself again.
                if (docked && slotRef.current) {
                    slotRef.current.style.transition = 'none';
                    slotRef.current.style.width = 'auto';
                    // Settled: popovers inside the panel may reach past its edge again.
                    slotRef.current.style.overflow = 'visible';
                }
            } else {
                setShownKey(null);
            }
            if (sliding) {
                sliding = false;
                announceSlide(false);
            }
        }, instant ? 0 : PANEL_SLIDE_MS + 40);
        return () => {
            window.clearTimeout(timer);
            // Interrupted (re-tapped mid-slide, or unmounted): never leave the canvas frozen.
            if (sliding) announceSlide(false);
        };
    }, [open, shownKey, docked]);

    if (shownKey === null) return null;

    if (docked) {
        return (
            <div ref={slotRef} data-side-panel={shownKey} className="relative shrink-0 h-full" style={{ width: 0, overflow: 'hidden' }} aria-hidden={!open}>
                <div ref={panelRef} className="h-full w-max">{render(shownKey)}</div>
            </div>
        );
    }
    // Clipped to the canvas area, so the sliding panel tucks in behind the
    // toolbar's edge instead of passing over it.
    return (
        <div className="absolute inset-0 z-40 overflow-hidden pointer-events-none">
            <div
                ref={backdropRef}
                className={`absolute inset-0 bg-black/40 backdrop-blur-[1px] ${open ? 'pointer-events-auto' : ''}`}
                onClick={onDismiss}
            />
            <div
                ref={slotRef}
                data-side-panel={shownKey}
                className={`absolute left-0 top-0 bottom-0 flex max-w-[88vw] shadow-[8px_0_30px_rgba(0,0,0,0.5)] ${open ? 'pointer-events-auto' : ''}`}
                aria-hidden={!open}
            >
                <div ref={panelRef} className="flex h-full">{render(shownKey)}</div>
            </div>
        </div>
    );
}
