#!/usr/bin/env python3
"""간단식 조합(tools/menus.src.json)을 만들어 data/menus.json과 worker/src/menus_data.py(같은 JSON을 담은 Python 모듈)에 쓴다.

사용법: python3 -I tools/build_menus.py
- 재료 값은 data/simple_foods.json(build_simple_foods.py가 식약처 원본에서 읽은 값)만 쓴다. 값을 지어내지 않는다.
- 틀의 slots에서 하나씩 고른 모든 조합을 만들고, 같은 장보기 품목이 두 번 들어가거나 kcal이 범위 밖이면 버린다.
- 날마다 다른 조합이 나오도록 조합 순서를 섞어(재료 이름의 sha1 순) id를 붙인다.
  앱·발송기는 후보를 id 순으로 늘어놓고 날짜 번호로 돌려 고르므로, 다음 날에는 재료가 다른 조합이 나온다.
- 메뉴 이름·칼로리 합계는 앱(js/menus.js)과 발송기(worker/src/menus.py)가 불러올 때 계산한다
  (설정에서 두유·요프로 값을 고치면 바로 반영되도록).
"""
import hashlib
import itertools
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FOOD_FIELDS = ["name", "label", "amount", "unit", "kcal", "p", "f", "c", "buy", "tags", "kind", "src", "code", "ref", "maker", "note"]


def main():
    with open(os.path.join(ROOT, "data/simple_foods.json"), encoding="utf-8") as f:
        sf = json.load(f)
    foods = {x["key"]: x for x in sf["foods"]}
    with open(os.path.join(ROOT, "tools/menus.src.json"), encoding="utf-8") as f:
        src = json.load(f)

    missing = sorted({k for t in src["templates"] for s in t["slots"] for k in s if k and k not in foods}
                     | {k for m in src["fixed"] for k in m["items"] if k not in foods})
    if missing:
        print("simple_foods.json에 없는 재료: " + ", ".join(missing))
        sys.exit(1)

    menus = [[m["id"], m["meal"], m["ctx"], m["items"], m.get("tip", "")] for m in src["fixed"]]
    seen_fixed = {frozenset(m["items"]) for m in src["fixed"]}
    stats = []
    for t in src["templates"]:
        combos, seen = [], set(seen_fixed)
        for pick in itertools.product(*t["slots"]):
            keys = [k for k in pick if k]
            buys = [foods[k]["buy"][0] for k in keys]
            if not keys or len(set(buys)) != len(buys):
                continue
            s = frozenset(keys)
            if s in seen:
                continue
            kcal = sum(foods[k]["kcal"] for k in keys)
            if not t["min"] <= kcal <= t["max"]:
                continue
            seen.add(s)
            combos.append(keys)
        combos.sort(key=lambda ks: hashlib.sha1("|".join(sorted(ks)).encode()).hexdigest())
        for i, ks in enumerate(combos):
            menus.append([f"{t['prefix']}{i + 1:04d}", t["meal"], t["ctx"], ks, ""])
        ks = sorted(sum(foods[k]["kcal"] for k in c) for c in combos)
        stats.append(f"{t['prefix']:3} {t['meal']:9} {t['ctx']:8} {len(combos):4}개 {ks[0]}~{ks[-1]}kcal")

    meta = {"sources": sf["meta"]["sources"], "count": len(menus),
            "format": "menus: [id, 끼니, 점심 구분(company 회사·평일 / home 집 / any), 재료 key 목록, 팁]"}
    data = {"meta": meta, "foods": {k: {f: foods[k][f] for f in FOOD_FIELDS} for k in foods}, "menus": menus}
    # 앱(data/)과 텔레그램 발송기(worker/src/)가 같은 데이터를 쓴다.
    # Python Workers 번들에서는 .json 파일을 경로로 읽을 수 없어(/session/metadata/에 없음)
    # 발송기용은 같은 JSON 문자열을 담은 Python 모듈로 만든다.
    text = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    with open(os.path.join(ROOT, "data/menus.json"), "w", encoding="utf-8") as f:
        f.write(text)
    with open(os.path.join(ROOT, "worker/src/menus_data.py"), "w", encoding="utf-8") as f:
        f.write(menus_module(text))
    print("\n".join(stats))
    print(f"전체 {len(menus)}개, {len(text.encode()):,}바이트")


def menus_module(text):
    """data/menus.json과 같은 JSON 문자열을 담은 발송기용 모듈 소스"""
    return (
        '"""tools/build_menus.py가 만든 파일. 직접 고치지 말 것. data/menus.json과 같은 내용."""\n'
        "import json\n\n"
        f"MENUS_JSON = {text!r}\n"
        "DATA = json.loads(MENUS_JSON)\n"
    )


if __name__ == "__main__":
    main()
