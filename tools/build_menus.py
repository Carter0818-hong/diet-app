#!/usr/bin/env python3
"""tools/menus.src.json(사람이 고른 메뉴 조합)을 data/foods.json(식약처 값)으로 계산해
data/menus.json과 worker/src/menus_data.py(같은 JSON을 담은 Python 모듈)를 만든다.

사용법: python3 -I tools/build_menus.py
- 메뉴 재료 이름이 식약처 데이터에 없으면 실패한다(값을 지어내지 않기 위해).
- kcal·탄단지는 '100g(ml)당 값 x 양 / 100'으로 계산한다.
"""
import json
import math
import os
import sys


def rnd(x):
    # JS Math.round과 같게 (0.5는 올림)
    return int(math.floor(x + 0.5))

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def main():
    with open(os.path.join(ROOT, "data/foods.json"), encoding="utf-8") as f:
        foods = json.load(f)
    fields = foods["meta"]["fields"]
    by_name = {}
    for row in foods["foods"]:
        rec = dict(zip(fields, row))
        by_name[rec["name"]] = rec
    with open(os.path.join(ROOT, "tools/menus.src.json"), encoding="utf-8") as f:
        src = json.load(f)

    out, missing = [], []
    for m in src["menus"]:
        items, kcal, p, fat, c = [], 0.0, 0.0, 0.0, 0.0
        for name, amount, label, group in m["items"]:
            rec = by_name.get(name)
            if not rec:
                missing.append(f"{m['id']}: {name}")
                continue
            r = amount / 100
            k = rec["kcal"] * r
            kcal += k
            p += (rec["p"] or 0) * r
            fat += (rec["f"] or 0) * r
            c += (rec["c"] or 0) * r
            items.append({"food": name, "foodId": rec["id"], "amount": amount, "unit": rec["unit"], "label": label, "group": group, "kcal": rnd(k)})
        out.append({
            "id": m["id"], "meal": m["meal"], "ctx": m["ctx"], "name": m["name"], "tip": m.get("tip", ""),
            "items": items, "kcal": rnd(kcal), "p": rnd(p), "f": rnd(fat), "c": rnd(c),
        })
    if missing:
        print("식약처 데이터에 없는 재료:\n  " + "\n  ".join(missing))
        sys.exit(1)
    meta = {"source": foods["meta"]["name"], "baseDate": foods["meta"]["baseDate"], "count": len(out)}
    # 앱(data/)과 텔레그램 발송기(worker/src/)가 같은 데이터를 쓴다.
    # Python Workers 번들에서는 .json 파일을 경로로 읽을 수 없어(/session/metadata/에 없음)
    # 발송기용은 같은 JSON 문자열을 담은 Python 모듈로 만든다.
    text = json.dumps({"meta": meta, "menus": out}, ensure_ascii=False, separators=(",", ":"))
    with open(os.path.join(ROOT, "data/menus.json"), "w", encoding="utf-8") as f:
        f.write(text)
    with open(os.path.join(ROOT, "worker/src/menus_data.py"), "w", encoding="utf-8") as f:
        f.write(menus_module(text))
    for meal in ["breakfast", "lunch", "dinner", "snack"]:
        ks = sorted(x["kcal"] for x in out if x["meal"] == meal)
        print(meal, len(ks), "kcal", ks[0], "~", ks[-1])


def menus_module(text):
    """data/menus.json과 같은 JSON 문자열을 담은 발송기용 모듈 소스"""
    return (
        '"""tools/build_menus.py가 만든 파일. 직접 고치지 말 것. data/menus.json과 같은 내용."""\n'
        "import json\n\n"
        f"MENUS_JSON = {text!r}\n"
        "DATA = json.loads(MENUS_JSON)\n"
        'MENUS = DATA["menus"]\n'
    )


if __name__ == "__main__":
    main()
