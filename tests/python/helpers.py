import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, "worker", "src"))
sys.path.insert(0, os.path.join(ROOT, "tools"))


def load_data():
    from menus_data import DATA  # 발송기가 쓰는 것과 같은 모듈
    return DATA


def load_menus(overrides=None):
    from menus import expand_menus
    return expand_menus(load_data(), overrides)
