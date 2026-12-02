// The house themes (INTERFACE.md, *The look*). A preset is a name, a background and an accent;
// every other colour is derived from those two, and contrast is enforced, not picked: a colour
// too faint on any ground words stand on (the background, its four steps, the hover shade over
// the highest a menu takes, and the accent's own tint) is moved toward white (black on a light background) in
// twentieths until it clears its floor on all of them. The owner keeps the presets: any can be
// chosen, edited, renamed, duplicated or deleted (all but the last), and Restore brings back the
// shipped ones.
//
// The Android kit implements the same rules; both pass kit/theme-table.json.

export const sharedBackground = '#141414';

/** The presets the app ships, Midnight Blue first and the default. */
export const shippedPresets = Object.freeze([
    { id: 'midnight', name: 'Midnight Blue', background: sharedBackground, accent: '#6e9be8' },
    { id: 'slate', name: 'Slate', background: sharedBackground, accent: '#8ab4c8' },
    { id: 'purple', name: 'Deep Purple', background: sharedBackground, accent: '#b18af0' },
    { id: 'forest', name: 'Forest', background: sharedBackground, accent: '#7fc08a' },
    // Teal and Lime took Nord's and Dracula's places (2026-11-28): those were named after another's
    // palette, and their accents stood 0.032 from Slate's and 0.015 from Deep Purple's (OKLab); these
    // two hues the others lacked stand at least 0.119 from every other accent and 0.14 from each status.
    { id: 'teal', name: 'Teal', background: sharedBackground, accent: '#81e4d4' },
    { id: 'lime', name: 'Lime', background: sharedBackground, accent: '#b7e170' },
    // Rose's #e890a8 stood 0.041 from the danger red, which no other red can leave (statusApart);
    // so the accent moved toward orchid, 0.106 from it (2026-11-23).
    { id: 'rose', name: 'Rose', background: sharedBackground, accent: '#f08ad0' },
    { id: 'amber', name: 'Amber', background: sharedBackground, accent: '#e6b566' },
].map(p => Object.freeze(p)));

/**
 * Shipped presets taken back, each as it shipped and the one that took its place. A browser keeps
 * the owner's whole list, so a kept one still as it shipped (name and colours) is replaced in its
 * place when the list is read, the choice following; one the owner changed is theirs and stays.
 */
const replaced = Object.freeze([
    { was: { id: 'nord', name: 'Nord', background: sharedBackground, accent: '#88c0d0' }, by: 'teal' },
    { was: { id: 'dracula', name: 'Dracula', background: sharedBackground, accent: '#bd93f9' }, by: 'lime' },
]);

// --- Colour ---------------------------------------------------------------------------------

/** '#rrggbb' (the # optional, either case) as [r, g, b], or null for anything else. */
export function parseHex(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex).trim());
    if (!m) return null;
    const n = parseInt(m[1], 16);
    return [n >> 16, (n >> 8) & 255, n & 255];
}
export function toHex(rgb) {
    return '#' + rgb.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
}
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

/** WCAG relative luminance. */
export function luminance(rgb) {
    const ch = rgb.map(v => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}
/** WCAG contrast ratio of two colours, 1 to 21. */
export function contrast(a, b) {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
}
const white = [255, 255, 255], black = [0, 0, 0];
/** Whether a background is dark: white reads better on it than black. */
const isDark = bg => contrast(white, bg) >= contrast(black, bg);

/**
 * The surfaces text stands on, each a step from the background toward white (on a light one
 * toward black, and less far): the background itself first.
 */
const surfaceSteps = Object.freeze({ '--bg': 0, '--surface-low': 0.03, '--surface': 0.06, '--surface-high': 0.102, '--surface-variant': 0.14 });
function surfacesOf(bg) {
    const dark = isDark(bg), toward = dark ? white : black;
    return Object.fromEntries(Object.entries(surfaceSteps).map(([k, t]) => [k, mix(bg, toward, dark ? t : t * 0.6)]));
}

/** The hover shade's strength (`--hover` in kit.css): ink at 7%. */
export const hoverShade = 0.07;

/**
 * Every ground words stand on: the surfaces, and the hover shade over the highest a menu takes
 * (a red item or a picked one under the pointer, lighter than `--surface-variant`). The
 * stronger shade (`--hairline-strong`) never lies under coloured words, so it is not measured.
 */
export function groundsOf(bg) {
    const surfaces = surfacesOf(bg);
    return [...Object.values(surfaces), mix(surfaces['--surface-high'], isDark(bg) ? white : black, hoverShade)];
}

/**
 * The accent's tint (`--accent-soft` in kit.css): a set chip or filter, a checked row, a chosen
 * answer, a pressed icon, a badge. 12% is the most `--surface-high` carries under the accent's
 * words in the shipped themes (16% fell to 4.24 in Midnight Blue's, 2026-11-08).
 */
export const accentTint = 0.12;
/** The surfaces a tint stands on: up to the highest, a panel's; nothing tinted on the variant. */
const tinted = ['--bg', '--surface-low', '--surface', '--surface-high'];
/** The accent's tint over each of `grounds`. */
const tintsOf = (accent, grounds) => grounds.map(s => mix(s, accent, accentTint));

/**
 * `fg` moved toward white on dark grounds (black on light ones), in twentieths, until it reaches
 * `ratio` on every one of them — the one nearest to it in lightness is the measure. `more` gives
 * grounds that depend on the colour itself (its own tint), measured too.
 */
function ensure(fg, surfaces, ratio, more = () => []) {
    const target = isDark(surfaces[0]) ? white : black;
    for (let i = 0; i <= 20; i++) {
        const c = mix(fg, target, i / 20);
        if ([...surfaces, ...more(c)].every(s => contrast(c, s) >= ratio)) return c;
    }
    return target;
}

/** The floors every derived colour clears on every surface. */
export const floors = Object.freeze({ text: 8, muted: 4.5, accent: 4.5, status: 4.5, faint: 3, outline: 3 });

/**
 * The accent on a background: its words clear their floor on every ground, and on its own tint
 * over every surface to the highest (a set chip in a panel).
 */
function accentOn(bg, accent) {
    const surfaces = surfacesOf(bg);
    return ensure(accent, groundsOf(bg), floors.accent, c => tintsOf(c, tinted.map(k => surfaces[k])));
}
/** Where grey words stand: every ground, and the accent's tint over the lower three surfaces (a checked row, a chosen answer). */
function rowGroundsOf(bg, accent) {
    const surfaces = surfacesOf(bg);
    return [...groundsOf(bg), ...tintsOf(accent, tinted.slice(0, 3).map(k => surfaces[k]))];
}

/**
 * A background on whose every surface text can clear its floor, its checked rows too: one too
 * near the middle grey for that — neither white nor black reaches 8:1 on all of them — is moved
 * toward black if it is dark (white if it is light), in twentieths, until white (or black) text does.
 */
function fitBackground(bg, accent) {
    const dark = isDark(bg), end = dark ? black : white, text = dark ? white : black;
    for (let i = 0; i <= 20; i++) {
        const c = mix(bg, end, i / 20);
        if (rowGroundsOf(c, accentOn(c, accent)).every(s => contrast(text, s) >= floors.text)) return c;
    }
    return end;
}

/** The colours of statuses, before contrast: good, a fault or a wait (amber), and what destroys (red). */
const statusColours = { good: [91, 181, 133], warn: [219, 162, 74], danger: [223, 109, 102] };
/**
 * Each status's other colour, for an accent too near its own to tell them apart: a lime green, and
 * a yellow, never the red, which is danger's, nor an orange, which stands by it (the owner's,
 * 2026-11-22 and 11-23: Forest's good and Amber's warn stood 0.036 and 0.053 from their accents).
 * The red has none: moved to its floor on a dark ground every red turns pinkish, and none stood
 * further than 0.07 from a pink accent without nearing the amber; a shipped accent stands clear of it.
 */
const statusApart = { good: [180, 224, 90], warn: [242, 224, 90] };
/** How near (OKLab) an accent stands to a status's colour before the status takes its other one. */
export const nearAccent = 0.1;

/** A colour in OKLab, [L, a, b]. */
function oklab(rgb) {
    const [r, g, b] = rgb.map(v => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
    const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
    const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
    const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
    return [0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s, 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
        0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s];
}
/** How far apart two colours are to the eye: their distance in OKLab. */
export function apart(x, y) {
    const [p, q] = [oklab(x), oklab(y)];
    return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}
/** A score's gold (a site's rating and its star, H5 item 13): no status, held to their floor. */
const scoreColour = [232, 184, 74];

/**
 * Every colour token from a background and an accent, as CSS custom properties. A background
 * that is no colour gives the shared one; an accent that is none gives Midnight Blue's.
 */
export function paletteOf(background, accent) {
    const given = parseHex(accent) ?? parseHex(shippedPresets[0].accent);
    const bg = fitBackground(parseHex(background) ?? parseHex(sharedBackground), given);
    const dark = isDark(bg);
    const toward = dark ? white : black;
    const surfaces = surfacesOf(bg), on = groundsOf(bg);
    const accentColour = accentOn(bg, given), rows = rowGroundsOf(bg, accentColour);
    // On the accent: white, or the accent's own darkest shade, whichever reads better.
    const shade = accentColour.map(v => Math.round(v * 0.14));
    const onAccent = contrast(white, accentColour) >= contrast(shade, accentColour) ? white : shade;
    // A status as painted, unless the accent as painted stands within nearAccent of it: then its
    // other colour, where that stands further from the accent (an accent between the two keeps the own).
    const status = k => {
        const own = ensure(statusColours[k], on, floors.status), other = statusApart[k] && ensure(statusApart[k], on, floors.status);
        return toHex(other && apart(own, accentColour) < nearAccent && apart(other, accentColour) > apart(own, accentColour) ? other : own);
    };
    return {
        ...Object.fromEntries(Object.entries(surfaces).map(([k, c]) => [k, toHex(c)])),
        '--accent': toHex(accentColour),
        '--on-accent': toHex(onAccent),
        '--text': toHex(ensure(mix(bg, toward, 0.945), rows, floors.text)),
        '--text-muted': toHex(ensure(mix(bg, toward, 0.63), rows, floors.muted)),
        '--text-faint': toHex(ensure(mix(bg, toward, 0.447), rows, floors.faint)),
        '--outline': toHex(ensure(mix(bg, toward, 0.3), on, floors.outline)),
        '--good': status('good'),
        '--warn': status('warn'),
        '--danger': status('danger'),
        '--score': toHex(ensure(scoreColour, on, floors.status)),
        // Hairlines and faint fills are this at a low opacity: white on dark, black on light.
        '--ink': dark ? '255 255 255' : '0 0 0',
        // Cover art behind words: darkened on a dark theme; on a light one kept bright and faded
        // into the background, so the dark words read over it (Manhwara's figures).
        '--art-dim': dark ? '0.5' : '1.05',
        '--art-fade': dark ? '1' : '0.4',
        '--scheme': dark ? 'dark' : 'light',
    };
}

/** Sets every token on `root` (the document by default). */
export function paint(palette, root = document.documentElement) {
    for (const [k, v] of Object.entries(palette)) root.style.setProperty(k, v);
    root.style.colorScheme = palette['--scheme'];
}

// --- The owner's presets ---------------------------------------------------------------------

/** A fresh state: the shipped presets, Midnight Blue chosen. */
export function initialThemes() {
    return { presets: shippedPresets.map(p => ({ ...p })), chosen: shippedPresets[0].id };
}

const sameColours = (a, b) => a.name === b.name && a.background.toLowerCase() === b.background.toLowerCase()
    && a.accent.toLowerCase() === b.accent.toLowerCase();

/** A kept list with each taken-back preset still as it shipped put back as its successor (`replaced`). */
export function withReplaced(state) {
    let { presets, chosen } = state;
    for (const r of replaced) {
        const i = presets.findIndex(p => p.id === r.was.id && sameColours(p, r.was));
        if (i < 0) continue;
        const by = shippedPresets.find(p => p.id === r.by);
        presets = presets.some(p => p.id === by.id)
            ? presets.filter((_, j) => j !== i)
            : presets.map((p, j) => (j === i ? { ...by } : p));
        if (chosen === r.was.id) chosen = by.id;
    }
    return presets === state.presets ? state : { presets, chosen };
}

/** The preset chosen, or the first one if the choice is gone. */
export function chosenPreset(state) {
    return state.presets.find(p => p.id === state.chosen) ?? state.presets[0];
}
export function choose(state, id) {
    return state.presets.some(p => p.id === id) ? { ...state, chosen: id } : state;
}
/** `changes` holds any of name, background and accent; a colour that is no colour is ignored. */
export function editPreset(state, id, changes) {
    const fix = { ...changes };
    for (const k of ['background', 'accent']) {
        if (k in fix) { const rgb = parseHex(fix[k]); if (rgb) fix[k] = toHex(rgb); else delete fix[k]; }
    }
    if ('name' in fix && !String(fix.name).trim()) delete fix.name;
    return { ...state, presets: state.presets.map(p => (p.id === id ? { ...p, ...fix } : p)) };
}
const newId = () => 'own-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
/** A copy after the preset, named "<name> copy" (or "copy 2" …), and chosen. */
export function duplicatePreset(state, id) {
    const i = state.presets.findIndex(p => p.id === id);
    if (i < 0) return state;
    const taken = new Set(state.presets.map(p => p.name));
    let name = state.presets[i].name + ' copy';
    for (let n = 2; taken.has(name); n++) name = `${state.presets[i].name} copy ${n}`;
    const copy = { ...state.presets[i], id: newId(), name };
    const presets = [...state.presets.slice(0, i + 1), copy, ...state.presets.slice(i + 1)];
    return { presets, chosen: copy.id };
}
/** Removes a preset unless it is the last one; the choice moves to the one before it. */
export function deletePreset(state, id) {
    const i = state.presets.findIndex(p => p.id === id);
    if (i < 0 || state.presets.length === 1) return state;
    const presets = state.presets.filter(p => p.id !== id);
    const chosen = state.chosen === id ? presets[Math.max(0, i - 1)].id : state.chosen;
    return { presets, chosen };
}
/** Whether Restore would change anything: a shipped preset deleted or changed. */
export function canRestore(state) {
    return shippedPresets.some(s => { const p = state.presets.find(x => x.id === s.id); return !p || !sameColours(p, s); });
}
/** Brings back every shipped preset deleted or changed, in its shipped place; the owner's own stay. */
export function restoreShipped(state) {
    const own = state.presets.filter(p => !shippedPresets.some(s => s.id === p.id));
    return { presets: [...shippedPresets.map(s => ({ ...s })), ...own], chosen: state.chosen };
}

// --- Keeping them -----------------------------------------------------------------------------

/**
 * The themes kept in this browser under `<app>.theme`, and the painted palette under
 * `<app>.palette`, which theme-early.js paints before the first frame.
 */
export function themeStore(app) {
    const key = app + '.theme', paletteKey = app + '.palette';
    return {
        load() {
            try {
                const s = JSON.parse(localStorage.getItem(key) ?? 'null');
                const ok = s && Array.isArray(s.presets) && s.presets.length > 0
                    && s.presets.every(p => p && typeof p.id === 'string' && typeof p.name === 'string' && parseHex(p.background) && parseHex(p.accent));
                return ok ? withReplaced({ presets: s.presets, chosen: String(s.chosen) }) : initialThemes();
            } catch { return initialThemes(); }
        },
        /** Keeps the state and paints its chosen preset. */
        save(state) {
            const p = chosenPreset(state);
            const palette = paletteOf(p.background, p.accent);
            paint(palette);
            try {
                localStorage.setItem(key, JSON.stringify(state));
                localStorage.setItem(paletteKey, JSON.stringify(palette));
            } catch { /* storage unavailable: the theme lasts this visit */ }
        },
    };
}

// --- Motion -----------------------------------------------------------------------------------

/** The one animations setting: how long every movement takes against Normal; Off stops them all. */
export const motionLevels = Object.freeze([
    { id: 'off', label: 'Off', scale: 0 }, { id: 'fast', label: 'Fast', scale: 0.5 },
    { id: 'normal', label: 'Normal', scale: 1 }, { id: 'slow', label: 'Slow', scale: 1.6 },
]);
/**
 * Sets the level on the document; `kinds` names each kind of movement the app has that the owner
 * switched off, which CSS reads as `[data-motion-off~="<kind>"]`.
 */
export function setMotion(level, kinds = [], root = document.documentElement) {
    const l = motionLevels.find(m => m.id === level) ?? motionLevels[2];
    root.style.setProperty('--motion-scale', String(l.scale));
    root.dataset.motion = l.id;
    root.dataset.motionOff = kinds.join(' ');
}
/**
 * The kit's kinds of movement, each one switch under Animations (H7): what each moves. An app adds
 * its own beside them, named in its own CSS as `[data-motion-off~="<kind>"]`.
 */
export const motionKinds = Object.freeze([
    { id: 'slides', label: 'Slides', moves: 'The marker under what is chosen travels to the next one.' },
    { id: 'fades', label: 'Fades', moves: 'Menus, dialogs, tooltips, messages and what appears in place come and go in a fade.' },
    { id: 'unfolds', label: 'Unfolds', moves: 'Sub-rows and a long text open from where they start.' },
    { id: 'loading', label: 'Loading', moves: 'A light passes over what waits for its content.' },
]);
/**
 * Keeps the animations an app's person chose: { level, off }, off the kinds switched off. Before
 * any choice the level is Off where the system asks for reduced motion, else Normal; a choice,
 * once saved, is kept over it.
 */
export function motionStore(app) {
    const key = app + '.motion';
    const initial = () => ({ level: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'off' : 'normal', off: [] });
    return {
        load() {
            try {
                const chosen = JSON.parse(localStorage.getItem(key) ?? 'null');
                return chosen && motionLevels.some(m => m.id === chosen.level) && Array.isArray(chosen.off)
                    ? { level: chosen.level, off: chosen.off.filter(k => typeof k === 'string') } : initial();
            } catch { return initial(); }
        },
        save(state) {
            try { localStorage.setItem(key, JSON.stringify({ level: state.level, off: state.off })); } catch { /* storage unavailable: the choice lasts this visit */ }
        },
    };
}
