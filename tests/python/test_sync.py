"""POST /sync 처리 (인증·CORS·크기·검증·GET 없음). 토큰은 테스트용 가짜 값."""
import json
import unittest

import helpers  # noqa: F401  (경로 설정)
from notify import build_message, intake_line, parse_config
from sync import ALLOWED_ORIGIN, MAX_BODY, clean_logs, handle, load_stored, token_ok
from helpers import load_data

TOKEN = "t" * 40  # 테스트용 가짜 토큰
AUTH = f"Bearer {TOKEN}"
BODY = json.dumps({"config": {"targetKcal": 1700}, "logs": {"2026-12-14": {"kcal": 1234.4, "waterMl": 1500}}}).encode()


def call(method="POST", origin=ALLOWED_ORIGIN, auth=AUTH, body=BODY, token=TOKEN, path="/sync"):
    return handle(method, path, origin, auth, body, token, 1797199200000)


class SyncTest(unittest.TestCase):
    def test_success_stores_validated_value(self):
        status, h, text, stored = call()
        self.assertEqual(status, 200)
        self.assertEqual(h["Access-Control-Allow-Origin"], ALLOWED_ORIGIN)
        cfg, logs, saved = load_stored(stored)
        self.assertEqual(parse_config(cfg)["targetKcal"], 1700)
        self.assertEqual(logs, {"2026-12-14": {"kcal": 1234, "waterMl": 1500}})
        self.assertEqual(saved, 1797199200000)
        self.assertNotIn(TOKEN, stored + text)

    def test_auth(self):
        for auth in (None, "", TOKEN, "Bearer ", "Bearer " + "t" * 39, "Bearer " + "x" * 40, "bearer " + TOKEN, "Bearer " + TOKEN + "x"):
            status, _, text, stored = call(auth=auth)
            self.assertEqual((status, text, stored), (401, "unauthorized", None), auth)
        # 서버 토큰이 없거나 짧으면 동기화 꺼짐
        self.assertEqual(call(token=None)[0], 503)
        self.assertEqual(call(token="short", auth="Bearer short")[0], 503)
        self.assertFalse(token_ok("Bearer short", "short"))

    def test_cors(self):
        self.assertEqual(call(method="OPTIONS")[0], 204)
        for bad in ("https://evil.example", "http://carter0818-hong.github.io", "https://carter0818-hong.github.io.evil.example", "null"):
            status, h, _, stored = call(origin=bad)
            self.assertEqual((status, stored), (403, None), bad)
            self.assertNotIn("Access-Control-Allow-Origin", h)
            self.assertEqual(call(method="OPTIONS", origin=bad)[0], 403)
        self.assertEqual(call(origin=None)[0], 200)  # 브라우저가 아닌 요청(Origin 없음)은 토큰만 본다

    def test_no_get_and_other_paths(self):
        for m in ("GET", "PUT", "DELETE", "HEAD"):
            status, _, text, stored = call(method=m, body=b"")
            self.assertEqual(status, 405)
            self.assertIsNone(stored)
            self.assertNotIn("1700", text)
        self.assertEqual(call(path="/sync/state")[0], 404)

    def test_size_and_validation_errors_hide_content(self):
        big = json.dumps({"config": {"x": "a" * MAX_BODY}}).encode()
        self.assertEqual(call(body=big)[:3:2], (413, "too large"))
        self.assertEqual(call(body=None)[0], 413)
        for body in (b"{bad", b"[]", b'{"config": "x"}', b'{"logs": {}}', "{\"config\": {\"a\": \"\udc80\"}}".encode("utf-8", "surrogatepass"), b"\xff\xfe"):
            status, _, text, stored = call(body=body)
            self.assertEqual((status, text, stored), (400, "bad request", None), body[:20])

    def test_clean_logs(self):
        raw = {"2026-12-14": {"kcal": 1500, "waterMl": "1000"}, "2026-12-13": {"kcal": -5, "waterMl": 800}, "x": {"kcal": 1},
               "2026-12-12": {"kcal": True}, "2026-12-11": {"kcal": 900}, "2026-12-10": {"kcal": 900}}
        self.assertEqual(clean_logs(raw), {"2026-12-14": {"kcal": 1500}, "2026-12-13": {"waterMl": 800}})
        self.assertEqual(clean_logs("x"), {})
        self.assertIsNone(load_stored("{bad"))
        self.assertIsNone(load_stored(None))


class IntakeMessageTest(unittest.TestCase):
    def test_recorded_intake_only_with_values(self):
        data = load_data()
        cfg = parse_config({"targetKcal": 1800})
        logs = {"2026-12-14": {"kcal": 1234, "waterMl": 1500}}
        self.assertEqual(intake_line(logs, "2026-12-14"), "📝 오늘 앱에 기록한 섭취 1,234kcal · 물 1,500ml (마지막 동기화 기준)")
        self.assertIsNone(intake_line(logs, "2026-12-15"))
        self.assertIsNone(intake_line({}, "2026-12-14"))
        dinner = build_message("dinner", "2026-12-14", cfg, data, logs)
        self.assertIn("📝 지금까지 앱에 기록한 섭취 1,234kcal", dinner)
        self.assertIn("📝 오늘 앱에 기록한 섭취", build_message("plan", "2026-12-14", cfg, data, logs))
        self.assertIn("📝 오늘 앱에 기록한", build_message("bed", "2026-12-14", cfg, data, logs))
        for kind in ("dinner", "plan", "bed", "morning"):
            self.assertNotIn("기록한", build_message(kind, "2026-12-15", cfg, data, logs))  # 그날 값이 없으면 줄 없음
            self.assertNotIn("기록한", build_message(kind, "2026-12-14", cfg, data))


if __name__ == "__main__":
    unittest.main()
