(function () {
  var theme = 'light';
  try {
    var saved = localStorage.getItem('theme');
    if (saved === 'light' || saved === 'dark') theme = saved;
    else if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) theme = 'dark';
  } catch (e) { }
  document.documentElement.setAttribute('data-theme', theme);
  document.documentElement.classList.toggle('dark', theme === 'dark');
  try {
    document.documentElement.setAttribute('data-sidebar', localStorage.getItem('sidebar') === 'collapsed' ? 'collapsed' : 'expanded');
  } catch (e) { document.documentElement.setAttribute('data-sidebar', 'expanded'); }
})();
