import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
    Bold, Italic, Underline, Superscript, Subscript, Heading2, Pilcrow, List, Link as LinkIcon, Unlink,
    RemoveFormatting, Undo2, Redo2, CodeXml, Palette, Check, X,
} from 'lucide-react';
import { normalizeLinkUrl, plainTextToIsiHtml, sanitizeIsiHtml } from '../../utils/isiHtml';

/**
 * WYSIWYG editor for ISI copy. Users see formatted text (headings, bullets,
 * bold, links) instead of raw HTML tags; the value stays the same HTML string
 * the ISI tray and the HTML5 export already use. An "HTML" toggle keeps the
 * raw source available for anyone who needs to fine-tune markup or classes.
 */

interface IsiRichTextEditorProps {
    value: string;
    onChange: (html: string) => void;
    /** Minimum height of the editing area in px. */
    minHeight?: number;
    /** Maximum height of the editing area in px before it scrolls. */
    maxHeight?: number;
    autoFocus?: boolean;
    /** Called on Escape (when no link box is open), e.g. to close a dialog. */
    onEscape?: () => void;
}

interface ActiveFormats {
    bold: boolean;
    italic: boolean;
    underline: boolean;
    superscript: boolean;
    subscript: boolean;
    heading: boolean;
    list: boolean;
    link: boolean;
    /** Line height set on the paragraph at the caret ('' = ISI default). */
    lineHeight: string;
}

const NO_FORMATS: ActiveFormats = {
    bold: false, italic: false, underline: false, superscript: false, subscript: false,
    heading: false, list: false, link: false, lineHeight: '',
};

/** Per-paragraph line heights (× font size); '' falls back to the ISI setting. */
const LINE_HEIGHTS = ['1', '1.15', '1.25', '1.4', '1.5', '1.75', '2'];
const BLOCK_SELECTOR = 'p, h1, h2, h3, h4, li';

// Tailwind's preflight strips list bullets and heading sizes, so the editing
// surface gets its own look, close to the exported ISI (.isi rules).
const EDITOR_CSS = `
.isi-rte { font-family: Arial, Helvetica, sans-serif; font-size: 13px; line-height: 1.45; color: #111827; outline: none; word-break: break-word; }
.isi-rte h2 { font-size: 14px; font-weight: 700; color: #006937; margin: 0 0 6px; }
.isi-rte p { margin: 0 0 6px; }
.isi-rte ul, .isi-rte ol { margin: 0 0 6px; padding-left: 20px; list-style: disc; }
.isi-rte li { margin-bottom: 4px; }
.isi-rte a { color: #1d4ed8; text-decoration: underline; cursor: text; }
.isi-rte strong, .isi-rte b { font-weight: 700; }
.isi-rte:empty::before { content: attr(data-placeholder); color: #9ca3af; pointer-events: none; }
`;

const isUndoRedoKey = (e: React.KeyboardEvent) =>
    (e.ctrlKey || e.metaKey) && ['z', 'y'].includes(e.key.toLowerCase());

const ToolButton: React.FC<{
    title: string;
    active?: boolean;
    disabled?: boolean;
    onClick: () => void;
    children: React.ReactNode;
}> = ({ title, active, disabled, onClick, children }) => (
    <button
        type="button"
        title={title}
        aria-label={title}
        aria-pressed={active}
        disabled={disabled}
        // mousedown would move focus out of the editor and lose the selection.
        onMouseDown={(e) => e.preventDefault()}
        onClick={onClick}
        className={`p-1 rounded transition-colors disabled:opacity-30 disabled:cursor-not-allowed ${
            active ? 'bg-red-500/20 text-red-300' : 'text-gray-400 hover:bg-[#26262f] hover:text-gray-100'
        }`}
    >
        {children}
    </button>
);

const Divider = () => <span className="w-px h-4 bg-[#2a2a35] mx-0.5" aria-hidden />;

export const IsiRichTextEditor: React.FC<IsiRichTextEditorProps> = ({
    value,
    onChange,
    minHeight = 200,
    maxHeight = 480,
    autoFocus = false,
    onEscape,
}) => {
    const editorRef = useRef<HTMLDivElement | null>(null);
    const lastEmitted = useRef(value);
    const savedRange = useRef<Range | null>(null);
    const linkInputRef = useRef<HTMLInputElement>(null);
    const [mode, setMode] = useState<'visual' | 'html'>('visual');
    const [formats, setFormats] = useState<ActiveFormats>(NO_FORMATS);
    const [linkOpen, setLinkOpen] = useState(false);
    const [linkUrl, setLinkUrl] = useState('');
    const [color, setColor] = useState('#0000ff');

    // Mount the stored HTML whenever the editing surface is (re)created,
    // e.g. on first render or when switching back from the HTML view.
    const setEditorNode = useCallback((node: HTMLDivElement | null) => {
        editorRef.current = node;
        if (node) {
            node.innerHTML = lastEmitted.current;
        }
    }, []);

    // Outside changes (undo, switching layers, edits in the other ISI editor)
    // replace the content; our own edits are skipped so the caret never jumps.
    useLayoutEffect(() => {
        if (value === lastEmitted.current) return;
        lastEmitted.current = value;
        if (editorRef.current && editorRef.current.innerHTML !== value) {
            editorRef.current.innerHTML = value;
        }
    }, [value]);

    useEffect(() => {
        if (!autoFocus || mode !== 'visual') return;
        const editor = editorRef.current;
        if (!editor) return;
        editor.focus();
        const range = document.createRange();
        range.selectNodeContents(editor);
        range.collapse(false);
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
    }, [autoFocus, mode]);

    const emit = useCallback(() => {
        const editor = editorRef.current;
        if (!editor) return;
        // A cleared editor leaves "<br>" or "<p><br></p>" behind; store it as empty.
        const html = editor.textContent?.trim() === '' && !editor.querySelector('li') ? '' : editor.innerHTML;
        if (html === '' && editor.innerHTML !== '') editor.innerHTML = '';
        // Commands fire their own input event too; report each change once.
        if (html === lastEmitted.current) return;
        lastEmitted.current = html;
        onChange(html);
    }, [onChange]);

    const selectionInEditor = (): Range | null => {
        const editor = editorRef.current;
        const selection = window.getSelection();
        if (!editor || !selection || selection.rangeCount === 0) return null;
        const range = selection.getRangeAt(0);
        return editor.contains(range.commonAncestorContainer) ? range : null;
    };

    const closestInEditor = (node: Node | null, selector: string): HTMLElement | null => {
        const editor = editorRef.current;
        const el = node instanceof HTMLElement ? node : node?.parentElement ?? null;
        const found = el?.closest(selector) as HTMLElement | null;
        return found && editor?.contains(found) && found !== editor ? found : null;
    };

    // Track the selection: toolbar state, and a copy of the range so the link
    // box and colour picker (which take focus) can act on it afterwards.
    useEffect(() => {
        if (mode !== 'visual') return;
        const onSelectionChange = () => {
            const range = selectionInEditor();
            if (!range) return;
            savedRange.current = range.cloneRange();
            const block = String(document.queryCommandValue('formatBlock') || '').toLowerCase();
            setFormats({
                bold: document.queryCommandState('bold'),
                italic: document.queryCommandState('italic'),
                underline: document.queryCommandState('underline'),
                superscript: document.queryCommandState('superscript'),
                subscript: document.queryCommandState('subscript'),
                heading: /^h[1-6]$/.test(block),
                list: document.queryCommandState('insertUnorderedList'),
                link: Boolean(closestInEditor(range.startContainer, 'a')),
                lineHeight: closestInEditor(range.startContainer, BLOCK_SELECTOR)?.style.lineHeight || '',
            });
        };
        document.addEventListener('selectionchange', onSelectionChange);
        return () => document.removeEventListener('selectionchange', onSelectionChange);
    }, [mode]);

    const restoreSelection = () => {
        const editor = editorRef.current;
        if (!editor) return;
        editor.focus();
        const range = savedRange.current;
        if (range && editor.contains(range.commonAncestorContainer)) {
            const selection = window.getSelection();
            selection?.removeAllRanges();
            selection?.addRange(range);
        }
    };

    const exec = (command: string, arg?: string) => {
        restoreSelection();
        // New lines start a <p> (not a <div>), matching the ISI export styles.
        document.execCommand('defaultParagraphSeparator', false, 'p');
        document.execCommand('styleWithCSS', false, 'false');
        document.execCommand(command, false, arg);
        emit();
    };

    /** The innermost paragraphs / headings / list items the selection touches. */
    const selectedBlocks = (range: Range): HTMLElement[] => {
        const editor = editorRef.current;
        if (!editor) return [];
        return Array.from(editor.querySelectorAll<HTMLElement>(BLOCK_SELECTOR)).filter(
            (block) => range.intersectsNode(block) && !block.querySelector(BLOCK_SELECTOR),
        );
    };

    const applyLineHeight = (lineHeight: string) => {
        restoreSelection();
        let range = selectionInEditor();
        if (!range) return;
        let blocks = selectedBlocks(range);
        if (blocks.length === 0) {
            // Loose text straight inside the editor: make it a paragraph first.
            document.execCommand('defaultParagraphSeparator', false, 'p');
            document.execCommand('formatBlock', false, 'p');
            range = selectionInEditor();
            blocks = range ? selectedBlocks(range) : [];
        }
        blocks.forEach((block) => {
            if (lineHeight) {
                block.style.lineHeight = lineHeight;
            } else {
                block.style.removeProperty('line-height');
                if (!block.getAttribute('style')) block.removeAttribute('style');
            }
        });
        setFormats((prev) => ({ ...prev, lineHeight }));
        emit();
    };

    const toggleHeading = () => exec('formatBlock', formats.heading ? 'p' : 'h2');

    const applyColor = (next: string) => {
        setColor(next);
        restoreSelection();
        // styleWithCSS makes the browser write <span style="color"> rather than <font>.
        document.execCommand('styleWithCSS', false, 'true');
        document.execCommand('foreColor', false, next);
        document.execCommand('styleWithCSS', false, 'false');
        emit();
    };

    const openLinkBox = () => {
        const range = savedRange.current;
        const anchor = range ? closestInEditor(range.startContainer, 'a') : null;
        setLinkUrl(anchor?.getAttribute('href') || '');
        setLinkOpen(true);
        requestAnimationFrame(() => linkInputRef.current?.select());
    };

    const applyLink = () => {
        const href = normalizeLinkUrl(linkUrl);
        if (!href) {
            linkInputRef.current?.focus();
            return;
        }
        restoreSelection();
        const range = selectionInEditor();
        const anchor = range ? closestInEditor(range.startContainer, 'a') : null;
        if (anchor && range?.collapsed) {
            // Caret inside an existing link: just change where it points.
            anchor.setAttribute('href', href);
        } else if (range && !range.collapsed) {
            document.execCommand('createLink', false, href);
        } else {
            const safe = href.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
            document.execCommand('insertHTML', false, `<a href="${safe}">${safe}</a>`);
        }
        setLinkOpen(false);
        emit();
    };

    const removeLink = () => {
        restoreSelection();
        const range = selectionInEditor();
        const anchor = range ? closestInEditor(range.startContainer, 'a') : null;
        if (anchor && range?.collapsed) {
            // Select the whole link so unlink removes all of it.
            const whole = document.createRange();
            whole.selectNodeContents(anchor);
            const selection = window.getSelection();
            selection?.removeAllRanges();
            selection?.addRange(whole);
        }
        document.execCommand('unlink');
        setLinkOpen(false);
        emit();
    };

    const insertClipboard = (data: DataTransfer) => {
        const html = data.getData('text/html');
        const text = data.getData('text/plain');
        document.execCommand('defaultParagraphSeparator', false, 'p');
        if (html) {
            const clean = sanitizeIsiHtml(html);
            if (clean) document.execCommand('insertHTML', false, clean);
        } else if (text.includes('\n')) {
            document.execCommand('insertHTML', false, plainTextToIsiHtml(text));
        } else if (text) {
            document.execCommand('insertText', false, text);
        }
        emit();
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
        // Let the browser undo typing here instead of the app-wide undo.
        if (isUndoRedoKey(e)) {
            e.stopPropagation();
            return;
        }
        const mod = e.ctrlKey || e.metaKey;
        if (mod && e.key.toLowerCase() === 'k') {
            e.preventDefault();
            openLinkBox();
        } else if (e.key === 'Escape' && onEscape) {
            e.preventDefault();
            onEscape();
        }
    };

    const visual = mode === 'visual';

    return (
        <div className="rounded-lg border border-[#2a2a35] bg-[#1a1a21] overflow-hidden focus-within:border-red-500/70">
            <style>{EDITOR_CSS}</style>

            <div className="flex flex-wrap items-center gap-0.5 px-1.5 py-1 border-b border-[#2a2a35] bg-[#15151c]">
                <ToolButton title="Bold (Ctrl+B)" active={formats.bold} disabled={!visual} onClick={() => exec('bold')}>
                    <Bold size={14} />
                </ToolButton>
                <ToolButton title="Italic (Ctrl+I)" active={formats.italic} disabled={!visual} onClick={() => exec('italic')}>
                    <Italic size={14} />
                </ToolButton>
                <ToolButton title="Underline (Ctrl+U)" active={formats.underline} disabled={!visual} onClick={() => exec('underline')}>
                    <Underline size={14} />
                </ToolButton>
                <ToolButton title="Superscript (®, ™, footnotes)" active={formats.superscript} disabled={!visual} onClick={() => exec('superscript')}>
                    <Superscript size={14} />
                </ToolButton>
                <ToolButton title="Subscript (H₂O, chemical formulas)" active={formats.subscript} disabled={!visual} onClick={() => exec('subscript')}>
                    <Subscript size={14} />
                </ToolButton>
                <label
                    title="Text colour"
                    className={`relative p-1 rounded flex items-center ${visual ? 'text-gray-400 hover:bg-[#26262f] hover:text-gray-100 cursor-pointer' : 'opacity-30 cursor-not-allowed'}`}
                    onMouseDown={() => {
                        const range = selectionInEditor();
                        if (range) savedRange.current = range.cloneRange();
                    }}
                >
                    <Palette size={14} />
                    <span className="absolute left-1 right-1 bottom-0.5 h-0.5 rounded" style={{ background: color }} />
                    <input
                        type="color"
                        value={color}
                        disabled={!visual}
                        onChange={(e) => applyColor(e.target.value)}
                        className="absolute inset-0 opacity-0 cursor-pointer"
                        aria-label="Text colour"
                    />
                </label>

                <Divider />
                <ToolButton title={formats.heading ? 'Normal text' : 'Heading'} active={formats.heading} disabled={!visual} onClick={toggleHeading}>
                    <Heading2 size={14} />
                </ToolButton>
                <ToolButton title="Paragraph" disabled={!visual} onClick={() => exec('formatBlock', 'p')}>
                    <Pilcrow size={14} />
                </ToolButton>
                <ToolButton title="Bullet list" active={formats.list} disabled={!visual} onClick={() => exec('insertUnorderedList')}>
                    <List size={14} />
                </ToolButton>
                <select
                    title="Line height of the selected paragraphs (Default = the ISI's Line Height setting)"
                    aria-label="Line height of the selected paragraphs"
                    disabled={!visual}
                    value={LINE_HEIGHTS.includes(formats.lineHeight) ? formats.lineHeight : ''}
                    onChange={(e) => applyLineHeight(e.target.value)}
                    className="h-6 ml-0.5 rounded bg-[#1a1a21] border border-[#2a2a35] text-[10px] text-gray-300 px-1 focus:outline-none focus:border-red-500 disabled:opacity-30"
                >
                    <option value="">Line: Default</option>
                    {LINE_HEIGHTS.map((value) => (
                        <option key={value} value={value}>Line: {value}</option>
                    ))}
                </select>

                <Divider />
                <ToolButton title="Add / edit link (Ctrl+K)" active={formats.link || linkOpen} disabled={!visual} onClick={openLinkBox}>
                    <LinkIcon size={14} />
                </ToolButton>
                <ToolButton title="Remove link" disabled={!visual || !formats.link} onClick={removeLink}>
                    <Unlink size={14} />
                </ToolButton>
                <ToolButton title="Clear formatting" disabled={!visual} onClick={() => exec('removeFormat')}>
                    <RemoveFormatting size={14} />
                </ToolButton>

                <Divider />
                <ToolButton title="Undo (Ctrl+Z)" disabled={!visual} onClick={() => exec('undo')}>
                    <Undo2 size={14} />
                </ToolButton>
                <ToolButton title="Redo (Ctrl+Y)" disabled={!visual} onClick={() => exec('redo')}>
                    <Redo2 size={14} />
                </ToolButton>

                <button
                    type="button"
                    title={visual ? 'Edit the HTML source' : 'Back to the formatted editor'}
                    onClick={() => {
                        setLinkOpen(false);
                        setFormats(NO_FORMATS);
                        setMode(visual ? 'html' : 'visual');
                    }}
                    className={`ml-auto flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold transition-colors ${
                        visual ? 'text-gray-400 hover:bg-[#26262f] hover:text-gray-100' : 'bg-red-500/20 text-red-300'
                    }`}
                >
                    <CodeXml size={12} />
                    HTML
                </button>
            </div>

            {linkOpen && visual && (
                <div className="flex items-center gap-1 px-1.5 py-1 border-b border-[#2a2a35] bg-[#15151c]">
                    <input
                        ref={linkInputRef}
                        type="text"
                        value={linkUrl}
                        onChange={(e) => setLinkUrl(e.target.value)}
                        onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                                e.preventDefault();
                                applyLink();
                            } else if (e.key === 'Escape') {
                                e.preventDefault();
                                e.stopPropagation();
                                setLinkOpen(false);
                                restoreSelection();
                            }
                        }}
                        placeholder="https://… or www.fda.gov/medwatch"
                        className="flex-1 min-w-0 bg-[#1a1a21] border border-[#2a2a35] rounded px-2 py-1 text-xs text-gray-100 focus:border-red-500 focus:outline-none"
                    />
                    <button
                        type="button"
                        title="Apply link"
                        onClick={applyLink}
                        className="p-1 rounded text-emerald-400 hover:bg-[#26262f]"
                    >
                        <Check size={14} />
                    </button>
                    <button
                        type="button"
                        title="Cancel"
                        onClick={() => { setLinkOpen(false); restoreSelection(); }}
                        className="p-1 rounded text-gray-400 hover:bg-[#26262f]"
                    >
                        <X size={14} />
                    </button>
                </div>
            )}

            {visual ? (
                <div
                    ref={setEditorNode}
                    contentEditable
                    suppressContentEditableWarning
                    role="textbox"
                    aria-label="ISI text"
                    aria-multiline="true"
                    data-placeholder="Type or paste the ISI copy…"
                    spellCheck
                    onInput={emit}
                    onKeyDown={handleKeyDown}
                    onPaste={(e) => {
                        e.preventDefault();
                        insertClipboard(e.clipboardData);
                    }}
                    onDrop={(e) => {
                        // Dropped content goes through the same clean-up as a paste.
                        e.preventDefault();
                        const range = document.caretRangeFromPoint?.(e.clientX, e.clientY);
                        if (range) {
                            const selection = window.getSelection();
                            selection?.removeAllRanges();
                            selection?.addRange(range);
                        }
                        insertClipboard(e.dataTransfer);
                    }}
                    className="isi-rte bg-white px-3 py-2 overflow-y-auto"
                    style={{ minHeight, maxHeight }}
                />
            ) : (
                <textarea
                    value={value}
                    onChange={(e) => {
                        lastEmitted.current = e.target.value;
                        onChange(e.target.value);
                    }}
                    onKeyDown={(e) => {
                        if (isUndoRedoKey(e)) e.stopPropagation();
                        else if (e.key === 'Escape' && onEscape) {
                            e.preventDefault();
                            onEscape();
                        }
                    }}
                    spellCheck={false}
                    className="block w-full px-3 py-2 text-xs font-mono text-gray-100 bg-[#1a1a21] resize-y focus:outline-none"
                    style={{ minHeight, maxHeight: Math.max(maxHeight, minHeight) }}
                    placeholder="<p>ISI HTML…</p>"
                />
            )}
        </div>
    );
};

export default IsiRichTextEditor;
