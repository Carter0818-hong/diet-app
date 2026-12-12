import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, "worker", "src"))
sys.path.insert(0, os.path.join(ROOT, "tools"))


def load_menus():
    with open(os.path.join(ROOT, "worker", "src", "menus.json"), encoding="utf-8") as f:
        return json.load(f)["menus"]
