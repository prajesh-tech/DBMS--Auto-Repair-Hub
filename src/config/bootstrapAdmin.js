const bcrypt = require('bcryptjs');
const { BCRYPT_ROUNDS, DEFAULT_ADMIN_PASSWORD } = require('./env');

/**
 * Ensures an initial admin account exists when the User table is empty.
 * Idempotent and race-safe: relies on UNIQUE(username) and swallows ER_DUP_ENTRY.
 */
async function ensureInitialAdmin(db) {
    const [rows] = await db.query('SELECT COUNT(*) AS count FROM User');
    const count = Number(rows && rows[0] ? rows[0].count : 0);
    if (count > 0) {
        return { created: false };
    }

    const passwordHash = await bcrypt.hash(DEFAULT_ADMIN_PASSWORD, BCRYPT_ROUNDS);
    try {
        await db.query(
            'INSERT INTO User (username, password_hash, role, must_change_password) VALUES (?, ?, ?, TRUE)',
            ['admin', passwordHash, 'admin']
        );
        console.log("Created initial admin account 'admin' with the default password. You will be forced to change it on first login.");
        return { created: true };
    } catch (err) {
        if (err && (err.code === 'ER_DUP_ENTRY' || err.errno === 1062)) {
            return { created: false };
        }
        throw err;
    }
}

/**
 * Logs a single loud startup warning if any user still has must_change_password = TRUE.
 * Never prints the default password.
 */
async function warnPendingPasswordChanges(db) {
    const [rows] = await db.query('SELECT COUNT(*) AS count FROM User WHERE must_change_password = TRUE');
    const pending = Number(rows && rows[0] ? rows[0].count : 0);
    if (pending > 0) {
        console.warn(`[SECURITY WARNING] ${pending} user account(s) still require a forced password change (must_change_password = TRUE).`);
    }
    return pending;
}

module.exports = {
    ensureInitialAdmin,
    warnPendingPasswordChanges
};
