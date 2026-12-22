import { create } from 'zustand';

export type TextAlign = 'left' | 'center' | 'right';

/** The formatting at the caret / selection of the text being edited on the canvas. */
export interface TextEditFormat {
    bold: boolean;
    italic: boolean;
    underline: boolean;
    superscript: boolean;
    subscript: boolean;
    list: 'ul' | 'ol' | null;
    /** Bullet / number colour of the list at the caret. */
    bulletColor: string;
    align: TextAlign;
    /** Colour of the selected words ('' when they differ). */
    color: string;
    /** px; undefined when the selected words differ. */
    fontSize?: number;
    /** Font of the selected words ('' when they differ). */
    fontFamily: string;
    /** px; undefined when the selected words differ. */
    letterSpacing?: number;
    /** Line height set on the caret's paragraph (× font size); undefined = not set. */
    lineHeight?: number;
    /** The line height the paragraph actually has (× font size). */
    lineHeightActual?: number;
    /** Space above the caret's paragraph, px. */
    topSpace: number;
}

/**
 * What the Properties panel can do to the text being edited: character
 * styles apply to the selected words, paragraph settings (alignment, lists,
 * line height, space above) to the selected paragraphs.
 */
export interface TextEditActions {
    toggleBold: () => void;
    toggleItalic: () => void;
    toggleUnderline: () => void;
    toggleSuperscript: () => void;
    toggleSubscript: () => void;
    insertLink: () => void;
    toggleList: (kind: 'ul' | 'ol') => void;
    setAlign: (align: TextAlign) => void;
    setFontSize: (px: number) => void;
    setFontFamily: (family: string) => void;
    setColor: (hex: string) => void;
    setLetterSpacing: (px: number) => void;
    setLineHeight: (ratio: number | undefined) => void;
    setTopSpace: (px: number) => void;
    setBulletColor: (hex: string) => void;
    /** Saves the text and closes the editor. */
    commit: () => void;
    /** Discards the changes and closes the editor. */
    cancel: () => void;
}

export const TEXT_EDIT_ACTION_KEYS: (keyof TextEditActions)[] = [
    'toggleBold', 'toggleItalic', 'toggleUnderline', 'toggleSuperscript', 'toggleSubscript', 'insertLink',
    'toggleList', 'setAlign', 'setFontSize', 'setFontFamily', 'setColor', 'setLetterSpacing', 'setLineHeight', 'setTopSpace',
    'setBulletColor', 'commit', 'cancel',
];

/**
 * The text layer being edited on the canvas. While the Properties panel shows
 * that layer, its Text section drives the editor (panelAttached) and the
 * editor shows no formatting box of its own.
 */
interface TextEditSession {
    /** Id of the text layer being edited on the canvas, or null. */
    editingId: string | null;
    /** True while the Properties panel's Text section controls the editor. */
    panelAttached: boolean;
    format: TextEditFormat | null;
    actions: TextEditActions | null;
    /**
     * A Properties panel control used on the whole text box that only works
     * in the text editor (superscript, lists …): the canvas opens the editor
     * on that layer with all of its text selected, then runs it.
     */
    pendingEdit: { id: string; run: (actions: TextEditActions) => void } | null;
    requestEdit: (id: string, run: (actions: TextEditActions) => void) => void;
    clearPendingEdit: () => void;
    setEditingId: (id: string | null) => void;
    setPanelAttached: (attached: boolean) => void;
    setFormat: (format: TextEditFormat | null) => void;
    setActions: (actions: TextEditActions | null) => void;
}

export const useTextEditSession = create<TextEditSession>((set) => ({
    editingId: null,
    panelAttached: false,
    format: null,
    actions: null,
    pendingEdit: null,
    requestEdit: (id, run) => set({ pendingEdit: { id, run } }),
    clearPendingEdit: () => set({ pendingEdit: null }),
    setEditingId: (editingId) => set({ editingId }),
    setPanelAttached: (panelAttached) => set({ panelAttached }),
    setFormat: (format) => set({ format }),
    setActions: (actions) => set({ actions }),
}));
