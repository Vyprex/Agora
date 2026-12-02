// The layers over a screen — menus, panels, dialogs — as one stack (INTERFACE.md, *Moving
// around*). Esc, Back (the browser's, the mouse's back button), a click outside or Cancel closes
// the topmost layer alone, never the one beneath it, and focus returns to what opened it; a
// layer opened from a layer goes back to that layer. A click outside a menu or panel also does
// what it was aimed at. A screen never handles any of this itself.
//
// Menus and panels stand in the browser's top layer (popover="manual"), so no parent's overflow
// or transform clips them and each one opened later stands over the one before; a dialog is a
// native <dialog> opened modal, so the page beneath can be neither clicked nor tabbed into.
// Each layer opened adds one entry to the browser's history, and Back takes it away: the URL
// does not change, so a router that reads the location on popstate stays where it is.
//
// Inside a layer, a part that spends Esc itself (the search field emptying, a slider's typed
// value) calls preventDefault on it, and the stack leaves it be.
//
// The message after a change (say) is no layer: it stands over the screen, takes no history entry
// and closes on nothing but its own time, its Undo or its ×.

import { iconSvg, orderIcon } from './icons.js';
import { chooseFrom } from './choosing.js';

const escapeAttr = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

const say = (el, type, value) => el.dispatchEvent(new CustomEvent(type, { bubbles: true, detail: { value } }));
/** A property set before its element was defined is a plain one hiding the setter: given to the setter. */
const upgrade = (el, ...names) => { for (const n of names) if (Object.hasOwn(el, n)) { const v = el[n]; delete el[n]; el[n] = v; } };
const define = (name, cls) => { if (!customElements.get(name)) customElements.define(name, cls); };
const edge = 8, gap = 6;

/** The layers open, the lowest first: { el, kind: 'menu' | 'panel' | 'dialog', opener, onClose }. */
const stack = [];

/** The topmost layer's element, or null. */
export const topLayer = () => stack.at(-1)?.el ?? null;
/** Whether `el` is an open layer. */
export const isOpen = el => stack.some(l => l.el === el);
/** Whether the layer `el` was opened with the pointer rather than a key. */
export const openedByPointer = el => stack.find(l => l.el === el)?.byPointer ?? false;

// --- Focus without its ring --------------------------------------------------------------------
// Focus put back (a layer closed, a question in the selection bar left or answered, the bar gone)
// is quiet: no keyboard ring, though the browser would draw one after the Esc or Enter that put it
// there, opened by the pointer or by a key alike. The first key pressed on it (Tab, an arrow)
// brings the ring back. A layer opened with the pointer also takes focus quietly into itself.
let lastInput = 'key';
addEventListener('pointerdown', () => { lastInput = 'pointer'; }, true);
addEventListener('keydown', e => { if (e.key !== 'Escape') lastInput = 'key'; }, true);
/**
 * Focuses `el` without the keyboard's ring until a key is pressed on it; Shift, Ctrl, Alt or ⌘
 * alone are not such a key (Shift is held for Shift-click).
 */
export function quietFocus(el) {
    el.setAttribute('data-hk-quiet', '');
    const loud = e => {
        if (e.type === 'keydown' && ['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
        el.removeAttribute('data-hk-quiet'); el.removeEventListener('blur', loud); el.removeEventListener('keydown', loud);
    };
    el.addEventListener('blur', loud);
    el.addEventListener('keydown', loud);
    el.focus({ preventScroll: true });
}

// --- History: one entry per layer, the operations kept in order -------------------------------
// history.back() is answered later by a popstate; a layer opened meanwhile pushes its entry only
// once that answer has come, or the entry it pushed would be the one taken away.
let chain = Promise.resolve();
let awaitingPop = null;
const historyStep = op => { chain = chain.then(op, op); };
const pushEntry = depth => historyStep(() => history.pushState({ ...(history.state ?? {}), hkLayer: depth }, ''));
const popEntry = () => historyStep(() => new Promise(done => {
    if ((history.state?.hkLayer ?? 0) === 0) return done();
    const timer = setTimeout(() => { awaitingPop = null; done(); }, 1000);
    awaitingPop = () => { clearTimeout(timer); awaitingPop = null; done(); };
    history.back();
}));
// Reloaded on a layer's entry, no layer is open: the entry counts as none.
if (history.state?.hkLayer) history.replaceState({ ...history.state, hkLayer: 0 }, '');
addEventListener('popstate', e => {
    if (awaitingPop) return awaitingPop();
    // Back (or Forward) by the owner: close the layers above the depth now reached.
    const depth = e.state?.hkLayer ?? 0;
    while (stack.length > depth) close(stack.at(-1).el, 'back', { fromHistory: true });
});

/**
 * Opens `el` as the topmost layer. `opener` is what focus returns to (by default what has it now);
 * `kind` 'dialog' opens a <dialog> modal, 'menu' and 'panel' show a popover. `onClose(reason)` is
 * called once it has closed: 'pick', 'done' (closed by the app), or the owner leaving it —
 * 'escape', 'back', 'outside', 'cancel', 'away' (what it stands beside scrolled away, or the window
 * resized under a right-click menu). `anchor` is what a menu or panel stands beside: it goes when
 * that scrolls away, and `reposition` places it again when the window is resized.
 */
export function open(el, { kind = 'panel', opener = document.activeElement, anchor = null, reposition = null, onClose } = {}) {
    if (isOpen(el)) return;
    const at = anchor?.getBoundingClientRect();
    stack.push({ el, kind, opener: opener instanceof HTMLElement ? opener : null, onClose, anchor, reposition, at: at && [at.left, at.top], byPointer: lastInput === 'pointer' });
    if (kind === 'dialog') { el.showModal(); pastTheHead(el); caretAtEnd(el); }
    else { if (!el.hasAttribute('popover')) el.setAttribute('popover', 'manual'); el.showPopover(); }
    pushEntry(stack.length);
}

/**
 * A dialog's head is its frame: the browser puts focus on its × as the first control, where Enter
 * would close what was just opened. Focus goes to the first control past the head instead.
 */
function pastTheHead(dialog) {
    if (!document.activeElement?.closest('.hk-dialog-head')) return;
    [...dialog.querySelectorAll('input, select, textarea, button, a[href], [tabindex]:not([tabindex="-1"])')]
        .find(c => !c.closest('.hk-dialog-head') && !c.disabled && c.checkVisibility())?.focus({ preventScroll: true });
}

/**
 * A text field that has focus as its layer opens has the caret after its text, as a rename asks:
 * typing adds to the name, Backspace takes from its end. The browser puts the caret at the start.
 */
function caretAtEnd(layer) {
    const field = document.activeElement;
    if (layer.contains(field) && field.matches('input:not([type]), input[type="text"], input[type="search"], textarea')) {
        const end = field.value.length;
        field.setSelectionRange(end, end);
    }
}

/** Closes `el` and every layer opened from it, then gives focus back to what opened it. */
export function close(el, reason = 'done', { fromHistory = false } = {}) {
    const at = stack.findIndex(l => l.el === el);
    if (at < 0) return;
    for (const layer of stack.splice(at).reverse()) {
        if (layer.kind === 'dialog') layer.el.close(); else if (layer.el.matches(':popover-open')) layer.el.hidePopover();
        if (!fromHistory) popEntry();
        const focusIn = document.activeElement;
        // A closed <dialog> has given focus back to its opener itself, with the ring after an Esc.
        if (layer.opener?.isConnected && (!focusIn || focusIn === document.body || focusIn === layer.opener || layer.el.contains(focusIn) || !focusIn.isConnected)) quietFocus(layer.opener);
        layer.onClose?.(reason);
    }
}

// --- Closing the topmost alone -----------------------------------------------------------------

// Esc, last of all: a part inside the layer that spends Esc first calls preventDefault.
addEventListener('keydown', e => {
    if (e.key !== 'Escape' || e.defaultPrevented || !stack.length) return;
    e.preventDefault();
    close(topLayer(), 'escape');
});
// A dialog's own close request (Esc where the keydown did not reach us) goes through the stack too.
document.addEventListener('cancel', e => {
    if (!(e.target instanceof HTMLDialogElement) || !isOpen(e.target)) return;
    e.preventDefault();
    if (topLayer() === e.target) close(e.target, 'escape');
}, true);

/** Whether a press at (x, y) on `target` is inside the layer `el` (a dialog's backdrop is not). */
const inside = (el, target, x, y) => {
    if (!el.contains(target)) return false;
    if (target !== el || !(el instanceof HTMLDialogElement)) return true;
    const r = el.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
};
// A press outside the topmost layer closes it. A press outside a menu or panel then goes on to what
// it lands on, as if nothing had been open: another menu's button opens that menu, a field takes the
// caret, a button acts. It goes no further when it lands on what opened the layer (that
// only closes it, as its toggle would), or outside the layer beneath too, which stays open and is
// not pressed through. A press on a dialog's dimmed screen lands on the dialog itself, the screen
// beneath out of reach while it is open (modal): it closes the dialog and presses nothing there.
// Gone on into nothing that takes focus, focus stays where closing put it.
let spend = false, refocus = null;
addEventListener('pointerdown', e => {
    const top = stack.at(-1);
    if (!top || inside(top.el, e.target, e.clientX, e.clientY)) return;
    const below = stack.at(-2);
    const through = !top.opener?.contains(e.target) && (!below || inside(below.el, e.target, e.clientX, e.clientY));
    close(top.el, 'outside');
    if (through) { refocus = top.opener; return; }
    e.preventDefault();
    e.stopPropagation();
    // A right-click outside a menu still opens the menu where it lands, as the system's own do.
    spend = e.button === 0;
}, true);
for (const type of ['mousedown', 'mouseup', 'click']) addEventListener(type, e => {
    if (type === 'mousedown' && refocus) {
        const back = refocus;
        refocus = null;
        // After the press's own default, which takes focus to what it landed on or drops it.
        setTimeout(() => { if ((!document.activeElement || document.activeElement === document.body) && back.isConnected) quietFocus(back); });
    }
    if (!spend) return;
    e.preventDefault();
    e.stopPropagation();
    if (type === 'click') spend = false;
}, true);
addEventListener('pointerup', () => setTimeout(() => { spend = false; refocus = null; }), true);

// A menu or panel goes when what it stands beside scrolls away — scrolled, not merely a scroll
// event, which can arrive a frame after it opened. Leaving the window closes nothing: the owner
// comes back to what was left. A dialog stays.
const moved = l => {
    if (!l.anchor?.isConnected) return true;
    const r = l.anchor.getBoundingClientRect();
    return Math.abs(r.left - l.at[0]) >= 1 || Math.abs(r.top - l.at[1]) >= 1;
};
const away = (keep = () => false) => {
    while (stack.length && stack.at(-1).kind !== 'dialog' && !keep(stack.at(-1))) close(topLayer(), 'away');
};
document.addEventListener('scroll', e => away(l => l.el.contains(e.target) || !moved(l)), true);
// Resized, a menu or panel is placed again beside what it stands beside; one opened at a
// right-click, whose point means nothing in the new window, goes.
addEventListener('resize', () => {
    away(l => Boolean(l.reposition));
    for (const l of stack) if (l.reposition) {
        l.reposition();
        const r = l.anchor.getBoundingClientRect();
        l.at = [r.left, r.top];
    }
});

// --- Where a menu or panel opens ---------------------------------------------------------------

/**
 * Places `el` (position: fixed) where there is room, never off the window. Beside an `anchor`: under
 * it, its start on the anchor's start — or its end on the anchor's end where there is no room to
 * the right, and above it where there is none below; with `align: 'end'` (what stands at a line's
 * end), its end on the anchor's end unless there is no room to the left. At a `point` (a
 * right-click): its corner there, turned left or up where there is no room. With no room either
 * way it takes the side with more and scrolls inside. Beside a column (`beside`, a rail): past its
 * end, its top at the anchor's top, or its foot at the anchor's foot where there is no room below.
 */
export function place(el, { anchor, point, align = 'start', beside = null }) {
    el.style.maxHeight = '';
    el.style.left = '0px'; el.style.top = '0px';
    const w = el.offsetWidth, vw = document.documentElement.clientWidth, vh = innerHeight;
    let h = el.offsetHeight, x, y, side;
    if (anchor && beside) {
        const a = anchor.getBoundingClientRect();
        x = beside.getBoundingClientRect().right + gap;
        side = a.top + h <= vh - edge ? 'down' : 'up';
        h = Math.min(h, vh - 2 * edge);
        y = side === 'down' ? a.top : a.bottom - h;
    } else if (anchor) {
        const a = anchor.getBoundingClientRect();
        if (align === 'end') x = a.right - w >= edge ? a.right - w : a.left;
        else x = a.left + w <= vw - edge ? a.left : a.right - w;
        const below = vh - edge - (a.bottom + gap), above = a.top - gap - edge;
        side = h <= below || below >= above ? 'down' : 'up';
        h = Math.min(h, side === 'down' ? below : above);
        y = side === 'down' ? a.bottom + gap : a.top - gap - h;
    } else {
        x = point.x + w <= vw - edge ? point.x : point.x - w;
        side = point.y + h <= vh - edge ? 'down' : 'up';
        y = side === 'down' ? point.y : point.y - h;
        h = Math.min(h, vh - 2 * edge);
    }
    if (h < el.offsetHeight) el.style.maxHeight = h + 'px';
    el.style.left = Math.round(Math.max(edge, Math.min(x, vw - edge - w))) + 'px';
    el.style.top = Math.round(Math.max(edge, Math.min(y, vh - edge - h))) + 'px';
    el.dataset.side = side;
}

// --- What scrolls around a list -------------------------------------------------------------------

/** The part that scrolls around a list: the nearest box with its own scrolling, else the page. */
export function scrollerOf(el) {
    for (let p = el.parentElement; p; p = p.parentElement) {
        const y = getComputedStyle(p).overflowY;
        if ((y === 'auto' || y === 'scroll') && p.scrollHeight > p.clientHeight) return p;
    }
    return document.scrollingElement;
}

/** Where a list shows its rows: inside its scroller, below a head that stays at its top. */
export function shownPartOf(list, scroller) {
    const r = scroller === document.scrollingElement ? { top: 0, bottom: innerHeight } : scroller.getBoundingClientRect();
    const head = list.querySelector('.hk-list-head');
    const headBottom = head ? head.getBoundingClientRect().bottom : 0;
    return { top: Math.max(0, r.top, headBottom), bottom: Math.min(innerHeight, r.bottom) };
}

// --- Menus and panels ----------------------------------------------------------------------------

/** What opens a menu or panel: a button naming it in data-menu, or a row in data-context-menu. */
const target = id => { const el = id && document.getElementById(id); return el instanceof HkPopover ? el : null; };
/**
 * Where a menu opens from its opener: beside the opener; a sort group's, beside the group, whose
 * room is the longest name's, so the menu stays put as the name changes — its end on the group's
 * end, or its start on its start where the group starts a line (.hk-start); a head row's sort
 * menu, at the row's end, its end on the button's; a list from a block at a rail's foot, beside
 * the rail (from an icon at a top bar's end, its end on the icon's, as there is no room to the right).
 */
const besideOpener = opener => {
    if (opener.matches('.hk-rail-foot > *')) return { anchor: opener, beside: opener.closest('.hk-rail') };
    const group = opener.closest('.hk-sort-group');
    if (group) return { anchor: group, align: group.classList.contains('hk-start') ? 'start' : 'end' };
    if (opener.matches('hk-filter[panel] > .hk-chip')) return { anchor: opener, align: 'end' };
    return { anchor: opener, align: opener.matches('.hk-list-head > .hk-sort-menu') ? 'end' : 'start' };
};

document.addEventListener('click', e => {
    const opener = e.target instanceof Element && e.target.closest('[data-menu]');
    const layer = opener && target(opener.dataset.menu);
    if (!layer) return;
    if (isOpen(layer)) close(layer, 'cancel'); else layer.openAt(besideOpener(opener), opener);
});
document.addEventListener('contextmenu', e => {
    const row = e.target instanceof Element && e.target.closest('[data-context-menu]');
    const layer = row && target(row.dataset.contextMenu);
    if (!layer || e.shiftKey) return;
    e.preventDefault();
    if (isOpen(layer)) close(layer, 'cancel');
    layer.openAt({ point: { x: e.clientX, y: e.clientY }, row }, row.matches(':focus-within') ? document.activeElement : row);
});
// The menu key, or Shift+F10, on a row with a context menu opens it there.
document.addEventListener('keydown', e => {
    if (!(e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey)) || !(e.target instanceof Element)) return;
    const row = e.target.closest('[data-context-menu]');
    const layer = row && target(row.dataset.contextMenu);
    if (!layer) return;
    e.preventDefault();
    const r = e.target.getBoundingClientRect();
    layer.openAt({ point: { x: r.left + Math.min(24, r.width / 2), y: r.top + r.height / 2 }, row }, e.target);
});

/**
 * <hk-popover id="bell-list" label="New chapters">…</hk-popover>: a panel opened from a button with
 * data-menu="bell-list", holding anything; a press inside it does not close it. `leave` when the
 * owner closes it.
 */
class HkPopover extends HTMLElement {
    connectedCallback() {
        this.classList.add(this.kind === 'menu' ? 'hk-menu' : 'hk-popover');
        this.setAttribute('popover', 'manual');
        if (this.getAttribute('label')) this.setAttribute('aria-label', this.getAttribute('label'));
        this.syncOpeners();
        // A filter's chip drawn before its menu or panel learns now what it opens.
        if (this.id) for (const f of document.querySelectorAll(`hk-filter[menu="${CSS.escape(this.id)}"]`)) f.sync?.();
    }
    get kind() { return 'panel'; }
    get openers() { return this.id ? [...document.querySelectorAll(`[data-menu="${CSS.escape(this.id)}"]`)] : []; }
    syncOpeners(expanded = false) {
        for (const b of this.openers) {
            b.setAttribute('aria-haspopup', this.kind === 'menu' ? 'menu' : 'dialog');
            expand(b, expanded);
            if (this.id) b.setAttribute('aria-controls', this.id);
        }
    }
    /** Opens it beside `anchor` or at `point` (on `row`, which it goes with); focus returns to `opener`. */
    openAt(where, opener = document.activeElement) {
        open(this, { kind: this.kind, opener, anchor: where.anchor ?? where.row, reposition: where.anchor ? () => place(this, where) : null, onClose: reason => { this.syncOpeners(false); this.closed(reason); } });
        place(this, where);
        // Expanded: the button it opened from, where one menu serves many (a row's ⋮, each status picker).
        const openers = this.openers, from = openers.includes(opener) ? [opener] : openers;
        this.syncOpeners(false);
        if (where.anchor) for (const b of from) expand(b, true);
        this.opened();
    }
    close(reason = 'done') { close(this, reason); }
    /** Opened by a key, focus goes to its first control (a link too: a row of the bell's list before its act); by the pointer, to the layer itself, nothing lit. */
    opened() {
        if (openedByPointer(this)) { this.tabIndex = -1; this.focus({ preventScroll: true }); return; }
        this.querySelector('[autofocus], input, a[href], button:not([aria-disabled="true"])')?.focus({ preventScroll: true });
    }
    closed(reason) { if (reason !== 'pick' && reason !== 'done') say(this, 'leave', reason); }
}
define('hk-popover', HkPopover);

/**
 * <hk-menu id="sort" label="Sort" value="added"><button data-value="added">Recently added</button>…</hk-menu>:
 * one of many, opened from a button showing the current value (data-menu="sort"); the current one
 * is marked, a pick says `change` and closes it. An hk-fit marked data-menu-value inside the
 * button shows the value, as wide as the longest, so a pick never resizes the button.
 *
 * Without `value` it is a menu of actions on one thing: each item is a button the app gives its own
 * click; the menu closes first, so an item that opens a dialog returns focus, when that closes, to
 * what opened the menu. The same menu opens from a row's ⋮ and on a right-click on the row
 * (data-context-menu="<id>" on the row). An <hr> divides it; a heading is .hk-menu-head;
 * class="danger" marks what destroys; an item that would do nothing now is aria-disabled with a
 * data-tip saying why. Arrow keys, Home and End move through it, a letter to the next item
 * starting with it; Tab leaves it.
 *
 * With `order` too ("ascending" or "descending") it is a sort menu: its items the sorts, then, under
 * a hairline, a group of the two orders of the sort chosen, the menu's own (.hk-sort-orders, drawn
 * by it), named from that item's data-orders, its own order first ("Newest first|Oldest first"),
 * else Ascending and Descending; the current one shaded. A sort picked comes in its own order (its
 * data-first, ascending unless said); the current one picked again stays as it is; an order picked
 * turns the list to it. A sort whose data-orders names one shows that one, greyed. It says `sort`
 * (detail: { value, order }) for each pick that changes either, as hk-sort does. Its button holds a
 * .hk-sort-sign, where the menu draws the order's arrow, then the value ([data-menu-value]), then ⌄;
 * its aria-label the sort and the order. In a .hk-sort-group the menu keeps, before the button, a
 * hidden copy of it at the longest name (.hk-sort-room), the group's room, so the line wraps on that.
 *
 * With `facets` ("one" or "several") it is a filter's menu of facets, opened from an hk-filter:
 * each item its count at its end (<span class="hk-count">), `value` the picked ones joined by "|".
 * "one": each item one of the menu's, with no tick room, the picked in the accent; a pick picks it
 * alone, or unpicks it, and closes the menu. "several": each item ticks (✓ in a room of its own); a
 * pick ticks or unticks it and the menu stays open, its items in columns by --hk-menu-columns. Either says `change` (detail: { value: [the picked] }).
 * "three" (H6): as several, and a pick goes off → ticked → left out → off; left out, aria-checked
 * "mixed", a × in the ✓'s room, the words struck through in the muted grey, its name read with
 * ", left out"; `out` the left out joined by "|", and `change` says { value: { in, out } }. A
 * facet of one's own ticks as in several. A facet that would
 * leave nothing (a count of 0) is aria-disabled with the app's data-tip. A search field
 * (label.hk-search) at its head, for a set too long to list, takes focus on opening, ↓ leaving it
 * for the facets; the app writes the facets found, and the menu takes them as they come.
 *
 * A value of one's own under the facets: a facet <button data-own="{n}+ chapters"> holding only
 * its count, then an <hk-slider>. The menu writes the facet's words from the slider's value as it
 * moves, its value "own:{n}", and says `slide` (detail: { value: n }) for the app to write the
 * count; let go (or moved by a key), the slider picks it, the menu staying open. Ticked while a
 * value of its own is picked, the chip naming that value; picked again, or the chip's ×, clears
 * it. The menu's value set to "own:{n}" moves the slider there. ↑↓ step off the slider; ←→, Page
 * Up/Down, Home and End move it. The slider is bare (<hk-slider bare>: no value box, no reset),
 * set in to the facets' words by the --hk-slider-inset the menu hands it.
 */
/** A sort menu item's own order. */
const firstOf = item => (item.dataset.first === 'descending' ? 'descending' : 'ascending');
const otherOrder = o => (o === 'ascending' ? 'descending' : 'ascending');
/**
 * A sort's orders, its own first: [order, words] each, from its data-orders ("Newest first|Oldest
 * first"), else Ascending and Descending; one name, one order.
 */
const ordersOf = item => {
    const own = firstOf(item), names = (item.dataset.orders ?? '').split('|').filter(Boolean);
    const words = { ascending: 'Ascending', descending: 'Descending' };
    if (names.length === 1) return [[own, names[0]]];
    return [[own, names[0] ?? words[own]], [otherOrder(own), names[1] ?? words[otherOrder(own)]]];
};
const lowerFirst = s => s.charAt(0).toLowerCase() + s.slice(1);
/** A facet menu's picked values, from its `value`. */
const valuesOf = menu => (menu.getAttribute('value') ?? '').split('|').filter(Boolean);
/**
 * A facet left out: its words struck through, its count not. The words are the app's bare text,
 * which the kit never moves (a framework holds those nodes), and a strike on the facet reaches its
 * count too (measured, 11-24), so they are struck as a highlight (::highlight(hk-left-out)): ranges
 * over the facet's own text, the DOM unchanged.
 */
const struckRanges = new WeakMap();
const strike = (b, on) => {
    if (!globalThis.CSS?.highlights) return;
    let h = CSS.highlights.get('hk-left-out');
    if (!h) { h = new Highlight(); CSS.highlights.set('hk-left-out', h); }
    for (const r of struckRanges.get(b) ?? []) h.delete(r);
    struckRanges.delete(b);
    if (!on) return;
    const ranges = [...b.childNodes].filter(n => n.nodeType === Node.TEXT_NODE && n.textContent.trim()).map(n => { const r = new Range(); r.selectNode(n); return r; });
    for (const r of ranges) h.add(r);
    struckRanges.set(b, ranges);
};
/** A facet menu's left out values (three states), from its `out`. */
const outOf = menu => (menu.getAttribute('out') ?? '').split('|').filter(Boolean);
/** Whether a button in a menu is a control's the menu holds: inside a field, or inside an hk-* element. */
const heldIn = (button, menu) => {
    for (let e = button.parentElement; e && e !== menu; e = e.parentElement) if (e.localName === 'label' || e.localName.startsWith('hk-')) return true;
    return false;
};
/** An item's words, its count left out. */
const wordsOf = item => [...item.childNodes].filter(n => !(n instanceof Element && n.matches('.hk-count, .hk-icon, .hk-facet-out'))).map(n => n.textContent).join('').trim();
/** A facet of a value of one's own: the hk-slider after it, or null. */
const sliderOf = item => { const s = item?.nextElementSibling; return item?.hasAttribute('data-own') && s?.localName === 'hk-slider' ? s : null; };
const ownValue = v => v.startsWith('own:');
/** A slider's value, read from its attribute, so it holds before hk-slider is defined. */
const slid = slider => { const v = parseFloat(slider.getAttribute('value')); return Number.isFinite(v) ? v : parseFloat(slider.getAttribute('min')) || 0; };
const ownWords = (item, n) => item.dataset.own.replaceAll('{n}', String(n));

class HkMenu extends HkPopover {
    static observedAttributes = ['value', 'order', 'facets', 'out'];
    get kind() { return 'menu'; }
    connectedCallback() {
        upgrade(this, 'facets', 'values', 'value', 'order', 'out');
        super.connectedCallback();
        this.setAttribute('role', 'menu');
        if (!this.wired) {
            this.wired = true;
            // Capture: the menu is closed before the item's own click runs.
            this.addEventListener('click', e => {
                const item = this.itemOf(e.target);
                if (!item) return;
                if (this.facets) {
                    // A facet of one's own is picked while any value of its own is.
                    const v = item.dataset.value, was = valuesOf(this), own = Boolean(sliderOf(item));
                    const has = own ? was.some(ownValue) : was.includes(v), rest = was.filter(x => (own ? !ownValue(x) : x !== v));
                    if (this.facets === 'three' && !own) {
                        // Off → ticked → left out → off.
                        const out = outOf(this), left = out.includes(v);
                        const now = has || left ? rest : [...rest, v], nowOut = has ? [...out, v] : out.filter(x => x !== v);
                        this.setAttribute('out', nowOut.join('|'));
                        this.setAttribute('value', now.join('|'));
                        say(this, 'change', { in: now, out: nowOut });
                        return;
                    }
                    const now = this.facets !== 'one' ? (has ? rest : [...rest, v]) : has ? [] : [v];
                    if (this.facets === 'one') close(this, 'pick');
                    this.setAttribute('value', now.join('|'));
                    say(this, 'change', this.told(now));
                    return;
                }
                close(this, 'pick');
                // A link item goes once the menu's entry is taken back: left to the link, its entry
                // came first and the menu's Back then took it away, the address unmoved (11-28). With
                // a key held, or a link for another window or a download, the browser's.
                if (item.localName === 'a' && !(e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) && !item.target && !item.hasAttribute('download')) {
                    e.preventDefault();
                    const to = item.href;
                    historyStep(() => location.assign(to));
                    return;
                }
                if (this.hasAttribute('order')) {
                    // An order: the sort kept, turned to it. Another sort: in its own order. The current one: as it is.
                    const order = item.dataset.order ?? (item.dataset.value !== this.value ? firstOf(item) : this.order);
                    const value = item.dataset.order ? this.value : item.dataset.value;
                    if (value === this.value && order === this.order) return;
                    this.value = value;
                    this.order = order;
                    this.dispatchEvent(new CustomEvent('sort', { bubbles: true, detail: { value, order } }));
                } else if (this.hasAttribute('value') && item.hasAttribute('data-value') && item.dataset.value !== this.value) { this.value = item.dataset.value; say(this, 'change', this.value); }
            }, true);
            this.addEventListener('keydown', e => this.key(e));
            // Facets the app writes as they are found (a field's names) are taken as they come, and
            // a slider's value however it moves.
            if (this.facets) new MutationObserver(() => this.sync()).observe(this, { childList: true, subtree: true, attributes: true, attributeFilter: ['value'] });
            // What it holds says change of its own (the field, on leaving it): not the menu's, which an
            // app listening on the menu would take for a pick. Stopped on its way down, so no listener
            // on the menu hears it, whenever it was added. A slider's own events inside it go on: the
            // slider stops them itself and says its change, which picks a facet of one's own.
            if (this.facets) this.addEventListener('change', e => {
                if (e.target === this || (e.target instanceof Element && e.target.parentElement?.closest('hk-slider'))) return;
                e.stopImmediatePropagation();
                const item = this.ownOf(e.target);
                if (item) this.pickOwn(item);
            }, { capture: true });
            // A slider of one's own moving: its facet's words follow, and the app is told, for the count.
            if (this.facets) this.addEventListener('input', e => {
                if (!this.ownOf(e.target)) return;
                this.sync();
                say(this, 'slide', slid(e.target));
            });
        }
        this.followOwn();
        this.sync();
        // Status pickers drawn before their menu learn now what their value is called.
        if (this.id) for (const p of document.querySelectorAll(`hk-status[menu="${CSS.escape(this.id)}"]`)) p.sync?.();
    }
    /** The facet of one's own whose slider `node` is, or null. */
    ownOf(node) { return node instanceof Element && node.localName === 'hk-slider' ? this.items.find(b => sliderOf(b) === node) ?? null : null; }
    /** The slider let go: its value picked, the menu left open. */
    pickOwn(item) {
        this.sync();
        const v = item.dataset.value, was = valuesOf(this);
        const now = this.facets !== 'one' ? [...was.filter(x => !ownValue(x)), v] : [v];
        if (now.join('|') === was.join('|')) return;
        this.setAttribute('value', now.join('|'));
        say(this, 'change', this.told(now));
    }
    /** What `change` says of the picked `now`: the list, or with three states { in, out }. */
    told(now) { return this.facets === 'three' ? { in: now, out: outOf(this) } : now; }
    /** A value of one's own set on the menu: its slider moved there. */
    followOwn() {
        const own = this.facets && valuesOf(this).find(ownValue);
        if (!own) return;
        const n = own.slice(4);
        for (const b of this.items) { const s = sliderOf(b); if (s && s.getAttribute('value') !== n) s.setAttribute('value', n); }
    }
    get facets() { const f = this.getAttribute('facets'); return f === 'one' || f === 'several' || f === 'three' ? f : null; }
    set facets(f) { if (f) this.setAttribute('facets', f); else this.removeAttribute('facets'); }
    /** A facet menu's picked values; set, the menu shows them and says nothing. */
    get values() { return valuesOf(this); }
    set values(list) { this.setAttribute('value', list.join('|')); }
    /** A facet menu's left out values (three states); set, as values. */
    get out() { return outOf(this); }
    set out(list) { if (list.length) this.setAttribute('out', list.join('|')); else this.removeAttribute('out'); }
    get field() { return this.querySelector('.hk-search input'); }
    get value() { return this.getAttribute('value') ?? ''; }
    set value(v) { this.setAttribute('value', v); }
    get order() { return this.getAttribute('order') === 'descending' ? 'descending' : 'ascending'; }
    set order(o) { this.setAttribute('order', o); }
    attributeChangedCallback(name) { if (name === 'value') this.followOwn(); this.sync(); }
    /**
     * Its own buttons, and links where an item goes somewhere (a middle click a new tab): not those
     * of a control it holds (a field's ×, a slider's reset arrow).
     */
    get items() { return [...this.querySelectorAll('button, a[href]')].filter(b => b.closest('hk-menu') === this && !heldIn(b, this)); }
    itemOf(node) { const b = node instanceof Element && node.closest('button, a[href]'); return b && this.items.includes(b) ? b : null; }
    sync() {
        if (this.facets) return this.syncFacets();
        const choosing = this.hasAttribute('value'), sorting = choosing && this.hasAttribute('order');
        if (sorting) this.drawOrders();
        for (const b of this.items) {
            b.classList.add('hk-menu-item');
            b.tabIndex = -1;
            // In a menu of one of many, an item with no value of its own is an action beside them (Remove from library).
            const radio = choosing && (b.hasAttribute('data-value') || b.hasAttribute('data-order'));
            b.setAttribute('role', radio ? 'menuitemradio' : 'menuitem');
            if (radio) b.setAttribute('aria-checked', String(b.dataset.order ? b.dataset.order === this.order : b.dataset.value === this.value));
            else b.removeAttribute('aria-checked');
        }
        for (const hr of this.querySelectorAll('hr')) hr.setAttribute('role', 'separator');
        if (!choosing) return;
        const choices = this.choices, labels = choices.map(wordsOf);
        const item = choices.find(b => b.dataset.value === this.value), current = item ? wordsOf(item) : '';
        for (const opener of this.openers) {
            for (const v of opener.querySelectorAll('[data-menu-value]')) {
                if (v.localName !== 'hk-fit') { if (v.textContent !== current) v.textContent = current; continue; }
                v.setAttribute('values', labels.join('|'));
                v.setAttribute('value', current);
            }
            if (sorting) this.syncSortOpener(opener, item, labels);
        }
    }
    /** Its choices: a sort menu's sorts, without the orders it draws; any other menu's items with a value. */
    get choices() { return this.items.filter(b => b.hasAttribute('data-value')); }
    /** A sort menu's orders, under a hairline after the sorts: the two of the sort chosen, or its one, greyed. */
    drawOrders() {
        let group = this.querySelector(':scope > .hk-sort-orders');
        if (!group) {
            this.insertAdjacentHTML('beforeend', '<hr class="hk-sort-rule"><div class="hk-sort-orders" role="group" aria-label="Order"></div>');
            group = this.querySelector(':scope > .hk-sort-orders');
        }
        // Last, after sorts written later (by the app, or by the parser after the menu was defined).
        if (this.lastElementChild !== group) {
            const rule = group.previousElementSibling?.matches('.hk-sort-rule') ? group.previousElementSibling : null;
            this.append(...(rule ? [rule] : []), group);
        }
        const item = this.choices.find(b => b.dataset.value === this.value);
        const orders = item ? ordersOf(item) : [['ascending', 'Ascending'], ['descending', 'Descending']];
        const one = orders.length === 1 && item;
        const html = orders.map(([o, words]) => `<button data-order="${o}"${one ? ` aria-disabled="true" data-tip="${escapeAttr(wordsOf(item))} has one order"` : ''}>${escapeAttr(words)}</button>`).join('');
        if (group.dataset.drawn !== html) { group.dataset.drawn = html; group.innerHTML = html; }
    }
    /**
     * A sort menu's button: the order's arrow in its .hk-sort-sign, its aria-label the sort and the
     * order ("Sort: Updated, newest first"); in a .hk-sort-group, the room before it.
     */
    syncSortOpener(opener, item, labels) {
        const sign = orderIcon(this.order);
        for (const s of opener.querySelectorAll('.hk-sort-sign')) if (s.dataset.sign !== sign) { s.dataset.sign = sign; s.innerHTML = iconSvg(sign); }
        const words = item && ordersOf(item).find(([o]) => o === this.order)?.[1];
        const label = `${this.getAttribute('label') ?? 'Sort'}: ${item ? wordsOf(item) : ''}${words ? ', ' + lowerFirst(words) : ''}`;
        if (opener.getAttribute('aria-label') !== label) opener.setAttribute('aria-label', label);
        const group = opener.parentElement?.classList.contains('hk-sort-group') ? opener.parentElement : null;
        if (!group) return;
        // The room: a copy of the button, unseen and out of reach, its value as wide as the longest.
        let room = group.querySelector(':scope > .hk-sort-room');
        const key = labels.join('|');
        if (room?.dataset.key === key) return;
        room?.remove();
        room = opener.cloneNode(true);
        for (const a of [...room.attributes]) if (a.name !== 'class') room.removeAttribute(a.name);
        room.classList.add('hk-sort-room');
        room.setAttribute('aria-hidden', 'true');
        room.inert = true;
        room.dataset.key = key;
        for (const v of room.querySelectorAll('[data-menu-value]')) {
            const fit = document.createElement('hk-fit');
            fit.setAttribute('values', labels.join('|'));
            fit.setAttribute('value', labels[0] ?? '');
            v.replaceWith(fit);
        }
        group.insertBefore(room, opener);
    }
    /**
     * A facet menu: picking several, each item a tick box of the menu, its ✓ in a room of its own;
     * picking one, each one of the menu's, with no tick room. The hk-filters opening it told.
     */
    syncFacets() {
        const picked = valuesOf(this), three = this.facets === 'three', out = three ? outOf(this) : [], several = this.facets !== 'one';
        for (const b of this.items) {
            b.classList.add('hk-menu-item', 'hk-facet');
            b.tabIndex = -1;
            b.setAttribute('role', several ? 'menuitemcheckbox' : 'menuitemradio');
            const slider = sliderOf(b);
            if (slider) this.writeOwn(b, slider);
            const left = !slider && out.includes(b.dataset.value);
            const on = left ? 'mixed' : String(slider ? picked.some(ownValue) : picked.includes(b.dataset.value));
            if (b.getAttribute('aria-checked') !== on) b.setAttribute('aria-checked', on);
            // The ✓'s room, with three states a × beside it, shown in its place when left out: the
            // icons it holds counted once, so what is taken away and what is drawn never disagree.
            const icons = several ? (three ? 2 : 1) : 0;
            let tick = b.querySelector(':scope > .hk-facet-tick');
            if (tick && tick.childElementCount !== icons) { tick.remove(); tick = null; }
            if (icons && !tick) b.insertAdjacentHTML('afterbegin', `<span class="hk-facet-tick">${iconSvg('done')}${three ? iconSvg('close') : ''}</span>`);
            // Left out, its name read with it: aria-checked="mixed" alone reads as partly.
            const said = b.querySelector(':scope > .hk-facet-out');
            if (left && !said) b.insertBefore(Object.assign(document.createElement('span'), { className: 'hk-facet-out', textContent: ', left out' }), b.querySelector(':scope > .hk-count'));
            else if (!left) said?.remove();
            strike(b, left);
        }
        for (const f of document.querySelectorAll(`hk-filter[menu="${CSS.escape(this.id)}"]`)) f.sync?.();
    }
    /**
     * A facet of one's own: its value and words from its slider's. The words in an hk-fit as wide as
     * the widest the slider can give (its most figures, each the widest), so the menu keeps its width.
     */
    writeOwn(b, slider) {
        const n = slid(slider), max = Math.round(Math.max(Math.abs(parseFloat(slider.getAttribute('max')) || 100), Math.abs(parseFloat(slider.getAttribute('min')) || 0)));
        if (b.dataset.value !== 'own:' + n) b.dataset.value = 'own:' + n;
        let fit = b.querySelector(':scope > hk-fit');
        if (!fit) { fit = document.createElement('hk-fit'); b.insertBefore(fit, b.querySelector(':scope > .hk-count')); }
        const widest = [...'0123456789'].map(d => ownWords(b, d.repeat(String(max).length))).join('|');
        if (fit.getAttribute('values') !== widest) fit.setAttribute('values', widest);
        if (fit.getAttribute('value') !== ownWords(b, n)) fit.setAttribute('value', ownWords(b, n));
    }
    /** The words of the picked facets, in the menu's order, for the hk-filter; a value of one's own as picked, not as slid. */
    get pickedWords() {
        const picked = valuesOf(this), own = picked.find(ownValue);
        return this.items.flatMap(b => (sliderOf(b) ? (own ? [ownWords(b, own.slice(4))] : []) : picked.includes(b.dataset.value) ? [wordsOf(b)] : []));
    }
    /** The words of the facets left out (three states), in the menu's order. */
    get outWords() { const out = this.facets === 'three' ? outOf(this) : []; return this.items.filter(b => !sliderOf(b) && out.includes(b.dataset.value)).map(wordsOf); }
    /** Where ↑↓ stop: the items not hidden, and after a facet of one's own, its slider. */
    get stops() { return this.items.filter(b => !b.hidden).flatMap(b => { const r = sliderOf(b)?.querySelector('input[type="range"]'); return r ? [b, r] : [b]; }); }
    /** The item a key starts from: the current value, or the first that acts. */
    get start() { const items = this.items; return items.find(b => b.getAttribute('aria-checked') === 'true') ?? items.find(b => b.getAttribute('aria-disabled') !== 'true') ?? items[0]; }
    /** A sort menu drawn again as it opens, its orders last whatever was written after it. */
    openAt(where, opener) { if (this.hasAttribute('order')) this.sync(); super.openAt(where, opener); }
    /** Opened by a key, focus is on the current item; by the pointer, on the menu, nothing lit until a key. A field at its head takes focus either way. */
    opened() {
        if (this.field) { this.chooser(); this.field.focus({ preventScroll: true }); return; }
        if (openedByPointer(this)) { this.tabIndex = -1; this.focus({ preventScroll: true }); return; }
        this.start?.focus({ preventScroll: true });
    }
    /**
     * A field at its head over the facets: the one key model of a field over a list (choosing.js),
     * the field keeping focus, ↓ ↑ choosing a facet, Enter picking the chosen one; with none chosen
     * Enter leaves the field for the menu, the facets found kept; a slider of one's own takes focus
     * as they reach it.
     */
    chooser() {
        return chooseFrom(this.field, { within: this, row: '.hk-menu-item', rows: () => this.stops.filter(s => s.checkVisibility()),
            act: b => b.click(), takesFocus: s => s instanceof HTMLInputElement && s.type === 'range' });
    }
    key(e) {
        const items = this.items, stops = this.stops, at = stops.indexOf(document.activeElement), from = stops.indexOf(this.start);
        const move = i => { e.preventDefault(); stops[(i + stops.length) % stops.length]?.focus(); };
        // On a slider of one's own, ↑↓ and Tab are the menu's; the other keys move the slider.
        if (e.target instanceof HTMLInputElement && e.target.type === 'range' && stops.includes(e.target) && !['ArrowUp', 'ArrowDown', 'Tab'].includes(e.key)) return;
        // In the field the keys type, and ↓ ↑ Enter are its chooser's, as on the menu itself once
        // Enter has left the field (choosing.js), where nothing types and Tab still closes it; from a
        // slider ↑ ↓ go back to the field, choosing the stop before or after it, never wrapping.
        if (this.field && (e.target === this.field || (e.target === this && e.key !== 'Tab'))) return;
        if (this.field && at >= 0 && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
            e.preventDefault();
            const to = stops[e.key === 'ArrowUp' ? at - 1 : at + 1];
            if (!to && e.key === 'ArrowDown') return;
            this.field.focus();
            this.chooser().choose(to ?? null);
            return;
        }
        if (this.field && e.target.closest?.('.hk-search')) return;
        if (e.key === 'ArrowDown') move(at < 0 ? from : at + 1);
        else if (e.key === 'ArrowUp') move(at < 0 ? from : at - 1);
        else if (e.key === 'Home') move(0);
        else if (e.key === 'End') move(-1);
        else if (e.key === 'Tab') { e.preventDefault(); close(this, 'cancel'); }
        else if (e.key.length === 1 && /\S/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
            const k = e.key.toLowerCase(), i = items.indexOf(document.activeElement), shown = b => !b.hidden;
            const words = b => (sliderOf(b) ? ownWords(b, slid(sliderOf(b))) : b.textContent.trim()).toLowerCase();
            const next = [...items.slice(i + 1), ...items.slice(0, i + 1)].find(b => shown(b) && words(b).startsWith(k));
            if (next) { e.preventDefault(); next.focus(); }
        }
    }
}
define('hk-menu', HkMenu);

/**
 * <hk-status menu="statuses" value="reading"></hk-status>: a thing's status, a pill in the status's
 * own colour (a dot, its name, ⌄) opening the statuses. One hk-menu with a value serves every picker
 * of a screen: each item a status, <button data-value="reading" style="--hk-swatch: #5b9be6"><span
 * class="hk-swatch"></span>Reading</button>, its colour the app's (the kit's named ones var(--good),
 * var(--warn), var(--danger); none, grey); under an <hr> an action on the thing, a button with a
 * `value` and no data-value (class="danger", its icon, for Remove from library). The menu opens with
 * the picker's value as its own; a status picked says `change` from the picker (detail.value, the
 * status), the menu saying nothing; an action says `confirm` from the picker (detail.value, the
 * action's value), the picker keeping its status. 32 high; as wide as its cell with .hk-fill.
 * With no status yet (value="", as one's own answer has it, H4) it says its `placeholder` in grey
 * (*Pick a status*), its label the placeholder alone. Opened so, the menu shows the picker's
 * `heading` over the statuses (*Bookmark as*, the app's words) and none of the actions under them:
 * there is nothing to act on yet (H5, item 10). A + icon stands before the placeholder in the dot's
 * place, wherever the picker is (19b): an empty picker is the way to add, never a grey status. On a
 * cover (.hk-corner.hk-start) it is a chip (kit.css).
 */
/** A layer's opener expanded or not; a status picker whose button it is marked too (data-hk-open),
 *  so kit.css lights the picker and its line by that, not by a :has() over aria-expanded: a row's
 *  toggle turns that too, and a :has() over it restyled a whole list at each press (H7). */
function expand(b, on) {
    b.setAttribute('aria-expanded', String(on));
    if (b.parentElement?.localName === 'hk-status') b.parentElement.toggleAttribute('data-hk-open', on);
}
/** Each status menu's picker it was last opened from. */
const pickerOf = new WeakMap();
class HkStatus extends HTMLElement {
    static observedAttributes = ['menu', 'value', 'placeholder'];
    connectedCallback() {
        upgrade(this, 'value');
        if (!this.button) {
            this.innerHTML = `<button class="hk-status-pill"><span class="hk-swatch"></span><span class="hk-status-name"></span>${iconSvg('opens-here')}</button>`;
            this.button = this.firstElementChild;
        }
        this.sync();
    }
    attributeChangedCallback() { this.sync(); }
    get menu() { const m = document.getElementById(this.getAttribute('menu') ?? ''); return m instanceof HkMenu ? m : null; }
    get value() { return this.getAttribute('value') ?? ''; }
    set value(v) { this.setAttribute('value', String(v)); }
    sync() {
        if (!this.button) return;
        const id = this.getAttribute('menu') ?? '', menu = this.menu;
        if (this.button.dataset.menu !== id) this.button.dataset.menu = id;
        // Its ARIA a menu's button's from the start: drawn after its menu, the menu never marked it.
        if (menu && this.button.getAttribute('aria-controls') !== id) for (const [a, v] of [['aria-haspopup', 'menu'], ['aria-expanded', 'false'], ['aria-controls', id]]) this.button.setAttribute(a, v);
        const item = menu?.choices.find(b => b.dataset.value === this.value), unset = !this.value && this.hasAttribute('placeholder');
        const name = item ? wordsOf(item) : unset ? this.getAttribute('placeholder') : this.value;
        const words = this.button.querySelector('.hk-status-name');
        if (words.textContent !== name) words.textContent = name;
        // A + before the placeholder while there is no status, the dot hidden by it (kit.css).
        const add = this.button.querySelector('.hk-status-add');
        if (unset && !add) words.insertAdjacentHTML('beforebegin', iconSvg('add').replace('class="hk-icon"', 'class="hk-icon hk-status-add"'));
        else if (!unset && add) add.remove();
        // The status's colour as the app wrote it on the item, so a colour of the theme's follows the theme.
        const hue = item?.style.getPropertyValue('--hk-swatch').trim();
        if (hue) this.style.setProperty('--hk-swatch', hue); else this.style.removeProperty('--hk-swatch');
        this.button.setAttribute('aria-label', unset ? name : `${menu?.getAttribute('label') ?? 'Status'}: ${name}`);
    }
}
define('hk-status', HkStatus);
// Before the kit opens a menu (on the document, later): from a picker, the menu takes its value and
// remembers it; from any other button, it is no picker's.
document.addEventListener('click', e => {
    const opener = e.target instanceof Element && e.target.closest('[data-menu]');
    const menu = opener && target(opener.dataset.menu);
    if (!(menu instanceof HkMenu)) return;
    const picker = opener.matches('hk-status > .hk-status-pill') ? opener.parentElement : null;
    dress(menu, picker);
    if (!picker) return void pickerOf.delete(menu);
    pickerOf.set(menu, picker);
    if (menu.value !== picker.value) menu.value = picker.value;
}, true);
/**
 * A status menu as the picker opening it needs it: from one with no status, its heading first
 * (data-hk-head, the kit's) and the actions on the thing hidden, with a hairline that stands
 * over nothing but them; from any other, as the app wrote it.
 */
function dress(menu, picker) {
    const bare = Boolean(picker && !picker.value), words = bare ? picker.getAttribute('heading') : null;
    let head = menu.querySelector(':scope > .hk-menu-head[data-hk-head]');
    if (words) {
        if (!head) { head = document.createElement('p'); head.className = 'hk-menu-head'; head.dataset.hkHead = ''; menu.prepend(head); }
        if (head.textContent !== words) head.textContent = words;
    } else head?.remove();
    for (const item of menu.items) if (item.hasAttribute('value') && !item.hasAttribute('data-value')) item.hidden = bare;
    for (const hr of menu.querySelectorAll(':scope > hr')) {
        const under = [];
        for (let e = hr.nextElementSibling; e && e.localName !== 'hr'; e = e.nextElementSibling) under.push(e);
        hr.hidden = bare && under.length > 0 && under.every(e => e.hidden);
    }
}
// A status picked: said by its picker, not the menu all pickers share.
document.addEventListener('change', e => {
    const picker = e.target instanceof HkMenu && pickerOf.get(e.target);
    if (!picker) return;
    e.stopImmediatePropagation(); // no listener hears the menu's change, whenever it was added
    if (!picker.isConnected) return;
    picker.value = e.detail.value;
    say(picker, 'change', picker.value);
}, true);
// An action under the statuses: said by the picker, after the app's own click on the item.
document.addEventListener('click', e => {
    const item = e.target instanceof Element && e.target.closest('.hk-menu-item');
    const menu = item?.closest('hk-menu'), picker = menu && pickerOf.get(menu);
    if (!picker || !menu.items.includes(item) || item.hasAttribute('data-value') || !item.hasAttribute('value') || !picker.isConnected) return;
    say(picker, 'confirm', item.getAttribute('value'));
});

/**
 * <hk-filter menu="f-type" label="Type"></hk-filter>: a filter's chip, opening its menu of facets
 * (hk-menu facets). It names its filter; set, it is the chip chosen (.hk-chosen), naming the facet picked (one)
 * or the filter and how many ("Genres · 2", several), the whole in its tooltip ("Type: Manhwa"),
 * and its × in the ⌄'s place clears it, saying `change` on the menu as a pick does. The chips of
 * one row of tools are one width, --hk-filter-width on what holds them, a value cut with "…".
 *
 * Named for a panel (an hk-popover) in place of a menu, it is *More*: the filter icon alone, its
 * label its name and tooltip, holding the rarer filters' chips (hk-filter, a lone hk-chips) in that
 * panel, a badge on its corner counting those set, their values its tooltip then; no ×, the chips
 * in the panel have theirs. It stands at the end of its line, so the panel opens with its end on
 * the chip's.
 */
class HkFilter extends HTMLElement {
    connectedCallback() {
        upgrade(this, 'menu');
        if (!this.chip) {
            const label = this.getAttribute('label') ?? '';
            this.innerHTML = `<button class="hk-chip" data-menu="${escapeAttr(this.getAttribute('menu') ?? '')}"></button>`
                + `<button class="hk-filter-clear" aria-label="Clear ${escapeAttr(label)}">${iconSvg('close')}</button>`;
            this.chip = this.querySelector('.hk-chip');
            this.querySelector('.hk-filter-clear').addEventListener('click', () => {
                const menu = this.menu;
                if (!menu) return;
                menu.values = [];
                menu.out = [];
                this.chip.focus();
                say(menu, 'change', menu.told([]));
            });
        }
        this.sync();
    }
    get menu() { const m = document.getElementById(this.getAttribute('menu') ?? ''); return m instanceof HkMenu ? m : null; }
    /** Set as its attribute, by the menu's id (or the menu itself), as a framework sets a property. */
    set menu(m) { this.setAttribute('menu', typeof m === 'string' ? m : m?.id ?? ''); this.chip?.setAttribute('data-menu', this.getAttribute('menu')); this.sync(); }
    /** The panel it opens, where it is More. */
    get panel() { const p = document.getElementById(this.getAttribute('menu') ?? ''); return p instanceof HkPopover && !(p instanceof HkMenu) ? p : null; }
    /** The chip's inside, drawn again only when what it opens changes kind. */
    draw(panel) {
        if (this.chip.dataset.drawn === (panel ? 'panel' : 'menu')) return;
        this.chip.dataset.drawn = panel ? 'panel' : 'menu';
        this.chip.innerHTML = panel ? `${iconSvg('filter')}<span class="hk-badge hk-on-icon" hidden></span>`
            : `<span class="hk-chip-text"></span>${iconSvg('opens-here')}`;
        this.chip.classList.toggle('hk-icon-only', panel);
        if (!panel) this.chip.removeAttribute('aria-label');
        this.toggleAttribute('panel', panel);
    }
    sync() {
        if (!this.chip) return;
        const panel = this.panel;
        this.draw(Boolean(panel));
        if (panel) return this.syncPanel(panel);
        const label = this.getAttribute('label') ?? '', menu = this.menu, picked = menu ? menu.pickedWords : [], out = menu ? menu.outWords : [];
        const several = menu?.facets === 'several' || menu?.facets === 'three', n = picked.length + out.length;
        // Three states count both, the left out named after the ticked in the tooltip.
        const text = !n ? label : several ? `${label} · ${n}` : picked[0];
        this.chip.querySelector('.hk-chip-text').textContent = text;
        this.toggleAttribute('set', n > 0);
        this.chip.classList.toggle('hk-chosen', n > 0);
        this.querySelector('.hk-filter-clear').hidden = !n;
        const said = [picked.join(', '), out.length ? `left out: ${out.join(', ')}` : ''].filter(Boolean).join(' · ');
        if (n) this.chip.dataset.tip = `${label}: ${said}`; else delete this.chip.dataset.tip;
    }
    /** More: its name, and how many of the panel's filters are set, followed as they change, by a script too. */
    syncPanel(panel) {
        if (this.watched !== panel) {
            this.watched = panel;
            this.watcher?.disconnect();
            this.watcher = new MutationObserver(() => this.sync());
            this.watcher.observe(panel, { subtree: true, childList: true, attributes: true, attributeFilter: ['set', 'aria-pressed'] });
        }
        const set = [...panel.querySelectorAll('hk-filter[set] > .hk-chip, hk-chips > [aria-pressed="true"]')];
        const badge = this.chip.querySelector('.hk-badge'), label = this.getAttribute('label') ?? '';
        badge.textContent = String(set.length);
        badge.hidden = !set.length;
        this.chip.setAttribute('aria-label', set.length ? `${label}, ${set.length} set` : label);
        this.removeAttribute('set');
        this.chip.classList.remove('hk-chosen');
        this.querySelector('.hk-filter-clear').hidden = true;
        this.chip.dataset.tip = set.length ? set.map(b => b.dataset.tip ?? b.textContent.trim()).join(' · ') : label;
    }
}
define('hk-filter', HkFilter);

/**
 * <hk-sort-direction order="descending" first="descending" orders="Newest first|Oldest first">:
 * a list's one order, turned round by a press, where there is nothing else to sort by (with
 * several sorts, the sort menu holds the orders). The order's arrow, highest first or lowest
 * first; its tooltip the order and the other, from `orders`, its own (`first`) first ("Newest
 * first: press for oldest first"). A press says `sort` (detail: { order }). It stands in a
 * .hk-sort-group (kit.css).
 */
class HkSortDirection extends HTMLElement {
    static observedAttributes = ['order', 'orders', 'first'];
    connectedCallback() {
        upgrade(this, 'order');
        if (!this.button) {
            this.innerHTML = `<button class="hk-icon-button small"></button>`;
            this.button = this.querySelector('button');
            this.button.addEventListener('click', () => {
                this.order = otherOrder(this.order);
                this.dispatchEvent(new CustomEvent('sort', { bubbles: true, detail: { order: this.order } }));
            });
        }
        this.sync();
    }
    attributeChangedCallback() { this.sync(); }
    get order() { return this.getAttribute('order') === 'descending' ? 'descending' : 'ascending'; }
    set order(o) { this.setAttribute('order', o); }
    sync() {
        if (!this.button) return;
        const sign = orderIcon(this.order);
        if (this.button.dataset.sign !== sign) { this.button.dataset.sign = sign; this.button.innerHTML = iconSvg(sign); }
        // The two orders' words, its own first; which is now, from the order against its own.
        const names = (this.getAttribute('orders') ?? '').split('|').filter(Boolean);
        const own = this.getAttribute('first') === 'descending' ? 'descending' : 'ascending';
        const [now, other] = this.order === own ? names : [names[1], names[0]];
        this.button.setAttribute('aria-label', now && other ? `${now}: press for ${lowerFirst(other)}` : 'Sort direction');
    }
}
define('hk-sort-direction', HkSortDirection);

// An opener the app draws after its menu (a view written again, a framework's render) is filled in
// as it appears: its value, its sign, its ARIA — as one there from the start.
new MutationObserver(records => {
    const layers = new Set();
    for (const r of records) for (const n of r.addedNodes) {
        if (!(n instanceof Element)) continue;
        for (const o of n.matches('[data-menu]') ? [n, ...n.querySelectorAll('[data-menu]')] : n.querySelectorAll('[data-menu]')) {
            const layer = document.getElementById(o.dataset.menu);
            if (layer instanceof HkPopover) layers.add(layer);
        }
    }
    for (const layer of layers) { layer.syncOpeners(isOpen(layer)); layer.sync?.(); }
}).observe(document.documentElement, { childList: true, subtree: true });

// --- The message after a change ------------------------------------------------------------------

/**
 * say(text, { undo, fault }): the message after a change, at the top of the window, centred, one at
 * a time — a new one takes the place of the one shown. `undo`, a function: the message offers Undo,
 * which takes the message away and calls it. Gone after 6 s with Undo, 2.4 s without, held while the
 * pointer or focus is on it. `fault: true`: something went wrong; the fault's sign before the words,
 * and it stays until its ×. Said aloud as it comes (role="status"), never taking focus. Returns a
 * function that takes it away, if it is still the one shown. Its distance from the top is
 * --hk-message-top on the root (under an app's own bar).
 */
const shownFor = { withUndo: 6000, alone: 2400 };
let region = null, current = null;
/** The live region, there before its first words, so a reader hears them. */
const regionOf = () => {
    if (region?.isConnected) return region;
    region = document.createElement('div');
    region.className = 'hk-messages';
    region.setAttribute('role', 'status');
    document.body.append(region);
    return region;
};
if (document.body) regionOf(); else addEventListener('DOMContentLoaded', regionOf, { once: true });

function message(text, { undo = null, fault = false } = {}) {
    current?.go();
    const box = document.createElement('div');
    box.className = 'hk-message' + (fault ? ' fault' : '');
    box.innerHTML = (fault ? iconSvg('fault') : '') + '<span class="hk-message-text"></span>'
        + (undo ? '<button class="hk-message-undo">Undo</button>' : '')
        + (fault ? `<button class="hk-message-close" aria-label="Close">${iconSvg('close')}</button>` : '');
    box.querySelector('.hk-message-text').textContent = text;
    let timer = 0, pointer = false, focus = false, cameFrom = null;
    const wait = () => { clearTimeout(timer); if (!fault && !pointer && !focus) timer = setTimeout(go, undo ? shownFor.withUndo : shownFor.alone); };
    const me = { go };
    function go() {
        clearTimeout(timer);
        if (current !== me) return;
        current = null;
        // Focus inside it goes back to where it was before it came in, not to the page's start.
        const hadFocus = box.contains(document.activeElement);
        box.remove();
        if (hadFocus && cameFrom?.isConnected) cameFrom.focus({ preventScroll: true });
    }
    // Held while the pointer or focus is on it; the whole time again once both have left.
    box.addEventListener('pointerenter', () => { pointer = true; wait(); });
    box.addEventListener('pointerleave', () => { pointer = false; wait(); });
    box.addEventListener('focusin', e => { if (!box.contains(e.relatedTarget)) { cameFrom = e.relatedTarget instanceof HTMLElement ? e.relatedTarget : null; focus = true; wait(); } });
    box.addEventListener('focusout', e => { if (!box.contains(e.relatedTarget)) { focus = false; wait(); } });
    box.querySelector('.hk-message-undo')?.addEventListener('click', () => { go(); undo(); });
    box.querySelector('.hk-message-close')?.addEventListener('click', go);
    current = me;
    regionOf().append(box);
    wait();
    return go;
}
export { message as say };

// --- Dialogs -------------------------------------------------------------------------------------

/**
 * <dialog class="hk-dialog" id="ask-delete" aria-labelledby="…">…</dialog>: a question, or a picker,
 * over the screen. A button with data-dialog="ask-delete" opens it (or openDialog); a button with
 * data-close inside closes it as Cancel does. The app's own button acts, then calls closeDialog.
 * Focus goes to the element marked autofocus, or the first control; `leave` when the owner closes it.
 */
export function openDialog(dialog, opener = document.activeElement) {
    open(dialog, { kind: 'dialog', opener, onClose: reason => { if (reason !== 'done') say(dialog, 'leave', reason); } });
}
export const closeDialog = (dialog, reason = 'done') => close(dialog, reason);

document.addEventListener('click', e => {
    if (!(e.target instanceof Element)) return;
    const opener = e.target.closest('[data-dialog]');
    const dialog = opener && document.getElementById(opener.dataset.dialog);
    // Opened from a menu item, the menu has closed already and focus is back on what opened it.
    if (dialog instanceof HTMLDialogElement) return openDialog(dialog, opener.closest('hk-menu, hk-popover') ? document.activeElement : opener);
    const cancel = e.target.closest('[data-close]');
    const layer = cancel?.closest('dialog, hk-popover, hk-menu');
    if (layer && isOpen(layer)) close(layer, 'cancel');
});
