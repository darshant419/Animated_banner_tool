import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent, MouseEvent, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AlignCenter, AlignLeft, AlignRight, Baseline, Bold, Italic, Link2, List, ListOrdered, Subscript, Superscript, Type, Underline } from 'lucide-react';
import type { DesignElement } from '../../store/designStore';
import { getElementTransformOffset } from '../../utils/keyframes';
import { MARKER_COLOR_PROPERTY, escapeHtml, sanitizeRichText } from '../../utils/richText';
import { getTextShadowCss } from '../../utils/imageEffects';
import { TEXT_EDIT_ACTION_KEYS, useTextEditSession, type TextEditActions } from '../../store/textEditSession';

/** Where the text is drawn on the canvas when editing starts (banner px). */
export interface TextEditPose {
  x: number;
  y: number;
  offsetX: number;
  offsetY: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
}

interface InlineTextEditorProps {
  element: DesignElement;
  /** The Konva node's pose; without it the layer's own x/y/rotation/scale. */
  pose?: TextEditPose;
  canvasOffset: { left: number; top: number };
  canvasWidth: number;
  canvasHeight: number;
  zoom: number;
  onCommit: (richText: string, text: string) => void;
  onCancel: () => void;
}

const MIN_FONT_SIZE = 1;
const MAX_FONT_SIZE = 400;

const formatFontSize = (px: number) => String(Math.round(px * 10) / 10);

const MIN_LINE_HEIGHT = 1;
const MAX_LINE_HEIGHT = 1000;
const MAX_TOP_SPACE = 1000;

/** Paragraph tags the rich text keeps (see utils/richText); a list item is a paragraph too. */
const BLOCK_SELECTOR = 'p, div, li';
/** Top-level tags that already form their own lines. */
const isBlock = (node: Node): node is HTMLElement =>
  node instanceof HTMLElement && ['P', 'DIV', 'UL', 'OL'].includes(node.tagName);

/**
 * Text typed before the first Enter sits directly in the editor, outside any
 * paragraph. Wrap such loose runs in <div>s so paragraph styles (line height,
 * space above, alignment) have an element to live on. Layout is unchanged:
 * each run already formed its own line(s). The selection is kept.
 */
const wrapLooseLines = (editor: HTMLElement, selection: Selection) => {
  const isLoose = (node: Node) => !isBlock(node) && !(node.nodeType === Node.TEXT_NODE && !node.textContent);
  if (!Array.from(editor.childNodes).some(isLoose)) return;

  // Moving nodes resets live ranges inside them, so remember the points.
  // A point on the editor itself is stored as "before child N" because the
  // editor's child indexes change.
  const range = selection.rangeCount ? selection.getRangeAt(0) : null;
  const toPoint = (container: Node, offset: number) => (container === editor
    ? { node: editor.childNodes[offset] ?? null, offset: -1 }
    : { node: container as Node | null, offset });
  const start = range && toPoint(range.startContainer, range.startOffset);
  const end = range && toPoint(range.endContainer, range.endOffset);

  let run: HTMLDivElement | null = null;
  Array.from(editor.childNodes).forEach((child) => {
    if (isBlock(child)) { run = null; return; }
    if (!isLoose(child)) return;
    if (!run) {
      run = document.createElement('div');
      editor.insertBefore(run, child);
    }
    run.appendChild(child);
  });

  if (!start || !end) return;
  const next = document.createRange();
  const place = (point: { node: Node | null; offset: number }, edge: 'start' | 'end') => {
    if (point.node && point.offset >= 0) {
      if (edge === 'start') next.setStart(point.node, point.offset); else next.setEnd(point.node, point.offset);
    } else if (point.node) {
      if (edge === 'start') next.setStartBefore(point.node); else next.setEndBefore(point.node);
    } else if (edge === 'start') next.setStart(editor, editor.childNodes.length);
    else next.setEnd(editor, editor.childNodes.length);
  };
  place(start, 'start');
  place(end, 'end');
  selection.removeAllRanges();
  selection.addRange(next);
};

/** The paragraph holding a node, or null when the node is loose in the editor. */
const closestBlock = (node: Node, editor: HTMLElement): HTMLElement | null => {
  const element = node instanceof HTMLElement ? node : node.parentElement;
  const block = element?.closest(BLOCK_SELECTOR) as HTMLElement | null;
  return block && block !== editor && editor.contains(block) ? block : null;
};

const formatPx = (value: number) => String(Math.round(value * 10) / 10);

const isSafeLink = (url: string) => /^(https?:|mailto:|tel:|\/|#)/i.test(url.trim());

const colorToHex = (value: string) => {
  const hex = /^#[0-9a-f]{6}$/i.exec(value.trim());
  if (hex) return hex[0];
  const rgb = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/i.exec(value);
  if (!rgb) return '#000000';
  return `#${rgb.slice(1, 4).map((part) => Number(part).toString(16).padStart(2, '0')).join('')}`;
};

const getInlineElement = (node: Node | null): HTMLElement | null => {
  const element = node instanceof HTMLElement ? node : node?.parentElement;
  return element || null;
};

const isRangeWithin = (range: Range, element: HTMLElement) =>
  element.contains(range.startContainer) && element.contains(range.endContainer);

/** A selected piece of one text node: characters [start, end). */
interface TextRun { node: Text; start: number; end: number }

/** The text runs a selection covers, in document order (empty pieces left out). */
const selectedRuns = (range: Range): TextRun[] => {
  const root = range.commonAncestorContainer;
  const nodes: Text[] = [];
  if (root.nodeType === Node.TEXT_NODE) nodes.push(root as Text);
  else {
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (range.intersectsNode(node)) nodes.push(node as Text);
    }
  }
  return nodes
    .map((node) => ({
      node,
      start: node === range.startContainer ? range.startOffset : 0,
      end: node === range.endContainer ? range.endOffset : node.length,
    }))
    .filter(({ start, end }) => end > start);
};

/**
 * The text a caret sits in or right after. A caret between elements (e.g.
 * at the very end, after a styled span) reads the text before it, whose
 * style is what typing continues with.
 */
const textAtCaret = (range: Range): Node => {
  let node: Node = range.startContainer;
  if (node.nodeType === Node.TEXT_NODE) return node;
  const offset = range.startOffset;
  const before = offset > 0 ? node.childNodes[offset - 1] : null;
  node = before ?? node.childNodes[offset] ?? node;
  while (node.nodeType === Node.ELEMENT_NODE && node.childNodes.length) {
    node = before ? node.lastChild! : node.firstChild!;
  }
  return node;
};

/** Name of the CSS highlight that keeps the selection visible while the panel has focus. */
const SELECTION_HIGHLIGHT = 'text-edit-selection';

/** First family of a font stack, without quotes ("'Sofia Sans', sans-serif" → Sofia Sans). */
const firstFamily = (stack: string) => stack.split(',')[0].trim().replace(/^["']|["']$/g, '');

const isFormatActive = (
  range: Range,
  editor: HTMLElement,
  tagNames: string[],
  property?: 'fontWeight' | 'fontStyle' | 'textDecoration' | 'verticalAlign',
  /** For verticalAlign: the value that counts as active ('super' or 'sub'). */
  verticalAlign: 'super' | 'sub' = 'super',
) => {
  const findFormat = (node: Node) => {
    let element = getInlineElement(node);
    while (element && editor.contains(element)) {
      if (tagNames.includes(element.tagName)) return true;
      element = element.parentElement;
    }
    return false;
  };
  if (findFormat(range.startContainer) && findFormat(range.endContainer)) return true;
  if (!property) return false;
  const start = getInlineElement(range.startContainer) || editor;
  const end = getInlineElement(range.endContainer) || editor;
  const isActive = (value: string) => {
    if (property === 'fontWeight') return value === 'bold' || Number.parseInt(value, 10) >= 600;
    if (property === 'fontStyle') return value === 'italic' || value === 'oblique';
    if (property === 'textDecoration') return value.includes('underline');
    return value === verticalAlign;
  };
  return isActive(window.getComputedStyle(start)[property]) && isActive(window.getComputedStyle(end)[property]);
};

const unwrapTags = (root: Node, tagNames: string[]) => {
  Array.from(root.childNodes).forEach((child) => {
    if (child instanceof HTMLElement && tagNames.includes(child.tagName)) {
      const parent = child.parentNode;
      if (!parent) return;
      while (child.firstChild) parent.insertBefore(child.firstChild, child);
      parent.removeChild(child);
    } else {
      unwrapTags(child, tagNames);
    }
  });
};

/**
 * Moves the selected content out of the nearest enclosing tag in `tagNames`
 * (e.g. a <sup>), splitting that tag so text before and after the selection
 * keeps it. Returns the first/last lifted nodes, or null when the selection
 * is not inside such a tag.
 *
 * Needed for superscript / subscript: a "normal" span inside a <sup> stays
 * raised, so turning them off has to take the text out of the tag itself.
 */
const liftOutOfTag = (range: Range, editor: HTMLElement, tagNames: string[]): { first: Node; last: Node } | null => {
  let ancestor = getInlineElement(range.commonAncestorContainer);
  while (ancestor && ancestor !== editor && !tagNames.includes(ancestor.tagName)) ancestor = ancestor.parentElement;
  if (!ancestor || ancestor === editor || !editor.contains(ancestor)) return null;
  const parent = ancestor.parentNode;
  if (!parent) return null;

  // Both ranges are made before either extraction; live ranges stay valid.
  const before = document.createRange();
  before.setStart(ancestor, 0);
  before.setEnd(range.startContainer, range.startOffset);
  const after = document.createRange();
  after.setStart(range.endContainer, range.endOffset);
  after.setEnd(ancestor, ancestor.childNodes.length);
  const beforeContent = before.extractContents();
  const afterContent = after.extractContents();

  if (beforeContent.textContent) {
    const clone = ancestor.cloneNode(false);
    clone.appendChild(beforeContent);
    parent.insertBefore(clone, ancestor);
  }
  if (afterContent.textContent) {
    const clone = ancestor.cloneNode(false);
    clone.appendChild(afterContent);
    parent.insertBefore(clone, ancestor.nextSibling);
  }

  const first = ancestor.firstChild;
  const last = ancestor.lastChild;
  while (ancestor.firstChild) parent.insertBefore(ancestor.firstChild, ancestor);
  parent.removeChild(ancestor);
  return first && last ? { first, last } : null;
};

const selectNodes = (selection: Selection, first: Node, last: Node): Range => {
  const range = document.createRange();
  range.setStartBefore(first);
  range.setEndAfter(last);
  selection.removeAllRanges();
  selection.addRange(range);
  return range;
};

const ToolbarDivider = () => <span aria-hidden className="mx-1 h-5 w-px shrink-0 bg-ui-600" />;

interface ToolbarButtonProps {
  label: string;
  shortcut?: string;
  active?: boolean;
  onMouseDown: (event: MouseEvent<HTMLButtonElement>) => void;
  onClick: () => void;
  children: ReactNode;
}

/** Square icon button; `active` marks a format that is on at the caret. */
function ToolbarButton({ label, shortcut, active, onMouseDown, onClick, children }: ToolbarButtonProps) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active === undefined ? undefined : active}
      title={shortcut ? `${label} (${shortcut})` : label}
      onMouseDown={onMouseDown}
      onClick={onClick}
      className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition-colors ${active
        ? 'bg-blue-500/15 text-blue-400'
        : 'text-gray-300 hover:bg-overlay/[0.08] hover:text-gray-50'}`}
    >
      {children}
    </button>
  );
}

interface NumberFieldProps {
  /** Accessible name of the input. */
  label: string;
  /** Visible text before the value. */
  caption?: string;
  icon?: ReactNode;
  title: string;
  value: string;
  placeholder?: string;
  min: number;
  max: number;
  step: number;
  /** Remembers the editor selection before focus leaves it. */
  onSave: () => void;
  /** Applies the typed value. */
  onCommit: (raw: string) => void;
}

/**
 * Number box with a px suffix. Typing waits for Enter or leaving the field;
 * ↑ / ↓ apply each step straight away, so the change can be watched.
 */
function NumberField({ label, caption, icon, title, value, placeholder, min, max, step, onSave, onCommit }: NumberFieldProps) {
  /** What the user is typing; null shows the live value. */
  const [draft, setDraft] = useState<string | null>(null);
  // Guards against committing twice (Enter, then the blur it causes).
  const dirtyRef = useRef(false);

  const commit = (raw: string) => {
    if (!dirtyRef.current) return;
    dirtyRef.current = false;
    setDraft(null);
    onCommit(raw);
  };

  const stepBy = (steps: number, input: HTMLInputElement) => {
    const current = parseFloat(input.value || input.placeholder);
    const base = Number.isFinite(current) ? current : 0;
    const next = Math.min(Math.max(Math.round((base + steps * step) * 10) / 10, min), max);
    dirtyRef.current = true;
    commit(String(next));
    // Applying focuses the editor; hand focus back for the next press.
    input.focus();
  };

  return (
    <label
      title={title}
      className="flex h-7 shrink-0 items-center gap-1.5 rounded-md border border-ui-600 bg-ui-900 pl-2 pr-1.5 text-gray-400 focus-within:border-blue-500 hover:border-ui-500"
    >
      {icon}
      {caption && <span className="whitespace-nowrap text-[11px] text-gray-400">{caption}</span>}
      <input
        type="text"
        inputMode="decimal"
        aria-label={label}
        value={draft ?? value}
        placeholder={placeholder}
        className="w-9 bg-transparent text-right text-xs text-gray-100 outline-none placeholder:text-gray-500"
        onMouseDown={onSave}
        onFocus={(event) => { onSave(); event.currentTarget.select(); }}
        onChange={(event) => {
          setDraft(event.target.value);
          dirtyRef.current = true;
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            commit(event.currentTarget.value);
            event.currentTarget.focus();
          } else if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
            event.preventDefault();
            // Shift+arrow moves 10 steps at once.
            const amount = (event.key === 'ArrowUp' ? 1 : -1) * (event.shiftKey ? 10 : 1);
            stepBy(amount, event.currentTarget);
          }
        }}
        onBlur={(event) => commit(event.currentTarget.value)}
      />
      <span className="text-[11px] text-gray-500">px</span>
    </label>
  );
}

export function InlineTextEditor({
  element,
  pose,
  canvasOffset,
  canvasWidth,
  canvasHeight,
  zoom,
  onCommit,
  onCancel,
}: InlineTextEditorProps) {
  const editorRef = useRef<HTMLDivElement>(null);
  const toolbarRef = useRef<HTMLDivElement>(null);
  const selectionRef = useRef<Range | null>(null);
  const [activeFormats, setActiveFormats] = useState({ bold: false, italic: false, underline: false, superscript: false, subscript: false });
  const [activeList, setActiveList] = useState<'ul' | 'ol' | null>(null);
  /** Bullet / number colour of the list at the caret. */
  const [bulletColor, setBulletColor] = useState('#000000');
  const [textAlign, setTextAlign] = useState<'left' | 'center' | 'right'>(element.textAlign || 'left');
  const [topSpace, setTopSpace] = useState('0');
  /** Line height set on the paragraph at the caret, in px ('' = default). */
  const [lineHeightInput, setLineHeightInput] = useState('');
  /** The line height the paragraph actually has, shown when none is set. */
  const [lineHeightActual, setLineHeightActual] = useState('');
  const [textColor, setTextColor] = useState(colorToHex(element.fill || '#000000'));
  const [fontSizeInput, setFontSizeInput] = useState(formatFontSize(element.fontSize || 14));
  const [toolbarPosition, setToolbarPosition] = useState<{ left: number; top: number } | null>(null);
  // While the Properties panel shows this layer, its Text section is the
  // formatting box (it calls the actions below); without a panel the
  // controls float under the text.
  const panelAttached = useTextEditSession((s) => s.panelAttached);
  const setEditingId = useTextEditSession((s) => s.setEditingId);
  const setSessionFormat = useTextEditSession((s) => s.setFormat);
  const setSessionActions = useTextEditSession((s) => s.setActions);
  // Layout effect: the panel takes over before the first paint, so the
  // floating controls never flash under the text first.
  useLayoutEffect(() => {
    setEditingId(element.id);
    return () => {
      setEditingId(null);
      setSessionFormat(null);
    };
  }, [element.id, setEditingId, setSessionFormat]);

  const saveSelection = () => {
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;
    const range = selection.getRangeAt(0);
    if (editorRef.current && isRangeWithin(range, editorRef.current)) {
      selectionRef.current = range.cloneRange();
    }
  };

  /**
   * Shows the paragraph settings (line height, space above) of the caret's
   * paragraph, and returns them for the Properties panel (line height there
   * is × font size, like the layer's own).
   */
  const readParagraphSettings = (range: Range, editor: HTMLElement) => {
    const block = closestBlock(range.startContainer, editor);
    const host = block || getInlineElement(range.startContainer) || editor;
    const hostStyle = window.getComputedStyle(host);
    const actual = Number.parseFloat(hostStyle.lineHeight);
    const hostSize = Number.parseFloat(hostStyle.fontSize);
    setLineHeightActual(Number.isFinite(actual) ? formatPx(actual) : '');
    const explicit = block?.style.lineHeight || '';
    // Only px values are shown as set; anything else (older content) shows
    // as the default with its real size as the hint.
    setLineHeightInput(/px$/i.test(explicit) ? formatPx(Number.parseFloat(explicit)) : '');
    const top = block ? Number.parseFloat(block.style.marginTop) || 0 : 0;
    setTopSpace(formatPx(top));
    const toRatio = (px: number) => (Number.isFinite(px) && hostSize > 0 ? Math.round((px / hostSize) * 100) / 100 : undefined);
    let lineHeight: number | undefined;
    if (/px$/i.test(explicit)) lineHeight = toRatio(Number.parseFloat(explicit));
    else if (/^\d+(\.\d+)?$/.test(explicit)) lineHeight = Number(explicit);
    return { lineHeight, lineHeightActual: toRatio(actual), topSpace: top };
  };

  const restoreSelection = () => {
    const editor = editorRef.current;
    if (!editor) return false;
    editor.focus();
    const selection = window.getSelection();
    if (!selection) return false;
    selection.removeAllRanges();
    const range = selectionRef.current;
    if (range && isRangeWithin(range, editor)) {
      selection.addRange(range);
    } else {
      const newRange = document.createRange();
      newRange.selectNodeContents(editor);
      newRange.collapse(false);
      selection.addRange(newRange);
    }
    return true;
  };

  const refreshFormats = () => {
    const selection = window.getSelection();
    const editor = editorRef.current;
    const range = selection?.rangeCount ? selection.getRangeAt(0) : null;
    if (!editor || !range || !isRangeWithin(range, editor)) return;
    // Every selected word counts (the caret's spot when nothing is
    // selected): a style shows as on only when all of them have it, and a
    // value shows only when they all share it.
    const runs = range.collapsed ? [] : selectedRuns(range);
    const words = (runs.length ? runs.map((run) => run.node) : [textAtCaret(range)])
      .map((node) => getInlineElement(node) || editor)
      .map((el) => (editor.contains(el) ? el : editor));
    const looks = words.map((el) => window.getComputedStyle(el));
    const underlined = (el: HTMLElement) => {
      for (let node: HTMLElement | null = el; node && editor.contains(node); node = node.parentElement) {
        if (window.getComputedStyle(node).textDecorationLine.includes('underline')) return true;
      }
      return false;
    };
    const shared = <T,>(values: T[]): T | undefined => (new Set(values).size === 1 ? values[0] : undefined);
    const formats = {
      bold: looks.every((look) => look.fontWeight === 'bold' || Number.parseInt(look.fontWeight, 10) >= 600),
      italic: looks.every((look) => look.fontStyle === 'italic' || look.fontStyle === 'oblique'),
      underline: words.every(underlined),
      superscript: isFormatActive(range, editor, ['SUP'], 'verticalAlign', 'super'),
      subscript: isFormatActive(range, editor, ['SUB'], 'verticalAlign', 'sub'),
    };
    setActiveFormats(formats);
    const list = getInlineElement(range.startContainer)?.closest('ul, ol');
    const inList = !!list && editor.contains(list);
    const listKind = inList ? (list.tagName === 'OL' ? 'ol' : 'ul') : null;
    setActiveList(listKind);
    let markerColor = bulletColor;
    if (inList) {
      const listStyle = window.getComputedStyle(list);
      markerColor = colorToHex(listStyle.getPropertyValue(MARKER_COLOR_PROPERTY).trim() || listStyle.color);
      setBulletColor(markerColor);
    }
    const color = shared(looks.map((look) => colorToHex(look.color))) ?? '';
    if (color) setTextColor(color);
    const size = shared(looks.map((look) => Math.round(Number.parseFloat(look.fontSize) * 10) / 10));
    setFontSizeInput(size !== undefined && Number.isFinite(size) ? formatFontSize(size) : '');
    const alignment = looks[0].textAlign;
    const align = alignment === 'center' || alignment === 'right' ? alignment : 'left';
    setTextAlign(align);
    const spacing = shared(looks.map((look) => {
      const px = Number.parseFloat(look.letterSpacing);
      return Number.isFinite(px) ? Math.round(px * 10) / 10 : 0;
    }));
    const paragraph = readParagraphSettings(range, editor);
    setSessionFormat({
      ...formats,
      list: listKind,
      bulletColor: markerColor,
      align,
      color,
      fontSize: size !== undefined && Number.isFinite(size) ? size : undefined,
      fontFamily: shared(looks.map((look) => firstFamily(look.fontFamily))) ?? '',
      letterSpacing: spacing,
      ...paragraph,
    });
  };

  /**
   * Restores the saved selection and returns every paragraph it touches, so
   * paragraph settings apply to all selected lines and not only the first.
   */
  const getSelectedBlocks = (): HTMLElement[] => {
    if (!restoreSelection()) return [];
    const editor = editorRef.current;
    const selection = window.getSelection();
    if (!editor || !selection || selection.rangeCount === 0) return [];
    wrapLooseLines(editor, selection);
    const range = selection.getRangeAt(0);
    const first = closestBlock(range.startContainer, editor);
    return Array.from(editor.querySelectorAll<HTMLElement>(BLOCK_SELECTOR)).filter((block) => {
      if (block.querySelector(BLOCK_SELECTOR) || !range.intersectsNode(block)) return false;
      if (range.collapsed || block === first || !block.contains(range.endContainer)) return true;
      // A selection that ends at the very start of a paragraph (e.g. after a
      // triple-click) does not include that paragraph.
      const before = document.createRange();
      before.setStart(block, 0);
      before.setEnd(range.endContainer, range.endOffset);
      return before.toString() !== '';
    });
  };

  /** Applies a paragraph style to the selected paragraphs and refreshes the toolbar. */
  const applyToParagraphs = (apply: (block: HTMLElement) => void) => {
    getSelectedBlocks().forEach(apply);
    saveSelection();
    refreshFormats();
  };

  useEffect(() => {
    const editor = editorRef.current;
    if (!editor) return;
    editor.focus();
    // Opened by a whole-box control in the Properties panel (superscript,
    // lists …): select all of the text and run it. Otherwise the caret goes
    // to the end.
    const session = useTextEditSession.getState();
    const pending = session.pendingEdit?.id === element.id ? session.pendingEdit : null;
    const range = document.createRange();
    range.selectNodeContents(editor);
    if (!pending) range.collapse(false);
    const selection = window.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    selectionRef.current = range.cloneRange();
    refreshFormats();
    if (pending) {
      session.clearPendingEdit();
      const actions = useTextEditSession.getState().actions;
      if (actions) pending.run(actions);
    }
    // Runs once, when the editor opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Keep the selection and the shown formatting up to date however it changes
  // (a drag that ends outside the text, Shift+arrows, select-all …), so the
  // panel always acts on what is selected.
  useEffect(() => {
    const onSelectionChange = () => {
      const selection = window.getSelection();
      const editor = editorRef.current;
      if (!editor || !selection?.rangeCount || !isRangeWithin(selection.getRangeAt(0), editor)) return;
      saveSelection();
      refreshFormats();
    };
    document.addEventListener('selectionchange', onSelectionChange);
    return () => document.removeEventListener('selectionchange', onSelectionChange);
  });

  useLayoutEffect(() => {
    if (panelAttached) return;
    const updateToolbarPosition = () => {
      const editorBounds = editorRef.current?.getBoundingClientRect();
      const toolbarBounds = toolbarRef.current?.getBoundingClientRect();
      if (!editorBounds || !toolbarBounds) return;
      const left = Math.max(8, Math.min(editorBounds.left, window.innerWidth - toolbarBounds.width - 8));
      let top = editorBounds.bottom + 6;
      if (top + toolbarBounds.height > window.innerHeight - 8) {
        top = Math.max(8, editorBounds.top - toolbarBounds.height - 6);
      }
      setToolbarPosition({ left, top });
    };

    updateToolbarPosition();
    window.addEventListener('resize', updateToolbarPosition);
    window.addEventListener('scroll', updateToolbarPosition, true);
    const observer = typeof ResizeObserver === 'undefined'
      ? null
      : new ResizeObserver(updateToolbarPosition);
    if (editorRef.current) observer?.observe(editorRef.current);
    return () => {
      window.removeEventListener('resize', updateToolbarPosition);
      window.removeEventListener('scroll', updateToolbarPosition, true);
      observer?.disconnect();
    };
    // Re-anchor the toolbar whenever the canvas moves (scroll) or is zoomed.
  }, [canvasOffset.left, canvasOffset.top, zoom, panelAttached]);

  const toggleInlineTag = (
    tagName: string,
    activeTags: string[],
    property: 'fontWeight' | 'fontStyle' | 'textDecoration' | 'verticalAlign',
    normalStyle: Partial<CSSStyleDeclaration>,
    verticalAlign: 'super' | 'sub' = 'super',
  ) => {
    if (!restoreSelection()) return;
    const editor = editorRef.current;
    const selection = window.getSelection();
    if (!editor || !selection || selection.rangeCount === 0) return;
    let range = selection.getRangeAt(0);
    const active = isFormatActive(range, editor, activeTags, property, verticalAlign);
    if (property === 'verticalAlign' && !range.collapsed) {
      if (active) {
        // Turning sup/sub off: take the text out of the tag itself.
        const lifted = liftOutOfTag(range, editor, activeTags);
        if (lifted) {
          selectNodes(selection, lifted.first, lifted.last);
          saveSelection();
          refreshFormats();
          return;
        }
      } else {
        // Superscript and subscript replace each other instead of nesting.
        const lifted = liftOutOfTag(range, editor, verticalAlign === 'sub' ? ['SUP'] : ['SUB']);
        if (lifted) range = selectNodes(selection, lifted.first, lifted.last);
      }
    }
    if (range.collapsed) {
      const wrapper = document.createElement(active ? 'span' : tagName);
      if (active) Object.assign(wrapper.style, normalStyle);
      range.insertNode(wrapper);
      range.setStart(wrapper, 0);
      range.collapse(true);
      selection.removeAllRanges();
      selection.addRange(range);
    } else {
      const fragment = range.extractContents();
      let firstNode: Node;
      let lastNode: Node;
      if (active) {
        unwrapTags(fragment, activeTags);
        const wrapper = document.createElement('span');
        if (normalStyle) Object.assign(wrapper.style, normalStyle);
        wrapper.appendChild(fragment);
        firstNode = wrapper;
        lastNode = wrapper;
        range.insertNode(wrapper);
      } else {
        const wrapper = document.createElement(tagName);
        wrapper.appendChild(fragment);
        firstNode = wrapper;
        lastNode = wrapper;
        range.insertNode(wrapper);
      }
      const selectedRange = document.createRange();
      // Select inside the new wrapper so the toolbar shows it as active.
      if (firstNode === lastNode) selectedRange.selectNodeContents(firstNode);
      else {
        selectedRange.setStartBefore(firstNode);
        selectedRange.setEndAfter(lastNode);
      }
      selection.removeAllRanges();
      selection.addRange(selectedRange);
    }
    saveSelection();
    refreshFormats();
  };

  /**
   * Styles the selected words. Each selected piece of text is styled where it
   * is (a span it alone fills is reused, otherwise it gets its own span), so
   * links, lists and paragraphs keep their markup and restyling the same
   * words never nests spans. With only a caret, the style applies to what is
   * typed next.
   */
  const applyInlineStyle = (style: Partial<CSSStyleDeclaration>) => {
    if (!restoreSelection()) return;
    const editor = editorRef.current;
    const selection = window.getSelection();
    if (!editor || !selection || selection.rangeCount === 0) return;
    const range = selection.getRangeAt(0);
    if (range.collapsed) {
      const wrapper = document.createElement('span');
      Object.assign(wrapper.style, style);
      range.insertNode(wrapper);
      range.setStart(wrapper, 0);
      range.collapse(true);
      selection.removeAllRanges();
      selection.addRange(range);
      saveSelection();
      return;
    }
    const runs = selectedRuns(range);
    if (runs.length === 0) return;
    const styled = runs.map(({ node, start, end }) => {
      const parent = node.parentElement;
      if (start === 0 && end === node.length && parent && parent !== editor && parent.tagName === 'SPAN' && parent.childNodes.length === 1) {
        Object.assign(parent.style, style);
        return node;
      }
      if (end < node.length) node.splitText(end);
      const piece = start > 0 ? node.splitText(start) : node;
      const span = document.createElement('span');
      Object.assign(span.style, style);
      piece.replaceWith(span);
      span.appendChild(piece);
      return piece;
    });
    const last = styled[styled.length - 1];
    const next = document.createRange();
    next.setStart(styled[0], 0);
    next.setEnd(last, last.length);
    selection.removeAllRanges();
    selection.addRange(next);
    saveSelection();
  };

  const applyFontSize = (size: number) => {
    applyInlineStyle({ fontSize: `${size}px` });
  };

  /** Applies a typed font size to the saved selection. */
  const commitFontSize = (raw: string) => {
    const size = parseFloat(raw);
    if (!Number.isFinite(size) || size <= 0) return;
    const clamped = Math.min(Math.max(size, MIN_FONT_SIZE), MAX_FONT_SIZE);
    setFontSizeInput(formatFontSize(clamped));
    applyFontSize(clamped);
  };

  /** Any line height in px; an empty field goes back to the text's default. */
  const commitLineHeight = (raw: string) => {
    if (!raw.trim()) {
      applyToParagraphs((block) => { block.style.lineHeight = ''; });
      return;
    }
    const value = parseFloat(raw);
    if (!Number.isFinite(value) || value <= 0) return;
    const clamped = formatPx(Math.min(Math.max(value, MIN_LINE_HEIGHT), MAX_LINE_HEIGHT));
    applyToParagraphs((block) => { block.style.lineHeight = `${clamped}px`; });
  };

  const commitTopSpace = (raw: string) => {
    const value = raw.trim() ? parseFloat(raw) : 0;
    if (!Number.isFinite(value)) return;
    const clamped = formatPx(Math.min(Math.max(value, 0), MAX_TOP_SPACE));
    applyToParagraphs((block) => { block.style.marginTop = Number(clamped) ? `${clamped}px` : ''; });
  };

  /** Sets the bullet / number colour of every list the selection touches. */
  const applyBulletColor = (color: string) => {
    setBulletColor(color);
    if (!restoreSelection()) return;
    const editor = editorRef.current;
    const selection = window.getSelection();
    if (!editor || !selection || selection.rangeCount === 0) return;
    const range = selection.getRangeAt(0);
    const lists = new Set<HTMLElement>();
    const addListOf = (node: Node) => {
      const list = getInlineElement(node)?.closest('ul, ol') as HTMLElement | null;
      if (list && editor.contains(list)) lists.add(list);
    };
    addListOf(range.startContainer);
    addListOf(range.endContainer);
    editor.querySelectorAll<HTMLElement>('ul, ol').forEach((list) => {
      if (range.intersectsNode(list)) lists.add(list);
    });
    lists.forEach((list) => {
      list.style.setProperty(MARKER_COLOR_PROPERTY, color);
      // Items coloured before keep no colour of their own.
      list.querySelectorAll<HTMLElement>('li').forEach((item) => item.style.removeProperty(MARKER_COLOR_PROPERTY));
    });
    saveSelection();
  };

  /** Turns the selected paragraphs into a bulleted / numbered list, or back. */
  const toggleList = (kind: 'ul' | 'ol') => {
    if (!restoreSelection()) return;
    document.execCommand(kind === 'ul' ? 'insertUnorderedList' : 'insertOrderedList');
    saveSelection();
    refreshFormats();
  };

  const applyAlignment = (alignment: 'left' | 'center' | 'right') => {
    setTextAlign(alignment);
    applyToParagraphs((block) => { block.style.textAlign = alignment; });
  };

  const insertLink = () => {
    if (!restoreSelection()) return;
    const url = window.prompt('Enter a link URL');
    if (url === null || !url.trim()) return;
    if (!isSafeLink(url)) {
      window.alert('Use an http(s), mailto, tel, or relative link.');
      return;
    }
    if (!restoreSelection()) return;
    const selection = window.getSelection();
    if (!selection || selection.rangeCount === 0) return;
    const range = selection.getRangeAt(0);
    const anchor = document.createElement('a');
    anchor.href = url.trim();
    anchor.rel = 'noopener noreferrer';
    anchor.style.textDecoration = 'underline';
    if (range.collapsed) {
      anchor.textContent = url.trim();
      range.insertNode(anchor);
      range.setStartAfter(anchor);
      range.collapse(true);
      selection.removeAllRanges();
      selection.addRange(range);
    } else {
      anchor.appendChild(range.extractContents());
      range.insertNode(anchor);
      const selectedRange = document.createRange();
      selectedRange.selectNodeContents(anchor);
      selection.removeAllRanges();
      selection.addRange(selectedRange);
    }
    saveSelection();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    event.stopPropagation();
    if (event.key === 'Escape') {
      // Esc finishes editing and keeps the text, like clicking outside
      // (Ctrl+Z undoes it).
      event.preventDefault();
      commit();
    } else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      const editor = editorRef.current;
      if (editor) onCommit(sanitizeRichText(editor.innerHTML), editor.innerText);
    }
  };

  const handleToolbarMouseDown = (event: MouseEvent<HTMLButtonElement>) => {
    saveSelection();
    event.preventDefault();
  };

  const commit = () => {
    const editor = editorRef.current;
    if (!editor) return;
    onCommit(sanitizeRichText(editor.innerHTML), editor.innerText);
  };

  // While focus is in the Properties panel the text loses its native
  // selection highlight; a CSS highlight keeps the selected words marked.
  const showSelectionHighlight = () => {
    const range = selectionRef.current;
    if (!range || range.collapsed || typeof Highlight === 'undefined' || !('highlights' in CSS)) return;
    CSS.highlights.set(SELECTION_HIGHLIGHT, new Highlight(range));
  };
  const hideSelectionHighlight = () => {
    if (typeof CSS !== 'undefined' && 'highlights' in CSS) CSS.highlights.delete(SELECTION_HIGHLIGHT);
  };
  useEffect(() => () => {
    if (typeof CSS !== 'undefined' && 'highlights' in CSS) CSS.highlights.delete(SELECTION_HIGHLIGHT);
  }, []);

  /**
   * Runs a change from a Properties panel field. Applying it puts focus in the
   * text (to restore the selection); a field being typed in gets focus back,
   * so the next key goes into the field and not into the text.
   */
  const fromPanelField = (apply: () => void) => {
    const active = document.activeElement;
    const field = active instanceof HTMLInputElement && !editorRef.current?.contains(active) ? active : null;
    let caret: [number | null, number | null] | null = null;
    try { caret = field ? [field.selectionStart, field.selectionEnd] : null; } catch { caret = null; }
    apply();
    saveSelection();
    refreshFormats();
    if (field?.isConnected) {
      field.focus({ preventScroll: true });
      try {
        if (caret && caret[0] !== null) field.setSelectionRange(caret[0], caret[1]);
      } catch { /* number inputs have no caret position */ }
    }
  };

  // The Properties panel's Text section calls these while it is the
  // formatting box. Kept in a ref (refreshed after every render) behind
  // stable wrappers, so the panel never calls a stale copy.
  const actionsRef = useRef<TextEditActions | null>(null);
  useLayoutEffect(() => {
    actionsRef.current = {
      toggleBold: () => toggleInlineTag('strong', ['B', 'STRONG'], 'fontWeight', { fontWeight: 'normal' }),
      toggleItalic: () => toggleInlineTag('em', ['I', 'EM'], 'fontStyle', { fontStyle: 'normal' }),
      toggleUnderline: () => toggleInlineTag('u', ['U'], 'textDecoration', { textDecoration: 'none' }),
      toggleSuperscript: () => toggleInlineTag('sup', ['SUP'], 'verticalAlign', { verticalAlign: 'baseline', fontSize: 'inherit' }, 'super'),
      toggleSubscript: () => toggleInlineTag('sub', ['SUB'], 'verticalAlign', { verticalAlign: 'baseline', fontSize: 'inherit' }, 'sub'),
      insertLink,
      toggleList,
      setAlign: applyAlignment,
      setFontSize: (px) => fromPanelField(() => {
        if (Number.isFinite(px) && px > 0) applyFontSize(Math.min(Math.max(px, MIN_FONT_SIZE), MAX_FONT_SIZE));
      }),
      setFontFamily: (family) => fromPanelField(() => applyInlineStyle({ fontFamily: family })),
      setColor: (hex) => fromPanelField(() => applyInlineStyle({ color: hex })),
      setLetterSpacing: (px) => fromPanelField(() => {
        if (Number.isFinite(px)) applyInlineStyle({ letterSpacing: `${Math.min(Math.max(px, -50), 200)}px` });
      }),
      setLineHeight: (ratio) => fromPanelField(() => {
        const value = ratio === undefined || !Number.isFinite(ratio) || ratio <= 0
          ? ''
          : String(Math.round(Math.min(Math.max(ratio, 0.1), 10) * 100) / 100);
        applyToParagraphs((block) => { block.style.lineHeight = value; });
      }),
      setTopSpace: (px) => fromPanelField(() => commitTopSpace(String(px))),
      setBulletColor: (hex) => fromPanelField(() => applyBulletColor(hex)),
      commit,
      cancel: onCancel,
    };
  });
  useLayoutEffect(() => {
    const stable = Object.fromEntries(TEXT_EDIT_ACTION_KEYS.map((key) => [
      key,
      (...args: unknown[]) => (actionsRef.current?.[key] as ((...a: unknown[]) => void) | undefined)?.(...args),
    ])) as unknown as TextEditActions;
    setSessionActions(stable);
    return () => setSessionActions(null);
  }, [setSessionActions]);

  const initialHtml = element.richText || escapeHtml(element.text || '');
  const safeInitialHtml = useMemo(() => ({ __html: sanitizeRichText(initialHtml) }), [initialHtml]);
  // Keep the editor in banner coordinates (its fixed host applies the canvas
  // zoom) and exactly on the text as drawn: same top-left, same pivot, same
  // rotation and scale. Never clamped into the banner: a text hanging past
  // its edge is edited where it is, not beside it.
  const base = getElementTransformOffset(element);
  const box = pose ?? {
    x: element.x,
    y: element.y,
    offsetX: base.offsetX,
    offsetY: base.offsetY,
    rotation: element.rotation || 0,
    scaleX: element.scaleX || 1,
    scaleY: element.scaleY || 1,
  };
  const editorScreenLeft = box.x - box.offsetX;
  const editorScreenTop = box.y - box.offsetY;

  const toolbar = (
      <div
        ref={toolbarRef}
        role="toolbar"
        aria-label="Rich text formatting toolbar"
        data-text-toolbar
        className="fixed z-[10000] flex w-max max-w-[calc(100vw-16px)] flex-col rounded-xl border border-ui-600 bg-ui-850 text-xs text-gray-300 shadow-2xl"
        style={{ left: toolbarPosition?.left ?? 8, top: toolbarPosition?.top ?? 8, fontFamily: 'Inter, Arial, sans-serif' }}
      >
        {/* Row 1: character formatting */}
        <div className="flex flex-wrap items-center gap-1 px-2 pt-2 pb-1.5">
          <NumberField
            label="Font size"
            title="Font size (px) — type any value, or use ↑ / ↓"
            icon={<Type size={13} />}
            value={fontSizeInput}
            min={MIN_FONT_SIZE}
            max={MAX_FONT_SIZE}
            step={0.5}
            onSave={saveSelection}
            onCommit={commitFontSize}
          />
          <ToolbarDivider />
          <ToolbarButton label="Bold" shortcut="Ctrl+B" active={activeFormats.bold} onMouseDown={handleToolbarMouseDown} onClick={() => toggleInlineTag('strong', ['B', 'STRONG'], 'fontWeight', { fontWeight: 'normal' })}>
            <Bold size={15} strokeWidth={2.5} />
          </ToolbarButton>
          <ToolbarButton label="Italic" shortcut="Ctrl+I" active={activeFormats.italic} onMouseDown={handleToolbarMouseDown} onClick={() => toggleInlineTag('em', ['I', 'EM'], 'fontStyle', { fontStyle: 'normal' })}>
            <Italic size={15} />
          </ToolbarButton>
          <ToolbarButton label="Underline" shortcut="Ctrl+U" active={activeFormats.underline} onMouseDown={handleToolbarMouseDown} onClick={() => toggleInlineTag('u', ['U'], 'textDecoration', { textDecoration: 'none' })}>
            <Underline size={15} />
          </ToolbarButton>
          <ToolbarDivider />
          <ToolbarButton label="Superscript" active={activeFormats.superscript} onMouseDown={handleToolbarMouseDown} onClick={() => toggleInlineTag('sup', ['SUP'], 'verticalAlign', { verticalAlign: 'baseline', fontSize: 'inherit' }, 'super')}>
            <Superscript size={15} />
          </ToolbarButton>
          <ToolbarButton label="Subscript" active={activeFormats.subscript} onMouseDown={handleToolbarMouseDown} onClick={() => toggleInlineTag('sub', ['SUB'], 'verticalAlign', { verticalAlign: 'baseline', fontSize: 'inherit' }, 'sub')}>
            <Subscript size={15} />
          </ToolbarButton>
          <ToolbarDivider />
          <ToolbarButton label="Insert link" onMouseDown={handleToolbarMouseDown} onClick={insertLink}>
            <Link2 size={15} />
          </ToolbarButton>
          <label
            title="Text color"
            className="relative inline-flex h-7 w-7 cursor-pointer flex-col items-center justify-center rounded-md text-gray-300 hover:bg-overlay/[0.08] hover:text-gray-50"
            onMouseDown={saveSelection}
          >
            <Baseline size={15} />
            <span className="mt-[-2px] h-[3px] w-4 rounded-full border border-overlay/20" style={{ background: textColor }} />
            <input
              type="color"
              aria-label="Text color"
              value={textColor}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
              onChange={(event) => {
                setTextColor(event.target.value);
                applyInlineStyle({ color: event.target.value });
              }}
            />
          </label>
        </div>

        {/* Row 2: paragraph settings */}
        <div className="flex flex-wrap items-center gap-1 border-t border-ui-700 px-2 py-1.5">
          <ToolbarButton label="Align left" active={textAlign === 'left'} onMouseDown={handleToolbarMouseDown} onClick={() => applyAlignment('left')}>
            <AlignLeft size={15} />
          </ToolbarButton>
          <ToolbarButton label="Align center" active={textAlign === 'center'} onMouseDown={handleToolbarMouseDown} onClick={() => applyAlignment('center')}>
            <AlignCenter size={15} />
          </ToolbarButton>
          <ToolbarButton label="Align right" active={textAlign === 'right'} onMouseDown={handleToolbarMouseDown} onClick={() => applyAlignment('right')}>
            <AlignRight size={15} />
          </ToolbarButton>
          <ToolbarDivider />
          <ToolbarButton label="Bulleted list" active={activeList === 'ul'} onMouseDown={handleToolbarMouseDown} onClick={() => toggleList('ul')}>
            <List size={15} />
          </ToolbarButton>
          <ToolbarButton label="Numbered list" active={activeList === 'ol'} onMouseDown={handleToolbarMouseDown} onClick={() => toggleList('ol')}>
            <ListOrdered size={15} />
          </ToolbarButton>
          <label
            title={activeList ? 'Bullet colour' : 'Bullet colour (put the cursor in a list first)'}
            data-bullet-color
            className={`relative inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md transition-colors ${activeList
              ? 'cursor-pointer text-gray-300 hover:bg-overlay/[0.08] hover:text-gray-50'
              : 'cursor-not-allowed opacity-40'}`}
            onMouseDown={saveSelection}
          >
            <span
              aria-hidden
              className="block h-3 w-3 rounded-full shadow-[0_0_0_1.5px_rgb(var(--ui-850)),0_0_0_2.5px_rgb(var(--ui-500))]"
              style={{ background: bulletColor }}
            />
            <input
              type="color"
              aria-label="Bullet colour"
              value={bulletColor}
              disabled={!activeList}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
              onChange={(event) => applyBulletColor(event.target.value)}
            />
          </label>
          <ToolbarDivider />
          <NumberField
            label="Line height"
            caption="Line height"
            title="Line height (px) for the selected paragraphs — type any value. Clear it to go back to the default."
            value={lineHeightInput}
            placeholder={lineHeightActual || 'Auto'}
            min={MIN_LINE_HEIGHT}
            max={MAX_LINE_HEIGHT}
            step={1}
            onSave={saveSelection}
            onCommit={commitLineHeight}
          />
          <NumberField
            label="Space above paragraph"
            caption="Space above"
            title="Space above the selected paragraphs (px)"
            value={topSpace}
            min={0}
            max={MAX_TOP_SPACE}
            step={1}
            onSave={saveSelection}
            onCommit={commitTopSpace}
          />
        </div>

        {/* Footer */}
        <div className="border-t border-ui-700 px-3 py-1.5 text-[11px] text-gray-500">
          Click outside the text or press Esc to finish
        </div>
      </div>
  );

  return createPortal(
    <>
      {/* Dims the rest of the editor; clicking it saves the text (the
          Properties panel sits above it, so its Text controls stay usable). */}
      <div
        data-text-edit-backdrop
        style={{
          position: 'fixed',
          inset: 0,
          zIndex: 9999,
          background: 'rgba(0, 0, 0, 0.3)',
        }}
        onMouseDown={(event) => event.preventDefault()}
        onClick={commit}
      />
      {/* With the Properties panel open, its Text section is the formatting box. */}
      {!panelAttached && toolbar}
      <div
        style={{
          position: 'fixed',
          left: canvasOffset.left,
          top: canvasOffset.top,
          width: canvasWidth,
          height: canvasHeight,
          transform: `scale(${zoom})`,
          transformOrigin: 'top left',
          zIndex: 10001,
          // The host only scales the editor into canvas coordinates. It must not
          // swallow clicks meant for the formatting toolbar or the backdrop.
          pointerEvents: 'none',
        }}
      >
        <div
          ref={editorRef}
          contentEditable
          suppressContentEditableWarning
          role="textbox"
          aria-label="Edit rich text"
          aria-multiline="true"
          data-rich-text
          onInput={saveSelection}
          onFocus={hideSelectionHighlight}
          onBlur={showSelectionHighlight}
          onMouseUp={() => { saveSelection(); refreshFormats(); }}
          onKeyUp={() => { saveSelection(); refreshFormats(); }}
          onKeyDown={handleKeyDown}
          onPaste={(event) => {
            event.preventDefault();
            const text = event.clipboardData.getData('text/plain');
            document.execCommand('insertText', false, text);
          }}
          dangerouslySetInnerHTML={safeInitialHtml}
          style={{
            position: 'absolute',
            left: editorScreenLeft,
            top: editorScreenTop,
            width: element.width || 300,
            height: element.height || 60,
            transform: `rotate(${box.rotation}deg) scale(${box.scaleX}, ${box.scaleY})`,
            transformOrigin: `${box.offsetX}px ${box.offsetY}px`,
            boxSizing: 'border-box',
            // Transparent, no padding or border: the text sits exactly where
            // it is drawn on the canvas. The outline marks the box without
            // taking space; the scrollbar is hidden.
            overflow: 'auto',
            scrollbarWidth: 'none',
            padding: 0,
            border: 0,
            borderRadius: 2,
            outline: '1.5px solid #3b82f6',
            outlineOffset: 2,
            background: 'transparent',
            color: element.fill || '#000000',
            letterSpacing: `${element.letterSpacing || 0}px`,
            textDecoration: element.textDecoration || 'none',
            textShadow: getTextShadowCss(element) || undefined,
            fontSize: element.fontSize || 14,
            fontFamily: element.fontFamily || 'Arial, sans-serif',
            fontWeight: element.fontWeight || 'normal',
            fontStyle: element.fontStyle || 'normal',
            lineHeight: element.lineHeight || 1.2,
            textAlign: element.textAlign || 'left',
            whiteSpace: 'pre-wrap',
            overflowWrap: 'break-word',
            cursor: 'text',
            pointerEvents: 'auto',
          }}
        />
      </div>
    </>,
    document.body,
  );
}
