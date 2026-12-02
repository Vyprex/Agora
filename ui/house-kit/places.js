// Moving around (INTERFACE.md): where each step in the browser's history was scrolled to, so Back,
// Forward and a reload return a screen to the place it was left while a new screen opens at the
// top. The browser's own memory of it is switched off: it keeps one place per address, not per
// step, restores before a screen is drawn tall enough to reach it, and gives a new screen whatever
// the last one was scrolled to. Taken from Manhwara's places.ts (H5, item 7). A behaviour, no look.
//
//   startPlaces('manhwara')          before the first screen is drawn, naming the app (its keys
//                                    in the tab's sessionStorage, for a reload)
//   stepTo(address)                  a new screen: a step of its own; then settle(0)
//   replaceWith(address)             a variant switched in place (a Settings tab, a list's view):
//                                    the same step, its place kept, nothing scrolled
//   settle(placeOfStep())            on loading, and on each popstate (Back, Forward) once the
//                                    screen it names is drawn: put back and held while it arranges itself
//   keepOwnPlace(p), ownPlaceOfStep()  a screen scrolling within a box of its own (a reader), its
//                                    place by step as it describes it, the latest 50 kept

/** Each step's place, by the key held in its history state; kept in the tab for a reload. */
const places = new Map();
/** The place of a screen that scrolls within a box of its own, by step: the latest steps' only. */
const ownPlaces = new Map();
const ownKept = 50;
let storeKey = 'house.places', ownStoreKey = 'house.ownPlaces';
/**
 * How long a place is held while the screen arranging itself grows or shrinks around it, in ms: a
 * screen reaches its height in a few frames, and anything later is the screen changing, not arriving.
 */
const settleFor = 1000;

const newKey = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const keyOf = state => (state && typeof state === 'object' && typeof state.place === 'string' ? state.place : null);

/** The key of the step shown, given one if it has none: the first load, or an address typed. */
function current() {
    const known = keyOf(history.state);
    if (known) return known;
    const key = newKey();
    history.replaceState({ ...(history.state ?? {}), place: key }, '');
    return key;
}

/** Starts remembering, before the first screen is drawn; `app` names its keys in the tab's storage. */
export function startPlaces(app) {
    storeKey = `${app}.places`;
    ownStoreKey = `${app}.ownPlaces`;
    history.scrollRestoration = 'manual';
    try { for (const [k, y] of JSON.parse(sessionStorage.getItem(storeKey) ?? '[]')) places.set(k, y); } catch { /* storage unavailable or spoilt: places last this visit */ }
    try { for (const [k, p] of JSON.parse(sessionStorage.getItem(ownStoreKey) ?? '[]')) ownPlaces.set(k, p); } catch { /* storage unavailable or spoilt: places last this visit */ }
    addEventListener('scroll', () => { places.set(current(), scrollY); }, { passive: true });
    addEventListener('pagehide', () => {
        try {
            sessionStorage.setItem(storeKey, JSON.stringify([...places]));
            sessionStorage.setItem(ownStoreKey, JSON.stringify([...ownPlaces]));
        } catch { /* storage unavailable: a reload opens at the top */ }
    });
}

/** Where the step shown was left by a screen scrolling within its own box; undefined for a new step. */
export function ownPlaceOfStep() {
    return ownPlaces.get(current());
}

/** Keeps the place of a screen scrolling within its own box, for the step shown. */
export function keepOwnPlace(place) {
    const key = current();
    ownPlaces.delete(key);
    ownPlaces.set(key, place);
    while (ownPlaces.size > ownKept) ownPlaces.delete(ownPlaces.keys().next().value);
}

/** A new screen: a step of its own, opening at the top. */
export function stepTo(address) {
    history.pushState({ place: newKey() }, '', address);
}

/** A variant switched: the same step, its place kept. */
export function replaceWith(address) {
    history.replaceState({ ...(history.state ?? {}), place: current() }, '', address);
}

/** Where the step shown was left: on loading, and on Back or Forward before the screen is drawn. */
export function placeOfStep() {
    return places.get(current()) ?? 0;
}

/**
 * Scrolls the page to `y` and holds it there while the screen arranges itself; let go when the person
 * scrolls, clicks or types, or after `settleFor`. The browser's scroll anchoring is off meanwhile: a
 * row drawn above the place would otherwise carry the page down with it (Manhwara: Back to Home,
 * left at 600 px, landed at 1693). Returns what lets go.
 */
export function settle(y) {
    const root = document.scrollingElement;
    root.style.overflowAnchor = 'none';
    scrollTo(0, y);
    const grown = new ResizeObserver(() => scrollTo(0, y));
    const inputs = ['wheel', 'pointerdown', 'keydown', 'touchstart'];
    const timer = setTimeout(() => stop(), settleFor);
    function stop() {
        grown.disconnect();
        clearTimeout(timer);
        for (const i of inputs) removeEventListener(i, stop, true);
        root.style.overflowAnchor = '';
    }
    grown.observe(root);
    for (const i of inputs) addEventListener(i, stop, true);
    return stop;
}
