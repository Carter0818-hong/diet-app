"""텔레그램 알림: 언제 무엇을 보낼지 정하는 순수 함수들 (tests/python/test_notify.py).

앱과 같은 메뉴 데이터(menus_data.py = data/menus.json과 같은 JSON)와 같은 식단 로직(diet_plan.py = js/plan.js 이식)을 쓴다.
발송기는 사용자가 앱에 기록한 실제 섭취를 모른다. 그래서 칼로리는 모두 '권장' 또는 '계획(추천 식단 합계)'으로만 쓴다.
"""
import json
import re
from datetime import datetime, timedelta, timezone

from diet_plan import js_round, normalize_prefs, out_of_range, parse_date, plan_day, shopping_list, shopping_text
from goal import goal_plan
from menus import expand_menus, normalize_overrides

SEOUL = timezone(timedelta(hours=9))  # Asia/Seoul, 서머타임 없음
CRON_STEP_MIN = 5  # wrangler.toml의 "*/5 * * * *"
MEAL_LABEL = {"breakfast": "아침", "lunch": "점심", "dinner": "저녁", "snack": "간식"}
WEEKDAY_KO = ["일", "월", "화", "수", "목", "금", "토"]
TELEGRAM_MAX = 4096  # sendMessage text 최대 길이
BMR_FORMULA = {"mifflin": "Mifflin-St Jeor", "katch": "Katch-McArdle"}
_TIME = re.compile(r"^([01]?\d|2[0-4]):([0-5]\d)$")


def default_schedule():
    return {
        "wake": "07:00",
        "lunchByMonth": ["11:30" if (i + 1) % 2 == 1 else "12:00" for i in range(12)],
        "dinner": "19:00",
        "bed": "24:00",
        "plan": "20:00",
        "water": ["09:30", "11:00", "14:00", "15:30", "17:00", "21:00"],
        "workdays": [1, 2, 3, 4, 5],
    }


def is_valid_time(s):
    m = _TIME.match(str(s or "").strip())
    return bool(m) and not (int(m.group(1)) == 24 and int(m.group(2)) != 0)


def to_minutes(s):
    h, m = (int(x) for x in str(s).strip().split(":"))
    return h * 60 + m


def seoul_clock(ms):
    """UTC 밀리초 -> 서울 날짜·달·하루 중 분"""
    d = datetime.fromtimestamp(ms / 1000, tz=SEOUL)
    return {"date": d.strftime("%Y-%m-%d"), "month": d.month, "minutes": d.hour * 60 + d.minute}


def add_days(date_str, n):
    return (parse_date(date_str) + timedelta(days=n)).isoformat()


def format_ko(date_str):
    d = parse_date(date_str)
    return f"{d.month}월 {d.day}일 ({WEEKDAY_KO[(d.weekday() + 1) % 7]})"


def parse_config(raw):
    """앱의 '텔레그램 발송기용 설정 복사' JSON을 정리한다. 이상한 값은 기본값으로."""
    c = {}
    if raw:
        if isinstance(raw, dict):
            c = raw
        else:
            try:
                c = json.loads(raw)
            except ValueError as e:
                raise ValueError("CONFIG가 JSON 형식이 아니에요") from e
    if not isinstance(c, dict):
        c = {}
    d = default_schedule()
    s = c.get("schedule") if isinstance(c.get("schedule"), dict) else {}

    def t(v, default):
        return v if is_valid_time(v) else default

    lunch = s.get("lunchByMonth") if isinstance(s.get("lunchByMonth"), list) else []

    def num(v):
        try:
            v = float(v)
        except (TypeError, ValueError):
            return None
        return v if v > 0 else None

    target = num(c.get("targetKcal"))
    water = num(c.get("waterGoalMl"))
    mp = c.get("mealPrefs") if isinstance(c.get("mealPrefs"), dict) else {}
    return {
        "bmr": int(num(c.get("bmr"))) if num(c.get("bmr")) else None,
        "bmrFormula": c.get("bmrFormula") if c.get("bmrFormula") in BMR_FORMULA else None,
        "tdee": int(num(c.get("tdee"))) if num(c.get("tdee")) else None,
        "mealPrefs": {**normalize_prefs(mp), "foodOverrides": normalize_overrides(mp.get("foodOverrides"))},
        "targetKcal": int(target) if target else None,
        "waterGoalMl": int(water) if water else None,
        "schedule": {
            "wake": t(s.get("wake"), d["wake"]),
            "lunchByMonth": [t(lunch[i] if i < len(lunch) else None, x) for i, x in enumerate(d["lunchByMonth"])],
            "dinner": t(s.get("dinner"), d["dinner"]),
            "bed": t(s.get("bed"), d["bed"]),
            # 다음 날 계획 알림. 이 항목이 없는 예전 CONFIG도 20:00에 보낸다.
            "plan": t(s.get("plan"), d["plan"]),
            "water": [w for w in s["water"] if is_valid_time(w)] if isinstance(s.get("water"), list) else d["water"],
            "workdays": [int(x) for x in s["workdays"] if str(x).isdigit() and 0 <= int(x) <= 6] if isinstance(s.get("workdays"), list) else d["workdays"],
        },
        "dislikes": [x for x in c.get("dislikes") or [] if isinstance(x, str)],
        "customMenus": [m for m in c.get("customMenus") or [] if isinstance(m, dict) and m.get("name") and m.get("meal") and (num(m.get("kcal")) or 0) > 0],
        "pinned": c.get("pinned") if isinstance(c.get("pinned"), dict) else {},
        "goal": _parse_goal(c.get("goal")),
    }


GOAL_KEYS = ["sex", "age", "heightCm", "activity", "weightKg", "weightDate", "goalKg", "goalDate", "planMode", "exercise", "bodyFatPct"]


def _parse_goal(g):
    """앱이 복사한 목표 계획 입력. 계산에 필요한 값이 모자라면 None (그러면 targetKcal을 쓴다)."""
    if not isinstance(g, dict):
        return None
    out = {k: g.get(k) for k in GOAL_KEYS}
    return out if goal_plan(out, "2000-01-01") else None


def goal_for(date_str, cfg):
    return goal_plan(cfg["goal"], date_str) if cfg.get("goal") else None


def daily_slots(cfg, month):
    """그날 보낼 알림 [{kind, minutes}] (24:00은 0분)"""
    sc = cfg["schedule"]
    slots = [
        {"kind": "morning", "minutes": to_minutes(sc["wake"]) % 1440},
        {"kind": "lunch", "minutes": to_minutes(sc["lunchByMonth"][month - 1]) % 1440},
        {"kind": "dinner", "minutes": to_minutes(sc["dinner"]) % 1440},
        {"kind": "bed", "minutes": to_minutes(sc["bed"]) % 1440},
        {"kind": "plan", "minutes": to_minutes(sc["plan"]) % 1440},
    ]
    slots += [{"kind": "water", "minutes": to_minutes(w) % 1440} for w in sc["water"]]
    return slots


def due_slots(cfg, scheduled_ms):
    """cron 실행 시각에 보낼 알림: 알림 시각이 지금부터 5분 안쪽으로 지난 것.
    5분 단위가 아닌 시간은 다음 실행 때 나간다."""
    now = seoul_clock(scheduled_ms)
    slots = [s for s in daily_slots(cfg, now["month"]) if (now["minutes"] - s["minutes"]) % 1440 < CRON_STEP_MIN]
    return {**now, "slots": slots}


def menus_for(cfg, data):
    """앱과 같은 메뉴 목록: 간단식 조합(두유·요프로 값 고친 것 반영) + 내 메뉴"""
    return [*expand_menus(data, cfg["mealPrefs"]["foodOverrides"]), *cfg["customMenus"]]


def plan_for(date_str, cfg, data, goal=None):
    goal = goal or goal_for(date_str, cfg)
    target = goal["target"] if goal else cfg["targetKcal"]
    return plan_day(
        date_str,
        menus_for(cfg, data),
        target=target or 1800,
        protein=bool(goal and goal["protein"]),
        dislikes=cfg["dislikes"],
        workdays=cfg["schedule"]["workdays"],
        pinned=cfg["pinned"].get(date_str) or {},
        prefs=cfg["mealPrefs"],
    )


def item_text(it):
    """'두유 1팩(190ml) 125kcal', '바나나 100g 77kcal' (앱 화면과 같은 표기)"""
    if isinstance(it, str):
        return it
    label = it["label"]
    amount = "" if label.endswith(("g", "ml")) else f"({it['amount']:,}{it['unit']})"
    edited = " (직접 입력한 값)" if it.get("edited") else ""
    return f"{it['food']} {label}{amount} {it['kcal']:,}kcal{edited}"


def _menu_lines(m, indent="  "):
    if not m:
        return [f"{indent}(조건에 맞는 메뉴 없음)"]
    lines = [f"{indent}합계 약 {m['kcal']:,}kcal" + (f" · 단백질 {m['p']:g}g" if m.get("p") is not None else "")]
    for it in m.get("items") or []:
        lines.append(f"{indent}- {item_text(it)}")
    if m.get("custom"):
        lines.append(f"{indent}(내 메뉴: {m['name']}, 칼로리 직접 입력)")
    if m.get("tip"):
        lines.append(f"{indent}💡 {m['tip']}")
    return lines


def _kg(x):
    return f"{js_round(x * 10) / 10:g}kg"


# 목표일 우선 경고 (출처 링크는 앱 출처 화면과 같다)
PRIORITY_WARN = [
    "⚠️ 빠른 감량은 근육 손실·담석 위험이 커질 수 있어요. 근력 운동과 단백질을 챙기세요.",
    "⚠️ 운동 중 가슴 통증·숨쉬기 힘듦·식은땀·어지럼·메스꺼움·심한 관절 통증이 있으면 바로 멈추고 의사와 상의하세요.",
    "출처: niddk.nih.gov(담석) · pmc.ncbi.nlm.nih.gov/articles/PMC10552824(근육) · aafp.org(운동 중단 증상)",
]


def goal_lines(goal):
    """목표 요약 (앱의 목표 화면과 같은 계산)"""
    lines = []
    head = f"🎯 {goal['dday']} " if goal["dday"] else "🎯 "
    when = f"목표일 {format_ko(goal['goalDate'])} · " if goal["goalDate"] else ""
    lines.append(f"{head}{when}현재 {_kg(goal['weightKg'])} → 목표 {_kg(goal['goalKg'])}")
    st = goal["status"]
    if st == "unsafe":
        lines.append(f"⚠️ 목표일은 안전 범위를 넘어요. 안전한 최대 속도로 목표일에 약 {_kg(goal['weightAtGoalDate'])}, 목표 체중은 {format_ko(goal['reachDate'])}쯤")
    elif st == "hard":
        lines.append(f"💪 빡세게: 주 {goal['kgPerWeek']:g}kg, 목표 체중은 {format_ko(goal['reachDate'])}쯤")
    elif st in ("priority", "priorityShort"):
        walk = f" + 매일 걷기 {goal['walkMinutes']}분" if goal["walkMinutes"] else ""
        if st == "priority":
            lines.append(f"⏱ 목표일 우선: 주 {goal['kgPerWeek']:g}kg, 섭취 {goal['target']:,}kcal{walk} + 운동 최대치")
        else:
            reach = f", 목표 체중은 {format_ko(goal['reachDate'])}쯤" if goal["reachDate"] else ""
            lines.append(f"⏱ 목표일 우선: 가장 센 계획으로도 목표일에 약 {_kg(goal['weightAtGoalDate'])}{reach}")
        lines += PRIORITY_WARN
    elif st in ("today", "passed"):
        lines.append("📅 " + ("오늘이 목표일이에요." if st == "today" else f"목표일이 {-goal['daysLeft']}일 지났어요.") + " 앱에서 새 목표일을 정해 주세요.")
    elif st == "reached":
        lines.append("🎉 목표 체중이에요. 유지 칼로리로 계산해요.")
    if goal["weeks"]:
        lines.append(f"이번 주 목표 {_kg(goal['weeks'][0]['kg'])}")
    return lines


def exercise_lines(goal, when="오늘"):
    """운동 루틴 (종류·시간·동작, 항목별/합계 예상 소비)"""
    ex = goal["todayExercise"]
    if not ex:
        return [f"🏃 {when}은 운동 쉬는 날"]
    gross = sum(x["gross"] for x in ex)
    lines = [f"🏃 {when} 운동 (예상 소비 합계 약 {gross:,}kcal)"]
    lines += [f"  - {x['label']} {x['minutes']}분 · 약 {x['gross']:,}kcal" for x in ex]
    if goal.get("lowImpact"):
        lines.append("  (BMI 30 이상이라 달리기·점프 대신 관절 충격이 적은 운동으로 짰어요)")
    return lines


def energy_lines(goal, cfg, plan):
    """권장·계획 섭취, 기초대사량, 유지 칼로리, 운동 소비, 순 적자.
    발송기는 실제로 먹은 양을 모르므로 섭취는 '계획'(추천 식단 합계)으로만 쓴다."""
    target = goal["target"] if goal else cfg["targetKcal"]
    bmr = goal["bmr"] if goal else cfg["bmr"]
    formula = goal["bmrFormula"] if goal else cfg["bmrFormula"]
    tdee = goal["tdee"] if goal else cfg["tdee"]
    lines = []
    if target:
        lines.append(f"권장 섭취 {target:,}kcal · 계획 섭취 {plan['total']:,}kcal (추천 식단 합계)")
    else:
        lines.append(f"계획 섭취 {plan['total']:,}kcal (추천 식단 합계)")
    if bmr:
        lines.append(f"기초대사량 {bmr:,}kcal" + (f" ({BMR_FORMULA[formula]})" if formula in BMR_FORMULA else ""))
    if tdee:
        lines.append(f"유지 칼로리 {tdee:,}kcal (운동 제외 평소 생활)")
    if goal:
        ex = goal["todayExercise"]
        gross = sum(x["gross"] for x in ex)
        net = sum(x["net"] for x in ex)
        lines.append(f"운동 소비 약 {gross:,}kcal" if ex else "운동 소비 0kcal (쉬는 날)")
        lines.append(f"예상 순 적자 약 {tdee + net - plan['total']:,}kcal (유지 + 운동 − 계획 섭취, 운동은 쉬는 몫을 뺀 값)")
    elif tdee:
        lines.append(f"예상 순 적자 약 {tdee - plan['total']:,}kcal (유지 − 계획 섭취, 운동 제외)")
    if out_of_range(plan):
        lines.append(f"⚠️ 계획 섭취가 권장과 10% 넘게 달라요. 앱 식단 화면에서 점심 목표나 메뉴를 바꿔 보세요.")
    return lines


def _meals_lines(plan):
    lines = []
    for k in ["breakfast", "lunch", "dinner", "snack"]:
        m = plan["meals"][k]
        if not m:
            continue
        tag = " (평일 고정)" if k == "breakfast" and plan.get("fixedBreakfast") else (" (회사)" if k == "lunch" and plan["company"] else "")
        lines.append(f"• {MEAL_LABEL[k]}{tag} 약 {m['kcal']:,}kcal")
        lines += [f"   - {item_text(it)}" for it in m.get("items") or []]
    return lines


def plan_message(date_str, cfg, data):
    """다음 날 전체 계획 (전날 plan 시각, 기본 20:00)"""
    goal = goal_for(date_str, cfg)
    plan = plan_for(date_str, cfg, data, goal)
    day = "평일" if plan["company"] else "주말·쉬는 날"
    lines = [f"📋 내일 계획 · {format_ko(date_str)} ({day})", *energy_lines(goal, cfg, plan), "", "🍽 식단"]
    lines += _meals_lines(plan)
    lines.append("")
    if goal:
        lines += exercise_lines(goal, "내일")
        if goal.get("priority"):
            lines += PRIORITY_WARN
        lines.append("")
    shop = shopping_list(plan)
    if shop:
        lines.append("🛒 준비할 것")
        lines += [f"  - {shopping_text(x)}" for x in shop]
    lines.append("칼로리는 식약처 영양성분 데이터 값이에요. 제품마다 다를 수 있어 포장 표시를 확인하세요.")
    return "\n".join(lines)


def intake_line(logs, date_str, when="오늘"):
    """앱이 동기화한 그날 기록(섭취 kcal·물)이 있을 때만 한 줄. 없으면 None.
    동기화 값이 있을 때만 '기록한 섭취'를 쓴다 (그 밖에는 실제 섭취를 모르므로 '계획'만 쓴다)."""
    v = (logs or {}).get(date_str)
    if not v:
        return None
    parts = []
    if "kcal" in v:
        parts.append(f"섭취 {v['kcal']:,}kcal")
    if "waterMl" in v:
        parts.append(f"물 {v['waterMl']:,}ml")
    return f"📝 {when} 앱에 기록한 {' · '.join(parts)} (마지막 동기화 기준)" if parts else None


def build_message(kind, date_str, cfg, data, logs=None):
    if kind == "plan":
        msg = plan_message(add_days(date_str, 1), cfg, data)
        line = intake_line(logs, date_str)
        return f"{line}\n{msg}" if line else msg
    goal = goal_for(date_str, cfg)
    plan = plan_for(date_str, cfg, data, goal)
    water = f"{cfg['waterGoalMl']:,}ml" if cfg["waterGoalMl"] else "앱에서 확인"
    if kind == "morning":
        target_kcal = goal["target"] if goal else cfg["targetKcal"]
        lines = [f"☀️ {format_ko(date_str)} 좋은 아침이에요",
                 f"물 목표 {water}" if target_kcal else f"권장 칼로리 (앱에서 내 정보 입력 후 설정 복사) · 물 목표 {water}",
                 *(goal_lines(goal) if goal else []),
                 *energy_lines(goal, cfg, plan),
                 *(exercise_lines(goal) if goal else []),
                 f"오늘 추천 식단{' (회사 가는 날)' if plan['company'] else ''}",
                 *_meals_lines(plan),
                 "칼로리는 식약처 영양성분 데이터 값이에요. 제품마다 다를 수 있어 포장 표시를 확인하세요."]
        return "\n".join(lines)
    if kind in ("lunch", "dinner"):
        head = f"🍱 점심 시간이에요{' (회사)' if plan['company'] else ''}" if kind == "lunch" else "🍲 저녁 시간이에요"
        line = intake_line(logs, date_str, "지금까지") if kind == "dinner" else None
        return "\n".join([head, *_menu_lines(plan["meals"][kind]), *([line] if line else [])])
    if kind == "water":
        n = len(cfg["schedule"]["water"]) or 1
        each = js_round(cfg["waterGoalMl"] / n / 50) * 50 if cfg["waterGoalMl"] else None
        return f"💧 물 마실 시간이에요{f' · 이번에 약 {each}ml (하루 {water})' if each else ''}"
    if kind == "bed":
        line = intake_line(logs, date_str)
        return "🌙 잘 시간이에요. 오늘 기록을 마무리하고 푹 자요." + (f"\n{line}" if line else "")
    return ""


def messages_at(cfg, scheduled_ms, data, logs=None):
    due = due_slots(cfg, scheduled_ms)
    out = []
    for s in due["slots"]:
        # 자정(24:00) 알림은 날짜가 막 바뀐 뒤라 전날 기준
        d = add_days(due["date"], -1) if s["kind"] == "bed" and s["minutes"] == 0 else due["date"]
        out.append({"kind": s["kind"], "date": d, "text": build_message(s["kind"], d, cfg, data, logs)})
    return out
