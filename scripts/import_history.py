"""Імпорт історичних витрат з xlsx (папка Буджет\\Витрати) у базу застосунку.

Запуск:
    python scripts/import_history.py                 # усі файли, локальна база
    python scripts/import_history.py 2026-11         # лише один місяць
    python scripts/import_history.py --remote        # у продакшн-базу
    python scripts/import_history.py --dry-run       # тільки звіт, без запису
    python scripts/import_history.py --file=шлях.xlsx --user=zhenia   # окремий файл одного користувача
                                                     # (назва файлу = YYYY-MM, рахунок у файлі ігнорується)

Правила (рішення Андрія 2026-12-16):
- беремо ТІЛЬКИ папку «Витрати»: «Витрати сонечка» дублює рахунок «Дженя»;
- рахунок → користувач за data/categories.seed.json → accounts;
- стара категорія → нова за sources; source_tags додають тег (Паливо → #Заправка);
- тег «Компенсовано» стає прапорцем compensated;
- суми округлюються до цілих гривень.

Повторний запуск безпечний: для кожного місяця видаляються імпортовані рядки, які в застосунку
НЕ редагувались, і вставляються заново. Відредаговані в застосунку рядки не чіпаються.
SQL пишеться в .import/ (у git не потрапляє — там особисті дані).
"""

import hashlib
import json
import subprocess
import sys
from collections import Counter, defaultdict
from datetime import date, datetime
from decimal import ROUND_HALF_UP, Decimal
from pathlib import Path

import openpyxl

ROOT = Path(__file__).resolve().parent.parent
SOURCE_DIR = ROOT.parent / "Витрати"
OUT_DIR = ROOT / ".import"
SEED = json.loads((ROOT / "data" / "categories.seed.json").read_text(encoding="utf-8"))

args = [a for a in sys.argv[1:] if not a.startswith("--")]
opt = dict(a[2:].split("=", 1) for a in sys.argv[1:] if a.startswith("--") and "=" in a)
FILE, USER = opt.get("file"), opt.get("user")
REMOTE = "--remote" in sys.argv
DRY = "--dry-run" in sys.argv

CAT_BY_SOURCE = {}
TAG_BY_SOURCE = {}
for c in SEED["categories"]:
    for s in c["sources"] + [c["name"]]:
        CAT_BY_SOURCE[s.lower()] = c["name"]
    for s, t in c.get("source_tags", {}).items():
        TAG_BY_SOURCE[s.lower()] = t
TAG_ALIAS = {v.lower(): canon for canon, variants in SEED["tag_aliases"].items() for v in variants}
ACCOUNTS = SEED["accounts"]


def q(v):
    if v is None:
        return "NULL"
    if isinstance(v, (int, float)):
        return str(v)
    return "'" + str(v).replace("'", "''") + "'"


def norm_tag(t):
    t = " ".join(str(t).replace("#", "").split())
    return TAG_ALIAS.get(t.lower(), t)


def read_file(path):
    ws = openpyxl.load_workbook(path, data_only=True)["Витрати"]
    rows = list(ws.iter_rows(values_only=True))
    header = [str(h).strip() if h else "" for h in rows[1]]
    col = {h: i for i, h in enumerate(header) if h}
    amount_col = col.get("Сума у валюті рахунку", col.get("Сума у валюті за замовчуванням"))
    for r in rows[2:]:
        if not r or r[0] is None:
            continue
        d = r[0]
        if isinstance(d, datetime):
            d = d.date()
        if not isinstance(d, date):
            d = datetime.strptime(str(d)[:10], "%Y-%m-%d").date()
        get = lambda name: r[col[name]] if name in col and col[name] < len(r) else None
        yield {
            "date": d.isoformat(),
            "category": str(get("Категорія") or "").strip(),
            "account": str(get("Рахунок") or "").strip(),
            "amount": r[amount_col],
            "tags": str(get("Теги") or ""),
            "comment": str(get("Коментувати") or "").strip(),
        }


def main():
    files = [Path(FILE)] if FILE else sorted(SOURCE_DIR.glob("*.xlsx"))
    if FILE and not USER:
        sys.exit("Для --file потрібен --user=<логін>")
    if args:
        files = [f for f in files if f.stem in args]
    if not files:
        sys.exit(f"Немає файлів у {SOURCE_DIR}")

    stmts, report = [], Counter()
    unknown_cats, unknown_accounts = Counter(), Counter()
    total_raw = 0  # сума так, як її бачить BI (Int64 = округлення)
    per_month = defaultdict(int)

    for f in files:
        month = f.stem  # YYYY-MM
        # повторний імпорт: прибираємо нередаговані рядки цього місяця
        only = f" AND user_id = (SELECT id FROM users WHERE login = {q(USER)})" if USER else ""
        stmts.append(
            "DELETE FROM expense_tags WHERE expense_id IN (SELECT id FROM expenses WHERE source = 'import' AND external_id LIKE 'xlsx:%' "
            f"AND date LIKE {q(month + '%')} AND updated_at = created_at{only});"
        )
        stmts.append(
            f"DELETE FROM expenses WHERE source = 'import' AND external_id LIKE 'xlsx:%' AND date LIKE {q(month + '%')} AND updated_at = created_at{only};"
        )
        seen = Counter()
        for row in read_file(f):
            amount = int(Decimal(str(row["amount"] or 0)).copy_abs().quantize(Decimal("1"), ROUND_HALF_UP))
            if amount <= 0:
                report["нульова сума, пропущено"] += 1
                continue
            total_raw += amount
            per_month[row["date"][:7]] += amount

            login = USER or ACCOUNTS.get(row["account"])
            if not login:
                unknown_accounts[row["account"]] += 1
                continue
            cat = CAT_BY_SOURCE.get(row["category"].lower())
            if not cat:
                unknown_cats[row["category"]] += 1

            tags = [norm_tag(t) for t in row["tags"].split(",") if t.strip()]
            compensated = any(t.lower() == "компенсовано" for t in tags)
            tags = [t for t in tags if t.lower() != "компенсовано"]
            extra = TAG_BY_SOURCE.get(row["category"].lower())
            if extra and extra.lower() not in {t.lower() for t in tags}:
                tags.append(extra)
            tags = list(dict.fromkeys(tags))[:10]

            key = "|".join([row["date"], row["category"], f"@{USER}" if USER else row["account"], str(amount), row["comment"], row["tags"]])
            seen[key] += 1
            ext = "xlsx:" + hashlib.sha1(f"{key}#{seen[key]}".encode()).hexdigest()[:24]
            eid = hashlib.sha1(ext.encode()).hexdigest()
            eid = f"{eid[:8]}-{eid[8:12]}-{eid[12:16]}-{eid[16:20]}-{eid[20:32]}"

            stmts.append(
                "INSERT OR IGNORE INTO expenses (id, user_id, date, amount, category_id, comment, compensated, source, external_id) "
                f"SELECT {q(eid)}, (SELECT id FROM users WHERE login = {q(login)}), {q(row['date'])}, {amount}, "
                f"(SELECT id FROM categories WHERE name = {q(cat)}), {q(row['comment'])}, {1 if compensated else 0}, 'import', {q(ext)} "
                f"WHERE EXISTS (SELECT 1 FROM users WHERE login = {q(login)});"
            )
            for t in tags:
                stmts.append(
                    f"INSERT OR IGNORE INTO expense_tags (expense_id, tag) SELECT {q(eid)}, {q(t)} "
                    f"WHERE EXISTS (SELECT 1 FROM expenses WHERE id = {q(eid)});"
                )
            report["рядків"] += 1
            report["компенсовано"] += compensated

    print(f"Файлів: {len(files)}  рядків до імпорту: {report['рядків']}  сума: {total_raw:,}".replace(",", " "))
    print(f"Компенсованих: {report['компенсовано']}")
    if unknown_cats:
        print("Категорії без відповідника (підуть як «Без категорії»):", dict(unknown_cats))
    if unknown_accounts:
        print("Невідомі рахунки (рядки пропущено):", dict(unknown_accounts))
    if report["нульова сума, пропущено"]:
        print("Пропущено з нульовою сумою:", report["нульова сума, пропущено"])

    if DRY:
        return
    OUT_DIR.mkdir(exist_ok=True)
    out = OUT_DIR / "import.sql"
    out.write_text("\n".join(stmts) + "\n", encoding="utf-8")
    cmd = ["npx", "wrangler", "d1", "execute", "moneysaver", "--remote" if REMOTE else "--local", "--file", str(out), "-y"]
    subprocess.run(" ".join(f'"{c}"' if " " in c else c for c in cmd), shell=True, check=True, cwd=ROOT)
    print("Готово.")


if __name__ == "__main__":
    main()
