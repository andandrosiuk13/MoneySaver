"""Імпорт місячних планів з Буджет\\План\\YYYY-MM.xlsx у ліміти застосунку.

    python scripts/import_plans.py [--remote] [--dry-run]

Плани категорій, які в застосунку обʼєднано (Паливо + Автосервіс → Авто), додаються.
Ліміт, уже заданий у застосунку, не перезаписується. Заощадження пропускаємо: це не ліміт витрат.
"""

import subprocess
import sys
from collections import defaultdict

import openpyxl

from import_history import CAT_BY_SOURCE, OUT_DIR, REMOTE, ROOT, SEED, q

SAVING = {c["name"] for c in SEED["categories"] if c["type"] == "saving"}
stmts = []
for f in sorted((ROOT.parent / "План").glob("????-??.xlsx")):
    plan, raw = defaultdict(int), 0
    for row in openpyxl.load_workbook(f, data_only=True)["План"].iter_rows(min_row=2, values_only=True):
        name, amount = str(row[0] or "").strip(), row[2]
        if not name or name == "РАЗОМ" or not amount:
            continue
        cat = CAT_BY_SOURCE.get(name.lower())
        if not cat:
            print("Невідома категорія:", f.stem, name)
        elif cat not in SAVING:
            plan[cat] += round(amount)
            raw += amount
    print(f.stem, len(plan), "категорій, разом", raw)
    stmts += [
        f"INSERT OR IGNORE INTO budgets (month, category_id, amount) SELECT {q(f.stem)}, id, {a} FROM categories WHERE name = {q(c)};"
        for c, a in plan.items()
    ]

if "--dry-run" not in sys.argv:
    OUT_DIR.mkdir(exist_ok=True)
    out = OUT_DIR / "plans.sql"
    out.write_text("\n".join(stmts) + "\n", encoding="utf-8")
    target = "--remote" if REMOTE else "--local"
    subprocess.run(f'npx wrangler d1 execute moneysaver {target} --file "{out}" -y', shell=True, check=True, cwd=ROOT)
