#!/usr/bin/env python3
"""식약처 음식 영양성분 원본(fetch_mfds.py로 받은 JSON)을 앱용 작은 JSON으로 바꾼다.

사용법:
  python3 -I tools/build_foods.py <raw_dir> [data/foods.json]

원본은 신뢰하지 않는 데이터로 다룬다.
- 숫자는 범위를 검사하고, 이름은 허용한 글자만 남긴다(HTML 등 제거).
- 영양성분 기준량(NUT_CON_SRTR_QUA)이 100g/100ml가 아닌 행은 버린다.
- 업체(프랜차이즈) 제품은 빼고 일반 음식(업체명 '해당없음')만 쓴다.

기준량 처리:
- 원본의 에너지·탄단지는 모두 '100g 또는 100ml당' 값이다.
- '1인(회)분량 참고량'(SERV_SIZE)은 이번 데이터에서 전부 비어 있다.
- 그래서 '식품중량'(FOOD_SIZE, 그 음식 1회 제공 중량)을 1인분으로 쓴다.
  단위가 기준량과 같고(g↔g, ml↔ml) 100이 아닐 때만 1인분으로 인정한다.
  식품중량이 100g/100ml이면 실제 1인분인지 기준량을 적은 것인지 알 수 없어 1인분 없음(null)으로 둔다.
- 같은 이름이 여러 출처(가정식/외식/급식)에 있으면 1인분 중량이 있는 행을 우선하고,
  그다음 가정식(분석) > 외식(분석) > 외식(재료량) > 산업체급식 > 중고등급식 > 초등급식 순.
"""
import json
import os
import re
import sys
from datetime import datetime, timezone

SOURCE = {
    "name": "식품의약품안전처 전국통합식품영양성분정보(음식)표준데이터",
    "url": "https://www.data.go.kr/data/15100070/standard.do",
    "license": "공공데이터포털 이용허락범위: 제한 없음",
}

ORIGIN_RANK = {
    "가정식(분석 함량)": 1,
    "외식(분석함량)": 2,
    "외식(재료량 기반 산출함량)": 3,
    "산업체급식(재료량 기반 산출 함량)": 4,
    "중고등학교급식(재료량 기반 산출함량)": 5,
    "초등학교급식(재료량 기반 산출 함량)": 6,
}

# 대분류 -> 앱 분류
CATEGORY = {
    "밥류": "밥",
    "죽 및 스프류": "죽·스프",
    "면 및 만두류": "면·만두",
    "국 및 탕류": "국·탕",
    "찌개 및 전골류": "찌개·전골",
    "구이류": "구이",
    "볶음류": "볶음",
    "조림류": "조림",
    "찜류": "찜",
    "튀김류": "튀김",
    "전·적 및 부침류": "전·부침",
    "나물·숙채류": "나물",
    "생채·무침류": "무침·샐러드",
    "김치류": "김치",
    "장아찌·절임류": "반찬",
    "젓갈류": "반찬",
    "장류, 양념류": "양념",
    "빵 및 과자류": "빵·떡·과자",
    "유제품류 및 빙과류": "유제품",
    "음료 및 차류": "음료",
}

NAME_OK = re.compile(r"[^0-9A-Za-z가-힣 _()·,&+\-]")
SIZE_RE = re.compile(r"^\s*(\d+(?:\.\d+)?)\s*(g|ml)\s*$", re.I)


def num(v, lo, hi):
    try:
        x = float(str(v).strip())
    except (TypeError, ValueError):
        return None
    if x != x or x < lo or x > hi:
        return None
    return x


def clean_name(s):
    s = NAME_OK.sub("", str(s or ""))[:60].strip(" _")
    return s


def display_name(raw):
    parts = [p for p in raw.split("_") if p]
    if not parts:
        return ""
    if len(parts) == 1:
        return parts[0]
    return f"{parts[0]} ({'·'.join(parts[1:])})"


def parse_size(s):
    m = SIZE_RE.match(str(s or ""))
    if not m:
        return None, None
    return float(m.group(1)), m.group(2).lower()


def load_rows(raw_dir):
    rows = []
    for fn in sorted(os.listdir(raw_dir)):
        if re.fullmatch(r"page-\d+\.json", fn):
            with open(os.path.join(raw_dir, fn), encoding="utf-8") as f:
                data = json.load(f)
            if not isinstance(data, list):
                raise SystemExit(f"{fn}: 목록 형식이 아님")
            rows += [r for r in data if isinstance(r, dict)]
    return rows


def convert(rows):
    best = {}
    stats = {"rows": len(rows), "brand": 0, "badBase": 0, "badNum": 0, "badName": 0}
    base_dates = set()
    for r in rows:
        if str(r.get("REST_NM", "")).strip() not in ("", "해당없음"):
            stats["brand"] += 1
            continue
        base_q, base_u = parse_size(r.get("NUT_CON_SRTR_QUA"))
        if base_q != 100:
            stats["badBase"] += 1
            continue
        raw_name = clean_name(r.get("FOOD_NM"))
        if not raw_name:
            stats["badName"] += 1
            continue
        kcal = num(r.get("ENERC"), 0, 950)
        if kcal is None:
            stats["badNum"] += 1
            continue
        p = num(r.get("PROT"), 0, 100)
        f = num(r.get("FATCE"), 0, 100)
        c = num(r.get("CHOCDF"), 0, 100)
        size_q, size_u = parse_size(r.get("FOOD_SIZE"))
        serving = None
        if size_q and size_u == base_u and size_q != 100 and 5 <= size_q <= 3000:
            serving = round(size_q)
        origin = str(r.get("FOOD_ORIGIN_NM", ""))
        rank = (0 if serving else 10) + ORIGIN_RANK.get(origin, 9)
        code = re.sub(r"[^0-9A-Za-z\-]", "", str(r.get("FOOD_CD", "")))[:30]
        cat = CATEGORY.get(str(r.get("FOOD_LV3_NM", "")), "기타")
        d = str(r.get("CRTR_YMD", ""))
        if re.fullmatch(r"\d{4}-\d{2}-\d{2}", d):
            base_dates.add(d)
        item = {
            "id": code,
            "name": display_name(raw_name),
            "raw": raw_name,
            "cat": cat,
            "unit": base_u,
            "kcal": round(kcal),
            "p": None if p is None else round(p, 1),
            "f": None if f is None else round(f, 1),
            "c": None if c is None else round(c, 1),
            "serving": serving,
            "rank": rank,
        }
        prev = best.get(raw_name)
        if prev is None or rank < prev["rank"]:
            best[raw_name] = item
    foods = sorted(best.values(), key=lambda x: (x["name"]))
    return foods, stats, sorted(base_dates)


def main(raw_dir, out_path):
    rows = load_rows(raw_dir)
    foods, stats, base_dates = convert(rows)
    meta = dict(SOURCE)
    meta.update(
        {
            "baseDate": base_dates[-1] if base_dates else None,
            "generatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%d"),
            "count": len(foods),
            "per": "영양성분은 100g(또는 100ml)당 값, serving은 식품중량(1회 제공량)",
            "fields": ["id", "name", "cat", "unit", "kcal", "p", "f", "c", "serving"],
        }
    )
    out = {
        "meta": meta,
        "foods": [[x["id"], x["name"], x["cat"], x["unit"], x["kcal"], x["p"], x["f"], x["c"], x["serving"]] for x in foods],
    }
    os.makedirs(os.path.dirname(out_path) or ".", exist_ok=True)
    with open(out_path, "w", encoding="utf-8") as fh:
        json.dump(out, fh, ensure_ascii=False, separators=(",", ":"))
    with_serving = sum(1 for x in foods if x["serving"])
    print(json.dumps({**stats, "kept": len(foods), "withServing": with_serving, "baseDates": base_dates}, ensure_ascii=False))


if __name__ == "__main__":
    if len(sys.argv) not in (2, 3):
        print(__doc__)
        sys.exit(1)
    main(sys.argv[1], sys.argv[2] if len(sys.argv) == 3 else "data/foods.json")
