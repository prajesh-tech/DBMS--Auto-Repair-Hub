document.addEventListener('DOMContentLoaded', async () => {
    const themeBtn = document.getElementById('themeToggleBtn');
    if (themeBtn) themeBtn.addEventListener('click', () => API.toggleTheme());
    API.updateThemeToggleUI();

    const logoutBtn = document.getElementById('logoutBtn');
    if (logoutBtn) logoutBtn.addEventListener('click', () => API.logout());

    try {
        const res = await API.get('/api/auth/me');
        if (!res || !res.user) {
            window.location.replace('login.html');
            return;
        }
        API.setUser(res.user);
        if (!res.user.mustChangePassword && !res.user.must_change_password) {
            window.location.replace(res.user.role === 'mechanic' ? 'services.html' : 'index.html');
            return;
        }
    } catch (err) {
        window.location.replace('login.html');
        return;
    }

    document.querySelectorAll('[data-password-toggle]').forEach(btn => {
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

    const newInput = document.getElementById('cpNew');
    const hintEl = document.getElementById('cpStrengthHint');
    if (newInput && hintEl) {
        newInput.addEventListener('input', () => {
            const val = newInput.value;
            if (!val) {
                hintEl.textContent = 'Use at least 8 characters with uppercase, lowercase, digit, and special character.';
                return;
            }
            const missing = [];
            if (val.length < 8) missing.push('8+ chars');
            if (!/[A-Z]/.test(val)) missing.push('uppercase');
            if (!/[a-z]/.test(val)) missing.push('lowercase');
            if (!/[0-9]/.test(val)) missing.push('digit');
            if (!/[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(val)) missing.push('special character');
            hintEl.textContent = missing.length
                ? `Missing: ${missing.join(', ')}.`
                : 'Password meets complexity requirements.';
        });
    }

    const form = document.getElementById('changePasswordForm');
    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const errEl = document.getElementById('cpError');
        const submitBtn = document.getElementById('cpSubmitBtn');
        const btnText = document.getElementById('cpBtnText');
        const currentPassword = document.getElementById('cpCurrent').value;
        const newPassword = document.getElementById('cpNew').value;
        const confirmPassword = document.getElementById('cpConfirm').value;

        if (errEl) errEl.textContent = '';

        if (!currentPassword || !newPassword || !confirmPassword) {
            if (errEl) errEl.textContent = 'All password fields are required.';
            return;
        }
        if (newPassword !== confirmPassword) {
            if (errEl) errEl.textContent = 'New passwords do not match.';
            return;
        }

        const originalText = btnText.textContent;
        try {
            submitBtn.disabled = true;
            btnText.textContent = 'Updating...';
            const res = await API.post('/api/auth/change-password', { currentPassword, newPassword });
            if (res && res.user) API.setUser(res.user);
            if (window.Toast) Toast.success('Password updated successfully');
            const target = res?.user?.role === 'mechanic' ? 'services.html' : 'index.html';
            setTimeout(() => { window.location.replace(target); }, 350);
        } catch (err) {
            if (errEl) errEl.textContent = err.message || 'Failed to update password.';
            submitBtn.disabled = false;
            btnText.textContent = originalText;
        }
    });
});
