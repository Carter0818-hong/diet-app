"""식약처 데이터 변환 스크립트 테스트 (신뢰하지 않는 입력 처리 포함)."""
import json
import os
import tempfile
import unittest

from helpers import ROOT
import build_foods


def row(**kw):
    base = {"FOOD_CD": "D101-1", "FOOD_NM": "비빔밥", "REST_NM": "해당없음", "NUT_CON_SRTR_QUA": "100g", "ENERC": "142",
            "PROT": "6.86", "FATCE": "4.32", "CHOCDF": "18.84", "FOOD_SIZE": "450g", "FOOD_ORIGIN_NM": "가정식(분석 함량)",
            "FOOD_LV3_NM": "밥류", "CRTR_YMD": "2026-11-25"}
    base.update(kw)
    return base


class ConvertTest(unittest.TestCase):
    def test_basic_and_serving(self):
        foods, stats, dates = build_foods.convert([row()])
        f = foods[0]
        self.assertEqual((f["name"], f["unit"], f["kcal"], f["serving"], f["cat"]), ("비빔밥", "g", 142, 450, "밥"))
        self.assertEqual(dates, ["2026-11-25"])

    def test_serving_rules(self):
        cases = [("100g", None), ("450ml", None), ("4g", None), ("230g", 230)]
        for size, want in cases:
            foods, _, _ = build_foods.convert([row(FOOD_SIZE=size)])
            self.assertEqual(foods[0]["serving"], want, size)
        foods, _, _ = build_foods.convert([row(NUT_CON_SRTR_QUA="100ml", FOOD_SIZE="300ml")])
        self.assertEqual((foods[0]["unit"], foods[0]["serving"]), ("ml", 300))

    def test_rejects_bad_rows(self):
        bad = [row(REST_NM="어떤 프랜차이즈"), row(NUT_CON_SRTR_QUA="1회"), row(ENERC="abc"), row(ENERC="5000"), row(FOOD_NM="<>")]
        foods, stats, _ = build_foods.convert(bad)
        self.assertEqual(foods, [])
        self.assertEqual((stats["brand"], stats["badBase"], stats["badNum"], stats["badName"]), (1, 1, 2, 1))

    def test_name_cleanup(self):
        foods, _, _ = build_foods.convert([row(FOOD_NM='김치찌개_돼지고기_두부<script>"')])
        self.assertEqual(foods[0]["name"], "김치찌개 (돼지고기·두부script)")

    def test_priority(self):
        rows = [row(FOOD_ORIGIN_NM="초등학교급식(재료량 기반 산출 함량)", ENERC="200"), row(FOOD_ORIGIN_NM="외식(분석함량)", ENERC="150", FOOD_SIZE="100g"),
                row(FOOD_ORIGIN_NM="외식(재료량 기반 산출함량)", ENERC="160")]
        foods, _, _ = build_foods.convert(rows)
        self.assertEqual(foods[0]["kcal"], 160)  # 1인분이 있는 행 중 우선순위 높은 것

    def test_main_writes_small_json(self):
        with tempfile.TemporaryDirectory() as d:
            with open(os.path.join(d, "page-1.json"), "w", encoding="utf-8") as f:
                json.dump([row(), row(FOOD_NM="된장찌개", ENERC="46", FOOD_SIZE="200g", FOOD_LV3_NM="찌개 및 전골류")], f, ensure_ascii=False)
            out = os.path.join(d, "foods.json")
            build_foods.main(d, out)
            with open(out, encoding="utf-8") as f:
                data = json.load(f)
            self.assertEqual(data["meta"]["count"], 2)
            self.assertIn("제한 없음", data["meta"]["license"])
            self.assertEqual(data["meta"]["baseDate"], "2026-11-25")


class RepoDataTest(unittest.TestCase):
    def test_committed_data(self):
        with open(os.path.join(ROOT, "data", "foods.json"), encoding="utf-8") as f:
            data = json.load(f)
        self.assertEqual(data["meta"]["url"], "https://www.data.go.kr/data/15100070/standard.do")
        self.assertEqual(len(data["foods"]), data["meta"]["count"])


if __name__ == "__main__":
    unittest.main()
