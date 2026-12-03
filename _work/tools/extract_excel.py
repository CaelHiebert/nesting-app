"""Extract the raw rows of the real Odoo Excel export into _work/app/data/excel_raw.json.

Run from anywhere:  python -I _work/tools/extract_excel.py
The app shows these rows verbatim in the "Excel preview" tab (real column headers, real cells).
"""
import json, os, sys, datetime
import openpyxl

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, "..", ".."))
SRC = os.path.join(ROOT, "Orden de producción (mrp.production) (23).xlsx")
OUT = os.path.join(ROOT, "_work", "app", "data", "excel_raw.json")

wb = openpyxl.load_workbook(SRC, data_only=True, read_only=True)
ws = wb.worksheets[0]
rows = [list(r) for r in ws.iter_rows(values_only=True)]
st = os.stat(SRC)
out = {
    "file_name": os.path.basename(SRC),
    "size_bytes": st.st_size,
    "modified": datetime.datetime.fromtimestamp(st.st_mtime).strftime("%Y-%m-%dT%H:%M:%S"),
    "sheet": ws.title,
    "headers": rows[0],
    "rows": rows[1:],
}
with open(OUT, "w", encoding="utf-8") as f:
    json.dump(out, f, ensure_ascii=False, separators=(",", ":"))
print("wrote", OUT, len(out["rows"]), "rows", out["size_bytes"], "bytes", out["modified"])
