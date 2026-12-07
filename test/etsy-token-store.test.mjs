import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createEtsyTokenStore } from '../src/etsy-token-store.mjs';

function setup(env = {}) {
  const calls = []; let clock = Date.parse('2026-12-06T00:00:00Z'), fail = false;
  const store = createEtsyTokenStore({ env: { ETSY_REFRESH_TOKEN: 'old', RENDER_API_KEY: 'rnd_x', RENDER_SERVICE_ID: 'srv-1', ...env }, now: () => clock,
    fetchImpl: async (url, options) => { calls.push({ url, options }); return fail ? { ok: false, status: 401, text: async () => 'bad key new2' } : { ok: true, status: 200, text: async () => '' }; } });
  return { store, calls, tick: ms => { clock += ms; }, setFail: value => { fail = value; } };
}

test('the newest Etsy token is used at once and saved in Render, at most every 12 hours', async () => {
  const { store, calls, tick } = setup();
  assert.equal(store.refreshToken(), 'old');
  assert.equal(await store.update('new1'), true);
  assert.equal(store.refreshToken(), 'new1');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://api.render.com/v1/services/srv-1/env-vars/ETSY_REFRESH_TOKEN');
  assert.equal(calls[0].options.method, 'PUT');
  assert.equal(calls[0].options.headers.authorization, 'Bearer rnd_x');
  assert.deepEqual(JSON.parse(calls[0].options.body), { value: 'new1' });
  // An hour later: used, not saved yet; 12 hours later: saved.
  tick(3600e3); await store.update('new2');
  assert.equal(store.refreshToken(), 'new2'); assert.equal(calls.length, 1);
  tick(12 * 3600e3); await store.update('new3');
  assert.equal(calls.length, 2);
  // Reconnecting saves at once.
  await store.update('reconnected', { force: true });
  assert.equal(calls.length, 3);
  assert.equal(await store.update('reconnected'), false);
});

test('a failed save is reported without the token; no Render key, nothing is sent', async () => {
  const { store, setFail } = setup();
  setFail(true);
  assert.equal(await store.update('new2'), false);
  assert.match(store.status().lastError, /HTTP 401/);
  assert.ok(!store.status().lastError.includes('new2'));
  assert.equal(store.refreshToken(), 'new2');
  const none = setup({ RENDER_API_KEY: '' });
  assert.equal(await none.store.update('x'), false);
  assert.equal(none.calls.length, 0);
  assert.equal(none.store.status().autoSave, false);
});

test('the server uses the kept token and saves new ones from refreshes and reconnecting', () => {
  const server = readFileSync(new URL('../src/server.mjs', import.meta.url), 'utf8');
  assert.match(server, /const refreshToken = etsyTokens\.refreshToken\(\);/);
  assert.match(server, /if \(token\.refresh_token\) void etsyTokens\.update\(token\.refresh_token\);/);
  assert.match(server, /await etsyTokens\.update\(token\.refresh_token, \{ force: true \}\)/);
});
