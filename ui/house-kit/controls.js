// The controls that need behaviour, as custom elements without a shadow DOM: kit.css styles what
// they hold like any markup. Each keeps the ARIA state the styles read in step with its value and
// says `change` (detail: { value }) when the owner changes it — never when a script sets it.
// Parts that are markup only (buttons, chips' look, tick boxes, links, answer lines) need none of
// this: a framework writes their classes and ARIA attributes itself (kit.html shows each).

import { iconSvg, orderIcon } from './icons.js';
import { parseHex, toHex, paletteOf } from './theme.js';
import { chooseFrom } from './choosing.js';

const say = (el, type, value) => el.dispatchEvent(new CustomEvent(type, { bubbles: true, detail: { value } }));
const define = (name, cls) => { if (!customElements.get(name)) customElements.define(name, cls); };
const escapeHtml = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/**
 * A title with the typed words marked, as HTML: every place a typed word stands, in any case, in a
 * <mark> (kit.css: the accent, no ground, the weight kept); the rest escaped. markWords('The Lantern
 * Keeper', 'the ke') gives '<mark>The</mark> Lantern <mark>Ke</mark>eper'. One function, so no
 * project writes its own.
 */
export function markWords(text, query) {
    const t = String(text), low = t.toLowerCase(), words = String(query ?? '').toLowerCase().split(/\s+/).filter(Boolean);
    const marked = new Array(t.length).fill(false);
    for (const w of words) for (let i = low.indexOf(w); i >= 0; i = low.indexOf(w, i + 1)) marked.fill(true, i, i + w.length);
    let html = '', open = false;
    for (let i = 0; i < t.length; i++) {
        if (marked[i] !== open) { html += marked[i] ? '<mark>' : '</mark>'; open = marked[i]; }
        html += escapeHtml(t[i]);
    }
    return open ? html + '</mark>' : html;
}

/**
 * A control with a `default` attribute answers its reset arrow (hk-reset): atDefault() is true or
 * false, or null with no default; resetToDefault() puts the default back and says so as the owner's
 * change would; defaultLabel() is the default as the control writes it.
 */
function resettable(cls, { same = (el, d) => String(el.value) === d, apply, label = (el, d) => d }) {
    cls.prototype.atDefault = function () { const d = this.getAttribute('default'); return d === null ? null : same(this, d); };
    cls.prototype.resetToDefault = function () { const d = this.getAttribute('default'); if (d !== null && !this.atDefault()) apply(this, d); };
    cls.prototype.defaultLabel = function () { const d = this.getAttribute('default'); return d === null ? '' : label(this, d); };
}

// --- Greyed actions ---------------------------------------------------------------------------
// An action that would do nothing now is aria-disabled, not disabled: it stays focusable and
// its tooltip can say why (data-tip), and a click on it reaches nothing. A row so marked is not an
// action: its thing is unavailable, and what it holds is greyed or not, each for itself.
document.addEventListener('click', e => {
    if (e.target instanceof Element && e.target.closest('[aria-disabled="true"]:not(.hk-row)')) { e.preventDefault(); e.stopImmediatePropagation(); }
}, true);

// --- The search field: Esc leaves it, its text kept (in a menu, panel or dialog, Esc leaves that
// too, as from any field; in a stepper's list it closes the list); its × empties it and changes nothing else: the field focused before is
// focused after, one that was not stays so (a press on the × takes no focus). Pressed from the
// keyboard, the × going with the text, focus moves to the field rather than nowhere ----------------
document.addEventListener('keydown', e => {
    const input = e.target;
    if (e.key !== 'Escape' || !(input instanceof HTMLInputElement) || !input.closest('.hk-search') || input.closest('dialog, [popover], hk-stepper')) return;
    input.blur();
    e.preventDefault();
    e.stopPropagation();
}, true);
document.addEventListener('mousedown', e => {
    if (e.target instanceof Element && e.target.closest('.hk-search-clear')) e.preventDefault();
});
document.addEventListener('click', e => {
    const clear = e.target instanceof Element && e.target.closest('.hk-search-clear');
    const input = clear?.closest('.hk-search')?.querySelector('input');
    if (!input) return;
    input.value = '';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    if (e.detail === 0) input.focus();
});

/**
 * <hk-segmented value="day"><button data-value="day">Day</button>…</hk-segmented>: one of two to
 * four, every pill one width. Arrow keys move the choice, as in any radio group.
 */
class HkSegmented extends HTMLElement {
    static observedAttributes = ['value'];
    connectedCallback() {
        this.classList.add('hk-segmented');
        this.setAttribute('role', 'radiogroup');
        if (this.wired) return;
        this.wired = true;
        this.addEventListener('click', e => {
            const b = e.target.closest('button[data-value]');
            if (b && this.contains(b) && b.dataset.value !== this.value) { this.value = b.dataset.value; say(this, 'change', this.value); }
        });
        this.addEventListener('keydown', e => {
            const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
            if (!step) return;
            const all = [...this.querySelectorAll('button[data-value]')].filter(b => !b.disabled && b.getAttribute('aria-disabled') !== 'true');
            const next = all[(all.findIndex(b => b.dataset.value === this.value) + step + all.length) % all.length];
            if (!next) return;
            e.preventDefault();
            this.value = next.dataset.value;
            next.focus();
            say(this, 'change', this.value);
        });
        this.sync();
    }
    get value() { return this.getAttribute('value') ?? ''; }
    set value(v) { this.setAttribute('value', v); }
    attributeChangedCallback() { this.sync(); }
    sync() {
        for (const b of this.querySelectorAll('button[data-value]')) {
            const on = b.dataset.value === this.value;
            b.setAttribute('role', 'radio');
            b.setAttribute('aria-checked', String(on));
            b.tabIndex = on ? 0 : -1;
        }
    }
}
resettable(HkSegmented, {
    apply: (el, d) => { el.value = d; say(el, 'change', d); },
    label: (el, d) => el.querySelector(`button[data-value="${CSS.escape(d)}"]`)?.textContent.trim() ?? d,
});
define('hk-segmented', HkSegmented);

/**
 * <hk-place value="bc" default="bc" label="Label position">: where on the screen a thing stands, one
 * of six, drawn as six small screens (three across, top then bottom), a mark at each one's place;
 * the chosen one's mark in the accent, as it is what is being placed. It builds its own buttons, each
 * named in its tooltip. A radio group: ← → move through the six, ↑ ↓ between top and bottom; each
 * move chooses. In a stacked setting row its name is said as the row's value (.hk-setting-value).
 */
const placeNames = { tl: 'Top left', tc: 'Top centre', tr: 'Top right', bl: 'Bottom left', bc: 'Bottom centre', br: 'Bottom right' };
const places = Object.keys(placeNames);
class HkPlace extends HTMLElement {
    static observedAttributes = ['value', 'label'];
    connectedCallback() {
        this.setAttribute('role', 'radiogroup');
        if (this.wired) return;
        this.wired = true;
        this.replaceChildren(...places.map(p => {
            const b = document.createElement('button');
            b.type = 'button';
            b.dataset.value = p;
            b.dataset.tip = placeNames[p];
            b.setAttribute('aria-label', placeNames[p]);
            b.append(document.createElement('span'));
            return b;
        }));
        this.addEventListener('click', e => {
            const b = e.target.closest('button[data-value]');
            if (b && b.dataset.value !== this.value) this.choose(b.dataset.value, false);
        });
        this.addEventListener('keydown', e => {
            const i = places.indexOf(this.value), at = i < 0 ? 0 : i;
            const next = { ArrowRight: (at + 1) % 6, ArrowLeft: (at + 5) % 6, ArrowDown: (at + 3) % 6, ArrowUp: (at + 3) % 6 }[e.key];
            if (next === undefined) return;
            e.preventDefault();
            this.choose(places[next], true);
        });
        this.sync();
    }
    choose(v, focus) {
        this.value = v;
        if (focus) this.querySelector(`button[data-value="${v}"]`).focus();
        say(this, 'change', v);
    }
    get value() { return this.getAttribute('value') ?? ''; }
    set value(v) { this.setAttribute('value', v); }
    /** The chosen place in words (Bottom centre); empty with none. */
    get name() { return placeNames[this.value] ?? ''; }
    attributeChangedCallback() { this.sync(); }
    sync() {
        if (!this.wired) return;
        const label = this.getAttribute('label');
        if (label) this.setAttribute('aria-label', label);
        const chosen = places.includes(this.value) ? this.value : null;
        for (const b of this.querySelectorAll('button[data-value]')) {
            const on = b.dataset.value === this.value;
            b.setAttribute('role', 'radio');
            b.setAttribute('aria-checked', String(on));
            b.tabIndex = on || (!chosen && b.dataset.value === 'tl') ? 0 : -1;
        }
        const said = this.closest('.hk-setting-row.hk-stacked')?.querySelector(':scope > .hk-setting-value');
        if (said) said.textContent = this.name;
    }
}
resettable(HkPlace, {
    apply: (el, d) => { el.value = d; say(el, 'change', d); },
    label: (el, d) => placeNames[d] ?? d,
});
define('hk-place', HkPlace);

/**
 * <hk-themes value="midnight" label="Theme"> with el.presets = [{ id, name, background, accent }]
 * (theme.js's state.presets): the theme picker, a card for each preset, drawn in its own theme's
 * colours (paletteOf): its ground, its name in its accent, a small screen and two pills; the one on
 * in the app's accent, a tick at the pills' end. Nothing in a card is the app's. A radio group:
 * ← → a card, ↓ ↑ a row (from the first row ↑ to the column's last, from the last ↓ to its first);
 * each move chooses. Says change with the preset's id; the app keeps the choice (theme.js's choose()
 * and save()) and writes value back.
 */
const themeCard = `<span class="hk-themes-name"></span><span class="hk-themes-screen" aria-hidden="true"><span class="hk-themes-cover"></span>`
    + `<span class="hk-themes-lines"><span></span><span></span></span></span><span class="hk-themes-pills" aria-hidden="true"><span></span><span></span>${iconSvg('done')}</span>`;
/** What a card takes of its preset's palette, each as --hk-theme-<name>. */
const cardColours = { bg: '--bg', text: '--text', muted: '--text-muted', accent: '--accent', raised: '--surface-high', ink: '--ink' };
class HkThemes extends HTMLElement {
    static observedAttributes = ['value', 'label'];
    connectedCallback() {
        this.setAttribute('role', 'radiogroup');
        if (this.wired) return this.sync();
        this.wired = true;
        this.addEventListener('click', e => {
            const b = e.target.closest('button[data-value]');
            if (b && this.contains(b) && b.dataset.value !== this.value) this.choose(b.dataset.value, false);
        });
        this.addEventListener('keydown', e => {
            const all = [...this.querySelectorAll(':scope > button')], n = all.length;
            if (!n || !['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key)) return;
            const i = all.findIndex(b => b.dataset.value === this.value), at = i < 0 ? 0 : i;
            const across = Math.max(1, getComputedStyle(this).gridTemplateColumns.split(' ').length);
            const lastIn = col => col + Math.floor((n - 1 - col) / across) * across;
            const next = {
                ArrowRight: (at + 1) % n, ArrowLeft: (at + n - 1) % n,
                ArrowDown: at + across < n ? at + across : at % across,
                ArrowUp: at - across >= 0 ? at - across : lastIn(at % across),
            }[e.key];
            e.preventDefault();
            this.choose(all[next].dataset.value, true);
        });
        this.draw();
    }
    get presets() { return this._presets ?? []; }
    /** Drawn again only when a preset changes, so writing the same list back keeps the cards. */
    set presets(list) {
        const next = list.map(({ id, name, background, accent }) => ({ id, name, background, accent }));
        if (JSON.stringify(next) === JSON.stringify(this._presets)) return;
        this._presets = next;
        this.draw();
    }
    get value() { return this.getAttribute('value') ?? ''; }
    set value(v) { this.setAttribute('value', v); }
    /** Chooses `v`, saying change if it was not on already (↓ in a column of one stays). */
    choose(v, focus) {
        const changed = v !== this.value;
        this.value = v;
        if (focus) this.querySelector(`:scope > button[data-value="${CSS.escape(v)}"]`)?.focus();
        if (changed) say(this, 'change', v);
    }
    attributeChangedCallback() { this.sync(); }
    draw() {
        if (!this.wired) return;
        const had = this.contains(document.activeElement);
        this.replaceChildren(...this.presets.map(p => {
            const b = document.createElement('button');
            b.type = 'button';
            b.dataset.value = p.id;
            b.innerHTML = themeCard;
            b.querySelector('.hk-themes-name').textContent = p.name;
            const palette = paletteOf(p.background, p.accent);
            for (const [k, token] of Object.entries(cardColours)) b.style.setProperty('--hk-theme-' + k, palette[token]);
            return b;
        }));
        this.sync();
        if (had) this.querySelector(':scope > button[tabindex="0"]')?.focus();
    }
    sync() {
        if (!this.wired) return;
        const label = this.getAttribute('label');
        if (label !== null) this.setAttribute('aria-label', label);
        const all = [...this.querySelectorAll(':scope > button')];
        const chosen = all.some(b => b.dataset.value === this.value);
        all.forEach((b, i) => {
            const on = b.dataset.value === this.value;
            b.setAttribute('role', 'radio');
            b.setAttribute('aria-checked', String(on));
            b.tabIndex = on || (!chosen && i === 0) ? 0 : -1;
        });
    }
}
define('hk-themes', HkThemes);

/**
 * <hk-stepper step="chapter" value="56" placeholder="Find a chapter" empty="No chapter matches">: ‹ and ›
 * step one way or the other, the middle says where one is: two lines (Chapter 56 over its name) or one.
 * With el.items, [{ value, number, name, heading }] in their order (heading by default the step and the
 * number: Chapter 56), the arrows move through them, greyed at an end, their tooltip then saying why;
 * the middle opens the whole list under it: a pill search field, focused at once, over the rows,
 * the list scrolled to the current one in its middle, the page not moved; words typed show what is found from
 * its first row, words emptied the current one in the middle again. A row picked, or Enter on the one chosen from the field, chooses and
 * closes it; Enter with none chosen leaves the field, the list kept open; Esc closes it, the focus back on the middle. Each says change with detail.value. Without
 * items the app keeps the place: heading and line say it, first and last grey an arrow, each arrow says
 * step (detail.value -1 or 1), and a click on the middle is the app's. The rows are made when the list
 * first opens and found by hiding the rest, so a list of thousands stays quick.
 */
let steppers = 0;
const stepperRow = (item, current) => `<button type="button" role="option" aria-selected="false" tabindex="-1" data-value="${escapeHtml(item.value)}"${current ? ' aria-current="true"' : ''}>`
    + `<span class="hk-stepper-number hk-figures">${escapeHtml(item.number ?? item.value)}</span><span class="hk-stepper-name">${escapeHtml(item.name ?? '')}</span></button>`;
class HkStepper extends HTMLElement {
    static observedAttributes = ['value', 'step', 'heading', 'line', 'first', 'last', 'placeholder', 'empty'];
    #items = null;
    connectedCallback() {
        if (this.wired) return this.sync();
        this.wired = true;
        const id = 'hk-stepper-' + ++steppers;
        this.innerHTML = `<div class="hk-stepper-row"><button type="button" class="hk-icon-button hk-stepper-previous">${iconSvg('previous')}</button>`
            + `<button type="button" class="hk-stepper-middle"><span class="hk-stepper-words"><span class="hk-stepper-heading"></span><span class="hk-stepper-line"></span></span>${iconSvg('opens-here')}</button>`
            + `<button type="button" class="hk-icon-button hk-stepper-next">${iconSvg('next')}</button></div>`
            + `<div class="hk-stepper-box" id="${id}" hidden><label class="hk-search hk-pill">${iconSvg('search')}<input type="search"><button type="button" class="hk-search-clear" tabindex="-1">${iconSvg('close')}</button></label>`
            + `<div class="hk-scroll"><div class="hk-scroll-area hk-stepper-list" role="listbox"></div><hk-scrollbar></hk-scrollbar></div><p class="hk-stepper-empty" hidden></p></div>`;
        [this.previous, this.middle, this.next] = this.querySelectorAll('.hk-stepper-row > button');
        this.box = this.querySelector('.hk-stepper-box');
        this.field = this.box.querySelector('input');
        this.list = this.box.querySelector('.hk-stepper-list');
        this.middle.setAttribute('aria-controls', id);
        this.previous.addEventListener('click', () => this.move(-1));
        this.next.addEventListener('click', () => this.move(1));
        this.middle.addEventListener('click', () => { if (this.#items) this.open = this.box.hidden; });
        // Words typed show what is found from its first row; words emptied, the current one again
        // in the middle, as on opening (the list kept its scroll, the rows found above the view).
        this.field.addEventListener('input', () => { this.find(); if (this.field.value.trim()) this.list.scrollTop = 0; else this.#centre(); });
        this.list.addEventListener('click', e => { const b = e.target.closest('button[data-value]'); if (b) this.pick(b.dataset.value); });
        this.box.addEventListener('keydown', e => {
            if (e.key === 'Escape') { e.preventDefault(); this.open = false; this.middle.focus(); }
        });
        // Its search over the steps: the one key model of a field over a list (choosing.js), the
        // field keeping focus, ↓ ↑ choosing a step, Enter picking the chosen one; with none chosen
        // Enter leaves the field for the box, the steps found kept and the list open.
        chooseFrom(this.field, { within: this.list, row: '.hk-stepper-list > button', rows: () => [...this.list.querySelectorAll(':scope > button:not([hidden])')],
            act: b => this.pick(b.dataset.value), leaveTo: this.box });
        this.sync();
    }
    /** The steps, in their order: [{ value, number, name, heading }]; null for a stepper whose place the app keeps. */
    get items() { return this.#items; }
    set items(list) { this.#items = list ? [...list] : null; this.made = false;
        if (this.open) { if (this.#items) this.make(); else this.box.hidden = true; }
        this.sync();
    }
    get value() { return this.getAttribute('value') ?? ''; }
    set value(v) { this.setAttribute('value', v); }
    get open() { return this.box ? !this.box.hidden : false; }
    set open(on) {
        if (!this.wired || !this.#items || on === this.open) return;
        this.box.hidden = !on;
        this.middle.setAttribute('aria-expanded', String(on));
        if (!on) return;
        this.field.value = '';
        if (!this.made) this.make(); else this.find();
        this.field.focus();
        this.#centre();
    }
    // The current row in the list's middle, the list alone scrolled: scrollIntoView would
    // centre it on the screen too, moving the page under the stepper (item 13c).
    #centre() {
        const current = this.list.querySelector('[aria-current="true"]');
        if (current) {
            const mid = e => { const r = e.getBoundingClientRect(); return (r.top + r.bottom) / 2; };
            this.list.scrollTop += mid(current) - mid(this.list);
        }
    }
    #at() { return this.#items ? this.#items.findIndex(i => String(i.value) === this.value) : -1; }
    move(by) {
        if (!this.#items) return say(this, 'step', by);
        const to = this.#items[this.#at() + by];
        if (to) { this.value = to.value; say(this, 'change', this.value); }
    }
    pick(v) {
        this.open = false;
        this.middle.focus();
        if (v !== this.value) { this.value = v; say(this, 'change', v); }
    }
    make() {
        this.list.innerHTML = this.#items.map(item => stepperRow(item, String(item.value) === this.value)).join('');
        this.made = true;
        this.find();
    }
    find() {
        const words = this.field.value.toLowerCase().split(/\s+/).filter(Boolean);
        let found = 0;
        this.#items.forEach((item, i) => {
            const text = `${item.number ?? item.value} ${item.name ?? ''}`.toLowerCase();
            const hit = words.every(w => text.includes(w));
            this.list.children[i].hidden = !hit;
            if (hit) found++;
        });
        this.box.querySelector('.hk-stepper-empty').hidden = found > 0;
    }
    attributeChangedCallback() { this.sync(); }
    sync() {
        if (!this.wired) return;
        const step = this.getAttribute('step') || 'step', Step = step[0].toUpperCase() + step.slice(1);
        const items = this.#items, at = this.#at(), item = items?.[at];
        const heading = item ? item.heading ?? `${Step} ${item.number ?? item.value}` : this.getAttribute('heading') ?? '';
        const line = item ? item.name ?? '' : this.getAttribute('line') ?? '';
        this.querySelector('.hk-stepper-heading').textContent = heading;
        const lineEl = this.querySelector('.hk-stepper-line');
        lineEl.textContent = line;
        lineEl.hidden = !line;
        this.middle.classList.toggle('hk-two-lines', !!line);
        this.middle.classList.toggle('hk-opens', !!items);
        if (items) this.middle.setAttribute('aria-expanded', String(this.open)); else this.middle.removeAttribute('aria-expanded');
        this.middle.setAttribute('aria-label', [heading, line].filter(Boolean).join(', '));
        const first = items ? at <= 0 : this.hasAttribute('first'), last = items ? at < 0 || at === items.length - 1 : this.hasAttribute('last');
        for (const [b, end, way, why] of [[this.previous, first, 'Previous', 'first'], [this.next, last, 'Next', 'last']]) {
            b.setAttribute('aria-label', `${way} ${step}`);
            b.setAttribute('aria-disabled', String(end));
            if (end) b.dataset.tip = `This is the ${why} ${step}`; else delete b.dataset.tip;
        }
        this.field.placeholder = this.getAttribute('placeholder') || `Find a ${step}`;
        this.field.setAttribute('aria-label', this.field.placeholder);
        this.box.querySelector('.hk-search-clear').setAttribute('aria-label', 'Clear the search');
        this.box.querySelector('.hk-stepper-empty').textContent = this.getAttribute('empty') || `No ${step} matches`;
        if (this.made) for (const b of this.list.children) {
            if (b.dataset.value === this.value) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current');
        }
    }
}
define('hk-stepper', HkStepper);

/**
 * The key a keyboard event stands for, as the key editor writes it: the browser's name of the key,
 * a letter in capitals, Space for the space bar, with Ctrl+, Alt+ and Shift+ in front (Shift only
 * for a key that prints nothing, as "?" is Shift and / already: Shift+Space, but ?). Null for a
 * modifier alone. An app compares an event's keyOf with the keys it keeps.
 */
export function keyOf(e) {
    if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return null;
    const base = e.key === ' ' ? 'Space' : e.key.length === 1 ? e.key.toUpperCase() : e.key;
    const shift = e.shiftKey && (e.key.length > 1 || e.key === ' ') ? 'Shift+' : '';
    return (e.ctrlKey ? 'Ctrl+' : '') + (e.altKey ? 'Alt+' : '') + shift + base;
}
const keyWords = { ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓', PageDown: 'Page Down', PageUp: 'Page Up', '-': '−' };
/** How a key reads on its cap: Shift Space, Page Down, ←. */
export function keyName(key) {
    const [, mods, base] = /^((?:(?:Ctrl|Alt|Shift)\+)*)(.+)$/.exec(key);
    return mods.split('+').filter(Boolean).concat(keyWords[base] ?? base).join(' ');
}

/**
 * <hk-keys most="2">: the key editor, a row for each action (el.actions, [{ value, name }] in their
 * order), its keys at the row's end (el.value, { [action]: ['ArrowRight', 'Space'] }, written as
 * keyOf writes them). A key's cap pressed listens: it says Press a key…, the dialog's hint says which
 * action's, and the next key pressed takes its place (Esc cancels, as does a press elsewhere); a key
 * another action had moves here, and a note under the rows says from where. Its × removes it; under
 * `most` keys (2) a + adds one. Each change says change with the whole map. Shortcuts never reach
 * the app while it listens: it takes the key before anything else hears it.
 */
const listeningWords = 'Press a key…';
class HkKeys extends HTMLElement {
    static observedAttributes = ['most'];
    #actions = [];
    #value = {};
    listening = null;
    connectedCallback() {
        if (this.wired) return this.draw();
        this.wired = true;
        this.innerHTML = '<div class="hk-keys-list"></div><p class="hk-keys-note" role="status" hidden></p>';
        this.list = this.firstElementChild;
        this.note = this.lastElementChild;
        this.list.addEventListener('click', e => {
            const b = e.target.closest('button[data-slot]');
            if (!b) return;
            const action = b.closest('[data-action]').dataset.action, slot = Number(b.dataset.slot);
            if (b.classList.contains('hk-key-remove')) return this.#remove(action, slot);
            if (this.listening?.action === action && this.listening.slot === slot) return this.stop();
            this.listen(action, slot);
        });
        // Captured on the window before any other: the key pressed is taken, never acted on.
        this.take = e => this.#take(e);
        // A press elsewhere stops it; one on a key's cap is the click's to settle (the list is not
        // written again under the pointer, or the click would land on nothing).
        this.pressed = e => { if (!(this.list.contains(e.target) && e.target.closest('button[data-slot]'))) this.stop(); };
        this.closed = () => { this.stop(); this.#say(''); };
        this.draw();
    }
    disconnectedCallback() { this.stop(); this.dialog?.removeEventListener('close', this.closed); this.dialog = null; }
    /** The actions, in their order: [{ value, name }]. */
    get actions() { return this.#actions; }
    set actions(list) { this.#actions = [...(list ?? [])]; this.draw(); }
    /** The keys of each action: { [action]: [key, …] }; a copy, so changing it changes nothing here. */
    get value() { return Object.fromEntries(Object.entries(this.#value).map(([a, keys]) => [a, [...keys]])); }
    set value(map) {
        const next = Object.fromEntries(Object.entries(map ?? {}).map(([a, keys]) => [a, [...keys]]));
        if (JSON.stringify(next) === JSON.stringify(this.#value)) return;
        this.#value = next;
        this.#say(''); // what the note said of the keys before may hold no more
        this.draw();
    }
    get most() { return Math.max(1, Number(this.getAttribute('most')) || 2); }
    attributeChangedCallback() { this.draw(); }
    /** Listens for the key of `action` at `slot` (its keys' count to add one). */
    listen(action, slot) {
        const name = this.#actions.find(a => a.value === action)?.name ?? action;
        if (!this.listening) {
            addEventListener('keydown', this.take, true);
            addEventListener('pointerdown', this.pressed, true);
            // The dialog's hint: what describes it (aria-describedby), else its .hk-dialog-hint.
            const dialog = this.closest('.hk-dialog'), described = dialog?.getAttribute('aria-describedby');
            this.hint = (described && document.getElementById(described)) || dialog?.querySelector('.hk-dialog-hint') || null;
            this.hintWords = this.hint?.textContent;
        }
        this.listening = { action, slot };
        if (this.hint) this.hint.textContent = `Press the new key for “${name}”. Esc cancels.`;
        this.draw();
    }
    /** Stops listening, the keys as they were. */
    stop() {
        if (!this.listening) return;
        this.listening = null;
        removeEventListener('keydown', this.take, true);
        removeEventListener('pointerdown', this.pressed, true);
        if (this.hint) this.hint.textContent = this.hintWords;
        this.draw();
    }
    #take(e) {
        if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.key === 'Escape') return this.stop();
        const key = keyOf(e), { action, slot } = this.listening;
        const next = this.value, from = this.#actions.find(a => a.value !== action && next[a.value]?.includes(key));
        if (from) next[from.value] = next[from.value].filter(k => k !== key);
        const keys = [...(next[action] ?? [])];
        keys[slot] = key;
        next[action] = keys.filter((k, i) => k !== key || i === slot).slice(0, this.most);
        this.#value = next;
        this.stop();
        this.#say(from ? `${keyName(key)} moved here from “${from.name}”.` : '');
        say(this, 'change', this.value); // focus stays on the cap: stop() wrote the caps again, its slot kept
    }
    #remove(action, slot) {
        this.stop();
        const next = this.value;
        next[action] = (next[action] ?? []).filter((k, i) => i !== slot);
        this.#value = next;
        this.#say('');
        this.draw();
        this.#changed(action, Math.min(slot, next[action].length));
    }
    /** Focus on the cap of `action` at `slot` (its + past its keys), and change said with the whole map. */
    #changed(action, slot) { this.#focus(action, slot); say(this, 'change', this.value); }
    #say(words) { if (!this.note) return; this.note.textContent = words; this.note.hidden = !words; }
    #focus(action, slot) {
        const row = [...this.list.children].find(r => r.dataset.action === action);
        row?.querySelector(`.hk-key-main[data-slot="${slot}"], .hk-key-add[data-slot="${slot}"]`)?.focus();
    }
    draw() {
        if (!this.wired) return;
        const dialog = this.closest('dialog');
        if (dialog !== this.dialog) { this.dialog?.removeEventListener('close', this.closed); dialog?.addEventListener('close', this.closed); this.dialog = dialog; }
        // A key's cap focused before is focused after: the rows are written again on every change.
        const had = this.list.contains(document.activeElement) ? document.activeElement : null;
        const was = had && { action: had.closest('[data-action]')?.dataset.action, slot: had.dataset.slot, remove: had.classList.contains('hk-key-remove') };
        const most = this.most, on = this.listening;
        this.list.innerHTML = this.#actions.map(({ value, name }) => {
            const keys = (this.#value[value] ?? []).slice(0, most), listens = slot => on?.action === value && on.slot === slot;
            const caps = keys.map((k, i) => `<span class="hk-key${listens(i) ? ' hk-listening' : ''}">`
                + `<button type="button" class="hk-key-main" data-slot="${i}" aria-label="${escapeHtml(listens(i) ? `Press a key for ${name}` : `Change ${keyName(k)} for ${name}`)}">${escapeHtml(listens(i) ? listeningWords : keyName(k))}</button>`
                + `<button type="button" class="hk-key-remove" data-slot="${i}" aria-label="${escapeHtml(`Remove ${keyName(k)} from ${name}`)}">${iconSvg('close')}</button></span>`).join('');
            const add = keys.length < most ? `<button type="button" class="hk-key-add${listens(keys.length) ? ' hk-listening' : ''}" data-slot="${keys.length}" aria-label="${escapeHtml(listens(keys.length) ? `Press a key for ${name}` : `Add a key for ${name}`)}">${listens(keys.length) ? listeningWords : iconSvg('add')}</button>` : '';
            return `<div class="hk-keys-row" data-action="${escapeHtml(value)}"><span class="hk-keys-action">${escapeHtml(name)}</span><span class="hk-keys-caps">${caps}${add}</span></div>`;
        }).join('');
        if (!was) return;
        const row = [...this.list.children].find(r => r.dataset.action === was.action);
        (row?.querySelector(`[data-slot="${was.slot}"]${was.remove ? '.hk-key-remove' : ':not(.hk-key-remove)'}`) ?? row?.querySelector('button'))?.focus();
    }
}
define('hk-keys', HkKeys);

/**
 * <hk-chips><button data-value="reading" aria-pressed="true">Reading</button>…</hk-chips>: any number
 * at once. A chip with a picture (<img class="hk-picture" alt=""><span>its title</span>) gets its tick
 * box drawn before the picture, ticked while the chip is chosen: the chip is the control, so a press
 * anywhere on it ticks. hk-chips.danger where choosing removes the thing: chosen, the red's tint.
 */
class HkChips extends HTMLElement {
    connectedCallback() {
        this.classList.add('hk-chips');
        if (this.wired) return;
        this.wired = true;
        for (const b of this.querySelectorAll('button[data-value]')) {
            b.classList.add('hk-chip');
            if (!b.hasAttribute('aria-pressed')) b.setAttribute('aria-pressed', 'false');
            if (b.querySelector(':scope > .hk-picture') && !b.querySelector(':scope > .hk-check')) {
                const box = document.createElement('span');
                box.className = 'hk-check hk-in-control';
                box.setAttribute('aria-hidden', 'true');
                box.innerHTML = iconSvg('done').replace('class="hk-icon"', 'class="hk-icon hk-tick"');
                b.prepend(box);
            }
        }
        this.addEventListener('click', e => {
            const b = e.target.closest('button[data-value]');
            if (!b || !this.contains(b)) return;
            b.setAttribute('aria-pressed', String(b.getAttribute('aria-pressed') !== 'true'));
            say(this, 'change', this.value);
        });
    }
    /** The values chosen, in the order shown. */
    get value() { return [...this.querySelectorAll('button[data-value][aria-pressed="true"]')].map(b => b.dataset.value); }
    set value(list) { for (const b of this.querySelectorAll('button[data-value]')) b.setAttribute('aria-pressed', String(list.includes(b.dataset.value))); }
}
/** A default of chips is the values chosen, joined by |; an empty default is none chosen. */
const chipList = d => d.split('|').filter(Boolean);
resettable(HkChips, {
    same: (el, d) => [...el.value].sort().join('|') === chipList(d).sort().join('|'),
    apply: (el, d) => { el.value = chipList(d); say(el, 'change', el.value); },
    label: (el, d) => chipList(d).map(v => el.querySelector(`button[data-value="${CSS.escape(v)}"]`)?.textContent.trim() ?? v).join(', ') || 'none',
});
define('hk-chips', HkChips);

/**
 * <hk-switch label="Only series I follow" checked>: a setting on or off; the label is for a screen
 * reader. Held off by something else: disabled, and data-tip saying what holds it (on the button
 * within, where keyboard focus lands, so the reason shows from the keys too).
 */
class HkSwitch extends HTMLElement {
    static observedAttributes = ['checked', 'label', 'disabled', 'data-tip'];
    connectedCallback() {
        if (!this.button) {
            this.button = document.createElement('button');
            this.button.className = 'hk-switch';
            this.button.setAttribute('role', 'switch');
            this.button.addEventListener('click', () => { this.checked = !this.checked; say(this, 'change', this.checked); });
            this.append(this.button);
        }
        this.sync();
    }
    get checked() { return this.hasAttribute('checked'); }
    set checked(v) { this.toggleAttribute('checked', Boolean(v)); }
    /** On or off, as default="on" or "off" names it. */
    get value() { return this.checked ? 'on' : 'off'; }
    attributeChangedCallback() { this.sync(); }
    sync() {
        if (!this.button) return;
        this.button.setAttribute('aria-checked', String(this.checked));
        this.button.setAttribute('aria-label', this.getAttribute('label') ?? '');
        if (this.hasAttribute('disabled')) this.button.setAttribute('aria-disabled', 'true'); else this.button.removeAttribute('aria-disabled');
        if (this.dataset.tip) this.button.dataset.tip = this.dataset.tip; else delete this.button.dataset.tip;
        // Its row marked data-hk-off while a switch in it is off (kit.css makes it faint by that: a
        // :has() over aria-checked made each press work out the whole list's style again, H7). Moved
        // to another row, it is disconnected first: the row it leaves is read again there.
        offIn(this.row = this.closest('.hk-row'));
    }
    disconnectedCallback() { offIn(this.row); this.row = null; }
}
const offIn = row => row?.toggleAttribute('data-hk-off', !!row.querySelector('.hk-switch[aria-checked="false"]'));
resettable(HkSwitch, { apply: (el, d) => { el.checked = d === 'on'; say(el, 'change', el.checked); } });
define('hk-switch', HkSwitch);

/** <hk-fit values="Hold|Toggle" value="Hold">: a label as wide as the longest of its values. */
class HkFit extends HTMLElement {
    static observedAttributes = ['values', 'value'];
    attributeChangedCallback() {
        const all = (this.getAttribute('values') ?? '').split('|');
        const shown = this.getAttribute('value') ?? all[0];
        if (!all.includes(shown)) all.push(shown);
        // The same words: only which one shows moves, so a cycle button's can cross-fade (H7, B).
        const had = [...this.children];
        if (had.length === all.length && had.every((s, i) => s.localName === 'span' && s.textContent === all[i])) {
            had.forEach((s, i) => {
                if (all[i] === shown) { s.className = 'hk-fit-shown'; s.removeAttribute('aria-hidden'); }
                else { s.removeAttribute('class'); s.setAttribute('aria-hidden', 'true'); }
            });
            return;
        }
        this.innerHTML = all.map(v => `<span${v === shown ? ' class="hk-fit-shown"' : ' aria-hidden="true"'}>${escapeHtml(v)}</span>`).join('');
    }
}
define('hk-fit', HkFit);

/**
 * <hk-more><p>a description</p></hk-more> (H5, item 13): a text of six lines or more cut at three
 * ([cut], kit.css), with More / Less, an inline button, under it; a shorter one whole, no button,
 * so More never hides a line or two. Measured again as its width or its words change (the app may
 * write them later). [open] while the whole text shows.
 */
class HkMore extends HTMLElement {
    connectedCallback() {
        if (!this.button) {
            this.button = Object.assign(document.createElement('button'), { type: 'button', className: 'hk-button inline', textContent: 'More' });
            this.button.setAttribute('aria-expanded', 'false');
            this.button.addEventListener('click', () => this.toggleAttribute('open'));
            // Marked while it unfolds or folds back (kit.css, H7 C): its height eased, the mark goes.
            // One cancelled by a press back while it ran: the mark kept for the ease that replaced it.
            const done = e => {
                if (e.propertyName !== 'height' || e.target.parentElement !== this) return;
                if (!e.target.getAnimations().some(a => a.transitionProperty === 'height')) this.removeAttribute('data-hk-unfolding');
            };
            this.addEventListener('transitionend', done);
            this.addEventListener('transitioncancel', done);
        }
        this.append(this.button);
        const measure = () => this.measure();
        this.watch = new ResizeObserver(measure);
        this.watch.observe(this);
        this.words = new MutationObserver(measure);
        this.words.observe(this, { childList: true, subtree: true, characterData: true });
        measure();
    }
    disconnectedCallback() { this.watch?.disconnect(); this.words?.disconnect(); }
    static observedAttributes = ['open'];
    attributeChangedCallback() {
        // Only a change of a cut text moves it: drawn open, it has no button yet and shows still.
        if (!this.button) return; // drawn open
        const open = this.hasAttribute('open');
        // Under Off no ease runs, and none ends to take the mark away: it goes at once.
        const p = this.querySelector(':scope > p');
        if (p && this.hasAttribute('cut')) {
            this.setAttribute('data-hk-unfolding', '');
            if (!getComputedStyle(p).transitionDuration.split(',').some(d => parseFloat(d) > 0)) this.removeAttribute('data-hk-unfolding');
        }
        this.button.textContent = open ? 'Less' : 'More';
        this.button.setAttribute('aria-expanded', String(open));
    }
    measure() {
        const p = this.querySelector(':scope > p');
        if (!p) return;
        // A cut paragraph reports its whole text's height too.
        const lines = p.scrollHeight / parseFloat(getComputedStyle(p).lineHeight);
        const cut = lines > 5.5;
        if (cut !== this.hasAttribute('cut')) this.toggleAttribute('cut', cut);
        if (!cut && this.hasAttribute('open')) this.removeAttribute('open');
    }
}
define('hk-more', HkMore);

/**
 * <hk-cycle modes="Hold|Toggle" value="Hold" label="Key">: one button naming the mode on, with the
 * swap sign after it; a press moves to the next mode. As wide as its longest mode, so a press never resizes it.
 */
class HkCycle extends HTMLElement {
    static observedAttributes = ['modes', 'value', 'label'];
    connectedCallback() {
        if (!this.button) {
            this.button = document.createElement('button');
            this.button.className = 'hk-button hk-cycle';
            this.button.innerHTML = `<hk-fit></hk-fit>${iconSvg('switch-mode')}`;
            this.button.addEventListener('click', () => {
                const m = this.modes;
                this.value = m[(m.indexOf(this.value) + 1) % m.length];
                say(this, 'change', this.value);
            });
            this.append(this.button);
        }
        this.sync();
    }
    get modes() { return (this.getAttribute('modes') ?? '').split('|'); }
    get value() { return this.getAttribute('value') ?? this.modes[0]; }
    set value(v) { this.setAttribute('value', v); }
    attributeChangedCallback() { this.sync(); }
    sync() {
        if (!this.button) return;
        const fit = this.button.querySelector('hk-fit');
        fit.setAttribute('values', this.modes.join('|'));
        fit.setAttribute('value', this.value);
        const label = this.getAttribute('label');
        this.button.setAttribute('aria-label', (label ? label + ': ' : '') + this.value + ', press to switch');
    }
}
resettable(HkCycle, { apply: (el, d) => { el.value = d; say(el, 'change', d); } });
define('hk-cycle', HkCycle);

/**
 * <hk-slider min="0" max="100" step="5" value="40" default="50" unit="%" label="Brightness">: a number
 * on a range, its value beside it. A click on the value types it, clamped to the range but not
 * snapped to the step; Enter or leaving it applies, Esc keeps the old value. Its reset arrow
 * (hk-reset) stands before the value and shows while what the value shows differs from what
 * `default` would show, so a fraction too small to see never lights it. `input` while it is dragged,
 * `change` once it is let go or typed. `format` (a property) writes the value; by default it has
 * the step's decimals and the unit.
 *
 * Its value as a word: `words="100:The end"` names values (value:word, joined by |), a value with
 * no word showing its figures and unit (95%). `stops="256:256 MB|512:512 MB|…"` makes it a slider
 * of stops, each a value and its word (a stop with no word its figures and unit): the value is the
 * stop's own, not its place, and is shown, not typed, as nothing between stops can be; ← and →
 * step it. The value's room (.hk-slider-room) is as wide as the longest it can show, 64 at least,
 * so moving it never moves the track.
 *
 * `mark` marks the default on the track: a line 2 × 10 in the faint grey across it, where the thumb
 * stands at the default and under it then (kit.css draws it; --hk-mark is its place, 0 to 1).
 *
 * `bare` shows the track alone, no value box and no reset arrow, where something beside it says the
 * value and clears it (a facet of one's own, in a filter's menu). --hk-slider-inset sets it in (its
 * padding, 0), as the part holding it hands down.
 */
class HkSlider extends HTMLElement {
    static observedAttributes = ['min', 'max', 'step', 'value', 'default', 'unit', 'label', 'words', 'stops'];
    connectedCallback() {
        if (!this.range) {
            // A format set before the element was defined is an own property hiding the setter below.
            if (Object.hasOwn(this, 'format')) { const f = this.format; delete this.format; this.format = f; }
            this.innerHTML = `<input type="range"><hk-reset></hk-reset><span class="hk-slider-room"></span>`;
            [this.range, this.reset, this.room] = this.children;
            this.reset.target = this;
            this.range.addEventListener('input', e => { e.stopPropagation(); this.fromRange(); say(this, 'input', this.value); });
            this.range.addEventListener('change', e => { e.stopPropagation(); say(this, 'change', this.value); });
        }
        this.sync();
    }
    /** The box the value stands in: typed (an input), or for stops only shown. */
    makeBox() {
        const typed = !this.stops.length;
        if (this.box && (this.box.localName === 'input') === typed) return;
        const box = document.createElement(typed ? 'input' : 'span');
        box.className = 'hk-slider-value';
        if (typed) {
            Object.assign(box, { inputMode: 'decimal', spellcheck: false, size: 1 });
            box.addEventListener('focus', () => box.select());
            box.addEventListener('input', e => e.stopPropagation());
            box.addEventListener('change', e => e.stopPropagation());
            box.addEventListener('keydown', e => {
                if (e.key === 'Enter') { e.preventDefault(); this.typed(); box.blur(); }
                // The old value back in the box first: leaving it applies what the box holds.
                if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); box.value = this.show(this.value); box.blur(); }
            });
            box.addEventListener('blur', () => this.typed());
        } else box.ariaHidden = 'true'; // the range says it, as its aria-valuetext
        if (this.box) this.box.replaceWith(box); else this.room.prepend(box);
        this.box = box;
    }
    num(name, fallback) { const v = parseFloat(this.getAttribute(name)); return Number.isFinite(v) ? v : fallback; }
    /** value:word pairs, joined by |; a pair with no word has word null. */
    pairs(name) {
        return (this.getAttribute(name) ?? '').split('|').flatMap(s => {
            const at = s.indexOf(':'), v = parseFloat(at < 0 ? s : s.slice(0, at));
            return Number.isFinite(v) ? [{ v, word: at < 0 ? null : s.slice(at + 1).trim() || null }] : [];
        });
    }
    get stops() { return this.pairs('stops'); }
    get format() { return this.formatter; }
    set format(f) { this.formatter = f; this.sync(); }
    get min() { const s = this.stops; return s.length ? s[0].v : this.num('min', 0); }
    get max() { const s = this.stops; return s.length ? s.at(-1).v : this.num('max', 100); }
    get value() { return this.num('value', this.min); }
    set value(v) { this.setAttribute('value', String(v)); }
    /** The place of the stop nearest a value. */
    stopAt(v) {
        const s = this.stops;
        return s.reduce((best, x, i) => (Math.abs(x.v - v) < Math.abs(s[best].v - v) ? i : best), 0);
    }
    set(v) {
        const s = this.stops;
        this.value = s.length ? s[this.stopAt(v)].v : Math.min(this.max, Math.max(this.min, v));
    }
    fromRange() { const s = this.stops; this.set(s.length ? s[+this.range.value].v : +this.range.value); }
    typed() {
        const typedIn = this.box.value.trim(), word = this.pairs('words').find(w => w.word?.toLowerCase() === typedIn.toLowerCase());
        const v = word ? word.v : parseFloat(typedIn.replace(',', '.'));
        if (Number.isFinite(v) && v !== this.value) { this.set(v); say(this, 'change', this.value); } else this.sync();
    }
    show(v) {
        if (this.format) return this.format(v);
        const named = [...this.stops, ...this.pairs('words')].find(w => w.v === v && w.word);
        if (named) return named.word;
        const decimals = (String(this.getAttribute('step') ?? '1').split('.')[1] ?? '').length;
        return v.toLocaleString('en', { minimumFractionDigits: decimals, maximumFractionDigits: Math.max(decimals, 2) }) + (this.getAttribute('unit') ?? '');
    }
    /** All the value can show, for its room: each stop, or the ends and each word. */
    shown() {
        const s = this.stops;
        return [...new Set((s.length ? s.map(x => x.v) : [this.min, this.max, ...this.pairs('words').map(w => w.v)]).map(v => this.show(v)))];
    }
    attributeChangedCallback() { this.sync(); }
    sync() {
        if (!this.range) return;
        this.makeBox();
        const s = this.stops, at = s.length ? this.stopAt(this.value) : this.value;
        Object.assign(this.range, s.length ? { min: 0, max: s.length - 1, step: 1 } : { min: this.min, max: this.max, step: this.getAttribute('step') ?? 'any' });
        this.range.value = at;
        const share = v => Math.min(1, Math.max(0, (v - this.range.min) / ((this.range.max - this.range.min) || 1)));
        this.range.style.setProperty('--fill', share(at) * 100 + '%');
        const d = this.num('default', NaN);
        if (Number.isFinite(d)) this.range.style.setProperty('--hk-mark', String(share(s.length ? this.stopAt(d) : d)));
        else this.range.style.removeProperty('--hk-mark');
        this.range.setAttribute('aria-label', this.getAttribute('label') ?? '');
        this.range.setAttribute('aria-valuetext', this.show(this.value));
        const room = this.shown(), key = room.join('|');
        if (this.room.dataset.shown !== key) {
            this.room.dataset.shown = key;
            for (const e of [...this.room.children]) if (e !== this.box) e.remove();
            this.room.append(...room.map(t => Object.assign(document.createElement('span'), { textContent: t, ariaHidden: 'true' })));
        }
        if (this.box.localName === 'span') this.box.textContent = this.show(this.value);
        else {
            this.box.setAttribute('aria-label', (this.getAttribute('label') ?? 'Value') + ', typed');
            if (document.activeElement !== this.box) this.box.value = this.show(this.value);
        }
    }
}
resettable(HkSlider, {
    same: (el, d) => el.show(el.value) === el.show(parseFloat(d)),
    apply: (el, d) => { el.set(parseFloat(d)); say(el, 'change', el.value); },
    label: (el, d) => el.show(parseFloat(d)),
});
define('hk-slider', HkSlider);

/**
 * What typed words read as, for a number field: a number, null for nothing, undefined for what is no
 * number. The unit after it is read past; a comma is a decimal point (8,5) unless it parts thousands
 * (1,500, as the field writes them); the true minus sign is a minus.
 */
export function readNumber(text, unit = '') {
    let t = String(text ?? '').trim();
    if (unit.trim() && t.endsWith(unit.trim())) t = t.slice(0, -unit.trim().length).trim();
    t = t.replace(/^[−–]/, '-');
    if (t === '') return null;
    t = /^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t) ? t.replaceAll(',', '') : t.replace(',', '.');
    return /^[-+]?(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : undefined;
}

/**
 * <hk-number min="1" max="10" step="0.5" value="8" placeholder="Rate" label="Rating">: a number typed,
 * or stepped by ↑ and ↓ (by `step`, 1 unless said, clamped to `min` and `max`); no spinner arrows.
 * A click selects what it holds, so typing replaces it. Enter or leaving keeps what was typed,
 * clamped and rounded to `decimals` (the step's unless said) but not snapped to the step; empty
 * clears it (value null) unless `required`; what is no number puts the old value back, as Esc does.
 * From empty an arrow gives its lowest (`min`, or 0). Its figures centred and of one width, in
 * English form (1,500, −3), `unit` after them as the slider's; `format` (a property) writes the value
 * otherwise. 40 high; .small, 32, in a row, and so in the selection bar by the bar itself. `icon`
 * names the field's own icon, at its start in the faint grey (H6): the score's star turns --score
 * while something is typed. `change` (detail.value: a number or null) for each typed value kept
 * and each step, `confirm` on Enter, `leave` on Esc (which in a menu, panel or dialog leaves that
 * too, as from any field).
 */
class HkNumber extends HTMLElement {
    static observedAttributes = ['min', 'max', 'step', 'decimals', 'value', 'unit', 'placeholder', 'label', 'required', 'icon'];
    connectedCallback() {
        if (!this.box) {
            this.box = document.createElement('input');
            this.box.className = 'hk-input';
            Object.assign(this.box, { inputMode: 'decimal', spellcheck: false, autocomplete: 'off' });
            this.box.setAttribute('role', 'spinbutton');
            this.box.addEventListener('focus', () => this.box.select()); // what it holds, so typing replaces it
            this.box.addEventListener('input', e => { e.stopPropagation(); this.markTyped(); });
            this.box.addEventListener('change', e => e.stopPropagation());
            this.box.addEventListener('keydown', e => {
                const dir = { ArrowUp: 1, ArrowDown: -1 }[e.key];
                if (dir) { e.preventDefault(); this.stepBy(dir); }
                if (e.key === 'Enter') { e.preventDefault(); this.typed(); say(this, 'confirm', this.value); this.box.blur(); }
                if (e.key === 'Escape') {
                    this.box.value = this.show(this.value); // the old value back first: leaving keeps what the box holds
                    if (!this.closest('dialog, hk-popover, hk-menu')) { e.preventDefault(); e.stopPropagation(); this.box.blur(); }
                    say(this, 'leave', this.value);
                }
            });
            this.box.addEventListener('blur', () => this.typed());
            this.append(this.box);
        }
        this.sync();
    }
    num(name, fallback) { const v = parseFloat(this.getAttribute(name)); return Number.isFinite(v) ? v : fallback; }
    get min() { return this.num('min', -Infinity); }
    get max() { return this.num('max', Infinity); }
    get step() { return this.num('step', 1); }
    get decimals() { return this.num('decimals', (String(this.getAttribute('step') ?? '1').split('.')[1] ?? '').length); }
    /** The number, or null while empty. */
    get value() { return this.num('value', null); }
    set value(v) { if (v === null || v === undefined || v === '') this.removeAttribute('value'); else this.setAttribute('value', String(v)); }
    /** A number clamped to the range and rounded to the decimals kept. */
    fit(v) { const f = 10 ** this.decimals; return Math.round(Math.min(this.max, Math.max(this.min, v)) * f) / f; }
    keep(v) {
        if (v === this.value) return;
        this.value = v;
        say(this, 'change', this.value);
    }
    typed() {
        const read = readNumber(this.box.value, this.getAttribute('unit') ?? '');
        if (read !== undefined && !(read === null && this.hasAttribute('required'))) this.keep(read === null ? null : this.fit(read));
        this.box.value = this.show(this.value);
        this.markTyped();
    }
    stepBy(dir) {
        const read = readNumber(this.box.value, this.getAttribute('unit') ?? '');
        const from = typeof read === 'number' ? read : this.value;
        this.keep(this.fit(from === null ? (Number.isFinite(this.min) ? this.min : 0) : from + dir * this.step));
        this.box.value = this.show(this.value);
        this.markTyped();
    }
    show(v) {
        if (v === null) return '';
        if (this.format) return this.format(v);
        return (v < 0 ? '−' : '') + Math.abs(v).toLocaleString('en', { maximumFractionDigits: this.decimals }) + (this.getAttribute('unit') ?? '');
    }
    attributeChangedCallback() { this.sync(); }
    sync() {
        if (!this.box) return;
        this.box.placeholder = this.getAttribute('placeholder') ?? '';
        this.box.setAttribute('aria-label', this.getAttribute('label') ?? '');
        const aria = (name, v) => { if (v === null || !Number.isFinite(v)) this.box.removeAttribute(name); else this.box.setAttribute(name, String(v)); };
        aria('aria-valuemin', this.min);
        aria('aria-valuemax', this.max);
        aria('aria-valuenow', this.value);
        if (this.value === null) this.box.removeAttribute('aria-valuetext'); else this.box.setAttribute('aria-valuetext', this.show(this.value));
        if (this.hasAttribute('required')) this.box.setAttribute('aria-required', 'true'); else this.box.removeAttribute('aria-required');
        if (document.activeElement !== this.box) this.box.value = this.show(this.value);
        // Its own icon at its start, drawn again only when another is named.
        const name = this.getAttribute('icon'), sign = this.querySelector(':scope > .hk-icon');
        if (sign && sign.dataset.hkIcon !== name) sign.remove();
        if (name && (!sign || sign.dataset.hkIcon !== name)) { this.box.insertAdjacentHTML('beforebegin', iconSvg(name)); this.box.previousElementSibling.dataset.hkIcon = name; }
        this.markTyped();
    }
    /** Whether the box holds anything, for the icon's colour. */
    markTyped() { this.toggleAttribute('data-hk-typed', this.box.value.trim() !== ''); }
}
resettable(HkNumber, {
    same: (el, d) => el.show(el.value) === el.show(readNumber(d) ?? null),
    apply: (el, d) => { el.keep(readNumber(d) ?? null); el.sync(); },
    label: (el, d) => el.show(readNumber(d) ?? null) || 'empty',
});
define('hk-number', HkNumber);

/**
 * <hk-field><label>…</label><div class="hk-field-row"><input>[<button data-confirm>…</button>]</div></hk-field>:
 * typing. `check` (a property) gives why a value is wrong, or '' when it is right; the reason shows
 * on the line below, whose room is always kept, and the confirm button stays greyed until the value
 * is right. Enter on a right value says `confirm`; Esc says `leave`.
 */
class HkField extends HTMLElement {
    connectedCallback() {
        if (this.wired) return;
        this.wired = true;
        this.input = this.querySelector('input');
        // The caption names the field for a screen reader, but a click on it does not take the caret:
        // only the field answers the pointer (INTERFACE.md, *Stillness and layout*).
        const label = this.querySelector('label');
        this.input.id ||= 'hk-' + Math.random().toString(36).slice(2, 9);
        if (label) { label.id ||= this.input.id + '-name'; this.input.setAttribute('aria-labelledby', label.id); }
        this.error = document.createElement('p');
        this.error.className = 'hk-field-error';
        this.error.setAttribute('aria-live', 'polite');
        this.error.id = this.input.id + '-why';
        this.input.setAttribute('aria-describedby', this.error.id);
        this.append(this.error);
        this.input.addEventListener('input', () => this.validate(true));
        this.input.addEventListener('keydown', e => {
            if (e.key === 'Enter') { e.preventDefault(); if (this.validate(true)) say(this, 'confirm', this.input.value); }
            // In a menu, panel or dialog, leaving the field leaves the layer too (layers.js).
            // Elsewhere Esc leaves the field itself, as the search field's does.
            if (e.key === 'Escape') { if (!this.closest('dialog, hk-popover, hk-menu')) { e.preventDefault(); e.stopPropagation(); this.input.blur(); } say(this, 'leave', this.input.value); }
        });
        this.addEventListener('click', e => { if (e.target.closest('[data-confirm]') && this.validate(true)) say(this, 'confirm', this.input.value); });
        this.validate(false);
    }
    get value() { return this.input?.value ?? ''; }
    set value(v) { if (this.input) { this.input.value = v; this.validate(false); } }
    /** Whether the value is right; `tell` shows the reason, kept back until the owner has typed. */
    validate(tell) {
        const why = this.check ? this.check(this.input.value) || '' : '';
        if (tell || !why) {
            this.error.textContent = why;
            if (why) this.setAttribute('aria-invalid', 'true'); else this.removeAttribute('aria-invalid');
        }
        const confirm = this.querySelector('[data-confirm]');
        if (confirm) { if (why) confirm.setAttribute('aria-disabled', 'true'); else confirm.removeAttribute('aria-disabled'); }
        return !why;
    }
}
resettable(HkField, { apply: (el, d) => { el.value = d; say(el, 'confirm', d); } });
define('hk-field', HkField);

/** <hk-ring value="0.4" [halted]>: progress round an icon, filling clockwise from the top; amber while halted. */
class HkRing extends HTMLElement {
    static observedAttributes = ['value'];
    connectedCallback() {
        if (!this.fill) {
            this.innerHTML = '<svg viewBox="0 0 40 40" aria-hidden="true"><circle class="hk-ring-track" cx="20" cy="20" r="17"/><circle class="hk-ring-fill" cx="20" cy="20" r="17"/></svg>';
            this.fill = this.querySelector('.hk-ring-fill');
        }
        this.attributeChangedCallback();
    }
    attributeChangedCallback() {
        if (!this.fill) return;
        const length = 2 * Math.PI * 17, v = Math.max(0, Math.min(1, parseFloat(this.getAttribute('value')) || 0));
        this.fill.setAttribute('stroke-dasharray', `${length * v} ${length}`);
    }
}
define('hk-ring', HkRing);

// --- The colour field ---------------------------------------------------------------------------

function toHsv(hex) {
    const [r, g, b] = (parseHex(hex) ?? [0, 0, 0]).map(v => v / 255);
    const max = Math.max(r, g, b), d = max - Math.min(r, g, b);
    const h = d === 0 ? 0 : max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [h * 60, max === 0 ? 0 : d / max, max];
}
function fromHsv([h, s, v]) {
    const f = n => { const k = (n + h / 60) % 6; return v - v * s * Math.max(0, Math.min(k, 4 - k, 1)); };
    return toHex([f(5) * 255, f(3) * 255, f(1) * 255]);
}

/**
 * <hk-color label="Accent" value="#6e9be8">: a colour picked by eye or typed — a swatch, the label and
 * a hex field, then a square for saturation and brightness over a strip of hues. `input` at every
 * step of a drag or a right hex typed. The hue is kept apart from the colour, so dragging to grey
 * or black does not lose it.
 */
class HkColor extends HTMLElement {
    static observedAttributes = ['value', 'label'];
    connectedCallback() {
        if (this.square) return this.sync();
        this.innerHTML = `<div class="hk-color-head"><span class="hk-color-swatch"></span><span class="hk-color-label"></span>`
            + `<hk-field><div class="hk-field-row"><input maxlength="7" spellcheck="false"></div></hk-field></div>`
            + `<div class="hk-color-square"><span class="hk-color-marker"></span></div><div class="hk-color-hues"><span class="hk-color-marker"></span></div>`;
        this.square = this.querySelector('.hk-color-square');
        this.hues = this.querySelector('.hk-color-hues');
        this.field = this.querySelector('hk-field');
        this.field.check = v => (parseHex(v) ? '' : 'Six hex digits, e.g. #1e1e22');
        this.field.addEventListener('input', e => {
            e.stopPropagation();
            const rgb = parseHex(this.field.value);
            if (rgb) { this.hsv = this.keepHue(toHex(rgb)); this.setAttribute('value', toHex(rgb)); this.draw(); say(this, 'input', this.value); }
        });
        const drag = (el, move) => el.addEventListener('pointerdown', e => {
            el.setPointerCapture(e.pointerId);
            const at = p => { const r = el.getBoundingClientRect(); move(Math.min(1, Math.max(0, (p.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (p.clientY - r.top) / r.height))); };
            at(e);
            const up = () => { el.removeEventListener('pointermove', at); el.removeEventListener('pointerup', up); say(this, 'change', this.value); };
            el.addEventListener('pointermove', at);
            el.addEventListener('pointerup', up);
        });
        drag(this.square, (x, y) => this.pick([this.hsv[0], x, 1 - y]));
        drag(this.hues, x => this.pick([x * 360, this.hsv[1], this.hsv[2]]));
        this.sync();
    }
    get value() { return this.getAttribute('value') ?? '#000000'; }
    set value(v) { this.setAttribute('value', v); }
    keepHue(hex) { const n = toHsv(hex); return n[1] === 0 && this.hsv ? [this.hsv[0], n[1], n[2]] : n; }
    pick(next) { this.hsv = next; this.setAttribute('value', fromHsv(next)); this.field.value = this.value; this.draw(); say(this, 'input', this.value); }
    attributeChangedCallback() { if (this.square && (!this.hsv || fromHsv(this.hsv) !== this.value.toLowerCase())) this.sync(); }
    sync() {
        if (!this.square) return;
        this.hsv = this.keepHue(this.value);
        this.querySelector('.hk-color-label').textContent = this.getAttribute('label') ?? '';
        this.field.querySelector('input').setAttribute('aria-label', (this.getAttribute('label') ?? 'Colour') + ', hex');
        if (!this.contains(document.activeElement)) this.field.value = this.value;
        this.draw();
    }
    draw() {
        const [h, s, v] = this.hsv;
        this.querySelector('.hk-color-swatch').style.background = this.value;
        this.square.style.setProperty('--hue', `hsl(${h} 100% 50%)`);
        Object.assign(this.square.firstChild.style, { left: s * 100 + '%', top: (1 - v) * 100 + '%' });
        Object.assign(this.hues.firstChild.style, { left: (h / 360) * 100 + '%', top: '50%' });
    }
}
resettable(HkColor, {
    same: (el, d) => el.value.toLowerCase() === d.toLowerCase(),
    apply: (el, d) => { el.value = d; el.sync(); say(el, 'change', el.value); },
});
define('hk-color', HkColor);

/**
 * <hk-reset for="text-size"> (or .target = the control): the reset arrow for a control with a
 * `default` — every setting that has one. It shows while the control differs from its default and
 * puts it back on a press; its place is kept while it is away, so nothing beside it moves. It
 * stands beside the control on its open side (before a control set right, after one set left),
 * or for a slider beside its value; the markup places it.
 */
class HkReset extends HTMLElement {
    connectedCallback() {
        // A target set before this element was defined is a plain property hiding the setter below.
        if (Object.hasOwn(this, 'target')) { const t = this.target; delete this.target; this.held = t; }
        if (!this.button) {
            this.button = document.createElement('button');
            this.button.className = 'hk-icon-button small hk-reset';
            this.button.innerHTML = iconSvg('reset');
            this.button.addEventListener('click', () => { this.target?.resetToDefault?.(); this.update(); });
            this.append(this.button);
        }
        this.watch();
    }
    disconnectedCallback() { this.unwatch?.(); }
    get target() { return this.held ?? (this.getAttribute('for') ? document.getElementById(this.getAttribute('for')) : null); }
    set target(el) { this.held = el; if (this.isConnected) this.watch(); }
    watch() {
        this.unwatch?.();
        const t = this.target;
        if (!t) { this.update(); requestAnimationFrame(() => { if (this.isConnected && this.target) this.watch(); }); return; }
        const update = () => this.update();
        for (const e of ['change', 'input', 'confirm']) t.addEventListener(e, update);
        const seen = new MutationObserver(update);
        seen.observe(t, { attributes: true, subtree: true, attributeFilter: ['value', 'checked', 'default', 'aria-pressed'] });
        this.unwatch = () => { for (const e of ['change', 'input', 'confirm']) t.removeEventListener(e, update); seen.disconnect(); };
        customElements.whenDefined(t.localName).then(update, update);
        update();
    }
    update() {
        if (!this.button) return;
        const t = this.target, shown = t?.atDefault?.() === false;
        this.button.classList.toggle('away', !shown);
        // Going away with the focus, it lets it go at once, as when it was hidden at once: hidden
        // only as its fade ends (H7, B), the browser takes it then, at the pointer's next move, and
        // the tooltip begun meanwhile was ended by that focusout.
        if (!shown && this.button.matches(':focus')) this.button.blur();
        this.button.tabIndex = shown ? 0 : -1;
        this.button.toggleAttribute('aria-hidden', !shown);
        const label = shown ? `Reset to ${t.defaultLabel()}` : 'Reset to default';
        this.button.setAttribute('aria-label', label);
    }
}
define('hk-reset', HkReset);

/**
 * <hk-sort value="updated" first="descending">Updated</hk-sort>: a column's name in a list's head
 * row, a button sorting the list by it. A click on a column not sorted by sorts by it in its own
 * order (`first`, ascending unless said), a click on the one sorted by turns it round; one column
 * of a head row is sorted by at a time. The state is aria-sort ("ascending", "descending" or
 * "none"); after the name, the order's arrow, highest first or lowest first (before it in a
 * column set to the right, .hk-end, so the name keeps its edge). Says `sort` (detail: { value,
 * order }) for the owner's click; `order` set by a script is quiet. The app sorts its rows.
 */
class HkSort extends HTMLElement {
    connectedCallback() {
        if (this.button) return;
        this.setAttribute('role', 'columnheader');
        if (!this.hasAttribute('aria-sort')) this.setAttribute('aria-sort', 'none');
        this.button = document.createElement('button');
        this.button.type = 'button';
        this.button.append(document.createElement('span'));
        this.button.firstChild.textContent = this.textContent.trim();
        this.button.addEventListener('click', () => {
            const first = this.first;
            this.order = this.order === 'none' ? first : this.order === 'ascending' ? 'descending' : 'ascending';
            this.dispatchEvent(new CustomEvent('sort', { bubbles: true, detail: { value: this.value, order: this.order } }));
        });
        this.replaceChildren(this.button);
        this.draw();
    }
    get value() { return this.getAttribute('value') ?? ''; }
    get first() { return this.getAttribute('first') === 'descending' ? 'descending' : 'ascending'; }
    get order() { return this.getAttribute('aria-sort') ?? 'none'; }
    set order(o) {
        // The head row's other names, also one standing in a cell beside the search field.
        const head = this.closest('.hk-list-head') ?? this.parentElement;
        if (o !== 'none') for (const other of head?.querySelectorAll('hk-sort') ?? []) if (other !== this) other.order = 'none';
        this.setAttribute('aria-sort', o);
        this.draw();
    }
    draw() {
        if (!this.button) return;
        this.button.querySelector('svg')?.remove();
        if (this.order !== 'none') this.button.insertAdjacentHTML('beforeend', iconSvg(orderIcon(this.order)));
    }
}
define('hk-sort', HkSort);
