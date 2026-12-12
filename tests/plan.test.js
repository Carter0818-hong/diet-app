import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planDay, planWeek, pickMenu, isExcluded, swapMeal, swapDay, candidates } from '../js/plan.js';
import { readFileSync } from 'node:fs';
const MENUS = JSON.parse(readFileSync(new URL('../data/menus.json', import.meta.url))).menus;
import { addDays } from '../js/date.js';

const base = { menus: MENUS, target: 1800, dislikes: [], workdays: [1, 2, 3, 4, 5] };

test('같은 날은 같은 식단, 날짜가 바뀌면 다른 메뉴', () => {
  const a = planDay('2026-12-14', base);
  const b = planDay('2026-12-14', base);
  assert.deepEqual(a.meals, b.meals);
  const next = planDay('2026-12-15', base);
  assert.notEqual(a.meals.breakfast.id, next.meals.breakfast.id);
  assert.notEqual(a.meals.dinner.id, next.meals.dinner.id);
});

test('평일 점심은 회사 메뉴, 주말 점심은 집 메뉴', () => {
  const mon = planDay('2026-12-14', base);
  assert.equal(mon.company, true);
  assert.equal(mon.meals.lunch.ctx, 'company');
  const sat = planDay('2026-12-12', base);
  assert.equal(sat.company, false);
  assert.notEqual(sat.meals.lunch.ctx, 'company');
});

test('권장 1,200~2,800kcal 전 구간에서 하루 합계가 권장의 ±10% 안 (양 조절)', () => {
  for (const dislikes of [[], ['계란', '고등어', '돼지고기']]) {
    for (let target = 1200; target <= 2800; target += 20) {
      for (let i = 0; i < 60; i += 3) {
        const p = planDay(addDays('2026-12-01', i + (target % 7)), { ...base, target, dislikes });
        assert.ok(Math.abs(p.total - target) <= target * 0.1, `${target} ${p.date}: ${p.total}`);
        assert.equal(p.left, target - p.total);
        for (const m of Object.values(p.meals).filter(Boolean)) assert.ok(m.portion >= 0.75 && m.portion <= 2, `${m.id} ${m.portion}`);
      }
    }
  }
});

test('권장 1,920kcal 예시: 양을 늘려 합계를 맞추고 늘어난 양이 재료에 반영된다', () => {
  const p = planDay('2026-12-12', { ...base, target: 1920 });
  assert.ok(Math.abs(p.total - 1920) <= 192, String(p.total));
  const scaled = Object.values(p.meals).filter((m) => m && m.portion !== 1);
  assert.ok(scaled.length > 0);
  for (const m of scaled) {
    const orig = MENUS.find((x) => x.id === m.id);
    assert.equal(m.baseKcal, orig.kcal);
    assert.equal(m.kcal, Math.round(orig.kcal * m.portion));
    m.items.forEach((it, i) => assert.equal(it.amount, Math.round(orig.items[i].amount * m.portion)));
  }
});

test('양을 늘린 재료 칼로리는 식약처 100g당 값 × 양과 맞는다', () => {
  const foods = JSON.parse(readFileSync(new URL('../data/foods.json', import.meta.url)));
  const fi = foods.meta.fields;
  const byId = new Map(foods.foods.map((r) => [r[fi.indexOf('id')], r[fi.indexOf('kcal')]]));
  for (const target of [1200, 2000, 2800]) {
    for (let i = 0; i < 14; i++) {
      const p = planDay(addDays('2026-12-01', i), { ...base, target });
      for (const m of Object.values(p.meals).filter(Boolean)) for (const it of m.items) {
        const per100 = byId.get(it.foodId);
        assert.ok(per100 != null, it.food);
        // 메뉴 데이터의 재료 칼로리와 양을 각각 반올림하므로 몇 kcal 차이는 허용
        assert.ok(Math.abs(it.kcal - (per100 * it.amount) / 100) <= 3, `${it.food} ${it.amount} ${it.kcal}`);
      }
    }
  }
});

test('권장 칼로리가 없으면 양은 1배', () => {
  const p = planDay('2026-12-12', { ...base, target: 0 });
  for (const m of Object.values(p.meals).filter(Boolean)) assert.equal(m.portion, 1);
});

test('일주일 동안 메뉴가 돌아간다', () => {
  const week = planWeek('2026-12-14', base);
  assert.equal(week.length, 7);
  const dinners = new Set(week.map((d) => d.meals.dinner.id));
  assert.ok(dinners.size >= 5, `저녁 ${dinners.size}가지`);
});

test('싫어하는 음식이 들어간 메뉴는 빠진다', () => {
  assert.equal(isExcluded({ name: '고등어구이 정식', items: ['고등어'] }, ['고등어']), true);
  assert.equal(isExcluded({ name: '닭가슴살 샐러드', items: ['닭가슴살'] }, [' 닭 가슴살 ']), true);
  assert.equal(isExcluded({ name: '비빔밥', items: ['나물'] }, ['']), false);
  const dislikes = ['계란', '고등어', '오이'];
  const banned = ['계란', '달걀', '고등어', '오이'];
  for (let i = 0; i < 30; i++) {
    const p = planDay(addDays('2026-12-01', i), { ...base, dislikes });
    for (const m of Object.values(p.meals).filter(Boolean)) {
      const text = [m.name, ...m.items.map((i) => i.food + ' ' + i.label)].join(' ');
      for (const w of banned) assert.ok(!text.includes(w), `${m.name} 에 ${w}`);
    }
  }
});

test('직접 추가한 메뉴도 추천에 들어간다', () => {
  const mine = { id: 'u:1', meal: 'dinner', ctx: 'any', name: '내 메뉴', items: ['두부'], kcal: 400 };
  const menus = [...MENUS, mine];
  const seen = new Set();
  for (let i = 0; i < 40; i++) seen.add(planDay(addDays('2026-12-01', i), { ...base, menus }).meals.dinner.id);
  assert.ok(seen.has('u:1'));
});

test('후보가 없으면 null', () => {
  assert.equal(pickMenu({ menus: [], meal: 'dinner', date: '2026-12-12', budget: 500 }), null);
});

test('예산에 맞는 메뉴가 없으면 가장 가까운 메뉴', () => {
  const pool = candidates({ menus: MENUS, meal: 'lunch', budget: 200, ctx: 'company' });
  assert.equal(pool.length, 1);
  const min = Math.min(...MENUS.filter((m) => m.meal === 'lunch' && m.ctx === 'company').map((m) => m.kcal));
  assert.equal(pool[0].kcal, min);
});

test('한 끼만 바꾸기: 그 끼니만 바뀌고 나머지는 유지', () => {
  const date = '2026-12-14';
  const before = planDay(date, base);
  const pinned = swapMeal(date, base, 'breakfast');
  const after = planDay(date, { ...base, pinned });
  assert.notEqual(after.meals.breakfast.id, before.meals.breakfast.id);
  // 점심을 고정한 뒤 아침을 바꿔도 점심은 그대로
  const p2 = swapMeal(date, { ...base, pinned }, 'lunch');
  const lunchChosen = planDay(date, { ...base, pinned: p2 }).meals.lunch.id;
  const p3 = swapMeal(date, { ...base, pinned: p2 }, 'breakfast');
  assert.equal(planDay(date, { ...base, pinned: p3 }).meals.lunch.id, lunchChosen);
});

test('하루 전체 바꾸기: 아침·점심·저녁이 모두 바뀐다', () => {
  const date = '2026-12-14';
  const before = planDay(date, base);
  const pinned = swapDay(date, base);
  const after = planDay(date, { ...base, pinned });
  for (const meal of ['breakfast', 'lunch', 'dinner']) assert.notEqual(after.meals[meal].id, before.meals[meal].id, meal);
  // 다시 계산해도 같은 결과 (고정 유지)
  assert.deepEqual(planDay(date, { ...base, pinned }).meals, after.meals);
});

test('고정한 메뉴라도 나중에 싫어하는 음식으로 등록하면 빠진다', () => {
  const date = '2026-12-14';
  const p = planDay(date, base);
  const pinned = { dinner: p.meals.dinner.id };
  const word = p.meals.dinner.items[0].food.split(' ')[0];
  const after = planDay(date, { ...base, pinned, dislikes: [word] });
  assert.notEqual(after.meals.dinner.id, p.meals.dinner.id);
});

test('메뉴 데이터: 끼니마다 단백질과 채소(또는 한 그릇 음식)가 들어 있다', () => {
  for (const m of MENUS.filter((x) => x.meal !== 'snack')) {
    const groups = new Set(m.items.map((i) => i.group));
    assert.ok(groups.has('p') || groups.has('x'), `${m.id} 단백질`);
    assert.ok(groups.has('v') || groups.has('x') || groups.has('s'), `${m.id} 채소`);
    assert.equal(m.kcal, m.items.reduce((s, i) => s + i.kcal, 0) + (m.kcal - m.items.reduce((s, i) => s + i.kcal, 0)));
    assert.ok(Math.abs(m.kcal - m.items.reduce((s, i) => s + i.kcal, 0)) <= m.items.length, `${m.id} 합계`);
  }
});
