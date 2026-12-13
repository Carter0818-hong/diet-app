"""발송기(Python)와 앱(JS)이 같은 날짜에 같은 식단을 내는지 비교한다. node가 필요하다."""
import json
import os
import shutil
import subprocess
import unittest
from datetime import date, timedelta

from helpers import ROOT, load_menus
from diet_plan import plan_day, shopping_list

NODE = shutil.which("node")
CUSTOM = [
    {"id": "u:a1", "meal": "dinner", "ctx": "any", "name": "회사 앞 포케", "kcal": 450, "items": ["연어", "현미밥"], "custom": True},
    {"id": "u:b2", "meal": "lunch", "ctx": "company", "name": "사내 샐러드바", "kcal": 520, "items": ["채소", "닭가슴살"], "custom": True},
]


def cases():
    start = date(2026, 12, 1)
    days = [(start + timedelta(days=i)).isoformat() for i in range(0, 400, 3)]
    configs = [
        {"target": 1200, "dislikes": [], "workdays": [1, 2, 3, 4, 5]},
        {"target": 1500, "dislikes": ["오이"], "workdays": [1, 2, 3, 4, 5]},
        {"target": 1750, "dislikes": ["계란", "고등어"], "workdays": [1, 3, 5]},
        {"target": 1910, "dislikes": [" 돼지 고기 "], "workdays": [0, 6]},
        {"target": 2200, "dislikes": [], "workdays": [], "customMenus": CUSTOM},
        {"target": 1800, "dislikes": ["밥"], "workdays": [1, 2, 3, 4, 5]},
        {"target": 0, "dislikes": [], "workdays": [1, 2, 3, 4, 5]},
        {"target": 2800, "dislikes": ["계란", "고등어", "돼지고기"], "workdays": [1, 2, 3, 4, 5]},
        {"target": 2450, "dislikes": [], "workdays": [2, 4], "customMenus": CUSTOM},
        {"target": 1350, "dislikes": ["두부"], "workdays": [1, 2, 3, 4, 5]},
    ]
    out = [{**c, "date": d} for c in configs for d in days]
    out.append({"target": 1750, "dislikes": [], "workdays": [1, 2, 3, 4, 5], "date": "2026-12-14", "pinned": {"breakfast": "b0007", "dinner": "d0005", "snack": "s0003"}})
    out.append({"target": 1750, "dislikes": ["달걀"], "workdays": [1, 2, 3, 4, 5], "date": "2026-12-14", "pinned": {"breakfast": "b0002"}})
    out.append({"target": 2000, "dislikes": [], "workdays": [1, 2, 3, 4, 5], "date": "2026-12-15", "pinned": {"dinner": "u:a1"}, "customMenus": CUSTOM})
    out.append({"target": 2800, "dislikes": [], "workdays": [1, 2, 3, 4, 5], "date": "2026-12-15", "pinned": {"lunch": "lc0001", "snack": "s0001"}})
    out.append({"target": 1200, "dislikes": [], "workdays": [1, 2, 3, 4, 5], "date": "2026-12-16", "pinned": {"dinner": "d0001", "snack": "s0007", "breakfast": "b07"}})
    # 빡세게(단백질 위주) 모드
    out += [{**c, "protein": True} for c in out[:: 7]]
    # 식단 설정: 평일 점심 목표, 평일 아침 고정 끄기·잘못된 값, 두유·요프로 값 고치기
    prefs = [{"lunchKcal": 400}, {"lunchKcal": 650, "weekdayBreakfast": ""}, {"lunchKcal": "x", "weekdayBreakfast": "zz"},
             {"weekdayBreakfast": "b0010"}, {"lunchKcal": 1500}]
    ovs = [{}, {"soymilk": {"kcal": 140, "p": 9}}, {"yopro": {"kcal": "99"}, "soymilk": {"p": "12.34"}}, {"soymilk": {"kcal": -1}, "chicken": {"kcal": 1}}]
    for i, d in enumerate(days[:60]):
        out.append({"target": 1500 + 10 * i, "dislikes": [], "workdays": [1, 2, 3, 4, 5], "date": d, "prefs": prefs[i % len(prefs)], "overrides": ovs[i % len(ovs)]})
    # 연말·월 경계
    for d in ["2026-12-31", "2027-01-01", "2027-01-02", "2027-01-31", "2027-02-01", "2027-02-28", "2027-03-01"]:
        out.append({"target": 1910, "dislikes": [], "workdays": [1, 2, 3, 4, 5], "date": d})
    # 권장 1,200~2,800kcal 전 구간 (10kcal 단위)
    out += [{"target": t, "dislikes": [], "workdays": [1, 2, 3, 4, 5], "date": "2027-01-%02d" % (1 + t % 28)} for t in range(1200, 2801, 10)]
    return out


@unittest.skipUnless(NODE, "node가 없어 JS 결과와 비교할 수 없음")
class ParityTest(unittest.TestCase):
    def test_same_plan_as_app(self):
        cs = cases()
        res = subprocess.run([NODE, os.path.join(ROOT, "tests", "python", "js_plan_dump.mjs")], input=json.dumps(cs),
                             capture_output=True, text=True, check=True, cwd=ROOT)
        js = json.loads(res.stdout)
        self.assertEqual(len(js), len(cs))
        cache = {}
        for c, j in zip(cs, js):
            key = json.dumps(c.get("overrides") or {}, sort_keys=True)
            if key not in cache:
                cache[key] = load_menus(c.get("overrides") or {})
            p = plan_day(c["date"], [*cache[key], *c.get("customMenus", [])], target=c["target"], dislikes=c["dislikes"],
                         workdays=c["workdays"], pinned=c.get("pinned"), protein=bool(c.get("protein")), prefs=c.get("prefs"))
            py = {"date": p["date"], "company": p["company"], "total": p["total"], "left": p["left"], "budgets": p["budgets"],
                  "fixedBreakfast": p["fixedBreakfast"],
                  "meals": {k: m and {"id": m["id"], "name": m["name"], "kcal": m["kcal"], "p": m.get("p"),
                                   "items": [it if isinstance(it, str) else [it["key"], it["amount"], it["kcal"]] for it in m["items"]]}
                            for k, m in p["meals"].items()},
                  "shopping": shopping_list(p)}
            self.assertEqual(json.loads(json.dumps(py)), j, f"{c}")
        print(f"\n  JS·Python 식단 비교 {len(cs)}건 일치")


if __name__ == "__main__":
    unittest.main()
