// 하루·일주일 식단 추천 (AI 없이, 앱에 넣어 둔 메뉴 안에서 고른다)
// 메뉴(data/menus.json)는 식약처 음식 영양성분 데이터로 칼로리를 계산한 조합이다.
//
// 추천 방식
// 1. 메뉴 후보: 끼니 종류가 맞고, 싫어하는 음식이 이름·재료에 없는 메뉴.
//    점심은 회사 가는 요일이면 '회사 점심(구내식당·외식)', 아니면 '집 점심' 메뉴만.
// 2. 끼니 예산: 하루 권장 칼로리를 아침 25 / 점심 35 / 저녁 30 / 간식 10(%)으로 나눈다.
//    양을 0.75~2배(0.25 단위)로 조절해 예산의 ±7.5% 안에 들 수 있는 메뉴만 후보로 남기고,
//    하나도 없으면 조절해도 예산에 가장 가까운 메뉴를 쓴다.
// 3. 날짜 돌리기: 후보를 id 순으로 정렬하고 (날짜 번호 + 끼니별 오프셋) 번째를 고른다.
//    예산이 날마다 같으므로 후보 목록도 같고, 같은 날은 항상 같은 메뉴, 다음 날은 다음 메뉴가 나온다.
// 4. 양 조절: 고른 메뉴의 모든 재료 양을 같은 배수(0.75~2배, 0.25 단위)로 바꿔 끼니 예산에 가장 가깝게 한다.
//    앞 끼니에서 남거나 넘친 칼로리는 다음 끼니 예산에 더한다. 칼로리는 식약처 100g당 값 × 늘어난 양이라
//    식약처 값에서 벗어나지 않는다. (식품구성자전거의 하루 권장 횟수가 곡류 2~4회처럼 범위로 되어 있어,
//    필요한 열량에 따라 같은 식단의 양을 늘리거나 줄이는 방식으로 맞춘다.)
// 5. 간식: 아침·점심·저녁 합이 권장 칼로리보다 60kcal 이상 적을 때만, 남은 칼로리에 맞춰.
// 7. 빡세게(protein) 모드: 열량의 20% 이상이 단백질인 메뉴(p×20 ≥ kcal)가 2개 이상 있으면 그 메뉴만 쓴다.
//    (20%는 앱에서 정한 기준. 단백질 g/kg 권장량은 근거 자료에서 확인하지 못해 쓰지 않는다.)
// 6. '다른 메뉴' / '다른 식단'으로 고른 메뉴는 날짜별로 고정(pinned)되어 유지된다.

import { dayNumber, weekday, addDays } from './date.js';
import { MEAL_SPLIT } from './calc.js';

const SALT = { breakfast: 0, lunch: 3, dinner: 7, snack: 11 };
export const MAIN_MEALS = ['breakfast', 'lunch', 'dinner'];
const SNACK_MIN_LEFT = 60;

const byId = (a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

export function normalizeKeyword(s) {
  return String(s || '').trim().replace(/\s+/g, '');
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
  const items = (menu.items || []).map((it) => (typeof it === 'string' ? it : `${it.food || ''}|${it.label || ''}`));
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

// 양 배수는 1/4 단위 정수 q로 다룬다 (q=4가 1배). JS·Python 결과가 같도록 정수 비교만 쓴다.
export const PORTION_MIN_Q = 3; // 0.75배
export const PORTION_MAX_Q = 8; // 2배
const PORTION_QS = [4, 3, 5, 6, 7, 8]; // 차이가 같으면 1배에 가까운 쪽

/** kcal 메뉴를 target kcal에 가장 가깝게 만드는 q */
export function bestPortionQ(kcal, target) {
  let best = 4;
  let bestDiff = Infinity;
  for (const q of PORTION_QS) {
    const diff = Math.abs(kcal * q - 4 * target);
    if (diff < bestDiff) { best = q; bestDiff = diff; }
  }
  return best;
}

/** 메뉴의 양을 q/4배로. 재료 양·칼로리·영양소를 같은 배수로 바꾼 사본을 돌려준다. */
export function scaleMenu(menu, q) {
  const f = (x) => (x == null ? x : Math.round((x * q) / 4));
  return {
    ...menu,
    portion: q / 4,
    baseKcal: menu.kcal,
    kcal: f(menu.kcal), p: f(menu.p), f: f(menu.f), c: f(menu.c),
    items: (menu.items || []).map((it) => (typeof it === 'string' || q === 4 ? it : { ...it, amount: f(it.amount), kcal: f(it.kcal) })),
  };
}

// 양을 조절해 끼니 예산의 ±7.5% 안에 들 수 있는지 (하루 합계를 ±10% 안에 두려고 끼니는 더 좁게)
const fits = (m, budget) => !(budget > 0) || 10 * Math.abs(m.kcal * bestPortionQ(m.kcal, budget) - 4 * budget) <= 3 * budget;
const gap = (m, budget) => Math.abs(m.kcal * bestPortionQ(m.kcal, budget) - 4 * budget);

/** 예산에 맞는 후보 (화면 표시·테스트용) */
export function candidates(params) {
  const all = allCandidates(params);
  const { budget } = params;
  if (!all.length || !(budget > 0)) return all;
  const fit = all.filter((m) => fits(m, budget));
  if (fit.length) return fit;
  return [closest(all, budget)];
}

function closest(all, budget) {
  return [...all].sort((a, b) => gap(a, budget) - gap(b, budget) || byId(a, b))[0];
}

function rotationStart(date, meal, n, offset = 0) {
  return (((dayNumber(date) + (SALT[meal] || 0) + offset) % n) + n) % n;
}

export function pickMenu(params) {
  const pool = candidates(params);
  if (!pool.length) return null;
  return pool[rotationStart(params.date, params.meal, pool.length, params.offset || 0)];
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
 * opts: { menus, target, dislikes, workdays, pinned }  pinned: { [meal]: menuId } (사용자가 고른 메뉴)
 * 반환: { date, company, meals, budgets, params, total, target, left }
 * meals[meal]은 양을 조절한 메뉴 사본 (portion: 배수, baseKcal: 1배 칼로리, kcal·items: 조절한 값)
 */
export function planDay(date, { menus, target = 0, dislikes = [], workdays = [1, 2, 3, 4, 5], pinned = {}, protein = false }) {
  const company = isWorkday(date, workdays);
  const meals = {};
  const budgets = {};
  const params = {};
  let total = 0;
  let carry = 0; // 앞 끼니에서 남거나 넘친 칼로리

  const pinnedMenu = (meal) => {
    const m = pinned[meal] && menus.find((x) => x.id === pinned[meal] && x.meal === meal);
    return m && !isExcluded(m, dislikes) ? m : null;
  };

  for (const meal of MAIN_MEALS) {
    const budget = target > 0 ? Math.round((target * MEAL_SPLIT[meal]) / 10) * 10 : 0;
    budgets[meal] = budget;
    params[meal] = { menus, meal, date, budget, dislikes, protein, ctx: meal === 'lunch' ? (company ? 'company' : 'home') : 'any' };
    const base = pinnedMenu(meal) || pickMenu(params[meal]);
    if (!base) { meals[meal] = null; continue; }
    const want = budget + carry;
    const m = scaleMenu(base, target > 0 ? bestPortionQ(base.kcal, want) : 4);
    if (target > 0) carry = want - m.kcal;
    meals[meal] = m;
    total += m.kcal;
  }

  const left = target > 0 ? target - total : 0;
  budgets.snack = Math.max(0, left);
  params.snack = { menus: menus.filter((m) => m.meal === 'snack' && m.kcal * PORTION_MIN_Q <= 4 * left), meal: 'snack', date, budget: 0, dislikes, protein };
  const snack = pinnedMenu('snack') || (left >= SNACK_MIN_LEFT ? pickMenu(params.snack) : null);
  meals.snack = snack ? scaleMenu(snack, target > 0 ? bestPortionQ(snack.kcal, Math.max(0, left)) : 4) : null;
  if (meals.snack) total += meals.snack.kcal;

  // left: 추천 식단을 다 먹어도 남는 칼로리 (음수면 넘침)
  return { date, company, meals, budgets, params, total, target, protein, left: target > 0 ? target - total : 0 };
}

/** 한 끼만 다른 메뉴로. 새 pinned 맵을 돌려준다. */
export function swapMeal(date, opts, meal) {
  const plan = planDay(date, opts);
  const next = nextMenu(plan.params[meal], plan.meals[meal]?.id);
  const pinned = { ...(opts.pinned || {}) };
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
