import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseCode, maskCode, recentLogs, buildPayload, createSyncer, loadSync, saveSync, SYNC_KEY, DEBOUNCE_MS, RETRY_MS } from '../js/sync.js';
import { defaultState, exportJSON, STORAGE_KEY } from '../js/store.js';

const TOKEN = 'a'.repeat(40); // 테스트용 가짜 토큰
const CODE = `https://notifier.example.workers.dev/sync#${TOKEN}`;

test('연결 코드: https 주소 + #토큰(32자 이상)만', () => {
  assert.deepEqual(parseCode(CODE), { url: 'https://notifier.example.workers.dev/sync', token: TOKEN });
  assert.equal(parseCode(`https://notifier.example.workers.dev#${TOKEN}`).url, 'https://notifier.example.workers.dev/sync');
  assert.equal(parseCode(`  ${CODE}  `).token, TOKEN);
  assert.equal(parseCode(`http://127.0.0.1:8788/sync#${TOKEN}`).url, 'http://127.0.0.1:8788/sync'); // 로컬 확인용
  for (const bad of ['', 'x', CODE.split('#')[0], `https://a.dev/sync#${'a'.repeat(31)}`, `http://a.dev/sync#${TOKEN}`, `https://a.dev/sync#${TOKEN}!`,
    `https://u:p@a.dev/sync#${TOKEN}`, `https://a.dev/sync?x=1#${TOKEN}`, `javascript:alert(1)#${TOKEN}`]) assert.equal(parseCode(bad), null, bad);
  assert.ok(!maskCode(CODE).includes(TOKEN) && maskCode(CODE).endsWith('aaaa'));
});

test('보내는 기록: 기록이 있는 날만, 최근 2일', () => {
  const s = defaultState();
  s.foodLog['2026-12-14'] = [{ id: 'x', meal: 'lunch', custom: true, name: '샐러드', kcal: 210, qty: 1 }];
  s.water['2026-12-14'] = 750;
  s.water['2026-12-13'] = 500;
  s.water['2026-12-10'] = 900;
  assert.deepEqual(recentLogs(s, '2026-12-14'), { '2026-12-14': { kcal: 210, waterMl: 750 }, '2026-12-13': { waterMl: 500 } });
  assert.deepEqual(recentLogs(defaultState(), '2026-12-14'), {});
  const p = buildPayload({ v: 2 }, s, '2026-12-14');
  assert.deepEqual(Object.keys(p), ['v', 'config', 'logs']);
});

test('연결 코드는 백업 파일·앱 상태에 들어가지 않는다', () => {
  const mem = new Map();
  const storage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  saveSync(storage, { code: CODE, lastAt: 5 });
  assert.notEqual(SYNC_KEY, STORAGE_KEY);
  assert.equal(loadSync(storage).code, CODE);
  assert.ok(!exportJSON(defaultState()).includes(TOKEN));
  assert.ok(!exportJSON(defaultState()).includes('sync'));
  assert.deepEqual(loadSync({ getItem: () => '{bad' }), { code: '', lastAt: 0, lastError: '' });
});

function fakeTimers() {
  const q = [];
  return { q, setTimer: (fn, ms) => { const t = { fn, ms }; q.push(t); return t; }, clearTimer: (t) => { const i = q.indexOf(t); if (i >= 0) q.splice(i, 1); }, run: async () => { const t = q.shift(); await t.fn(); } };
}

test('보내기: 여러 번 바뀌어도 한 번(debounce), Bearer 토큰, 실패하면 다시, 401은 다시 안 함', async () => {
  const calls = [];
  let reply = { ok: true, status: 200 };
  const statuses = [];
  const tm = fakeTimers();
  let code = CODE;
  const s = createSyncer({ getCode: () => code, getPayload: () => ({ v: 1, config: {}, logs: {} }), fetchImpl: async (url, o) => { calls.push({ url, o }); if (reply === 'net') throw new TypeError('fail'); return reply; }, onStatus: (x) => statuses.push(x.state), setTimer: tm.setTimer, clearTimer: tm.clearTimer, now: () => 1 });
  s.schedule(); s.schedule(); s.schedule();
  assert.equal(tm.q.length, 1);
  assert.equal(tm.q[0].ms, DEBOUNCE_MS);
  await tm.run();
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, 'https://notifier.example.workers.dev/sync');
  assert.equal(calls[0].o.headers.authorization, `Bearer ${TOKEN}`);
  assert.equal(calls[0].o.method, 'POST');
  assert.equal(calls[0].o.credentials, 'omit');
  assert.ok(!calls[0].o.body.includes(TOKEN));
  assert.deepEqual(statuses, ['sending', 'ok']);
  // 네트워크 오류 → 5초, 30초, 2분 뒤 다시
  reply = 'net';
  await s.sendNow();
  for (const ms of RETRY_MS.slice(1)) { assert.equal(tm.q[0].ms, RETRY_MS[RETRY_MS.indexOf(ms) - 1]); await tm.run(); }
  await tm.run();
  assert.equal(tm.q.length, 0); // 3번 다시 한 뒤 멈춤
  // 토큰이 다르면 다시 보내지 않는다
  reply = { ok: false, status: 401 };
  const r = await s.sendNow();
  assert.equal(r.ok, false);
  assert.match(r.error, /토큰/);
  assert.equal(tm.q.length, 0);
  // 연결이 없으면 아무것도 안 함
  code = '';
  const n = calls.length;
  s.schedule();
  assert.deepEqual(await s.sendNow(), { ok: false, skipped: true });
  assert.equal(calls.length, n);
});
