"""식단 추천 로직의 Python판. 앱의 js/plan.js와 같은 결과를 내야 한다.

tests/python/test_parity.py가 여러 날짜·설정에서 JS판과 결과를 비교한다.
js/plan.js를 고치면 이 파일도 같이 고친다.

추천 방식 (js/plan.js와 동일)
1. 후보: 끼니가 맞고, 먹지 않는 음식이 메뉴 이름·재료에 없는 메뉴. 점심은 회사 가는 요일이면 회사 메뉴, 아니면 집 메뉴.
2. 끼니 예산: 하루 권장 칼로리 x 아침 25 / 점심 35 / 저녁 30 / 간식 10(%).
   양을 0.75~2배(0.25 단위)로 조절해 예산의 ±7.5% 안에 들 수 있는 메뉴만, 없으면 가장 가까운 메뉴.
3. 날짜 돌리기: 후보를 id 순으로 정렬하고 (날짜 번호 + 끼니별 오프셋) 번째.
4. 양 조절: 고른 메뉴의 재료 양을 모두 같은 배수로 바꿔 예산에 가장 가깝게. 앞 끼니의 차이는 다음 끼니 예산에 더한다.
   칼로리는 식약처 100g당 값 x 늘어난 양이다.
5. 간식: 아침·점심·저녁 합이 권장보다 60kcal 이상 적을 때만, 남은 칼로리에 맞춰.
6. 사용자가 고른(고정한) 메뉴가 있으면 그것을 쓴다.
7. 빡세게(protein) 모드: 열량의 20% 이상이 단백질인 메뉴가 2개 이상 있으면 그 메뉴만 쓴다.
"""
import math
import re
from datetime import date as _date

MEAL_SPLIT = {"breakfast": 0.25, "lunch": 0.35, "dinner": 0.3, "snack": 0.1}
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
    items = [it if isinstance(it, str) else f"{it.get('food') or ''}|{it.get('label') or ''}" for it in menu.get("items") or []]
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


# 양 배수는 1/4 단위 정수 q (q=4가 1배). JS와 같은 결과를 내도록 정수 비교만 쓴다.
PORTION_MIN_Q = 3  # 0.75배
PORTION_MAX_Q = 8  # 2배
PORTION_QS = [4, 3, 5, 6, 7, 8]  # 차이가 같으면 1배에 가까운 쪽


def best_portion_q(kcal, target):
    best, best_diff = 4, math.inf
    for q in PORTION_QS:
        diff = abs(kcal * q - 4 * target)
        if diff < best_diff:
            best, best_diff = q, diff
    return best


def _r(x, q):
    return x if x is None else js_round(x * q / 4)


def scale_menu(menu, q):
    """메뉴 양을 q/4배로. 재료 양·칼로리·영양소를 같은 배수로 바꾼 사본."""
    out = dict(menu)
    out.update(portion=q / 4, baseKcal=menu["kcal"], kcal=_r(menu["kcal"], q),
               p=_r(menu.get("p"), q), f=_r(menu.get("f"), q), c=_r(menu.get("c"), q))
    out["items"] = [it if isinstance(it, str) or q == 4 else {**it, "amount": _r(it.get("amount"), q), "kcal": _r(it.get("kcal"), q)}
                    for it in menu.get("items") or []]
    return out


def _gap(m, budget):
    return abs(m["kcal"] * best_portion_q(m["kcal"], budget) - 4 * budget)


def _fits(m, budget):
    """양을 조절해 끼니 예산의 ±7.5% 안에 들 수 있는지"""
    return not budget > 0 or 10 * _gap(m, budget) <= 3 * budget


def candidates(menus, meal, budget, dislikes, ctx, protein=False):
    pool = all_candidates(menus, meal, dislikes, ctx, protein)
    if not pool or not budget > 0:
        return pool
    fit = [m for m in pool if _fits(m, budget)]
    if fit:
        return fit
    return [sorted(pool, key=lambda m: (_gap(m, budget), m["id"]))[0]]


def pick_menu(menus, meal, date_str, budget, dislikes, ctx="home", offset=0, protein=False):
    pool = candidates(menus, meal, budget, dislikes, ctx, protein)
    if not pool:
        return None
    return pool[(day_number(date_str) + SALT.get(meal, 0) + offset) % len(pool)]


def plan_day(date_str, menus, target=0, dislikes=(), workdays=(1, 2, 3, 4, 5), pinned=None, protein=False):
    pinned = pinned or {}
    dislikes = list(dislikes)
    company = is_workday(date_str, workdays)
    meals, budgets, total, carry = {}, {}, 0, 0

    def pinned_menu(meal):
        mid = pinned.get(meal)
        m = next((x for x in menus if x["id"] == mid and x["meal"] == meal), None) if mid else None
        return m if m and not is_excluded(m, dislikes) else None

    for meal in MAIN_MEALS:
        budget = js_round(target * MEAL_SPLIT[meal] / 10) * 10 if target > 0 else 0
        budgets[meal] = budget
        ctx = ("company" if company else "home") if meal == "lunch" else "any"
        base = pinned_menu(meal) or pick_menu(menus, meal, date_str, budget, dislikes, ctx, protein=protein)
        if not base:
            meals[meal] = None
            continue
        want = budget + carry
        m = scale_menu(base, best_portion_q(base["kcal"], want) if target > 0 else 4)
        if target > 0:
            carry = want - m["kcal"]
        meals[meal] = m
        total += m["kcal"]

    left = target - total if target > 0 else 0
    budgets["snack"] = max(0, left)
    snack_pool = [m for m in menus if m["meal"] == "snack" and m["kcal"] * PORTION_MIN_Q <= 4 * left]
    snack = pinned_menu("snack") or (pick_menu(snack_pool, "snack", date_str, 0, dislikes, protein=protein) if left >= SNACK_MIN_LEFT else None)
    if snack:
        snack = scale_menu(snack, best_portion_q(snack["kcal"], max(0, left)) if target > 0 else 4)
    meals["snack"] = snack
    if snack:
        total += snack["kcal"]
    return {"date": date_str, "company": company, "meals": meals, "budgets": budgets, "total": total, "target": target, "protein": protein,
            "left": target - total if target > 0 else 0}
