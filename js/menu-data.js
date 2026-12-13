// data/menus.json(간단식 재료 + 조합)을 화면·계산에서 쓰는 메뉴 객체로 펼친다.
// worker/src/menus.py가 같은 일을 한다 (결과가 같아야 한다: tests/python/test_parity.py).
//
// 재료 값은 식약처 표준데이터(가공식품·원재료성식품·음식)에서 그대로 가져온 값이다.
// 두유처럼 제품마다 값이 다른 재료는 설정에서 kcal·단백질을 고칠 수 있다(overrides).

// 설정에서 값을 고칠 수 있는 재료 (평일 아침 기본 구성)
export const EDITABLE_FOODS = ['soymilk', 'yopro'];

const r1 = (x) => Math.floor(x * 10 + 0.5) / 10;
const num = (v) => (typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN);

/** overrides: { [key]: { kcal, p } } 중 쓸 수 있는 값만 남긴다 */
export function normalizeOverrides(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const k of EDITABLE_FOODS) {
    const o = raw[k];
    if (!o || typeof o !== 'object') continue;
    const kcal = num(o.kcal);
    const p = num(o.p);
    const v = {};
    if (Number.isInteger(kcal) && kcal > 0 && kcal <= 2000) v.kcal = kcal;
    if (Number.isFinite(p) && p >= 0 && p <= 200) v.p = r1(p);
    if (Object.keys(v).length) out[k] = v;
  }
  return out;
}

/** 재료 표시 이름: '훈제 닭가슴살 2팩', '바나나 100g', '두유' (1개 분량이면 단위 생략) */
export function itemTitle(f) {
  return /^1(팩|개|컵|봉|알)$/.test(f.label) ? f.name : `${f.name} ${f.label}`;
}

export function foodsWithOverrides(foods, overrides = {}) {
  const ov = normalizeOverrides(overrides);
  const out = {};
  for (const [k, f] of Object.entries(foods)) out[k] = ov[k] ? { ...f, ...ov[k], edited: true } : f;
  return out;
}

/**
 * data/menus.json -> 메뉴 객체 목록
 * 메뉴: { id, meal, ctx, name, tip, items: [{ key, food, label, amount, unit, kcal, p, buy, tags, edited }], kcal, p, f, c }
 */
export function expandMenus(data, overrides = {}) {
  const foods = foodsWithOverrides(data.foods, overrides);
  return data.menus.map(([id, meal, ctx, keys, tip]) => {
    const items = keys.map((k) => {
      const f = foods[k];
      return { key: k, food: f.name, title: itemTitle(f), label: f.label, amount: f.amount, unit: f.unit, kcal: f.kcal, p: f.p, buy: f.buy, tags: f.tags, edited: !!f.edited };
    });
    const sum = (field) => r1(keys.reduce((s, k) => s + (foods[k][field] || 0), 0));
    return {
      id, meal, ctx, tip: tip || '',
      name: items.map((it) => it.title).join(' + '),
      items,
      kcal: items.reduce((s, it) => s + it.kcal, 0),
      p: sum('p'), f: sum('f'), c: sum('c'),
    };
  });
}
