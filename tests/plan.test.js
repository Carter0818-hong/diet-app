import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planDay, planWeek, isExcluded, similarMenu, swapMeal, swapDay, candidates, shoppingList, shoppingText, outOfRange, normalizePrefs, DINNER_MAX, WEEKDAY_BREAKFAST_ID } from '../js/plan.js';
import { expandMenus, normalizeOverrides } from '../js/menu-data.js';
import { addDays, weekday } from '../js/date.js';

const DATA = JSON.parse(readFileSync(new URL('../data/menus.json', import.meta.url)));
const MENUS = expandMenus(DATA);
const base = { menus: MENUS, target: 1800, dislikes: [], workdays: [1, 2, 3, 4, 5] };
const MON = '2026-12-14';
const SAT = '2026-12-19';
const within = (k, b, pct) => Math.abs(k - b) <= (b * pct) / 100;

test('같은 날은 같은 식단, 날짜가 바뀌면 다른 메뉴', () => {
  const a = planDay(MON, base);
  assert.deepEqual(planDay(MON, base).meals.lunch.id, a.meals.lunch.id);
  const b = planDay(addDays(MON, 1), base);
  assert.notEqual(a.meals.lunch.id, b.meals.lunch.id);
  assert.notEqual(a.meals.dinner.id, b.meals.dinner.id);
});

test('평일: 아침은 두유 + 요프로 고정, 점심은 샐러드팩 또는 샌드위치 + 단백질 약 500kcal', () => {
  for (let i = 0; i < 5; i++) {
    const d = addDays(MON, i);
    const p = planDay(d, base);
    assert.equal(p.company, true);
    assert.equal(p.meals.breakfast.id, WEEKDAY_BREAKFAST_ID);
    assert.equal(p.fixedBreakfast, true);
    assert.deepEqual(p.meals.breakfast.items.map((x) => x.key), ['soymilk', 'yopro']);
    const l = p.meals.lunch;
    assert.equal(l.ctx, 'company');
    assert.ok(within(l.kcal, 500, 10), `${d} ${l.kcal}`);
    assert.ok(['salad', 'sandwich'].includes(DATA.foods[l.items[0].key].kind), l.name);
    assert.ok(l.items.slice(1).every((x) => ['chicken', 'soymilk', 'nuts', 'bar'].includes(x.key)), l.name);
  }
});

test('주말: 아침은 날마다 바뀌고 점심은 집 조합(같은 간단식)', () => {
  const sat = planDay(SAT, base);
  const sun = planDay(addDays(SAT, 1), base);
  assert.equal(sat.company, false);
  assert.equal(sat.fixedBreakfast, false);
  assert.equal(sat.meals.lunch.ctx, 'home');
  assert.notEqual(sat.meals.breakfast.id, sun.meals.breakfast.id);
  assert.ok(within(sat.meals.lunch.kcal, sat.budgets.lunch, 7.5));
});

test('설정: 평일 점심 목표와 평일 아침 고정 끄기', () => {
  for (const lunchKcal of [400, 650]) {
    for (let i = 0; i < 5; i++) {
      const p = planDay(addDays(MON, i), { ...base, prefs: { lunchKcal } });
      assert.equal(p.budgets.lunch, lunchKcal);
      assert.ok(within(p.meals.lunch.kcal, lunchKcal, 10), `${lunchKcal} ${p.meals.lunch.kcal}`);
    }
  }
  const days = [0, 1, 2, 3, 4].map((i) => planDay(addDays(MON, i), { ...base, prefs: { weekdayBreakfast: '' } }));
  assert.ok(days.every((p) => !p.fixedBreakfast));
  assert.ok(new Set(days.map((p) => p.meals.breakfast.id)).size >= 4);
  assert.deepEqual(normalizePrefs({ lunchKcal: '500' }), { lunchKcal: 500, weekdayBreakfast: WEEKDAY_BREAKFAST_ID });
  assert.equal(normalizePrefs({ lunchKcal: 90 }).lunchKcal, 500);
  assert.equal(normalizePrefs({ weekdayBreakfast: '' }).weekdayBreakfast, '');
});

test('권장 1,200~2,200kcal: 평일·주말 모두 하루 합계가 권장의 ±10% 안, 한 끼는 저녁 최대치를 넘지 않는다', () => {
  for (let t = 1200; t <= 2200; t += 10) {
    for (let i = 0; i < 14; i += 3) {
      const d = addDays(MON, i + (t % 7));
      const p = planDay(d, { ...base, target: t });
      assert.ok(!outOfRange(p), `${t} ${d}: ${p.total}`);
      assert.ok(p.meals.dinner.kcal <= DINNER_MAX * 1.075, `${t} ${d} 저녁 ${p.meals.dinner.kcal}`);
    }
  }
});

test('평일 고정 아침·점심 때문에 권장이 아주 높으면 모자란다고 표시한다', () => {
  const p = planDay(MON, { ...base, target: 2800 });
  assert.equal(outOfRange(p), true);
  assert.ok(p.left > 0);
  const q = planDay(MON, { ...base, target: 2800, prefs: { lunchKcal: 800, weekdayBreakfast: '' } });
  assert.ok(q.total > p.total);
});

test('국·찌개·조림 같은 조리 음식은 추천 조합에 없고, 모든 재료가 식약처 값에서 왔다', () => {
  const sf = JSON.parse(readFileSync(new URL('../data/simple_foods.json', import.meta.url)));
  const byKey = new Map(sf.foods.map((f) => [f.key, f]));
  for (const m of MENUS) {
    assert.doesNotMatch(m.name, /국|찌개|조림|탕|전골|볶음/, m.name);
    for (const it of m.items) {
      const f = byKey.get(it.key);
      assert.ok(f, it.key);
      // 100g(ml)당 값 × 양 / 100 (반올림)
      assert.equal(it.kcal, Math.floor((f.per100.kcal * f.amount) / 100 + 0.5), it.key);
    }
    assert.equal(m.kcal, m.items.reduce((s, x) => s + x.kcal, 0));
  }
  for (const f of sf.foods) {
    assert.ok(['P', 'R', 'D'].includes(f.src), f.key);
    assert.match(f.code, /^[PRD]\d{3}-\d{9}-\d{4}$/, f.key);
    if (f.packWeight) assert.ok(f.amount % f.packWeight === 0, f.key);
  }
});

test('조합이 충분하다: 끼니마다 수백 개, 한 달 동안 점심·저녁이 거의 겹치지 않는다', () => {
  const count = (meal, ctx) => MENUS.filter((m) => m.meal === meal && (!ctx || m.ctx === ctx)).length;
  assert.ok(count('lunch', 'company') >= 100);
  assert.ok(count('lunch', 'home') >= 300);
  assert.ok(count('dinner') >= 300);
  const month = Array.from({ length: 28 }, (_, i) => planDay(addDays(MON, i), base));
  // 같은 날 앞 끼니와 재료가 겹치지 않는 조합을 먼저 고르므로 4주 중 몇 번은 같은 저녁이 다시 나올 수 있다 (연이은 날은 아님)
  assert.ok(new Set(month.map((p) => p.meals.dinner.id)).size >= 22);
  const weekdays = month.filter((p) => p.company);
  assert.ok(new Set(weekdays.map((p) => p.meals.lunch.id)).size >= 15);
});

test('일주일 보기', () => {
  const w = planWeek(MON, base);
  assert.equal(w.length, 7);
  assert.equal(w[5].date, SAT);
  assert.equal(new Set(w.map((p) => p.meals.dinner.id)).size, 7);
});

test('싫어하는 음식이 이름·재료·분류(tags)에 있으면 빠진다', () => {
  const p = planDay(MON, { ...base, dislikes: ['계란'] });
  for (const m of Object.values(p.meals)) if (m) assert.ok(!m.items.some((x) => (x.tags || []).includes('달걀')), m.name);
  assert.ok(isExcluded(MENUS.find((m) => m.items.some((x) => x.key === 'egg2')), ['달걀']));
  const q = planDay(MON, { ...base, dislikes: ['닭가슴살', '두유'] });
  assert.notEqual(q.meals.breakfast.id, WEEKDAY_BREAKFAST_ID); // 고정 아침에 두유가 있어 빠진다
  for (const m of Object.values(q.meals)) if (m) assert.doesNotMatch(m.name, /닭가슴살|두유/, m.name);
});

test('직접 추가한 메뉴도 추천에 들어간다', () => {
  const custom = { id: 'u:1', meal: 'lunch', ctx: 'company', name: '회사 앞 포케', kcal: 500, items: ['연어', '현미밥'], custom: true };
  const pool = candidates({ menus: [...MENUS, custom], meal: 'lunch', ctx: 'company', budget: 500, date: MON });
  assert.ok(pool.some((m) => m.id === 'u:1'));
});

test('후보가 없으면 null, 예산에 맞는 게 없으면 가장 가까운 것', () => {
  assert.equal(planDay(MON, { ...base, menus: [] }).meals.lunch, null);
  const pool = candidates({ menus: MENUS, meal: 'snack', budget: 5, date: MON });
  assert.equal(pool.length, 1);
  assert.equal(pool[0].kcal, Math.min(...MENUS.filter((m) => m.meal === 'snack').map((m) => m.kcal)));
});

test('한 끼만 바꾸기와 하루 전체 바꾸기 (평일 고정 아침도 다른 조합으로 바꿀 수 있다)', () => {
  const before = planDay(MON, base);
  const pinned = swapMeal(MON, base, 'lunch');
  const after = planDay(MON, { ...base, pinned });
  assert.notEqual(after.meals.lunch.id, before.meals.lunch.id);
  assert.equal(after.meals.breakfast.id, before.meals.breakfast.id);
  assert.ok(within(after.meals.lunch.kcal, 500, 10));
  // 점심을 바꿔도 저녁은 그대로 (홀수·짝수 날, 평일·주말 모두)
  for (let i = 0; i < 14; i++) {
    const d = addDays(MON, i);
    const b = planDay(d, base);
    for (const meal of ['breakfast', 'lunch', 'dinner']) {
      const a = planDay(d, { ...base, pinned: swapMeal(d, base, meal) });
      assert.notEqual(a.meals[meal].id, b.meals[meal].id, `${d} ${meal}`);
      for (const k of ['breakfast', 'lunch', 'dinner']) if (k !== meal) assert.equal(a.meals[k].id, b.meals[k].id, `${d} ${meal} → ${k}`);
    }
  }
  const b2 = planDay(MON, { ...base, pinned: swapMeal(MON, base, 'breakfast') });
  assert.notEqual(b2.meals.breakfast.id, WEEKDAY_BREAKFAST_ID);
  const all = planDay(MON, { ...base, pinned: swapDay(MON, base) });
  for (const k of ['breakfast', 'lunch', 'dinner']) assert.notEqual(all.meals[k].id, before.meals[k].id, k);
});

test('고정한 메뉴라도 나중에 싫어하는 음식으로 등록하면 빠진다', () => {
  const id = planDay(MON, base).meals.dinner.id;
  const m = MENUS.find((x) => x.id === id);
  const word = m.items[0].food;
  const p = planDay(MON, { ...base, pinned: { dinner: id }, dislikes: [word] });
  assert.notEqual(p.meals.dinner?.id, id);
});

test('빡세게 모드: 열량의 20% 이상이 단백질인 조합만', () => {
  for (let i = 0; i < 7; i++) {
    const p = planDay(addDays(MON, i), { ...base, protein: true, prefs: { weekdayBreakfast: '' } });
    for (const m of Object.values(p.meals)) if (m) assert.ok(m.p * 20 >= m.kcal, `${m.name} ${m.p} ${m.kcal}`);
  }
});

test('두유·요프로 값을 고치면 조합 칼로리가 바뀐다 (다른 재료는 그대로)', () => {
  const ov = normalizeOverrides({ soymilk: { kcal: '140', p: '9' }, yopro: { kcal: 0 }, chicken: { kcal: 1 } });
  assert.deepEqual(ov, { soymilk: { kcal: 140, p: 9 } });
  const menus = expandMenus(DATA, ov);
  const b = menus.find((m) => m.id === WEEKDAY_BREAKFAST_ID);
  assert.equal(b.kcal, 140 + DATA.foods.yopro.kcal);
  assert.equal(b.items[0].edited, true);
  assert.equal(b.items[1].edited, false);
});

test('준비할 것(장보기): 같은 품목은 합치고, g 단위는 양을 더한다', () => {
  const pick = (id) => MENUS.find((m) => m.id === id);
  const withKeys = (keys) => MENUS.find((m) => m.items.length === keys.length && keys.every((k) => m.items.some((x) => x.key === k)));
  const plan = {
    meals: {
      breakfast: pick(WEEKDAY_BREAKFAST_ID),
      lunch: withKeys(['salad_chicken', 'soymilk', 'chicken']),
      dinner: withKeys(['rice', 'chicken2', 'tomato']),
      snack: { id: 'u:1', name: '회사 앞 포케', items: ['연어'], custom: true },
    },
  };
  const list = shoppingList(plan);
  const get = (name) => list.find((x) => x.name === name);
  assert.equal(get('두유').n, 2);
  assert.equal(get('훈제 닭가슴살').n, 3);
  assert.equal(shoppingText(get('훈제 닭가슴살')), '훈제 닭가슴살 3팩');
  assert.equal(shoppingText(get('방울토마토')), '방울토마토 100g');
  assert.equal(shoppingText(get('회사 앞 포케')), '회사 앞 포케');
});

test('요일: 12/31(목)은 평일, 1/1(금)도 평일 설정이면 평일', () => {
  assert.equal(weekday('2026-12-31'), 4);
  assert.equal(planDay('2027-01-01', base).company, true);
  assert.equal(planDay('2027-01-02', base).company, false);
});

test('연이은 날은 거의 같은 조합(재료가 하나만 다르거나 같음)이 나오지 않는다', () => {
  for (const target of [1500, 1800, 2000]) {
    let prev = null;
    for (let i = 0; i < 366; i++) {
      const p = planDay(addDays('2026-12-01', i), { ...base, target });
      if (prev) for (const k of ['lunch', 'dinner']) assert.ok(!similarMenu(p.meals[k], prev.meals[k]), `${target} ${p.date} ${k}: ${p.meals[k].name} / ${prev.meals[k].name}`);
      if (prev && !p.fixedBreakfast && !prev.fixedBreakfast) assert.ok(!similarMenu(p.meals.breakfast, prev.meals.breakfast), `${p.date} breakfast`);
      prev = p;
    }
  }
});
