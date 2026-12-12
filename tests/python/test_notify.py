import json
import os
import unittest
from datetime import datetime, timedelta, timezone

from helpers import ROOT, load_menus
from notify import (build_message, daily_slots, due_slots, messages_at, parse_config, seoul_clock)
from diet_plan import plan_day, js_round, is_excluded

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
        self.assertEqual(kinds(cfg, "2026-12-13T00:00"), ["bed"])
        self.assertEqual(kinds(cfg, "2026-12-12T14:00"), ["water"])
        self.assertEqual(kinds(cfg, "2026-12-12T13:05"), [])

    def test_once_per_day(self):
        cfg = parse_config(None)
        base = kst("2026-12-14T00:00")
        all_slots = [s["kind"] for m in range(0, 1440, 5) for s in due_slots(cfg, base + m * 60000)["slots"]]
        self.assertEqual(all_slots.count("lunch"), 1)
        self.assertEqual(len(all_slots), 10)  # 아침1 점심1 저녁1 취침1 물6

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

    def test_morning_matches_plan(self):
        cfg = parse_config(json.dumps(self.sample))
        p = plan_day("2026-12-14", [*MENUS, *cfg["customMenus"]], target=cfg["targetKcal"], dislikes=cfg["dislikes"],
                     workdays=cfg["schedule"]["workdays"], pinned=cfg["pinned"].get("2026-12-14"))
        msg = build_message("morning", "2026-12-14", cfg, MENUS)
        for k in ("breakfast", "lunch", "dinner"):
            self.assertIn(p["meals"][k]["name"], msg)
        self.assertIn("권장 칼로리 1910kcal · 물 목표 2,600ml", msg)
        self.assertIn("회사 점심", msg)
        self.assertIn("12월 14일 (월)", msg)
        lunch = build_message("lunch", "2026-12-14", cfg, MENUS)
        self.assertIn(p["meals"]["lunch"]["name"], lunch)
        self.assertIn("국물은 남기고", lunch)
        for w in ("고등어", "달걀"):
            self.assertNotIn(w, msg + lunch)

    def test_water_and_bed(self):
        cfg = parse_config({"waterGoalMl": 2400})
        msgs = messages_at(cfg, kst("2026-12-13T00:00"), MENUS)
        self.assertEqual([(m["kind"], m["date"]) for m in msgs], [("bed", "2026-12-12")])
        self.assertIn("이번에 약 400ml", build_message("water", "2026-12-12", cfg, MENUS))

    def test_no_target(self):
        cfg = parse_config(None)
        self.assertIn("앱에서 내 정보 입력", build_message("morning", "2026-12-12", cfg, MENUS))

    def test_bad_config(self):
        with self.assertRaises(ValueError):
            parse_config("{bad")
        cfg = parse_config({"schedule": {"wake": "99:00", "lunchByMonth": ["10:00", "x"], "workdays": [1, 9]}, "targetKcal": -5})
        self.assertEqual(cfg["schedule"]["wake"], "07:00")
        self.assertEqual(cfg["schedule"]["lunchByMonth"][:3], ["10:00", "12:00", "11:30"])
        self.assertEqual(cfg["schedule"]["workdays"], [1])
        self.assertIsNone(cfg["targetKcal"])

    def test_config_has_no_secrets(self):
        self.assertFalse(any(k in json.dumps(self.sample).lower() for k in ("token", "chat")))


class PortionTest(unittest.TestCase):
    def test_range_1200_2800(self):
        start = datetime(2026, 12, 1).date()
        for dislikes in ([], ["계란", "고등어", "돼지고기"]):
            for target in range(1200, 2801, 20):
                for i in range(0, 60, 3):
                    d = (start + timedelta(days=i + target % 7)).isoformat()
                    p = plan_day(d, MENUS, target=target, dislikes=dislikes)
                    self.assertLessEqual(abs(p["total"] - target), target * 0.1, f"{target} {d} {p['total']}")
                    for m in p["meals"].values():
                        if m:
                            self.assertTrue(0.75 <= m["portion"] <= 2)

    def test_message_shows_amount(self):
        cfg = parse_config({"targetKcal": 2600})
        p = plan_day("2026-12-14", MENUS, target=2600, workdays=cfg["schedule"]["workdays"])
        self.assertAlmostEqual(p["total"], 2600, delta=260)
        morning = build_message("morning", "2026-12-14", cfg, MENUS)
        self.assertIn(f"약 {p['total']}kcal", morning)
        lunch_m = p["meals"]["lunch"]
        self.assertNotEqual(lunch_m["portion"], 1)
        self.assertIn(f"{lunch_m['name']} ×{lunch_m['portion']:g} ({lunch_m['kcal']}kcal)", morning)
        lunch = build_message("lunch", "2026-12-14", cfg, MENUS)
        self.assertIn(f"양 {lunch_m['portion']:g}배 · 1배 기준 {lunch_m['baseKcal']}kcal", lunch)
        it = lunch_m["items"][0]
        self.assertIn(f"{it['food']} {it['label']} ×{lunch_m['portion']:g} ({it['amount']:,}{it['unit']}) ({it['kcal']}kcal)", lunch)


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
