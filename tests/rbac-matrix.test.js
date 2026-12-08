const request = require('supertest');

jest.mock('../src/config/database', () => ({
  query: jest.fn(),
  getConnection: jest.fn(),
  end: jest.fn().mockResolvedValue()
}));

const db = require('../src/config/database');
const app = require('../src/server');
const { authHeaders, mockVerifiedUser, clearUserCache, USERS, CSRF_TOKEN } = require('./helpers');

const ALL_ROLES = ['admin', 'staff', 'mechanic'];
const MUTATING = new Set(['post', 'put', 'delete', 'patch']);

const PROTECTED_ROUTES = [
  ['get', '/api/health', ['admin', 'staff']],
  ['get', '/api/dashboard/stats', ['admin', 'staff']],
  ['get', '/api/customers', ['admin', 'staff']],
  ['get', '/api/customers/1', ['admin', 'staff']],
  ['post', '/api/customers', ['admin', 'staff']],
  ['put', '/api/customers/1', ['admin', 'staff']],
  ['delete', '/api/customers/1', ['admin', 'staff']],
  ['get', '/api/cars', ['admin', 'staff']],
  ['get', '/api/cars/1', ['admin', 'staff']],
  ['post', '/api/cars', ['admin', 'staff']],
  ['put', '/api/cars/1', ['admin', 'staff']],
  ['delete', '/api/cars/1', ['admin', 'staff']],
  ['get', '/api/parts', ['admin', 'staff']],
  ['get', '/api/parts/1', ['admin', 'staff']],
  ['post', '/api/parts', ['admin', 'staff']],
  ['put', '/api/parts/1', ['admin', 'staff']],
  ['delete', '/api/parts/1', ['admin', 'staff']],
  ['get', '/api/employees', ['admin']],
  ['get', '/api/employees/1', ['admin']],
  ['post', '/api/employees', ['admin']],
  ['put', '/api/employees/1', ['admin']],
  ['delete', '/api/employees/1', ['admin']],
  ['get', '/api/services', ['admin', 'staff', 'mechanic']],
  ['get', '/api/services/technicians', ['admin', 'staff']],
  ['get', '/api/services/1', ['admin', 'staff', 'mechanic']],
  ['get', '/api/services/1/invoice', ['admin', 'staff']],
  ['post', '/api/services', ['admin', 'staff']],
  ['post', '/api/services/1/parts', ['admin', 'staff']],
  ['delete', '/api/services/1/parts/1', ['admin', 'staff']],
  ['put', '/api/services/1', ['admin', 'staff', 'mechanic']],
  ['delete', '/api/services/1', ['admin', 'staff']],
  ['get', '/api/auth/me', ['admin', 'staff', 'mechanic']],
  ['get', '/api/auth/users', ['admin']],
  ['put', '/api/auth/users/2', ['admin']],
  ['delete', '/api/auth/users/2', ['admin']],
  ['post', '/api/auth/users/2/reset-password', ['admin']],
  ['post', '/api/auth/change-password', ['admin', 'staff', 'mechanic']],
  ['post', '/api/auth/register', ['admin']],
  ['put', '/api/auth/users/1/employee', ['admin']]
];

describe('RBAC Matrix across all protected /api routes', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    clearUserCache();
  });

  afterAll(async () => {
    if (db.end) await db.end();
  });

  it.each(PROTECTED_ROUTES)('%s %s rejects unauthenticated (401) and disallowed roles (403)', async (method, path, allowedRoles) => {
    const isMutating = MUTATING.has(method);
    const unauthHeaders = isMutating
      ? { Cookie: `csrf_token=${CSRF_TOKEN}`, 'X-CSRF-Token': CSRF_TOKEN }
      : {};
    const unauthRes = await request(app)[method](path).set(unauthHeaders);
    expect(unauthRes.status).toBe(401);

    const disallowedRoles = ALL_ROLES.filter(role => !allowedRoles.includes(role));
    for (const role of disallowedRoles) {
      clearUserCache();
      mockVerifiedUser(db, USERS[role]);
      const res = await request(app)[method](path).set(authHeaders(USERS[role], { mutating: isMutating }));
      expect(res.status).toBe(403);
    }
  });
});
