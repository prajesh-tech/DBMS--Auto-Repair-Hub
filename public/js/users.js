let currentUser = null;
let allUsers = [];
let allEmployees = [];

const TEMP_PASSWORD_NOTE = 'ChangeMe@123';

function renderUsersTable(users) {
    const tbody = document.getElementById('usersTableBody');
    const summary = document.getElementById('usersSummary');
    if (!tbody) return;

    if (summary) {
        summary.textContent = `${users.length} account${users.length === 1 ? '' : 's'} shown`;
    }

    if (!users.length) {
        listState('usersTableBody', 'empty', 'No matching users. Try clearing the search filter or add a new account.');
        return;
    }

    tbody.innerHTML = users.map(u => {
        const isSelf = currentUser && Number(u.user_id) === Number(currentUser.id);
        const roleBadgeClass = u.role === 'admin' ? 'badge-completed' : (u.role === 'mechanic' ? 'badge-progress' : 'badge-pending');
        const statusBadge = u.must_change_password
            ? '<span class="badge badge-pending">Must change password</span>'
            : '<span class="badge badge-completed">Active</span>';
        const employeeText = u.employee_name
            ? escapeHTML(u.employee_name)
            : '<span class="text-on-surface-variant">Unlinked</span>';
        const createdText = u.created_at
            ? escapeHTML(new Date(u.created_at).toLocaleDateString())
            : '—';

        const editBtn = `<button type="button" class="btn btn-secondary btn-sm" data-click="openEditUserModal" data-id="${u.user_id}" aria-label="Edit user ${escapeHTML(u.username)}" title="Edit user">
                    <span class="material-symbols-outlined text-[16px]" aria-hidden="true">edit</span>
               </button>`;

        const rowActions = isSelf
            ? `<div class="inline-flex items-center gap-1">${editBtn}<span class="type-caption text-on-surface-variant ml-1">Current session</span></div>`
            : `<div class="inline-flex items-center gap-1">
                    ${editBtn}
                    <button type="button" class="btn btn-secondary btn-sm" data-click="confirmResetPassword" data-id="${u.user_id}" data-username="${escapeHTML(u.username)}" aria-label="Reset password for ${escapeHTML(u.username)}" title="Reset to default password">
                        <span class="material-symbols-outlined text-[16px]" aria-hidden="true">key</span>
                    </button>
                    <button type="button" class="btn btn-danger btn-sm" data-click="confirmDeleteUser" data-id="${u.user_id}" data-username="${escapeHTML(u.username)}" aria-label="Delete user ${escapeHTML(u.username)}" title="Delete user">
                        <span class="material-symbols-outlined text-[16px]" aria-hidden="true">delete</span>
                    </button>
               </div>`;

        return `<tr class="border-b border-outline-variant/60 hover:bg-surface-container-low/60 transition-colors">
            <td class="py-3 px-4 font-semibold text-on-surface">${escapeHTML(u.username)}</td>
            <td class="py-3 px-4"><span class="badge ${roleBadgeClass}">${escapeHTML(u.role)}</span></td>
            <td class="py-3 px-4 text-on-surface">${employeeText}</td>
            <td class="py-3 px-4">${statusBadge}</td>
            <td class="py-3 px-4 type-caption text-on-surface-variant">${createdText}</td>
            <td class="py-3 px-4 text-right">${rowActions}</td>
        </tr>`;
    }).join('');
}

function updateStats(users) {
    const totalEl = document.getElementById('statTotalUsers');
    const pendingEl = document.getElementById('statPendingChange');
    const adminEl = document.getElementById('statAdminCount');
    if (totalEl) totalEl.textContent = String(users.length);
    if (pendingEl) pendingEl.textContent = String(users.filter(u => u.must_change_password).length);
    if (adminEl) adminEl.textContent = String(users.filter(u => u.role === 'admin').length);
}

function filterUsers() {
    const query = (document.getElementById('searchInput')?.value || '').trim().toLowerCase();
    if (!query) {
        renderUsersTable(allUsers);
        return;
    }
    const filtered = allUsers.filter(u =>
        u.username.toLowerCase().includes(query) ||
        u.role.toLowerCase().includes(query) ||
        (u.employee_name && u.employee_name.toLowerCase().includes(query))
    );
    renderUsersTable(filtered);
}

async function loadUsers() {
    listState('usersTableBody', 'loading', 'Loading user accounts...');
    try {
        const res = await API.get('/api/auth/users');
        allUsers = res.data || [];
        updateStats(allUsers);
        filterUsers();
    } catch (err) {
        listState('usersTableBody', 'error', err.message || 'Could not fetch user accounts.', loadUsers);
    }
}

async function loadEmployees() {
    try {
        const res = await API.get('/api/employees?limit=100');
        allEmployees = res.data || [];
    } catch (err) {
        allEmployees = [];
    }
}

function openAddUserModal() {
    const employeeOptions = allEmployees
        .map(emp => `<option value="${emp.employee_id}">${escapeHTML(emp.name)} (${escapeHTML(emp.role)})</option>`)
        .join('');

    Modal.open({
        title: 'Add User Account',
        confirmText: 'Create User',
        bodyHTML: `
            <div class="flex flex-col gap-space-md">
                <div>
                    <label for="newUsername" class="type-label text-on-surface block mb-1">Username</label>
                    <input id="newUsername" type="text" class="w-full" placeholder="e.g. j_smith" minlength="3" maxlength="30" required />
                    <p class="type-caption text-on-surface-variant mt-1">3-30 letters, numbers, or underscores.</p>
                </div>
                <div>
                    <label for="newUserRole" class="type-label text-on-surface block mb-1">Role</label>
                    <select id="newUserRole" class="w-full">
                        <option value="staff">Staff</option>
                        <option value="mechanic">Mechanic</option>
                        <option value="admin">Admin</option>
                    </select>
                </div>
                <div>
                    <label for="newUserEmployee" class="type-label text-on-surface block mb-1">Link Employee (optional)</label>
                    <select id="newUserEmployee" class="w-full">
                        <option value="">None (unlinked)</option>
                        ${employeeOptions}
                    </select>
                </div>
                <p class="type-caption text-on-surface-variant">
                    New accounts are created with the temporary password <strong>${escapeHTML(TEMP_PASSWORD_NOTE)}</strong> and must change it on first login.
                </p>
                <p id="addUserError" class="type-caption text-error" role="alert"></p>
            </div>
        `,
        onConfirm: async () => {
            const username = document.getElementById('newUsername')?.value.trim() || '';
            const role = document.getElementById('newUserRole')?.value || 'staff';
            const empVal = document.getElementById('newUserEmployee')?.value || '';
            const errEl = document.getElementById('addUserError');
            if (errEl) errEl.textContent = '';

            if (!username) {
                if (errEl) errEl.textContent = 'Username is required.';
                return;
            }
            const payload = { username, role };
            if (empVal) payload.employee_id = Number(empVal);

            try {
                await API.post('/api/auth/register', payload);
                Modal.close();
                if (window.Toast) Toast.success(`User "${username}" created with temporary password`);
                await loadUsers();
            } catch (err) {
                if (errEl) errEl.textContent = err.message || 'Failed to create user.';
            }
        }
    });
}

function confirmResetPassword(button) {
    const userId = button.dataset.id;
    const username = button.dataset.username || 'this user';

    Modal.open({
        title: 'Reset to Default Password',
        confirmText: 'Reset Password',
        bodyHTML: `
            <p class="type-body-md text-on-surface">
                Reset password for <strong>${escapeHTML(username)}</strong> to the temporary default
                (<strong>${escapeHTML(TEMP_PASSWORD_NOTE)}</strong>)?
            </p>
            <p class="type-caption text-on-surface-variant mt-2">
                All active sessions for this user will be signed out and they will be forced to choose a new password on next login.
            </p>
        `,
        onConfirm: async () => {
            try {
                await API.post(`/api/auth/users/${encodeURIComponent(userId)}/reset-password`, {});
                Modal.close();
                if (window.Toast) Toast.success(`Password reset for "${username}"`);
                await loadUsers();
            } catch (err) {
                if (window.Toast) Toast.error(err.message || 'Failed to reset password');
            }
        }
    });
}

function openEditUserModal(button) {
    const userId = Number(button.dataset.id);
    const target = allUsers.find(u => Number(u.user_id) === userId);
    if (!target) return;

    const isSelf = currentUser && Number(target.user_id) === Number(currentUser.id);
    const employeeOptions = allEmployees
        .map(emp => `<option value="${emp.employee_id}" ${Number(target.employee_id) === Number(emp.employee_id) ? 'selected' : ''}>${escapeHTML(emp.name)} (${escapeHTML(emp.role)})</option>`)
        .join('');

    Modal.open({
        title: `Edit User: ${escapeHTML(target.username)}`,
        confirmText: 'Save Changes',
        bodyHTML: `
            <div class="flex flex-col gap-space-md">
                <div>
                    <label for="editUsername" class="type-label text-on-surface block mb-1">Username</label>
                    <input id="editUsername" type="text" class="w-full" value="${escapeHTML(target.username)}" minlength="3" maxlength="30" required />
                </div>
                <div>
                    <label for="editUserRole" class="type-label text-on-surface block mb-1">Role</label>
                    <select id="editUserRole" class="w-full" ${isSelf ? 'disabled' : ''}>
                        <option value="staff" ${target.role === 'staff' ? 'selected' : ''}>Staff</option>
                        <option value="mechanic" ${target.role === 'mechanic' ? 'selected' : ''}>Mechanic</option>
                        <option value="admin" ${target.role === 'admin' ? 'selected' : ''}>Admin</option>
                    </select>
                </div>
                <div>
                    <label for="editUserEmployee" class="type-label text-on-surface block mb-1">Linked Employee</label>
                    <select id="editUserEmployee" class="w-full">
                        <option value="">None (unlinked)</option>
                        ${employeeOptions}
                    </select>
                </div>
                <p id="editUserError" class="type-caption text-error" role="alert"></p>
            </div>
        `,
        onConfirm: async () => {
            const username = document.getElementById('editUsername')?.value.trim() || '';
            const role = document.getElementById('editUserRole')?.value || target.role;
            const empVal = document.getElementById('editUserEmployee')?.value || '';
            const errEl = document.getElementById('editUserError');
            if (errEl) errEl.textContent = '';

            if (!username) {
                if (errEl) errEl.textContent = 'Username is required.';
                return;
            }
            const payload = {
                username,
                role,
                employee_id: empVal ? Number(empVal) : null
            };

            try {
                await API.put(`/api/auth/users/${encodeURIComponent(userId)}`, payload);
                Modal.close();
                if (window.Toast) Toast.success(`Updated user "${username}"`);
                await loadUsers();
            } catch (err) {
                if (errEl) errEl.textContent = err.message || 'Failed to update user.';
            }
        }
    });
}

function confirmDeleteUser(button) {
    const userId = button.dataset.id;
    const username = button.dataset.username || 'this user';

    Modal.open({
        title: 'Delete User Account',
        confirmText: 'Delete User',
        bodyHTML: `
            <p class="type-body-md text-on-surface">
                Permanently delete user account <strong>${escapeHTML(username)}</strong>?
            </p>
            <p class="type-caption text-on-surface-variant mt-2">
                This removes their login credentials and active sessions. Linked employee records are preserved.
            </p>
        `,
        onConfirm: async () => {
            try {
                await API.delete(`/api/auth/users/${encodeURIComponent(userId)}`);
                Modal.close();
                if (window.Toast) Toast.success(`Deleted user "${username}"`);
                await loadUsers();
            } catch (err) {
                if (window.Toast) Toast.error(err.message || 'Failed to delete user');
            }
        }
    });
}

const actions = {
    openAddUserModal,
    openEditUserModal,
    confirmResetPassword,
    confirmDeleteUser,
    loadUsers,
    filterUsers
};

document.addEventListener('DOMContentLoaded', async () => {
    const user = await API.requireAuth();
    if (!user) return;
    if (user.role !== 'admin') {
        window.location.replace(user.role === 'mechanic' ? 'services.html' : 'index.html');
        return;
    }

    currentUser = user;
    document.body.classList.add('auth-ready');
    Layout.render(user);

    document.addEventListener('click', event => {
        const trigger = event.target.closest('[data-click]');
        if (!trigger) return;
        const fn = actions[trigger.dataset.click];
        if (fn) fn(trigger);
    });

    document.addEventListener('input', event => {
        const target = event.target.closest('[data-input]');
        if (!target) return;
        const fn = actions[target.dataset.input];
        if (fn) fn(target);
    });

    await Promise.all([loadEmployees(), loadUsers()]);
});
