"""목표일 계획·운동이 들어간 텔레그램 메시지와 경계 조건 (테스트용 가상 인물, 실제 사용자 값 아님)."""
import json
import unittest
from datetime import date, timedelta

from helpers import load_menus
from goal import MAX_DAILY_DEFICIT, MIN_KCAL, exercise_kcal, goal_plan
from notify import build_message, goal_lines, parse_config, plan_for

MENUS = load_menus()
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
        msg = build_message("morning", "2026-12-14", cfg, MENUS)
        self.assertIn(f"🎯 {g['dday']} 목표일 4월 11일 (일) · 현재 70kg → 목표 63kg", msg)
        self.assertIn(f"이번 주 목표 {g['weeks'][0]['kg']:g}kg · 오늘 권장 섭취 {g['target']:,}kcal", msg)
        self.assertIn(f"권장 칼로리 {g['target']}kcal · 물 목표 2,300ml", msg)
        ex = g["todayExercise"]
        self.assertTrue(ex)
        self.assertIn("🏃 오늘 운동: " + " + ".join(f"{x['label']} {x['minutes']}분" for x in ex), msg)
        net = sum(x["net"] for x in ex)
        self.assertIn(f"예상 순 적자 약 {g['tdee'] - g['target'] + net:,}kcal", msg)
        self.assertNotIn("token", json.dumps(cfg).lower())

    def test_rest_day_and_warnings(self):
        cfg = cfg_with(goalDate=plus(7))
        lines = goal_lines(goal_plan(cfg["goal"], "2026-12-13"))  # 일요일: 기본 운동 요일 아님
        self.assertIn("🏃 오늘은 운동 쉬는 날", lines)
        self.assertTrue(any(line.startswith("⚠️ 목표일은 안전 범위를 넘어요") for line in lines))
        passed = goal_lines(goal_plan(cfg_with(goalDate="2026-12-01")["goal"], TODAY))
        self.assertTrue(any("목표일이 11일 지났어요" in line for line in passed))
        today = goal_lines(goal_plan(cfg_with(goalDate=TODAY)["goal"], TODAY))
        self.assertTrue(any("오늘이 목표일이에요" in line for line in today))

    def test_plan_uses_goal_target_and_protein(self):
        cfg = cfg_with(goalDate=plus(200), planMode="hard")
        g = goal_plan(cfg["goal"], TODAY)
        p = plan_for(TODAY, cfg, MENUS)
        self.assertEqual(p["target"], g["target"])
        self.assertTrue(p["protein"])
        for m in (p["meals"][k] for k in ("breakfast", "lunch", "dinner")):
            self.assertGreaterEqual(m["p"] * 20, m["kcal"] - 20, m["name"])  # 단백질 20% 이상 (양 조절 반올림 허용)

    def test_bad_goal_falls_back(self):
        cfg = parse_config({"targetKcal": 1700, "goal": {"sex": "male"}})
        self.assertIsNone(cfg["goal"])
        self.assertIn("권장 칼로리 1700kcal", build_message("morning", TODAY, cfg, MENUS))
        self.assertNotIn("🎯", build_message("morning", TODAY, cfg, MENUS))


if __name__ == "__main__":
    unittest.main()
