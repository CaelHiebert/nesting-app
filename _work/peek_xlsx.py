import sys, collections
import openpyxl

wb = openpyxl.load_workbook(sys.argv[1], data_only=True)
for ws in wb.worksheets:
    print("SHEET", repr(ws.title), ws.max_row, "rows x", ws.max_column, "cols")
    rows = list(ws.iter_rows(values_only=True))
    print("HEADERS:", rows[0])
    for r in rows[1:7]:
        print(r)
    print("...")
    for r in rows[-2:]:
        print(r)
    hdr = rows[0]
    for ci, h in enumerate(hdr):
        vals = [r[ci] for r in rows[1:] if r[ci] is not None]
        uniq = collections.Counter(map(str, vals))
        print(f"COL {ci} {h!r}: non-null={len(vals)} unique={len(uniq)} top={uniq.most_common(4)}")
