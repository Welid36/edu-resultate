(() => {
  const root = document.documentElement;
  let dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  try {
    const saved = localStorage.getItem('bacTheme');
    if (saved) dark = saved === 'dark';
  } catch {}
  function apply() {
    root.dataset.theme = dark ? 'dark' : 'light';
    const button = document.getElementById('theme');
    if (!button) return;
    button.title = dark ? bacLang.t('تفعيل الوضع الفاتح','Mode clair') : bacLang.t('تفعيل الوضع الداكن','Mode sombre');
    button.setAttribute('aria-label',button.title);
  }
  apply();
  document.addEventListener('baclanguage',apply);
  document.addEventListener('DOMContentLoaded', () => {
    apply();
    document.getElementById('theme').onclick = () => {
      dark = !dark;
      apply();
      try { localStorage.setItem('bacTheme',root.dataset.theme); } catch {}
    };
  });
})();
