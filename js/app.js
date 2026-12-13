// 화면. 계산·데이터 처리는 다른 모듈에 두고 여기서는 그리기와 이벤트만 한다.

import { todayStr, addDays, formatKo, parseDateStr, weekday, WEEKDAY_KO } from './date.js';
import { ACTIVITY_LEVELS, dailyCalories, waterGoalMl, latestWeight, bmi, BMR_FORMULA_LABEL, BODY_FAT_MIN, BODY_FAT_MAX } from './calc.js';
import { defaultLunchTimes, lunchTimeFor, isValidTime, toInputTime } from './schedule.js';
import { buildReminderEvents, buildCalendar } from './ics.js';
import { planDay, planWeek, swapMeal, swapDay, shoppingList, shoppingText, outOfRange, normalizePrefs, DEFAULT_LUNCH_KCAL, WEEKDAY_BREAKFAST_ID } from './plan.js';
import { expandMenus, EDITABLE_FOODS, normalizeOverrides } from './menu-data.js';
import { MEAL_LABEL, MEAL_ORDER, GROUP_LABEL } from './meals.js';
import { expandFoods, entryFromFood, entryCustom, entryTotals, amountLabel, sumTotals, searchFoods, nutrientsFor } from './nutrition.js';
import { buildAskText } from './ask.js';
import { telegramConfig } from './telegram-config.js';
import { REFERENCES, APP_CHOICES } from './sources.js';
import { goalPlan, plannedWeight, progress, MAX_DAILY_DEFICIT, MAX_DIET_DEFICIT, WALK_MAX_MIN } from './goal.js';
import { EXERCISES, AEROBIC_CHOICES, STRENGTH_CHOICES, exerciseKcal, normalizeExercise, isHighImpact } from './exercise.js';
import { STORAGE_KEY, defaultState, normalizeState, exportJSON, importJSON, uid } from './store.js';
import { APP_VERSION } from './version.js';
import { parseCode, maskCode, buildPayload, createSyncer, loadSync, saveSync } from './sync.js';

// ---------- 상태 ----------

let state = load();
const ui = {
  tab: 'home',
  logDate: todayStr(),
  planDate: todayStr(),
  planView: 'day',
  addMeal: guessMeal(),
  query: '',
  cat: '',
  calView: 'day',
};
let FOODS = [];
let FOODS_BY_ID = new Map();
let FOODS_META = null;
let MENU_DATA = null; // data/menus.json (간단식 재료 + 조합)
let MENUS = []; // 펼친 조합 (설정의 두유·요프로 값 반영)
let menusKey = '';
let dataError = null;

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? normalizeState(JSON.parse(raw)) : defaultState();
  } catch {
    return defaultState();
  }
}

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (e) {
    toast('저장하지 못했어요. 저장 공간을 확인해 주세요.');
  }
  syncer.schedule(); // 연결돼 있으면 몇 초 뒤 발송기로 보낸다
}

// ---------- 자동 동기화 (연결 코드는 state와 다른 키에 저장: 백업 파일에 안 들어감) ----------
let syncInfo = loadSync(localStorage);
const syncer = createSyncer({
  getCode: () => syncInfo.code,
  getPayload: () => buildPayload(telegramConfig(state, { calories: calories(), waterGoal: waterGoal() }), state, todayStr()),
  fetchImpl: (url, opts) => fetch(url, opts),
  onStatus: (st) => {
    if (st.state === 'ok') syncInfo = { ...syncInfo, lastAt: st.at, lastError: '' };
    if (st.state === 'error') syncInfo = { ...syncInfo, lastError: st.error };
    if (st.state !== 'sending') try { saveSync(localStorage, syncInfo); } catch { /* 저장 공간 없음 */ }
    const el = document.getElementById('sync-status');
    if (el) el.innerHTML = syncStatusText(st.state === 'sending');
  },
});

function syncStatusText(sending = false) {
  if (!syncInfo.code) return '연결 안 됨';
  if (sending) return '보내는 중…';
  const last = syncInfo.lastAt ? `마지막 동기화 ${new Date(syncInfo.lastAt).toLocaleString('ko-KR', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}` : '아직 보내지 않음';
  return `${last}${syncInfo.lastError ? ` · <span class="warn-text">${esc(syncInfo.lastError)}</span>` : ''}`;
}

function syncCard() {
  const on = !!syncInfo.code;
  return `<div class="card"><h2>자동 동기화 <span class="side">${on ? '연결됨' : '선택'}</span></h2>
    <p class="small">발송기에 연결 코드를 한 번 붙여 넣으면, 설정·몸무게·목표·고른 메뉴와 오늘 기록한 섭취·물이 바뀔 때마다 자동으로 보내져 설정 복사를 다시 하지 않아도 돼요.</p>
    ${on ? `<p class="small muted">${esc(maskCode(syncInfo.code))}</p>
      <p class="small" id="sync-status">${syncStatusText()}</p>
      <div class="btn-row"><button class="btn sm" data-action="sync-now">지금 보내기</button><button class="btn sm" data-action="sync-off">연결 끊기</button></div>`
    : `<form id="sync-form"><label class="field"><span>연결 코드 (발송기 주소#토큰)</span><input type="password" name="code" autocomplete="off" spellcheck="false" placeholder="https://….workers.dev/sync#…"></label>
      <button class="btn primary block">연결</button></form>`}
    <p class="note">연결 코드는 이 기기에만 저장되고 백업 파일에는 들어가지 않아요. 만드는 방법은 README의 '자동 동기화'를 보세요.</p></div>`;
}

async function loadData() {
  try {
    const [f, m] = await Promise.all([fetch('data/foods.json').then(ok), fetch('data/menus.json').then(ok)]);
    FOODS_META = f.meta;
    FOODS = expandFoods(f);
    FOODS_BY_ID = new Map(FOODS.map((x) => [x.id, x]));
    MENU_DATA = m;
    refreshMenus();
  } catch (e) {
    dataError = '음식 데이터를 불러오지 못했어요. 인터넷에 연결해 한 번 열어 주세요.';
  }
}
// 설정에서 두유·요프로 값을 바꾸면 조합 칼로리를 다시 계산한다
function refreshMenus() {
  if (!MENU_DATA) return;
  const key = JSON.stringify(state.mealPrefs.foodOverrides || {});
  if (key === menusKey && MENUS.length) return;
  menusKey = key;
  MENUS = expandMenus(MENU_DATA, state.mealPrefs.foodOverrides);
}

const ok = (r) => {
  if (!r.ok) throw new Error(r.status);
  return r.json();
};

// ---------- 계산 도우미 ----------

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const fmt = (n) => Math.round(n).toLocaleString('ko-KR');

function guessMeal(now = new Date()) {
  const h = now.getHours();
  if (h < 10) return 'breakfast';
  if (h < 15) return 'lunch';
  if (h < 21) return 'dinner';
  return 'snack';
}

function currentWeight() {
  return latestWeight(state.weights)?.kg ?? null;
}

function calcProfile() {
  return { ...state.profile, weightKg: currentWeight() };
}

// 하루 권장 칼로리와 목표일 계획 (js/goal.js). 몸무게를 기록하면 그 체중과 남은 날로 다시 계산된다.
function calories(today = todayStr()) {
  return goalPlan({ ...calcProfile(), exercise: state.exercise }, today);
}

function waterGoal() {
  const o = Number(state.profile.waterGoalMl);
  if (o >= 500 && o <= 6000) return o;
  return waterGoalMl(currentWeight());
}

function allMenus() {
  refreshMenus();
  return [...MENUS, ...state.customMenus];
}

// 그날의 권장 칼로리로 짠다 (목표일 계획은 날마다 다시 계산되므로 텔레그램 발송기와 같은 값을 쓰려면 날짜별로)
function planOpts(date) {
  const c = calories(date >= todayStr() ? date : todayStr());
  return {
    menus: allMenus(),
    target: c ? c.target : 1800,
    dislikes: state.dislikes,
    workdays: state.schedule.workdays,
    pinned: state.pinned[date] || {},
    protein: !!(c && c.protein),
    prefs: state.mealPrefs,
  };
}

function entriesFor(date) {
  return state.foodLog[date] || [];
}

// ---------- 공통 그리기 ----------

const ICONS = {
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  log: '<path d="M6 3h12v18H6z"/><path d="M9 8h6M9 12h6M9 16h4"/>',
  plan: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  body: '<path d="M4 18l5-6 4 3 7-9"/><path d="M4 21h16"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1"/>',
};
const TABS = [
  ['home', '오늘'],
  ['log', '기록'],
  ['plan', '식단'],
  ['body', '목표'],
  ['settings', '설정'],
];

function renderTabbar() {
  document.getElementById('tabbar').innerHTML = TABS.map(
    ([id, label]) =>
      `<button type="button" data-action="tab" data-tab="${id}" class="${ui.tab === id ? 'on' : ''}" aria-current="${ui.tab === id ? 'page' : 'false'}">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${ICONS[id]}</svg>${label}</button>`,
  ).join('');
}

function render() {
  renderTabbar();
  const view = document.getElementById('view');
  const fn = { home: viewHome, log: viewLog, plan: viewPlan, body: viewBody, settings: viewSettings }[ui.tab];
  view.innerHTML = (dataError ? `<div class="warn-box">${esc(dataError)}</div>` : '') + fn();
  if (ui.tab === 'log') renderFoodResults();
}

function bar(value, max, cls = '') {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  return `<div class="bar ${cls} ${value > max ? 'over' : ''}"><span style="width:${pct}%"></span></div>`;
}

function dateNav(date, action) {
  const t = todayStr();
  return `<div class="datenav">
    <button class="icon-btn" data-action="${action}" data-delta="-1" aria-label="이전 날">‹</button>
    <div><strong>${formatKo(date)}</strong>${date !== t ? `<button class="today-link" data-action="${action}" data-delta="today">오늘로</button>` : '<span class="today-link">오늘</span>'}</div>
    <button class="icon-btn" data-action="${action}" data-delta="1" aria-label="다음 날">›</button>
  </div>`;
}

function macroLine(t) {
  if (t.p == null && t.c == null) return '';
  return `탄 ${Math.round(t.c || 0)}g · 단 ${Math.round(t.p || 0)}g · 지 ${Math.round(t.f || 0)}g`;
}

// ---------- 오늘 ----------

function viewHome() {
  const t = todayStr();
  const c = calories();
  const eaten = sumTotals(entriesFor(t));
  const wGoal = waterGoal();
  const drank = state.water[t] || 0;
  const sc = state.schedule;
  const month = parseDateStr(t).m;
  let html = `<div class="page-head"><h1>오늘</h1><span class="sub">${formatKo(t)}</span></div>`;

  if (!c) {
    html += `<div class="card"><h2>내 정보를 먼저 입력해 주세요</h2>
      <p class="muted small">키·몸무게·나이·성별·활동량·목표 체중을 넣으면 하루 권장 칼로리와 물 목표를 계산해요. 정보는 이 기기에만 저장돼요.</p>
      <button class="btn primary block" data-action="tab" data-tab="settings">내 정보 입력하기</button></div>`;
  }

  const target = c ? c.target : null;
  const left = target ? target - eaten.kcal : null;
  html += `<div class="card"><h2>칼로리 <span class="side">${target ? `권장 ${fmt(target)}kcal` : ''}</span></h2>
    <div class="stats">
      <div><div class="v">${target ? fmt(target) : '–'}</div><div class="l">권장</div></div>
      <div><div class="v">${fmt(eaten.kcal)}</div><div class="l">먹음</div></div>
      <div><div class="v ${left != null && left < 0 ? 'over' : ''}">${left != null ? fmt(left) : '–'}</div><div class="l">${left != null && left < 0 ? '초과' : '남음'}</div></div>
    </div>
    ${target ? bar(eaten.kcal, target) : ''}
    <p class="small muted">${macroLine(eaten) || '아직 기록이 없어요'}</p>
    <button class="btn soft block" data-action="tab" data-tab="log">+ 먹은 음식 기록</button></div>`;
  if (c) html += goalCard(c, false);

  const cups = Math.ceil(wGoal / 250);
  const full = Math.floor(drank / 250);
  html += `<div class="card"><h2>물 <span class="side">목표 ${fmt(wGoal)}ml</span></h2>
    <div class="row between"><div><span class="big-num">${fmt(drank)}</span><span class="unit">ml</span></div><span class="muted small">${drank >= wGoal ? '목표 달성 👏' : `${fmt(wGoal - drank)}ml 남음`}</span></div>
    <div class="cups" aria-hidden="true">${Array.from({ length: cups }, (_, i) => `<span class="cup ${i < full ? 'full' : ''}"></span>`).join('')}</div>
    <div class="btn-row">
      <button class="btn sm" data-action="water" data-ml="-250">−250</button>
      <button class="btn sm water" data-action="water" data-ml="250">+250ml</button>
      <button class="btn sm water" data-action="water" data-ml="500">+500ml</button>
    </div></div>`;

  if (MENUS.length) {
    const p = planDay(t, planOpts(t));
    html += `<div class="card"><h2>오늘 추천 식단 <span class="side">약 ${fmt(p.total)}kcal</span></h2><ul class="list">`;
    for (const meal of MEAL_ORDER) {
      const m = p.meals[meal];
      if (!m) continue;
      html += `<li><div class="main"><div class="meta">${MEAL_LABEL[meal]}${meal === 'lunch' && p.company ? ' · 회사' : ''}</div><div class="small">${itemLines(m)}</div></div><div class="kcal">${fmt(m.kcal)}kcal</div></li>`;
    }
    html += `</ul><button class="btn block" data-action="tab" data-tab="plan">식단 자세히 보기</button></div>`;
  }

  html += `<div class="card"><h2>오늘 일정</h2><div class="schedule-line">
    <span><b>기상</b>${sc.wake}</span><span><b>아침</b>${sc.breakfast}</span><span><b>점심</b>${lunchTimeFor(sc, month)}</span>
    <span><b>저녁</b>${sc.dinner}</span><span><b>내일 계획</b>${sc.plan}</span><span><b>취침</b>${sc.bed}</span></div></div>`;

  html += askCard();
  return html;
}

function askCard() {
  return `<div class="card"><h2>Claude에게 물어보기</h2>
    <p class="small muted">질문을 적으면 권장 칼로리·오늘 먹은 음식·추천 식단·제외 음식을 붙인 글을 복사해요. Claude 앱에 붙여 넣어 물어보세요. 이름 같은 신원 정보나 키·몸무게는 넣지 않아요.</p>
    <button class="btn block" data-action="ask-open">질문 글 만들기</button></div>`;
}

// ---------- 기록 ----------

function viewLog() {
  const d = ui.logDate;
  const c = calories();
  const list = entriesFor(d);
  const tot = sumTotals(list);
  const cats = [...new Set(FOODS.map((f) => f.cat))];
  let html = `<div class="page-head"><h1>기록</h1></div>${dateNav(d, 'log-date')}`;
  html += `<div class="card"><div class="stats">
    <div><div class="v">${c ? fmt(c.target) : '–'}</div><div class="l">권장</div></div>
    <div><div class="v">${fmt(tot.kcal)}</div><div class="l">먹음</div></div>
    <div><div class="v ${c && c.target - tot.kcal < 0 ? 'over' : ''}">${c ? fmt(c.target - tot.kcal) : '–'}</div><div class="l">남은 칼로리</div></div>
  </div>${c ? bar(tot.kcal, c.target) : ''}<p class="small muted">${macroLine(tot)}</p></div>`;

  html += `<div class="card"><h2>음식 추가</h2>
    <div class="seg" role="tablist">${MEAL_ORDER.map((m) => `<button data-action="add-meal" data-meal="${m}" class="${ui.addMeal === m ? 'on' : ''}">${MEAL_LABEL[m]}</button>`).join('')}</div>
    <input type="search" id="food-q" placeholder="음식 이름 검색 (예: 김치찌개, 비빔밥)" value="${esc(ui.query)}" autocomplete="off" enterkeyhint="search">
    <div class="chips scroll" style="margin-top:8px">${['', ...cats].map((ct) => `<button class="chip ${ui.cat === ct ? 'on' : ''}" data-action="food-cat" data-cat="${esc(ct)}">${ct || '내 음식·최근'}</button>`).join('')}</div>
    <ul class="list foods" id="food-results"></ul>
    <p class="note">칼로리: 식약처 음식 영양성분 데이터${FOODS_META ? ` (기준일 ${esc(FOODS_META.baseDate)})` : ''}. 1인분은 데이터의 식품중량 기준 추정치예요. <button class="link-btn" data-action="sources">출처</button></p>
    <details><summary>목록에 없으면 직접 입력</summary>
      <form id="custom-food" class="grid2">
        <label class="field" style="grid-column:1/-1"><span>음식 이름</span><input type="text" name="name" required maxlength="40" placeholder="예: 편의점 샐러드"></label>
        <label class="field"><span>1회 칼로리 (kcal)</span><input type="number" name="kcal" required min="0" max="5000" inputmode="numeric"></label>
        <label class="field"><span>몇 회</span><input type="number" name="qty" value="1" min="0.5" max="10" step="0.5" inputmode="decimal"></label>
        <label class="check" style="grid-column:1/-1"><input type="checkbox" name="keep" checked><span class="grow">내 음식으로 저장해 다음에 쓰기</span></label>
        <button class="btn primary block" style="grid-column:1/-1">추가</button>
      </form>
    </details></div>`;

  html += `<div class="card"><h2>${formatKo(d)} 기록</h2>`;
  if (!list.length) html += '<div class="empty">아직 기록이 없어요</div>';
  for (const meal of MEAL_ORDER) {
    const items = list.filter((e) => e.meal === meal);
    if (!items.length) continue;
    const sub = sumTotals(items).kcal;
    html += `<div class="row between" style="margin-top:8px"><strong>${MEAL_LABEL[meal]}</strong><span class="small muted">${fmt(sub)}kcal</span></div><ul class="list">`;
    for (const e of items) {
      const t = entryTotals(e);
      html += `<li><div class="main"><div class="name">${esc(e.name)}</div><div class="meta">${esc(amountLabel(e))}${e.src === 'custom' ? ' · 직접 입력' : ''}</div></div>
        <div class="kcal">${fmt(t.kcal)}kcal</div>
        <button class="icon-btn" data-action="entry-edit" data-id="${esc(e.id)}" aria-label="양 바꾸기">✎</button>
        <button class="icon-btn" data-action="entry-del" data-id="${esc(e.id)}" aria-label="삭제">×</button></li>`;
    }
    html += '</ul>';
  }
  html += '</div>';
  return html;
}

function recentFoods() {
  const seen = new Map();
  const dates = Object.keys(state.foodLog).sort().reverse().slice(0, 14);
  for (const d of dates) {
    for (const e of state.foodLog[d]) {
      if (e.foodId && FOODS_BY_ID.has(e.foodId) && !seen.has(e.foodId)) seen.set(e.foodId, FOODS_BY_ID.get(e.foodId));
    }
  }
  return [...seen.values()].slice(0, 20);
}

function renderFoodResults() {
  const box = document.getElementById('food-results');
  if (!box) return;
  let rows = [];
  if (ui.query.trim()) {
    const mine = state.customFoods.filter((f) => f.name.replace(/\s/g, '').includes(ui.query.replace(/\s/g, '')));
    rows = [...mine.map((f) => ({ custom: f })), ...searchFoods(ui.cat ? FOODS.filter((f) => f.cat === ui.cat) : FOODS, ui.query, 60).map((f) => ({ food: f }))];
  } else if (ui.cat) {
    rows = FOODS.filter((f) => f.cat === ui.cat).slice(0, 200).map((f) => ({ food: f }));
  } else {
    rows = [...state.customFoods.map((f) => ({ custom: f })), ...recentFoods().map((f) => ({ food: f }))];
  }
  if (!rows.length) {
    box.innerHTML = `<li class="empty">${ui.query.trim() ? '찾는 음식이 없어요. 아래 ‘직접 입력’을 써 주세요.' : '검색하거나 분류를 골라 주세요. 기록한 음식은 여기에 모여요.'}</li>`;
    return;
  }
  box.innerHTML = rows
    .map((r) => {
      if (r.custom) {
        const f = r.custom;
        return `<li><div class="main"><div class="name">${esc(f.name)}</div><div class="meta">내 음식 · 1회</div></div><div class="kcal">${fmt(f.kcal)}kcal</div>
          <button class="icon-btn" data-action="custom-add" data-id="${esc(f.id)}" aria-label="추가">＋</button></li>`;
      }
      const f = r.food;
      const serving = f.serving ? `1인분 ${f.serving}${f.unit} ${fmt(nutrientsFor(f, f.serving).kcal)}kcal` : '1인분 정보 없음';
      return `<li><div class="main"><div class="name">${esc(f.name)}</div><div class="meta">${esc(f.cat)} · 100${f.unit}당 ${fmt(f.kcal)}kcal · ${serving}</div></div>
        <button class="icon-btn" data-action="food-pick" data-id="${esc(f.id)}" aria-label="양 정해서 추가">＋</button></li>`;
    })
    .join('');
}

// 음식 양 고르기 시트 (추가 또는 수정)
function openFoodSheet(food, { entry = null } = {}) {
  const hasServing = !!food.serving;
  let mode = hasServing ? 'serving' : 'amount';
  let servings = entry && hasServing ? Math.round((entry.amount / food.serving) * 100) / 100 : 1;
  let amount = entry ? entry.amount : food.serving || 100;
  let meal = entry ? entry.meal : ui.addMeal;

  const draw = () => {
    const amt = mode === 'serving' ? Math.round(food.serving * servings) : Number(amount) || 0;
    const n = nutrientsFor(food, amt);
    sheet(`<h2>${esc(food.name)} <button class="icon-btn" data-action="sheet-close" aria-label="닫기">×</button></h2>
      <p class="small muted">식약처 데이터: 100${food.unit}당 ${fmt(food.kcal)}kcal${hasServing ? ` · 1인분(식품중량) ${food.serving}${food.unit}` : ' · 1인분 정보가 없어 g으로 입력해요'}</p>
      ${hasServing ? `<div class="seg"><button data-s="mode" data-v="serving" class="${mode === 'serving' ? 'on' : ''}">인분</button><button data-s="mode" data-v="amount" class="${mode === 'amount' ? 'on' : ''}">${food.unit}</button></div>` : ''}
      ${mode === 'serving'
        ? `<div class="chips">${[0.5, 1, 1.5, 2].map((v) => `<button class="chip ${servings === v ? 'on' : ''}" data-s="servings" data-v="${v}">${v}인분</button>`).join('')}</div>
           <div class="row" style="margin-top:10px"><button class="icon-btn" data-s="step" data-v="-0.25">−</button><strong class="grow" style="text-align:center">${servings}인분 (${amt}${food.unit})</strong><button class="icon-btn" data-s="step" data-v="0.25">＋</button></div>`
        : `<label class="field"><span>양 (${food.unit})</span><input type="number" id="amt-input" value="${amt}" min="1" max="3000" inputmode="numeric"></label>`}
      <div class="info-box" style="margin-top:12px"><strong style="font-size:20px">${fmt(n.kcal)}kcal</strong><div class="small">${macroLine(n)}</div></div>
      <div class="seg">${MEAL_ORDER.map((m) => `<button data-s="meal" data-v="${m}" class="${meal === m ? 'on' : ''}">${MEAL_LABEL[m]}</button>`).join('')}</div>
      <button class="btn primary block" data-s="save">${entry ? '바꾸기' : `${MEAL_LABEL[meal]}에 추가`}</button>`);
    const inp = document.getElementById('amt-input');
    if (inp) inp.addEventListener('input', () => {
      amount = inp.value;
      const n2 = nutrientsFor(food, Number(amount) || 0);
      inp.closest('.sheet').querySelector('.info-box').innerHTML = `<strong style="font-size:20px">${fmt(n2.kcal)}kcal</strong><div class="small">${macroLine(n2)}</div>`;
    });
  };
  sheetHandler = (btn) => {
    const s = btn.dataset.s;
    if (!s) return;
    if (s === 'mode') mode = btn.dataset.v;
    if (s === 'servings') servings = Number(btn.dataset.v);
    if (s === 'step') servings = Math.max(0.25, Math.min(5, Math.round((servings + Number(btn.dataset.v)) * 100) / 100));
    if (s === 'meal') meal = btn.dataset.v;
    if (s === 'save') {
      const amt = mode === 'serving' ? Math.round(food.serving * servings) : Number(document.getElementById('amt-input')?.value || amount);
      if (!(amt > 0)) return toast('양을 입력해 주세요');
      const list = (state.foodLog[ui.logDate] = state.foodLog[ui.logDate] || []);
      const e = entryFromFood(food, { meal, amount: amt, id: entry ? entry.id : uid() });
      if (entry) list[list.findIndex((x) => x.id === entry.id)] = e;
      else list.push(e);
      ui.addMeal = meal;
      save();
      closeSheet();
      render();
      return toast(`${food.name} ${entry ? '수정' : '추가'} (${fmt(entryTotals(e).kcal)}kcal)`);
    }
    draw();
  };
  draw();
}

function openCustomQtySheet(entry) {
  let qty = entry.qty || 1;
  const draw = () =>
    sheet(`<h2>${esc(entry.name)} <button class="icon-btn" data-action="sheet-close" aria-label="닫기">×</button></h2>
      <p class="small muted">직접 입력한 음식 · 1회 ${fmt(entry.perServing.kcal)}kcal</p>
      <div class="row"><button class="icon-btn" data-s="step" data-v="-0.5">−</button><strong class="grow" style="text-align:center">${qty}회 · ${fmt(entry.perServing.kcal * qty)}kcal</strong><button class="icon-btn" data-s="step" data-v="0.5">＋</button></div>
      <button class="btn primary block" style="margin-top:12px" data-s="save">바꾸기</button>`);
  sheetHandler = (btn) => {
    if (btn.dataset.s === 'step') qty = Math.max(0.5, Math.min(10, qty + Number(btn.dataset.v)));
    if (btn.dataset.s === 'save') {
      entry.qty = qty;
      save();
      closeSheet();
      return render();
    }
    draw();
  };
  draw();
}

// ---------- 식단 ----------

function viewPlan() {
  let html = `<div class="page-head"><h1>식단</h1></div>
    <div class="seg"><button data-action="plan-view" data-v="day" class="${ui.planView === 'day' ? 'on' : ''}">하루</button><button data-action="plan-view" data-v="tomorrow" class="${ui.planView === 'tomorrow' ? 'on' : ''}">내일 준비</button><button data-action="plan-view" data-v="week" class="${ui.planView === 'week' ? 'on' : ''}">일주일</button></div>`;
  if (!MENUS.length) return html + '<div class="empty">메뉴 데이터를 불러오는 중이에요…</div>';
  const c = calories();
  if (!c) html += '<div class="warn-box">내 정보를 넣기 전이라 하루 1,800kcal 기준으로 보여줘요.</div>';
  html += ui.planView === 'day' ? planDayView() : ui.planView === 'tomorrow' ? tomorrowView() : planWeekView();
  html += planSettingsCards();
  return html;
}

function planDayView(d = ui.planDate, { nav = true } = {}) {
  const opts = planOpts(d);
  const p = planDay(d, opts);
  let html = nav ? dateNav(d, 'plan-date') : '';
  html += `<div class="card"><div class="row between"><div><div class="small muted">계획 합계 / 권장</div><div><span class="big-num">${fmt(p.total)}</span><span class="unit">/ ${fmt(opts.target)}kcal</span></div></div>
    <span class="meal-tag ${p.company ? 'company' : ''}">${p.company ? '평일 (회사)' : '주말·쉬는 날'}</span></div>
    <p class="note">편의점·마트에서 바로 사거나 5분 안에 준비되는 재료만으로 짠 조합이에요. 칼로리는 식약처 영양성분 데이터 값의 합이고, 제품마다 다를 수 있어 포장 표시를 확인하세요.</p>
    ${outOfRange(p) ? `<div class="warn-box">계획이 권장보다 ${fmt(Math.abs(p.left))}kcal ${p.left > 0 ? '적어요' : '많아요'} (±10% 밖). ${p.left > 0 ? '평일 점심 목표를 늘리거나 간식을 더해 보세요.' : '평일 점심 목표나 아침 고정 구성을 줄여 보세요.'}</div>` : p.left >= 150 ? `<div class="info-box">권장보다 ${fmt(p.left)}kcal 여유가 있어요.</div>` : ''}
    <div class="btn-row"><button class="btn sm" data-action="swap-day" data-date="${d}">다른 식단 보기</button>${Object.keys(opts.pinned).length ? `<button class="btn sm" data-action="reset-day" data-date="${d}">처음 추천으로</button>` : ''}</div></div>`;
  for (const meal of MEAL_ORDER) {
    const m = p.meals[meal];
    if (meal === 'snack' && !m) continue;
    html += mealCard(meal, m, p, !!opts.pinned[meal], d);
  }
  return html;
}

// 음식 하나: '두유 1팩(190ml) 125kcal', '바나나 100g 77kcal' (텔레그램 알림과 같은 표기)
function itemText(it) {
  if (typeof it === 'string') return esc(it);
  const amount = /(g|ml)$/.test(it.label) ? '' : `(${fmt(it.amount)}${it.unit})`;
  return `${esc(it.food)} ${esc(it.label)}${amount} <span class="muted">${fmt(it.kcal)}kcal</span>${it.edited ? ' <span class="muted">(직접 입력한 값)</span>' : ''}`;
}
function itemLines(m) {
  return (m.items || []).map(itemText).join('<br>') || esc(m.name);
}

function mealCard(meal, m, p, pinned, d) {
  const label = `${MEAL_LABEL[meal]}${meal === 'snack' ? ' (선택)' : ''}`;
  if (!m) return `<div class="card meal-card"><div class="meal-head"><span class="meal-tag">${label}</span></div><div class="empty">조건에 맞는 메뉴가 없어요. 제외 음식을 줄이거나 메뉴를 추가해 주세요.</div></div>`;
  const tag = meal === 'breakfast' && p.fixedBreakfast ? ' · 평일 고정' : meal === 'lunch' && p.company ? ' · 회사' : '';
  return `<div class="card meal-card">
    <div class="meal-head"><span class="meal-tag ${meal === 'lunch' && p.company ? 'company' : ''}">${label}${tag}${pinned ? '<span class="pin">고정</span>' : ''}</span><span class="kcal"><strong>${fmt(m.kcal)}kcal</strong></span></div>
    <div class="meal-items">${itemLines(m)}</div>
    ${m.p != null ? `<div class="small muted" style="margin-top:4px">${macroLine(m)}</div>` : ''}
    ${m.tip ? `<div class="meal-tip">${esc(m.tip)}</div>` : ''}
    ${m.custom ? `<div class="small muted">내 메뉴 · ${esc(m.name)} · 칼로리 직접 입력</div>` : ''}
    <div class="btn-row"><button class="btn sm" data-action="swap-meal" data-meal="${meal}" data-date="${d}">다른 메뉴</button><button class="btn sm soft" data-action="eat-menu" data-meal="${meal}" data-id="${esc(m.id)}" data-date="${d}">먹었어요 (기록)</button></div>
  </div>`;
}

// 내일 준비: 텔레그램 20:00 알림과 같은 내용 (식단·운동·에너지·준비할 것)
function tomorrowView() {
  const d = addDays(todayStr(), 1);
  const c = calories(d);
  const p = planDay(d, planOpts(d));
  const shop = shoppingList(p);
  let html = `<div class="card"><h2>내일 · ${formatKo(d)} <span class="side">${p.company ? '평일' : '주말·쉬는 날'}</span></h2>${energyList(c, p)}</div>`;
  if (c) html += exerciseDayCard(c, '내일');
  html += `<div class="card"><h2>준비할 것 <span class="side">장보기</span></h2>${shop.length ? `<ul class="list small">${shop.map((x) => `<li><div class="main">${esc(shoppingText(x))}</div></li>`).join('')}</ul>` : '<div class="empty">준비할 것이 없어요</div>'}
    <p class="note">텔레그램 발송기를 쓰면 전날 ${esc(state.schedule.plan)}에 같은 내용이 와요 (설정 → 하루 시간).</p></div>`;
  html += planDayView(d, { nav: false });
  return html;
}

// 권장·계획 섭취, 기초대사량, 유지 칼로리, 운동, 순 적자 (계획 기준. 실제 섭취는 오늘 화면의 기록으로 봐요)
function energyList(c, p) {
  const row = (l, v, cls = '') => `<li class="${cls}"><div class="main">${l}</div><div>${v}</div></li>`;
  const k = (n) => `${fmt(n)}kcal`;
  if (!c) return `<ul class="list small cal-table">${row('계획 섭취 (추천 식단 합계)', k(p.total))}</ul>`;
  const ex = c.todayExercise;
  const gross = ex.reduce((a, x) => a + x.gross, 0);
  const net = ex.reduce((a, x) => a + x.net, 0);
  return `<ul class="list small cal-table">
    ${row('권장 섭취', k(c.target))}
    ${row('계획 섭취 (추천 식단 합계)', k(p.total))}
    ${row(`기초대사량 <span class="muted">${esc(BMR_FORMULA_LABEL[c.bmrFormula] || '')}</span>`, k(c.bmr))}
    ${row('유지 칼로리 (운동 제외)', k(c.tdee))}
    ${row('운동 소비 (예상)', ex.length ? k(gross) : '쉬는 날')}
    ${row('예상 순 적자 (유지 + 운동 몫 − 계획 섭취)', k(c.tdee + net - p.total), 'sum')}
  </ul>`;
}

function exerciseDayCard(c, when) {
  const ex = c.todayExercise;
  return `<div class="card"><h2>${when} 운동 <span class="side">${ex.length ? `약 ${fmt(ex.reduce((a, x) => a + x.gross, 0))}kcal` : '쉬는 날'}</span></h2>
    ${ex.length ? `<ul class="list small">${ex.map((x) => `<li><div class="main">${esc(x.label)} ${x.minutes}분</div><div class="kcal">약 ${fmt(x.gross)}kcal</div></li>`).join('')}</ul>` : '<div class="empty">운동 쉬는 날이에요</div>'}
    ${c.lowImpact ? lowImpactNote() : ''}</div>`;
}

function lowImpactNote() {
  return `<div class="info-box small">BMI 30 이상이라 달리기·점프 대신 관절 충격이 적은 운동(걷기·실내 자전거·수영·기구 근력)으로 짰어요. 심장·간·신장 질환이 있거나 약을 먹고 있으면 새 운동을 시작하기 전에 의사와 상담하세요. <span class="muted">(MSD 매뉴얼)</span> <button class="link-btn" data-action="sources">출처</button></div>`;
}

function planWeekView() {
  const start = todayStr();
  const opts = planOpts(start);
  const week = planWeek(start, { ...opts, pinned: {} }, state.pinned);
  let html = `<div class="card"><h2>앞으로 7일 <span class="side">날짜를 누르면 하루 보기</span></h2>`;
  for (const p of week) {
    const { m, d } = parseDateStr(p.date);
    html += `<button class="week-row ${p.date === start ? 'today' : ''}" data-action="open-day" data-date="${p.date}">
      <div class="d">${m}/${d}<small>${WEEKDAY_KO[weekday(p.date)]}${p.company ? ' · 회사' : ''}</small></div>
      <div class="m">${['breakfast', 'lunch', 'dinner'].map((k) => `<div><b>${MEAL_LABEL[k]}</b>${esc(p.meals[k]?.name || '–')}${p.meals[k] ? ` <span class="muted">${fmt(p.meals[k].kcal)}</span>` : ''}</div>`).join('')}</div>
      <div class="kcal small">${fmt(p.total)}</div></button>`;
  }
  return html + '<p class="note">칼로리는 식약처 영양성분 데이터 값의 합이에요.</p></div>';
}

// 식단 설정: 평일 점심 목표, 평일 아침 고정, 두유·요프로 값
function mealPrefsCard() {
  const mp = state.mealPrefs;
  const foods = MENU_DATA ? MENU_DATA.foods : {};
  const ov = mp.foodOverrides || {};
  const fixedOpt = MENUS.find((m) => m.id === WEEKDAY_BREAKFAST_ID);
  const foodRow = (k) => {
    const f = foods[k];
    if (!f) return '';
    const o = ov[k] || {};
    const check = k === 'soymilk'
      ? '<span class="warn-text">포장 표시 확인 필요</span> · 기준 제품 매일두유 오리지널 190ml(식약처 가공식품 DB). 마시는 두유가 다르면 포장의 값을 넣어 주세요.'
      : `식약처 가공식품 DB 값 (${esc(f.ref)} ${f.amount}${f.unit})`;
    return `<div class="field"><span>${esc(f.name)} ${esc(f.label)} <span class="muted small">기본 ${fmt(f.kcal)}kcal · 단백질 ${f.p}g</span></span>
      <div class="grid2"><label class="field"><span class="small">kcal</span><input type="number" name="ov-${k}-kcal" value="${o.kcal ?? ''}" min="1" max="2000" inputmode="numeric" placeholder="${f.kcal}"></label>
      <label class="field"><span class="small">단백질 g</span><input type="number" name="ov-${k}-p" value="${o.p ?? ''}" min="0" max="200" step="0.1" inputmode="decimal" placeholder="${f.p}"></label></div>
      <p class="note" style="margin-top:0">${check}</p></div>`;
  };
  return `<div class="card"><h2>식단 설정</h2><form id="meal-prefs-form">
    <label class="field"><span>평일 점심 목표 (kcal)</span><input type="number" name="lunchKcal" value="${mp.lunchKcal}" min="200" max="1500" step="10" inputmode="numeric"></label>
    <p class="note" style="margin-top:0">평일(회사 가는 날) 점심은 샐러드팩 또는 샌드위치 + 단백질(닭가슴살·두유·견과·단백질바) 조합을 이 칼로리 ±7.5% 안에서 골라요. 남는 칼로리는 저녁·간식으로 가요.</p>
    <label class="field"><span>평일 아침</span><select name="weekdayBreakfast">
      <option value="${WEEKDAY_BREAKFAST_ID}" ${mp.weekdayBreakfast === WEEKDAY_BREAKFAST_ID ? 'selected' : ''}>고정: ${fixedOpt ? `${esc(fixedOpt.name)} (${fmt(fixedOpt.kcal)}kcal)` : '두유 + 요프로 블루베리'}</option>
      <option value="" ${mp.weekdayBreakfast === '' ? 'selected' : ''}>날마다 바꾸기 (권장의 25%)</option></select></label>
    ${EDITABLE_FOODS.map(foodRow).join('')}
    <button class="btn primary block">식단 설정 저장</button>
    <p class="note">비우면 기본값(식약처 값)을 써요. 바꾼 값은 텔레그램 설정 복사에도 들어가요.</p></form></div>`;
}

function planSettingsCards() {
  let html = mealPrefsCard();
  html += `<div class="card"><h2>먹지 않는 음식</h2>
    <div class="chips">${state.dislikes.map((w, i) => `<span class="chip">${esc(w)}<button class="x" data-action="dislike-del" data-i="${i}" aria-label="${esc(w)} 삭제">×</button></span>`).join('') || '<span class="small muted">없음</span>'}</div>
    <form id="dislike-form" class="row" style="margin-top:10px"><input class="grow" type="text" name="w" maxlength="20" placeholder="예: 오이, 고등어" style="flex:1"><button class="btn">추가</button></form>
    <p class="note">메뉴 이름이나 재료에 이 단어가 있으면 추천에서 빠져요. 계란↔달걀처럼 같은 뜻도 함께 빼요.</p></div>`;

  html += `<div class="card"><h2>내 메뉴 추가</h2>
    <form id="menu-form">
      <div class="grid2">
        <label class="field"><span>끼니</span><select name="meal">${MEAL_ORDER.map((m) => `<option value="${m}">${MEAL_LABEL[m]}</option>`).join('')}</select></label>
        <label class="field"><span>칼로리 (kcal)</span><input type="number" name="kcal" required min="0" max="3000" inputmode="numeric"></label>
      </div>
      <label class="field"><span>메뉴 이름</span><input type="text" name="name" required maxlength="40" placeholder="예: 회사 앞 포케"></label>
      <label class="field"><span>재료 (쉼표로)</span><input type="text" name="items" maxlength="100" placeholder="예: 연어, 현미밥, 채소"></label>
      <label class="field"><span>점심이라면</span><select name="ctx"><option value="any">회사·집 모두</option><option value="company">회사 점심</option><option value="home">집 점심</option></select></label>
      <button class="btn primary block">메뉴 추가</button>
    </form>`;
  if (state.customMenus.length) {
    html += `<ul class="list" style="margin-top:8px">${state.customMenus
      .map((m) => `<li><div class="main"><div class="name">${esc(m.name)}</div><div class="meta">${MEAL_LABEL[m.meal]} · ${(m.items || []).map(esc).join(', ')}</div></div><div class="kcal">${fmt(m.kcal)}kcal</div><button class="icon-btn" data-action="menu-del" data-id="${esc(m.id)}" aria-label="삭제">×</button></li>`)
      .join('')}</ul>`;
  }
  html += `<p class="note">앱에 든 메뉴 ${MENUS.length}개 + 내 메뉴 ${state.customMenus.length}개</p></div>`;
  html += askCard();
  return html;
}

// ---------- 체중 ----------

function viewBody() {
  const c = calories();
  const w = currentWeight();
  const p = state.profile;
  let html = `<div class="page-head"><h1>목표</h1></div>`;
  if (c) html += goalCard(c, true);
  html += `<div class="card"><h2>몸무게</h2><div class="stats">
    <div><div class="v">${w ?? '–'}</div><div class="l">현재 kg</div></div>
    <div><div class="v">${p.goalKg || '–'}</div><div class="l">목표 kg</div></div>
    <div><div class="v">${w && p.heightCm ? bmi(w, p.heightCm).toFixed(1) : '–'}</div><div class="l">BMI</div></div></div>
    <form id="weight-form" class="row" style="margin-top:14px">
      <input type="date" name="date" value="${todayStr()}" max="${todayStr()}" style="flex:1.2">
      <input type="number" name="kg" step="0.1" min="20" max="300" inputmode="decimal" placeholder="kg" required style="flex:1">
      <button class="btn primary">기록</button></form>
    <p class="note">몸무게를 기록하면 그 체중과 목표일까지 남은 날로 권장 칼로리·운동 계획·주차별 목표를 다시 계산해요.</p></div>`;
  if (c) {
    if (c.weeks.length) html += weeksCard(c);
    html += exerciseCard(c);
    html += calorieDetailCard(c);
  } else {
    html += `<div class="card"><p>계획을 보려면 <button class="link-btn" data-action="tab" data-tab="settings">내 정보</button>를 입력해 주세요.</p></div>`;
  }
  html += `<div class="card"><h2>몸무게 추이</h2>${weightChart()}</div>`;
  const recent = [...state.weights].reverse().slice(0, 30);
  if (recent.length) {
    html += `<div class="card"><h2>기록</h2><ul class="list">${recent
      .map((x, i) => {
        const prev = recent[i + 1];
        const diff = prev ? Math.round((x.kg - prev.kg) * 10) / 10 : null;
        return `<li><div class="main">${formatKo(x.date, { withYear: true })}</div><div class="small muted">${diff == null ? '' : diff > 0 ? `+${diff}` : diff}</div><div class="kcal">${x.kg}kg</div><button class="icon-btn" data-action="weight-del" data-date="${x.date}" aria-label="삭제">×</button></li>`;
      })
      .join('')}</ul></div>`;
  }
  return html;
}

const kgFmt = (x) => `${Math.round(x * 10) / 10}kg`;

// 목표 시작점: 목표를 정할 때 저장한 체중, 없으면 첫 체중 기록
function goalStart() {
  const p = state.profile;
  if (Number(p.goalStartKg) > 0 && p.goalStartDate) return { startKg: Number(p.goalStartKg), startDate: p.goalStartDate };
  const first = state.weights[0];
  return first ? { startKg: first.kg, startDate: first.date } : null;
}

// 상태별 안내 문구 (홈·목표 화면 공통)
function goalMessage(c) {
  const kgw = (k) => `주 ${k}kg`;
  switch (c.status) {
    case 'onTrack':
      return `<div class="info-box">목표일까지 하루 약 ${fmt(c.need)}kcal씩 줄이면 돼요: 식단 ${fmt(c.dietDeficit)}kcal + 운동 평균 ${fmt(c.exAvgNet)}kcal (${kgw(c.kgPerWeek)}).</div>`;
    case 'unsafe':
      return `<div class="warn-box"><strong>목표일이 무리예요.</strong> 목표일까지 맞추려면 하루 ${fmt(c.need)}kcal(주 약 ${Math.round((c.need * 7 / 7700) * 10) / 10}kg)를 줄여야 해서 안전 범위(주 1kg·식단 하루 −${fmt(MAX_DIET_DEFICIT)}kcal·섭취 ${fmt(c.floor)}kcal 이상·운동 설정 최대치)를 넘어요.
        안전 범위 안 가장 빠른 계획으로 짰어요: <strong>목표일에 약 ${kgFmt(c.weightAtGoalDate)}</strong>, 목표 체중은 <strong>${formatKo(c.reachDate, { withYear: true })}</strong>쯤이에요. 목표일을 이날로 바꾸는 걸 권해요.</div>`;
    case 'hard':
      return `<div class="info-box"><strong>빡세게:</strong> 안전 범위(주 1kg, 식단 하루 −${fmt(MAX_DIET_DEFICIT)}kcal, 섭취 ${fmt(c.floor)}kcal 이상, 운동 설정 범위) 안에서 가장 빠른 계획이에요. ${kgw(c.kgPerWeek)} 속도로 목표 체중은 <strong>${formatKo(c.reachDate, { withYear: true })}</strong>쯤${c.goalDate && c.daysLeft > 0 ? `, 목표일엔 약 ${kgFmt(c.weightAtGoalDate)}` : ''}. 단백질이 많은 메뉴 위주로 추천해요.</div>`;
    case 'priority':
    case 'priorityShort':
      return `<div class="${c.status === 'priority' ? 'info-box' : 'warn-box'}"><strong>목표일 우선:</strong> ${c.status === 'priority'
        ? `목표일에 목표 체중이 되도록 짰어요 (지금 ${kgw(c.kgPerWeek)}).`
        : `가장 센 계획(섭취 ${fmt(c.floor)}kcal · 운동 최대 · 매일 걷기 ${c.walkMax}분)으로도 목표일엔 <strong>약 ${kgFmt(c.weightAtGoalDate)}</strong>예요.${c.reachDate ? ` 목표 체중은 <strong>${formatKo(c.reachDate, { withYear: true })}</strong>쯤.` : ''}`}
        섭취 ${fmt(c.target)}kcal${c.walkMinutes ? ` + 매일 걷기 ${c.walkMinutes}분` : ''} + 주 ${c.exercise.sessions}회 × ${c.exercise.minutes}분 운동. 체중이 줄면 기초대사량·운동 소비도 줄어드는 것을 주마다 반영했어요.</div>${priorityWarn()}`;
    case 'today':
      return `<div class="warn-box"><strong>오늘이 목표일이에요.</strong> 목표까지 ${kgFmt(c.weightKg - c.goalKg)} 남았어요. 지금은 완만한 계획으로 계산해요. 새 목표일을 정해 주세요${c.suggestDate ? ` (안전 범위 안 가장 빠르면 ${formatKo(c.suggestDate, { withYear: true })}쯤)` : ''}.</div>`;
    case 'passed':
      return `<div class="warn-box"><strong>목표일이 ${-c.daysLeft}일 지났어요.</strong> 목표까지 ${kgFmt(c.weightKg - c.goalKg)} 남았어요. 지금은 완만한 계획으로 계산해요. 새 목표일을 정해 주세요${c.suggestDate ? ` (안전 범위 안 가장 빠르면 ${formatKo(c.suggestDate, { withYear: true })}쯤)` : ''}.</div>`;
    case 'reached':
      return `<div class="info-box"><strong>목표 체중이에요!</strong> 유지 칼로리로 계산해요. 유지에는 주 250~300분 정도의 중등도 활동이 권장돼요(질병관리청).</div>`;
    case 'gain':
      return `<div class="info-box">목표 체중이 지금보다 높아 천천히 늘리는 계획이에요.</div>`;
    default:
      return `<div class="info-box">목표일을 정하면 그날 목표 체중이 되도록 식단과 운동을 계산해요. 지금은 완만한 계획(${kgw(c.kgPerWeek)})이에요. <button class="link-btn" data-action="tab" data-tab="settings">목표일 정하기</button></div>`;
  }
}

// 목표일 우선 경고 (출처: 설정 → 출처 화면의 NIDDK·Janssen 2023·AAFP)
function priorityWarn() {
  return `<div class="warn-box small">⚠️ 빠르게 빼면 <strong>근육 손실</strong>(근력 운동과 단백질로 줄이기)과 <strong>담석</strong> 위험이 커질 수 있어요. 운동 중 가슴 통증·압박감, 숨쉬기 힘듦, 식은땀, 어지럼·메스꺼움, 심한 관절 통증이 있으면 바로 멈추고 의사와 상의하세요. <button class="link-btn" data-action="sources">출처</button></div>`;
}

function goalCard(c, full) {
  const st = goalStart();
  const prog = st ? progress(st.startKg, c.weightKg, c.goalKg) : 0;
  let pace = '';
  if (st && c.goalDate && c.mode === 'lose') {
    const last = latestWeight(state.weights);
    const planned = plannedWeight({ ...st, goalDate: c.goalDate, goalKg: c.goalKg }, last.date);
    const d = Math.round((planned - last.kg) * 10) / 10;
    pace = d >= 0.2 ? `계획보다 ${d}kg 빨라요` : d <= -0.2 ? `계획보다 ${-d}kg 느려요 · 남은 기간 계획을 다시 맞췄어요` : '계획대로 가고 있어요';
  }
  const ex = c.todayExercise;
  const exLine = ex.length ? ex.map((x) => `${esc(x.label)} ${x.minutes}분`).join(' + ') + ` (약 ${fmt(ex.reduce((a, x) => a + x.gross, 0))}kcal)` : '쉬는 날';
  const nextWeek = c.weeks[0];
  return `<div class="card goal-card">
    <div class="row between"><h2>${c.goalDate ? '목표일까지' : '목표'}</h2>${c.dday ? `<span class="dday">${c.dday}</span>` : ''}</div>
    <div class="stats">
      <div><div class="v">${kgFmt(c.weightKg)}</div><div class="l">현재</div></div>
      <div><div class="v">${kgFmt(c.goalKg)}</div><div class="l">목표</div></div>
      <div><div class="v">${c.goalDate ? (() => { const d = parseDateStr(c.goalDate); return `${d.m}/${d.d}`; })() : '–'}</div><div class="l">목표일</div></div></div>
    ${st && c.mode === 'lose' ? `${bar(prog * 100, 100)}<p class="small muted">진행률 ${Math.round(prog * 100)}% (시작 ${kgFmt(st.startKg)})${pace ? ` · ${pace}` : ''}</p>` : ''}
    ${goalMessage(c)}
    <p class="small">${nextWeek ? `이번 주 목표 <strong>${kgFmt(nextWeek.kg)}</strong> · ` : ''}오늘 권장 섭취 <strong>${fmt(c.target)}kcal</strong></p>
    <p class="small">오늘 운동: ${exLine}</p>
    ${full ? '' : '<button class="btn block" data-action="tab" data-tab="body">계획 자세히 보기</button>'}
  </div>`;
}

function weeksCard(c) {
  const rows = c.weeks.slice(0, 26);
  return `<div class="card"><h2>주차별 목표 체중 <span class="side">주 ${c.kgPerWeek}kg</span></h2><ul class="list small">${rows
    .map((w, i) => {
      const mark = c.goalDate && w.date >= c.goalDate && (i === 0 || rows[i - 1].date < c.goalDate) ? ' <span class="portion">목표일 주</span>' : '';
      return `<li><div class="main">${i + 1}주차 · ${formatKo(w.date)}${mark}</div><div class="kcal">${kgFmt(w.kg)}</div></li>`;
    })
    .join('')}</ul>${c.weeks.length > rows.length ? '<p class="note">이후 생략</p>' : ''}
    <p class="note">${c.priority ? '체중이 줄면 기초대사량·유지 칼로리·운동 소비도 줄어드는 것을 주마다 다시 계산한 예상 체중이에요.' : `지금 계획(하루 적자 약 ${fmt(c.totalDeficit)}kcal)을 지키면 예상되는 체중이에요.`} 1kg ≈ 7,700kcal는 근사치라 실제와 다를 수 있고, 몸무게를 기록할 때마다 다시 계산해요.</p></div>`;
}

const exLabel = (id) => EXERCISES[id]?.label || id;

function exerciseCard(c) {
  const w = c.exercise;
  const t = todayStr();
  const order = [1, 2, 3, 4, 5, 6, 0];
  const days = order
    .map((d) => {
      const list = w.byWeekday[d];
      const body = list.length
        ? list.map((x) => `${esc(x.label)} ${x.minutes}분 <span class="muted">약 ${fmt(x.gross)}kcal</span>${EXERCISES[x.id].easy && !state.exercise.easy ? `<br><span class="small muted">아프거나 힘들면: ${esc(exLabel(EXERCISES[x.id].easy))}</span>` : ''}`).join('<br>')
        : '<span class="muted">쉬는 날</span>';
      return `<li><div class="d"><b>${WEEKDAY_KO[d]}</b></div><div class="main">${body}</div></li>`;
    })
    .join('');
  const logs = state.exerciseLog[t] || [];
  return `<div class="card"><h2>이번 주 운동 계획 <span class="side">주 ${w.sessions}회 × ${w.minutes}분</span></h2>
    <ul class="list ex-week">${days}</ul>
    <p class="note">소비 칼로리는 MET × 체중 × 시간으로 낸 추정치예요(2024 Compendium). 한 주 약 ${fmt(w.weeklyGross)}kcal, 그중 쉴 때 몫(1 MET)을 뺀 ${fmt(w.weeklyNet)}kcal만 적자에 넣어요. 근력 운동은 주 2회, 같은 부위는 하루 이상 쉬어요. 강도는 천천히 올리고 준비·정리 운동을 하세요(질병관리청). ${state.exercise.easy ? '지금은 쉬운 대안으로 짰어요.' : ''}</p>
    ${c.lowImpact ? lowImpactNote() : ''}
    <button class="btn link-btn" data-action="tab" data-tab="settings">운동 요일·시간·종류 바꾸기</button>
    <h3 style="margin-top:12px">오늘 운동 기록</h3>
    ${logs.length ? `<ul class="list">${logs.map((x, i) => `<li><div class="main">${esc(exLabel(x.ex))} ${x.minutes}분</div><div class="kcal">약 ${fmt(x.gross)}kcal</div><button class="icon-btn" data-action="ex-del" data-i="${i}" aria-label="삭제">×</button></li>`).join('')}</ul>` : '<p class="small muted">아직 기록이 없어요</p>'}
    ${c.todayExercise.length ? '<button class="btn soft block" data-action="ex-done">오늘 계획대로 했어요</button>' : ''}
    <form id="ex-log-form" class="row" style="margin-top:8px">
      <select name="ex" style="flex:2">${Object.keys(EXERCISES).map((id) => `<option value="${id}">${esc(exLabel(id))}</option>`).join('')}</select>
      <input type="number" name="minutes" min="5" max="300" step="5" inputmode="numeric" placeholder="분" required style="flex:0.8">
      <button class="btn">추가</button></form></div>`;
}

function netExercise(date) {
  return (state.exerciseLog[date] || []).reduce((a, x) => ({ gross: a.gross + x.gross, net: a.net + x.net }), { gross: 0, net: 0 });
}

function calorieDetailCard(c) {
  const t = todayStr();
  const seg = `<div class="seg"><button data-action="cal-view" data-v="day" class="${ui.calView === 'day' ? 'on' : ''}">하루</button><button data-action="cal-view" data-v="week" class="${ui.calView === 'week' ? 'on' : ''}">최근 7일</button></div>`;
  const row = (l, v, cls = '') => `<li class="${cls}"><div class="main">${l}</div><div>${v}</div></li>`;
  const k = (n) => `${fmt(n)}kcal`;
  const signed = (n) => `${n >= 0 ? '' : '−'}${fmt(Math.abs(n))}kcal`;
  let body;
  if (ui.calView === 'day') {
    const eaten = sumTotals(entriesFor(t)).kcal;
    const planEx = c.todayExercise.reduce((a, x) => ({ gross: a.gross + x.gross, net: a.net + x.net }), { gross: 0, net: 0 });
    const act = netExercise(t);
    const planNet = c.tdee - c.target + planEx.net;
    const actNet = c.tdee - eaten + act.net;
    body = `<ul class="list small cal-table">
      ${row(`기초대사량 (BMR) <span class="muted">${esc(BMR_FORMULA_LABEL[c.bmrFormula])}</span>`, k(c.bmr))}
      ${row('활동대사량 (평소 생활, 운동 제외)', k(c.activityKcal))}
      ${row('= 유지 칼로리 (TDEE)', k(c.tdee), 'sum')}
      ${row('섭취 · 권장 / 실제', `${k(c.target)} / ${eaten ? k(eaten) : '기록 없음'}`)}
      ${row('운동 소비 · 계획 / 실제', `${k(planEx.gross)} / ${k(act.gross)}`)}
      ${row('적자에 넣는 운동 몫 (MET−1)', `${k(planEx.net)} / ${k(act.net)}`)}
      ${row('순 적자 · 계획', signed(planNet), 'sum')}
      ${row('순 적자 · 실제', eaten ? signed(actNet) : '음식 기록 후 계산')}
      ${row('예상 감량 (이 날 하루)', `${Math.round((planNet / 7700) * 1000)}g${eaten ? ` / 실제 ${Math.round((actNet / 7700) * 1000)}g` : ''}`)}
    </ul>`;
  } else {
    let actSum = 0, actDays = 0, eatenSum = 0, exSum = 0;
    for (let i = 6; i >= 0; i--) {
      const d = addDays(t, -i);
      const eaten = sumTotals(entriesFor(d)).kcal;
      const ex = netExercise(d);
      exSum += ex.gross;
      if (eaten > 0) { actSum += c.tdee - eaten + ex.net; actDays++; eatenSum += eaten; }
    }
    const planWeek = 7 * (c.tdee - c.target) + c.exercise.weeklyNet;
    body = `<ul class="list small cal-table">
      ${row('유지 칼로리 × 7일', k(c.tdee * 7))}
      ${row('섭취 · 권장 / 실제', `${k(c.target * 7)} / ${actDays ? `${k(eatenSum)} (${actDays}일 기록)` : '기록 없음'}`)}
      ${row('운동 소비 · 계획 / 실제', `${k(c.exercise.weeklyGross)} / ${k(exSum)}`)}
      ${row('순 적자 · 계획', signed(planWeek), 'sum')}
      ${row('순 적자 · 실제 (기록한 날만)', actDays ? signed(actSum) : '–')}
      ${row('예상 감량 · 계획 / 실제', `${Math.round((planWeek / 7700) * 100) / 100}kg${actDays ? ` / ${Math.round((actSum / 7700) * 100) / 100}kg` : ''}`)}
    </ul>`;
  }
  return `<div class="card"><h2>칼로리 상세</h2>${seg}${body}
    <details class="small" style="margin-top:8px"><summary>계산식</summary>
    <ul style="padding-left:18px">
      <li>${c.bmrFormula === 'katch' ? '기초대사량 = 370 + 21.6 × 제지방량(kg), 제지방량 = 체중 × (1 − 체지방률) (Katch-McArdle, 체지방률을 넣었을 때)' : `기초대사량 = 10×체중 + 6.25×키 − 5×나이 ${state.profile.sex === 'female' ? '− 161' : '+ 5'} (Mifflin-St Jeor, 체지방률을 넣으면 Katch-McArdle)`}</li>
      <li>유지 칼로리 = 기초대사량 × 활동 계수(운동을 뺀 평소 생활). 활동대사량 = 유지 칼로리 − 기초대사량</li>
      <li>운동 소비 = MET × 체중(kg) × 시간(h). 적자에는 (MET − 1) × 체중 × 시간만 넣어요. 쉴 때의 1 MET는 유지 칼로리에 이미 있어서, 그대로 더하면 두 번 세게 돼요.</li>
      <li>순 적자 = 유지 칼로리 − 섭취 + 운동 몫. 예상 감량 = 순 적자 ÷ 7,700kcal/kg (근사치)</li>
      <li>목표일 계획: 필요한 하루 적자 = (현재 − 목표 체중) × 7,700 ÷ 남은 날. 주 1kg(하루 ${fmt(MAX_DAILY_DEFICIT)}kcal), 식단 하루 ${fmt(MAX_DIET_DEFICIT)}kcal, 섭취 ${fmt(c.floor)}kcal 하한을 넘지 않아요.</li>
    </ul><button class="link-btn" data-action="sources">출처 보기</button></details></div>`;
}

function weightChart() {
  const pts = state.weights.slice(-60);
  if (pts.length < 2) return '<div class="empty">두 번 이상 기록하면 그래프가 보여요</div>';
  const goal = Number(state.profile.goalKg) || null;
  const W = 340, H = 180, L = 34, R = 8, T = 10, B = 24;
  const kgs = pts.map((p) => p.kg).concat(goal ? [goal] : []);
  let min = Math.floor(Math.min(...kgs) - 0.5), max = Math.ceil(Math.max(...kgs) + 0.5);
  if (max - min < 2) max = min + 2;
  const t0 = Date.parse(pts[0].date), t1 = Date.parse(pts[pts.length - 1].date);
  const x = (d) => L + ((Date.parse(d) - t0) / Math.max(1, t1 - t0)) * (W - L - R);
  const y = (kg) => T + (1 - (kg - min) / (max - min)) * (H - T - B);
  const grid = [min, (min + max) / 2, max].map((v) => `<line class="grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 4}" y="${y(v) + 3}" text-anchor="end">${Math.round(v * 10) / 10}</text>`).join('');
  const line = pts.map((p) => `${x(p.date).toFixed(1)},${y(p.kg).toFixed(1)}`).join(' ');
  const dots = pts.map((p) => `<circle class="dot" cx="${x(p.date).toFixed(1)}" cy="${y(p.kg).toFixed(1)}" r="3"/>`).join('');
  const g = goal ? `<line class="goal" x1="${L}" x2="${W - R}" y1="${y(goal)}" y2="${y(goal)}"/><text x="${W - R}" y="${y(goal) - 4}" text-anchor="end">목표 ${goal}</text>` : '';
  const f = (d) => { const p = parseDateStr(d); return `${p.m}/${p.d}`; };
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="몸무게 추이 그래프">${grid}${g}<polyline class="line" points="${line}"/>${dots}
    <text x="${L}" y="${H - 6}">${f(pts[0].date)}</text><text x="${W - R}" y="${H - 6}" text-anchor="end">${f(pts[pts.length - 1].date)}</text></svg>`;
}

// ---------- 설정 ----------

function viewSettings() {
  const p = state.profile;
  const sc = state.schedule;
  const rm = state.reminders;
  const w = currentWeight();
  const thisMonth = parseDateStr(todayStr()).m;
  let html = `<div class="page-head"><h1>설정</h1></div>`;

  html += `<div class="card"><h2>내 정보</h2><form id="profile-form">
    <div class="grid2">
      <label class="field"><span>키 (cm)</span><input type="number" name="heightCm" value="${esc(p.heightCm)}" min="100" max="230" step="0.1" inputmode="decimal"></label>
      <label class="field"><span>몸무게 (kg)</span><input type="number" name="weightKg" value="${w ?? ''}" min="20" max="300" step="0.1" inputmode="decimal"></label>
      <label class="field"><span>나이</span><input type="number" name="age" value="${esc(p.age)}" min="14" max="100" inputmode="numeric"></label>
      <label class="field"><span>목표 체중 (kg)</span><input type="number" name="goalKg" value="${esc(p.goalKg)}" min="20" max="300" step="0.1" inputmode="decimal"></label>
    </div>
    <div class="field"><span class="small muted">성별 (기초대사량 계산용)</span>
      <div class="seg" style="margin-top:4px"><button type="button" data-action="sex" data-v="male" class="${p.sex === 'male' ? 'on' : ''}">남</button><button type="button" data-action="sex" data-v="female" class="${p.sex === 'female' ? 'on' : ''}">여</button></div></div>
    <label class="field"><span>활동량 (운동은 빼고 평소 생활 기준)</span><select name="activity">${ACTIVITY_LEVELS.map((a) => `<option value="${a.id}" ${p.activity === a.id ? 'selected' : ''}>${a.label}</option>`).join('')}</select></label>
    <label class="field"><span>감량 목표일 (비우면 완만하게)</span><input type="date" name="goalDate" value="${esc(p.goalDate)}" min="${todayStr()}"></label>
    <div class="field"><span class="small muted">강도</span>
      <div class="seg" style="margin-top:4px"><button type="button" data-action="plan-mode" data-v="date" class="${!['hard', 'priority'].includes(p.planMode) ? 'on' : ''}">목표일 맞춤</button><button type="button" data-action="plan-mode" data-v="hard" class="${p.planMode === 'hard' ? 'on' : ''}">빡세게</button><button type="button" data-action="plan-mode" data-v="priority" class="${p.planMode === 'priority' ? 'on' : ''}">목표일 우선</button></div>
      <p class="note" style="margin-top:0">목표일 맞춤: 목표일에 목표 체중이 되도록 식단과 운동을 역산해요. 빡세게: 안전 범위(주 1kg, 섭취 하한) 안에서 가장 빠르게, 단백질 많은 메뉴 위주로. 목표일 우선: 주 1kg 상한을 풀고 섭취 하한만 지켜요. 운동 최대치 + 매일 걷기(하루 최대 ${WALK_MAX_MIN}분)로 채워요. 근육 손실·담석 위험이 커질 수 있어요.</p></div>
    <label class="field"><span>체지방률 % (선택, 체성분계 값)</span><input type="number" name="bodyFatPct" value="${esc(p.bodyFatPct)}" min="${BODY_FAT_MIN}" max="${BODY_FAT_MAX}" step="0.1" inputmode="decimal" placeholder="비우면 Mifflin-St Jeor"></label>
    <p class="note" style="margin-top:0">기초대사량 공식: <strong>${esc(BMR_FORMULA_LABEL[calories()?.bmrFormula || 'mifflin'])}</strong>${calories() ? ` · ${fmt(calories().bmr)}kcal` : ''}. 체지방률을 넣으면 Katch-McArdle로 계산하고, 몸무게를 새로 기록하면 그 체중으로 다시 계산해요.</p>
    <label class="field"><span>물 목표 (ml, 비우면 체중으로 계산: 지금 ${fmt(waterGoalMl(w))}ml)</span><input type="number" name="waterGoalMl" value="${esc(p.waterGoalMl)}" min="500" max="6000" step="100" inputmode="numeric" placeholder="자동"></label>
    <button class="btn primary block">저장</button>
    <p class="note">정보는 이 기기(브라우저)에만 저장돼요. 몸무게를 바꾸면 오늘 날짜로 체중 기록이 남아요.</p></form></div>`;

  const ex = state.exercise;
  const opt = (vals, cur, f = (v) => v) => vals.map((v) => `<option value="${v}" ${cur === v ? 'selected' : ''}>${f(v)}</option>`).join('');
  html += `<div class="card"><h2>운동</h2><form id="exercise-form">
    <div class="field"><span class="small muted">운동할 수 있는 요일</span>
      <div class="chips" style="margin-top:4px">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<button type="button" class="chip ${ex.days.includes(d) ? 'on' : ''}" data-action="ex-day" data-d="${d}">${WEEKDAY_KO[d]}</button>`).join('')}</div></div>
    <div class="grid2">
      <label class="field"><span>주 최소 횟수</span><select name="sessionsMin">${opt([1, 2, 3, 4, 5, 6, 7], ex.sessionsMin, (v) => `${v}회`)}</select></label>
      <label class="field"><span>주 최대 횟수</span><select name="sessionsMax">${opt([1, 2, 3, 4, 5, 6, 7], ex.sessionsMax, (v) => `${v}회`)}</select></label>
      <label class="field"><span>한 번 최소</span><select name="minutesMin">${opt([20, 30, 40, 50, 60, 70, 80, 90, 100, 120], ex.minutesMin, (v) => `${v}분`)}</select></label>
      <label class="field"><span>한 번 최대</span><select name="minutesMax">${opt([20, 30, 40, 50, 60, 70, 80, 90, 100, 120], ex.minutesMax, (v) => `${v}분`)}</select></label>
    </div>
    <label class="field"><span>유산소 종류</span><select name="aerobic">${opt(AEROBIC_CHOICES, ex.aerobic, (v) => `${exLabel(v)} (MET ${EXERCISES[v].met})${isHighImpact(v) && calories()?.lowImpact ? ' · BMI 30 이상이면 빠르게 걷기로 계획' : ''}`)}</select></label>
    <label class="field"><span>근력 운동 종류</span><select name="strength">${opt(STRENGTH_CHOICES, ex.strength, (v) => `${exLabel(v)} (MET ${EXERCISES[v].met})`)}</select></label>
    <label class="check"><input type="checkbox" name="easy" ${ex.easy ? 'checked' : ''}><span class="grow">아프거나 힘들어요 (쉬운 운동으로 바꾸기)</span></label>
    <button class="btn primary block">운동 저장</button>
    <p class="note">필요한 만큼만 운동량을 늘려요: 가장 가벼운 조합(최소 횟수 × 최소 시간)부터 보고, 식단만으로 안전 범위를 넘을 때 횟수·시간을 늘려요. 통증이 있거나 질환이 있으면 운동 전에 의사와 상의하세요.</p></form></div>`;

  html += `<div class="card"><h2>하루 시간</h2><form id="schedule-form">
    <div class="grid2">
      <label class="field"><span>기상</span><input type="time" name="wake" value="${toInputTime(sc.wake)}"></label>
      <label class="field"><span>아침</span><input type="time" name="breakfast" value="${toInputTime(sc.breakfast)}"></label>
      <label class="field"><span>저녁</span><input type="time" name="dinner" value="${toInputTime(sc.dinner)}"></label>
      <label class="field"><span>취침 (00:00 = 자정)</span><input type="time" name="bed" value="${toInputTime(sc.bed)}"></label>
      <label class="field"><span>내일 계획 알림 (텔레그램)</span><input type="time" name="plan" value="${toInputTime(sc.plan)}"></label>
    </div>
    <div class="field"><span class="small muted">회사 가는 요일 (점심 추천이 회사 메뉴로 바뀌어요)</span>
      <div class="chips" style="margin-top:4px">${[1, 2, 3, 4, 5, 6, 0].map((d) => `<button type="button" class="chip ${sc.workdays.includes(d) ? 'on' : ''}" data-action="workday" data-d="${d}">${WEEKDAY_KO[d]}</button>`).join('')}</div></div>
    <div class="field"><span class="small muted">달별 점심 시간</span>
      <div class="month-grid" style="margin-top:6px">${sc.lunchByMonth.map((t, i) => `<label class="${i + 1 === thisMonth ? 'now' : ''}"><span>${i + 1}월${i + 1 === thisMonth ? ' (이번 달)' : ''}</span><input type="text" name="lunch${i}" value="${t}" inputmode="numeric" pattern="([01]?[0-9]|2[0-3]):[0-5][0-9]" maxlength="5" placeholder="12:00" aria-label="${i + 1}월 점심 시간"></label>`).join('')}</div>
      <button type="button" class="link-btn" data-action="lunch-reset">기본값으로 (홀수 달 11:30, 짝수 달 12:00)</button></div>
    <label class="field"><span>물 알림 시간 (쉼표로)</span><input type="text" name="water" value="${esc(sc.water.join(', '))}" placeholder="09:30, 11:00, 14:00"></label>
    <button class="btn primary block">시간 저장</button></form></div>`;

  const evs = reminderEvents();
  html += syncCard();
  html += `<div class="card"><h2>알림</h2>
    <p class="small">기본 알림은 <strong>텔레그램 봇</strong>으로 받아요. 발송기(Cloudflare Workers)는 저장소의 <code>worker/</code>에 있고, 설정 방법은 README에 있어요.</p>
    <button class="btn block" data-action="tg-config">텔레그램 발송기용 설정 복사</button>
    <p class="note">권장 칼로리·기초대사량·유지 칼로리·물 목표·시간·식단 설정·제외 음식을 JSON으로 복사해요. Workers의 <code>CONFIG</code> secret에 붙여 넣으세요. 봇 토큰과 chat ID는 여기에 들어가지 않아요.</p>
    <details style="margin-top:8px"><summary>예비 수단: 아이폰 캘린더(.ics)로 받기</summary>
    ${[['breakfast', '아침 식사'], ['lunch', '점심 식사 (달별 시간)'], ['dinner', '저녁 식사'], ['water', '물 마시기'], ['bed', '잘 준비']]
      .map(([k, l]) => `<label class="check"><input type="checkbox" data-rem="${k}" ${rm[k] ? 'checked' : ''}><span class="grow">${l}</span></label>`)
      .join('')}
    <label class="check"><input type="checkbox" data-rem="lunchWorkdaysOnly" ${rm.lunchWorkdaysOnly ? 'checked' : ''}><span class="grow">점심 알림은 회사 가는 요일에만</span></label>
    <div class="grid2" style="margin-top:8px">
      <label class="field"><span>알림 시점</span><select data-rem-num="alarmBefore">${[0, 5, 10, 15, 30].map((v) => `<option value="${v}" ${Number(rm.alarmBefore) === v ? 'selected' : ''}>${v ? `${v}분 전` : '정각'}</option>`).join('')}</select></label>
      <label class="field"><span>잘 준비 알림</span><select data-rem-num="bedWindDown">${[0, 15, 30, 60].map((v) => `<option value="${v}" ${Number(rm.bedWindDown) === v ? 'selected' : ''}>${v ? `취침 ${v}분 전` : '취침 시각'}</option>`).join('')}</select></label>
    </div>
    <p class="small muted">일정 ${evs.length}개: ${evs.slice(0, 4).map((e) => `${esc(e.summary)} ${e.time}`).join(', ')}${evs.length > 4 ? ' …' : ''}</p>
    <div class="btn-row"><button class="btn primary" data-action="ics-open">캘린더에 추가</button><button class="btn" data-action="ics-save">파일로 저장</button></div>
    <p class="note">아이폰 Safari에서 ‘캘린더에 추가’를 누르면 ‘모두 추가’ 화면이 떠요. 같은 알림은 고정된 ID라 다시 추가해도 대부분 기존 일정이 바뀌지만, iOS 버전에 따라 중복될 수 있어요. 중복되면 캘린더 앱에서 지우고 다시 추가해 주세요. 점심은 달마다 다른 시간으로 12개의 반복 일정이 만들어져요.</p>
    </details></div>`;

  html += `<div class="card"><h2>백업</h2>
    <div class="btn-row"><button class="btn" data-action="export">백업 내보내기</button><button class="btn" data-action="import">백업 가져오기</button></div>
    <input type="file" id="import-file" accept="application/json,.json" hidden>
    <p class="note">기록은 이 기기에만 있어요. 가끔 백업 파일을 저장해 두세요. 가져오면 지금 기록을 덮어써요.</p>
    <button class="btn danger block" style="margin-top:8px" data-action="reset">모든 기록 지우기</button></div>`;

  html += `<div class="card"><h2>출처와 앱 정보</h2>
    <p class="small">음식 칼로리: ${FOODS_META ? `${esc(FOODS_META.name)} (데이터 기준일 ${esc(FOODS_META.baseDate)}, ${fmt(FOODS_META.count)}개 음식)` : '불러오는 중'}</p>
    <p class="small">추천 식단 재료: 식약처 가공식품·원재료성식품·음식 표준데이터 ${MENU_DATA ? `(재료 ${Object.keys(MENU_DATA.foods).length}가지, 조합 ${fmt(MENU_DATA.menus.length)}개)` : ''}</p>
    <button class="btn block" data-action="sources">출처·계산 방법 보기</button>
    <p class="note">버전 ${APP_VERSION} <button class="link-btn" data-action="check-update">업데이트 확인</button></p></div>`;
  return html;
}

function reminderEvents() {
  const c = calories();
  const t = todayStr();
  const ctx = { today: t, budgets: null, waterGoalMl: waterGoal() };
  // 오늘 계획의 끼니 예산 (평일 아침 고정·평일 점심 목표 반영)
  if (c && MENU_DATA) ctx.budgets = planDay(t, planOpts(t)).budgets;
  return buildReminderEvents(state.schedule, state.reminders, ctx);
}

// ---------- 시트·토스트 ----------

let sheetHandler = null;

function sheet(html) {
  const root = document.getElementById('sheet-root');
  root.innerHTML = `<div class="sheet-backdrop" data-action="sheet-backdrop"><div class="sheet" role="dialog" aria-modal="true">${html}</div></div>`;
  document.body.style.overflow = 'hidden';
}

function closeSheet() {
  document.getElementById('sheet-root').innerHTML = '';
  document.body.style.overflow = '';
  sheetHandler = null;
}

let toastTimer;
function toast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2200);
}

function openAsk() {
  const t = todayStr();
  const c = calories();
  const plan = MENUS.length ? planDay(t, planOpts(t)) : null;
  const make = (q) => buildAskText({ question: q, date: t, target: c ? c.target : null, eaten: entriesFor(t), plan, dislikes: state.dislikes });
  sheet(`<h2>Claude에게 물어보기 <button class="icon-btn" data-action="sheet-close" aria-label="닫기">×</button></h2>
    <label class="field"><span>질문</span><textarea id="ask-q" placeholder="예: 저녁에 회식이 있는데 점심은 어떻게 먹을까요?"></textarea></label>
    <div class="small muted">아래 글이 그대로 복사돼요 (신원 정보·키·몸무게 없음)</div>
    <pre id="ask-preview">${esc(make(''))}</pre>
    <button class="btn primary block" data-s="copy">복사하기</button>
    <p class="note">복사한 뒤 Claude 앱을 열어 붙여 넣으세요. 앱이 직접 어디로 보내지는 않아요.</p>`);
  const q = document.getElementById('ask-q');
  q.addEventListener('input', () => (document.getElementById('ask-preview').textContent = make(q.value)));
  sheetHandler = async (btn) => {
    if (btn.dataset.s !== 'copy') return;
    const ok = await copyText(make(q.value));
    toast(ok ? '복사했어요. Claude 앱에 붙여 넣으세요.' : '복사하지 못했어요. 글을 길게 눌러 복사해 주세요.');
  };
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    ta.setSelectionRange(0, text.length);
    let ok = false;
    try {
      ok = document.execCommand('copy');
    } catch {}
    ta.remove();
    return ok;
  }
}

function openSources() {
  sheet(`<h2>출처와 계산 방법 <button class="icon-btn" data-action="sheet-close" aria-label="닫기">×</button></h2>
    ${FOODS_META ? `<div class="info-box small"><strong>음식 데이터</strong><br>${esc(FOODS_META.name)}<br>데이터 기준일 ${esc(FOODS_META.baseDate)} · ${esc(FOODS_META.license)}<br>앱에 넣은 날 ${esc(FOODS_META.generatedAt)} · 업체(프랜차이즈) 제품은 빼고 일반 음식 ${fmt(FOODS_META.count)}개<br>영양성분은 100g(또는 100ml)당 값이고, 1인분은 데이터의 ‘식품중량’이에요.</div>` : ''}
    ${REFERENCES.map((r) => `<div style="margin:12px 0"><a href="${esc(r.url)}" target="_blank" rel="noopener"><strong>${esc(r.title)}</strong></a><ul class="small" style="padding-left:18px;margin:4px 0">${r.used.map((u) => `<li>${esc(u)}</li>`).join('')}</ul></div>`).join('')}
    <div class="warn-box small"><strong>자료가 아니라 앱이 정한 값</strong><ul style="padding-left:18px;margin:4px 0">${APP_CHOICES.map((u) => `<li>${esc(u)}</li>`).join('')}</ul></div>
    <p class="note">이 앱은 의료 조언을 대신하지 않아요. 질환이 있거나 임신·수유 중이면 전문가와 상의해 주세요.</p>`);
}

// ---------- 파일 내려받기 ----------

function downloadFile(name, text, type) {
  const blob = new Blob([text], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function icsText() {
  return buildCalendar(reminderEvents(), { now: new Date(), alarmBefore: state.reminders.alarmBefore });
}

// ---------- 이벤트 ----------

document.addEventListener('click', async (ev) => {
  const sheetBtn = ev.target.closest('.sheet [data-s]');
  if (sheetBtn && sheetHandler) {
    ev.preventDefault();
    return sheetHandler(sheetBtn);
  }
  const el = ev.target.closest('[data-action]');
  if (!el) return;
  const a = el.dataset.action;
  if (a === 'sheet-backdrop' && ev.target !== el) return;
  const t = todayStr();

  switch (a) {
    case 'tab':
      ui.tab = el.dataset.tab;
      window.scrollTo(0, 0);
      return render();
    case 'sheet-close':
    case 'sheet-backdrop':
      return closeSheet();
    case 'water': {
      const ml = Math.max(0, (state.water[t] || 0) + Number(el.dataset.ml));
      if (ml) state.water[t] = ml;
      else delete state.water[t];
      save();
      return render();
    }
    case 'log-date':
    case 'plan-date': {
      const key = a === 'log-date' ? 'logDate' : 'planDate';
      ui[key] = el.dataset.delta === 'today' ? t : addDays(ui[key], Number(el.dataset.delta));
      return render();
    }
    case 'add-meal':
      ui.addMeal = el.dataset.meal;
      return render();
    case 'food-cat':
      ui.cat = el.dataset.cat;
      return render();
    case 'food-pick': {
      const f = FOODS_BY_ID.get(el.dataset.id);
      return f && openFoodSheet(f);
    }
    case 'custom-add': {
      const f = state.customFoods.find((x) => x.id === el.dataset.id);
      if (!f) return;
      (state.foodLog[ui.logDate] = state.foodLog[ui.logDate] || []).push(entryCustom({ id: uid(), meal: ui.addMeal, name: f.name, kcal: f.kcal }));
      save();
      render();
      return toast(`${f.name} 추가`);
    }
    case 'entry-del': {
      state.foodLog[ui.logDate] = entriesFor(ui.logDate).filter((e) => e.id !== el.dataset.id);
      if (!state.foodLog[ui.logDate].length) delete state.foodLog[ui.logDate];
      save();
      return render();
    }
    case 'entry-edit': {
      const e = entriesFor(ui.logDate).find((x) => x.id === el.dataset.id);
      if (!e) return;
      if (e.per100) {
        const f = FOODS_BY_ID.get(e.foodId) || { id: e.foodId, name: e.name, unit: e.unit, serving: e.serving, kcal: e.per100.kcal, p: e.per100.p, f: e.per100.f, c: e.per100.c };
        return openFoodSheet(f, { entry: e });
      }
      return openCustomQtySheet(e);
    }
    case 'plan-view':
      ui.planView = el.dataset.v;
      return render();
    case 'open-day':
      ui.planDate = el.dataset.date;
      ui.planView = 'day';
      return render();
    case 'swap-meal': {
      const d = el.dataset.date || ui.planDate;
      state.pinned[d] = swapMeal(d, planOpts(d), el.dataset.meal);
      save();
      return render();
    }
    case 'swap-day': {
      const d = el.dataset.date || ui.planDate;
      state.pinned[d] = swapDay(d, planOpts(d));
      save();
      render();
      return toast('다른 조합으로 바꿨어요');
    }
    case 'reset-day':
      delete state.pinned[el.dataset.date || ui.planDate];
      save();
      return render();
    case 'eat-menu':
      return eatMenu(el.dataset.meal, el.dataset.id, el.dataset.date || ui.planDate);
    case 'dislike-del':
      state.dislikes.splice(Number(el.dataset.i), 1);
      save();
      return render();
    case 'menu-del':
      state.customMenus = state.customMenus.filter((m) => m.id !== el.dataset.id);
      save();
      return render();
    case 'weight-del':
      state.weights = state.weights.filter((w) => w.date !== el.dataset.date);
      save();
      return render();
    case 'sex':
      // 폼을 다시 그리지 않는다 (입력 중인 값이 지워지지 않게)
      state.profile.sex = el.dataset.v;
      el.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === el));
      return save();
    case 'plan-mode':
      state.profile.planMode = ['hard', 'priority'].includes(el.dataset.v) ? el.dataset.v : 'date';
      el.parentElement.querySelectorAll('button').forEach((b) => b.classList.toggle('on', b === el));
      return save();
    case 'ex-day': {
      const d = Number(el.dataset.d);
      const s2 = new Set(state.exercise.days);
      s2.has(d) ? s2.delete(d) : s2.add(d);
      state.exercise.days = [...s2].sort();
      el.classList.toggle('on', s2.has(d));
      return save();
    }
    case 'cal-view':
      ui.calView = el.dataset.v;
      return render();
    case 'ex-done': {
      const c = calories();
      const kg = currentWeight();
      const list = (state.exerciseLog[todayStr()] = state.exerciseLog[todayStr()] || []);
      for (const x of c.todayExercise) list.push({ id: uid(), ex: x.id, minutes: x.minutes, ...exerciseKcal(x.id, x.minutes, kg) });
      save();
      render();
      return toast('오늘 운동을 기록했어요');
    }
    case 'ex-del': {
      const list = state.exerciseLog[todayStr()] || [];
      list.splice(Number(el.dataset.i), 1);
      if (!list.length) delete state.exerciseLog[todayStr()];
      save();
      return render();
    }
    case 'workday': {
      const d = Number(el.dataset.d);
      const s = new Set(state.schedule.workdays);
      s.has(d) ? s.delete(d) : s.add(d);
      state.schedule.workdays = [...s].sort();
      el.classList.toggle('on', s.has(d));
      return save();
    }
    case 'lunch-reset':
      state.schedule.lunchByMonth = defaultLunchTimes();
      save();
      render();
      return toast('점심 시간을 기본값으로 바꿨어요');
    case 'ask-open':
      return openAsk();
    case 'sources':
      return openSources();
    case 'sync-now': {
      const r = await syncer.sendNow();
      return toast(r.ok ? '보냈어요' : r.error || '보내지 못했어요');
    }
    case 'sync-off':
      if (!confirm('자동 동기화 연결을 끊을까요? 발송기는 마지막으로 받은 설정을 계속 써요.')) return;
      syncer.cancel();
      syncInfo = { code: '', lastAt: 0, lastError: '' };
      saveSync(localStorage, syncInfo);
      render();
      return toast('연결을 끊었어요');
    case 'tg-config': {
      const okc = await copyText(JSON.stringify(telegramConfig(state, { calories: calories(), waterGoal: waterGoal() }), null, 2));
      return toast(okc ? '발송기 설정을 복사했어요' : '복사하지 못했어요');
    }
    case 'ics-open': {
      // Safari는 text/calendar 데이터를 열면 캘린더 추가 화면을 보여준다
      const a2 = document.createElement('a');
      a2.href = 'data:text/calendar;charset=utf-8,' + encodeURIComponent(icsText());
      document.body.appendChild(a2);
      a2.click();
      a2.remove();
      return;
    }
    case 'ics-save':
      return downloadFile('diet-reminders.ics', icsText(), 'text/calendar;charset=utf-8');
    case 'export':
      return downloadFile(`diet-backup-${t}.json`, exportJSON(state), 'application/json');
    case 'import':
      return document.getElementById('import-file').click();
    case 'reset':
      if (confirm('모든 기록과 설정을 지울까요? 되돌릴 수 없어요.')) {
        state = defaultState();
        save();
        render();
        toast('모두 지웠어요');
      }
      return;
    case 'check-update':
      return checkUpdate(true);
  }
});

document.addEventListener('change', (ev) => {
  const el = ev.target;
  if (el.id === 'import-file' && el.files?.[0]) {
    el.files[0].text().then((text) => {
      try {
        const next = importJSON(text);
        if (!confirm('백업으로 지금 기록을 덮어쓸까요?')) return;
        state = next;
        save();
        render();
        toast('백업을 가져왔어요');
      } catch (e) {
        toast(e.message);
      }
    });
    el.value = '';
    return;
  }
  if (el.dataset.rem) {
    state.reminders[el.dataset.rem] = el.checked;
    save();
    return render();
  }
  if (el.dataset.remNum) {
    state.reminders[el.dataset.remNum] = Number(el.value);
    save();
    return render();
  }
});

document.addEventListener('input', (ev) => {
  if (ev.target.id === 'food-q') {
    ui.query = ev.target.value;
    renderFoodResults();
  }
});

document.addEventListener('submit', async (ev) => {
  const f = ev.target;
  ev.preventDefault();
  const fd = new FormData(f);
  const t = todayStr();
  if (f.id === 'profile-form') {
    const prevGoal = [String(state.profile.goalKg), state.profile.goalDate];
    for (const k of ['heightCm', 'age', 'goalKg', 'waterGoalMl', 'bodyFatPct']) state.profile[k] = fd.get(k) === '' ? '' : Number(fd.get(k));
    state.profile.activity = fd.get('activity');
    const kg = Number(fd.get('weightKg'));
    if (kg > 0 && kg !== currentWeight()) upsertWeight(t, kg);
    const goalDate = String(fd.get('goalDate') || '');
    // 목표 체중이나 목표일을 바꾸면 지금 체중을 시작점으로 (진행률·빠름/느림 비교용)
    if (goalDate !== prevGoal[1] || String(state.profile.goalKg) !== prevGoal[0] || !state.profile.goalStartDate) {
      state.profile.goalStartKg = currentWeight() ?? '';
      state.profile.goalStartDate = t;
    }
    state.profile.goalDate = goalDate;
    save();
    render();
    const c = calories();
    return toast(c ? `저장했어요 · 권장 ${fmt(c.target)}kcal` : '저장했어요. 빈 칸을 채우면 권장 칼로리가 나와요');
  }
  if (f.id === 'exercise-form') {
    state.exercise = normalizeExercise({
      days: state.exercise.days,
      sessionsMin: Number(fd.get('sessionsMin')), sessionsMax: Number(fd.get('sessionsMax')),
      minutesMin: Number(fd.get('minutesMin')), minutesMax: Number(fd.get('minutesMax')),
      aerobic: fd.get('aerobic'), strength: fd.get('strength'), easy: fd.get('easy') === 'on',
    });
    save();
    render();
    const c = calories();
    return toast(c ? `저장했어요 · 주 ${c.exercise.sessions}회 × ${c.exercise.minutes}분, 권장 ${fmt(c.target)}kcal` : '저장했어요');
  }
  if (f.id === 'ex-log-form') {
    const id = String(fd.get('ex'));
    const minutes = Number(fd.get('minutes'));
    if (!EXERCISES[id] || !(minutes > 0)) return;
    (state.exerciseLog[t] = state.exerciseLog[t] || []).push({ id: uid(), ex: id, minutes, ...exerciseKcal(id, minutes, currentWeight()) });
    save();
    render();
    return toast(`${exLabel(id)} ${minutes}분 기록`);
  }
  if (f.id === 'weight-form') {
    upsertWeight(fd.get('date') || t, Number(fd.get('kg')));
    save();
    render();
    const c = calories();
    return toast(c ? `기록했어요 · 권장 ${fmt(c.target)}kcal로 다시 계산` : '기록했어요');
  }
  if (f.id === 'sync-form') {
    const code = String(fd.get('code') || '').trim();
    if (!parseCode(code)) return toast('연결 코드 형식이 아니에요 (https://주소/sync#토큰, 토큰 32자 이상)');
    syncInfo = { code, lastAt: 0, lastError: '' };
    saveSync(localStorage, syncInfo);
    render();
    const r = await syncer.sendNow();
    return toast(r.ok ? '연결했어요 · 보냈어요' : `연결은 저장했어요 · ${r.error || '보내지 못했어요'}`);
  }
  if (f.id === 'meal-prefs-form') {
    const ov = {};
    for (const k of EDITABLE_FOODS) ov[k] = { kcal: String(fd.get(`ov-${k}-kcal`) || ''), p: String(fd.get(`ov-${k}-p`) || '') };
    const lunch = Math.round(Number(fd.get('lunchKcal')));
    state.mealPrefs = {
      ...normalizePrefs({ lunchKcal: lunch, weekdayBreakfast: String(fd.get('weekdayBreakfast') ?? WEEKDAY_BREAKFAST_ID) }),
      foodOverrides: normalizeOverrides(ov),
    };
    save();
    render();
    return toast(state.mealPrefs.lunchKcal === lunch ? '식단 설정을 저장했어요' : `점심 목표는 200~1,500kcal로 넣어 주세요 (지금 ${fmt(state.mealPrefs.lunchKcal)}kcal)`);
  }
  if (f.id === 'schedule-form') {
    const sc = state.schedule;
    for (const k of ['wake', 'breakfast', 'dinner', 'plan']) if (isValidTime(fd.get(k)) && fd.get(k) !== '24:00') sc[k] = fd.get(k);
    const bed = fd.get('bed');
    if (isValidTime(bed)) sc.bed = bed === '00:00' ? '24:00' : bed;
    const bad = [];
    sc.lunchByMonth = sc.lunchByMonth.map((old, i) => {
      const v = String(fd.get(`lunch${i}`) || '').trim();
      if (isValidTime(v) && v !== '24:00') return v.padStart(5, '0');
      bad.push(`${i + 1}월`);
      return old;
    });
    const water = String(fd.get('water') || '').split(/[,\s]+/).filter(isValidTime);
    sc.water = [...new Set(water.map((w) => w.padStart(5, '0')))].sort();
    save();
    render();
    return toast(bad.length ? `저장했어요. ${bad.join(', ')} 점심 시간은 HH:MM 형식이 아니라 그대로 뒀어요` : '시간을 저장했어요');
  }
  if (f.id === 'custom-food') {
    const name = String(fd.get('name') || '').trim();
    const kcal = Number(fd.get('kcal'));
    if (!name || !(kcal >= 0)) return;
    (state.foodLog[ui.logDate] = state.foodLog[ui.logDate] || []).push(entryCustom({ id: uid(), meal: ui.addMeal, name, kcal, qty: Number(fd.get('qty')) || 1 }));
    if (fd.get('keep') && !state.customFoods.some((x) => x.name === name)) state.customFoods.unshift({ id: uid(), name, kcal });
    save();
    render();
    return toast(`${name} 추가`);
  }
  if (f.id === 'dislike-form') {
    const w = String(fd.get('w') || '').trim();
    for (const part of w.split(/[,，]/).map((x) => x.trim()).filter(Boolean)) if (!state.dislikes.includes(part)) state.dislikes.push(part);
    save();
    return render();
  }
  if (f.id === 'menu-form') {
    const name = String(fd.get('name') || '').trim();
    const kcal = Number(fd.get('kcal'));
    if (!name || !(kcal > 0)) return;
    state.customMenus.push({
      id: `u:${uid()}`, meal: fd.get('meal'), ctx: fd.get('ctx') || 'any', name, kcal, custom: true, tip: '',
      items: String(fd.get('items') || '').split(',').map((x) => x.trim()).filter(Boolean),
    });
    save();
    render();
    return toast('메뉴를 추가했어요. 날짜별 추천에 섞여 나와요');
  }
});

function upsertWeight(date, kg) {
  if (!(kg > 0)) return;
  state.weights = state.weights.filter((w) => w.date !== date).concat({ date, kg: Math.round(kg * 10) / 10 }).sort((a, b) => (a.date < b.date ? -1 : 1));
}

function eatMenu(meal, id, d = ui.planDate) {
  const planned = MENUS.length ? planDay(d, planOpts(d)).meals[meal] : null;
  const m = planned && planned.id === id ? planned : allMenus().find((x) => x.id === id);
  if (!m) return;
  const list = (state.foodLog[d] = state.foodLog[d] || []);
  if (m.custom) list.push(entryCustom({ id: uid(), meal, name: m.name, kcal: m.kcal }));
  else {
    // 간단식 재료 하나씩 (식약처 값 그대로, 설정에서 고친 값이면 그 값)
    for (const it of m.items || []) {
      if (typeof it === 'object') list.push(entryCustom({ id: uid(), meal, name: `${it.food} ${it.label}`, kcal: it.kcal, p: it.p }));
    }
  }
  save();
  toast(`${formatKo(d)} ${MEAL_LABEL[meal]}에 기록했어요`);
}

// ---------- 서비스 워커·업데이트 ----------

let swReg = null;

function showUpdateBanner(worker) {
  const b = document.getElementById('update-banner');
  b.hidden = false;
  document.getElementById('update-apply').onclick = () => worker.postMessage({ type: 'SKIP_WAITING' });
}

async function checkUpdate(manual = false) {
  if (!swReg) return manual && toast('오프라인 기능을 쓸 수 없는 환경이에요');
  try {
    await swReg.update();
    if (manual && !swReg.waiting && !swReg.installing) toast(`최신 버전이에요 (${APP_VERSION})`);
  } catch {
    if (manual) toast('업데이트를 확인하지 못했어요');
  }
}

async function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  let reloading = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (reloading) return;
    reloading = true;
    location.reload();
  });
  try {
    swReg = await navigator.serviceWorker.register('sw.js');
  } catch {
    return;
  }
  // 앱을 막 연 상태에서 기다리는 새 버전이 있으면 바로 적용
  if (swReg.waiting && navigator.serviceWorker.controller) swReg.waiting.postMessage({ type: 'SKIP_WAITING' });
  swReg.addEventListener('updatefound', () => {
    const w = swReg.installing;
    w?.addEventListener('statechange', () => {
      if (w.state === 'installed' && navigator.serviceWorker.controller) showUpdateBanner(w);
    });
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkUpdate();
  });
}

// ---------- 시작 ----------

render();
loadData().then(() => {
  render();
  if (syncInfo.code) syncer.sendNow(); // 앱을 열 때 한 번
});
window.addEventListener('online', () => syncer.schedule());
registerSW();
