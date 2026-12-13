#!/usr/bin/env python3
"""간단식 재료(tools/simple_foods.src.json)의 영양값을 식약처 원본에서 찾아 data/simple_foods.json을 만든다.

사용법:
  python3 -I tools/build_simple_foods.py <원재료성 raw_dir> <가공식품 CSV>

- 원재료성식품(15100065): python3 -I tools/fetch_mfds.py <raw_dir> 15100065 로 받은 page-*.json
- 가공식품(15100066): 공공데이터포털 파일데이터 CSV 전체(33만여 행).
  그리드 다운로드(fetch_mfds.py 15100066)는 5만 행까지만 받아져 일부 제품이 빠진다.
- 음식(15100070): data/foods.json (build_foods.py가 만든 것)

받은 파일은 신뢰하지 않는 데이터로 다룬다(숫자 범위 검사, 이름 글자 제한).
값을 지어내지 않기 위해, 목록의 code가 원본에 없거나 기준량이 100g/100ml가 아니거나
'1개 분량'이라고 적은 양이 원본의 식품중량과 다르면 실패한다.
"""
import csv
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SOURCES = {
    "P": {
        "name": "식품의약품안전처 전국통합식품영양성분정보(가공식품)표준데이터",
        "url": "https://www.data.go.kr/data/15100066/standard.do",
        "license": "공공데이터포털 이용허락범위: 제한 없음",
    },
    "R": {
        "name": "전국통합식품영양성분정보(원재료성식품)표준데이터 (농촌진흥청 국가표준식품성분표)",
        "url": "https://www.data.go.kr/data/15100065/standard.do",
        "license": "공공데이터포털 이용허락범위: 제한 없음",
    },
    "D": {
        "name": "식품의약품안전처 전국통합식품영양성분정보(음식)표준데이터",
        "url": "https://www.data.go.kr/data/15100070/standard.do",
        "license": "공공데이터포털 이용허락범위: 제한 없음",
    },
}
NAME_OK = re.compile(r"[^0-9A-Za-z가-힣 _()·,&+\-%./]")
SIZE_RE = re.compile(r"^\s*(\d+(?:\.\d+)?)\s*(g|ml)\s*$", re.I)


def rnd(x):
    return int(x + 0.5) if x >= 0 else -int(-x + 0.5)


def num(v, lo, hi):
    try:
        x = float(str(v).strip())
    except (TypeError, ValueError):
        return None
    return x if lo <= x <= hi else None


def clean(s):
    return NAME_OK.sub("", str(s or ""))[:80].strip()


def size(s):
    m = SIZE_RE.match(str(s or ""))
    return (float(m.group(1)), m.group(2).lower()) if m else (None, None)


def load_raw(raw_dir):
    rows = {}
    for fn in sorted(os.listdir(raw_dir)):
        if re.fullmatch(r"page-\d+\.json", fn):
            with open(os.path.join(raw_dir, fn), encoding="utf-8") as f:
                for r in json.load(f):
                    if isinstance(r, dict):
                        rows[str(r.get("FOOD_CD", ""))] = {
                            "name": r.get("FOOD_NM"), "base": r.get("NUT_CON_SRTR_QUA"), "kcal": r.get("ENERC"),
                            "p": r.get("PROT"), "f": r.get("FATCE"), "c": r.get("CHOCDF"), "weight": None,
                            "maker": r.get("SRC_NM"), "date": r.get("CRTR_YMD"),
                        }
    return rows


def load_csv(path, codes):
    rows = {}
    with open(path, encoding="utf-8-sig", newline="") as f:
        r = csv.reader(f)
        h = next(r)
        ix = {k: h.index(k) for k in ["식품코드", "식품명", "영양성분함량기준량", "에너지(kcal)", "단백질(g)", "지방(g)", "탄수화물(g)", "식품중량", "제조사명", "데이터기준일자"]}
        for row in r:
            code = row[ix["식품코드"]]
            if code in codes:
                rows[code] = {
                    "name": row[ix["식품명"]], "base": row[ix["영양성분함량기준량"]], "kcal": row[ix["에너지(kcal)"]],
                    "p": row[ix["단백질(g)"]], "f": row[ix["지방(g)"]], "c": row[ix["탄수화물(g)"]], "weight": row[ix["식품중량"]],
                    "maker": row[ix["제조사명"]], "date": row[ix["데이터기준일자"]],
                }
    return rows


def load_dish():
    with open(os.path.join(ROOT, "data/foods.json"), encoding="utf-8") as f:
        d = json.load(f)
    F = d["meta"]["fields"]
    out = {}
    for row in d["foods"]:
        x = dict(zip(F, row))
        out[x["id"]] = {"name": x["name"], "base": f"100{x['unit']}", "kcal": x["kcal"], "p": x["p"], "f": x["f"], "c": x["c"],
                        "weight": None, "maker": "", "date": d["meta"]["baseDate"]}
    return out


def main(raw_dir, csv_path):
    with open(os.path.join(ROOT, "tools/simple_foods.src.json"), encoding="utf-8") as f:
        src = json.load(f)["foods"]
    codes = {x["code"] for x in src}
    pools = {"R": load_raw(raw_dir), "P": load_csv(csv_path, codes), "D": load_dish()}
    out, errors = [], []
    for x in src:
        row = pools[x["src"]].get(x["code"])
        if not row:
            errors.append(f"{x['key']}: {x['code']} 원본에 없음")
            continue
        base_q, unit = size(row["base"])
        if base_q != 100:
            errors.append(f"{x['key']}: 기준량 {row['base']}")
            continue
        per = {k: num(row[k], 0, 950 if k == "kcal" else 100) for k in ["kcal", "p", "f", "c"]}
        if per["kcal"] is None:
            errors.append(f"{x['key']}: 에너지 값 이상 {row['kcal']}")
            continue
        weight = None
        if x.get("pack"):
            wq, wu = size(row["weight"])
            n = x["pack"] if isinstance(x["pack"], int) and not isinstance(x["pack"], bool) else 1
            if wq is None or wu != unit or abs(wq * n - x["amount"]) > 0.01:
                errors.append(f"{x['key']}: 1개 분량 {x['amount']}{unit} / {n} 이 식품중량 {row['weight']}와 다름")
                continue
            weight = wq
        r = x["amount"] / 100
        out.append({
            "key": x["key"], "name": x["name"], "label": x["label"], "amount": x["amount"], "unit": unit,
            "kcal": rnd(per["kcal"] * r),
            **{k: (None if per[k] is None else round(per[k] * r, 1)) for k in ["p", "f", "c"]},
            "src": x["src"], "code": x["code"], "ref": clean(row["name"]), "maker": clean(row["maker"]),
            "per100": per, "packWeight": weight, "date": str(row["date"] or "")[:10],
            "buy": x["buy"], "tags": x.get("tags", []), "kind": x.get("kind", ""), "note": x.get("note", ""),
        })
    if errors:
        print("실패:\n  " + "\n  ".join(errors))
        sys.exit(1)
    meta = {"sources": SOURCES, "count": len(out),
            "per": "kcal·p·f·c는 그 양 기준(100g·100ml당 값 × 양). packWeight는 가공식품의 식품중량(제품 1개 분량)."}
    with open(os.path.join(ROOT, "data/simple_foods.json"), "w", encoding="utf-8") as f:
        json.dump({"meta": meta, "foods": out}, f, ensure_ascii=False, indent=1)
    for x in out:
        print(f"{x['key']:14} {x['name']} {x['label']} {x['amount']}{x['unit']} {x['kcal']}kcal p{x['p']} ← {x['src']} {x['ref']} ({x['maker']})")


if __name__ == "__main__":
    if len(sys.argv) != 3:
        print(__doc__)
        sys.exit(1)
    main(sys.argv[1], sys.argv[2])
