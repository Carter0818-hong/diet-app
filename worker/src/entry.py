"""Cloudflare Python Workers 텔레그램 알림 발송기.

secret: TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, CONFIG(앱에서 복사한 JSON)
var: DRY_RUN = "1" 이면 보내지 않고 로그만 남긴다.
"""
import json
from pathlib import Path

from workers import Response, WorkerEntrypoint, fetch

from notify import messages_at, parse_config

# 모듈 최상위에서 읽어 두면 배포 때 메모리 스냅샷에 포함된다.
MENUS = json.loads((Path(__file__).parent / "menus.json").read_text(encoding="utf-8"))["menus"]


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


class Default(WorkerEntrypoint):
    async def scheduled(self, controller, env, ctx):
        cfg = parse_config(_env(env, "CONFIG"))
        token, chat_id = _env(env, "TELEGRAM_BOT_TOKEN"), _env(env, "TELEGRAM_CHAT_ID")
        dry = _env(env, "DRY_RUN") == "1" or not token or not chat_id
        for m in messages_at(cfg, int(controller.scheduledTime), MENUS):
            if dry:
                print(f"[dry-run] {m['kind']} {m['date']}\n{m['text']}")
            else:
                await send_telegram(token, chat_id, m["text"])

    # 브라우저로 열어도 설정 내용을 보여주지 않는다.
    async def fetch(self, request):
        return Response("ok")
