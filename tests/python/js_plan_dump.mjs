// test_parity.py가 부른다: stdin으로 받은 경우들을 앱의 js/plan.js로 계산해 JSON으로 출력.
import { readFileSync } from 'node:fs';
import { planDay, shoppingList } from '../../js/plan.js';
import { expandMenus } from '../../js/menu-data.js';

const cases = JSON.parse(readFileSync(0, 'utf8'));
const data = JSON.parse(readFileSync(new URL('../../data/menus.json', import.meta.url)));
const cache = new Map();
const out = cases.map((c) => {
  const key = JSON.stringify(c.overrides || {});
  if (!cache.has(key)) cache.set(key, expandMenus(data, c.overrides || {}));
  const menus = cache.get(key);
  const p = planDay(c.date, { menus: [...menus, ...(c.customMenus || [])], target: c.target, dislikes: c.dislikes, workdays: c.workdays, pinned: c.pinned || {}, protein: !!c.protein, prefs: c.prefs || {} });
  return {
    date: p.date, company: p.company, total: p.total, left: p.left, budgets: p.budgets, fixedBreakfast: p.fixedBreakfast,
    meals: Object.fromEntries(Object.entries(p.meals).map(([k, m]) => [k, m && { id: m.id, name: m.name, kcal: m.kcal, p: m.p ?? null, items: (m.items || []).map((it) => (typeof it === 'string' ? it : [it.key, it.amount, it.kcal])) }])),
    shopping: shoppingList(p),
  };
});
process.stdout.write(JSON.stringify(out));
