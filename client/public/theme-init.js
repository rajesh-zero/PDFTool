(function () {
  try {
    var stored = localStorage.getItem('pdflite_theme') || 'system';
    var prefersDark =
      window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
    var isDark = stored === 'dark' || (stored === 'system' && prefersDark);
    if (isDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      meta.setAttribute('content', isDark ? '#111827' : '#ffffff');
    }
  } catch (_err) {
    // Ignore storage access failures in restricted browsing modes
  }
})();
