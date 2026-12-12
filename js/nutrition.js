// 식약처 음식 데이터 다루기와 기록 항목의 칼로리 계산.
// 식약처 값은 100g(또는 100ml)당 값이고, serving은 '식품중량'(1회 제공량)이다.

/** foods.json의 배열 행을 객체로 */
export function expandFoods(json) {
  const fields = json.meta.fields;
  return json.foods.map((row) => {
    const o = {};
    fields.forEach((k, i) => (o[k] = row[i]));
    return o;
  });
}

const r1 = (x) => Math.round(x * 10) / 10;

/** 데이터 음식 + 양(g/ml) -> 칼로리·탄단지 */
export function nutrientsFor(food, amount) {
  const k = amount / 100;
  return {
    kcal: Math.round(food.kcal * k),
    p: food.p == null ? null : r1(food.p * k),
    f: food.f == null ? null : r1(food.f * k),
    c: food.c == null ? null : r1(food.c * k),
  };
}

/** 데이터 음식으로 기록 항목 만들기. servings(인분) 또는 amount(g/ml) 중 하나 */
export function entryFromFood(food, { meal, servings, amount, id }) {
  const amt = amount != null ? amount : (food.serving || 100) * (servings ?? 1);
  return {
    id,
    meal,
    name: food.name,
    foodId: food.id,
    src: 'mfds',
    unit: food.unit,
    serving: food.serving || null,
    per100: { kcal: food.kcal, p: food.p, f: food.f, c: food.c },
    amount: Math.round(amt),
  };
}

/** 직접 입력 항목 (1회분 칼로리 x 횟수) */
export function entryCustom({ id, meal, name, kcal, p = null, f = null, c = null, qty = 1 }) {
  return { id, meal, name, src: 'custom', perServing: { kcal: Number(kcal), p, f, c }, qty: Number(qty) || 1 };
}

/** 기록 항목의 총 칼로리·탄단지 */
export function entryTotals(e) {
  if (e.per100) {
    const k = (Number(e.amount) || 0) / 100;
    const v = (x) => (x == null ? null : r1(x * k));
    return { kcal: Math.round(e.per100.kcal * k), p: v(e.per100.p), f: v(e.per100.f), c: v(e.per100.c) };
  }
  if (e.perServing) {
    const q = Number(e.qty) || 1;
    const v = (x) => (x == null ? null : r1(x * q));
    return { kcal: Math.round(e.perServing.kcal * q), p: v(e.perServing.p), f: v(e.perServing.f), c: v(e.perServing.c) };
  }
  // 예전 형식 { kcal, qty }
  return { kcal: Math.round((Number(e.kcal) || 0) * (Number(e.qty) || 1)), p: null, f: null, c: null };
}

/** 양 표시: '1.5인분 (300g)' 또는 '150g' 또는 'x2' */
export function amountLabel(e) {
  if (e.per100) {
    const unit = e.unit || 'g';
    if (e.serving) {
      const s = Math.round((e.amount / e.serving) * 100) / 100;
      return `${s}인분 (${e.amount}${unit})`;
    }
    return `${e.amount}${unit}`;
  }
  return e.qty && e.qty !== 1 ? `x${e.qty}` : '1회';
}

export function sumTotals(entries) {
  const t = { kcal: 0, p: 0, f: 0, c: 0 };
  for (const e of entries) {
    const x = entryTotals(e);
    t.kcal += x.kcal;
    t.p += x.p || 0;
    t.f += x.f || 0;
    t.c += x.c || 0;
  }
  return { kcal: Math.round(t.kcal), p: Math.round(t.p), f: Math.round(t.f), c: Math.round(t.c) };
}

/** 한국어 검색: 공백 무시, 포함 검색, 이름이 짧고 앞에서 일치할수록 위로 */
export function searchFoods(foods, query, limit = 50) {
  const q = String(query || '').replace(/\s+/g, '');
  if (!q) return [];
  const hits = [];
  for (const f of foods) {
    const n = f.name.replace(/\s+/g, '');
    const i = n.indexOf(q);
    if (i >= 0) hits.push([i === 0 ? 0 : 1, n.length, f]);
  }
  hits.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return hits.slice(0, limit).map((h) => h[2]);
}
