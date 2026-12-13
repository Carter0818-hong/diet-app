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
fake.Response = lambda body, status=200, headers=None: types.SimpleNamespace(body=body, status=status, headers=headers or {})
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


class FakeKV:
    def __init__(self, value=None, fail=False):
        self.value, self.fail, self.puts = value, fail, []

    async def get(self, key):
        if self.fail:
            raise RuntimeError("kv down")
        return self.value

    async def put(self, key, value):
        if self.fail:
            raise RuntimeError("kv down")
        self.puts.append((key, value))
        self.value = value


class FakeHeaders(dict):
    def get(self, k, d=None):
        return super().get(k.lower(), d)


class FakeRequest:
    def __init__(self, method, url, headers, body=""):
        self.method, self.url, self.headers, self._body = method, url, FakeHeaders({k.lower(): v for k, v in headers.items()}), body

    async def text(self):
        return self._body


TOKEN = "s" * 48  # 테스트용 가짜 토큰


class SyncEntryTest(unittest.TestCase):
    def setUp(self):
        SENT.clear()

    def call(self, req, **env):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            w = entry.Default()
            w.env = types.SimpleNamespace(**env)
            res = asyncio.run(w.fetch(req))
        return res, out.getvalue()

    def post(self, body, auth=f"Bearer {TOKEN}", origin="https://carter0818-hong.github.io"):
        h = {"content-type": "application/json", "content-length": str(len(body.encode()))}
        if auth:
            h["authorization"] = auth
        if origin:
            h["origin"] = origin
        return FakeRequest("POST", "https://x.workers.dev/sync", h, body)

    def test_sync_then_cron_reads_kv(self):
        kv = FakeKV()
        body = json.dumps({"config": {"targetKcal": 1650, "schedule": {"dinner": "19:00"}}, "logs": {"2026-12-14": {"kcal": 1100, "waterMl": 900}}})
        res, log = self.call(self.post(body), SYNC_TOKEN=TOKEN, SYNC_KV=kv)
        self.assertEqual(res.status, 200)
        self.assertEqual(len(kv.puts), 1)
        self.assertNotIn(TOKEN, log)
        self.assertNotIn("1650", log)  # 본문 내용은 로그에 없음
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            w = entry.Default()
            w.env = types.SimpleNamespace(SYNC_KV=kv, CONFIG=json.dumps({"targetKcal": 2000}))
            asyncio.run(w.scheduled(at("2026-12-14T19:00"), None, None))
        text = out.getvalue()
        self.assertIn("설정=kv", text)
        self.assertIn("📝 지금까지 앱에 기록한 섭취 1,100kcal · 물 900ml", text)

    def test_cron_falls_back_to_secret(self):
        for kv in (None, FakeKV(None), FakeKV("{broken"), FakeKV(fail=True), FakeKV(json.dumps({"config": "x", "logs": {}}))):
            env = {"CONFIG": json.dumps({"targetKcal": 1700})}
            if kv is not None:
                env["SYNC_KV"] = kv
            out = self.run_at_env("2026-12-14T07:00", **env)
            self.assertIn("1,700kcal", out)
        self.assertIn("설정=secret", out)

    def run_at_env(self, when, **env):
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            w = entry.Default()
            w.env = types.SimpleNamespace(**env)
            asyncio.run(w.scheduled(at(when), None, None))
        return out.getvalue()

    def test_sync_errors(self):
        kv = FakeKV()
        body = json.dumps({"config": {}})
        self.assertEqual(self.call(self.post(body, auth="Bearer wrong"), SYNC_TOKEN=TOKEN, SYNC_KV=kv)[0].status, 401)
        self.assertEqual(self.call(self.post(body, origin="https://evil.example"), SYNC_TOKEN=TOKEN, SYNC_KV=kv)[0].status, 403)
        self.assertEqual(self.call(self.post(body), SYNC_KV=kv)[0].status, 503)  # SYNC_TOKEN 없음
        self.assertEqual(self.call(self.post(body), SYNC_TOKEN=TOKEN)[0].status, 503)  # KV 없음
        self.assertEqual(self.call(self.post(body), SYNC_TOKEN=TOKEN, SYNC_KV=FakeKV(fail=True))[0].status, 503)
        big = self.post(body)
        big.headers["content-length"] = str(10**6)
        self.assertEqual(self.call(big, SYNC_TOKEN=TOKEN, SYNC_KV=kv)[0].status, 413)
        self.assertEqual(kv.puts, [])
        get, _ = self.call(FakeRequest("GET", "https://x.workers.dev/sync", {"authorization": f"Bearer {TOKEN}"}), SYNC_TOKEN=TOKEN, SYNC_KV=FakeKV('{"config":{"targetKcal":1}}'))
        self.assertEqual(get.status, 405)
        self.assertNotIn("targetKcal", get.body)
        root, _ = self.call(FakeRequest("GET", "https://x.workers.dev/", {}), SYNC_TOKEN=TOKEN)
        self.assertEqual(root.body, "ok")


if __name__ == "__main__":
    unittest.main()
