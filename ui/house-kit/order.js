// A list's rows moved by hand (INTERFACE.md, *A list of things*, Order), within the rows beside
// them, so within a group. Three ways, the same in every list. A handle dragged: after 4 px its row
// lifts and follows the pointer up and down, the others gliding out of its way as it passes the
// middle of each, the list scrolling within 20 of its edge; Esc puts it back. ↑ and ↓ on the handle,
// one row each, focus staying on it. A click on it opens a menu, Move up, Move down, Move to top,
// Move to bottom, each greyed with its reason at the ends: dragging is never the only way (WCAG
// 2.5.7, AA).
//
// The rows are the app's, written by any framework: this moves none of them. It says `change` from
// the hk-handle, once on release and once for each key or menu item and not if nothing moved, with
// `detail.value` the keys of all the rows beside it in their new order, those hidden by a filter
// kept in their places; the app writes the rows in that order. Where a framework's writing moves
// the handle, focus is put back on it. Each move is said aloud, the last within 100 ms alone.

import { iconSvg } from './icons.js';
import './controls.js';
import { quietFocus, scrollerOf, shownPartOf } from './layers.js';

const say = (el, type, value) => el.dispatchEvent(new CustomEvent(type, { bubbles: true, detail: { value } }));
const define = (name, cls) => { if (!customElements.get(name)) customElements.define(name, cls); };

/** How far, in px, a press moves before it is a drag rather than a click. */
const dragAfter = 4;
/** How deep into a list's top or bottom edge, in px, the pointer starts it scrolling during a drag. */
const edge = 20;
/** How fast a drag scrolls the list, in px a second: by time, not by frame, so a faster screen scrolls no faster. */
const speed = 300;
/** How long a move waits before it is said aloud, in ms: said at once, a run of them lags (GitHub's, tested with users). */
const sayAfter = 100;
const menuId = 'hk-order-menu';

const buttonAt = t => (t instanceof Element ? t.closest('.hk-order-handle') : null);
const isOff = b => b.getAttribute('aria-disabled') === 'true';
const handleIn = row => row.querySelector(':scope > hk-handle');
/** The rows beside a handle's, those hidden too, each with a handle. */
const rowsBeside = handle => [...handle.closest('.hk-row').parentElement.children].filter(r => r.matches('.hk-row') && handleIn(r));
const shown = rows => rows.filter(r => !r.closest('[hidden]'));
const nameOf = row => handleIn(row).getAttribute('name') ?? '';

// --- Said aloud ----------------------------------------------------------------------------------

let voice = null, saying = 0;
function speak(words) {
    if (!voice) {
        voice = document.createElement('div');
        voice.className = 'hk-order-said';
        voice.setAttribute('aria-live', 'polite');
        document.body.append(voice);
    }
    clearTimeout(saying);
    saying = setTimeout(() => { voice.textContent = words; }, sayAfter);
}

// --- A move ---------------------------------------------------------------------------------------

/** Focus back on the handle with that key: the app's writing the rows can move or replace it. */
function focusBack(handle, key, byPointer) {
    const now = handle.isConnected ? handle : [...document.querySelectorAll('hk-handle')].find(h => h.value === key);
    if (!now?.button || document.activeElement === now.button) return;
    if (byPointer) quietFocus(now.button); else now.button.focus({ preventScroll: true });
    now.closest('.hk-row')?.scrollIntoView({ block: 'nearest' });
}

/** Moves a handle's row to place `to` among the rows shown: says the new order and says so aloud. */
function moveTo(handle, to, byPointer) {
    const all = rowsBeside(handle), rows = shown(all), row = handle.closest('.hk-row'), from = rows.indexOf(row);
    if (to === from || to < 0 || to >= rows.length) return;
    const others = rows.filter(r => r !== row), key = handle.value;
    const keys = all.map(r => handleIn(r).value).filter(k => k !== key);
    // Before the row it lands above, or straight after the last row shown: a hidden row keeps its place.
    keys.splice(to < others.length ? keys.indexOf(handleIn(others[to]).value) : keys.indexOf(handleIn(others.at(-1)).value) + 1, 0, key);
    say(handle, 'change', keys);
    speak(to === 0 ? 'Moved to the top' : to === others.length ? 'Moved to the bottom' : `Moved between ${nameOf(others[to - 1])} and ${nameOf(others[to])}`);
    focusBack(handle, key, byPointer);
    requestAnimationFrame(() => focusBack(handle, key, byPointer));
}

// --- The menu -------------------------------------------------------------------------------------

/** Each item: its words, the place it moves to from `from` of `n`, and the reason it is greyed where it would stay put. */
const moves = [
    { words: 'Move up', to: from => from - 1, atEnd: 'first' },
    { words: 'Move down', to: from => from + 1, atEnd: 'last' },
    { words: 'Move to top', to: () => 0, atEnd: 'first' },
    { words: 'Move to bottom', to: (_, n) => n - 1, atEnd: 'last' },
];
const reasons = { first: 'Already first', last: 'Already last' };
let menu = null, forHandle = null;

/** The one menu every handle opens, in the page once any handle is. */
function needMenu() {
    if (menu?.isConnected) return;
    menu = document.createElement('hk-menu');
    menu.id = menuId;
    menu.setAttribute('label', 'Move');
    menu.innerHTML = moves.map((m, i) => `<button data-move="${i}">${m.words}</button>`).join('');
    document.body.append(menu);
    menu.addEventListener('click', e => {
        const item = e.target instanceof Element && e.target.closest('[data-move]');
        if (!item || !forHandle) return;
        const rows = shown(rowsBeside(forHandle)), from = rows.indexOf(forHandle.closest('.hk-row'));
        moveTo(forHandle, moves[item.dataset.move].to(from, rows.length), e.detail > 0);
    });
}

/** The menu's items as they stand for this handle's row. */
function fillMenu(handle) {
    forHandle = handle;
    const rows = shown(rowsBeside(handle)), from = rows.indexOf(handle.closest('.hk-row'));
    for (const item of menu.querySelectorAll('[data-move]')) {
        const m = moves[item.dataset.move], to = m.to(from, rows.length);
        if (to === from || to < 0 || to >= rows.length) { item.setAttribute('aria-disabled', 'true'); item.dataset.tip = reasons[m.atEnd]; }
        else { item.removeAttribute('aria-disabled'); delete item.dataset.tip; }
    }
}

// --- The drag -------------------------------------------------------------------------------------

/** The click that ends a drag lands on the handle: it opens no menu. */
let swallowClick = false;

function pressed(handle, e) {
    const row = handle.closest('.hk-row'), holder = row.parentElement, list = holder.closest('hk-picks, .hk-list') ?? holder;
    const scroller = scrollerOf(holder), startY = e.clientY, startScroll = scroller.scrollTop;
    let y = e.clientY, state = 'pressed', frame = 0, then = performance.now(), slots = [], from = 0, to = 0;

    function lift() {
        state = 'lifted';
        // Where each row stands now: the rows are moved from these places, so a row gliding never moves the sums.
        slots = shown(rowsBeside(handle)).map(r => { const b = r.getBoundingClientRect(); return { row: r, top: b.top, height: b.height }; });
        from = to = slots.findIndex(s => s.row === row);
        document.documentElement.classList.add('hk-ordering');
        row.classList.add('hk-lifted');
    }
    function follow() {
        const self = slots[from], last = slots.at(-1);
        const moved = y - startY + scroller.scrollTop - startScroll;
        const dy = Math.max(slots[0].top - self.top, Math.min(last.top + last.height - self.height - self.top, moved));
        row.style.translate = `0 ${dy}px`;
        // A row makes way once the lifted row's leading edge passes its middle: the row lands in the slot it is nearest.
        const lead = self.top + dy, foot = lead + self.height;
        to = from;
        slots.forEach((s, i) => {
            if (i === from) return;
            const passed = i > from ? foot > s.top + s.height / 2 : lead < s.top + s.height / 2;
            if (passed) to = i > from ? Math.max(to, i) : Math.min(to, i);
            s.row.style.translate = passed ? `0 ${i > from ? -self.height : self.height}px` : '';
        });
    }
    // Near the top or bottom of what shows the list, it scrolls towards the pointer.
    function roll(now) {
        frame = requestAnimationFrame(roll);
        const seconds = Math.min(0.1, (now - then) / 1000);
        then = now;
        if (state !== 'lifted') return;
        const part = shownPartOf(list, scroller);
        const way = y < part.top + edge ? -1 : y > part.bottom - edge ? 1 : 0;
        if (!way) return;
        const before = scroller.scrollTop;
        scroller.scrollTop = before + way * Math.max(1, Math.round(speed * seconds));
        if (scroller.scrollTop !== before) follow();
    }
    /** The rows back where the page has them, at once: nothing glides from here, so the app's writing shows no jump. */
    function putDown() {
        document.documentElement.classList.remove('hk-ordering');
        row.classList.remove('hk-lifted');
        for (const s of slots) s.row.style.translate = '';
    }
    function stop() {
        cancelAnimationFrame(frame);
        removeEventListener('pointermove', move);
        removeEventListener('pointerup', up);
        removeEventListener('pointercancel', cancelled);
        removeEventListener('keydown', key, true);
    }
    function move(ev) {
        y = ev.clientY;
        if (state === 'pressed' && Math.abs(y - startY) >= dragAfter) lift();
        if (state === 'lifted') follow();
    }
    function up() {
        stop();
        if (state === 'pressed') return;
        swallowClick = true;
        setTimeout(() => { swallowClick = false; }, 0);
        if (state !== 'lifted') return;
        putDown();
        if (to !== from) moveTo(handle, to, true);
    }
    function cancelled() { stop(); if (state === 'lifted') putDown(); }
    // Esc puts the row back; the press goes on, and its release opens nothing.
    function key(ev) {
        if (ev.key !== 'Escape' || state !== 'lifted') return;
        ev.preventDefault();
        ev.stopImmediatePropagation();
        putDown();
        state = 'put back';
    }
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
    addEventListener('pointercancel', cancelled);
    addEventListener('keydown', key, true);
    frame = requestAnimationFrame(roll);
}

// --- The handle -----------------------------------------------------------------------------------

/**
 * <hk-handle value="key" name="What the row is"></hk-handle>: the handle, at a row's start, after
 * its tick box where it has one; the row a direct child of what holds the rows it moves among.
 * `value` is the row's key; `name` what it is called, for the handle's label and for saying where
 * it went. `disabled` with data-tip saying why, where the rows are in another order than their own.
 */
class HkHandle extends HTMLElement {
    static observedAttributes = ['name', 'disabled', 'data-tip'];
    connectedCallback() {
        if (!this.button) {
            this.button = document.createElement('button');
            this.button.className = 'hk-icon-button small hk-order-handle';
            this.button.innerHTML = iconSvg('move-handle');
            this.append(this.button);
        }
        needMenu();
        this.sync();
    }
    get value() { return this.getAttribute('value') ?? ''; }
    set value(v) { this.setAttribute('value', v); }
    attributeChangedCallback() { this.sync(); }
    sync() {
        if (!this.button) return;
        this.button.setAttribute('aria-label', `Move ${this.getAttribute('name') ?? ''}`.trim());
        const off = this.hasAttribute('disabled');
        if (off) this.button.setAttribute('aria-disabled', 'true'); else this.button.removeAttribute('aria-disabled');
        if (this.dataset.tip) this.button.dataset.tip = this.dataset.tip; else delete this.button.dataset.tip;
        if (off) { delete this.button.dataset.menu; this.button.removeAttribute('aria-haspopup'); this.button.removeAttribute('aria-expanded'); this.button.removeAttribute('aria-controls'); }
        else this.button.dataset.menu = menuId;
    }
}
define('hk-handle', HkHandle);

document.addEventListener('pointerdown', e => {
    const button = buttonAt(e.target);
    if (button && e.button === 0 && !isOff(button)) pressed(button.parentElement, e);
});
// In the capture phase: the menu is told which row it is for before layers.js opens it.
document.addEventListener('click', e => {
    const button = buttonAt(e.target);
    if (!button) return;
    if (swallowClick) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    if (!isOff(button)) fillMenu(button.parentElement);
}, true);
document.addEventListener('keydown', e => {
    const button = buttonAt(e.target);
    if (!button || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || isOff(button)) return;
    e.preventDefault();
    const handle = button.parentElement, rows = shown(rowsBeside(handle));
    moveTo(handle, rows.indexOf(handle.closest('.hk-row')) + (e.key === 'ArrowUp' ? -1 : 1), false);
});
