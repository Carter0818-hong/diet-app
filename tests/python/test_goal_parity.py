"""목표일 계획·운동 계획이 앱(JS)과 발송기(Python)에서 같은지 비교한다. node가 필요하다."""
import itertools
import json
import os
import shutil
import subprocess
import unittest

from helpers import ROOT
from goal import goal_plan

NODE = shutil.which("node")


def goal_cases():
    people = [
        {"sex": "male", "age": 35, "heightCm": 175, "weightKg": 85, "activity": "sedentary", "goalKg": 75},
        {"sex": "female", "age": 29, "heightCm": 162, "weightKg": 68.4, "activity": "light", "goalKg": 58},
        {"sex": "female", "age": 52, "heightCm": 155, "weightKg": 61, "activity": "sedentary", "goalKg": 60},
        {"sex": "male", "age": 44, "heightCm": 181, "weightKg": 102.3, "activity": "moderate", "goalKg": 80},
        {"sex": "male", "age": 30, "heightCm": 170, "weightKg": 70, "activity": "light", "goalKg": 70.2},  # 유지
        {"sex": "female", "age": 25, "heightCm": 165, "weightKg": 50, "activity": "light", "goalKg": 54},  # 증량
        {"sex": "male", "age": 30, "heightCm": "", "weightKg": 70, "activity": "light", "goalKg": 65},  # 정보 부족
        # 체지방률(Katch-McArdle), 잘못된 체지방률(Mifflin으로), BMI 30 경계(저충격)
        {"sex": "female", "age": 41, "heightCm": 158, "weightKg": 77.3, "activity": "sedentary", "goalKg": 62, "bodyFatPct": 38.5},
        {"sex": "male", "age": 38, "heightCm": 172, "weightKg": 90, "activity": "light", "goalKg": 78, "bodyFatPct": "27"},
        {"sex": "male", "age": 38, "heightCm": 172, "weightKg": 90, "activity": "light", "goalKg": 78, "bodyFatPct": 90},
        {"sex": "female", "age": 30, "heightCm": 160, "weightKg": 76.8, "activity": "light", "goalKg": 60},  # BMI 30.0
        {"sex": "female", "age": 30, "heightCm": 160, "weightKg": 76.7, "activity": "light", "goalKg": 60},  # BMI 29.96
    ]
    exercises = [
        None,
        {"sessionsMin": 3, "sessionsMax": 3},
        {"sessionsMin": 4, "sessionsMax": 4, "minutesMin": 60, "minutesMax": 80, "aerobic": "jog"},
        {"days": [0, 6], "sessionsMin": 3, "sessionsMax": 4, "aerobic": "swim", "strength": "calisthenics", "easy": True},
        {"days": [], "sessionsMin": 3},
        {"days": [1, 3, 5], "minutesMin": 65, "minutesMax": 75, "aerobic": "bike", "easy": True},
        {"sessionsMin": "x", "aerobic": "nope", "days": [9, 1, 1]},
    ]
    dates = ["", "2026-12-12", "2026-12-13", "2026-12-19", "2027-01-31", "2027-03-01", "2027-04-11", "2027-06-30", "2027-12-31", "2026-11-01", "bad"]
    out = []
    for i, (person, ex, gd, mode) in enumerate(itertools.product(people, exercises, dates, ["date", "hard", "priority", None])):
        p = {**person, "goalDate": gd, "planMode": mode}
        if ex is not None:
            p["exercise"] = ex
        out.append({"p": p, "today": "2026-12-12" if i % 3 else "2027-02-27"})
    return out


@unittest.skipUnless(NODE, "node가 없어 JS 결과와 비교할 수 없음")
class GoalParityTest(unittest.TestCase):
    def test_same_goal_plan_as_app(self):
        cs = goal_cases()
        res = subprocess.run([NODE, os.path.join(ROOT, "tests", "python", "js_goal_dump.mjs")], input=json.dumps(cs),
                             capture_output=True, text=True, check=True, cwd=ROOT)
        js = json.loads(res.stdout)
        self.assertEqual(len(js), len(cs))
        for c, j in zip(cs, js):
            py = json.loads(json.dumps(goal_plan(c["p"], c["today"])))
            self.assertEqual(py, j, json.dumps(c, ensure_ascii=False))
        print(f"\n  JS·Python 목표 계획 비교 {len(cs)}건 일치")


if __name__ == "__main__":
    unittest.main()
