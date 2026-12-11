import React from 'react';
import { ChevronDown } from 'lucide-react';
import { ColorPresetPopover } from './ColorPresets';

/*
 * Building blocks of the Properties panel, so every control looks and behaves
 * the same: compact 32px fields, labels above, collapsible sections, a
 * segmented control for small choices, colour = swatch + hex.
 */

const cx = (...parts: Array<string | false | null | undefined>) => parts.filter(Boolean).join(' ');

export const fieldBase =
    'h-8 w-full min-w-0 rounded-lg border border-ui-600 bg-ui-800 text-xs text-gray-100 ' +
    'placeholder:text-gray-500 transition-colors hover:border-ui-500 ' +
    'focus:border-red-500 focus:outline-none focus:ring-2 focus:ring-red-500/20 disabled:opacity-40 disabled:cursor-not-allowed';

/* ------------------------------------------------------------------ layout */

/** Remembers which sections were opened / collapsed, for the whole session. */
const rememberedOpen = new Map<string, boolean>();

export const Section: React.FC<{
    id: string;
    title: string;
    icon?: React.ReactNode;
    /** Shown on the right of the header (a switch, a reset link, a badge...). */
    action?: React.ReactNode;
    defaultOpen?: boolean;
    children?: React.ReactNode;
}> = ({ id, title, icon, action, defaultOpen = true, children }) => {
    const [open, setOpen] = React.useState(() => rememberedOpen.get(id) ?? defaultOpen);
    const toggle = () => {
        const next = !open;
        rememberedOpen.set(id, next);
        setOpen(next);
    };
    return (
        <section data-section={id} className="border-b border-ui-700/70 last:border-b-0">
            <div className="flex items-center gap-2 px-4 h-11">
                <button
                    type="button"
                    onClick={toggle}
                    aria-expanded={open}
                    className="flex-1 min-w-0 flex items-center gap-2 text-left group"
                >
                    {icon && <span className="text-gray-500 group-hover:text-gray-300 shrink-0">{icon}</span>}
                    <span className="text-[12px] font-semibold text-gray-100 truncate">{title}</span>
                    <ChevronDown
                        size={14}
                        className={cx('text-gray-500 group-hover:text-gray-300 transition-transform shrink-0', !open && '-rotate-90')}
                    />
                </button>
                {action && <div className="shrink-0 flex items-center">{action}</div>}
            </div>
            {open && children && <div className="px-4 pb-4 space-y-3">{children}</div>}
        </section>
    );
};

/** A label above its control. */
export const Field: React.FC<{ label?: React.ReactNode; hint?: string; className?: string; children: React.ReactNode }> = ({
    label, hint, className, children,
}) => (
    <div className={cx('min-w-0', className)}>
        {label && <div className="text-[11px] text-gray-400 mb-1.5 leading-none" title={hint}>{label}</div>}
        {children}
    </div>
);

export const Grid: React.FC<{ cols?: 2 | 3 | 4; children: React.ReactNode; className?: string }> = ({ cols = 2, children, className }) => (
    <div className={cx('grid gap-2', cols === 2 && 'grid-cols-2', cols === 3 && 'grid-cols-3', cols === 4 && 'grid-cols-4', className)}>
        {children}
    </div>
);

export const Hint: React.FC<{ children: React.ReactNode; tone?: 'muted' | 'ok' | 'warn' }> = ({ children, tone = 'muted' }) => (
    <p className={cx(
        'text-[11px] leading-relaxed',
        tone === 'muted' && 'text-gray-500',
        tone === 'ok' && 'text-emerald-400',
        tone === 'warn' && 'text-amber-400',
    )}>{children}</p>
);

export const Badge: React.FC<{ children: React.ReactNode; tone?: 'ok' | 'muted' | 'accent'; title?: string }> = ({ children, tone = 'muted', title }) => (
    <span
        title={title}
        className={cx(
            'inline-flex items-center h-5 px-1.5 rounded-md text-[10px] font-medium',
            tone === 'ok' && 'bg-emerald-500/10 text-emerald-400',
            tone === 'muted' && 'bg-overlay/[0.06] text-gray-400',
            tone === 'accent' && 'bg-red-500/10 text-red-400',
        )}
    >
        {children}
    </span>
);

/* ------------------------------------------------------------------ inputs */

const readNumber = (raw: string): number | undefined => {
    if (raw.trim() === '') return undefined;
    const n = Number(raw);
    return Number.isFinite(n) ? n : undefined;
};

/**
 * Number input. With `prefix` (X, Y, W...) the prefix sits inside the field and
 * can be dragged left / right to change the value, like in design tools.
 * Empty input reports `undefined` when `allowEmpty`, otherwise it is ignored.
 */
export const NumberField: React.FC<{
    label?: React.ReactNode;
    prefix?: React.ReactNode;
    suffix?: string;
    value: number | undefined;
    onChange: (value: number | undefined) => void;
    min?: number;
    max?: number;
    step?: number;
    placeholder?: string;
    title?: string;
    allowEmpty?: boolean;
    disabled?: boolean;
    className?: string;
    'aria-label'?: string;
    'data-field'?: string;
}> = ({ label, prefix, suffix, value, onChange, min, max, step = 1, placeholder, title, allowEmpty, disabled, className, ...rest }) => {
    const clamp = (n: number) => Math.min(max ?? Infinity, Math.max(min ?? -Infinity, n));
    const decimals = String(step).includes('.') ? String(step).split('.')[1].length : 0;
    const round = (n: number) => Number(n.toFixed(Math.min(4, decimals)));

    const startScrub = (e: React.PointerEvent) => {
        if (disabled) return;
        e.preventDefault();
        const startX = e.clientX;
        const start = value ?? 0;
        const move = (ev: PointerEvent) => {
            const delta = Math.round((ev.clientX - startX) / 2) * step * (ev.shiftKey ? 10 : 1);
            onChange(round(clamp(start + delta)));
        };
        const up = () => {
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', up);
            document.body.style.cursor = '';
        };
        document.body.style.cursor = 'ew-resize';
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
    };

    const input = (
        <div className={cx('relative', className)}>
            {prefix && (
                <span
                    onPointerDown={startScrub}
                    className="absolute left-0 top-0 h-8 w-7 flex items-center justify-center text-[11px] font-medium text-gray-500 cursor-ew-resize select-none hover:text-gray-200"
                    title="Drag to change"
                    aria-hidden="true"
                >
                    {prefix}
                </span>
            )}
            <input
                type="number"
                inputMode="decimal"
                value={value ?? ''}
                min={min}
                max={max}
                step={step}
                placeholder={placeholder}
                title={title}
                disabled={disabled}
                aria-label={rest['aria-label'] ?? (typeof label === 'string' ? label : typeof prefix === 'string' ? prefix : undefined)}
                data-field={rest['data-field']}
                onChange={(e) => {
                    const n = readNumber(e.target.value);
                    if (n === undefined) {
                        if (allowEmpty) onChange(undefined);
                        return;
                    }
                    onChange(n);
                }}
                className={cx(fieldBase, 'pp-number tabular-nums', prefix ? 'pl-7' : 'pl-2.5', suffix ? 'pr-7' : 'pr-2')}
            />
            {suffix && (
                <span className="pointer-events-none absolute right-2.5 top-0 h-8 flex items-center text-[11px] text-gray-500">{suffix}</span>
            )}
        </div>
    );
    return label ? <Field label={label} hint={title}>{input}</Field> : input;
};

export const TextField: React.FC<{
    label?: React.ReactNode;
    value: string;
    onChange: (value: string) => void;
    placeholder?: string;
    title?: string;
    disabled?: boolean;
    trailing?: React.ReactNode;
    mono?: boolean;
}> = ({ label, value, onChange, placeholder, title, disabled, trailing, mono }) => {
    const input = (
        <div className="flex gap-1.5">
            <input
                type="text"
                value={value}
                placeholder={placeholder}
                title={title}
                disabled={disabled}
                aria-label={typeof label === 'string' ? label : undefined}
                onChange={(e) => onChange(e.target.value)}
                className={cx(fieldBase, 'px-2.5 flex-1', mono && 'font-mono')}
            />
            {trailing}
        </div>
    );
    return label ? <Field label={label} hint={title}>{input}</Field> : input;
};

export const SelectField: React.FC<{
    label?: React.ReactNode;
    value: string;
    onChange: (value: string) => void;
    children: React.ReactNode;
    title?: string;
    disabled?: boolean;
    className?: string;
}> = ({ label, value, onChange, children, title, disabled, className }) => {
    const select = (
        <div className={cx('relative min-w-0', className)}>
            <select
                value={value}
                onChange={(e) => onChange(e.target.value)}
                title={title}
                disabled={disabled}
                aria-label={typeof label === 'string' ? label : title}
                className={cx(fieldBase, 'appearance-none pl-2.5 pr-7 cursor-pointer truncate')}
            >
                {children}
            </select>
            <ChevronDown size={14} className="pointer-events-none absolute right-2 top-2 text-gray-500" />
        </div>
    );
    return label ? <Field label={label} hint={title}>{select}</Field> : select;
};

const HEX = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i;
const toSixDigits = (hex: string) =>
    hex.length === 4 ? '#' + hex.slice(1).split('').map((c) => c + c).join('') : hex;

/**
 * Colour swatch with an editable hex value next to it. The swatch opens the
 * colour presets (brand palettes, colours used in the banner, custom picker).
 */
export const ColorField: React.FC<{
    label?: React.ReactNode;
    value: string;
    onChange: (value: string) => void;
    title?: string;
    'aria-label'?: string;
}> = ({ label, value, onChange, title, ...rest }) => {
    const [draft, setDraft] = React.useState(value);
    React.useEffect(() => setDraft(value), [value]);
    // The field box the presets panel opens under (null = closed).
    const [presetAnchor, setPresetAnchor] = React.useState<HTMLElement | null>(null);
    const closePresets = React.useCallback(() => setPresetAnchor(null), []);
    const safe = HEX.test(value) ? toSixDigits(value) : '#000000';
    const name = rest['aria-label'] ?? (typeof label === 'string' ? label : 'Color');
    const control = (
        <div className={cx(fieldBase, 'flex items-center gap-2 pl-1 pr-2')} title={title}>
            <button
                type="button"
                onClick={(e) => {
                    const box = e.currentTarget.parentElement;
                    setPresetAnchor((open) => (open ? null : box));
                }}
                aria-label={`${name}: presets`}
                aria-expanded={!!presetAnchor}
                data-color-swatch
                title="Color presets"
                className={cx(
                    'relative w-6 h-6 rounded-md overflow-hidden border border-overlay/15 shrink-0 cursor-pointer',
                    presetAnchor && 'ring-2 ring-red-500/40',
                )}
                style={{ background: safe }}
            />
            {presetAnchor && (
                <ColorPresetPopover anchor={presetAnchor} value={safe} name={name} onPick={onChange} onClose={closePresets} />
            )}
            <input
                type="text"
                value={draft.toUpperCase()}
                spellCheck={false}
                aria-label={`${name} hex`}
                onChange={(e) => {
                    const v = e.target.value.trim();
                    setDraft(v);
                    const withHash = v.startsWith('#') ? v : `#${v}`;
                    if (HEX.test(withHash)) onChange(toSixDigits(withHash).toLowerCase());
                }}
                onBlur={() => setDraft(value)}
                className="flex-1 min-w-0 bg-transparent text-xs font-mono text-gray-200 focus:outline-none"
            />
        </div>
    );
    return label ? <Field label={label} hint={title}>{control}</Field> : control;
};

export const SliderField: React.FC<{
    label: string;
    value: number;
    min: number;
    max: number;
    step?: number;
    unit?: string;
    onChange: (value: number) => void;
}> = ({ label, value, min, max, step = 1, unit = '', onChange }) => (
    <div>
        <div className="flex items-center justify-between mb-1.5">
            <span className="text-[11px] text-gray-400 leading-none">{label}</span>
            <span className="text-[11px] text-gray-300 tabular-nums leading-none">{value}{unit}</span>
        </div>
        <input
            type="range"
            min={min}
            max={max}
            step={step}
            value={value}
            onChange={(e) => onChange(Number(e.target.value))}
            aria-label={label}
            className="pp-range w-full"
        />
    </div>
);

/** A row of mutually exclusive options (text and / or icons). */
export function Segmented<T extends string>({ value, options, onChange, ariaLabel, size = 'md' }: {
    value: T;
    options: Array<{ value: T; label?: React.ReactNode; icon?: React.ReactNode; title?: string; data?: Record<string, string> }>;
    onChange: (value: T) => void;
    ariaLabel?: string;
    size?: 'sm' | 'md';
}) {
    return (
        <div role="radiogroup" aria-label={ariaLabel} className="flex gap-0.5 p-0.5 rounded-lg bg-ui-800 border border-ui-600">
            {options.map((o) => {
                const active = o.value === value;
                return (
                    <button
                        key={o.value}
                        type="button"
                        role="radio"
                        aria-checked={active}
                        title={o.title}
                        onClick={() => onChange(o.value)}
                        {...Object.fromEntries(Object.entries(o.data || {}).map(([k, v]) => [`data-${k}`, v]))}
                        className={cx(
                            'flex-1 min-w-0 flex items-center justify-center gap-1.5 rounded-md font-medium transition',
                            size === 'sm' ? 'h-6 text-[11px]' : 'h-7 text-[11px]',
                            active ? 'bg-ui-650 text-gray-50 shadow-sm ring-1 ring-overlay/10' : 'text-gray-400 hover:text-gray-100',
                        )}
                    >
                        {o.icon}
                        {o.label && <span className="truncate">{o.label}</span>}
                    </button>
                );
            })}
        </div>
    );
}

/** Small on / off toggles side by side (bold, italic...). */
export const ToggleGroup: React.FC<{ children: React.ReactNode }> = ({ children }) => (
    <div className="flex gap-0.5 p-0.5 rounded-lg bg-ui-800 border border-ui-600">{children}</div>
);

export const ToggleButton: React.FC<{
    active: boolean;
    onClick: () => void;
    title: string;
    children: React.ReactNode;
}> = ({ active, onClick, title, children }) => (
    <button
        type="button"
        aria-pressed={active}
        title={title}
        aria-label={title}
        onClick={onClick}
        className={cx(
            'flex-1 h-7 min-w-7 px-1.5 flex items-center justify-center rounded-md transition',
            active ? 'bg-ui-650 text-gray-50 shadow-sm ring-1 ring-overlay/10' : 'text-gray-400 hover:text-gray-100',
        )}
    >
        {children}
    </button>
);

export const Switch: React.FC<{ checked: boolean; onChange: (checked: boolean) => void; label: string; id?: string }> = ({
    checked, onChange, label, id,
}) => (
    <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        title={label}
        onClick={() => onChange(!checked)}
        className={cx('relative w-8 h-[18px] rounded-full transition-colors shrink-0', checked ? 'bg-red-600' : 'bg-ui-550')}
    >
        <span className={cx('absolute top-[2px] w-[14px] h-[14px] rounded-full bg-white shadow transition-all', checked ? 'left-[16px]' : 'left-[2px]')} />
    </button>
);

/** A labelled row with a control on the right (switches, small inputs). */
export const InlineRow: React.FC<{ label: React.ReactNode; hint?: string; children: React.ReactNode }> = ({ label, hint, children }) => (
    <div className="flex items-center justify-between gap-3 min-h-8">
        <span className="text-[12px] text-gray-300" title={hint}>{label}</span>
        {children}
    </div>
);

export const Button: React.FC<{
    onClick: () => void;
    children: React.ReactNode;
    title?: string;
    variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
    icon?: React.ReactNode;
    disabled?: boolean;
    className?: string;
    'data-testid'?: string;
} & Record<`data-${string}`, string | boolean | undefined>> = ({ onClick, children, title, variant = 'secondary', icon, disabled, className, ...rest }) => (
    <button
        type="button"
        onClick={onClick}
        title={title}
        disabled={disabled}
        {...rest}
        className={cx(
            'h-8 px-3 inline-flex items-center justify-center gap-1.5 rounded-lg text-xs font-medium transition disabled:opacity-40 disabled:cursor-not-allowed',
            variant === 'primary' && 'bg-red-600 text-white hover:bg-red-700 shadow-sm',
            variant === 'secondary' && 'bg-overlay/[0.06] text-gray-200 hover:bg-overlay/[0.1] hover:text-gray-50 border border-ui-600',
            variant === 'ghost' && 'text-gray-400 hover:text-gray-50 hover:bg-overlay/[0.06]',
            variant === 'danger' && 'text-red-400 hover:text-white hover:bg-red-500/20 border border-red-500/30',
            className,
        )}
    >
        {icon}
        {children}
    </button>
);

export const IconButton: React.FC<{
    onClick: () => void;
    title: string;
    children: React.ReactNode;
    disabled?: boolean;
    active?: boolean;
}> = ({ onClick, title, children, disabled, active }) => (
    <button
        type="button"
        onClick={onClick}
        title={title}
        aria-label={title}
        disabled={disabled}
        aria-pressed={active}
        className={cx(
            'h-8 w-8 inline-flex items-center justify-center rounded-lg transition disabled:opacity-30 disabled:cursor-not-allowed',
            active ? 'bg-red-500/10 text-red-400' : 'text-gray-400 hover:text-gray-50 hover:bg-overlay/[0.07]',
        )}
    >
        {children}
    </button>
);

/** Small text button in a section header (Reset, Studio...). */
export const HeaderLink: React.FC<{ onClick: () => void; children: React.ReactNode; title?: string; icon?: React.ReactNode }> = ({
    onClick, children, title, icon,
}) => (
    <button
        type="button"
        onClick={onClick}
        title={title}
        className="inline-flex items-center gap-1 h-6 px-1.5 rounded-md text-[11px] font-medium text-gray-400 hover:text-gray-50 hover:bg-overlay/[0.07] transition"
    >
        {icon}
        {children}
    </button>
);

/* -------------------------------------------------------------------- tabs */

export function PanelTabs<T extends string>({ value, tabs, onChange }: {
    value: T;
    tabs: Array<{ value: T; label: string; dot?: boolean }>;
    onChange: (value: T) => void;
}) {
    return (
        <div role="tablist" className="flex gap-1 px-4">
            {tabs.map((t) => {
                const active = t.value === value;
                return (
                    <button
                        key={t.value}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        data-tab={t.value}
                        onClick={() => onChange(t.value)}
                        className={cx(
                            'relative h-10 px-2.5 text-[12px] font-medium transition-colors',
                            active ? 'text-gray-50' : 'text-gray-400 hover:text-gray-100',
                        )}
                    >
                        <span className="inline-flex items-center gap-1.5">
                            {t.label}
                            {t.dot && <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" aria-label="(set)" />}
                        </span>
                        <span className={cx('absolute left-2 right-2 -bottom-px h-0.5 rounded-full transition-colors', active ? 'bg-red-500' : 'bg-transparent')} />
                    </button>
                );
            })}
        </div>
    );
}
