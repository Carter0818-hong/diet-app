"""data/menus.json(간단식 재료 + 조합)을 메뉴 객체로 펼친다. js/menu-data.js와 같은 결과를 낸다."""
import math
import re

EDITABLE_FOODS = ["soymilk", "yopro"]
_ONE = re.compile(r"^1(팩|개|컵|봉|알)$")


def r1(x):
    return math.floor(x * 10 + 0.5) / 10


def _num(v):
    if isinstance(v, bool):
        return None
    if isinstance(v, (int, float)):
        return float(v)
    if isinstance(v, str):
        try:
            return float(v.strip()) if v.strip() else None
        except ValueError:
            return None
    return None


def normalize_overrides(raw):
    out = {}
    if not isinstance(raw, dict):
        return out
    for k in EDITABLE_FOODS:
        o = raw.get(k)
        if not isinstance(o, dict):
            continue
        v = {}
        kcal, p = _num(o.get("kcal")), _num(o.get("p"))
        if kcal is not None and kcal == int(kcal) and 0 < kcal <= 2000:
            v["kcal"] = int(kcal)
        if p is not None and 0 <= p <= 200:
            v["p"] = r1(p)
        if v:
            out[k] = v
    return out


def item_title(f):
    return f["name"] if _ONE.match(f["label"]) else f"{f['name']} {f['label']}"


def foods_with_overrides(foods, overrides=None):
    ov = normalize_overrides(overrides)
    return {k: ({**f, **ov[k], "edited": True} if k in ov else f) for k, f in foods.items()}


def expand_menus(data, overrides=None):
    foods = foods_with_overrides(data["foods"], overrides)
    out = []
    for mid, meal, ctx, keys, tip in data["menus"]:
        items = [{"key": k, "food": foods[k]["name"], "title": item_title(foods[k]), "label": foods[k]["label"],
                  "amount": foods[k]["amount"], "unit": foods[k]["unit"], "kcal": foods[k]["kcal"], "p": foods[k]["p"],
                  "buy": foods[k]["buy"], "tags": foods[k]["tags"], "edited": bool(foods[k].get("edited"))} for k in keys]

        def total(field):
            s = 0
            for k in keys:
                s += foods[k][field] or 0
            return r1(s)

        out.append({"id": mid, "meal": meal, "ctx": ctx, "tip": tip or "", "name": " + ".join(it["title"] for it in items),
                    "items": items, "kcal": sum(it["kcal"] for it in items), "p": total("p"), "f": total("f"), "c": total("c")})
    return out
