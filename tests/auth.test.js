const request = require('supertest');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');

jest.mock('../src/config/database', () => {
    return {
        query: jest.fn(),
        getConnection: jest.fn(),
        end: jest.fn().mockResolvedValue()
    };
});

const db = require('../src/config/database');
const app = require('../src/server');
const { JWT_SECRET, JWT_REFRESH_SECRET, BCRYPT_ROUNDS, DEFAULT_ADMIN_PASSWORD } = require('../src/config/env');
const { requirePasswordChanged } = require('../src/middleware/authMiddleware');
const { authHeaders, mockVerifiedUser, USERS, CSRF_TOKEN, clearUserCache } = require('./helpers');

describe('Authentication & Security API Tests', () => {
    const adminPassword = 'AdminPassword123!';
    const passwordHash = bcrypt.hashSync(adminPassword, BCRYPT_ROUNDS);

    beforeEach(() => {
        jest.clearAllMocks();
        clearUserCache();
        db.getConnection.mockResolvedValue({
            query: db.query,
            beginTransaction: jest.fn().mockResolvedValue(),
            commit: jest.fn().mockResolvedValue(),
            rollback: jest.fn().mockResolvedValue(),
            release: jest.fn()
        });
    });

    afterAll(async () => {
        if (db.end) await db.end();
    });

    describe('POST /api/auth/login', () => {
        it('should reject login when user does not exist in database', async () => {
            db.query.mockResolvedValueOnce([[]]);

            const res = await request(app)
                .post('/api/auth/login')
                .set('Cookie', `csrf_token=${CSRF_TOKEN}`)
                .set('X-CSRF-Token', CSRF_TOKEN)
                .send({ username: 'nonexistent', password: 'AnyPassword123!' });

            expect(res.statusCode).toBe(401);
            expect(res.body.success).toBe(false);
            expect(res.body.message).toMatch(/invalid username or password/i);
        });

        it('should reject backdoor password (1234) when not matching database bcrypt hash', async () => {
            db.query.mockResolvedValueOnce([[{
                user_id: 1,
                username: 'admin',
                password_hash: passwordHash,
                role: 'admin',
                must_change_password: 1
            }]]);

            const res = await request(app)
                .post('/api/auth/login')
                .set('Cookie', `csrf_token=${CSRF_TOKEN}`)
                .set('X-CSRF-Token', CSRF_TOKEN)
                .send({ username: 'admin', password: '1234' });

            expect(res.statusCode).toBe(401);
            expect(res.body.success).toBe(false);
        });

        it('should reject login with incorrect password', async () => {
            db.query.mockResolvedValueOnce([[{
                user_id: 1,
                username: 'admin',
                password_hash: passwordHash,
                role: 'admin',
                must_change_password: 0
            }]]);

            const res = await request(app)
                .post('/api/auth/login')
                .set('Cookie', `csrf_token=${CSRF_TOKEN}`)
                .set('X-CSRF-Token', CSRF_TOKEN)
                .send({ username: 'admin', password: 'WrongPassword999!' });

            expect(res.statusCode).toBe(401);
            expect(res.body.success).toBe(false);
        });

        it('should authenticate successfully without returning JWT in JSON body', async () => {
            db.query
                .mockResolvedValueOnce([[{
                    user_id: 1,
                    username: 'admin',
                    password_hash: passwordHash,
                    role: 'admin',
                    must_change_password: 1
                }]])
                .mockResolvedValueOnce([{ affectedRows: 1 }]);

            const res = await request(app)
                .post('/api/auth/login')
                .set('Cookie', `csrf_token=${CSRF_TOKEN}`)
                .set('X-CSRF-Token', CSRF_TOKEN)
                .send({ username: 'admin', password: adminPassword });

            expect(res.statusCode).toBe(200);
            expect(res.body.success).toBe(true);
            expect(res.body.token).toBeUndefined();
            expect(res.body.user).toBeDefined();
            expect(res.body.user.role).toBe('admin');
            expect(res.body.user.must_change_password).toBe(true);
            expect(res.headers['set-cookie']).toBeDefined();
            const cookies = res.headers['set-cookie'].join(';');
            expect(cookies).toMatch(/access_token=/);
            expect(cookies).toMatch(/refresh_token=/);
        });

        it('should reject mutating requests without CSRF token', async () => {
            const res = await request(app)
                .post('/api/auth/login')
                .send({ username: 'admin', password: adminPassword });

            expect(res.statusCode).toBe(403);
            expect(res.body.message).toMatch(/csrf/i);
        });
    });

    describe('POST /api/auth/register - admin only', () => {
        it('should return 401 when unauthenticated', async () => {
            const res = await request(app)
                .post('/api/auth/register')
                .set('Cookie', `csrf_token=${CSRF_TOKEN}`)
                .set('X-CSRF-Token', CSRF_TOKEN)
                .send({
                    username: 'newuser',
                    password: 'SecurePassword123!',
                    role: 'staff'
                });

            expect(res.statusCode).toBe(401);
        });

        it('should return 403 when staff attempts registration', async () => {
            mockVerifiedUser(db, USERS.staff);

            const res = await request(app)
                .post('/api/auth/register')
                .set(authHeaders(USERS.staff, { mutating: true }))
                .send({
                    username: 'newuser',
                    password: 'SecurePassword123!',
                    role: 'staff'
                });

            expect(res.statusCode).toBe(403);
        });

        it('should ignore password in request body and assign default temporary password with must_change_password', async () => {
            mockVerifiedUser(db, USERS.admin);
            db.query
                .mockResolvedValueOnce([[]])
                .mockResolvedValueOnce([{ insertId: 5 }]);

            const res = await request(app)
                .post('/api/auth/register')
                .set(authHeaders(USERS.admin, { mutating: true }))
                .send({
                    username: 'newuser',
                    password: 'weak',
                    role: 'staff'
                });

            expect(res.statusCode).toBe(201);
            expect(res.body.user.must_change_password).toBe(true);
            expect(JSON.stringify(res.body)).not.toContain(DEFAULT_ADMIN_PASSWORD);
            const insertCall = db.query.mock.calls.find(c => /INSERT INTO User/i.test(c[0]));
            expect(insertCall).toBeDefined();
            const storedHash = insertCall[1][1];
            expect(await bcrypt.compare(DEFAULT_ADMIN_PASSWORD, storedHash)).toBe(true);
        });

        it('should reject invalid role (including customer)', async () => {
            mockVerifiedUser(db, USERS.admin);

            const res = await request(app)
                .post('/api/auth/register')
                .set(authHeaders(USERS.admin, { mutating: true }))
                .send({
                    username: 'superuser_test',
                    password: 'SecurePassword123!',
                    role: 'customer'
                });

            expect(res.statusCode).toBe(400);
            expect(res.body.errors).toBeDefined();
        });

        it('should register successfully as admin', async () => {
            mockVerifiedUser(db, USERS.admin);
            db.query
                .mockResolvedValueOnce([[]])
                .mockResolvedValueOnce([{ insertId: 5 }]);

            const res = await request(app)
                .post('/api/auth/register')
                .set(authHeaders(USERS.admin, { mutating: true }))
                .send({
                    username: 'newtech',
                    password: 'TechPassword123!',
                    role: 'mechanic'
                });

            expect(res.statusCode).toBe(201);
            expect(res.body.success).toBe(true);
            expect(res.body.user.role).toBe('mechanic');
        });
    });

    describe('Refresh rotation and logout revoke', () => {
        it('should rotate refresh tokens and reject reuse of revoked token', async () => {
            const user = {
                user_id: 1,
                username: 'admin',
                role: 'admin',
                must_change_password: 0
            };
            const jti = crypto.randomUUID();
            const refresh = jwt.sign(
                { id: 1, username: 'admin', role: 'admin', jti },
                JWT_REFRESH_SECRET,
                { expiresIn: '7d' }
            );

            db.query
                .mockResolvedValueOnce([[user]])
                .mockResolvedValueOnce([[{
                    jti,
                    user_id: 1,
                    expires_at: new Date(Date.now() + 86400000),
                    revoked_at: null
                }]])
                .mockResolvedValueOnce([{ affectedRows: 1 }])
                .mockResolvedValueOnce([{ affectedRows: 1 }]);

            const res = await request(app)
                .post('/api/auth/refresh')
                .set('Cookie', `refresh_token=${refresh}; csrf_token=${CSRF_TOKEN}`)
                .set('X-CSRF-Token', CSRF_TOKEN);

            expect(res.statusCode).toBe(200);
            expect(res.body.token).toBeUndefined();
            expect(res.body.user.role).toBe('admin');

            db.query
                .mockResolvedValueOnce([[user]])
                .mockResolvedValueOnce([[{
                    jti,
                    user_id: 1,
                    expires_at: new Date(Date.now() + 86400000),
                    revoked_at: new Date()
                }]])
                .mockResolvedValueOnce([{ affectedRows: 2 }]);

            const reuse = await request(app)
                .post('/api/auth/refresh')
                .set('Cookie', `refresh_token=${refresh}; csrf_token=${CSRF_TOKEN}`)
                .set('X-CSRF-Token', CSRF_TOKEN);

            expect(reuse.statusCode).toBe(403);
            expect(reuse.body.message).toMatch(/reuse/i);
        });

        it('should revoke refresh token on logout', async () => {
            const jti = crypto.randomUUID();
            const refresh = jwt.sign(
                { id: 1, username: 'admin', role: 'admin', jti },
                JWT_REFRESH_SECRET,
                { expiresIn: '7d' }
            );

            db.query.mockResolvedValueOnce([{ affectedRows: 1 }]);

            const res = await request(app)
                .post('/api/auth/logout')
                .set('Cookie', `refresh_token=${refresh}; csrf_token=${CSRF_TOKEN}`)
                .set('X-CSRF-Token', CSRF_TOKEN);

            expect(res.statusCode).toBe(200);
            expect(db.query).toHaveBeenCalledWith(
                expect.stringMatching(/UPDATE RefreshToken SET revoked_at/i),
                [jti]
            );
        });
    });

    describe('GET /api/auth/me', () => {
        it('should return 401 when accessing protected route without cookie', async () => {
            const res = await request(app).get('/api/auth/me');
            expect(res.statusCode).toBe(401);
        });

        it('should reject ?token= query string authentication', async () => {
            const token = jwt.sign({ id: 1, username: 'admin', role: 'admin' }, JWT_SECRET, { expiresIn: '1h' });
            const res = await request(app).get(`/api/auth/me?token=${token}`);
            expect(res.statusCode).toBe(401);
        });

        it('should return user profile from access_token cookie after DB lookup', async () => {
            mockVerifiedUser(db, USERS.admin);

            const res = await request(app)
                .get('/api/auth/me')
                .set(authHeaders(USERS.admin));

            expect(res.statusCode).toBe(200);
            expect(res.body.user.username).toBe('admin');
            expect(res.body.user.id).toBe(1);
        });

        it('should reject tokens for deleted users', async () => {
            db.query.mockResolvedValueOnce([[]]);

            const res = await request(app)
                .get('/api/auth/me')
                .set(authHeaders(USERS.admin));

            expect(res.statusCode).toBe(401);
        });
    });

    describe('POST /api/auth/change-password', () => {
        it('should change password and clear must_change_password', async () => {
            mockVerifiedUser(db, { ...USERS.admin, must_change_password: true });
            db.query
                .mockResolvedValueOnce([[{
                    user_id: 1,
                    username: 'admin',
                    password_hash: passwordHash,
                    role: 'admin',
                    must_change_password: 1
                }]])
                .mockResolvedValueOnce([{ affectedRows: 1 }])
                .mockResolvedValueOnce([{ affectedRows: 1 }])
                .mockResolvedValueOnce([{ affectedRows: 1 }]);

            const res = await request(app)
                .post('/api/auth/change-password')
                .set(authHeaders(USERS.admin, { mutating: true }))
                .send({
                    currentPassword: adminPassword,
                    newPassword: 'NewSecurePass123!'
                });

            expect(res.statusCode).toBe(200);
            expect(res.body.user.must_change_password).toBe(false);
            expect(res.body.user.mustChangePassword).toBe(false);
        });

        it('should reject wrong current password', async () => {
            mockVerifiedUser(db, { ...USERS.admin, must_change_password: true });
            db.query.mockResolvedValueOnce([[{
                user_id: 1,
                username: 'admin',
                password_hash: passwordHash,
                role: 'admin',
                must_change_password: 1
            }]]);

            const res = await request(app)
                .post('/api/auth/change-password')
                .set(authHeaders(USERS.admin, { mutating: true }))
                .send({ currentPassword: 'WrongPassword1!', newPassword: 'NewSecurePass123!' });

            expect(res.statusCode).toBe(401);
        });

        it('should reject reusing the current password', async () => {
            mockVerifiedUser(db, { ...USERS.admin, must_change_password: true });

            const res = await request(app)
                .post('/api/auth/change-password')
                .set(authHeaders(USERS.admin, { mutating: true }))
                .send({ currentPassword: adminPassword, newPassword: adminPassword });

            expect(res.statusCode).toBe(400);
        });

        it('should reject setting the default temporary password as the new password', async () => {
            mockVerifiedUser(db, { ...USERS.admin, must_change_password: true });

            const res = await request(app)
                .post('/api/auth/change-password')
                .set(authHeaders(USERS.admin, { mutating: true }))
                .send({ currentPassword: adminPassword, newPassword: DEFAULT_ADMIN_PASSWORD });

            expect(res.statusCode).toBe(400);
        });
    });

    describe('requirePasswordChanged & admin reset-password', () => {
        it('blocks protected route with 403 PASSWORD_CHANGE_REQUIRED while flagged and allows /api/auth/me', async () => {
            mockVerifiedUser(db, { ...USERS.admin, must_change_password: true });
            const blocked = await request(app).get('/api/customers').set(authHeaders(USERS.admin));
            expect(blocked.status).toBe(403);
            expect(blocked.body.code).toBe('PASSWORD_CHANGE_REQUIRED');

            mockVerifiedUser(db, { ...USERS.admin, must_change_password: true });
            const me = await request(app).get('/api/auth/me').set(authHeaders(USERS.admin));
            expect(me.status).toBe(200);
            expect(me.body.user.mustChangePassword).toBe(true);
        });

        it('requirePasswordChanged unit check blocks flagged requests and passes unflagged', () => {
            const next = jest.fn();
            const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
            requirePasswordChanged({ user: { must_change_password: true }, originalUrl: '/api/parts' }, res, next);
            expect(res.status).toHaveBeenCalledWith(403);
            expect(res.json).toHaveBeenCalledWith(expect.objectContaining({ code: 'PASSWORD_CHANGE_REQUIRED' }));
            expect(next).not.toHaveBeenCalled();

            requirePasswordChanged({ user: { must_change_password: false }, originalUrl: '/api/parts' }, res, next);
            expect(next).toHaveBeenCalledTimes(1);
        });

        it('POST /api/auth/users/:id/reset-password rejects non-admin (403) and self-reset (400)', async () => {
            mockVerifiedUser(db, USERS.staff);
            const forbidden = await request(app)
                .post('/api/auth/users/2/reset-password')
                .set(authHeaders(USERS.staff, { mutating: true }));
            expect(forbidden.status).toBe(403);

            mockVerifiedUser(db, USERS.admin);
            const selfReset = await request(app)
                .post(`/api/auth/users/${USERS.admin.id}/reset-password`)
                .set(authHeaders(USERS.admin, { mutating: true }));
            expect(selfReset.status).toBe(400);
        });

        it('POST /api/auth/users/:id/reset-password sets flag, deletes refresh tokens, and logs [AUDIT]', async () => {
            mockVerifiedUser(db, USERS.admin);
            db.query
                .mockResolvedValueOnce([[{ user_id: 2, username: 'staff1' }]])
                .mockResolvedValueOnce([{ affectedRows: 1 }])
                .mockResolvedValueOnce([{ affectedRows: 2 }]);
            const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

            const res = await request(app)
                .post('/api/auth/users/2/reset-password')
                .set(authHeaders(USERS.admin, { mutating: true }));

            expect(res.status).toBe(200);
            expect(db.query).toHaveBeenCalledWith(
                expect.stringMatching(/UPDATE User SET password_hash = \?, must_change_password = TRUE/i),
                expect.arrayContaining([2])
            );
            expect(db.query).toHaveBeenCalledWith(
                expect.stringMatching(/DELETE FROM RefreshToken WHERE user_id = \?/i),
                [2]
            );
            expect(warnSpy).toHaveBeenCalledWith(expect.stringMatching(/\[AUDIT\].*staff1/i));
            warnSpy.mockRestore();
        });

        it('PUT /api/auth/users/:id updates role/employee and rejects self-demotion (400)', async () => {
            mockVerifiedUser(db, USERS.admin);
            db.query.mockResolvedValueOnce([[{ user_id: 1, username: 'admin', role: 'admin', employee_id: null }]]);
            const selfDemote = await request(app)
                .put(`/api/auth/users/${USERS.admin.id}`)
                .set(authHeaders(USERS.admin, { mutating: true }))
                .send({ role: 'staff' });
            expect(selfDemote.status).toBe(400);

            mockVerifiedUser(db, USERS.admin);
            db.query
                .mockResolvedValueOnce([[{ user_id: 2, username: 'staff1', role: 'staff', employee_id: null }]])
                .mockResolvedValueOnce([[{ employee_id: 3 }]])
                .mockResolvedValueOnce([{ affectedRows: 1 }]);
            const ok = await request(app)
                .put('/api/auth/users/2')
                .set(authHeaders(USERS.admin, { mutating: true }))
                .send({ username: 'mech1', role: 'mechanic', employee_id: 3 });
            expect(ok.status).toBe(200);
            expect(ok.body.user).toEqual({ user_id: 2, username: 'mech1', role: 'mechanic', employee_id: 3 });
        });

        it('DELETE /api/auth/users/:id rejects self-delete (400) and deletes user + tokens with [AUDIT]', async () => {
            mockVerifiedUser(db, USERS.admin);
            const selfDel = await request(app)
                .delete(`/api/auth/users/${USERS.admin.id}`)
                .set(authHeaders(USERS.admin, { mutating: true }));
            expect(selfDel.status).toBe(400);

            mockVerifiedUser(db, USERS.admin);
            db.query
                .mockResolvedValueOnce([[{ user_id: 2, username: 'staff1' }]])
                .mockResolvedValueOnce([{ affectedRows: 1 }])
                .mockResolvedValueOnce([{ affectedRows: 1 }]);
            const warnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});
            const ok = await request(app)
                .delete('/api/auth/users/2')
                .set(authHeaders(USERS.admin, { mutating: true }));
            expect(ok.status).toBe(200);
            expect(warnSpy).toHaveBeenCalledWith(expect.stringMatching(/\[AUDIT\].*staff1.*deleted/i));
            warnSpy.mockRestore();
        });
    });
    it('blocks protected APIs until a required password change completes', async () => {
        mockVerifiedUser(db, { ...USERS.admin, must_change_password: true });
        const res = await request(app).get('/api/customers').set(authHeaders(USERS.admin));
        expect(res.status).toBe(403);
        expect(res.body.code).toBe('PASSWORD_CHANGE_REQUIRED');
    });

    it('propagates logout revocation failures without exposing database details', async () => {
        const refresh = jwt.sign({ id: 1, jti: crypto.randomUUID() }, JWT_REFRESH_SECRET);
        db.query.mockRejectedValueOnce(new Error('private SQL details'));
        const log = jest.spyOn(console, 'error').mockImplementation(() => {});
        const res = await request(app).post('/api/auth/logout')
            .set('Cookie', `refresh_token=${refresh}; csrf_token=${CSRF_TOKEN}`)
            .set('X-CSRF-Token', CSRF_TOKEN);
        expect(res.status).toBe(500);
        expect(res.body.message).toBe('Internal Server Error');
        log.mockRestore();
    });

});
