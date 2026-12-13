"""앱 → 발송기 자동 동기화 (POST /sync). 런타임과 떨어진 순수 함수라 tests/python/test_sync.py로 확인한다.

- 인증: Authorization: Bearer <SYNC_TOKEN>. 상수 시간 비교(hmac.compare_digest). SYNC_TOKEN이 없거나 짧으면 동기화를 끈다.
- CORS: https://carter0818-hong.github.io 에서 온 요청만 허용. 다른 Origin이 붙은 요청은 거절한다.
- 본문은 MAX_BODY 바이트까지, CONFIG는 parse_config로 검사한다.
- 저장한 값을 돌려주는 GET은 없다. 오류 응답과 로그에는 토큰·본문 내용을 넣지 않는다.
- KV 무료 한도(공식 문서, 2026-12-13 확인): 읽기 하루 100,000, 쓰기 하루 1,000, 같은 키 쓰기 1초 1번.
  cron(5분)이 하루 288번 읽고, 앱은 바뀐 뒤 몇 초 모아서(debounce) 보낸다.
"""
import hmac
import json
import re

from notify import parse_config

ALLOWED_ORIGIN = "https://carter0818-hong.github.io"
MAX_BODY = 64 * 1024
MIN_TOKEN_LEN = 32
KV_KEY = "state"
MAX_LOG_DAYS = 3
_DATE = re.compile(r"^\d{4}-\d{2}-\d{2}$")


def cors_headers(origin):
    if origin != ALLOWED_ORIGIN:
        return {"Vary": "Origin"}
    return {
        "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
        "Access-Control-Allow-Methods": "POST, OPTIONS",
        "Access-Control-Allow-Headers": "authorization, content-type",
        "Access-Control-Max-Age": "600",
        "Vary": "Origin",
    }


def token_ok(auth_header, token):
    """Bearer 토큰 상수 시간 비교. 서버 토큰이 없거나 짧으면 항상 False."""
    if not token or len(token) < MIN_TOKEN_LEN:
        return False
    given = auth_header or ""
    if not given.startswith("Bearer "):
        given = ""
    return hmac.compare_digest(given[7:].encode("utf-8"), token.encode("utf-8"))


def _int_in(v, lo, hi):
    if isinstance(v, bool) or not isinstance(v, (int, float)) or v != v:
        return None
    n = int(round(v))
    return n if lo <= n <= hi else None


def clean_logs(raw):
    """{날짜: {kcal, waterMl}} 최근 MAX_LOG_DAYS일만. 숫자가 아니거나 범위 밖이면 그 값은 버린다."""
    out = {}
    if not isinstance(raw, dict):
        return out
    for d in sorted((k for k in raw if isinstance(k, str) and _DATE.match(k)), reverse=True)[:MAX_LOG_DAYS]:
        v = raw[d] if isinstance(raw[d], dict) else {}
        item = {}
        kcal = _int_in(v.get("kcal"), 0, 20000)
        water = _int_in(v.get("waterMl"), 0, 20000)
        if kcal is not None:
            item["kcal"] = kcal
        if water is not None:
            item["waterMl"] = water
        if item:
            out[d] = item
    return out


def handle(method, path, origin, auth, body, token, now_ms):
    """요청 하나를 처리한다. 반환: (status, headers, text, 저장할 문자열 또는 None)"""
    h = cors_headers(origin)
    if path != "/sync":
        return 404, h, "not found", None
    if origin and origin != ALLOWED_ORIGIN:
        return 403, h, "forbidden", None
    if method == "OPTIONS":
        return 204, h, "", None
    if method != "POST":
        return 405, {**h, "Allow": "POST, OPTIONS"}, "method not allowed", None
    if body is None or len(body) > MAX_BODY:
        return 413, h, "too large", None
    if not token or len(token) < MIN_TOKEN_LEN:
        return 503, h, "sync disabled", None
    if not token_ok(auth, token):
        return 401, h, "unauthorized", None
    try:
        data = json.loads(body.decode("utf-8"))
        if not isinstance(data, dict) or not isinstance(data.get("config"), dict):
            raise ValueError
        parse_config(data["config"])  # 발송기가 읽을 수 있는 설정인지
    except (ValueError, UnicodeDecodeError, RecursionError):
        return 400, h, "bad request", None
    stored = json.dumps({"config": data["config"], "logs": clean_logs(data.get("logs")), "savedAt": int(now_ms)},
                        ensure_ascii=False, separators=(",", ":"))
    return 200, {**h, "content-type": "application/json"}, json.dumps({"ok": True, "savedAt": int(now_ms)}), stored


def load_stored(text):
    """KV 값 → (config dict, logs dict, savedAt) 또는 None (없거나 깨졌으면)"""
    if not text:
        return None
    try:
        data = json.loads(text)
        cfg = data["config"]
        if not isinstance(cfg, dict):
            return None
        return cfg, clean_logs(data.get("logs")), data.get("savedAt")
    except (ValueError, KeyError, TypeError):
        return None
