// 하루·일주일 식단 추천 (AI 없이, 앱에 넣어 둔 간단식 조합 안에서 고른다)
// 조합(data/menus.json)은 편의점·마트에서 바로 사거나 5분 안에 준비되는 재료(닭가슴살, 두유, 샐러드팩,
// 샌드위치, 즉석밥, 고구마, 바나나 등)로만 만들었고, 칼로리는 식약처 표준데이터 값의 합이다.
// worker/src/diet_plan.py가 같은 계산을 한다 (tests/python/test_parity.py가 비교).
//
// 추천 방식
// 1. 후보: 끼니가 맞고, 먹지 않는 음식이 이름·재료에 없는 조합. 점심은 회사 가는 날(평일)이면 '회사 점심'
//    (샐러드팩 또는 샌드위치 + 닭가슴살·두유·견과·단백질바), 아니면 '집 점심' 조합만.
// 2. 끼니 예산
//    - 아침: 평일에 '평일 아침 고정'(기본 두유 + 요프로 블루베리)이 켜져 있으면 그 조합 그대로.
//      아니면 하루 권장의 25%.
//    - 점심: 평일은 설정의 '평일 점심 목표'(기본 500kcal), 주말은 하루 권장의 30%.
//    - 저녁: 권장에서 아침·점심을 뺀 나머지의 70% (한 끼가 너무 커지지 않게 최대 900kcal).
//    - 간식: 마지막에 남은 칼로리 (60kcal 이상 남을 때만).
//    예산의 ±7.5% 안에 드는 조합만 후보로 남기고, 하나도 없으면 예산에 가장 가까운 조합을 쓴다.
//    (양을 배수로 늘리지 않는다. 포장 단위 그대로 먹을 수 있게 조합 자체를 많이 만들어 두었다.)
// 3. 날짜 돌리기: 후보를 id 순으로 정렬하고 (날짜 번호 + 끼니별 오프셋) 번째를 고른다.
//    id는 재료 이름을 섞은 순서라 다음 날에는 재료가 다른 조합이 나온다.
//    연이은 날이 거의 같지 않게: 날짜 번호가 홀수인 날은 앞뒤 날(짝수 날, 규칙을 적용하지 않은 추천)과
//    재료가 하나만 다르거나 같은 조합을 건너뛰고 다음 후보를 쓴다. 짝수 날은 그대로라 서로 물고 늘어지지 않는다.
//    같은 날 앞 끼니에 나온 재료가 없는 조합을 먼저 고른다 (없으면 겹쳐도 쓴다).
// 4. 빡세게(protein) 모드: 열량의 20% 이상이 단백질인 조합(p×20 ≥ kcal)이 2개 이상이면 그것만 쓴다.
// 5. '다른 메뉴' / '다른 식단'으로 고른 조합은 날짜별로 고정(pinned)된다.

import { dayNumber, weekday, addDays } from './date.js';

const SALT = { breakfast: 0, lunch: 3, dinner: 7, snack: 11 };
export const MAIN_MEALS = ['breakfast', 'lunch', 'dinner'];
export const SNACK_MIN_LEFT = 60;
export const DEFAULT_LUNCH_KCAL = 500;
export const WEEKDAY_BREAKFAST_ID = 'bw01';
export const BREAKFAST_SHARE = 0.25;
export const WEEKEND_LUNCH_SHARE = 0.3;
export const DINNER_SHARE = 0.7;
export const DINNER_MAX = 900;

const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const round10 = (x) => Math.floor(x / 10 + 0.5) * 10;

export function normalizeKeyword(s) {
  return String(s || '').trim().replace(/\s+/g, '');
}

/** 식단 설정: 평일 점심 목표 kcal, 평일 아침 고정 조합 id('' = 날마다 바꾸기) */
export function normalizePrefs(raw) {
  const o = raw && typeof raw === 'object' ? raw : {};
  const lunch = o.lunchKcal;
  return {
    lunchKcal: Number.isInteger(lunch) && lunch >= 200 && lunch <= 1500 ? lunch : DEFAULT_LUNCH_KCAL,
    weekdayBreakfast: o.weekdayBreakfast === '' ? '' : typeof o.weekdayBreakfast === 'string' && /^[A-Za-z0-9_:-]{1,40}$/.test(o.weekdayBreakfast) ? o.weekdayBreakfast : WEEKDAY_BREAKFAST_ID,
  };
}

// 메뉴 이름이나 재료에 싫어하는 음식이 들어가면 제외
const SYNONYMS = [['계란', '달걀'], ['소고기', '쇠고기'], ['돼지고기', '제육']];

export function expandDislikes(dislikes = []) {
  const out = new Set();
  for (const d of dislikes.map(normalizeKeyword).filter(Boolean)) {
    out.add(d);
    for (const group of SYNONYMS) if (group.includes(d)) group.forEach((g) => out.add(g));
  }
  return [...out];
}

export function isExcluded(menu, dislikes = []) {
  const words = expandDislikes(dislikes);
  if (!words.length) return false;
  const items = (menu.items || []).map((it) => (typeof it === 'string' ? it : `${it.food || ''}|${it.label || ''}|${(it.tags || []).join('|')}`));
  const hay = [menu.name, ...items].map(normalizeKeyword).join('|');
  return words.some((w) => hay.includes(w));
}

export function isWorkday(date, workdays = [1, 2, 3, 4, 5]) {
  return workdays.includes(weekday(date));
}

function ctxMatches(menu, ctx) {
  if (menu.meal !== 'lunch') return true;
  return menu.ctx === 'any' || menu.ctx === ctx;
}

/** 한 끼의 후보 전체 (끼니·회사/집·싫어하는 음식으로 거른 뒤 id 순) */
export function allCandidates({ menus, meal, dislikes = [], ctx = 'home', protein = false }) {
  const all = menus.filter((m) => m.meal === meal && ctxMatches(m, ctx) && !isExcluded(m, dislikes)).sort(byId);
  if (!protein) return all;
  const rich = all.filter(isProteinRich);
  return rich.length >= 2 ? rich : all;
}

/** 열량의 20% 이상이 단백질 (단백질 1g = 4kcal) */
export function isProteinRich(m) {
  return m.p != null && m.p * 20 >= m.kcal;
}

// 예산의 ±7.5% 안 (하루 합계를 ±10% 안에 두려고 끼니는 더 좁게). 정수 비교만 써서 JS·Python 결과를 맞춘다.
export const fits = (m, budget) => !(budget > 0) || 40 * Math.abs(m.kcal - budget) <= 3 * budget;
const gap = (m, budget) => Math.abs(m.kcal - budget);

/** 예산에 맞는 후보 (화면 표시·테스트용) */
export function candidates(params) {
  const all = allCandidates(params);
  const { budget } = params;
  if (!all.length || !(budget > 0)) return all;
  const fit = all.filter((m) => fits(m, budget));
  if (fit.length) return fit;
  return [[...all].sort((a, b) => gap(a, budget) - gap(b, budget) || byId(a, b))[0]];
}

function rotationStart(date, meal, n, offset = 0) {
  return (((dayNumber(date) + (SALT[meal] || 0) + offset) % n) + n) % n;
}

const keySet = (m) => new Set((m.items || []).map((it) => (typeof it === 'string' ? it : it.key)));
/** 두 조합이 거의 같은지: 재료가 같거나 하나만 다르면 true */
export function similarMenu(a, b) {
  if (!a || !b) return false;
  if (a.id === b.id) return true;
  const A = keySet(a), B = keySet(b);
  if (!A.size || !B.size) return false;
  let same = 0;
  for (const k of A) if (B.has(k)) same++;
  return same >= Math.max(A.size, B.size) - 1;
}

// 같은 날 앞 끼니 재료 (평일 고정 아침은 사용자가 정한 구성이라 빼고 본다: 점심 두유도 쓸 수 있게)
// 같은 날 비교는 품목 이름(장보기 이름)으로: 고구마 100g과 150g도 같은 재료
// 닭가슴살은 하루 여러 끼 먹는 기본 단백질이라 같은 날 겹쳐도 된다
export const DAY_REPEAT_OK = ['chicken', 'chicken2'];
const buySet = (m) => new Set((m.items || []).filter((it) => typeof it === 'string' || !DAY_REPEAT_OK.includes(it.key)).map((it) => (typeof it === 'string' ? it : it.buy?.[0] || it.key)));
const usedKeys = (meals, skip) => new Set(Object.values(meals).filter((m) => m && m !== skip).flatMap((m) => [...buySet(m)]));

export function pickMenu(params) {
  const pool = candidates(params);
  if (!pool.length) return null;
  const start = rotationStart(params.date, params.meal, pool.length, params.offset || 0);
  const avoid = params.avoid || [];
  const used = params.used || new Set();
  const okNear = (m) => !avoid.some((a) => similarMenu(m, a));
  const okDay = (m) => ![...buySet(m)].some((k) => used.has(k));
  // 1순위: 앞뒤 날과 다르고 같은 날 앞 끼니와 재료가 겹치지 않는 것, 2순위: 앞뒤 날과만 다른 것
  // 걸러 낸 목록 안에서 날짜로 돌린다 (앞에서부터 찾으면 같은 조합으로 몰린다)
  for (const ok of [(m) => okNear(m) && okDay(m), okNear]) {
    if (!avoid.length && ok === okNear) break;
    const sub = pool.filter(ok);
    if (sub.length) return sub[rotationStart(params.date, params.meal, sub.length, params.offset || 0)];
  }
  return pool[start];
}

/** 지금 메뉴(currentId) 다음으로 예산에 맞는 후보. 후보가 하나뿐이면 그대로. */
export function nextMenu(params, currentId) {
  const pool = candidates(params);
  if (!pool.length) return null;
  const i = pool.findIndex((m) => m.id === currentId);
  if (i < 0) return pool[rotationStart(params.date, params.meal, pool.length, 1)];
  return pool[(i + 1) % pool.length];
}

/**
 * 하루 식단.
 * opts: { menus, target, dislikes, workdays, pinned, protein, prefs }
 *   pinned: { [meal]: menuId } (사용자가 고른 메뉴), prefs: normalizePrefs 참고
 * 반환: { date, company, meals, budgets, params, total, target, left, fixedBreakfast }
 */
export function planDay(date, opts) {
  if (dayNumber(date) % 2 === 0) return planCore(date, opts, null);
  // 홀수 날: 앞뒤 짝수 날의 기본 추천과 거의 같은 조합은 피한다
  const near = [addDays(date, -1), addDays(date, 1)].map((d) => planCore(d, { ...opts, pinned: {} }, null));
  const avoid = {};
  for (const meal of [...MAIN_MEALS, 'snack']) avoid[meal] = near.map((p) => p.meals[meal]).filter(Boolean);
  return planCore(date, opts, avoid);
}

function planCore(date, { menus, target = 0, dislikes = [], workdays = [1, 2, 3, 4, 5], pinned = {}, protein = false, prefs = {} }, avoid) {
  const pf = normalizePrefs(prefs);
  const company = isWorkday(date, workdays);
  const meals = {};
  const budgets = {};
  const params = {};
  let total = 0;

  const find = (meal, id) => {
    const m = id && menus.find((x) => x.id === id && x.meal === meal);
    return m && !isExcluded(m, dislikes) ? m : null;
  };
  const fixed = company && pf.weekdayBreakfast ? find('breakfast', pf.weekdayBreakfast) : null;

  for (const meal of MAIN_MEALS) {
    let budget = 0;
    if (meal === 'breakfast') budget = fixed ? fixed.kcal : target > 0 ? round10(target * BREAKFAST_SHARE) : 0;
    else if (meal === 'lunch') budget = company ? pf.lunchKcal : target > 0 ? round10(target * WEEKEND_LUNCH_SHARE) : 0;
    else budget = target > 0 ? Math.min(DINNER_MAX, Math.max(0, round10((target - total) * DINNER_SHARE))) : 0;
    budgets[meal] = budget;
    params[meal] = { menus, meal, date, budget, dislikes, protein, ctx: meal === 'lunch' ? (company ? 'company' : 'home') : 'any', avoid: avoid?.[meal], used: usedKeys(meals, fixed) };
    const m = find(meal, pinned[meal]) || (meal === 'breakfast' && fixed) || pickMenu(params[meal]);
    meals[meal] = m || null;
    if (m) total += m.kcal;
  }

  const left = target > 0 ? target - total : 0;
  budgets.snack = Math.max(0, left);
  // 남은 칼로리를 7.5% 넘게 넘는 간식은 후보에서 뺀다
  params.snack = { menus: menus.filter((m) => m.meal === 'snack' && 40 * m.kcal <= 43 * left), meal: 'snack', date, budget: Math.max(0, left), dislikes, protein, avoid: avoid?.snack, used: usedKeys(meals, fixed) };
  const snack = find('snack', pinned.snack) || (left >= SNACK_MIN_LEFT ? pickMenu(params.snack) : null);
  meals.snack = snack || null;
  if (snack) total += snack.kcal;

  // left: 추천 식단을 다 먹어도 남는 칼로리 (음수면 넘침)
  return { date, company, meals, budgets, params, total, target, protein, fixedBreakfast: !!fixed && meals.breakfast === fixed, left: target > 0 ? target - total : 0 };
}

/** 하루 합계가 권장의 ±10% 밖인지 */
export function outOfRange(plan) {
  return plan.target > 0 && 10 * Math.abs(plan.total - plan.target) > plan.target;
}

/**
 * 한 끼만 다른 메뉴로. 새 pinned 맵을 돌려준다.
 * 뒤 끼니(저녁) 예산은 앞 끼니에 따라 달라지므로, 바꾸지 않은 아침·점심·저녁은 지금 메뉴로 고정해
 * 그 끼니만 바뀌게 한다. 간식은 남은 칼로리에 맞춰 다시 고른다.
 */
export function swapMeal(date, opts, meal) {
  const plan = planDay(date, opts);
  const next = nextMenu(plan.params[meal], plan.meals[meal]?.id);
  const pinned = { ...(opts.pinned || {}) };
  if (meal !== 'snack') {
    for (const k of MAIN_MEALS) if (k !== meal && !pinned[k] && plan.meals[k] && !(k === 'breakfast' && plan.fixedBreakfast)) pinned[k] = plan.meals[k].id;
  }
  if (next) pinned[meal] = next.id;
  return pinned;
}

/** 하루 전체를 다른 조합으로. 끼니마다 지금과 다른 다음 후보를 고르고 모두 고정한다. */
export function swapDay(date, opts) {
  const before = planDay(date, opts);
  const pinned = {};
  for (const meal of [...MAIN_MEALS, 'snack']) {
    const now = planDay(date, { ...opts, pinned });
    const next = nextMenu(now.params[meal], before.meals[meal]?.id);
    if (next) pinned[meal] = next.id;
  }
  return pinned;
}

export function planWeek(start, opts, pinnedByDate = {}) {
  return Array.from({ length: 7 }, (_, i) => {
    const d = addDays(start, i);
    return planDay(d, { ...opts, pinned: pinnedByDate[d] || {} });
  });
}

/**
 * 장보기(준비할 것) 목록. 같은 품목은 합친다: 팩·개는 개수, g은 양.
 * 반환: [{ name, n, unit }]  (내 메뉴처럼 재료 정보가 없는 메뉴는 { name: 메뉴 이름, n: 0, unit: '' })
 */
export function shoppingList(plan) {
  const out = [];
  const idx = new Map();
  for (const meal of [...MAIN_MEALS, 'snack']) {
    const m = plan.meals[meal];
    if (!m) continue;
    for (const it of m.items || []) {
      if (typeof it === 'string' || !it.buy) {
        if (!idx.has(`custom:${m.id}`)) { idx.set(`custom:${m.id}`, out.length); out.push({ name: m.name, n: 0, unit: '' }); }
        break;
      }
      const [name, unit, n] = it.buy;
      const add = unit === 'g' ? it.amount : n || 1;
      if (idx.has(name)) out[idx.get(name)].n += add;
      else { idx.set(name, out.length); out.push({ name, n: add, unit }); }
    }
  }
  return out;
}

export function shoppingText(s) {
  if (!s.n) return s.name;
  return s.unit === 'g' ? `${s.name} ${s.n.toLocaleString('en-US')}g` : `${s.name} ${s.n}${s.unit}`;
}
