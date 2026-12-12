"""텔레그램 알림: 언제 무엇을 보낼지 정하는 순수 함수들 (tests/python/test_notify.py).

앱과 같은 메뉴 데이터(menus_data.py = data/menus.json과 같은 JSON)와 같은 식단 로직(diet_plan.py = js/plan.js 이식)을 쓴다.
"""
import json
import re
from datetime import datetime, timedelta, timezone

from diet_plan import js_round, parse_date, plan_day
from goal import goal_plan

SEOUL = timezone(timedelta(hours=9))  # Asia/Seoul, 서머타임 없음
CRON_STEP_MIN = 5  # wrangler.toml의 "*/5 * * * *"
MEAL_LABEL = {"breakfast": "아침", "lunch": "점심", "dinner": "저녁", "snack": "간식"}
WEEKDAY_KO = ["일", "월", "화", "수", "목", "금", "토"]
_TIME = re.compile(r"^([01]?\d|2[0-4]):([0-5]\d)$")


def default_schedule():
    return {
        "wake": "07:00",
        "lunchByMonth": ["11:30" if (i + 1) % 2 == 1 else "12:00" for i in range(12)],
        "dinner": "19:00",
        "bed": "24:00",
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
    return {
        "targetKcal": int(target) if target else None,
        "waterGoalMl": int(water) if water else None,
        "schedule": {
            "wake": t(s.get("wake"), d["wake"]),
            "lunchByMonth": [t(lunch[i] if i < len(lunch) else None, x) for i, x in enumerate(d["lunchByMonth"])],
            "dinner": t(s.get("dinner"), d["dinner"]),
            "bed": t(s.get("bed"), d["bed"]),
            "water": [w for w in s["water"] if is_valid_time(w)] if isinstance(s.get("water"), list) else d["water"],
            "workdays": [int(x) for x in s["workdays"] if str(x).isdigit() and 0 <= int(x) <= 6] if isinstance(s.get("workdays"), list) else d["workdays"],
        },
        "dislikes": [x for x in c.get("dislikes") or [] if isinstance(x, str)],
        "customMenus": [m for m in c.get("customMenus") or [] if isinstance(m, dict) and m.get("name") and m.get("meal") and (num(m.get("kcal")) or 0) > 0],
        "pinned": c.get("pinned") if isinstance(c.get("pinned"), dict) else {},
        "goal": _parse_goal(c.get("goal")),
    }


GOAL_KEYS = ["sex", "age", "heightCm", "activity", "weightKg", "weightDate", "goalKg", "goalDate", "planMode", "exercise"]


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
    ]
    slots += [{"kind": "water", "minutes": to_minutes(w) % 1440} for w in sc["water"]]
    return slots


def due_slots(cfg, scheduled_ms):
    """cron 실행 시각에 보낼 알림: 알림 시각이 지금부터 5분 안쪽으로 지난 것.
    5분 단위가 아닌 시간은 다음 실행 때 나간다."""
    now = seoul_clock(scheduled_ms)
    slots = [s for s in daily_slots(cfg, now["month"]) if (now["minutes"] - s["minutes"]) % 1440 < CRON_STEP_MIN]
    return {**now, "slots": slots}


def plan_for(date_str, cfg, menus, goal=None):
    goal = goal or goal_for(date_str, cfg)
    target = goal["target"] if goal else cfg["targetKcal"]
    return plan_day(
        date_str,
        [*menus, *cfg["customMenus"]],
        target=target or 1800,
        protein=bool(goal and goal["protein"]),
        dislikes=cfg["dislikes"],
        workdays=cfg["schedule"]["workdays"],
        pinned=cfg["pinned"].get(date_str) or {},
    )


def portion_text(x):
    """1.5 -> '1.5', 2.0 -> '2' (앱 화면과 같은 표기)"""
    return f"{x:g}"


def _scaled(m):
    p = m.get("portion")
    return p is not None and p != 1


def _item_amount(it, portion):
    if portion is None or portion == 1:
        return it["label"]
    amount = f" ({it['amount']:,}{it.get('unit') or 'g'})" if it.get("amount") is not None else ""
    return f"{it['label']} ×{portion_text(portion)}{amount}"


def _menu_lines(m):
    if not m:
        return ["  (조건에 맞는 메뉴 없음)"]
    lines = [f"  {m['name']} · 약 {m['kcal']}kcal"]
    if _scaled(m):
        lines.append(f"  (양 {portion_text(m['portion'])}배 · 1배 기준 {m['baseKcal']}kcal)")
    for it in m.get("items") or []:
        lines.append(f"   - {it}" if isinstance(it, str) else f"   - {it['food']} {_item_amount(it, m.get('portion'))} ({it['kcal']}kcal)")
    if m.get("tip"):
        lines.append(f"   💡 {m['tip']}")
    return lines


def _kg(x):
    return f"{js_round(x * 10) / 10:g}kg"


def goal_lines(goal):
    """기상 알림의 목표·운동·섭취/소비 요약 (앱의 목표 화면과 같은 계산)"""
    lines = []
    head = f"🎯 {goal['dday']} " if goal["dday"] else "🎯 "
    when = f"목표일 {format_ko(goal['goalDate'])} · " if goal["goalDate"] else ""
    lines.append(f"{head}{when}현재 {_kg(goal['weightKg'])} → 목표 {_kg(goal['goalKg'])}")
    st = goal["status"]
    if st == "unsafe":
        lines.append(f"⚠️ 목표일은 안전 범위를 넘어요. 안전한 최대 속도로 목표일에 약 {_kg(goal['weightAtGoalDate'])}, 목표 체중은 {format_ko(goal['reachDate'])}쯤")
    elif st == "hard":
        lines.append(f"💪 빡세게: 주 {goal['kgPerWeek']:g}kg, 목표 체중은 {format_ko(goal['reachDate'])}쯤")
    elif st in ("today", "passed"):
        lines.append("📅 " + ("오늘이 목표일이에요." if st == "today" else f"목표일이 {-goal['daysLeft']}일 지났어요.") + " 앱에서 새 목표일을 정해 주세요.")
    elif st == "reached":
        lines.append("🎉 목표 체중이에요. 유지 칼로리로 계산해요.")
    week = f"이번 주 목표 {_kg(goal['weeks'][0]['kg'])} · " if goal["weeks"] else ""
    lines.append(f"{week}오늘 권장 섭취 {goal['target']:,}kcal")
    ex = goal["todayExercise"]
    gross = sum(x["gross"] for x in ex)
    net = sum(x["net"] for x in ex)
    if ex:
        lines.append("🏃 오늘 운동: " + " + ".join(f"{x['label']} {x['minutes']}분" for x in ex) + f" (약 {gross:,}kcal)")
    else:
        lines.append("🏃 오늘은 운동 쉬는 날")
    deficit = goal["tdee"] - goal["target"] + net
    lines.append(f"섭취·소비: 유지 {goal['tdee']:,} / 권장 섭취 {goal['target']:,} / 운동 소비 약 {gross:,} → 예상 순 적자 약 {deficit:,}kcal")
    return lines


def build_message(kind, date_str, cfg, menus):
    goal = goal_for(date_str, cfg)
    plan = plan_for(date_str, cfg, menus, goal)
    water = f"{cfg['waterGoalMl']:,}ml" if cfg["waterGoalMl"] else "앱에서 확인"
    if kind == "morning":
        target_kcal = goal["target"] if goal else cfg["targetKcal"]
        target = f"{target_kcal}kcal" if target_kcal else "(앱에서 내 정보 입력 후 설정 복사)"
        lines = [f"☀️ {format_ko(date_str)} 좋은 아침이에요", f"권장 칼로리 {target} · 물 목표 {water}",
                 *(goal_lines(goal) if goal else []),
                 f"오늘 추천 식단 (약 {plan['total']}kcal{', 회사 점심' if plan['company'] else ''})"]
        for k in ["breakfast", "lunch", "dinner", "snack"]:
            m = plan["meals"][k]
            if m:
                amount = f" ×{portion_text(m['portion'])}" if _scaled(m) else ""
                lines.append(f"• {MEAL_LABEL[k]}: {m['name']}{amount} ({m['kcal']}kcal)")
        lines.append("칼로리는 식약처 음식 영양성분 데이터로 계산한 추정치예요. ×1.5는 모든 재료 양을 1.5배로 먹는다는 뜻이에요.")
        return "\n".join(lines)
    if kind in ("lunch", "dinner"):
        head = f"🍱 점심 시간이에요{' (회사)' if plan['company'] else ''}" if kind == "lunch" else "🍲 저녁 시간이에요"
        extra = ["면류 국물은 남기고, 튀김보다 구이·찜·무침, 채소 반찬 먼저."] if kind == "lunch" and plan["company"] else []
        return "\n".join([head, *_menu_lines(plan["meals"][kind]), *extra])
    if kind == "water":
        n = len(cfg["schedule"]["water"]) or 1
        each = js_round(cfg["waterGoalMl"] / n / 50) * 50 if cfg["waterGoalMl"] else None
        return f"💧 물 마실 시간이에요{f' · 이번에 약 {each}ml (하루 {water})' if each else ''}"
    if kind == "bed":
        return "🌙 잘 시간이에요. 오늘 기록을 마무리하고 푹 자요."
    return ""


def messages_at(cfg, scheduled_ms, menus):
    due = due_slots(cfg, scheduled_ms)
    out = []
    for s in due["slots"]:
        # 자정(24:00) 알림은 날짜가 막 바뀐 뒤라 전날 기준
        d = add_days(due["date"], -1) if s["kind"] == "bed" and s["minutes"] == 0 else due["date"]
        out.append({"kind": s["kind"], "date": d, "text": build_message(s["kind"], d, cfg, menus)})
    return out
