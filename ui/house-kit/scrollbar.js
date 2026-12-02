// The house scrollbar, drawn over the edge of what scrolls instead of taking room beside it. The
// browser's own bar takes room only while there is something to scroll, so the content moves
// sideways whenever it comes or goes; this one never does. Taken from Manhwara's kit/scrollbar.tsx.
//
//   <div class="hk-scroll"><div class="hk-scroll-area">…</div><hk-scrollbar></hk-scrollbar></div>
//       a box that scrolls: the bar finds the .hk-scroll-area beside it;
//   <hk-scrollbar page></hk-scrollbar>   the page's own, at the window's edge, with its arrows;
//   <hk-scrollbar for="id">              any element that scrolls, named by its id.
//
// The handle is dragged; a press on the track moves what scrolls evenly towards the press — a
// screen for a click, on to the pointer while held — with a short start and a short stop; the
// arrows step, and repeat while held. With nothing to scroll it draws nothing. It is for the
// pointer alone (aria-hidden): the wheel, the keys and a screen reader scroll what scrolls itself,
// the wheel in a box holding a list by whole rows (wheelByRows).

const define = (name, cls) => { if (!customElements.get(name)) customElements.define(name, cls); };

/** How fast a press on the track moves what scrolls, in screens a second: chosen by feel in Manhwara's reader. */
const trackSpeed = 20;
/** How far an arrow moves, in px, once and then on while held. */
const arrowStep = 48;
/** The handle is never shorter than this, in px. */
const minHandle = 36;
/** A turn of the wheel, in px; anything less is a touchpad's glide, left to the browser. */
const wheelTurn = 50;
/** How quickly the wheel's glide closes on its goal, in seconds for two thirds of the way (scaled by the motion setting). */
const glideTime = 0.07;
/** The glide's slowest speed, in px a second at normal motion: its last pixels go at this pace. */
const glideFloor = 300;

class HkScrollbar extends HTMLElement {
    connectedCallback() {
        this.setAttribute('aria-hidden', 'true');
        if (!this.track) {
            this.innerHTML = '<button class="hk-scroll-arrow up" tabindex="-1"></button><div class="hk-scroll-track"><div class="hk-scroll-handle"></div></div>'
                + '<button class="hk-scroll-arrow down" tabindex="-1"></button>';
            this.track = this.querySelector('.hk-scroll-track');
            this.handle = this.querySelector('.hk-scroll-handle');
            this.handle.addEventListener('pointerdown', e => this.drag(e));
            this.track.addEventListener('pointerdown', e => { if (e.target === this.track) this.page(e); });
            this.querySelector('.up').addEventListener('pointerdown', e => this.step(e, -1));
            this.querySelector('.down').addEventListener('pointerdown', e => this.step(e, 1));
        }
        this.toggleAttribute('arrows', !this.hasAttribute('no-arrows'));
        if (this.hasAttribute('page')) document.documentElement.classList.add('hk-own-scroll');
        // Connected before what it scrolls is in place (a framework writing the box): look again next frame.
        requestAnimationFrame(() => this.isConnected && this.watch());
        this.watch();
    }
    disconnectedCallback() {
        this.unwatch?.();
        if (this.hasAttribute('page') && !document.querySelector('hk-scrollbar[page]')) document.documentElement.classList.remove('hk-own-scroll');
    }
    /** The element that scrolls. */
    get scroller() {
        if (this.hasAttribute('page')) return document.scrollingElement;
        const id = this.getAttribute('for');
        return id ? document.getElementById(id) : this.parentElement?.querySelector(':scope > .hk-scroll-area');
    }
    watch() {
        const el = this.scroller;
        if (!el || el === this.watched) return;
        this.unwatch?.();
        this.watched = el;
        const page = this.hasAttribute('page');
        const read = () => this.draw();
        const source = page ? window : el;
        source.addEventListener('scroll', read, { passive: true });
        addEventListener('resize', read);
        const box = page ? document.body : el;
        const sizes = new ResizeObserver(read);
        sizes.observe(box);
        for (const child of box.children) sizes.observe(child);
        const changes = new MutationObserver(() => { for (const child of box.children) sizes.observe(child); read(); });
        changes.observe(box, { childList: true, subtree: true });
        const wheel = e => this.wheelByRows(e);
        if (!page) el.addEventListener('wheel', wheel, { passive: false });
        this.unwatch = () => {
            source.removeEventListener('scroll', read); removeEventListener('resize', read); sizes.disconnect(); changes.disconnect();
            el.removeEventListener('wheel', wheel); this.glide = null; this.watched = null;
        };
        read();
    }
    /**
     * In a box holding a list, a turn of the wheel moves it on to a row's edge, gliding: as many
     * rows' edges on as the browser's own turn is long (one at least), the edges where the rows
     * stand, so a zoomed page does not drift. From between two rows (where the bar or a key may
     * leave it) the first edge is the next one. Turns in quick succession move the one goal on. A
     * touchpad, Ctrl (zoom) and Shift (sideways) are the browser's; a box already at its end and not
     * gliding lets the turn go on to what is around it. So is a turn the browser will not let be
     * stopped: when a turn gone on to the page has carried the box from under the pointer, Chrome
     * sends the next so and scrolls the page with it, yet it still comes to the box until the page's
     * script hears of the move, and a glide as well would move the box and the page together.
     */
    wheelByRows(e) {
        const el = this.watched;
        const list = el.querySelector(':scope > :is(hk-picks, .hk-list)');
        const rows = list ? [...list.querySelectorAll('.hk-row')].filter(r => r.offsetParent !== null) : [];
        if (!e.cancelable || !rows.length || e.ctrlKey || e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
        const px = e.deltaMode === 1 ? e.deltaY * 40 : e.deltaMode === 2 ? e.deltaY * el.clientHeight : e.deltaY;
        if (Math.abs(px) < wheelTurn) return;
        const dir = Math.sign(px), max = el.scrollHeight - el.clientHeight;
        if (!this.glide && (dir > 0 ? el.scrollTop >= max - 0.5 : el.scrollTop <= 0.5)) return;
        e.preventDefault();
        // Each row's edge as the scroll position that starts it under the head row.
        const origin = el.getBoundingClientRect().top - el.scrollTop;
        const head = list.querySelector(':scope > .hk-list-head')?.getBoundingClientRect().height ?? 0;
        const edges = rows.map(r => r.getBoundingClientRect().top - origin - head);
        const count = Math.max(1, Math.round(Math.abs(px) / rows[0].getBoundingClientRect().height));
        const from = this.glide?.goal ?? el.scrollTop;
        const ahead = dir > 0 ? edges.filter(t => t > from + 0.5) : edges.filter(t => t < from - 0.5).reverse();
        const goal = Math.min(max, Math.max(0, ahead[count - 1] ?? (dir > 0 ? max : 0)));
        this.glideTo(goal);
    }
    /** The wheel's glide: eases out on to its goal and stops exactly there; a new goal carries it on. */
    glideTo(goal) {
        const el = this.watched;
        if (document.documentElement.dataset.motion === 'off') { this.glide = null; el.scrollTop = goal; return; }
        if (this.glide) { this.glide.goal = goal; return; }
        const scale = parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--motion-scale')) || 1;
        const g = this.glide = { goal, pos: el.scrollTop, set: el.scrollTop, last: performance.now(), tau: glideTime * scale };
        const frame = now => {
            if (this.glide !== g) return;
            // Something else moved the box (the bar, a key): the glide gives way.
            if (Math.abs(el.scrollTop - g.set) > 1.5) { this.glide = null; return; }
            // A frame's time is when it began, which can be before the turn that started the glide:
            // that frame moves nothing, rather than a step back.
            const dt = Math.max(0, Math.min(0.05, (now - g.last) / 1000));
            g.last = Math.max(g.last, now);
            // Eases out, but never slower than glideFloor, so the last pixels do not creep.
            const left = g.goal - g.pos, step = Math.max(Math.abs(left) * (1 - Math.exp(-dt / g.tau)), glideFloor * dt / g.tau * glideTime);
            g.pos += Math.sign(left) * Math.min(Math.abs(left), step);
            if (Math.abs(g.goal - g.pos) < 0.5) { el.scrollTop = g.goal; this.glide = null; return; }
            el.scrollTop = g.pos;
            g.set = el.scrollTop;
            requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);
    }
    measure() {
        const el = this.scroller, span = Math.max(1, el.scrollHeight - el.clientHeight);
        return { el, span, fraction: Math.min(1, Math.max(0, el.scrollTop / span)), size: Math.min(1, el.clientHeight / Math.max(1, el.scrollHeight)) };
    }
    handleHeight(m, trackHeight) { return Math.max(minHandle, m.size * trackHeight); }
    draw() {
        const el = this.scroller;
        // A box not drawn (a row's sub-rows closed) reads 0 of 0, which is not its size: the bar
        // stays as it was, so opening and closing do not turn its hidden each time, and every
        // :has() over [hidden] with it (H7: a press styled thousands of rows more).
        if (!el || (!this.hasAttribute('page') && !el.getClientRects().length)) return;
        const m = this.measure();
        if (this.hidden !== (m.size >= 1)) this.hidden = m.size >= 1;
        if (this.hidden) return;
        // A list's head row stays at the top of the box as the rows scroll under it: the bar starts below it.
        const head = this.hasAttribute('page') ? null : el.querySelector('.hk-list-head');
        const below = head ? head.getBoundingClientRect().bottom - el.getBoundingClientRect().top : 0;
        const top = below > 0 ? `${Math.round(below)}px` : '';
        if (this.style.top !== top) this.style.top = top;
        const h = this.track.clientHeight, handle = this.handleHeight(m, h);
        this.handle.style.height = handle + 'px';
        this.handle.style.top = m.fraction * Math.max(0, h - handle) + 'px';
    }
    drag(e) {
        if (e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        const m = this.measure(), startY = e.clientY;
        const travel = Math.max(1, this.track.clientHeight - this.handleHeight(m, this.track.clientHeight));
        this.classList.add('dragging');
        const move = ev => { m.el.scrollTop = Math.min(1, Math.max(0, m.fraction + (ev.clientY - startY) / travel)) * m.span; };
        const up = () => { this.classList.remove('dragging'); removeEventListener('pointermove', move); removeEventListener('pointerup', up); };
        addEventListener('pointermove', move);
        addEventListener('pointerup', up);
    }
    /**
     * A press on the track. It reaches its cruising speed in 120 ms, holds it evenly, and slows to a
     * stop over the last stretch, braking as hard as it started. The goal is a screen away; held past
     * 250 ms it becomes the place where the handle sits under the pointer, and follows the pointer,
     * only ever further in the press's direction.
     */
    page(e) {
        if (e.button !== 0) return;
        e.preventDefault();
        const el = this.scroller;
        let pointerY = e.clientY, held = true;
        const pointerGoal = () => {
            const r = this.track.getBoundingClientRect(), m = this.measure(), h = this.handleHeight(m, r.height);
            return Math.min(1, Math.max(0, (pointerY - r.top - h / 2) / Math.max(1, r.height - h))) * m.span;
        };
        const first = pointerGoal();
        if (Math.abs(first - el.scrollTop) < 2) return;
        const dir = Math.sign(first - el.scrollTop);
        const cruise = trackSpeed * el.clientHeight, accel = cruise / 0.12;
        const startTime = performance.now();
        let goal = el.scrollTop + dir * el.clientHeight * 0.9, pos = el.scrollTop, velocity = 0, last = startTime;
        const tick = now => {
            const dt = Math.min(0.05, (now - last) / 1000);
            last = now;
            if (held && now - startTime > 250) { const g = pointerGoal(); if (Math.sign(g - pos) === dir) goal = g; }
            const remaining = Math.max(0, dir * (goal - pos));
            velocity = Math.min(cruise, velocity + accel * dt, Math.sqrt(2 * accel * remaining));
            pos += dir * Math.min(remaining, velocity * dt);
            el.scrollTop = pos;
            if (remaining - velocity * dt <= 0.5 && !held) { el.scrollTop = goal; return; }
            requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
        const follow = m => { pointerY = m.clientY; };
        const stop = () => {
            held = false;
            // Let go while following the pointer, it brakes from where it is.
            if (performance.now() - startTime > 250) goal = pos + dir * Math.min(Math.max(0, dir * (goal - pos)), velocity * velocity / (2 * accel));
            removeEventListener('pointerup', stop); removeEventListener('pointermove', follow);
        };
        addEventListener('pointerup', stop);
        addEventListener('pointermove', follow);
    }
    /** An arrow: one step, then on every 25 ms by half a step while held. */
    step(e, dir) {
        if (e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        const el = this.scroller;
        el.scrollBy({ top: dir * arrowStep });
        let repeat = 0;
        const start = setTimeout(() => { repeat = setInterval(() => { el.scrollTop += dir * arrowStep / 2; }, 25); }, 300);
        const stop = () => { clearTimeout(start); clearInterval(repeat); removeEventListener('pointerup', stop); };
        addEventListener('pointerup', stop);
    }
}
define('hk-scrollbar', HkScrollbar);
