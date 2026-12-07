window.Layout = {
  isCollapsed() {
    return document.documentElement.getAttribute('data-sidebar') === 'collapsed';
  },

  toggleSidebar() {
    const collapsed = !this.isCollapsed();
    document.documentElement.setAttribute('data-sidebar', collapsed ? 'collapsed' : 'expanded');
    try { localStorage.setItem('sidebar', collapsed ? 'collapsed' : 'expanded'); } catch (e) { }
    this.updateSidebarToggle();
  },

  updateSidebarToggle() {
    const collapsed = this.isCollapsed();
    document.querySelectorAll('[data-layout="sidebar"]').forEach(button => {
      const icon = button.querySelector('.material-symbols-outlined');
      if (icon) icon.textContent = collapsed ? 'chevron_right' : 'chevron_left';
      const label = collapsed ? 'Expand sidebar' : 'Collapse sidebar';
      button.setAttribute('aria-label', label);
      button.setAttribute('title', label);
      button.setAttribute('aria-expanded', String(!collapsed));
    });
  },

  render(user) {
    const page = location.pathname.split('/').pop() || 'index.html';
    const links = [
      ['index.html', 'dashboard', 'Dashboard', ['admin', 'staff']],
      ['analytics.html', 'analytics', 'Analytics', ['admin', 'staff']],
      ['customer.html', 'group', 'Customers', ['admin', 'staff']],
      ['cars.html', 'directions_car', 'Vehicle Fleet', ['admin', 'staff']],
      ['services.html', 'build', 'Service Jobs', ['admin', 'staff', 'mechanic']],
      ['parts.html', 'inventory_2', 'Inventory Parts', ['admin', 'staff']],
      ['employee.html', 'badge', 'Employees', ['admin']]
    ].filter(link => link[3].includes(user.role));

    const nav = links.map(([href, icon, label]) =>
      `<a class="layout-link ${page === href ? 'active' : ''}" href="${href}" aria-label="${label}" title="${label}" ${page === href ? 'aria-current="page"' : ''}><span class="material-symbols-outlined" aria-hidden="true">${icon}</span><span class="layout-link-label">${label}</span></a>`
    ).join('');

    const brand = '<a href="index.html" class="layout-brand" aria-label="Auto Repair Hub home" title="Auto Repair Hub"><img src="images/logo.webp" alt="" width="40" height="40"/><span class="layout-brand-name">Auto Repair Hub</span></a>';
    const logoutBtn = '<button type="button" class="btn btn-secondary layout-logout" data-layout="logout" aria-label="Log out" title="Log out"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5H5v14h4M13 8l4 4-4 4M9 12h12"/></svg><span class="layout-logout-label">Log out</span></button>';

    document.getElementById('sidebarSlot').innerHTML = `<aside class="layout-sidebar" aria-label="Expandable navigation">${brand}<nav aria-label="Main navigation">${nav}</nav>${logoutBtn}</aside>`;
    const pageLabel = links.find(link => link[0] === page)?.[2] || 'Auto Repair Hub';
    const roleLabel = { admin: 'Administrator', staff: 'Staff', mechanic: 'Mechanic' }[user.role] || user.role;
    const initial = escapeHTML(String(user.username || '?').trim().charAt(0).toUpperCase() || '?');
    document.getElementById('headerSlot').innerHTML = `<header class="layout-header"><button type="button" class="btn btn-secondary layout-mobile-toggle" data-layout="drawer" aria-label="Toggle navigation" aria-expanded="false"><span class="material-symbols-outlined" aria-hidden="true">menu</span></button><button type="button" class="btn btn-secondary layout-sidebar-toggle" data-layout="sidebar" aria-label="Collapse sidebar" title="Collapse sidebar" aria-expanded="true"><span class="material-symbols-outlined" aria-hidden="true">chevron_left</span></button><div class="layout-heading"><span class="layout-crumb">Auto Repair Hub</span><span class="layout-title">${escapeHTML(pageLabel)}</span></div><span class="layout-spacer"></span><button type="button" class="btn btn-secondary theme-toggle-btn" data-layout="theme" aria-label="Switch theme"><span class="material-symbols-outlined" aria-hidden="true">dark_mode</span></button><div id="userBadge" class="user-chip" title="${escapeHTML(user.username)} (${escapeHTML(roleLabel)})"><span class="user-avatar" aria-hidden="true">${initial}</span><span class="user-meta"><span class="user-name">${escapeHTML(user.username)}</span><span class="user-role">${escapeHTML(roleLabel)}</span></span></div></header>`;

    const search = document.getElementById('pageSearch');
    if (search) {
      const field = document.createElement('label');
      field.className = 'layout-search';
      field.innerHTML = '<span class="material-symbols-outlined" aria-hidden="true">search</span>';
      field.appendChild(search.content.cloneNode(true));
      document.querySelector('.layout-header').insertBefore(field, document.querySelector('.layout-header .theme-toggle-btn'));
    }
    this.updateSidebarToggle();

    const slot = document.getElementById('drawerSlot');
    if (slot) slot.innerHTML = `<div id="mobileDrawer" class="layout-drawer hidden"><nav aria-label="Mobile navigation">${nav}</nav>${logoutBtn}</div>`;

    // Bottom bar shows four key destinations plus "More" (opens the full drawer).
    const bottomOrder = ['index.html', 'customer.html', 'services.html', 'parts.html'];
    let bottomLinks = bottomOrder.map(href => links.find(link => link[0] === href)).filter(Boolean);
    if (!bottomLinks.length) bottomLinks = links.slice(0, 4);
    const linkHTML = ([href, icon, label]) =>
      `<a class="layout-link ${page === href ? 'active' : ''}" href="${href}" aria-label="${label}" title="${label}" ${page === href ? 'aria-current="page"' : ''}><span class="material-symbols-outlined" aria-hidden="true">${icon}</span><span class="layout-link-label">${label}</span></a>`;
    const moreBtn = links.length > bottomLinks.length
      ? `<button type="button" class="layout-link ${bottomLinks.some(link => link[0] === page) ? '' : 'active'}" data-layout="drawer" aria-label="More pages" aria-expanded="false"><span class="material-symbols-outlined" aria-hidden="true">menu</span><span class="layout-link-label">More</span></button>`
      : '';
    document.getElementById('bottomNavSlot').innerHTML = `<nav class="layout-bottom" aria-label="Quick navigation">${bottomLinks.map(linkHTML).join('')}${moreBtn}</nav>`;

    API.updateThemeToggleUI();

    if (!this.bound) {
      document.addEventListener('click', event => {
        const button = event.target.closest('[data-layout]');
        if (!button) return;
        if (button.dataset.layout === 'logout') API.logout();
        if (button.dataset.layout === 'theme') API.toggleTheme();
        if (button.dataset.layout === 'sidebar') Layout.toggleSidebar();
        if (button.dataset.layout === 'drawer') {
          const drawer = document.getElementById('mobileDrawer');
          if (drawer) {
            drawer.classList.toggle('hidden');
            document.querySelectorAll('[data-layout="drawer"]').forEach(b => b.setAttribute('aria-expanded', String(!drawer.classList.contains('hidden'))));
          }
        }
      });
      this.bound = true;
    }
  }
};
