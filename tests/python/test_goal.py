"""목표일 계획·운동이 들어간 텔레그램 메시지와 경계 조건 (테스트용 가상 인물, 실제 사용자 값 아님)."""
import json
import unittest
from datetime import date, timedelta

from helpers import load_data
from goal import MAX_DAILY_DEFICIT, MIN_KCAL, exercise_kcal, goal_plan
from notify import build_message, exercise_lines, goal_lines, parse_config, plan_for

DATA = load_data()
TODAY = "2026-12-12"
PERSON = {"sex": "female", "age": 33, "heightCm": 160, "activity": "sedentary", "weightKg": 70, "weightDate": TODAY, "goalKg": 63}


def plus(n):
    return (date(2026, 12, 12) + timedelta(days=n)).isoformat()


def cfg_with(**goal):
    return parse_config({"waterGoalMl": 2300, "goal": {**PERSON, **goal}})


class GoalPlanTest(unittest.TestCase):
    def test_three_and_four_sessions(self):
        for n in (3, 4):
            for days in range(40, 300, 9):
                g = goal_plan({**PERSON, "goalDate": plus(days), "exercise": {"sessionsMin": n, "sessionsMax": n}}, TODAY)
                self.assertEqual(g["exercise"]["sessions"], n)
                self.assertTrue(60 <= g["exercise"]["minutes"] <= 80)
                self.assertGreaterEqual(g["target"], MIN_KCAL["female"])
                self.assertLessEqual(g["totalDeficit"], MAX_DAILY_DEFICIT)
                if g["status"] == "onTrack":
                    self.assertLessEqual(g["reachDate"], plus(days))
                    self.assertEqual(g["weightAtGoalDate"], 63)
                else:
                    self.assertEqual(g["status"], "unsafe")
                    self.assertEqual(g["suggestDate"], g["reachDate"])

    def test_boundaries(self):
        self.assertEqual(goal_plan({**PERSON, "goalDate": TODAY}, TODAY)["dday"], "D-day")
        self.assertEqual(goal_plan({**PERSON, "goalDate": TODAY}, TODAY)["status"], "today")
        past = goal_plan({**PERSON, "goalDate": "2026-12-02"}, TODAY)
        self.assertEqual((past["dday"], past["status"]), ("D+10", "passed"))
        self.assertTrue(past["suggestDate"] > TODAY)
        crazy = goal_plan({**PERSON, "goalDate": plus(7)}, TODAY)
        self.assertEqual(crazy["status"], "unsafe")
        self.assertGreater(crazy["weightAtGoalDate"], 68.9)
        hard = goal_plan({**PERSON, "goalDate": plus(200), "planMode": "hard"}, TODAY)
        self.assertTrue(hard["protein"])
        self.assertEqual(hard["status"], "hard")

    def test_net_exercise(self):
        self.assertEqual(exercise_kcal("walk_brisk", 60, 80), (384, 304))


class MessageTest(unittest.TestCase):
    def test_morning_has_dday_week_exercise_summary(self):
        cfg = cfg_with(goalDate=plus(120))
        g = goal_plan(cfg["goal"], "2026-12-14")
        msg = build_message("morning", "2026-12-14", cfg, DATA)
        self.assertIn(f"🎯 {g['dday']} 목표일 4월 11일 (일) · 현재 70kg → 목표 63kg", msg)
        self.assertIn(f"이번 주 목표 {g['weeks'][0]['kg']:g}kg", msg)
        self.assertIn(f"권장 섭취 {g['target']:,}kcal · 계획 섭취", msg)
        self.assertIn(f"권장 섭취 {g['target']:,}kcal · 계획 섭취", msg)
        ex = g["todayExercise"]
        self.assertTrue(ex)
        for x in ex:
            self.assertIn(f"  - {x['label']} {x['minutes']}분 · 약 {x['gross']:,}kcal", msg)
        net = sum(x["net"] for x in ex)
        p = plan_for("2026-12-14", cfg, DATA)
        self.assertIn(f"예상 순 적자 약 {g['tdee'] + net - p['total']:,}kcal", msg)
        self.assertNotIn("token", json.dumps(cfg).lower())

    def test_rest_day_and_warnings(self):
        cfg = cfg_with(goalDate=plus(7))
        sun = goal_plan(cfg["goal"], "2026-12-13")  # 일요일: 기본 운동 요일 아님
        lines = goal_lines(sun)
        self.assertIn("🏃 오늘은 운동 쉬는 날", exercise_lines(sun))
        self.assertTrue(any(line.startswith("⚠️ 목표일은 안전 범위를 넘어요") for line in lines))
        passed = goal_lines(goal_plan(cfg_with(goalDate="2026-12-01")["goal"], TODAY))
        self.assertTrue(any("목표일이 11일 지났어요" in line for line in passed))
        today = goal_lines(goal_plan(cfg_with(goalDate=TODAY)["goal"], TODAY))
        self.assertTrue(any("오늘이 목표일이에요" in line for line in today))

    def test_plan_uses_goal_target_and_protein(self):
        cfg = cfg_with(goalDate=plus(200), planMode="hard")
        g = goal_plan(cfg["goal"], TODAY)
        p = plan_for(TODAY, cfg, DATA)
        self.assertEqual(p["target"], g["target"])
        self.assertTrue(p["protein"])
        for m in (p["meals"][k] for k in ("breakfast", "lunch", "dinner")):
            self.assertGreaterEqual(m["p"] * 20, m["kcal"], m["name"])  # 단백질 열량 20% 이상

    def test_bad_goal_falls_back(self):
        cfg = parse_config({"targetKcal": 1700, "goal": {"sex": "male"}})
        self.assertIsNone(cfg["goal"])
        self.assertIn("권장 섭취 1,700kcal", build_message("morning", TODAY, cfg, DATA))
        self.assertNotIn("🎯", build_message("morning", TODAY, cfg, DATA))


class PriorityTest(unittest.TestCase):
    def test_priority_alerts_have_warnings_and_walk(self):
        from notify import PRIORITY_WARN, TELEGRAM_MAX
        cfg = cfg_with(goalDate=plus(60), planMode="priority")
        g = goal_plan(cfg["goal"], "2026-12-14")
        self.assertTrue(g["priority"])
        self.assertGreaterEqual(g["target"], MIN_KCAL["female"])
        morning = build_message("morning", "2026-12-14", cfg, DATA)
        plan = build_message("plan", "2026-12-13", cfg, DATA)
        for msg in (morning, plan):
            for w in PRIORITY_WARN:
                self.assertIn(w, msg)
            self.assertLess(len(msg), TELEGRAM_MAX)
        self.assertIn("⏱ 목표일 우선", morning)
        if g["walkMinutes"]:
            self.assertIn(f"보통 걷기 (매일) {g['walkMinutes']}분", morning)
        # 목표일 맞춤(기본)에는 경고가 없다
        self.assertNotIn(PRIORITY_WARN[0], build_message("morning", "2026-12-14", cfg_with(goalDate=plus(60)), DATA))

    def test_priority_short_and_boundaries(self):
        short = goal_plan({**PERSON, "goalDate": plus(10), "planMode": "priority"}, TODAY)
        self.assertEqual(short["status"], "priorityShort")
        self.assertEqual(short["target"], MIN_KCAL["female"])
        self.assertGreater(short["weightAtGoalDate"], PERSON["goalKg"])
        self.assertTrue(any("가장 센 계획으로도 목표일에 약" in x for x in goal_lines(short)))
        self.assertEqual(goal_plan({**PERSON, "goalDate": TODAY, "planMode": "priority"}, TODAY)["status"], "today")
        self.assertEqual(parse_config({"goal": {**PERSON, "planMode": "priority"}})["goal"]["planMode"], "priority")


if __name__ == "__main__":
    unittest.main()
