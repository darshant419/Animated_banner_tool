import React, { useEffect, useRef, useState } from 'react';
import { Check, Ruler } from 'lucide-react';
import { useDesignStore, type Artboard, type Guide } from '../../store/designStore';
import { useCanvasView, type CanvasViewPrefs } from '../../store/canvasViewStore';
import { addGuides, centreGuides, marginGuides } from '../../utils/rulerGuides';

interface GuidesMenuProps {
  /** The size being edited. */
  board: Artboard | undefined;
  /** Rulers and guides are drawn in the single-size view only. */
  singleView: boolean;
}

const isTyping = (target: EventTarget | null) => {
  const el = target as HTMLElement | null;
  return !!el && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));
};

/**
 * The canvas's "Rulers & guides" menu: show / hide rulers and guides, lock
 * them, turn snapping to them on or off, and add guides at exact positions,
 * through the artboard's centre or as a safe-area margin.
 *
 * Shortcuts: Shift+R rulers, Ctrl+; guides, Ctrl+Alt+; lock guides.
 */
export const GuidesMenu: React.FC<GuidesMenuProps> = ({ board, singleView }) => {
  const prefs = useCanvasView();
  const setArtboardGuides = useDesignStore((s) => s.setArtboardGuides);
  const [open, setOpen] = useState(false);
  const [axis, setAxis] = useState<Guide['axis']>('x');
  const [value, setValue] = useState('');
  const [margin, setMargin] = useState('10');
  const rootRef = useRef<HTMLDivElement>(null);

  const guides = board?.guides ?? [];
  const canEdit = singleView && !!board;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target)) return;
      const mod = e.ctrlKey || e.metaKey;
      if (!mod && e.shiftKey && !e.altKey && e.code === 'KeyR') {
        e.preventDefault();
        useCanvasView.getState().togglePref('showRulers');
      } else if (mod && e.code === 'Semicolon') {
        e.preventDefault();
        useCanvasView.getState().togglePref(e.altKey ? 'lockGuides' : 'showGuides');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const add = (added: Array<Pick<Guide, 'axis' | 'pos'>>) => {
    if (!board || added.length === 0) return;
    setArtboardGuides(board.id, addGuides(guides, added));
    if (!prefs.showGuides) prefs.setPref('showGuides', true);
  };

  const exact = Number(value);
  const exactOk = value.trim() !== '' && Number.isFinite(exact);
  const marginPx = Number(margin);
  const marginOk = !!board && marginGuides(board.width, board.height, marginPx).length > 0;

  const toggle = (key: keyof CanvasViewPrefs, label: string, hint?: string, shortcut?: string) => (
    <button
      type="button"
      role="menuitemcheckbox"
      aria-checked={prefs[key]}
      onClick={() => prefs.togglePref(key)}
      className="w-full flex items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-gray-200 hover:bg-overlay/10"
      data-pref={key}
    >
      <span className={`flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border ${prefs[key] ? 'border-red-500 bg-red-600 text-white' : 'border-ui-500'}`}>
        {prefs[key] && <Check size={10} strokeWidth={3} />}
      </span>
      <span className="flex-1">
        {label}
        {hint && <span className="block text-[10px] text-gray-500">{hint}</span>}
      </span>
      {shortcut && <kbd className="text-[10px] font-mono text-gray-500">{shortcut}</kbd>}
    </button>
  );

  const field = 'w-full min-w-0 rounded-md border border-ui-600 bg-ui-900 px-2 py-1 text-xs font-mono text-gray-100 outline-none focus:border-red-500';
  const smallBtn = 'shrink-0 rounded-md bg-ui-700 px-2.5 py-1 text-[11px] font-medium text-gray-100 hover:bg-ui-600 disabled:opacity-40 disabled:hover:bg-ui-700';

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        title="Rulers and guides"
        className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition ${open ? 'bg-overlay/15 text-gray-50' : 'text-gray-400 hover:text-gray-50 hover:bg-overlay/10'}`}
        data-guides-menu
      >
        <Ruler size={12} /> Guides{guides.length > 0 ? ` (${guides.length})` : ''}
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-full mt-2 w-[260px] rounded-lg border border-ui-600 bg-ui-850 p-1.5 shadow-xl">
          {toggle('showRulers', 'Show rulers', undefined, 'Shift+R')}
          {toggle('showGuides', 'Show guides', undefined, 'Ctrl+;')}
          {toggle('snapToGuides', 'Snap to guides', 'Layers and their handles snap to guides')}
          {toggle('lockGuides', 'Lock guides', 'Clicks go through to the layers', 'Ctrl+Alt+;')}

          <div className="my-1.5 h-px bg-ui-600" />
          {!canEdit ? (
            <p className="px-2 py-1.5 text-[11px] text-gray-400">Switch to the Single view to add guides to a size.</p>
          ) : (
            <div className="space-y-2.5 px-2 py-1.5">
              <div>
                <div className="mb-1 text-[11px] font-medium text-gray-300">Add a guide at</div>
                <div className="flex items-center gap-1.5">
                  <div className="flex shrink-0 rounded-md border border-ui-600 p-0.5" role="group" aria-label="Guide direction">
                    {(['x', 'y'] as const).map((a) => (
                      <button
                        key={a}
                        type="button"
                        aria-pressed={axis === a}
                        onClick={() => setAxis(a)}
                        title={a === 'x' ? 'Vertical guide at this X' : 'Horizontal guide at this Y'}
                        className={`rounded px-1.5 py-0.5 text-[11px] font-mono ${axis === a ? 'bg-red-600 text-white' : 'text-gray-400 hover:text-gray-100'}`}
                      >
                        {a.toUpperCase()}
                      </button>
                    ))}
                  </div>
                  <input
                    type="number"
                    value={value}
                    placeholder="px"
                    onChange={(e) => setValue(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter' && exactOk) { add([{ axis, pos: exact }]); setValue(''); } }}
                    className={field}
                    aria-label={axis === 'x' ? 'Vertical guide X position' : 'Horizontal guide Y position'}
                    data-guide-exact
                  />
                  <button type="button" disabled={!exactOk} onClick={() => { add([{ axis, pos: exact }]); setValue(''); }} className={smallBtn}>
                    Add
                  </button>
                </div>
              </div>
              <div>
                <div className="mb-1 text-[11px] font-medium text-gray-300">Safe-area margin</div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={1}
                    value={margin}
                    onChange={(e) => setMargin(e.target.value)}
                    className={field}
                    aria-label="Margin in pixels"
                  />
                  <span className="text-[11px] text-gray-500">px</span>
                  <button
                    type="button"
                    disabled={!marginOk}
                    onClick={() => board && add(marginGuides(board.width, board.height, marginPx))}
                    className={smallBtn}
                    data-guide-margins
                  >
                    Add 4
                  </button>
                </div>
              </div>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => board && add(centreGuides(board.width, board.height))}
                  className={`${smallBtn} flex-1`}
                  data-guide-centre
                >
                  Centre lines
                </button>
                <button
                  type="button"
                  disabled={guides.length === 0}
                  onClick={() => board && setArtboardGuides(board.id, [])}
                  className="flex-1 rounded-md px-2.5 py-1 text-[11px] font-medium text-red-400 hover:bg-red-500/10 disabled:opacity-40 disabled:hover:bg-transparent"
                  data-guide-clear
                >
                  Clear {guides.length > 0 ? guides.length : ''} guide{guides.length === 1 ? '' : 's'}
                </button>
              </div>
            </div>
          )}
          <p className="border-t border-ui-600 mt-1 px-2 pt-1.5 pb-0.5 text-[10px] leading-snug text-gray-500">
            Drag from a ruler to add a guide. Drag it back onto the ruler to remove it, or double-click it to type a position. Each size keeps its own guides; they are never exported.
          </p>
        </div>
      )}
    </div>
  );
};
