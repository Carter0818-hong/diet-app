"""발송기(Python)와 앱(JS)이 같은 날짜에 같은 식단을 내는지 비교한다. node가 필요하다."""
import json
import os
import shutil
import subprocess
import unittest
from datetime import date, timedelta

from helpers import ROOT, load_menus
from diet_plan import plan_day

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
    out.append({"target": 1750, "dislikes": [], "workdays": [1, 2, 3, 4, 5], "date": "2026-12-14", "pinned": {"breakfast": "b07", "dinner": "d05", "snack": "s03"}})
    out.append({"target": 1750, "dislikes": ["달걀"], "workdays": [1, 2, 3, 4, 5], "date": "2026-12-14", "pinned": {"breakfast": "b02"}})
    out.append({"target": 2000, "dislikes": [], "workdays": [1, 2, 3, 4, 5], "date": "2026-12-15", "pinned": {"dinner": "u:a1"}, "customMenus": CUSTOM})
    out.append({"target": 2800, "dislikes": [], "workdays": [1, 2, 3, 4, 5], "date": "2026-12-15", "pinned": {"lunch": "lc01", "snack": "s01"}})
    out.append({"target": 1200, "dislikes": [], "workdays": [1, 2, 3, 4, 5], "date": "2026-12-16", "pinned": {"dinner": "d01", "snack": "s07"}})
    # 빡세게(단백질 위주) 모드
    out += [{**c, "protein": True} for c in out[:: 7]]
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
        menus = load_menus()
        for c, j in zip(cs, js):
            p = plan_day(c["date"], [*menus, *c.get("customMenus", [])], target=c["target"], dislikes=c["dislikes"],
                         workdays=c["workdays"], pinned=c.get("pinned"), protein=bool(c.get("protein")))
            py = {"date": p["date"], "company": p["company"], "total": p["total"], "left": p["left"], "budgets": p["budgets"],
                  "meals": {k: m and {"id": m["id"], "portion": m["portion"], "kcal": m["kcal"], "baseKcal": m["baseKcal"],
                                   "amounts": [it if isinstance(it, str) else [it["amount"], it["kcal"]] for it in m["items"]]}
                            for k, m in p["meals"].items()}}
            self.assertEqual(py, j, f"{c}")
        print(f"\n  JS·Python 식단 비교 {len(cs)}건 일치")


if __name__ == "__main__":
    unittest.main()
