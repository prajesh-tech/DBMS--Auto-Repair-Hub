const request = require('supertest');

jest.mock('../src/config/database', () => ({
    query: jest.fn(),
    getConnection: jest.fn(),
    end: jest.fn().mockResolvedValue()
}));

const db = require('../src/config/database');
const app = require('../src/server');
const { authHeaders, mockDbBySql, clearUserCache, USERS } = require('./helpers');

describe('Services API & Work Order RBAC Tests', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        clearUserCache();
    });

    afterAll(async () => {
        if (db.end) await db.end();
    });

    it('should fetch service list for authenticated mechanic or staff', async () => {
        mockDbBySql(db, [
            [/SELECT COUNT\(\*\)/i, [[{ total: 1 }]]],
            [/FROM ServiceJob/i, [[{ job_id: 1, description: 'Brake Inspection', status: 'In Progress', total_cost: 150.00 }]]]
        ], { user: USERS.mechanic });

        const res = await request(app)
            .get('/api/services')
            .set(authHeaders(USERS.mechanic));

        expect(res.statusCode).toBe(200);
        expect(res.body.success).toBe(true);
        expect(res.body.data[0].description).toBe('Brake Inspection');
    });

    it('should reject service job creation with negative total_cost', async () => {
        mockDbBySql(db, [], { user: USERS.admin });

        const res = await request(app)
            .post('/api/services')
            .set(authHeaders(USERS.admin, { mutating: true }))
            .send({
                car_id: 1,
                job_date: '2026-11-01',
                description: 'Oil Flush',
                total_cost: -50.00,
                status: 'Pending'
            });

        expect(res.statusCode).toBe(400);
        expect(res.body.success).toBe(false);
    });

    it('should allow admin/staff to create a service job', async () => {
        mockDbBySql(db, [
            [/SELECT car_id FROM Car/i, [[{ car_id: 1 }]]],
            [/INSERT INTO ServiceJob/i, [{ insertId: 12 }]]
        ], { user: USERS.staff });

        const res = await request(app)
            .post('/api/services')
            .set(authHeaders(USERS.staff, { mutating: true }))
            .send({
                car_id: 1,
                job_date: '2026-11-05',
                description: 'Full Synthetic Oil Change',
                total_cost: 89.99,
                status: 'In Progress'
            });

        expect(res.statusCode).toBe(201);
        expect(res.body.success).toBe(true);
        expect(res.body.jobId).toBe(12);
    });

    it('should forbid mechanic from deleting a service job (RBAC 403)', async () => {
        mockDbBySql(db, [], { user: USERS.mechanic });

        const res = await request(app)
            .delete('/api/services/12')
            .set(authHeaders(USERS.mechanic, { mutating: true }));

        expect(res.statusCode).toBe(403);
    });

    it('should allow mechanic to update job status and notes', async () => {
        mockDbBySql(db, [
            [/UPDATE ServiceJob/i, [{ affectedRows: 1 }]]
        ], { user: USERS.mechanic });

        const res = await request(app)
            .put('/api/services/12')
            .set(authHeaders(USERS.mechanic, { mutating: true }))
            .send({
                status: 'Completed',
                description: 'Work completed and road tested.'
            });

        expect(res.statusCode).toBe(200);
        expect(res.body.success).toBe(true);
    });

    it('should reject adding/removing parts, editing total_cost/car_id/job_date, and deleting a Completed job with 409', async () => {
        const conn = {
            beginTransaction: jest.fn().mockResolvedValue(),
            query: jest.fn(),
            commit: jest.fn().mockResolvedValue(),
            rollback: jest.fn().mockResolvedValue(),
            release: jest.fn()
        };
        db.getConnection.mockResolvedValue(conn);
        conn.query.mockImplementation(async (sql) => {
            if (/FROM ServiceJob/i.test(sql)) return [[{ job_id: 1, status: 'Completed' }]];
            return [[]];
        });

        mockDbBySql(db, [
            [/SELECT status FROM ServiceJob/i, [[{ status: 'Completed' }]]],
            [/UPDATE ServiceJob/i, [{ affectedRows: 1 }]]
        ], { user: USERS.admin });

        const addRes = await request(app)
            .post('/api/services/1/parts')
            .set(authHeaders(USERS.admin, { mutating: true }))
            .send({ part_id: 2, quantity: 1 });
        expect(addRes.statusCode).toBe(409);

        const remRes = await request(app)
            .delete('/api/services/1/parts/5')
            .set(authHeaders(USERS.admin, { mutating: true }));
        expect(remRes.statusCode).toBe(409);

        const updRes = await request(app)
            .put('/api/services/1')
            .set(authHeaders(USERS.admin, { mutating: true }))
            .send({ total_cost: 999 });
        expect(updRes.statusCode).toBe(409);

        const reopenRes = await request(app)
            .put('/api/services/1')
            .set(authHeaders(USERS.admin, { mutating: true }))
            .send({ status: 'In Progress' });
        expect(reopenRes.statusCode).toBe(200);

        mockDbBySql(db, [
            [/SELECT status FROM ServiceJob/i, [[{ status: 'Completed' }]]]
        ], { user: USERS.staff });
        const staffReopenRes = await request(app)
            .put('/api/services/1')
            .set(authHeaders(USERS.staff, { mutating: true }))
            .send({ status: 'In Progress' });
        expect(staffReopenRes.statusCode).toBe(403);

        const delRes = await request(app)
            .delete('/api/services/1')
            .set(authHeaders(USERS.admin, { mutating: true }));
        expect(delRes.statusCode).toBe(409);
    });

    it('should enforce 401 and 403 on part assignment endpoints', async () => {
        const unauthRes = await request(app)
            .post('/api/services/1/parts')
            .set({ Cookie: 'csrf_token=test-csrf-token', 'X-CSRF-Token': 'test-csrf-token' })
            .send({ part_id: 2, quantity: 1 });
        expect(unauthRes.statusCode).toBe(401);

        mockDbBySql(db, [], { user: USERS.mechanic });
        const mechRes = await request(app)
            .post('/api/services/1/parts')
            .set(authHeaders(USERS.mechanic, { mutating: true }))
            .send({ part_id: 2, quantity: 1 });
        expect(mechRes.statusCode).toBe(403);
    });

    it('should accept Cancelled status on create and list filter', async () => {
        mockDbBySql(db, [
            [/SELECT car_id FROM Car/i, [[{ car_id: 1 }]]],
            [/INSERT INTO ServiceJob/i, [{ insertId: 25 }]],
            [/SELECT COUNT\(\*\)/i, [[{ total: 0 }]]],
            [/FROM ServiceJob/i, [[]]]
        ], { user: USERS.staff });

        const createRes = await request(app)
            .post('/api/services')
            .set(authHeaders(USERS.staff, { mutating: true }))
            .send({
                car_id: 1,
                job_date: '2026-11-05',
                description: 'Customer Cancelled Inspection',
                total_cost: 0,
                status: 'Cancelled'
            });
        expect(createRes.statusCode).toBe(201);

        const listRes = await request(app)
            .get('/api/services?status=Cancelled')
            .set(authHeaders(USERS.staff));
        expect(listRes.statusCode).toBe(200);
    });

    it('should return 400 on invalid status in updateService and escape LIKE wildcards in search', async () => {
        mockDbBySql(db, [
            [/SELECT COUNT\(\*\)/i, [[{ total: 0 }]]],
            [/FROM ServiceJob/i, [[]]]
        ], { user: USERS.admin });

        const badStatusRes = await request(app)
            .put('/api/services/1')
            .set(authHeaders(USERS.admin, { mutating: true }))
            .send({ status: 'UnknownStatus' });
        expect(badStatusRes.statusCode).toBe(400);

        const searchRes = await request(app)
            .get('/api/services?search=' + encodeURIComponent('100%_test'))
            .set(authHeaders(USERS.admin));
        expect(searchRes.statusCode).toBe(200);
        const listQueryCall = db.query.mock.calls.find(([sql]) => /LIKE \?/i.test(sql));
        expect(listQueryCall[1][0]).toBe('%100\\%\\_test%');
    });
});
