const request = require('supertest');

jest.mock('../src/config/database', () => ({
  query: jest.fn(),
  getConnection: jest.fn(),
  end: jest.fn().mockResolvedValue()
}));

const db = require('../src/config/database');
const app = require('../src/server');
const { authHeaders, mockVerifiedUser, clearUserCache, USERS } = require('./helpers');

describe('Dashboard Stats API', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    clearUserCache();
  });

  afterAll(async () => {
    if (db.end) await db.end();
  });

  it('selects newest 30 days in revenueTrends before chronological ordering', async () => {
    mockVerifiedUser(db, USERS.admin);
    db.query
      .mockResolvedValueOnce([[{ totalCustomers: 5 }]])
      .mockResolvedValueOnce([[{ totalCars: 4 }]])
      .mockResolvedValueOnce([[{ totalEmployees: 3 }]])
      .mockResolvedValueOnce([[{ activeJobs: 2 }]])
      .mockResolvedValueOnce([[{ completedJobs: 1 }]])
      .mockResolvedValueOnce([[{ totalServices: 3 }]])
      .mockResolvedValueOnce([[{ totalRevenue: 200 }]])
      .mockResolvedValueOnce([[{ partsRevenue: 50 }]])
      .mockResolvedValueOnce([[{ date: '2026-07-02', revenue: 200, job_count: 1 }]])
      .mockResolvedValueOnce([[]]);

    const res = await request(app)
      .get('/api/dashboard/stats?timeframe=all')
      .set(authHeaders(USERS.admin));

    expect(res.status).toBe(200);
    const trendCall = db.query.mock.calls.find(([sql]) => /GROUP BY DATE_FORMAT/i.test(sql));
    expect(trendCall).toBeDefined();
    expect(trendCall[0]).toMatch(/ORDER BY date DESC\s+LIMIT 30[\s\S]*ORDER BY date ASC/i);

    const recentCall = db.query.mock.calls.find(([sql]) => /FROM ServiceJob[\s\S]*LIMIT 5/i.test(sql));
    expect(recentCall[0]).toMatch(/Car\.is_deleted = FALSE/i);
    expect(recentCall[0]).toMatch(/Customer\.is_deleted = FALSE/i);
  });
});
