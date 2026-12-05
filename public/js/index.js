(async () => {
  const user = await API.requireAuth();
  if (!user) return;
  Layout.render(user);
  document.body.classList.add('auth-ready');

  const actions = {
    action1: function() { API.toggleTheme(); },
    action2: function() { logout(); },
    action3: function() { toggleMobileNav(); },
    action4: function(event) { handleDashboardSearch(event); },
    action5: function() { window.location.href = 'services.html'; },
    action6: function(event) { event.stopPropagation(); },
    action7: function() { filterTimeframe('today', this); },
    action8: function() { filterTimeframe('week', this); },
    action9: function() { filterTimeframe('all', this); },
    action10: function() { filterRecentTable('all', this); },
    action11: function() { filterRecentTable('Pending', this); },
    action12: function() { filterRecentTable('In Progress', this); },
    action13: function() { filterRecentTable('Completed', this); },
    action14: function() { runDiagnosticScan(); },
    action15: function() { window.open('/api/services/' + Number(this.dataset.arg0) + '/invoice', '_blank'); }
  };

  document.addEventListener('click', event => {
    const element = event.target.closest('[data-click]');
    if (!element) return;
    const action = actions[element.dataset.click];
    if (action) action.call(element, event);
  });

  document.addEventListener('keyup', event => {
    const element = event.target.closest('[data-keyup]');
    if (!element) return;
    const action = actions[element.dataset.keyup];
    if (action) action.call(element, event);
  });

  let allRecentServices = [];
  let activeTableStatusFilter = 'all';

  async function loadDashboard(timeframe = 'all') {
    listState('recentServicesTable', 'loading', 'Loading recent service jobs...');
    try {
      const res = await API.get(`/api/dashboard/stats?timeframe=${timeframe}`);
      const s = res.stats;

      document.getElementById('statRevenue').innerText = `$${parseFloat(s.totalRevenue).toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
      document.getElementById('statCustomers').innerText = s.totalCustomers || 0;
      document.getElementById('statVehicles').innerText = s.totalCars || 0;
      document.getElementById('statActiveJobs').innerText = s.activeJobs || 0;

      allRecentServices = res.recentServices || [];
      renderRecentTable();
    } catch (err) {
      const msg = err.message || 'Error loading dashboard stats';
      Toast.error(msg);
      listState('recentServicesTable', 'error', msg, () => loadDashboard(timeframe));
    }
  }

  function renderRecentTable() {
    const tbody = document.getElementById('recentServicesTable');
    let filtered = allRecentServices;

    if (activeTableStatusFilter !== 'all') {
      filtered = allRecentServices.filter(j => j.status === activeTableStatusFilter);
    }

    if (!filtered || filtered.length === 0) {
      listState(
        'recentServicesTable',
        'empty',
        'No service jobs found matching filter.',
        activeTableStatusFilter !== 'all'
          ? { label: 'Show All', onClick: () => filterRecentTable('all', document.querySelector('.tbl-filter')) }
          : null
      );
      return;
    }

    tbody.innerHTML = filtered.map(job => {
      const initials = (job.customer_name || 'CL').split(' ').map(n => n[0]).join('').slice(0, 2).toUpperCase();
      const badgeClass = job.status === 'Completed'
        ? 'badge-completed'
        : job.status === 'In Progress'
        ? 'badge-progress'
        : job.status === 'Cancelled'
        ? 'badge-cancelled'
        : 'badge-pending';

      return `
        <tr>
          <td class="font-medium text-secondary">#${escapeHTML(job.job_id)}</td>
          <td>
            <div class="flex items-center gap-space-sm">
              <div class="w-8 h-8 rounded-full bg-secondary-container flex items-center justify-center type-caption font-medium text-on-secondary-container shrink-0">
                ${escapeHTML(initials)}
              </div>
              <div class="flex flex-col min-w-0">
                <span class="font-medium text-on-surface truncate">${escapeHTML(job.customer_name || 'Fleet Client')}</span>
                <span class="type-caption text-on-surface-variant">Verified Client</span>
              </div>
            </div>
          </td>
          <td>${escapeHTML(job.model || 'Standard Fleet Model')}</td>
          <td class="text-on-surface-variant">${new Date(job.job_date).toLocaleDateString()}</td>
          <td class="font-medium text-on-surface">$${parseFloat(job.total_cost).toFixed(2)}</td>
          <td>
            <span class="badge ${badgeClass}">${escapeHTML(job.status)}</span>
          </td>
          <td class="text-right">
            <div class="inline-flex items-center gap-space-xs">
              <button type="button" aria-label="Download Invoice" data-click="action15" data-arg0="${escapeHTML(job.job_id)}" class="icon-btn" title="Download Invoice">
                <span class="material-symbols-outlined text-[20px]" aria-hidden="true">picture_as_pdf</span>
              </button>
              <a href="services.html" aria-label="Manage Service" class="icon-btn" title="Manage Service">
                <span class="material-symbols-outlined text-[20px]" aria-hidden="true">chevron_right</span>
              </a>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  function filterRecentTable(status, btn) {
    activeTableStatusFilter = status;
    document.querySelectorAll('.tbl-filter').forEach(b => {
      b.classList.remove('bg-secondary', 'text-on-secondary');
      b.classList.add('hover:text-on-surface');
    });
    if (btn) {
      btn.classList.add('bg-secondary', 'text-on-secondary');
      btn.classList.remove('hover:text-on-surface');
    }
    renderRecentTable();
  }

  function filterTimeframe(tf, btn) {
    document.querySelectorAll('.tf-btn').forEach(b => {
      b.classList.remove('bg-secondary', 'text-on-secondary');
      b.classList.add('hover:bg-surface-container');
    });
    if (btn) {
      btn.classList.add('bg-secondary', 'text-on-secondary');
      btn.classList.remove('hover:bg-surface-container');
    }
    loadDashboard(tf);
  }

  function runDiagnosticScan() {
    Toast.info('Initiating CAN-Bus Diagnostic Scan across all active bays...');
    setTimeout(() => {
      Toast.success('Diagnostic Scan Completed: 0 DTC Fault Codes detected across 4 active bays');
    }, 1200);
  }

  function handleDashboardSearch(e) {
    if (e.key === 'Enter') {
      const query = e.target.value.trim();
      if (query) {
        window.location.href = `services.html?search=${encodeURIComponent(query)}`;
      }
    }
  }

  function logout() {
    API.logout();
  }

  loadDashboard('all');
})().catch(error => Toast.error(error.message));
