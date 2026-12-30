/**
 * theme.js
 * Light / dark / system theme. Loaded as a classic script in <head> (not a module)
 * so the saved choice applies before the first paint and the page never flashes.
 * The colours themselves use light-dark() in variables.css, which follows the
 * `color-scheme` set here. Saved in localStorage like the other settings.
 * Plain JavaScript on purpose: it lives in public/ and is copied as is, because a
 * bundled module would run after the first paint.
 */
(function () {
  var KEY = 'thali.theme';
  var ORDER = ['system', 'light', 'dark'];
  var LABELS = { system: 'System', light: 'Light', dark: 'Dark' };
  var ICONS = {
    system: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M8 20h8M12 16v4"/>',
    light: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
    dark: '<path d="M19.5 14.5A8 8 0 1 1 9.5 4.5a6.5 6.5 0 0 0 10 10z"/>'
  };
  var BAR = { light: '#f6f6f7', dark: '#0c0d10' };

  function read() {
    try {
      var t = localStorage.getItem(KEY);
      return ORDER.indexOf(t) >= 0 ? t : 'system';
    } catch (e) {
      return 'system';
    }
  }

  function effective(theme) {
    if (theme !== 'system') return theme;
    return matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }

  function apply(theme) {
    var root = document.documentElement;
    root.style.colorScheme = theme === 'system' ? 'light dark' : theme;
    root.dataset.theme = effective(theme);
    var metas = document.querySelectorAll('meta[name="theme-color"]');
    for (var i = 0; i < metas.length; i++) {
      if (theme === 'system') {
        metas[i].setAttribute('content', BAR[metas[i].dataset.scheme || 'light']);
        if (metas[i].dataset.scheme) metas[i].setAttribute('media', '(prefers-color-scheme: ' + metas[i].dataset.scheme + ')');
      } else {
        metas[i].setAttribute('content', BAR[theme]);
        metas[i].removeAttribute('media');
      }
    }
  }

  function paintButton(btn, theme) {
    var next = ORDER[(ORDER.indexOf(theme) + 1) % ORDER.length];
    btn.innerHTML = '<svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICONS[theme] + '</svg>';
    btn.setAttribute('aria-label', 'Theme: ' + LABELS[theme] + '. Switch to ' + LABELS[next]);
    btn.title = 'Theme: ' + LABELS[theme];
  }

  var current = read();
  apply(current);

  // Follow the device while on "system".
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () {
    if (current === 'system') apply(current);
  });

  document.addEventListener('DOMContentLoaded', function () {
    var btn = document.getElementById('theme-toggle');
    if (!btn) return;
    paintButton(btn, current);
    btn.addEventListener('click', function () {
      current = ORDER[(ORDER.indexOf(current) + 1) % ORDER.length];
      try { localStorage.setItem(KEY, current); } catch (e) { /* not saved: still applies now */ }
      var swap = function () { apply(current); paintButton(btn, current); };
      // Cross-fade the whole page where supported.
      if (document.startViewTransition && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
        document.startViewTransition(swap);
      } else {
        swap();
      }
      btn.classList.remove('spin');
      void btn.offsetWidth;
      btn.classList.add('spin');
    });
  });
})();
