const bcrypt = require('bcryptjs');
const { ensureInitialAdmin, warnPendingPasswordChanges } = require('../src/config/bootstrapAdmin');
const { DEFAULT_ADMIN_PASSWORD } = require('../src/config/env');

describe('bootstrapAdmin', () => {
    it('creates initial admin with default password and must_change_password=TRUE when User table is empty', async () => {
        const db = {
            query: jest.fn()
                .mockResolvedValueOnce([[{ count: 0 }]])
                .mockResolvedValueOnce([{ insertId: 1 }])
        };
        const logSpy = jest.spyOn(console, 'log').mockImplementation(() => {});

        const result = await ensureInitialAdmin(db);

        expect(result.created).toBe(true);
        const insertCall = db.query.mock.calls[1];
        expect(insertCall[0]).toMatch(/INSERT INTO User/i);
        expect(insertCall[1][0]).toBe('admin');
        expect(await bcrypt.compare(DEFAULT_ADMIN_PASSWORD, insertCall[1][1])).toBe(true);
        expect(insertCall[1][2]).toBe('admin');
        expect(logSpy).toHaveBeenCalledWith(
            "Created initial admin account 'admin' with the default password. You will be forced to change it on first login."
        );
        logSpy.mockRestore();
    });

    it('does nothing when a user already exists', async () => {
        const db = {
            query: jest.fn().mockResolvedValueOnce([[{ count: 1 }]])
        };

        const result = await ensureInitialAdmin(db);

        expect(result.created).toBe(false);
        expect(db.query).toHaveBeenCalledTimes(1);
    });

    it('handles ER_DUP_ENTRY race safely', async () => {
        const dupErr = Object.assign(new Error('Duplicate entry'), { code: 'ER_DUP_ENTRY' });
        const db = {
            query: jest.fn()
                .mockResolvedValueOnce([[{ count: 0 }]])
                .mockRejectedValueOnce(dupErr)
        };

        const result = await ensureInitialAdmin(db);

        expect(result.created).toBe(false);
    });

    it('warnPendingPasswordChanges logs count without printing default password', async () => {
        const db = {
            query: jest.fn().mockResolvedValueOnce([[{ count: 2 }]])
        };
        const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

        const pending = await warnPendingPasswordChanges(db);

        expect(pending).toBe(2);
        expect(warnSpy).toHaveBeenCalledWith(expect.stringMatching(/2 user account/i));
        expect(warnSpy.mock.calls[0][0]).not.toContain(DEFAULT_ADMIN_PASSWORD);
        warnSpy.mockRestore();
    });
});
