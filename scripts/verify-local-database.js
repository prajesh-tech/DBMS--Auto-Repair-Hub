// Opt-in integration checks create and remove only a new, randomly named local test database.
const assert = require('assert/strict');
const crypto = require('crypto');
const fs = require('fs');
const { execFileSync } = require('child_process');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
const request = require('supertest');
const config = require('../src/config/env');

async function verify() {
  if (process.env.RUN_LOCAL_DB_TESTS !== '1' || !['localhost', '127.0.0.1', '::1'].includes(config.DB_HOST)) {
    throw new Error('Set RUN_LOCAL_DB_TESTS=1 and use a loopback DB_HOST for disposable database tests');
  }
  const database = `auto_repair_hub_test_${crypto.randomBytes(8).toString('hex')}`;
  const connection = await mysql.createConnection({ host: config.DB_HOST, user: config.DB_USER, password: config.DB_PASSWORD, multipleStatements: true });
  let pool;
  try {
    await connection.query(`CREATE DATABASE \`${database}\``);
    await connection.changeUser({ database });
    let schema = fs.readFileSync('database/schema.sql', 'utf8')
      .replace(/^CREATE DATABASE[^\n]*\n/m, '').replace(/^USE[^\n]*\n/m, '')
      .replace(/^    employee_id INT NULL UNIQUE,\n/m, '')
      .replace(/^    must_change_password BOOLEAN[^\n]*\n/m, '')
      .replace(/-- 1b\. Refresh tokens[\s\S]*?-- 2\. Customers Table/, '-- 2. Customers Table')
      .replace(/^ALTER TABLE User[^\n]*\n/m, '');
    await connection.query(schema);
    // Minimal fixtures belong only to this disposable database; do not depend on demo seeds.
    await connection.query('INSERT INTO Customer (name, phone) VALUES (?, ?)', ['Migration Fixture', '555-0100']);
    await connection.query('INSERT INTO Employee (name, role) VALUES (?, ?), (?, ?)', ['Assigned Test Mechanic', 'Mechanic', 'Other Test Mechanic', 'Mechanic']);
    await connection.query('INSERT INTO Car (vin, manufacturer, model, year, customer_id) VALUES (?, ?, ?, ?, ?)', ['1HGCM82633A004352', 'Test', 'Fixture', 2020, 1]);
    await connection.query('INSERT INTO ServiceJob (car_id, employee_id, job_date, description, total_cost) VALUES (?, ?, ?, ?, ?), (?, ?, ?, ?, ?)', [1, 1, '2026-01-01', 'Assigned test work', '10.00', 1, 2, '2026-01-01', 'Other test work', '20.00']);
    await connection.query('INSERT INTO User (username, password_hash, role) VALUES (?, ?, ?)', ['legacy_test', 'not-a-login-hash', 'mechanic']);
    for (let attempt = 0; attempt < 2; attempt++) {
      execFileSync(process.execPath, ['database/migrate.js'], { env: { ...process.env, DB_NAME: database }, stdio: 'pipe' });
    }
    const [[legacy]] = await connection.query('SELECT must_change_password, employee_id FROM User WHERE username = ?', ['legacy_test']);
    assert.equal(legacy.must_change_password, 1);
    assert.equal(legacy.employee_id, null);
    const [[customers]] = await connection.query('SELECT COUNT(*) AS count FROM Customer');
    assert.equal(customers.count, 1);
    console.log('PASS: repeatable migration preserves customers and existing accounts');

    config.DB_NAME = database;
    process.env.NODE_ENV = 'test';
    const app = require('../src/server');
    pool = require('../src/config/database');
    const { ensureInitialAdmin } = require('../src/config/bootstrapAdmin');

    // Empty-database first-run admin bootstrap, forced password change, staff creation, and password reset
    await connection.query('DELETE FROM User');
    const bootstrapRes = await ensureInitialAdmin(pool);
    assert.equal(bootstrapRes.created, true);
    const bootstrapCsrfRes = await request(app).get('/login.html');
    const csrf = bootstrapCsrfRes.headers['set-cookie'].find(cookie => cookie.startsWith('csrf_token=')).split(';')[0];
    const csrfValue = csrf.slice('csrf_token='.length);
    const adminLogin = await request(app).post('/api/auth/login').set('Cookie', csrf).set('X-CSRF-Token', csrfValue)
      .send({ username: 'admin', password: config.DEFAULT_ADMIN_PASSWORD });
    assert.equal(adminLogin.status, 200);
    assert.equal(adminLogin.body.user.mustChangePassword, true);
    const initialAdminCookie = adminLogin.headers['set-cookie'].find(c => c.startsWith('access_token=')).split(';')[0];
    const blockedRes = await request(app).get('/api/customers').set('Cookie', `${csrf}; ${initialAdminCookie}`);
    assert.equal(blockedRes.status, 403);
    assert.equal(blockedRes.body.code, 'PASSWORD_CHANGE_REQUIRED');

    const newAdminPass = `${crypto.randomUUID()}Aa1!`;
    const adminChange = await request(app).post('/api/auth/change-password')
      .set('Cookie', `${csrf}; ${initialAdminCookie}`).set('X-CSRF-Token', csrfValue)
      .send({ currentPassword: config.DEFAULT_ADMIN_PASSWORD, newPassword: newAdminPass });
    assert.equal(adminChange.status, 200);
    const freshAdminCookie = adminChange.headers['set-cookie'].find(c => c.startsWith('access_token=')).split(';')[0];
    assert.equal((await request(app).get('/api/customers').set('Cookie', `${csrf}; ${freshAdminCookie}`)).status, 200);

    const createStaff = await request(app).post('/api/auth/register')
      .set('Cookie', `${csrf}; ${freshAdminCookie}`).set('X-CSRF-Token', csrfValue)
      .send({ username: 'staff_e2e', role: 'staff' });
    assert.equal(createStaff.status, 201);
    const staffId = createStaff.body.userId;
    const staffLogin = await request(app).post('/api/auth/login').set('Cookie', csrf).set('X-CSRF-Token', csrfValue)
      .send({ username: 'staff_e2e', password: config.DEFAULT_ADMIN_PASSWORD });
    assert.equal(staffLogin.status, 200);
    assert.equal(staffLogin.body.user.mustChangePassword, true);
    const staffCookie = staffLogin.headers['set-cookie'].find(c => c.startsWith('access_token=')).split(';')[0];
    assert.equal((await request(app).get('/api/customers').set('Cookie', `${csrf}; ${staffCookie}`)).status, 403);

    const resetStaff = await request(app).post(`/api/auth/users/${staffId}/reset-password`)
      .set('Cookie', `${csrf}; ${freshAdminCookie}`).set('X-CSRF-Token', csrfValue);
    assert.equal(resetStaff.status, 200);
    const [[staffAfterReset]] = await connection.query('SELECT must_change_password FROM User WHERE user_id = ?', [staffId]);
    assert.equal(staffAfterReset.must_change_password, 1);
    console.log('PASS: empty-DB admin bootstrap, forced password change, staff create, and reset');

    await connection.query('DELETE FROM RefreshToken');
    const password = `${crypto.randomUUID()}Aa1!`;
    await connection.query('INSERT INTO User (username, password_hash, role, must_change_password) VALUES (?, ?, ?, FALSE)', ['rotation_test', await bcrypt.hash(password, 12), 'admin']);
    const login = await request(app).post('/api/auth/login').set('Cookie', csrf).set('X-CSRF-Token', csrfValue).send({ username: 'rotation_test', password });
    assert.equal(login.status, 200);
    const refresh = login.headers['set-cookie'].find(cookie => cookie.startsWith('refresh_token=')).split(';')[0];
    const rotate = cookie => request(app).post('/api/auth/refresh').set('Cookie', `${csrf}; ${cookie}`).set('X-CSRF-Token', csrfValue);
    const results = await Promise.all([rotate(refresh), rotate(refresh)]);
    assert.deepEqual(results.map(res => res.status).sort(), [200, 403]);
    const replacement = results.find(res => res.status === 200).headers['set-cookie'].find(cookie => cookie.startsWith('refresh_token=')).split(';')[0];
    assert.equal((await rotate(replacement)).status, 403);
    const [[tokens]] = await connection.query('SELECT COUNT(*) AS count FROM RefreshToken WHERE revoked_at IS NULL');
    assert.equal(tokens.count, 0);
    console.log('PASS: concurrent refresh permits one rotation; replay revokes the replacement');
    const access = login.headers['set-cookie'].find(cookie => cookie.startsWith('access_token=')).split(';')[0];
    const changed = await request(app).post('/api/auth/change-password')
      .set('Cookie', `${csrf}; ${access}`).set('X-CSRF-Token', csrfValue)
      .send({ currentPassword: password, newPassword: `${crypto.randomUUID()}Bb2!` });
    assert.equal(changed.status, 200);
    const [[active]] = await connection.query('SELECT COUNT(*) AS count FROM RefreshToken WHERE revoked_at IS NULL');
    assert.equal(active.count, 1);
    console.log('PASS: password change atomically issues a replacement session');

    await connection.query('INSERT INTO User (username, password_hash, role, must_change_password, employee_id) VALUES (?, ?, ?, FALSE, ?)', ['mechanic_test', await bcrypt.hash(password, 12), 'mechanic', 1]);
    const mechanicLogin = await request(app).post('/api/auth/login').set('Cookie', csrf).set('X-CSRF-Token', csrfValue).send({ username: 'mechanic_test', password });
    assert.equal(mechanicLogin.status, 200);
    const mechanicAccess = mechanicLogin.headers['set-cookie'].find(cookie => cookie.startsWith('access_token=')).split(';')[0];
    const work = await request(app).get('/api/services').set('Cookie', `${csrf}; ${mechanicAccess}`);
    assert.equal(work.status, 200);
    assert.ok(work.body.data.length > 0);
    assert.ok(work.body.data.every(job => job.employee_id === 1 && !('total_cost' in job) && !('customer_phone' in job)));
    assert.equal((await request(app).get('/api/services/2').set('Cookie', mechanicAccess)).status, 404);
    const update = id => request(app).put(`/api/services/${id}`).set('Cookie', `${csrf}; ${mechanicAccess}`).set('X-CSRF-Token', csrfValue).send({ status: 'Completed' });
    assert.equal((await update(2)).status, 404);
    assert.equal((await update(1)).status, 200);
    console.log('PASS: real SQL scopes mechanic reads and updates to assigned jobs');

    // Core parts, concurrency, Completed-job lock, and dashboard trend checks
    const [partRes] = await connection.query(
      'INSERT INTO Part (part_name, part_number, unit_price, stock_quantity, min_stock_alert) VALUES (?, ?, ?, ?, ?)',
      ['Test Rotor', 'TST-RTR-01', '25.00', 3, 1]
    );
    const partId = partRes.insertId;

    // 1. Add part to open job 2 (initial total_cost = 20.00)
    const addPart = (qty) => request(app)
      .post('/api/services/2/parts')
      .set('Cookie', `${csrf}; ${access}`)
      .set('X-CSRF-Token', csrfValue)
      .send({ part_id: partId, quantity: qty });

    assert.equal((await addPart(2)).status, 200);
    const [[partAfterAdd]] = await connection.query('SELECT stock_quantity FROM Part WHERE part_id = ?', [partId]);
    assert.equal(partAfterAdd.stock_quantity, 1);
    const [jpRows] = await connection.query('SELECT job_part_id FROM ServiceJobPart WHERE job_id = 2 AND part_id = ?', [partId]);
    assert.equal(jpRows.length, 1);
    const [[jobAfterAdd]] = await connection.query('SELECT total_cost FROM ServiceJob WHERE job_id = 2');
    assert.equal(Number(jobAfterAdd.total_cost), 70);
    console.log('PASS: add part decrements stock, inserts ServiceJobPart, increases total_cost');

    // 2. Insufficient stock returns 400 and changes nothing
    assert.equal((await addPart(2)).status, 400);
    const [[partAfterFail]] = await connection.query('SELECT stock_quantity FROM Part WHERE part_id = ?', [partId]);
    assert.equal(partAfterFail.stock_quantity, 1);
    const [[jobAfterFail]] = await connection.query('SELECT total_cost FROM ServiceJob WHERE job_id = 2');
    assert.equal(Number(jobAfterFail.total_cost), 70);
    console.log('PASS: insufficient stock returns 400 and leaves state unchanged');

    // 3. Remove part restores stock, decreases total_cost, deletes row
    const remRes = await request(app)
      .delete(`/api/services/2/parts/${jpRows[0].job_part_id}`)
      .set('Cookie', `${csrf}; ${access}`)
      .set('X-CSRF-Token', csrfValue);
    assert.equal(remRes.status, 200);
    const [[partAfterRem]] = await connection.query('SELECT stock_quantity FROM Part WHERE part_id = ?', [partId]);
    assert.equal(partAfterRem.stock_quantity, 3);
    const [[jobAfterRem]] = await connection.query('SELECT total_cost FROM ServiceJob WHERE job_id = 2');
    assert.equal(Number(jobAfterRem.total_cost), 20);
    const [jpAfterRem] = await connection.query('SELECT job_part_id FROM ServiceJobPart WHERE job_part_id = ?', [jpRows[0].job_part_id]);
    assert.equal(jpAfterRem.length, 0);
    console.log('PASS: remove part restores stock, decreases total_cost, deletes row');

    // 4. Concurrent add of last unit: exactly one succeeds
    await connection.query('UPDATE Part SET stock_quantity = 1 WHERE part_id = ?', [partId]);
    const concurrentAdds = await Promise.all([addPart(1), addPart(1)]);
    assert.deepEqual(concurrentAdds.map(r => r.status).sort(), [200, 400]);
    const [[partAfterConcurrent]] = await connection.query('SELECT stock_quantity FROM Part WHERE part_id = ?', [partId]);
    assert.equal(partAfterConcurrent.stock_quantity, 0);
    console.log('PASS: concurrent add of last unit permits exactly one');

    // 5. Completed job rejects part changes (409)
    const completeJob2 = await request(app)
      .put('/api/services/2')
      .set('Cookie', `${csrf}; ${access}`)
      .set('X-CSRF-Token', csrfValue)
      .send({ status: 'Completed' });
    assert.equal(completeJob2.status, 200);
    assert.equal((await addPart(1)).status, 409);
    console.log('PASS: Completed job rejects part modifications with 409');

    // 6. Dashboard revenue breakdown and newest-30-day trend order
    for (let day = 1; day <= 32; day++) {
      const dateStr = day <= 30 ? `2026-06-${String(day).padStart(2, '0')}` : `2026-07-${String(day - 30).padStart(2, '0')}`;
      await connection.query(
        'INSERT INTO ServiceJob (car_id, employee_id, job_date, description, total_cost, status) VALUES (?, ?, ?, ?, ?, ?)',
        [1, 1, dateStr, `Trend job ${day}`, '10.00', 'Completed']
      );
    }
    await connection.query(
      'INSERT INTO ServiceJob (car_id, employee_id, job_date, description, total_cost, status) VALUES (?, ?, ?, ?, ?, ?)',
      [1, 1, '2026-07-03', 'Cancelled job excluded from stats', '500.00', 'Cancelled']
    );
    const statsRes = await request(app)
      .get('/api/dashboard/stats?timeframe=all')
      .set('Cookie', `${csrf}; ${access}`);
    assert.equal(statsRes.status, 200);
    const { stats, revenueTrends } = statsRes.body;
    assert.equal(Number(stats.totalRevenue), 375); // 10 (job 1) + 45 (job 2) + 320 (32 trend jobs)
    assert.equal(Number(stats.partsRevenue), 25);
    assert.equal(Number(stats.laborRevenue), Number(stats.totalRevenue) - Number(stats.partsRevenue));
    assert.equal(revenueTrends.length, 30);
    assert.equal(revenueTrends[0].date, '2026-06-03');
    assert.equal(revenueTrends[29].date, '2026-07-02');
    console.log('PASS: dashboard revenue breakdown and newest-30-day trend order');

  } finally {
    if (pool) await pool.end();
    await connection.query(`DROP DATABASE IF EXISTS \`${database}\``);
    await connection.end();
  }
}
verify().catch(err => { console.error('Local integration verification failed:', err.message); process.exitCode = 1; });
