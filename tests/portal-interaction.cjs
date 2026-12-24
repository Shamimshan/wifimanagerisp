'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium } = require('playwright');

const ROOT = path.resolve(__dirname, '..');
const INDEX = path.join(ROOT, 'index.html');
const TEST_USER = 'qa-admin@example.test';
const TEST_PASSWORD = 'Portal-Test-123!';

const SUPABASE_STUB = [
  '(function () {',
  "  const ADMIN = { id: 'qa-admin-user', email: 'qa-admin@example.test' };",
  "  const GUEST = { id: 'qa-nonadmin-user', email: 'qa-guest@example.test' };",
  "  const future = '2030-12-31';",
  '  const TABLES = {',
  '    towers: [],',
  '    customers: [',
  "      { id: 'qa-active', name: 'QA Active Customer', phone: '9000000001', status: 'active', expiry_date: future, amount_paid: 100, plan_price: 40, due_amount: 0, plan_name: 'QA Plan', pppoe_username: 'qa-active', gst_rate: 18 },",
  "      { id: 'qa-suspended', name: 'QA Suspended Customer', phone: '9000000002', status: 'suspended', expiry_date: future, amount_paid: 100, plan_price: 40, due_amount: 0, plan_name: 'QA Plan', pppoe_username: 'qa-suspended', gst_rate: 18 },",
  "      { id: 'qa-expired', name: 'QA Expired Customer', phone: '9000000003', status: 'active', expiry_date: '2020-01-01', amount_paid: 100, plan_price: 40, due_amount: 0, plan_name: 'QA Plan', pppoe_username: 'qa-expired', gst_rate: 18 }",
  '    ],',
  "    company_settings: [{ id: 'default', company_name: 'Shan WiFi QA' }],",
  '    villages: [], devices: [], complaints: [], transactions: [], invoices: [],',
  '    technician_profiles: [], technician_users: [], technician_commission_ledger: [],',
  '    agent_profiles: [], agent_users: [], agent_ledger: [], agent_commission_ledger: [],',
  '    form_plans: [], form_settings: [], service_forms: [], technician_commission_settings: []',
  '  };',
  '  let session = null;',
  '  let user = null;',
  '  let expireNext = false;',
  '  const failures = new Set();',
  '  function rowsFor(table) {',
  "    if (table === 'portal_admins') return user && user.id === ADMIN.id ? [{ user_id: ADMIN.id, is_active: true, role: 'admin' }] : [];",
  '    return TABLES[table] || [];',
  '  }',
  '  function makeQuery(table) {',
  '    let filters = []; let start = 0; let end = Infinity; let limit = Infinity;',
  "    let operation = 'select'; let payload = null;",
  '    const query = {',
  '      select() { return query; },',
  '      eq(key, value) { filters.push(row => String(row[key] ?? \'\') === String(value)); return query; },',
  '      neq(key, value) { filters.push(row => String(row[key] ?? \'\') !== String(value)); return query; },',
  '      is(key, value) { filters.push(row => value === null ? row[key] == null : row[key] === value); return query; },',
  '      in(key, values) { filters.push(row => values.includes(row[key])); return query; },',
  '      not() { return query; }, or() { return query; }, ilike() { return query; }, like() { return query; },',
  '      gte() { return query; }, lte() { return query; }, gt() { return query; }, lt() { return query; }, contains() { return query; },',
  '      order() { return query; }, range(from, to) { start = from; end = to; return query; }, limit(value) { limit = value; return query; },',
  '      insert(value) { operation = \'insert\'; payload = value; return query; },',
  '      upsert(value) { operation = \'upsert\'; payload = value; return query; },',
  '      update(value) { operation = \'update\'; payload = value; return query; },',
  '      delete() { operation = \'delete\'; return query; },',
  '      maybeSingle() { return Promise.resolve(result(true)); },',
  '      single() { return Promise.resolve(result(true)); },',
  '      then(resolve, reject) { return Promise.resolve(result(false)).then(resolve, reject); }',
  '    };',
  '    function result(single) {',
  "      if (failures.has(table)) return { data: null, count: 0, error: { message: 'permission denied for table ' + table } };",
  '      let rows = rowsFor(table).filter(row => filters.every(fn => fn(row)));',
  "      if (operation === 'delete') rows = [];",
  "      if (operation === 'insert' || operation === 'upsert') rows = Array.isArray(payload) ? payload : [payload];",
  "      if (operation === 'update') rows = rows.map(row => Object.assign({}, row, payload || {}));",
  '      const count = rows.length;',
  '      if (single) return { data: rows[0] || null, count, error: null };',
  '      return { data: rows.slice(start, Math.min(end + 1, start + limit)), count, error: null };',
  '    }',
  '    return query;',
  '  }',
  '  const client = {',
  '    auth: {',
  '      getSession: async () => ({ data: { session }, error: null }),',
  '      refreshSession: async () => { if (expireNext) { session = null; user = null; } return { data: { session }, error: null }; },',
  '      getUser: async () => ({ data: { user }, error: null }),',
  '      signInWithPassword: async credentials => {',
  "        if (credentials.password !== 'Portal-Test-123!') return { data: { user: null, session: null }, error: { message: 'Invalid login credentials' } };",
  '        user = credentials.email === ADMIN.email ? ADMIN : GUEST;',
  "        session = { access_token: 'qa-access-token', refresh_token: 'qa-refresh-token', user };",
  '        return { data: { user, session }, error: null };',
  '      },',
  '      signOut: async () => { session = null; user = null; return { error: null }; },',
  '      onAuthStateChange: () => ({ data: { subscription: { unsubscribe() {} } } })',
  '    },',
  '    from: table => makeQuery(table),',
  '    rpc: async () => ({ data: null, error: null }),',
  '    storage: { from: () => ({ upload: async () => ({ data: {}, error: null }), remove: async () => ({ data: [], error: null }), download: async () => ({ data: null, error: null }), list: async () => ({ data: [], error: null }) }) }',
  '  };',
  '  window.supabase = { createClient: () => client };',
  '  window.__shanFake = { failTable: table => failures.add(table), clearTableFailure: table => failures.delete(table), expireSession: () => { expireNext = true; session = null; user = null; } };',
  '})();'
].join('\n');

function startServer() {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      if (req.url !== '/' && req.url !== '/index.html') {
        res.writeHead(404).end('Not found');
        return;
      }
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      fs.createReadStream(INDEX).pipe(res);
    });
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, url: 'http://127.0.0.1:' + server.address().port + '/' });
    });
  });
}

async function main() {
  assert.ok(fs.existsSync(INDEX), 'index.html was not found');
  const { server, url } = await startServer();
  const browser = await chromium.launch({ headless: true });
  const pageErrors = [];
  const browserLogs = [];
  let passed = 0;

  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    page.on('pageerror', error => pageErrors.push(error.message));
    page.on('console', message => { if (message.type() === 'error') browserLogs.push(message.text()); });
    page.on('requestfailed', request => browserLogs.push('REQUEST FAILED: ' + request.url() + ' :: ' + (request.failure()?.errorText || 'unknown')));
    await page.route('https://**/*', async route => {
      const requestUrl = route.request().url();
      if (requestUrl.includes('supabase-js@2')) {
        await route.fulfill({ status: 200, contentType: 'application/javascript', body: SUPABASE_STUB });
      } else if (requestUrl.includes('cdn.tailwindcss.com')) {
        await route.fulfill({
          status: 200,
          contentType: 'application/javascript',
          body: "document.head.insertAdjacentHTML('beforeend','<style>.hidden,[hidden]{display:none!important}</style>');"
        });
      } else {
        await route.abort();
      }
    });

    async function test(name, fn) {
      await fn();
      passed += 1;
      process.stdout.write('PASS ' + name + '\n');
    }

    await page.goto(url, { waitUntil: 'domcontentloaded' });

    await test('login screen is shown before authentication', async () => {
      await page.locator('#loginScreen').waitFor({ state: 'visible' });
      assert.equal(await page.locator('#appShell').isVisible(), false);
    });

    await test('invalid password is handled without opening the portal', async () => {
      await page.locator('#loginEmail').fill(TEST_USER);
      await page.locator('#loginPassword').fill('wrong-password');
      await page.locator('#loginForm').evaluate(form => form.requestSubmit());
      await page.locator('#loginError').waitFor({ state: 'visible' });
      assert.match(await page.locator('#loginError').innerText(), /Invalid login credentials/i);
      assert.equal(await page.locator('#appShell').isVisible(), false);
    });

    await test('non-admin account is rejected', async () => {
      await page.locator('#loginEmail').fill('qa-guest@example.test');
      await page.locator('#loginPassword').fill(TEST_PASSWORD);
      await page.locator('#loginForm').evaluate(form => form.requestSubmit());
      await page.waitForFunction(() => {
        const el = document.getElementById('loginError');
        return el && /not authorized/i.test(el.textContent);
      });
      assert.equal(await page.locator('#appShell').isVisible(), false);
    });

    await test('authorized Admin login opens the main portal and loads customers', async () => {
      await page.locator('#loginEmail').fill(TEST_USER);
      await page.locator('#loginPassword').fill(TEST_PASSWORD);
      await page.locator('#loginForm').evaluate(form => form.requestSubmit());
      await page.locator('#appShell').waitFor({ state: 'visible', timeout: 15000 });
      await page.waitForTimeout(1500);
      const diagnostic = await page.evaluate(() => ({
        appVisible: !!document.getElementById('appShell') && !document.getElementById('appShell').classList.contains('hidden'),
        toast: document.getElementById('toast')?.textContent || '',
        loginError: document.getElementById('loginError')?.textContent || '',
        customers: document.getElementById('customersTableBody')?.innerText || '',
        towers: document.getElementById('towersTableBody')?.innerText || '',
        stateCustomerCount: typeof state !== 'undefined' ? state.customers?.length : 'state-not-visible',
        stateCustomerNames: typeof state !== 'undefined' ? (state.customers || []).map(c => c.name) : [],
        supabaseInitialized: typeof supabaseClient !== 'undefined' && !!supabaseClient,
        tabBusy: window.__tabRefreshBusy || {},
        adminEmail: document.getElementById('adminEmailBadge')?.textContent || ''
      }));
      if (!diagnostic.customers.includes('QA Active Customer')) {
        throw new Error('Initial Admin data load did not render QA customer. Diagnostics=' + JSON.stringify(diagnostic) +
          '; pageErrors=' + JSON.stringify(pageErrors) + '; consoleErrors=' + JSON.stringify(browserLogs));
      }
      assert.equal(diagnostic.adminEmail, TEST_USER);
    });

    await test('customer refresh surfaces a permission error and restores the button', async () => {
      await page.evaluate(() => switchTab('customers'));
      await page.evaluate(() => window.__shanFake.failTable('customers'));
      const refresh = page.locator('[data-tab-refresh="customers"]');
      await refresh.click();
      await page.waitForFunction(() => {
        const toast = document.getElementById('toast');
        return toast && /Refresh fail: customers: permission denied/i.test(toast.textContent);
      });
      await page.waitForFunction(() => {
        const btn = document.querySelector('[data-tab-refresh="customers"]');
        return btn && !btn.disabled && !btn.hasAttribute('aria-busy');
      });
    });

    await test('customer refresh retry succeeds and renders Active, Inactive and Expired states', async () => {
      await page.evaluate(() => window.__shanFake.clearTableFailure('customers'));
      await page.evaluate(() => {
        window.shanAgentCommissionForCustomer = () => 10;
        window.shanTechnicianCommissionForCustomer = () => 5;
      });
      const refresh = page.locator('[data-tab-refresh="customers"]');
      await refresh.click();
      await page.waitForFunction(() => {
        const btn = document.querySelector('[data-tab-refresh="customers"]');
        const toast = document.getElementById('toast');
        return btn && !btn.disabled && toast && /data refresh ho gaya/i.test(toast.textContent);
      });
      const body = await page.locator('#customersTableBody').innerText();
      assert.match(body, /QA Active Customer/);
      assert.match(body, /Net Profit after commission: ₹45/);
      assert.match(body, /QA Suspended Customer[\s\S]*Inactive/);
      assert.match(body, /QA Expired Customer[\s\S]*Expired/);
    });

    await test('main navigation switches the expected panels', async () => {
      for (const tab of ['dashboard', 'towers', 'customers', 'accounts', 'devices', 'complaints', 'invoices', 'villages', 'agents', 'technician', 'sms', 'reports', 'backup']) {
        await page.locator('.nav-btn[data-tab="' + tab + '"]').click();
        await page.locator('#tab-' + tab).waitFor({ state: 'visible', timeout: 8000 });
      }
    });

    await test('Service Forms opens with the parent Admin session and no second login', async () => {
      await page.locator('.nav-btn[data-tab="forms"]').click();
      const frame = page.frameLocator('#formsFrame');
      await frame.locator('#app').waitFor({ state: 'visible', timeout: 15000 });
      assert.equal(await frame.locator('#loginScreen').isHidden(), true);
      assert.equal(await frame.locator('input[type="password"]').count(), 0);
      await frame.locator('.nav a[data-v="customers"]').click();
      await frame.locator('#v-customers').waitFor({ state: 'visible' });
    });

    await test('expired Admin session returns to the main login screen', async () => {
      await page.evaluate(() => switchTab('customers'));
      await page.evaluate(() => window.__shanFake.expireSession());
      await page.locator('[data-tab-refresh="customers"]').click();
      await page.locator('#loginScreen').waitFor({ state: 'visible', timeout: 10000 });
      assert.equal(await page.locator('#appShell').isVisible(), false);
      assert.match(await page.locator('#loginError').innerText(), /session expire|dobara login/i);
    });

    await test('no uncaught browser JavaScript exceptions occurred', async () => {
      assert.deepEqual(pageErrors, []);
    });

    process.stdout.write('\nInteraction smoke tests: ' + passed + ' passed.\n');
  } finally {
    await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
}

main().catch(error => {
  process.stderr.write('\nFAIL ' + (error && error.stack ? error.stack : String(error)) + '\n');
  process.exitCode = 1;
});
