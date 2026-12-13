// 발송기 자동 동기화 (앱 → Cloudflare Worker POST /sync → KV).
// 연결 코드 = 발송기 주소 + '#' + 토큰  (예: https://<이름>.workers.dev/sync#<SYNC_TOKEN>)
// 연결 코드는 앱 상태(state)와 다른 localStorage 키(SYNC_KEY)에만 두므로 백업 파일에 들어가지 않는다.
// 보내는 것: 텔레그램 설정 복사와 같은 설정 + 최근 2일의 기록한 섭취 kcal·물 (기록이 있는 날만).

import { sumTotals } from './nutrition.js';
import { addDays } from './date.js';

export const SYNC_KEY = 'diet-app/sync';
export const DEBOUNCE_MS = 4000; // 여러 번 바꿔도 몇 초 모아서 한 번 (KV 무료 쓰기 하루 1,000번)
export const RETRY_MS = [5000, 30000, 120000];
const TOKEN_RE = /^[A-Za-z0-9_-]{32,256}$/;

/** 연결 코드 → { url, token } 또는 null */
export function parseCode(code) {
  const s = String(code || '').trim();
  const i = s.indexOf('#');
  if (i < 0) return null;
  const token = s.slice(i + 1);
  if (!TOKEN_RE.test(token)) return null;
  let u;
  try {
    u = new URL(s.slice(0, i));
  } catch {
    return null;
  }
  const local = u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname);
  if (u.protocol !== 'https:' && !local) return null;
  if (u.username || u.password || u.search) return null;
  const path = u.pathname.replace(/\/+$/, '');
  u.pathname = path.endsWith('/sync') ? path : `${path}/sync`;
  return { url: u.toString(), token };
}

/** 화면 표시용: 주소만, 토큰은 가린다 */
export function maskCode(code) {
  const c = parseCode(code);
  return c ? `${c.url} · 토큰 ••••${c.token.slice(-4)}` : '';
}

/** 최근 days일 중 기록이 있는 날의 섭취 kcal·물 */
export function recentLogs(state, today, days = 2) {
  const out = {};
  for (let i = 0; i < days; i++) {
    const d = addDays(today, -i);
    const entries = state.foodLog[d] || [];
    const water = state.water[d] || 0;
    const v = {};
    if (entries.length) v.kcal = sumTotals(entries).kcal;
    if (water > 0) v.waterMl = water;
    if (Object.keys(v).length) out[d] = v;
  }
  return out;
}

export function buildPayload(config, state, today) {
  return { v: 1, config, logs: recentLogs(state, today) };
}

const MESSAGES = {
  401: '연결 코드의 토큰이 발송기와 달라요',
  403: '이 주소에서 보낸 요청을 발송기가 막았어요',
  413: '보낼 내용이 너무 커요',
  400: '발송기가 설정을 읽지 못했어요',
  503: '발송기가 잠시 저장하지 못했어요',
};

/**
 * 보내기 관리자. 바뀔 때마다 schedule()을 부르면 DEBOUNCE_MS 뒤 한 번 보낸다. 실패하면 RETRY_MS 간격으로 다시.
 * deps: { getCode, getPayload, fetchImpl, onStatus(status), setTimer, clearTimer, now }
 */
export function createSyncer(deps) {
  const { getCode, getPayload, fetchImpl, onStatus = () => {}, setTimer = setTimeout, clearTimer = clearTimeout, now = () => Date.now() } = deps;
  let timer = null;
  let attempt = 0;
  let busy = false;

  const later = (ms) => {
    if (timer) clearTimer(timer);
    timer = setTimer(() => { timer = null; send(); }, ms);
  };

  async function send() {
    const c = parseCode(getCode());
    if (!c) return { ok: false, skipped: true };
    if (busy) { later(DEBOUNCE_MS); return { ok: false, busy: true }; }
    busy = true;
    onStatus({ state: 'sending' });
    try {
      const res = await fetchImpl(c.url, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${c.token}` },
        body: JSON.stringify(getPayload()),
        mode: 'cors',
        credentials: 'omit',
        cache: 'no-store',
      });
      if (!res.ok) {
        const retry = res.status >= 500 || res.status === 429;
        throw Object.assign(new Error(MESSAGES[res.status] || `발송기 응답 ${res.status}`), { retry });
      }
      attempt = 0;
      onStatus({ state: 'ok', at: now() });
      return { ok: true };
    } catch (e) {
      const retry = e.retry !== false; // 네트워크 오류도 다시
      const msg = e.retry === undefined ? '연결하지 못했어요 (네트워크 또는 발송기 주소·CORS 확인, 잠시 뒤 다시 보내요)' : e.message;
      if (retry && attempt < RETRY_MS.length) later(RETRY_MS[attempt++]);
      else attempt = 0;
      onStatus({ state: 'error', error: msg, at: now() });
      return { ok: false, error: msg };
    } finally {
      busy = false;
    }
  }

  return {
    schedule() { if (parseCode(getCode())) { attempt = 0; later(DEBOUNCE_MS); } },
    sendNow() { if (timer) { clearTimer(timer); timer = null; } attempt = 0; return send(); },
    cancel() { if (timer) clearTimer(timer); timer = null; attempt = 0; },
  };
}

/** localStorage의 동기화 정보 { code, lastAt, lastError } */
export function loadSync(storage) {
  try {
    const v = JSON.parse(storage.getItem(SYNC_KEY) || '{}');
    return { code: typeof v.code === 'string' ? v.code : '', lastAt: Number(v.lastAt) || 0, lastError: typeof v.lastError === 'string' ? v.lastError : '' };
  } catch {
    return { code: '', lastAt: 0, lastError: '' };
  }
}

export function saveSync(storage, v) {
  storage.setItem(SYNC_KEY, JSON.stringify({ code: v.code || '', lastAt: v.lastAt || 0, lastError: v.lastError || '' }));
}
