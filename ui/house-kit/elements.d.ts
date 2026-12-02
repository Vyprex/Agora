// The kit's elements for TypeScript: each element's properties (HTMLElementTagNameMap, so
// querySelector('hk-picks') is typed), the attributes an app writes on it (HkAttributes, for a
// framework's JSX: Preact's declare module 'preact' { namespace JSX { interface IntrinsicElements
// { 'hk-picks': HTMLAttributes<HTMLElement> & HkAttributes['hk-picks'] } } }, one line for each
// element the app uses, hk-scrollbar too), and what each says.
// Every event bubbles, its detail { value } (sort: { value, order }; the direction button alone,
// { order }), said only for the owner's acts.
// Written by hand beside the scripts: an element's attribute changed there is changed here.

export type Order = 'ascending' | 'descending';
export type HkEvent<T> = CustomEvent<{ value: T }>;
export type HkSortEvent = CustomEvent<{ value: string; order: Order }>;
/** Said as sort by the direction button (it stands alone, with no menu). */
export type HkDirectionEvent = CustomEvent<{ order: Order }>;
/**
 * Said as change from a row's toggle (button.hk-row-toggle, picks.js), true when its row opened. A
 * plain <button>, so a framework types its listener as Event: (e as HkToggleEvent).detail.value.
 */
export type HkToggleEvent = HkEvent<boolean>;

/** One of several: its value the chosen button's data-value. Says change. */
export interface HkSegmentedElement extends HTMLElement { value: string }
export interface HkPlaceElement extends HTMLElement { value: 'tl' | 'tc' | 'tr' | 'bl' | 'bc' | 'br' | ''; readonly name: string }
/** One theme preset as theme.js keeps it. */
export interface HkThemePreset { id: string; name: string; background: string; accent: string }
/** The theme picker: a card for each preset, value the one on. Says change (the preset's id). */
export interface HkThemesElement extends HTMLElement { value: string; presets: HkThemePreset[] }
/** One step of a stepper's list: number in its row (by default value), heading the middle's first line (by default the step and the number). */
export interface HkStep { value: string; number?: string; name?: string; heading?: string }
/** ‹ and › with the place between. With items: says change (the step's value), open shows the list. Without: says step (-1 or 1). */
export interface HkStepperElement extends HTMLElement { value: string; items: HkStep[] | null; open: boolean }
/** One action of the key editor: value its key in the map, name its words in the row. */
export interface HkKeyAction { value: string; name: string }
/** The key editor: each action's keys, as keyOf (controls.js) writes them. Says change (the whole map). listen and stop as a cap's press does. */
export interface HkKeysElement extends HTMLElement { actions: HkKeyAction[]; value: Record<string, string[]>; readonly listening: { action: string; slot: number } | null; listen(action: string, slot: number): void; stop(): void }
/** Any number at once: its value the pressed buttons' data-value. Says change. */
export interface HkChipsElement extends HTMLElement { value: string[] }
/** A setting on or off. Says change (true or false). */
export interface HkSwitchElement extends HTMLElement { checked: boolean; readonly value: 'on' | 'off' }
/** A row's handle (order.js), its value the row's key. Says change: the keys beside it in their new order. */
export interface HkHandleElement extends HTMLElement { value: string }
/** A label as wide as the longest of its values. */
export interface HkFitElement extends HTMLElement {}
/** One button naming the mode on. Says change. */
export interface HkCycleElement extends HTMLElement { readonly modes: string[]; value: string }
/** A number on a track, its value beside it (a word where `words` or `stops` names it). Says input while dragged, change once set. */
export interface HkSliderElement extends HTMLElement { readonly min: number; readonly max: number; value: number; readonly stops: { v: number; word: string | null }[]; format?: (v: number) => string }
/** A field round an input. Says confirm (Enter, or its [data-confirm] button) and leave (Esc). */
export interface HkFieldElement extends HTMLElement { value: string }
/** A number typed or stepped by ↑ and ↓, null while empty. Says change for each value kept or step, confirm (Enter), leave (Esc). */
export interface HkNumberElement extends HTMLElement { readonly min: number; readonly max: number; readonly step: number; readonly decimals: number; value: number | null; format?: (v: number) => string }
/** Progress round an icon, 0 to 1. */
export interface HkRingElement extends HTMLElement {}
/** A colour, picked by eye or typed. Says input while it moves, change once set. */
export interface HkColorElement extends HTMLElement { value: string }
/** The reset arrow of a control with a default: `for` its id, or `target` the control. */
export interface HkResetElement extends HTMLElement { target: HTMLElement | null }
/** A column's name that sorts the list. Says sort. */
export interface HkSortElement extends HTMLElement { readonly value: string; readonly first: Order; order: Order | 'none' }
/** A panel opened from a button with data-menu="<its id>". Says leave when the owner closes it. */
export interface HkPopoverElement extends HTMLElement { close(reason?: string): void }
/**
 * A menu: of actions (no value), one of many (value, says change), a sort menu (order, says sort), or
 * a filter's facets (facets; values the picked, says change with them as its value; with three states,
 * out the left out too, and change says { in, out }).
 */
export interface HkMenuElement extends HkPopoverElement { value: string; order: Order; readonly facets: 'one' | 'several' | 'three' | null; values: string[]; out: string[] }
/**
 * A filter's chip opening its menu of facets (menu its id): its name, or once set its value, with its own ×.
 * Its menu an hk-popover holding the rarer filters' chips, it is More: a badge counting those set.
 */
export interface HkFilterElement extends HTMLElement { readonly menu: HkMenuElement | null; readonly panel: HkPopoverElement | null }
/**
 * A thing's status as a pill in its colour, opening the statuses (menu: the id of an hk-menu with a
 * value, shared by every picker). Says change (detail.value, the status picked) and confirm (detail.value,
 * the value of the action under the statuses); the menu says neither.
 */
export interface HkStatusElement extends HTMLElement { value: string; readonly menu: HkMenuElement | null }
/** The direction button, a list's one order where there is nothing else to sort by (order; says sort with { order }); with several sorts the sort menu holds the orders. */
export interface HkSortDirectionElement extends HTMLElement { order: Order }
/**
 * The list whose rows can be picked: value the keys picked (data-pick, as strings), in the rows' order. Says change.
 * Its head's ⌄ (button.hk-pick-menu) opens All, None, Invert and the app's rules: an item's data-rule picks the rows whose data-rules holds it.
 */
export interface HkPicksElement extends HTMLElement { value: string[]; readonly keys: string[]; rows(): HTMLElement[] }
/** What acts on the rows picked; an action with data-ask asks inside it, its answer saying confirm (detail.value its value) from that button. */
export interface HkSelectionBarElement extends HTMLElement {}
/** The house scrollbar of a .hk-scroll box. */
export interface HkScrollbarElement extends HTMLElement {}

declare global {
    interface HTMLElementTagNameMap {
        'hk-segmented': HkSegmentedElement; 'hk-place': HkPlaceElement; 'hk-themes': HkThemesElement; 'hk-stepper': HkStepperElement; 'hk-keys': HkKeysElement; 'hk-chips': HkChipsElement; 'hk-switch': HkSwitchElement; 'hk-handle': HkHandleElement; 'hk-fit': HkFitElement;
        'hk-cycle': HkCycleElement; 'hk-slider': HkSliderElement; 'hk-field': HkFieldElement; 'hk-number': HkNumberElement; 'hk-ring': HkRingElement;
        'hk-color': HkColorElement; 'hk-reset': HkResetElement; 'hk-sort': HkSortElement; 'hk-popover': HkPopoverElement;
        'hk-menu': HkMenuElement; 'hk-filter': HkFilterElement; 'hk-status': HkStatusElement; 'hk-sort-direction': HkSortDirectionElement; 'hk-picks': HkPicksElement; 'hk-selection-bar': HkSelectionBarElement; 'hk-scrollbar': HkScrollbarElement;
    }
}

/** What the app writes on each element, beyond the HTML attributes every element takes. */
export interface HkAttributes {
    'hk-segmented': { value?: string; default?: string };
    'hk-place': { value?: 'tl' | 'tc' | 'tr' | 'bl' | 'bc' | 'br'; default?: string; label?: string };
    'hk-themes': { value?: string; label?: string };
    'hk-stepper': { value?: string; step?: string; placeholder?: string; empty?: string; heading?: string; line?: string; first?: boolean; last?: boolean };
    'hk-keys': { most?: number | string };
    'hk-chips': {};
    'hk-switch': { checked?: boolean; label?: string; disabled?: boolean };
    'hk-handle': { value?: string; name?: string; disabled?: boolean };
    'hk-fit': { values?: string; value?: string; 'data-menu-value'?: boolean | '' };
    'hk-cycle': { modes?: string; value?: string; label?: string };
    'hk-slider': { min?: number | string; max?: number | string; step?: number | string; value?: number | string; default?: number | string; unit?: string; label?: string; words?: string; stops?: string; mark?: boolean; bare?: boolean };
    'hk-field': {};
    'hk-number': { min?: number | string; max?: number | string; step?: number | string; decimals?: number | string; value?: number | string; default?: number | string; unit?: string; placeholder?: string; label?: string; required?: boolean };
    'hk-ring': { value?: number | string; halted?: boolean };
    'hk-color': { value?: string; label?: string };
    'hk-reset': { for?: string };
    'hk-sort': { value: string; first?: Order; order?: Order | 'none' };
    'hk-popover': { id: string; label?: string };
    'hk-menu': { id: string; label?: string; value?: string; order?: Order; facets?: 'one' | 'several' | 'three'; out?: string };
    'hk-filter': { menu: string; label: string };
    'hk-status': { menu: string; value?: string };
    'hk-sort-direction': { order?: Order; first?: Order; orders?: string };
    'hk-picks': { main?: boolean | '' };
    'hk-selection-bar': { for: string; hidden?: boolean };
    'hk-scrollbar': { arrows?: boolean | '' };
}
