"""목표일 감량 계획과 운동 계획의 Python판. 앱의 js/calc.js, js/exercise.js, js/goal.js와 같은 결과를 내야 한다.

tests/python/test_parity.py가 JS판과 결과를 비교한다. JS를 고치면 이 파일도 같이 고친다.
계산 방식 설명은 js/goal.js, js/exercise.js 첫머리 참고.
"""
import math
from datetime import timedelta

from diet_plan import day_number, js_round, parse_date, weekday

# ---- calc.js ----
ACTIVITY = {"sedentary": 1.2, "light": 1.375, "moderate": 1.55, "active": 1.725, "very": 1.9}
MIN_KCAL = {"male": 1500, "female": 1200}
MAX_DEFICIT = 500
MAX_DEFICIT_RATIO = 0.2
KCAL_PER_KG = 7700
GOAL_TOLERANCE_KG = 0.5
GAIN_SURPLUS = 250


def _num(v):
    try:
        n = float(v)
    except (TypeError, ValueError):
        return math.nan
    return n if math.isfinite(n) else math.nan


BODY_FAT_MIN, BODY_FAT_MAX = 3, 70


def body_fat_pct(p):
    b = _num(p.get("bodyFatPct"))
    return b if BODY_FAT_MIN <= b <= BODY_FAT_MAX else math.nan


def bmr_formula(p):
    return "katch" if math.isfinite(body_fat_pct(p)) else "mifflin"


def bmr(p):
    """체지방률이 있으면 Katch-McArdle(370 + 21.6 × 제지방량), 없으면 Mifflin-St Jeor"""
    w, h, a = _num(p.get("weightKg")), _num(p.get("heightCm")), _num(p.get("age"))
    if not (w > 0 and h > 0 and a > 0) or p.get("sex") not in ("male", "female"):
        return math.nan
    bf = body_fat_pct(p)
    if math.isfinite(bf):
        return 370 + 21.6 * w * (1 - bf / 100)
    return 10 * w + 6.25 * h - 5 * a + (5 if p["sex"] == "male" else -161)


def tdee(p):
    return bmr(p) * ACTIVITY.get(p.get("activity"), math.nan)


def daily_calories(p):
    """js/calc.js dailyCalories와 같은 계산 (목표일 없이 완만하게 줄일 때)"""
    t = tdee(p)
    goal = _num(p.get("goalKg"))
    if not math.isfinite(t) or not goal > 0:
        return None
    b = bmr(p)
    w = _num(p.get("weightKg"))
    floor = max(MIN_KCAL[p["sex"]], js_round(b))
    mode = "maintain"
    if w - goal > GOAL_TOLERANCE_KG:
        mode = "lose"
    elif goal - w > GOAL_TOLERANCE_KG:
        mode = "gain"
    target = t
    if mode == "lose":
        target = t - min(MAX_DEFICIT, t * MAX_DEFICIT_RATIO)
        if target < floor:
            target = min(floor, t)
    elif mode == "gain":
        target = t + GAIN_SURPLUS
    target = js_round(target / 10) * 10
    return {"bmr": js_round(b), "bmrFormula": bmr_formula(p), "tdee": js_round(t), "target": target, "mode": mode, "floor": floor}


# ---- exercise.js ----
EXERCISES = {
    "walk_brisk": ("빠르게 걷기", 4.8, "17200", "walk"),
    "walk": ("보통 걷기", 3.8, "17190", None),
    "jog": ("조깅", 7.5, "12020", "walk_brisk"),  # 충격이 큰 운동 (HIGH_IMPACT)
    "bike": ("실내 자전거", 6.8, "01200", "bike_easy"),
    "bike_easy": ("실내 자전거 (가볍게)", 5.0, "01216", None),
    "elliptical": ("일립티컬", 5.0, "02048", "bike_easy"),
    "swim": ("수영 (자유형, 천천히)", 5.8, "18240", "water_walk"),
    "water_walk": ("물속 걷기", 4.8, "18368", None),
    "strength": ("근력 운동 (기구·덤벨, 8~15회씩 여러 동작)", 3.5, "02054", "stretch"),
    "calisthenics": ("맨몸 근력 (스쿼트·런지·팔굽혀펴기)", 3.8, "02022", "sit_stand"),
    "sit_stand": ("의자에서 앉았다 일어서기", 2.8, "02340", None),
    "stretch": ("스트레칭", 2.3, "02101", None),
}
AEROBIC_CHOICES = ["walk_brisk", "walk", "jog", "bike", "elliptical", "swim", "water_walk"]
STRENGTH_CHOICES = ["strength", "calisthenics"]
# BMI 30 이상이면 기본 계획에서 빼고 빠르게 걷기로 바꾸는 운동 (달리기·점프류)
HIGH_IMPACT = {"jog"}
LOW_IMPACT_BMI = 30
STRENGTH_DAYS = 2
STRENGTH_MINUTES = 30


def default_exercise():
    return {"days": [1, 2, 3, 4, 5, 6], "sessionsMin": 3, "sessionsMax": 4, "minutesMin": 60, "minutesMax": 80,
            "aerobic": "walk_brisk", "strength": "strength", "easy": False}


def _is_int(v):
    return isinstance(v, int) and not isinstance(v, bool)


def normalize_exercise(raw):
    d = default_exercise()
    o = raw if isinstance(raw, dict) else {}

    def iv(v, lo, hi, default):
        return v if _is_int(v) and lo <= v <= hi else default

    days = d["days"]
    if isinstance(o.get("days"), list):
        days = []
        for x in o["days"]:
            if _is_int(x) and 0 <= x <= 6 and x not in days:
                days.append(x)
    s_min = iv(o.get("sessionsMin"), 1, 7, d["sessionsMin"])
    s_max = max(s_min, iv(o.get("sessionsMax"), 1, 7, d["sessionsMax"]))
    m_min = iv(o.get("minutesMin"), 10, 180, d["minutesMin"])
    m_max = max(m_min, iv(o.get("minutesMax"), 10, 180, d["minutesMax"]))
    return {"days": days, "sessionsMin": s_min, "sessionsMax": s_max,
            "minutesMin": m_min - m_min % 10, "minutesMax": m_max - m_max % 10,
            "aerobic": o.get("aerobic") if o.get("aerobic") in AEROBIC_CHOICES else d["aerobic"],
            "strength": o.get("strength") if o.get("strength") in STRENGTH_CHOICES else d["strength"],
            "easy": o.get("easy") is True}


def exercise_kcal(ex_id, minutes, kg):
    e = EXERCISES.get(ex_id)
    if not e or not kg > 0 or not minutes > 0:
        return 0, 0
    met = e[1]
    return js_round(met * kg * minutes / 60), js_round((met - 1) * kg * minutes / 60)


def exercise_levels(ex):
    avail = len(ex["days"])
    n_max = min(ex["sessionsMax"], avail)
    n_min = min(ex["sessionsMin"], n_max)
    out = [{"sessions": n, "minutes": m} for n in range(n_min, n_max + 1) if n > 0
           for m in range(ex["minutesMin"], ex["minutesMax"] + 1, 10) if m > 0]
    return sorted(out, key=lambda x: (x["sessions"] * x["minutes"], x["sessions"]))


def pick_days(days, n):
    s = sorted(set(days), key=lambda d: (d + 6) % 7)
    if n >= len(s):
        return s
    return [s[i * len(s) // n] for i in range(n)]


def week_exercise(ex, level, kg, low_impact=False):
    by_weekday = {d: [] for d in range(7)}
    if not level:
        return {"sessions": 0, "minutes": 0, "byWeekday": by_weekday, "weeklyGross": 0, "weeklyNet": 0}

    def swap(i):
        i = EXERCISES[i][3] if ex["easy"] and EXERCISES[i][3] else i
        return "walk_brisk" if low_impact and i in HIGH_IMPACT else i

    gross_sum = net_sum = 0
    for i, d in enumerate(pick_days(ex["days"], level["sessions"])):
        strength_day = i % 2 == 0 and i // 2 < STRENGTH_DAYS
        parts = []
        sm = min(STRENGTH_MINUTES, level["minutes"])
        if strength_day:
            parts.append((swap(ex["strength"]), sm))
        rest = level["minutes"] - (sm if strength_day else 0)
        if rest > 0:
            parts.append((swap(ex["aerobic"]), rest))
        for ex_id, minutes in parts:
            label, met, code, _ = EXERCISES[ex_id]
            g, n = exercise_kcal(ex_id, minutes, kg)
            by_weekday[d].append({"id": ex_id, "label": label, "minutes": minutes, "met": met, "code": code, "gross": g, "net": n})
            gross_sum += g
            net_sum += n
    return {"sessions": level["sessions"], "minutes": level["minutes"], "byWeekday": by_weekday,
            "weeklyGross": gross_sum, "weeklyNet": net_sum}


# ---- goal.js ----
MAX_KG_PER_WEEK = 1.0
MAX_DAILY_DEFICIT = math.floor(MAX_KG_PER_WEEK * KCAL_PER_KG / 7 + 0.5)
MAX_DIET_DEFICIT = 1000
PLAN_MODES = ["date", "hard", "priority"]
WALK_ID = "walk"  # 목표일 우선의 매일 걷기 (보통 걷기)
WALK_MAX_MIN = 90  # 매일 걷기 하루 최대 (앱이 정한 값)
DIET_STEP = 50
SIM_MAX_DAYS = 3 * 365
EPS = 1e-9


def _r1(x):
    return math.floor(x * 10 + 0.5) / 10


def add_days(s, n):
    return (parse_date(s) + timedelta(days=n)).isoformat()


def _valid_date(s):
    if not isinstance(s, str) or len(s) != 10:
        return False
    try:
        parse_date(s)
        return s[4] == "-" and s[7] == "-"
    except ValueError:
        return False


def dday_label(days_left):
    if days_left is None:
        return ""
    if days_left > 0:
        return f"D-{days_left}"
    if days_left == 0:
        return "D-day"
    return f"D+{-days_left}"


def _try_level(ex, level, kg, tdee_r, need, floor, low_impact=False):
    w = week_exercise(ex, level, kg, low_impact)
    ex_avg = w["weeklyNet"] / 7
    diet = min(max(need - ex_avg, 0), MAX_DIET_DEFICIT)
    intake = min(max(tdee_r - diet, floor), tdee_r)
    target = math.floor(intake / 10) * 10
    if tdee_r - target + ex_avg > MAX_DAILY_DEFICIT + EPS and target + 10 <= tdee_r:
        target += 10
    return {"w": w, "target": target, "total": tdee_r - target + ex_avg}


def _with_walk(w, walk_min, kg):
    if not walk_min:
        return w
    g, n = exercise_kcal(WALK_ID, walk_min, kg)
    label, met, code, _ = EXERCISES[WALK_ID]
    by_weekday = {d: [*w["byWeekday"][d], {"id": WALK_ID, "label": f"{label} (매일)", "minutes": walk_min, "met": met, "code": code,
                                            "gross": g, "net": n, "daily": True}] for d in range(7)}
    return {**w, "byWeekday": by_weekday, "walkMinutes": walk_min, "weeklyGross": w["weeklyGross"] + 7 * g, "weeklyNet": w["weeklyNet"] + 7 * n}


def simulate(p, today, kg, goal, target, ex, level, walk_min, low_impact, days):
    """체중이 줄면서 유지 칼로리·운동 소비가 줄어드는 것을 반영한 예측 (js/goal.js simulate)"""
    w = kg
    kg_at = None
    reach_day = None
    weeks = []
    d = 0
    while d < SIM_MAX_DAYS:
        t = daily_calories({**p, "weightKg": w})["tdee"]
        ex_net = week_exercise(ex, level, w, low_impact)["weeklyNet"] / 7 + (exercise_kcal(WALK_ID, walk_min, w)[1] if walk_min else 0)
        deficit = t - target + ex_net
        if not deficit > 0:
            break
        n = 7
        nxt = w - deficit * n / KCAL_PER_KG
        if kg_at is None and d + n >= days:
            kg_at = w - deficit * (days - d) / KCAL_PER_KG
        if reach_day is None and nxt <= goal:
            reach_day = d + math.ceil((w - goal) * KCAL_PER_KG / deficit)
        w = nxt
        if len(weeks) < 52 and (not weeks or weeks[-1]["kg"] > goal):
            weeks.append({"date": add_days(today, d + n), "kg": max(goal, _r1(w))})
        if reach_day is not None and kg_at is not None:
            break
        d += 7
    return {"weeks": weeks, "kgAt": w if kg_at is None else kg_at, "reachDay": reach_day}


def goal_plan(p, today):
    base = daily_calories(p)
    if not base:
        return None
    ex = normalize_exercise(p.get("exercise"))
    kg = _num(p.get("weightKg"))
    goal = _num(p.get("goalKg"))
    plan_mode = p.get("planMode") if p.get("planMode") in PLAN_MODES else "date"
    goal_date = p.get("goalDate") if _valid_date(p.get("goalDate")) else None
    days_left = day_number(goal_date) - day_number(today) if goal_date else None
    t = base["tdee"]
    levels = exercise_levels(ex)
    need = None
    floor = base["floor"]
    h = _num(p.get("heightCm")) / 100
    bmi = kg / (h * h)
    low_impact = bmi >= LOW_IMPACT_BMI

    def light():
        w = week_exercise(ex, levels[0] if levels else None, kg, low_impact)
        return {"w": w, "target": base["target"], "total": t - base["target"] + w["weeklyNet"] / 7}

    sim = None
    if base["mode"] == "lose" and plan_mode == "priority" and days_left is not None and days_left > 0:
        # 목표일 우선: 운동 최대치 + 식단(섭취 하한까지) + 매일 걷기
        floor = MIN_KCAL[p["sex"]]
        need = (kg - goal) * KCAL_PER_KG / days_left
        level = levels[-1] if levels else None
        max_diet = max(0, t - floor)
        tries = [(dd, 0) for dd in range(0, max_diet, DIET_STEP)] + [(max_diet, 0)] + [(max_diet, m) for m in range(10, WALK_MAX_MIN + 1, 10)]
        pick = None
        for dd, walk in tries:
            target = max(floor, math.floor((t - dd) / 10) * 10)
            sim = simulate(p, today, kg, goal, target, ex, level, walk, low_impact, days_left)
            w = _with_walk(week_exercise(ex, level, kg, low_impact), walk, kg)
            pick = {"w": w, "target": target, "total": t - target + w["weeklyNet"] / 7, "walk": walk}
            if sim["kgAt"] <= goal + EPS:
                break
        status = "priority" if sim["kgAt"] <= goal + EPS else "priorityShort"
    elif base["mode"] != "lose":
        status = "reached" if base["mode"] == "maintain" else "gain"
        pick = light()
    elif plan_mode == "hard" or (days_left is not None and days_left > 0):
        floor = MIN_KCAL[p["sex"]]
        if plan_mode == "hard":
            status, need = "hard", MAX_DAILY_DEFICIT
        else:
            need = (kg - goal) * KCAL_PER_KG / days_left
            status = "onTrack"
        r_need = min(need, MAX_DAILY_DEFICIT)
        pick = None
        for level in levels or [None]:
            pick = _try_level(ex, level, kg, t, r_need, floor, low_impact)
            if pick["total"] + EPS >= r_need:
                break
        if status == "onTrack" and pick["total"] + EPS < need:
            status = "unsafe"
    else:
        status = "noDate" if days_left is None else ("today" if days_left == 0 else "passed")
        pick = light()

    total = pick["total"]
    losing = base["mode"] == "lose" and total > 0
    reach_days = sim["reachDay"] if sim else (math.ceil((kg - goal) * KCAL_PER_KG / total) if losing else None)
    weeks = sim["weeks"] if sim else []
    if losing and not sim:
        for i in range(1, 53):
            w = max(goal, _r1(kg - total * 7 * i / KCAL_PER_KG))
            weeks.append({"date": add_days(today, 7 * i), "kg": w})
            if w <= goal:
                break
    suggest = None
    if status == "unsafe" or (status == "priorityShort" and reach_days is not None):
        suggest = add_days(today, reach_days)
    elif status in ("today", "passed"):
        hard = goal_plan({**p, "planMode": "hard"}, today)
        suggest = hard and hard["reachDate"]

    return {
        "today": today, "bmr": base["bmr"], "bmrFormula": base["bmrFormula"], "bmi": _r1(bmi), "lowImpact": low_impact, "tdee": t, "activityKcal": t - base["bmr"], "floor": floor,
        "mode": base["mode"], "planMode": plan_mode, "status": status, "goalKg": goal, "weightKg": kg,
        "goalDate": goal_date, "daysLeft": days_left, "dday": dday_label(days_left),
        "need": None if need is None else js_round(need),
        "target": pick["target"], "dietDeficit": t - pick["target"], "exercise": pick["w"],
        "exAvgNet": js_round(pick["w"]["weeklyNet"] / 7), "todayExercise": pick["w"]["byWeekday"][weekday(today)],
        "totalDeficit": js_round(total), "kgPerWeek": math.floor(total * 7 / KCAL_PER_KG * 100 + 0.5) / 100,
        "reachDate": None if reach_days is None else add_days(today, reach_days),
        "weightAtGoalDate": max(goal, _r1(sim["kgAt"])) if sim else (max(goal, _r1(kg - total * days_left / KCAL_PER_KG)) if losing and days_left and days_left > 0 else None),
        "weeks": weeks, "suggestDate": suggest,
        "walkMinutes": pick.get("walk", 0), "walkMax": WALK_MAX_MIN, "priority": bool(sim),
        "protein": plan_mode == "hard" or bool(sim),
    }
