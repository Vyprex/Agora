// Paints the kept theme before the first frame. Load it as a classic script, not a module, at
// the top of <head>, naming the app: <script src="kit/theme-early.js" data-app="manhwara"></script>.
// theme.js's themeStore keeps the palette it reads.
(function () {
    var app = document.currentScript && document.currentScript.getAttribute('data-app');
    try {
        var palette = JSON.parse(localStorage.getItem(app + '.palette') || 'null');
        if (!palette) return;
        var root = document.documentElement.style;
        for (var k in palette) if (/^--[a-z-]+$/.test(k)) root.setProperty(k, palette[k]);
        root.colorScheme = palette['--scheme'];
    } catch (e) { /* storage unavailable or spoilt: the default theme in kit.css shows */ }
})();
