"""Cloudflare Python Workers 텔레그램 알림 발송기.

secret: TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, CONFIG(앱에서 복사한 JSON)
var: DRY_RUN = "1" 이면 보내지 않고 로그만 남긴다.
"""
import json

from workers import Response, WorkerEntrypoint, fetch

from notify import messages_at, parse_config

# 메뉴 데이터는 Python 모듈로 묶는다 (번들의 .json 파일은 런타임에서 경로로 읽을 수 없다).
# 모듈 최상위에서 읽어 두면 배포 때 메모리 스냅샷에 포함된다.
from menus_data import MENUS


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
    async def scheduled(self, controller, env=None, ctx=None):
        # Python Workers(WorkerEntrypoint)에서는 바인딩·secret이 self.env에 있다.
        # 로컬 런타임(pywrangler dev)에서 scheduled의 env 인자는 None으로 왔다.
        env = getattr(self, "env", None) or env
        cfg = parse_config(_env(env, "CONFIG"))
        token, chat_id = _env(env, "TELEGRAM_BOT_TOKEN"), _env(env, "TELEGRAM_CHAT_ID")
        dry = _env(env, "DRY_RUN") == "1" or not token or not chat_id
        msgs = messages_at(cfg, int(controller.scheduledTime), MENUS)
        if dry:
            # 런타임이 넘긴 값 확인용 (토큰·chat ID·CONFIG 내용은 찍지 않는다)
            print(f"[dry-run] scheduledTime={int(controller.scheduledTime)} cron={controller.cron} 알림 {len(msgs)}개")
        for m in msgs:
            if dry:
                print(f"[dry-run] {m['kind']} {m['date']}\n{m['text']}")
            else:
                await send_telegram(token, chat_id, m["text"])

    # 브라우저로 열어도 설정 내용을 보여주지 않는다.
    async def fetch(self, request):
        return Response("ok")
