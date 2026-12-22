import React from 'react';
import {
    AlignCenter, AlignLeft, AlignRight, Bold, Italic, Link2, List, ListOrdered, Subscript, Superscript, Underline,
} from 'lucide-react';
import type { DesignElement } from '../../store/designStore';
import { useTextEditSession, type TextAlign, type TextEditActions } from '../../store/textEditSession';
import { clearRichTextStyles, readRichTextLook, type WordStyle } from '../../utils/richText';
import { WEB_FONTS } from '../../utils/webFonts';
import {
    ColorField, Grid, Hint, NumberField, Section, Segmented, SelectField, ToggleButton, ToggleGroup, fieldBase,
} from './ui';

const TEXT_FONTS = ['Arial', 'Times New Roman', 'Courier New', 'Verdana', 'Georgia', 'Impact', 'Comic Sans MS'];

/** First family of a font stack, without quotes ("'Sofia Sans', sans-serif" → sofia sans). */
const firstFamily = (stack: string) => stack.split(',')[0].trim().replace(/^["']|["']$/g, '').toLowerCase();

/** The Font list's value for a font (stack or family name); '' when it is not in the list. */
const fontOption = (font: string): string => {
    const family = firstFamily(font);
    if (!family) return '';
    return TEXT_FONTS.find((f) => f.toLowerCase() === family)
        ?? WEB_FONTS.find((f) => f.family.toLowerCase() === family)?.value
        ?? '';
};

interface TextSectionProps {
    element: DesignElement;
    update: (patch: Partial<DesignElement>) => void;
    /** True while this layer's text is being edited on the canvas. */
    editing: boolean;
}

/**
 * The text layer's one set of text controls, the same whether the box or
 * some of its words are selected:
 *
 * - Text box selected: they show how the text really looks (words styled
 *   on their own read "Mixed") and style all of it. Superscript, subscript,
 *   link and lists open the text with everything selected and apply there.
 * - Text being edited on the canvas (double-click): they show and style the
 *   selected words (alignment, lists, line height, space above: the
 *   selected lines). Click outside the text or press Esc to finish.
 */
export function TextSection({ element: el, update, editing }: TextSectionProps) {
    const format = useTextEditSession((s) => s.format);
    const actions = useTextEditSession((s) => s.actions);
    const requestEdit = useTextEditSession((s) => s.requestEdit);
    const rich = editing && format && actions ? { format, actions } : null;
    /** Runs an editor-only control: on the selection, or on all of the text when the box is selected. */
    const inEditor = (run: (a: TextEditActions) => void) => () => {
        if (rich) run(rich.actions);
        else requestEdit(el.id, run);
    };

    // How the words look (rich text can style words on their own).
    const look = React.useMemo(() => (el.richText
        ? readRichTextLook(el.richText, {
            color: el.fill || '#000000',
            fontSize: el.fontSize || 20,
            fontFamily: el.fontFamily || 'Arial',
            letterSpacing: el.letterSpacing || 0,
            bold: el.fontWeight === 'bold',
            italic: el.fontStyle === 'italic',
            underline: el.textDecoration === 'underline',
        })
        : null), [el.richText, el.fill, el.fontSize, el.fontFamily, el.letterSpacing, el.fontWeight, el.fontStyle, el.textDecoration]);
    const one = <T,>(values: T[] | undefined, fallback: T): T | undefined =>
        !values ? fallback : values.length === 1 ? values[0] : undefined;

    /** Sets a whole-layer style and takes that style off every word, so all of the text shows it. */
    const setWhole = (patch: Partial<DesignElement>, styles: WordStyle[]) =>
        update(el.richText ? { ...patch, richText: clearRichTextStyles(el.richText, styles) } : patch);

    // Buttons do not take focus from the text: the selection stays visible
    // while it is being styled.
    const keepTextSelection = (e: React.MouseEvent) => {
        if (rich && (e.target as HTMLElement).closest('button')) e.preventDefault();
    };

    const color = rich ? rich.format.color : one(look?.colors, el.fill || '#000000') ?? '';
    const size = rich ? rich.format.fontSize : one(look?.sizes, el.fontSize || 20);
    const font = rich ? fontOption(rich.format.fontFamily) : fontOption(one(look?.families, el.fontFamily || 'Arial') ?? '');
    const spacing = rich ? rich.format.letterSpacing : one(look?.spacings, el.letterSpacing || 0);
    const bold = rich ? rich.format.bold : look ? look.bold : el.fontWeight === 'bold';
    const italic = rich ? rich.format.italic : look ? look.italic : el.fontStyle === 'italic';
    const underline = rich ? rich.format.underline : look ? look.underline : el.textDecoration === 'underline';
    const align: TextAlign = rich ? rich.format.align : ((el.textAlign as TextAlign) || 'left');
    const wordsDiffer = !rich && !!look
        && (look.colors.length > 1 || look.sizes.length > 1 || look.families.length > 1 || look.spacings.length > 1);

    return (
        <Section
            id="text"
            title="Text"
            forceOpen={editing}
        >
            {/* While the text is typed on the canvas, the box here would be stale. */}
            {!editing && (
                <textarea
                    value={el.text || ''}
                    onChange={(e) => update({ text: e.target.value, richText: undefined })}
                    aria-label="Text content"
                    rows={3}
                    className={`${fieldBase} h-auto min-h-[64px] px-2.5 py-2 leading-relaxed resize-y`}
                />
            )}
            <SelectField
                label="Font"
                value={font}
                onChange={(v) => {
                    if (!v) return;
                    if (rich) rich.actions.setFontFamily(v);
                    else setWhole({ fontFamily: v }, ['fontFamily']);
                }}
                title={rich ? 'Font of the selected words' : 'Font of the whole text'}
            >
                {!font && <option value="" disabled>Mixed</option>}
                {TEXT_FONTS.map((f) => <option key={f} value={f}>{f}</option>)}
                <optgroup label="Web Fonts">
                    {WEB_FONTS.map((f) => (
                        <option key={f.family} value={f.value} style={{ fontFamily: f.value }}>{f.family}</option>
                    ))}
                </optgroup>
            </SelectField>
            <Grid>
                <NumberField
                    label="Size"
                    min={1}
                    suffix="px"
                    value={size}
                    placeholder={size === undefined ? 'Mixed' : undefined}
                    onChange={(v) => {
                        if (v === undefined) return;
                        if (rich) rich.actions.setFontSize(v);
                        else setWhole({ fontSize: v }, ['fontSize']);
                    }}
                />
                <ColorField
                    label="Color"
                    aria-label="Text color"
                    value={color || el.fill || '#000000'}
                    mixed={!color}
                    onChange={(v) => (rich ? rich.actions.setColor(v) : setWhole({ fill: v }, ['color']))}
                />
            </Grid>
            <div className="grid grid-cols-[auto_1fr] gap-2" onMouseDown={keepTextSelection}>
                <ToggleGroup>
                    <ToggleButton
                        active={bold}
                        title="Bold"
                        onClick={() => (rich ? rich.actions.toggleBold() : setWhole({ fontWeight: bold ? 'normal' : 'bold' }, ['fontWeight']))}
                    >
                        <Bold size={14} />
                    </ToggleButton>
                    <ToggleButton
                        active={italic}
                        title="Italic"
                        onClick={() => (rich ? rich.actions.toggleItalic() : setWhole({ fontStyle: italic ? 'normal' : 'italic' }, ['fontStyle']))}
                    >
                        <Italic size={14} />
                    </ToggleButton>
                    <ToggleButton
                        active={underline}
                        title="Underline"
                        onClick={() => (rich ? rich.actions.toggleUnderline() : setWhole({ textDecoration: underline ? 'none' : 'underline' }, ['textDecoration']))}
                    >
                        <Underline size={14} />
                    </ToggleButton>
                </ToggleGroup>
                <Segmented<TextAlign>
                    ariaLabel="Text alignment"
                    value={align}
                    onChange={(v) => (rich ? rich.actions.setAlign(v) : setWhole({ textAlign: v }, ['textAlign']))}
                    options={[
                        { value: 'left', icon: <AlignLeft size={14} />, title: 'Align left' },
                        { value: 'center', icon: <AlignCenter size={14} />, title: 'Align center' },
                        { value: 'right', icon: <AlignRight size={14} />, title: 'Align right' },
                    ]}
                />
            </div>
            <div data-text-rich-row className="grid grid-cols-[auto_1fr] gap-2" onMouseDown={keepTextSelection}>
                <ToggleGroup>
                    <ToggleButton active={!!rich?.format.superscript} title="Superscript" onClick={inEditor((a) => a.toggleSuperscript())}>
                        <Superscript size={14} />
                    </ToggleButton>
                    <ToggleButton active={!!rich?.format.subscript} title="Subscript" onClick={inEditor((a) => a.toggleSubscript())}>
                        <Subscript size={14} />
                    </ToggleButton>
                    <ToggleButton active={false} title="Insert link" onClick={inEditor((a) => a.insertLink())}>
                        <Link2 size={14} />
                    </ToggleButton>
                </ToggleGroup>
                <ToggleGroup>
                    <ToggleButton active={rich?.format.list === 'ul'} title="Bulleted list" onClick={inEditor((a) => a.toggleList('ul'))}>
                        <List size={14} />
                    </ToggleButton>
                    <ToggleButton active={rich?.format.list === 'ol'} title="Numbered list" onClick={inEditor((a) => a.toggleList('ol'))}>
                        <ListOrdered size={14} />
                    </ToggleButton>
                </ToggleGroup>
            </div>
            {rich?.format.list && (
                <ColorField
                    label="Bullet colour"
                    aria-label="Bullet colour"
                    value={rich.format.bulletColor}
                    onChange={rich.actions.setBulletColor}
                />
            )}
            <Grid>
                <NumberField
                    label="Letter spacing"
                    step={0.5}
                    suffix="px"
                    value={spacing}
                    placeholder={spacing === undefined ? 'Mixed' : undefined}
                    onChange={(v) => {
                        if (v === undefined) return;
                        if (rich) rich.actions.setLetterSpacing(v);
                        else setWhole({ letterSpacing: v }, ['letterSpacing']);
                    }}
                />
                <NumberField
                    label="Line height"
                    step={0.1}
                    min={0.1}
                    value={rich ? rich.format.lineHeight : el.lineHeight || 1.2}
                    allowEmpty={!!rich}
                    placeholder={rich?.format.lineHeightActual !== undefined ? String(rich.format.lineHeightActual) : undefined}
                    title={rich ? 'Line height of the selected lines (× font size). Clear it to go back to the layer\'s.' : undefined}
                    onChange={(v) => {
                        if (rich) rich.actions.setLineHeight(v);
                        else if (v !== undefined) setWhole({ lineHeight: v }, ['lineHeight']);
                    }}
                />
            </Grid>
            {rich && (
                <Grid>
                    <NumberField
                        label="Space above"
                        min={0}
                        suffix="px"
                        title="Space above the selected paragraphs"
                        value={rich.format.topSpace}
                        onChange={(v) => rich.actions.setTopSpace(v ?? 0)}
                    />
                </Grid>
            )}
            {wordsDiffer && (
                <Hint>Some words have their own style (Mixed). A change here applies to all of the text.</Hint>
            )}
        </Section>
    );
}
