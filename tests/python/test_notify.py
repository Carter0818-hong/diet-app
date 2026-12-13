import json
import os
import unittest
from datetime import datetime, timedelta, timezone

from helpers import ROOT, load_data, load_menus
from notify import (TELEGRAM_MAX, build_message, daily_slots, due_slots, item_text, messages_at, parse_config,
                    plan_for, seoul_clock)
from diet_plan import plan_day, js_round, is_excluded, shopping_list, shopping_text, similar_menu
from goal import goal_plan

DATA = load_data()
MENUS = load_menus()
KST = timezone(timedelta(hours=9))


def kst(s):
    return int(datetime.fromisoformat(s).replace(tzinfo=KST).timestamp() * 1000)


def kinds(cfg, s):
    return sorted(x["kind"] for x in due_slots(cfg, kst(s))["slots"])


class ClockTest(unittest.TestCase):
    def test_utc_to_seoul(self):
        ms = int(datetime(2026, 12, 11, 22, 0, tzinfo=timezone.utc).timestamp() * 1000)
        self.assertEqual(seoul_clock(ms), {"date": "2026-12-12", "month": 12, "minutes": 420})
        ms = int(datetime(2026, 12, 31, 15, 0, tzinfo=timezone.utc).timestamp() * 1000)
        self.assertEqual(seoul_clock(ms), {"date": "2027-01-01", "month": 1, "minutes": 0})

    def test_default_times(self):
        cfg = parse_config(None)
        self.assertEqual(kinds(cfg, "2026-12-12T07:00"), ["morning"])
        self.assertEqual(kinds(cfg, "2026-12-12T12:00"), ["lunch"])  # 12월 짝수
        self.assertEqual(kinds(cfg, "2026-12-12T11:30"), [])
        self.assertEqual(kinds(cfg, "2027-01-05T11:30"), ["lunch"])  # 1월 홀수
        self.assertEqual(kinds(cfg, "2027-01-05T12:00"), [])
        self.assertEqual(kinds(cfg, "2027-02-05T12:00"), ["lunch"])
        self.assertEqual(kinds(cfg, "2027-03-05T11:30"), ["lunch"])
        self.assertEqual(kinds(cfg, "2026-12-12T19:00"), ["dinner"])
        self.assertEqual(kinds(cfg, "2026-12-12T20:00"), ["plan"])
        self.assertEqual(kinds(cfg, "2026-12-13T00:00"), ["bed"])
        self.assertEqual(kinds(cfg, "2026-12-12T14:00"), ["water"])
        self.assertEqual(kinds(cfg, "2026-12-12T13:05"), [])

    def test_once_per_day(self):
        cfg = parse_config(None)
        base = kst("2026-12-14T00:00")
        all_slots = [s["kind"] for m in range(0, 1440, 5) for s in due_slots(cfg, base + m * 60000)["slots"]]
        self.assertEqual(all_slots.count("lunch"), 1)
        self.assertEqual(len(all_slots), 11)  # 아침1 점심1 저녁1 내일계획1 취침1 물6

    def test_plan_time_setting_and_old_config(self):
        cfg = parse_config({"schedule": {"plan": "21:30"}})
        self.assertEqual(kinds(cfg, "2026-12-12T21:30"), ["plan"])
        self.assertEqual(kinds(cfg, "2026-12-12T20:00"), [])
        old = parse_config({"v": 1, "schedule": {"wake": "07:00", "dinner": "19:00"}})  # plan 필드 없는 예전 설정
        self.assertEqual(old["schedule"]["plan"], "20:00")
        self.assertEqual(kinds(old, "2026-12-12T20:00"), ["plan"])
        bad = parse_config({"schedule": {"plan": "25:00"}})
        self.assertEqual(bad["schedule"]["plan"], "20:00")

    def test_not_multiple_of_five(self):
        cfg = parse_config({"schedule": {"dinner": "19:07"}})
        self.assertEqual(kinds(cfg, "2026-12-12T19:05"), [])
        self.assertEqual(kinds(cfg, "2026-12-12T19:10"), ["dinner"])

    def test_lunch_by_month_setting(self):
        cfg = parse_config({"schedule": {"lunchByMonth": ["12:30"] * 12}})
        self.assertEqual(kinds(cfg, "2027-01-05T12:30"), ["lunch"])
        lunch = [s for s in daily_slots(cfg, 1) if s["kind"] == "lunch"][0]
        self.assertEqual(lunch["minutes"], 750)


class MessageTest(unittest.TestCase):
    def setUp(self):
        with open(os.path.join(ROOT, "docs", "telegram-config-sample.json"), encoding="utf-8") as f:
            self.sample = json.load(f)
        self.sample.pop("goal")  # 목표 없이 권장 칼로리만 쓰는 경우

    def test_morning_matches_plan(self):
        cfg = parse_config(json.dumps(self.sample))
        p = plan_day("2026-12-14", [*MENUS, *cfg["customMenus"]], target=cfg["targetKcal"], dislikes=cfg["dislikes"],
                     workdays=cfg["schedule"]["workdays"], pinned=cfg["pinned"].get("2026-12-14"), prefs=cfg["mealPrefs"])
        msg = build_message("morning", "2026-12-14", cfg, DATA)
        self.assertIn("물 목표 2,600ml", msg)
        self.assertIn("12월 14일 (월)", msg)
        self.assertIn(f"계획 섭취 {p['total']:,}kcal (추천 식단 합계)", msg)
        for k in ("breakfast", "lunch", "dinner", "snack"):
            m = p["meals"][k]
            for it in m["items"]:  # 음식 하나하나의 양과 칼로리
                self.assertIn(f"   - {item_text(it)}", msg)
        self.assertIn("• 아침 (평일 고정) 약 230kcal", msg)
        self.assertIn("   - 두유 1팩(190ml) 125kcal", msg)
        lunch = build_message("lunch", "2026-12-14", cfg, DATA)
        self.assertIn("(회사)", lunch)
        self.assertIn(f"합계 약 {p['meals']['lunch']['kcal']:,}kcal", lunch)
        for it in p["meals"]["lunch"]["items"]:
            self.assertIn(f"- {item_text(it)}", lunch)
        dinner = build_message("dinner", "2026-12-14", cfg, DATA)
        self.assertIn(f"합계 약 {p['meals']['dinner']['kcal']:,}kcal", dinner)
        self.assertNotIn("내일", dinner)  # 19:00은 오늘 저녁만
        for w in ("고등어", "달걀", "실제", "먹은"):
            self.assertNotIn(w, msg + lunch + dinner)

    def test_energy_lines_without_goal(self):
        cfg = parse_config({**self.sample, "bmr": 1500, "bmrFormula": "katch", "tdee": 2100})
        p = plan_for("2026-12-14", cfg, DATA)
        msg = build_message("morning", "2026-12-14", cfg, DATA)
        self.assertIn("기초대사량 1,500kcal (Katch-McArdle", msg)
        self.assertIn("유지 칼로리 2,100kcal", msg)
        self.assertIn(f"예상 순 적자 약 {2100 - p['total']:,}kcal", msg)
        old = build_message("morning", "2026-12-14", parse_config(self.sample), DATA)  # 예전 설정: 줄 생략
        self.assertNotIn("기초대사량", old)
        self.assertNotIn("유지 칼로리", old)
        self.assertNotIn("순 적자", old)

    def test_plan_message_is_next_day(self):
        cfg = parse_config(self.sample)
        for today, tomorrow, label, day in [("2026-12-31", "2027-01-01", "1월 1일 (금)", "평일"),
                                            ("2027-01-31", "2027-02-01", "2월 1일 (월)", "평일"),
                                            ("2026-12-11", "2026-12-12", "12월 12일 (토)", "주말·쉬는 날"),
                                            ("2027-02-28", "2027-03-01", "3월 1일 (월)", "평일")]:
            msg = build_message("plan", today, cfg, DATA)
            self.assertTrue(msg.startswith(f"📋 내일 계획 · {label} ({day})"), msg[:40])
            p = plan_for(tomorrow, cfg, DATA)
            self.assertIn(f"계획 섭취 {p['total']:,}kcal", msg)
            for x in shopping_list(p):
                self.assertIn(f"  - {shopping_text(x)}", msg)
            for k in ("breakfast", "lunch", "dinner"):
                for it in p["meals"][k]["items"]:
                    self.assertIn(item_text(it), msg)
            self.assertLess(len(msg), TELEGRAM_MAX)
        # 20:00 슬롯이 실제로 내일 계획을 보낸다 (연말)
        msgs = messages_at(cfg, kst("2026-12-31T20:00"), DATA)
        self.assertEqual([(m["kind"], m["date"]) for m in msgs], [("plan", "2026-12-31")])
        self.assertIn("1월 1일 (금)", msgs[0]["text"])

    def test_plan_message_with_goal(self):
        with open(os.path.join(ROOT, "docs", "telegram-config-sample.json"), encoding="utf-8") as f:
            cfg = parse_config(json.load(f))
        msg = build_message("plan", "2026-12-13", cfg, DATA)  # 일요일 밤 → 월요일 계획
        g = goal_plan(cfg["goal"], "2026-12-14")
        p = plan_for("2026-12-14", cfg, DATA)
        ex = g["todayExercise"]
        self.assertTrue(ex)
        self.assertIn(f"🏃 내일 운동 (예상 소비 합계 약 {sum(x['gross'] for x in ex):,}kcal)", msg)
        for x in ex:
            self.assertIn(f"  - {x['label']} {x['minutes']}분 · 약 {x['gross']:,}kcal", msg)
        self.assertIn(f"권장 섭취 {g['target']:,}kcal · 계획 섭취 {p['total']:,}kcal", msg)
        self.assertIn(f"기초대사량 {g['bmr']:,}kcal", msg)
        self.assertIn(f"예상 순 적자 약 {g['tdee'] + sum(x['net'] for x in ex) - p['total']:,}kcal", msg)
        rest = build_message("plan", "2026-12-12", cfg, DATA)  # 토요일 밤 → 일요일(운동 요일 아님)
        self.assertIn("🏃 내일은 운동 쉬는 날", rest)
        self.assertIn("운동 소비 0kcal", rest)

    def test_message_length_all_kinds(self):
        with open(os.path.join(ROOT, "docs", "telegram-config-sample.json"), encoding="utf-8") as f:
            cfg = parse_config(json.load(f))
        start = datetime(2026, 12, 1).date()
        for i in range(60):
            d = (start + timedelta(days=i)).isoformat()
            for kind in ("morning", "lunch", "dinner", "plan", "water", "bed"):
                self.assertLess(len(build_message(kind, d, cfg, DATA)), TELEGRAM_MAX)

    def test_edited_values(self):
        cfg = parse_config({**self.sample, "mealPrefs": {"foodOverrides": {"soymilk": {"kcal": 140, "p": 8}}}})
        msg = build_message("morning", "2026-12-14", cfg, DATA)
        self.assertIn("두유 1팩(190ml) 140kcal (직접 입력한 값)", msg)
        self.assertIn("• 아침 (평일 고정) 약 245kcal", msg)

    def test_water_and_bed(self):
        cfg = parse_config({"waterGoalMl": 2400})
        msgs = messages_at(cfg, kst("2026-12-13T00:00"), DATA)
        self.assertEqual([(m["kind"], m["date"]) for m in msgs], [("bed", "2026-12-12")])
        self.assertIn("이번에 약 400ml", build_message("water", "2026-12-12", cfg, DATA))

    def test_no_target(self):
        cfg = parse_config(None)
        self.assertIn("앱에서 내 정보 입력", build_message("morning", "2026-12-12", cfg, DATA))

    def test_bad_config(self):
        with self.assertRaises(ValueError):
            parse_config("{bad")
        cfg = parse_config({"schedule": {"wake": "99:00", "lunchByMonth": ["10:00", "x"], "workdays": [1, 9]}, "targetKcal": -5,
                            "mealPrefs": {"lunchKcal": 99999, "weekdayBreakfast": "<x>", "foodOverrides": {"soymilk": {"kcal": -3}}}})
        self.assertEqual(cfg["schedule"]["wake"], "07:00")
        self.assertEqual(cfg["schedule"]["lunchByMonth"][:3], ["10:00", "12:00", "11:30"])
        self.assertEqual(cfg["schedule"]["workdays"], [1])
        self.assertIsNone(cfg["targetKcal"])
        self.assertEqual(cfg["mealPrefs"]["lunchKcal"], 500)
        self.assertEqual(cfg["mealPrefs"]["weekdayBreakfast"], "bw01")
        self.assertEqual(cfg["mealPrefs"]["foodOverrides"], {})

    def test_config_has_no_secrets(self):
        self.assertFalse(any(k in json.dumps(self.sample).lower() for k in ("token", "chat")))


class SimpleMealTest(unittest.TestCase):
    def test_range_1200_2200(self):
        start = datetime(2026, 12, 1).date()
        for dislikes in ([], ["계란", "고등어", "우유"]):
            for target in range(1200, 2201, 20):
                for i in range(0, 60, 3):
                    d = (start + timedelta(days=i + target % 7)).isoformat()
                    p = plan_day(d, MENUS, target=target, dislikes=dislikes)
                    self.assertLessEqual(abs(p["total"] - target), target * 0.1, f"{target} {d} {p['total']}")
                    for m in p["meals"].values():
                        if m:
                            self.assertEqual(m["kcal"], sum(it["kcal"] for it in m["items"]))
                            self.assertLessEqual(m["kcal"], 950)

    def test_weekday_lunch_target(self):
        for lunch in (400, 500, 650):
            for d in ("2026-12-14", "2026-12-15", "2026-12-16", "2026-12-17", "2026-12-18"):
                p = plan_day(d, MENUS, target=1900, prefs={"lunchKcal": lunch})
                self.assertLessEqual(abs(p["meals"]["lunch"]["kcal"] - lunch), lunch * 0.1, (d, lunch))
                self.assertEqual(p["meals"]["breakfast"]["id"], "bw01")
            sat = plan_day("2026-12-19", MENUS, target=1900, prefs={"lunchKcal": lunch})
            self.assertNotEqual(sat["meals"]["breakfast"]["id"], "bw01")

    def test_consecutive_days_differ(self):
        prev = None
        for i in range(366):
            p = plan_day((datetime(2026, 12, 1).date() + timedelta(days=i)).isoformat(), MENUS, target=1800)
            if prev:
                for k in ("lunch", "dinner"):
                    self.assertFalse(similar_menu(p["meals"][k], prev["meals"][k]), (p["date"], k))
            prev = p

    def test_no_cooked_dishes(self):
        names = " ".join(m["name"] for m in MENUS)
        for w in ("국", "찌개", "조림", "볶음", "탕"):
            self.assertNotIn(w, names)


class PlanTest(unittest.TestCase):
    def test_js_round(self):
        self.assertEqual(js_round(34.5), 35)
        self.assertEqual(js_round(-0.5), 0)
        self.assertEqual(round(34.5), 34)  # 그래서 js_round가 필요

    def test_synonyms(self):
        self.assertTrue(is_excluded({"name": "삶은 달걀", "items": []}, ["계란"]))
        self.assertTrue(is_excluded({"name": "x", "items": [{"food": "제육(돼지고기 수육)", "label": "1접시"}]}, ["돼지 고기"]))

    def test_menus_copy_in_sync(self):
        import menus_data
        from build_menus import menus_module
        with open(os.path.join(ROOT, "data", "menus.json"), encoding="utf-8") as a, open(os.path.join(ROOT, "worker", "src", "menus_data.py"), encoding="utf-8") as b:
            text = a.read()
            self.assertEqual(b.read(), menus_module(text), "tools/build_menus.py를 다시 실행하세요")
        self.assertEqual(menus_data.DATA, json.loads(text))


if __name__ == "__main__":
    unittest.main()
