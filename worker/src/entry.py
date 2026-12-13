"""Cloudflare Python Workers 텔레그램 알림 발송기.

secret: TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, CONFIG(앱에서 복사한 JSON), SYNC_TOKEN(자동 동기화, 선택)
KV 바인딩(선택): SYNC_KV — 앱이 POST /sync로 보낸 설정·기록. 있으면 cron이 CONFIG보다 먼저 읽는다.
var: DRY_RUN = "1" 이면 보내지 않고 로그만 남긴다.
"""
import json
import time

from workers import Response, WorkerEntrypoint, fetch

from notify import messages_at, parse_config
from sync import KV_KEY, MAX_BODY, handle, load_stored

# 메뉴 데이터는 Python 모듈로 묶는다 (번들의 .json 파일은 런타임에서 경로로 읽을 수 없다).
# 모듈 최상위에서 읽어 두면 배포 때 메모리 스냅샷에 포함된다.
from menus_data import DATA


def _env(env, name):
    return getattr(env, name, None)


async def send_telegram(token, chat_id, text):
    res = await fetch(
        f"https://api.telegram.org/bot{token}/sendMessage",
        method="POST",
        headers={"content-type": "application/json"},
        body=json.dumps({"chat_id": chat_id, "text": text, "disable_web_page_preview": True}),
    )
    if not res.ok:
        raise RuntimeError(f"telegram {res.status}")


async def load_config(env):
    """KV에 앱이 보낸 설정이 있으면 그것, 없으면 CONFIG secret. 반환: (cfg, logs, 출처)"""
    kv = _env(env, "SYNC_KV")
    if kv is not None:
        try:
            stored = load_stored(await kv.get(KV_KEY))
        except Exception:  # KV 오류면 secret으로 (내용은 로그에 남기지 않는다)
            stored = None
            print("[sync] KV 읽기 실패, CONFIG 사용")
        if stored:
            cfg, logs, _ = stored
            try:
                return parse_config(cfg), logs, "kv"
            except ValueError:
                print("[sync] KV 설정이 올바르지 않아 CONFIG 사용")
    return parse_config(_env(env, "CONFIG")), {}, "secret"


def _path(url):
    rest = url.split("://", 1)[-1]
    p = "/" + rest.split("/", 1)[1] if "/" in rest else "/"
    return p.split("?", 1)[0].split("#", 1)[0]


class Default(WorkerEntrypoint):
    async def scheduled(self, controller, env=None, ctx=None):
        # Python Workers(WorkerEntrypoint)에서는 바인딩·secret이 self.env에 있다.
        # 로컬 런타임(pywrangler dev)에서 scheduled의 env 인자는 None으로 왔다.
        env = getattr(self, "env", None) or env
        cfg, logs, source = await load_config(env)
        token, chat_id = _env(env, "TELEGRAM_BOT_TOKEN"), _env(env, "TELEGRAM_CHAT_ID")
        dry = _env(env, "DRY_RUN") == "1" or not token or not chat_id
        msgs = messages_at(cfg, int(controller.scheduledTime), DATA, logs)
        if dry:
            # 런타임이 넘긴 값 확인용 (토큰·chat ID·CONFIG 내용은 찍지 않는다)
            print(f"[dry-run] scheduledTime={int(controller.scheduledTime)} cron={controller.cron} 설정={source} 알림 {len(msgs)}개")
        for m in msgs:
            if dry:
                print(f"[dry-run] {m['kind']} {m['date']}\n{m['text']}")
            else:
                await send_telegram(token, chat_id, m["text"])

    # POST /sync만 받는다. 저장한 값을 돌려주는 경로는 없다.
    async def fetch(self, request):
        env = getattr(self, "env", None)
        path = _path(str(request.url))
        if path != "/sync":
            return Response("ok")
        headers = request.headers
        origin = headers.get("origin")
        body = None
        try:
            length = int(headers.get("content-length") or 0)
        except ValueError:
            length = MAX_BODY + 1
        if request.method == "POST" and length <= MAX_BODY:
            body = (await request.text()).encode("utf-8")
        elif request.method != "POST":
            body = b""
        status, out_headers, text, stored = handle(request.method, path, origin, headers.get("authorization"), body,
                                                  _env(env, "SYNC_TOKEN"), time.time() * 1000)
        if stored is not None:
            kv = _env(env, "SYNC_KV")
            if kv is None:
                status, text = 503, "sync storage missing"
            else:
                try:
                    await kv.put(KV_KEY, stored)
                except Exception:
                    status, text = 503, "retry later"
        print(f"[sync] {request.method} {status}")  # 토큰·본문은 남기지 않는다
        return Response(text, status=status, headers=out_headers)
