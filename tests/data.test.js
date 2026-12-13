import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { expandFoods, nutrientsFor, entryFromFood, entryCustom, entryTotals, amountLabel, sumTotals, searchFoods } from '../js/nutrition.js';

const foodsJson = JSON.parse(readFileSync(new URL('../data/foods.json', import.meta.url)));
const menusJson = JSON.parse(readFileSync(new URL('../data/menus.json', import.meta.url)));
const foods = expandFoods(foodsJson);
const byName = new Map(foods.map((f) => [f.name, f]));

test('식약처 데이터 메타: 출처·기준일·이용허락', () => {
  const m = foodsJson.meta;
  assert.match(m.name, /식품의약품안전처/);
  assert.equal(m.url, 'https://www.data.go.kr/data/15100070/standard.do');
  assert.match(m.license, /제한 없음/);
  assert.match(m.baseDate, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(m.count, foods.length);
  assert.ok(foods.length > 1000);
});

test('식약처 데이터 값 범위', () => {
  for (const f of foods) {
    assert.ok(f.unit === 'g' || f.unit === 'ml', f.name);
    assert.ok(f.kcal >= 0 && f.kcal <= 950, f.name);
    assert.ok(f.serving === null || (f.serving >= 5 && f.serving <= 3000), f.name);
    assert.ok(!/[<>"]/.test(f.name), f.name);
  }
});

test('100g당 값을 1인분으로 환산', () => {
  const bib = byName.get('비빔밥'); // 142kcal/100g, 식품중량 450g
  assert.equal(bib.kcal, 142);
  assert.equal(bib.serving, 450);
  assert.equal(nutrientsFor(bib, 450).kcal, 639);
  const e = entryFromFood(bib, { meal: 'lunch', servings: 1.5 });
  assert.equal(e.amount, 675);
  assert.equal(entryTotals(e).kcal, 959);
  assert.equal(amountLabel(e), '1.5인분 (675g)');
  const half = entryFromFood(bib, { meal: 'lunch', servings: 0.5 });
  assert.equal(entryTotals(half).kcal, 320);
  const grams = entryFromFood(bib, { meal: 'lunch', amount: 200 });
  assert.equal(entryTotals(grams).kcal, 284);
});

test('1인분 정보가 없는 음식은 100g 기준', () => {
  const egg = byName.get('달걀 (삶은것)');
  assert.equal(egg.serving, null);
  const e = entryFromFood(egg, { meal: 'snack' });
  assert.equal(e.amount, 100);
  assert.equal(amountLabel(e), '100g');
});

test('직접 입력 항목', () => {
  const e = entryCustom({ id: 'x', meal: 'snack', name: '편의점 샐러드', kcal: 210, qty: 2 });
  assert.equal(entryTotals(e).kcal, 420);
  assert.equal(sumTotals([e, entryFromFood(byName.get('비빔밥'), { meal: 'lunch' })]).kcal, 1059);
});

test('검색: 앞에서 일치하는 짧은 이름이 먼저', () => {
  const r = searchFoods(foods, '김치찌개');
  assert.equal(r[0].name, '김치찌개');
  assert.ok(r.every((f) => f.name.replace(/\s/g, '').includes('김치찌개')));
  assert.deepEqual(searchFoods(foods, '  '), []);
  assert.ok(searchFoods(foods, '된장 찌개').length > 0);
});

test('추천 조합의 재료는 data/simple_foods.json(식약처 값)과 같다', () => {
  const sf = JSON.parse(readFileSync(new URL('../data/simple_foods.json', import.meta.url)));
  for (const f of sf.foods) {
    const m = menusJson.foods[f.key];
    assert.ok(m, f.key);
    for (const k of ['name', 'label', 'amount', 'unit', 'kcal', 'p', 'code']) assert.deepEqual(m[k], f[k], `${f.key}.${k}`);
    assert.equal(f.kcal, Math.floor((f.per100.kcal * f.amount) / 100 + 0.5), f.key);
  }
  for (const [, , , keys] of menusJson.menus) for (const k of keys) assert.ok(menusJson.foods[k], k);
  // 음식 데이터(D)에서 가져온 재료는 foods.json 값과 같다
  for (const f of sf.foods.filter((x) => x.src === 'D')) {
    const d = foods.find((x) => x.id === f.code);
    assert.equal(d.kcal, f.per100.kcal, f.key);
  }
  for (const src of ['P', 'R', 'D']) assert.match(sf.meta.sources[src].license, /제한 없음/);
});
