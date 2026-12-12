"""entry.py를 가짜 workers 모듈로 돌려 본다 (실제 Cloudflare 런타임·텔레그램 발송 아님)."""
import asyncio
import contextlib
import io
import json
import sys
import types
import unittest
from datetime import datetime, timedelta, timezone

import helpers  # noqa: F401  (경로 설정)

SENT = []


class FakeRes:
    ok, status = True, 200


async def fake_fetch(url, **kw):
    SENT.append((url, kw))
    return FakeRes()


fake = types.ModuleType("workers")
fake.WorkerEntrypoint = object
fake.Response = lambda body: body
fake.fetch = fake_fetch
sys.modules["workers"] = fake
import entry  # noqa: E402


def at(s):
    ms = int(datetime.fromisoformat(s).replace(tzinfo=timezone(timedelta(hours=9))).timestamp() * 1000)
    return types.SimpleNamespace(scheduledTime=float(ms), cron="*/5 * * * *")


class EntryTest(unittest.TestCase):
    def setUp(self):
        SENT.clear()

    def run_at(self, when, **env):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            w = entry.Default()
            w.env = types.SimpleNamespace(**env)  # 실제 런타임처럼 바인딩은 self.env, env 인자는 None
            asyncio.run(w.scheduled(at(when), None, None))
        return out.getvalue()

    def test_dry_run_without_secrets(self):
        out = self.run_at("2026-12-14T07:00", CONFIG=json.dumps({"targetKcal": 1700}))
        self.assertIn("[dry-run] morning 2026-12-14", out)
        self.assertEqual(SENT, [])

    def test_send(self):
        self.run_at("2026-12-14T12:00", CONFIG="{}", TELEGRAM_BOT_TOKEN="TEST", TELEGRAM_CHAT_ID="1", DRY_RUN="0")
        self.assertEqual(len(SENT), 1)
        url, kw = SENT[0]
        self.assertEqual(url, "https://api.telegram.org/botTEST/sendMessage")
        self.assertEqual(kw["method"], "POST")
        self.assertEqual(json.loads(kw["body"])["chat_id"], "1")

    def test_dry_run_flag_and_quiet_time(self):
        self.run_at("2026-12-14T12:00", CONFIG="{}", TELEGRAM_BOT_TOKEN="TEST", TELEGRAM_CHAT_ID="1", DRY_RUN="1")
        self.assertEqual(SENT, [])
        quiet = self.run_at("2026-12-14T13:05", CONFIG="{}")
        self.assertIn("알림 0개", quiet)
        self.assertEqual(quiet.count("[dry-run]"), 1)


if __name__ == "__main__":
    unittest.main()
