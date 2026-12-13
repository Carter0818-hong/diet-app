"""식단 추천 로직의 Python판. 앱의 js/plan.js와 같은 결과를 내야 한다.

tests/python/test_parity.py가 여러 날짜·설정에서 JS판과 결과를 비교한다.
js/plan.js를 고치면 이 파일도 같이 고친다.

추천 방식 (js/plan.js와 동일)
1. 후보: 끼니가 맞고, 먹지 않는 음식이 이름·재료에 없는 간단식 조합. 점심은 회사 가는 날이면 회사(평일) 조합, 아니면 집 조합.
2. 끼니 예산: 아침은 평일 고정 조합(설정, 기본 두유+요프로) 또는 권장의 25%, 점심은 평일 '평일 점심 목표'(기본 500)
   또는 주말 권장의 30%, 저녁은 남은 칼로리의 70%(최대 900), 간식은 마지막에 남은 칼로리(60 이상일 때).
   예산 ±7.5% 안의 조합만, 없으면 가장 가까운 조합. 양을 배수로 늘리지 않는다.
3. 날짜 돌리기: 후보를 id 순으로 정렬하고 (날짜 번호 + 끼니별 오프셋) 번째.
4. 사용자가 고른(고정한) 메뉴가 있으면 그것을 쓴다.
5. 빡세게(protein) 모드: 열량의 20% 이상이 단백질인 조합이 2개 이상 있으면 그것만 쓴다.
"""
import math
import re
from datetime import date as _date
from datetime import timedelta as _timedelta

DEFAULT_LUNCH_KCAL = 500
WEEKDAY_BREAKFAST_ID = "bw01"
BREAKFAST_SHARE = 0.25
WEEKEND_LUNCH_SHARE = 0.3
DINNER_SHARE = 0.7
DINNER_MAX = 900
_PREF_ID = re.compile(r"^[A-Za-z0-9_:-]{1,40}$")
MAIN_MEALS = ["breakfast", "lunch", "dinner"]
SALT = {"breakfast": 0, "lunch": 3, "dinner": 7, "snack": 11}
SNACK_MIN_LEFT = 60
SYNONYMS = [["계란", "달걀"], ["소고기", "쇠고기"], ["돼지고기", "제육"]]
_EPOCH = _date(1970, 1, 1).toordinal()
_WS = re.compile(r"\s+")


def js_round(x):
    """JS Math.round (0.5는 올림). Python round()는 짝수 쪽으로 반올림해서 따로 둔다."""
    return math.floor(x + 0.5)


def parse_date(s):
    y, m, d = (int(x) for x in s.split("-"))
    return _date(y, m, d)


def add_days(s, n):
    return (parse_date(s) + _timedelta(days=n)).isoformat()


def day_number(s):
    return parse_date(s).toordinal() - _EPOCH


def weekday(s):
    """0=일 ... 6=토 (JS getUTCDay와 같게)"""
    return (parse_date(s).weekday() + 1) % 7


def normalize_keyword(s):
    return _WS.sub("", str(s or "").strip())


def expand_dislikes(dislikes):
    out = []
    for d in (normalize_keyword(x) for x in dislikes or []):
        if not d:
            continue
        group = next((g for g in SYNONYMS if d in g), [d])
        for w in [d, *group]:
            if w not in out:
                out.append(w)
    return out


def is_excluded(menu, dislikes):
    words = expand_dislikes(dislikes)
    if not words:
        return False
    items = [it if isinstance(it, str) else f"{it.get('food') or ''}|{it.get('label') or ''}|{'|'.join(it.get('tags') or [])}" for it in menu.get("items") or []]
    hay = "|".join(normalize_keyword(x) for x in [menu["name"], *items])
    return any(w in hay for w in words)


def is_workday(date_str, workdays):
    return weekday(date_str) in workdays


def _ctx_matches(menu, ctx):
    if menu["meal"] != "lunch":
        return True
    return menu.get("ctx") in ("any", ctx)


def is_protein_rich(m):
    return m.get("p") is not None and m["p"] * 20 >= m["kcal"]


def all_candidates(menus, meal, dislikes, ctx, protein=False):
    pool = sorted([m for m in menus if m["meal"] == meal and _ctx_matches(m, ctx) and not is_excluded(m, dislikes)], key=lambda m: m["id"])
    if not protein:
        return pool
    rich = [m for m in pool if is_protein_rich(m)]
    return rich if len(rich) >= 2 else pool


def round10(x):
    return math.floor(x / 10 + 0.5) * 10


def normalize_prefs(raw):
    o = raw if isinstance(raw, dict) else {}
    lunch = o.get("lunchKcal")
    lunch_ok = isinstance(lunch, int) and not isinstance(lunch, bool) and 200 <= lunch <= 1500
    wb = o.get("weekdayBreakfast")
    if wb == "":
        wb = ""
    elif not (isinstance(wb, str) and _PREF_ID.fullmatch(wb)):
        wb = WEEKDAY_BREAKFAST_ID
    return {"lunchKcal": lunch if lunch_ok else DEFAULT_LUNCH_KCAL, "weekdayBreakfast": wb}


def fits(m, budget):
    """예산의 ±7.5% 안 (정수 비교)"""
    return not budget > 0 or 40 * abs(m["kcal"] - budget) <= 3 * budget


def candidates(menus, meal, budget, dislikes, ctx, protein=False):
    pool = all_candidates(menus, meal, dislikes, ctx, protein)
    if not pool or not budget > 0:
        return pool
    fit = [m for m in pool if fits(m, budget)]
    if fit:
        return fit
    return [sorted(pool, key=lambda m: (abs(m["kcal"] - budget), m["id"]))[0]]


def _key_set(m):
    return {it if isinstance(it, str) else it["key"] for it in (m.get("items") or [])}


def similar_menu(a, b):
    """재료가 같거나 하나만 다르면 True (js/plan.js similarMenu)"""
    if not a or not b:
        return False
    if a["id"] == b["id"]:
        return True
    A, B = _key_set(a), _key_set(b)
    if not A or not B:
        return False
    return len(A & B) >= max(len(A), len(B)) - 1


def pick_menu(menus, meal, date_str, budget, dislikes, ctx="home", offset=0, protein=False, avoid=None, used=frozenset()):
    pool = candidates(menus, meal, budget, dislikes, ctx, protein)
    if not pool:
        return None
    start = (day_number(date_str) + SALT.get(meal, 0) + offset) % len(pool)
    avoid = avoid or []

    def ok_near(m):
        return not any(similar_menu(m, a) for a in avoid)

    def ok_day(m):
        return not (_buy_set(m) & used)

    # 1순위: 앞뒤 날과 다르고 같은 날 앞 끼니와 재료가 겹치지 않는 것, 2순위: 앞뒤 날과만 다른 것
    for ok in ((lambda m: ok_near(m) and ok_day(m)), ok_near):
        if not avoid and ok is ok_near:
            break
        sub = [m for m in pool if ok(m)]  # 걸러 낸 목록 안에서 날짜로 돌린다
        if sub:
            return sub[(day_number(date_str) + SALT.get(meal, 0) + offset) % len(sub)]
    return pool[start]


# 닭가슴살은 하루 여러 끼 먹는 기본 단백질이라 같은 날 겹쳐도 된다 (js/plan.js DAY_REPEAT_OK)
DAY_REPEAT_OK = ("chicken", "chicken2")


def _buy_set(m):
    """같은 날 비교는 품목 이름(장보기 이름)으로: 고구마 100g과 150g도 같은 재료"""
    return {it if isinstance(it, str) else ((it.get("buy") or [None])[0] or it["key"])
            for it in (m.get("items") or []) if isinstance(it, str) or it["key"] not in DAY_REPEAT_OK}


def _used_keys(meals, skip=None):
    """같은 날 앞 끼니 재료 (평일 고정 아침은 빼고 본다: js/plan.js usedKeys)"""
    out = set()
    for m in meals.values():
        if m and m is not skip:
            out |= _buy_set(m)
    return out


def plan_day(date_str, menus, target=0, dislikes=(), workdays=(1, 2, 3, 4, 5), pinned=None, protein=False, prefs=None):
    """하루 식단 (js/plan.js planDay). 홀수 날은 앞뒤 짝수 날의 기본 추천과 거의 같은 조합을 피한다."""
    kw = dict(target=target, dislikes=dislikes, workdays=workdays, protein=protein, prefs=prefs)
    if day_number(date_str) % 2 == 0:
        return _plan_core(date_str, menus, pinned=pinned, avoid=None, **kw)
    near = [_plan_core(add_days(date_str, n), menus, pinned=None, avoid=None, **kw) for n in (-1, 1)]
    avoid = {meal: [p["meals"][meal] for p in near if p["meals"][meal]] for meal in [*MAIN_MEALS, "snack"]}
    return _plan_core(date_str, menus, pinned=pinned, avoid=avoid, **kw)


def _plan_core(date_str, menus, target=0, dislikes=(), workdays=(1, 2, 3, 4, 5), pinned=None, protein=False, prefs=None, avoid=None):
    pinned = pinned or {}
    avoid = avoid or {}
    dislikes = list(dislikes)
    pf = normalize_prefs(prefs)
    company = is_workday(date_str, workdays)
    meals, budgets, total = {}, {}, 0

    def find(meal, mid):
        m = next((x for x in menus if x["id"] == mid and x["meal"] == meal), None) if mid else None
        return m if m and not is_excluded(m, dislikes) else None

    fixed = find("breakfast", pf["weekdayBreakfast"]) if company and pf["weekdayBreakfast"] else None
    for meal in MAIN_MEALS:
        if meal == "breakfast":
            budget = fixed["kcal"] if fixed else (round10(target * BREAKFAST_SHARE) if target > 0 else 0)
        elif meal == "lunch":
            budget = pf["lunchKcal"] if company else (round10(target * WEEKEND_LUNCH_SHARE) if target > 0 else 0)
        else:
            budget = min(DINNER_MAX, max(0, round10((target - total) * DINNER_SHARE))) if target > 0 else 0
        budgets[meal] = budget
        ctx = ("company" if company else "home") if meal == "lunch" else "any"
        m = find(meal, pinned.get(meal)) or (fixed if meal == "breakfast" else None) or pick_menu(menus, meal, date_str, budget, dislikes, ctx, protein=protein, avoid=avoid.get(meal), used=_used_keys(meals, fixed))
        meals[meal] = m
        if m:
            total += m["kcal"]

    left = target - total if target > 0 else 0
    budgets["snack"] = max(0, left)
    snack_pool = [m for m in menus if m["meal"] == "snack" and 40 * m["kcal"] <= 43 * left]
    snack = find("snack", pinned.get("snack")) or (pick_menu(snack_pool, "snack", date_str, max(0, left), dislikes, protein=protein, avoid=avoid.get("snack"), used=_used_keys(meals, fixed)) if left >= SNACK_MIN_LEFT else None)
    meals["snack"] = snack
    if snack:
        total += snack["kcal"]
    return {"date": date_str, "company": company, "meals": meals, "budgets": budgets, "total": total, "target": target, "protein": protein,
            "fixedBreakfast": bool(fixed) and meals["breakfast"] is fixed, "left": target - total if target > 0 else 0}


def out_of_range(plan):
    return plan["target"] > 0 and 10 * abs(plan["total"] - plan["target"]) > plan["target"]


def shopping_list(plan):
    """장보기 목록 [{name, n, unit}] (js/plan.js shoppingList와 같다)"""
    out, idx = [], {}
    for meal in [*MAIN_MEALS, "snack"]:
        m = plan["meals"].get(meal)
        if not m:
            continue
        for it in m.get("items") or []:
            if isinstance(it, str) or not it.get("buy"):
                key = f"custom:{m['id']}"
                if key not in idx:
                    idx[key] = len(out)
                    out.append({"name": m["name"], "n": 0, "unit": ""})
                break
            name, unit = it["buy"][0], it["buy"][1]
            n = it["buy"][2] if len(it["buy"]) > 2 else 1
            add = it["amount"] if unit == "g" else n
            if name in idx:
                out[idx[name]]["n"] += add
            else:
                idx[name] = len(out)
                out.append({"name": name, "n": add, "unit": unit})
    return out


def shopping_text(s):
    if not s["n"]:
        return s["name"]
    return f"{s['name']} {s['n']:,}g" if s["unit"] == "g" else f"{s['name']} {s['n']}{s['unit']}"
