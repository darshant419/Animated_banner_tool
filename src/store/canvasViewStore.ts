import { create } from 'zustand';

/**
 * Editor view preferences for the canvas: rulers and ruler guides. These are
 * about how the user likes to work, not about the banner, so they live on this
 * device (localStorage) rather than in the saved design. The guides themselves
 * are part of each size (`Artboard.guides`).
 */
export interface CanvasViewPrefs {
    showRulers: boolean;
    showGuides: boolean;
    /** Locked guides can't be dragged and let clicks through to the layers under them. */
    lockGuides: boolean;
    /** Layers snap to guides while they are dragged or resized. */
    snapToGuides: boolean;
}

interface CanvasViewState extends CanvasViewPrefs {
    setPref: <K extends keyof CanvasViewPrefs>(key: K, value: CanvasViewPrefs[K]) => void;
    togglePref: (key: keyof CanvasViewPrefs) => void;
}

const STORAGE_KEY = 'banner-canvas-view';

export const DEFAULT_CANVAS_VIEW: CanvasViewPrefs = {
    showRulers: true,
    showGuides: true,
    lockGuides: false,
    snapToGuides: true,
};

const load = (): CanvasViewPrefs => {
    try {
        const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(STORAGE_KEY) : null;
        if (!raw) return DEFAULT_CANVAS_VIEW;
        const saved = JSON.parse(raw) as Partial<CanvasViewPrefs>;
        const pick = (key: keyof CanvasViewPrefs) => (typeof saved[key] === 'boolean' ? saved[key] : DEFAULT_CANVAS_VIEW[key]);
        return {
            showRulers: pick('showRulers'),
            showGuides: pick('showGuides'),
            lockGuides: pick('lockGuides'),
            snapToGuides: pick('snapToGuides'),
        };
    } catch {
        return DEFAULT_CANVAS_VIEW;
    }
};

const save = (prefs: CanvasViewPrefs) => {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    } catch {
        /* private mode / quota: the preference just isn't remembered */
    }
};

const prefsOf = (s: CanvasViewPrefs): CanvasViewPrefs => ({
    showRulers: s.showRulers,
    showGuides: s.showGuides,
    lockGuides: s.lockGuides,
    snapToGuides: s.snapToGuides,
});

export const useCanvasView = create<CanvasViewState>((set, get) => ({
    ...load(),
    setPref: (key, value) => {
        set({ [key]: value } as Partial<CanvasViewPrefs>);
        save(prefsOf(get()));
    },
    togglePref: (key) => {
        set({ [key]: !get()[key] } as Partial<CanvasViewPrefs>);
        save(prefsOf(get()));
    },
}));
