// The top bar below its least (INTERFACE.md, On the desktop): what gives way, in the order the app
// names on the bar, each way whole, so nothing is ever partly cut. Past them the window's minimum
// width holds. The ways:
//   words   the place switch shows its icons alone, each word its tooltip
//   more    the icons at the end fold into one More button (⋮), two at its first step (one icon
//           for one gains nothing), then one more at each, in their turns; an icon marked
//           data-hk-stay never folds. Its menu names them in the bar's order, a link still a link
//   search  the field becomes a search icon, first at the end. Where the field is the search button,
//           the icon opens the search popup as the button does, and nothing unfolds; where it is an
//           address, pressed, the field opens across the bar, focused, until Esc (focus back on the
//           icon) or focus leaving it
// CSS cannot know when the bar's content no longer fits, so this measures it: on each change of the
// bar's width every way is undone, then taken one step at a time until the end column stands inside
// the bar.
//
// What gives way, and when, is the app's content, so the app writes it, the kit's default where it
// writes none (INTERFACE.md, What each part may vary): data-hk-give-way on the .hk-topbar names
// the ways in its order, some or all of them ("words more search" where it is not written, "none"
// for nothing); data-hk-fold="1" on the icon to fold first, "2" the next, and so on, those without
// one folding after them, the last first. This writes data-hk-gave, the ways in force,
// data-hk-folded on each folded icon, data-hk-searching while the field is open across the bar, and
// its own buttons, .hk-topbar-search and .hk-topbar-more, with the menu. A bar is fitted when its
// width changes and when fonts load; an app that changes what the bar holds calls fitTopBar(bar).
//
// The global search (INTERFACE.md, On the desktop): a button.hk-search.hk-opens in the bar's field,
// data-dialog naming its dialog.hk-search-popup, which stands outside the field (the field is hidden
// as it gives way). Pressed, it opens the popup (layers.js). Ctrl K (⌘K) opens it from any screen
// whose bar is shown — so not the reader, which has none — and / does too where nothing takes the
// keys; neither over another layer. Focus comes back to the button, or to its icon where the field
// gave way. What it finds, the app's rows, are chosen by ↓ ↑ and opened by Enter (below).

import { iconSvg } from './icons.js';
import { openDialog, quietFocus, topLayer } from './layers.js';
import { chooseFrom } from './choosing.js';

const bars = '.hk-topbar';
const ways = ['words', 'more', 'search'];
/** The kit's order, where the app writes none: the words first, the field, the app's first act, last. */
export const giveWayDefault = 'words more search';
let made = 0;

/** The ways the bar gives, in its order: the app's, or the kit's where it writes none. */
const orderOf = bar => (bar.dataset.hkGiveWay ?? giveWayDefault).split(/\s+/).filter(w => ways.includes(w));

/**
 * The icons that may fold, in the order they fold: those with a turn (data-hk-fold) by it, then
 * the rest from the end. An icon marked to stay is none of them.
 */
function foldOrder(bar) {
    const foldable = iconsOf(bar).filter(i => !i.hasAttribute('data-hk-stay'));
    const turn = i => Number(i.dataset.hkFold) || Infinity;
    return foldable.map((icon, at) => ({ icon, at })).sort((a, b) => turn(a.icon) - turn(b.icon) || b.at - a.at).map(x => x.icon);
}

/**
 * The bar's end column inside its padding: whether it all fits. The field open across the bar
 * stands over the bar's columns, which keep their places under it, so they are measured alike.
 */
function fits(bar) {
    const end = bar.querySelector(':scope > .hk-topbar-end');
    if (!end) return true;
    return end.getBoundingClientRect().right <= bar.getBoundingClientRect().right - parseFloat(getComputedStyle(bar).paddingRight) + 0.5;
}

/** The icons at the end the app wrote: not this file's buttons. */
const iconsOf = bar => [...bar.querySelectorAll(':scope > .hk-topbar-end > :not(.hk-topbar-more, .hk-topbar-search)')];
const wordsOf = el => el.getAttribute('aria-label') ?? el.textContent.trim();

/** This file's button at the end, made the first time it is needed. */
function own(bar, kind) {
    const end = bar.querySelector(':scope > .hk-topbar-end');
    let b = end.querySelector(`:scope > .hk-topbar-${kind}`);
    if (b) return b;
    b = document.createElement('button');
    b.className = `hk-icon-button hk-topbar-${kind}`;
    if (kind === 'more') {
        const id = `hk-topbar-more-${++made}`;
        b.setAttribute('aria-label', 'More');
        b.dataset.menu = id;
        b.innerHTML = iconSvg('more');
        const menu = document.createElement('hk-menu');
        menu.id = id;
        menu.setAttribute('label', 'More');
        bar.append(menu);
        menu.addEventListener('click', e => act(e, bar));
        // Drawn anew as it opens, so each item says what its icon says now (the screen shown).
        b.addEventListener('click', () => drawMenu(bar));
        end.append(b);
    } else {
        const field = bar.querySelector('.hk-topbar-field :is(.hk-opens, input)');
        b.setAttribute('aria-label', field?.getAttribute('aria-label') ?? 'Search');
        if (field?.matches('.hk-opens')) {
            b.setAttribute('aria-haspopup', 'dialog');
            if (field.hasAttribute('aria-keyshortcuts')) b.setAttribute('aria-keyshortcuts', field.getAttribute('aria-keyshortcuts'));
        }
        b.innerHTML = iconSvg('search');
        b.addEventListener('click', () => {
            const popup = popupOf(bar);
            if (popup) return openDialog(popup, b);
            bar.setAttribute('data-hk-searching', '');
            bar.querySelector('.hk-topbar-field input')?.focus();
        });
        end.prepend(b);
    }
    return b;
}

/** The More menu: an item for each folded icon, in the bar's order, a link where the icon is one. */
function drawMenu(bar) {
    const menu = bar.querySelector(':scope > hk-menu');
    const folded = iconsOf(bar).filter(i => i.hasAttribute('data-hk-folded'));
    menu.replaceChildren(...folded.map(icon => {
        const item = document.createElement(icon.localName === 'a' && icon.hasAttribute('href') ? 'a' : 'button');
        if (item.localName === 'a') item.href = icon.getAttribute('href');
        const svg = icon.querySelector('svg.hk-icon');
        item.innerHTML = (svg ? svg.outerHTML : '') + wordsOf(icon).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
        for (const a of ['aria-current']) if (icon.hasAttribute(a)) item.setAttribute(a, icon.getAttribute(a));
        item.hkIcon = icon;
        return item;
    }));
    // Drawn after the menu made its items theirs as it opened: made so again (a menu item's look,
    // its role, out of the Tab order).
    menu.sync();
}

/**
 * An item picked: its icon acts, as if pressed (the menu has closed first). A link opened in a new
 * tab (Ctrl, ⌘, Shift) is the browser's. An icon opening a list here opens it beside More.
 */
function act(e, bar) {
    const item = e.target instanceof Element && e.target.closest('a, button');
    const icon = item?.hkIcon;
    if (!icon || (item.localName === 'a' && (e.ctrlKey || e.metaKey || e.shiftKey))) return;
    e.preventDefault();
    const list = icon.dataset.menu && document.getElementById(icon.dataset.menu);
    const more = bar.querySelector('.hk-topbar-more');
    if (list?.openAt) list.openAt({ anchor: more, align: 'end' }, more);
    else icon.click();
}

/** Shows the bar in this state: words given way or not, how many icons folded, the field an icon. */
function show(bar, state) {
    const gave = ways.filter(w => (w === 'more' ? state.folded > 0 : state[w]));
    if (gave.length) bar.setAttribute('data-hk-gave', gave.join(' ')); else bar.removeAttribute('data-hk-gave');
    for (const a of bar.querySelectorAll(':scope > .hk-topbar-start .hk-place-switch > a')) {
        if (state.words) { if (!a.hasAttribute('data-tip')) { a.dataset.tip = a.textContent.trim(); a.dataset.hkTipWords = ''; } }
        else if (a.hasAttribute('data-hk-tip-words')) { a.removeAttribute('data-tip'); a.removeAttribute('data-hk-tip-words'); }
    }
    const folding = new Set(foldOrder(bar).slice(0, state.folded));
    for (const i of iconsOf(bar)) i.toggleAttribute('data-hk-folded', folding.has(i));
    // Its own buttons, once made, are kept and hidden, so one with focus keeps it through a fitting.
    for (const [kind, on] of [['more', state.folded > 0], ['search', state.search]]) {
        const b = on ? own(bar, kind) : bar.querySelector(`:scope > .hk-topbar-end > .hk-topbar-${kind}`);
        if (b) b.hidden = !on;
    }
}

/** The bar fitted to its width: every way undone, then taken step by step, in its order, until it fits. */
export function fitTopBar(bar) {
    const order = orderOf(bar);
    const foldable = foldOrder(bar).length;
    const steps = order.flatMap(w => (w === 'more' ? Array.from({ length: Math.max(0, foldable - 1) }, (_, k) => s => { s.folded = k + 2; }) : [s => { s[w] = true; }]));
    const state = { words: false, folded: 0, search: false };
    show(bar, state);
    for (const step of steps) {
        if (fits(bar)) break;
        step(state);
        show(bar, state);
    }
    // The field back in its place: open across the bar no longer, its icon's focus on the field (the
    // search button, or the address).
    if (!state.search) {
        bar.removeAttribute('data-hk-searching');
        if (document.activeElement?.matches('.hk-topbar-search')) bar.querySelector('.hk-topbar-field :is(.hk-opens, input)')?.focus();
    }
}

/** The bar's search popup, where its field is the search button: the dialog it names. */
function popupOf(bar) {
    const button = bar.querySelector('.hk-topbar-field .hk-opens[data-dialog]');
    const popup = button && document.getElementById(button.dataset.dialog);
    return popup instanceof HTMLDialogElement ? popup : null;
}

/** Whether keys pressed on `el` are typed into it: / is a character there, not a shortcut. */
const takesKeys = el => el instanceof Element && (el.matches('textarea, select, [contenteditable]:not([contenteditable="false"])')
    || (el.matches('input') && !['checkbox', 'radio', 'button', 'submit', 'reset', 'range', 'color', 'file'].includes(el.type)));

// Ctrl K (⌘K), or / where nothing takes the keys: the search popup of the bar shown, over no layer.
addEventListener('keydown', e => {
    if (e.defaultPrevented || e.altKey || e.repeat) return;
    const chord = (e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'k';
    const slash = e.key === '/' && !e.ctrlKey && !e.metaKey && !takesKeys(e.target);
    // Over the popup itself, Ctrl K is still the search's: its field keeps focus, the browser's own
    // Ctrl K (its address bar) is not taken.
    const top = topLayer();
    if (chord && top?.matches('.hk-search-popup')) { e.preventDefault(); top.querySelector('.hk-search > input')?.focus(); return; }
    if ((!chord && !slash) || top) return;
    const bar = [...document.querySelectorAll(bars)].find(b => popupOf(b) && b.checkVisibility());
    if (!bar) return;
    e.preventDefault();
    const button = bar.querySelector('.hk-topbar-field .hk-opens');
    const icon = bar.querySelector(':scope > .hk-topbar-end > .hk-topbar-search');
    openDialog(popupOf(bar), button.checkVisibility() ? button : icon && !icon.hidden ? icon : button);
});

// What the popup finds (H5, items 3 and 20): the app writes into its list in a layer (.hk-in-layer)
// groups of rows (a div role=listbox, each row div.hk-row role=option), a heading line over each
// where it has one. Its field over them keeps the one key model of a field over a list
// (choosing.js): ↓ ↑ choose a row, shaded with ↵ at its end; Enter acts on the chosen row: its
// [data-hk-act] where the popup is a picker (each row's one action), else its .hk-row-main, which
// opens it. With none chosen Enter confirms the words (the owner, 2026-11-23, item 13a: as
// Manhwara's): the link in the list's foot, the app's search page with them, where there is one
// (.hk-list-foot > a, its count before it); else the field is left for the popup, ↓ ↑ choosing
// still. Wired as its field first takes focus.
const fieldOf = popup => popup.querySelector(':scope > .hk-search > input');
const foundRows = popup => [...popup.querySelectorAll(':scope > .hk-in-layer .hk-row[role="option"]')].filter(r => r.checkVisibility());
const actOf = row => row.querySelector('[data-hk-act]') ?? row.querySelector('.hk-row-main');
const searchPageOf = popup => [...popup.querySelectorAll(':scope > .hk-in-layer > .hk-list-foot > a')].find(a => a.checkVisibility());
document.addEventListener('focusin', e => {
    const popup = e.target instanceof Element && e.target.closest('.hk-search-popup');
    if (!popup || e.target !== fieldOf(popup)) return;
    chooseFrom(e.target, { within: popup, controls: popup.querySelector(':scope > .hk-in-layer') ?? popup, row: '.hk-in-layer .hk-row[role="option"]',
        rows: () => foundRows(popup), act: row => actOf(row)?.click(), confirm: () => { const page = searchPageOf(popup); page?.click(); return !!page; } });
});

// The field open across the bar closes when focus leaves it; Esc closes it, focus back on its icon
// with no ring (before the search field's own Esc, which only leaves it).
document.addEventListener('focusout', e => {
    const bar = e.target instanceof Element && e.target.closest('.hk-topbar[data-hk-searching]');
    if (bar && !bar.querySelector('.hk-topbar-field').contains(e.relatedTarget)) bar.removeAttribute('data-hk-searching');
});
addEventListener('keydown', e => {
    const bar = e.key === 'Escape' && e.target instanceof Element && e.target.closest('.hk-topbar[data-hk-searching]');
    if (!bar || e.target.closest('[popover], dialog')) return;
    bar.removeAttribute('data-hk-searching');
    const icon = bar.querySelector('.hk-topbar-search');
    if (icon) quietFocus(icon);
}, true);

const watched = new WeakSet();
const resized = new ResizeObserver(entries => { for (const e of entries) fitTopBar(e.target); });
function watchAll() {
    for (const bar of document.querySelectorAll(bars)) if (!watched.has(bar)) { watched.add(bar); resized.observe(bar); }
}
const refit = () => { for (const bar of document.querySelectorAll(bars)) fitTopBar(bar); };
function start() {
    watchAll();
    new MutationObserver(watchAll).observe(document.documentElement, { childList: true, subtree: true });
    document.fonts?.addEventListener('loadingdone', refit);
    document.fonts?.ready.then(refit);
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true }); else start();
