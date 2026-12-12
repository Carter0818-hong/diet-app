import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, "worker", "src"))
sys.path.insert(0, os.path.join(ROOT, "tools"))


def load_menus():
    from menus_data import MENUS  # 발송기가 쓰는 것과 같은 모듈
    return MENUS
