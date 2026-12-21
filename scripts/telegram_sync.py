"""Забирає чеки з чату «MHP Assistant» у Telegram і передає їх у MoneySaver.

Читає чат від імені Андрія через Telegram API (Telethon). Нічого не пише в Telegram.

    pip install --target .telegram/lib telethon==1.46.0
    python scripts/telegram_sync.py --setup   # перший раз: api_id, api_hash, вхід кодом, токен застосунку
    python scripts/telegram_sync.py           # звичайний запуск (так його викликає Планувальник завдань)

Усе особисте лежить у .telegram/ (у git не потрапляє):
    config.json   api_id, api_hash, адреса застосунку, токен застосунку
    session.session  сесія Telegram — дає повний доступ до акаунта, нікому не передавати
    state.json    id останнього обробленого повідомлення
    sync.log      журнал запусків
"""

import asyncio
import json
import secrets
import subprocess
import sys
import tempfile
import hashlib
import urllib.request
from datetime import datetime, timezone
from pathlib import Path

# Telethon лежить у .telegram/lib (pip install --target), щоб скрипт працював і з Планувальника
sys.path.insert(0, str(Path(__file__).resolve().parent.parent / ".telegram" / "lib"))

ROOT = Path(__file__).resolve().parent.parent
DIR = ROOT / ".telegram"
CONFIG = DIR / "config.json"
STATE = DIR / "state.json"
LOG = DIR / "sync.log"
CHAT = "MHP Assistant"
START = datetime(2026, 12, 1, tzinfo=timezone.utc)  # раніше цього не забираємо
APP = "https://moneysaver.letssavesomemoney.workers.dev"


def log(msg):
    line = f"{datetime.now():%Y-%m-%d %H:%M:%S} {msg}"
    if sys.stdout:
        print(line)
    DIR.mkdir(exist_ok=True)
    with LOG.open("a", encoding="utf-8") as f:
        f.write(line + "\n")


def load(path, default):
    return json.loads(path.read_text(encoding="utf-8")) if path.exists() else default


def save(path, data):
    DIR.mkdir(exist_ok=True)
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")


def make_app_token(login):
    """Новий токен для застосунку: сам токен лишається тут, у базу йде лише його SHA-256."""
    token = secrets.token_urlsafe(36)
    digest = hashlib.sha256(token.encode()).hexdigest()
    sql = (
        "INSERT INTO api_tokens (token_hash, user_id, label) "
        f"SELECT '{digest}', id, 'telegram' FROM users WHERE login = '{login}';"
    )
    with tempfile.NamedTemporaryFile("w", suffix=".sql", delete=False, encoding="utf-8") as f:
        f.write(sql)
    subprocess.run(f'npx wrangler d1 execute moneysaver --remote --file "{f.name}" -y', shell=True, check=True, cwd=ROOT)
    Path(f.name).unlink()
    return token


async def find_chat(client):
    async for d in client.iter_dialogs():
        if d.name == CHAT:
            return d.entity
    raise SystemExit(f"Не знайшов чат «{CHAT}» серед діалогів")


async def run(setup):
    from telethon import TelegramClient

    cfg = load(CONFIG, {})
    if setup:
        print("Ключі з https://my.telegram.org → API development tools")
        cfg["api_id"] = int(input("api_id: ").strip())
        cfg["api_hash"] = input("api_hash: ").strip()
        cfg["app"] = APP
        if not cfg.get("token"):
            cfg["token"] = make_app_token("andrii")
        save(CONFIG, cfg)
    if not cfg.get("api_id"):
        raise SystemExit("Спершу запусти з --setup")

    client = TelegramClient(str(DIR / "session"), cfg["api_id"], cfg["api_hash"])
    if setup:
        await client.start()  # спитає номер телефону, код із Telegram і пароль 2FA, якщо є
    else:
        await client.connect()
        if not await client.is_user_authorized():
            raise SystemExit("Сесія Telegram недійсна. Запусти з --setup")

    async with client:
        chat = await find_chat(client)
        state = load(STATE, {"last_id": 0})
        batch = []
        async for m in client.iter_messages(chat, min_id=state["last_id"], reverse=True, offset_date=None if state["last_id"] else START):
            if m.out or not m.message:
                continue
            batch.append({"id": m.id, "text": m.message})
        last = max([b["id"] for b in batch], default=state["last_id"])
        if not batch:
            log("нових повідомлень немає")
            return
        req = urllib.request.Request(
            f"{cfg['app']}/api/ingest/telegram",
            data=json.dumps({"messages": batch}).encode(),
            headers={"Content-Type": "application/json", "Authorization": f"Bearer {cfg['token']}", "User-Agent": "MoneySaver-telegram-sync/1.0"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=30) as res:
            result = json.load(res)
        save(STATE, {"last_id": last})
        log(f"повідомлень {len(batch)}, додано витрат {result['added']}, не чеки {result['skipped']}")


if __name__ == "__main__":
    if sys.stdout:  # під pythonw (Планувальник) консолі немає
        sys.stdout.reconfigure(encoding="utf-8")
    try:
        asyncio.run(run("--setup" in sys.argv))
    except SystemExit:
        raise
    except Exception as e:  # у журнал, щоб було видно, чому не спрацювало
        log(f"ПОМИЛКА: {e!r}")
        raise
