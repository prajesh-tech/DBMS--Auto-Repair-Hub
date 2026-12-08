const API = {
    user: null,
    refreshPromise: null,

    _getSessionStorage() {
        try {
            if (typeof globalThis !== 'undefined' && globalThis.sessionStorage) {
                return globalThis.sessionStorage;
            }
            if (typeof window !== 'undefined' && window.sessionStorage) {
                return window.sessionStorage;
            }
            if (typeof sessionStorage !== 'undefined') {
                return sessionStorage;
            }
        } catch (e) { }
        return null;
    },

    _getLocalStorage() {
        try {
            if (typeof globalThis !== 'undefined' && globalThis.localStorage) {
                return globalThis.localStorage;
            }
            if (typeof window !== 'undefined' && window.localStorage) {
                return window.localStorage;
            }
            if (typeof localStorage !== 'undefined') {
                return localStorage;
            }
        } catch (e) { }
        return null;
    },

    getCsrfToken() {
        const cookieStr = (typeof document !== 'undefined' && document.cookie) ? document.cookie : '';
        const match = cookieStr.match(/(?:^|;\s*)csrf_token=([^;]+)/);
        return match ? decodeURIComponent(match[1]) : '';
    },

    getUser() {
        if (this.user) return this.user;
        const storage = this._getSessionStorage();
        if (!storage || typeof storage.getItem !== 'function') return null;
        const stored = storage.getItem('user');
        if (stored) {
            try { this.user = JSON.parse(stored); } catch (e) { }
        }
        return this.user;
    },

    setUser(user) {
        this.user = user;
        const storage = this._getSessionStorage();
        if (!storage) return;
        if (user && typeof storage.setItem === 'function') {
            storage.setItem('user', JSON.stringify(user));
        } else if (typeof storage.removeItem === 'function') {
            storage.removeItem('user');
        }
    },

    clearUser() {
        this.user = null;
        const storage = this._getSessionStorage();
        if (storage && typeof storage.removeItem === 'function') {
            storage.removeItem('user');
        }
    },

    async logout() {
        try {
            await fetch('/api/auth/logout', {
                method: 'POST',
                headers: { 'X-CSRF-Token': this.getCsrfToken() },
                credentials: 'same-origin'
            });
        } catch (e) { }
        this.clearUser();
        window.location.href = 'login.html';
    },

    async requireAuth() {
        const pathname = window.location.pathname || '';
        if (pathname.endsWith('login.html') || pathname.endsWith('change-password.html')) return null;
        try {
            const res = await this.get('/api/auth/me');
            if (res && res.user) {
                this.setUser(res.user);
                if (res.user.mustChangePassword || res.user.must_change_password) {
                    window.location.replace('change-password.html');
                    return null;
                }
                this.applyRoleRestrictions(res.user);
                return res.user;
            }
        } catch (err) { }
        if (!pathname.endsWith('login.html')) {
            window.location.href = 'login.html';
        }
        return null;
    },

    async request(endpoint, options = {}, isRetry = false) {
        const method = (options.method || 'GET').toUpperCase();
        const headers = {
            'Content-Type': 'application/json',
            ...(options.headers || {})
        };
        if (['POST', 'PUT', 'DELETE', 'PATCH'].includes(method) && !headers['X-CSRF-Token']) {
            const csrfToken = this.getCsrfToken();
            if (csrfToken) headers['X-CSRF-Token'] = csrfToken;
        }

        const fetchOptions = {
            ...options,
            headers,
            credentials: 'same-origin' // Ensures HttpOnly cookies are sent automatically
        };

        try {
            const res = await fetch(endpoint, fetchOptions);

            if (res.status === 401 && !isRetry && !endpoint.includes('/api/auth/login')) {
                // Attempt automatic token refresh (shared across simultaneous 401s)
                try {
                    if (!this.refreshPromise) {
                        this.refreshPromise = fetch('/api/auth/refresh', {
                            method: 'POST',
                            headers: {
                                'Content-Type': 'application/json',
                                'X-CSRF-Token': this.getCsrfToken()
                            },
                            credentials: 'same-origin'
                        }).finally(() => {
                            this.refreshPromise = null;
                        });
                    }
                    const refreshRes = await this.refreshPromise;
                    if (refreshRes.ok) {
                        const refreshData = await refreshRes.json();
                        if (refreshData.user) this.setUser(refreshData.user);
                        return await this.request(endpoint, options, true);
                    }
                } catch (refreshErr) {
                    console.error('Refresh token failed:', refreshErr.message);
                }

                this.clearUser();
                if (!window.location.pathname.endsWith('login.html')) {
                    window.location.href = 'login.html';
                }
                throw new Error('Unauthorized or session expired');
            }

            if (res.status === 403) {
                const data = await res.json().catch(() => ({}));
                if (data.code === 'PASSWORD_CHANGE_REQUIRED' && typeof window !== 'undefined' && window.location && !window.location.pathname.endsWith('change-password.html')) {
                    window.location.replace('change-password.html');
                }
                throw new Error(data.message || 'Forbidden: Insufficient privileges');
            }

            const data = await res.json();
            if (!res.ok) {
                throw new Error(data.message || 'API Request failed');
            }
            return data;
        } catch (err) {
            if (!endpoint.includes('/api/auth/me')) {
                console.error('[API Error]:', err.message);
            }
            throw err;
        }
    },

    get(url) { return this.request(url, { method: 'GET' }); },
    post(url, body) { return this.request(url, { method: 'POST', body: JSON.stringify(body) }); },
    put(url, body) { return this.request(url, { method: 'PUT', body: JSON.stringify(body) }); },
    delete(url) { return this.request(url, { method: 'DELETE' }); },

    // Role-Based Access Control & Dynamic UI Rendering
    applyRoleRestrictions(user) {
        const currentUser = user || this.getUser();
        if (!currentUser || typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return;

        const role = currentUser.role || 'staff';
        const pathname = (typeof window !== 'undefined' && window.location && window.location.pathname) ? window.location.pathname : '';
        const currentPage = pathname.split('/').pop() || 'index.html';

        // Update User Badge in Navbar
        const badge = typeof document.getElementById === 'function' ? document.getElementById('userBadge') : null;
        if (badge && !badge.querySelector('.user-name')) {
            const roleLabels = { admin: 'Admin', staff: 'Staff', mechanic: 'Mechanic' };
            badge.innerText = `${roleLabels[role] || role} (${currentUser.username})`;
        }

        // Page Level Route Restrictions
        if (role === 'mechanic') {
            if (['employee.html', 'users.html', 'parts.html', 'customer.html', 'cars.html', 'analytics.html'].includes(currentPage)) {
                window.location.href = 'services.html';
                return;
            }
            document.querySelectorAll('a[href="employee.html"], a[href="users.html"], a[href="parts.html"], a[href="customer.html"], a[href="cars.html"], a[href="analytics.html"]').forEach(el => el.style.display = 'none');
            document.querySelectorAll('.menu-card[href="employee.html"], .menu-card[href="users.html"], .menu-card[href="parts.html"], .menu-card[href="customer.html"], .menu-card[href="cars.html"], .menu-card[href="analytics.html"]').forEach(el => el.style.display = 'none');
            document.querySelectorAll('.btn-danger, .btn-delete, [data-role="admin"], [data-role="staff"]').forEach(el => {
                if (!el.classList.contains('mechanic-allowed')) el.style.display = 'none';
            });
            document.querySelectorAll('.salary-col').forEach(el => el.style.display = 'none');
        } else if (role === 'staff') {
            if (currentPage === 'employee.html' || currentPage === 'users.html') {
                window.location.href = 'index.html';
                return;
            }
            document.querySelectorAll('a[href="employee.html"], a[href="users.html"], .menu-card[href="employee.html"], .menu-card[href="users.html"]').forEach(el => el.style.display = 'none');
            document.querySelectorAll('.btn-delete, [data-role="admin-only"], .salary-col').forEach(el => el.style.display = 'none');
        }
    },

    // Navigation & Active Link Management
    initNav() {
        if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return;
        const pathname = (typeof window !== 'undefined' && window.location && window.location.pathname) ? window.location.pathname : '';
        const currentPath = pathname.split('/').pop() || 'index.html';
        document.querySelectorAll('.nav-link').forEach(link => {
            const href = link.getAttribute('href');
            if (href === currentPath || (currentPath === '' && href === 'index.html')) {
                link.classList.add('active');
            } else {
                link.classList.remove('active');
            }
        });
    },

    // Theme Management (light / dark, persisted in localStorage, applied early by theme.js)
    getTheme() {
        return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
    },

    updateThemeToggleUI() {
        if (typeof document === 'undefined' || typeof document.querySelectorAll !== 'function') return;
        const isDark = this.getTheme() === 'dark';
        document.querySelectorAll('#themeToggleBtn, .theme-toggle-btn').forEach(btn => {
            const iconSpan = btn.querySelector ? btn.querySelector('.material-symbols-outlined') : null;
            if (iconSpan) iconSpan.textContent = isDark ? 'light_mode' : 'dark_mode';
            btn.setAttribute('aria-label', isDark ? 'Switch to light theme' : 'Switch to dark theme');
            btn.setAttribute('title', isDark ? 'Switch to light theme' : 'Switch to dark theme');
            btn.setAttribute('aria-pressed', String(isDark));
        });
    },

    applyTheme(theme, persist = true) {
        theme = theme === 'dark' ? 'dark' : 'light';
        const root = document.documentElement;
        const fadeable = persist && root.classList && typeof root.classList.add === 'function' && typeof setTimeout === 'function';
        if (fadeable) {
            root.classList.add('theme-fade');
            setTimeout(() => root.classList.remove('theme-fade'), 220);
        }
        document.documentElement.setAttribute('data-theme', theme);
        document.documentElement.classList.toggle('dark', theme === 'dark');
        if (persist) {
            const storage = this._getLocalStorage();
            if (storage && typeof storage.setItem === 'function') {
                try { storage.setItem('theme', theme); } catch (e) { }
            }
        }
        this.updateThemeToggleUI();
        if (typeof document.dispatchEvent === 'function' && typeof CustomEvent === 'function') {
            document.dispatchEvent(new CustomEvent('themechange', { detail: { theme } }));
        }
    },

    initTheme() {
        this.updateThemeToggleUI();
        this.initNav();
        const user = this.getUser();
        if (user) this.applyRoleRestrictions(user);
    },

    toggleTheme() {
        this.applyTheme(this.getTheme() === 'dark' ? 'light' : 'dark');
    },

    showChangePasswordModal() {
        const fields = [
            { id: 'cpCurrent', label: 'Current password', autocomplete: 'current-password', hint: '' },
            { id: 'cpNew', label: 'New password', autocomplete: 'new-password', hint: 'Minimum 8 characters with uppercase, lowercase, and number.' },
            { id: 'cpConfirm', label: 'Confirm new password', autocomplete: 'new-password', hint: '' }
        ];
        const fieldsHTML = fields.map(f => `
            <div class="password-change-field">
                <label for="${f.id}">${f.label}</label>
                <div class="password-change-input">
                    <input type="password" id="${f.id}" autocomplete="${f.autocomplete}" required />
                    <button type="button" class="password-visibility" data-password-toggle="${f.id}" aria-label="Show ${f.label}" aria-pressed="false">
                        <span class="material-symbols-outlined" aria-hidden="true">visibility</span>
                    </button>
                </div>
                ${f.hint ? `<p class="password-change-hint">${f.hint}</p>` : ''}
            </div>
        `).join('');

        Modal.open({
            title: 'Change Password',
            confirmText: 'Update Password',
            bodyHTML: `
                <div class="password-change-intro">
                    <span class="material-symbols-outlined password-change-icon" aria-hidden="true">lock_reset</span>
                    <div>
                        <p class="password-change-eyebrow">Security Update Required</p>
                        <p id="passwordChangeDescription">Please set a new password before accessing your account.</p>
                    </div>
                </div>
                ${fieldsHTML}
                <p id="cpError" role="alert"></p>
            `,
            onConfirm: async () => {
                const currentPassword = document.getElementById('cpCurrent').value;
                const newPassword = document.getElementById('cpNew').value;
                const confirmPassword = document.getElementById('cpConfirm').value;
                const errEl = document.getElementById('cpError');
                if (errEl) errEl.textContent = '';

                if (!currentPassword || !newPassword || !confirmPassword) {
                    if (errEl) errEl.textContent = 'All password fields are required.';
                    return;
                }
                if (newPassword !== confirmPassword) {
                    if (errEl) errEl.textContent = 'New passwords do not match.';
                    return;
                }
                try {
                    await this.post('/api/auth/change-password', { currentPassword, newPassword });
                    Modal.close();
                    if (window.Toast) Toast.success('Password updated successfully');
                    const user = this.getUser();
                    window.location.href = user?.role === 'mechanic' ? 'services.html' : 'index.html';
                } catch (err) {
                    if (errEl) errEl.textContent = err.message || 'Failed to update password.';
                }
            }
        });

        const overlay = Modal.overlay;
        if (overlay) {
            overlay.classList.add('password-change-modal');
            overlay.setAttribute('aria-describedby', 'passwordChangeDescription');
            overlay.querySelectorAll('[data-password-toggle]').forEach(btn => {
                btn.addEventListener('click', () => {
                    const input = document.getElementById(btn.dataset.passwordToggle);
                    if (!input) return;
                    const show = input.type === 'password';
                    input.type = show ? 'text' : 'password';
                    btn.setAttribute('aria-pressed', String(show));
                    const icon = btn.querySelector('.material-symbols-outlined');
                    if (icon) icon.textContent = show ? 'visibility_off' : 'visibility';
                });
            });
        }
        const first = document.getElementById('cpCurrent');
        if (first) first.focus();
    },

    // Toast Notification Utility (delegates to shared Toast)
    showToast(message, type = 'info') {
        if (window.Toast) {
            window.Toast.show(message, type);
        }
    }
};

if (typeof window !== 'undefined') {
    window.API = API;
    window.toggleMobileNav = () => {
        const drawer = document.getElementById('mobileDrawer');
        if (drawer) {
            drawer.classList.toggle('hidden');
        }
        const nav = document.querySelector('.nav-links');
        if (nav) nav.classList.toggle('nav-open');
    };
    window.debounce = (fn, delay = 300) => {
        let timer = null;
        return (...args) => {
            clearTimeout(timer);
            timer = setTimeout(() => fn(...args), delay);
        };
    };
}

if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
    document.addEventListener('click', (e) => {
        const nav = document.querySelector('.nav-links');
        const btn = document.getElementById('hamburgerBtn');
        if (nav && nav.classList.contains('nav-open')) {
            if (!nav.contains(e.target) && (!btn || !btn.contains(e.target))) {
                nav.classList.remove('nav-open');
            }
        }
    });
    document.addEventListener('DOMContentLoaded', () => API.initTheme());
}