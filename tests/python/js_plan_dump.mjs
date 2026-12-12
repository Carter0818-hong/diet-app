// test_parity.py가 부른다: stdin으로 받은 경우들을 앱의 js/plan.js로 계산해 JSON으로 출력.
import { readFileSync } from 'node:fs';
import { planDay } from '../../js/plan.js';

const cases = JSON.parse(readFileSync(0, 'utf8'));
const menus = JSON.parse(readFileSync(new URL('../../data/menus.json', import.meta.url))).menus;
const out = cases.map((c) => {
  const p = planDay(c.date, { menus: [...menus, ...(c.customMenus || [])], target: c.target, dislikes: c.dislikes, workdays: c.workdays, pinned: c.pinned || {}, protein: !!c.protein });
  return { date: p.date, company: p.company, total: p.total, left: p.left, budgets: p.budgets, meals: Object.fromEntries(Object.entries(p.meals).map(([k, m]) => [k, m && { id: m.id, portion: m.portion, kcal: m.kcal, baseKcal: m.baseKcal, amounts: (m.items || []).map((it) => (typeof it === 'string' ? it : [it.amount, it.kcal])) }])) };
});
process.stdout.write(JSON.stringify(out));
