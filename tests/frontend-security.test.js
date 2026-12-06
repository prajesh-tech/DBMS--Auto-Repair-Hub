const fs = require('fs');
const path = require('path');
const vm = require('vm');
const request = require('supertest');
jest.mock('../src/config/database', () => ({ query: jest.fn(), getConnection: jest.fn(), end: jest.fn() }));
const app = require('../src/server');

it('escapes all five HTML metacharacters', () => {
  const context = { window: {} };
  vm.runInNewContext(fs.readFileSync('public/js/common.js', 'utf8'), context);
  expect(context.window.escapeHTML('&<>"\'')).toBe('&amp;&lt;&gt;&quot;&#39;');
  expect(context.window.escapeHTML(0)).toBe('0');
});
it('serves a strict CSP and HTML cache revalidation', async () => {
  const res = await request(app).get('/login.html');
  expect(res.status).toBe(200);
  const csp = res.headers['content-security-policy'];
  expect(csp).toContain("script-src 'self'");
  expect(csp).toContain("style-src-attr 'none'");
  expect(csp).not.toMatch(/unsafe-inline|unsafe-eval|https:/);
  expect(res.headers['cache-control']).toBe('no-cache');
});
it('has no executable inline code, styles, or remotely loaded assets on any page', () => {
  const pages = fs.readdirSync('public').filter(file => file.endsWith('.html'));
  for (const page of pages) {
    const html = fs.readFileSync(path.join('public', page), 'utf8');
    expect(html).not.toMatch(/\son\w+\s*=/i);
    expect(html).not.toMatch(/<script(?![^>]*\bsrc=)[^>]*>/i);
    expect(html).not.toMatch(/\sstyle\s*=|<style\b/i);
    expect(html).not.toMatch(/(?:src|href)=["']https?:\/\//);
  }
});
it('shares a single refresh request across simultaneous 401 responses', async () => {
  let refreshCalls = 0;
  const context = {
    window: { location: { pathname: '/services.html' } },
    document: { cookie: 'csrf_token=test', addEventListener: () => {} },
    sessionStorage: { setItem: () => {}, removeItem: () => {}, getItem: () => null },
    console,
    fetch: jest.fn(async (url, options) => {
      if (url === '/api/auth/refresh') {
        refreshCalls++;
        await new Promise(resolve => setTimeout(resolve, 10));
        return { ok: true, json: async () => ({ user: { role: 'mechanic' } }) };
      }
      if (!options.headers.Retried) {
        options.headers.Retried = true;
        return { status: 401, ok: false };
      }
      return { status: 200, ok: true, json: async () => ({ success: true }) };
    })
  };
  // API.request rebuilds headers for a retry, so count responses per endpoint instead.
  const counts = {};
  const originalFetch = context.fetch;
  context.fetch = (url, options) => {
    if (url !== '/api/auth/refresh' && (counts[url] = (counts[url] || 0) + 1) > 1) options.headers.Retried = true;
    return originalFetch(url, options);
  };
  vm.runInNewContext(fs.readFileSync('public/js/api.js', 'utf8'), context);
  await Promise.all([context.window.API.get('/api/services'), context.window.API.get('/api/other')]);
  expect(refreshCalls).toBe(1);
});

it('toggles between light and dark themes and persists the choice', () => {
  const attrs = {};
  const setItem = jest.fn();
  const context = {
    window: {}, CustomEvent: function (name, init) { this.type = name; this.detail = init.detail; },
    document: {
      addEventListener: () => {}, dispatchEvent: jest.fn(), querySelectorAll: () => [],
      documentElement: { setAttribute: (k, v) => { attrs[k] = v; }, getAttribute: k => attrs[k], classList: { toggle: jest.fn() } }
    },
    localStorage: { getItem: () => null, setItem }
  };
  vm.runInNewContext(fs.readFileSync('public/js/api.js', 'utf8'), context);
  attrs['data-theme'] = 'light';
  context.window.API.toggleTheme();
  expect(attrs['data-theme']).toBe('dark');
  expect(setItem).toHaveBeenLastCalledWith('theme', 'dark');
  expect(context.document.documentElement.classList.toggle).toHaveBeenLastCalledWith('dark', true);
  context.window.API.toggleTheme();
  expect(attrs['data-theme']).toBe('light');
  expect(setItem).toHaveBeenLastCalledWith('theme', 'light');
});

it('theme.js applies the saved theme, then the OS preference, before first paint', () => {
  const run = (saved, prefersDark) => {
    const attrs = {};
    vm.runInNewContext(fs.readFileSync('public/js/theme.js', 'utf8'), {
      window: { matchMedia: () => ({ matches: prefersDark }) },
      localStorage: { getItem: () => saved },
      document: { documentElement: { setAttribute: (k, v) => { attrs[k] = v; }, classList: { toggle: () => {} } } }
    });
    return attrs['data-theme'];
  };
  expect(run('dark', false)).toBe('dark');
  expect(run('light', true)).toBe('light');
  expect(run(null, true)).toBe('dark');
  expect(run(null, false)).toBe('light');
  expect(run('garbage', false)).toBe('light');
});

it('resolves every local page image, script and stylesheet', () => {
  for (const page of fs.readdirSync('public').filter(file => file.endsWith('.html'))) {
    const html = fs.readFileSync(path.join('public', page), 'utf8');
    for (const match of html.matchAll(/(?:src|href)="([^"#]+)"/g)) {
      if (/^(?:https?:|mailto:|tel:|javascript:)/.test(match[1])) continue;
      expect(fs.existsSync(path.join('public', match[1].split('?')[0]))).toBe(true);
    }
  }
});
