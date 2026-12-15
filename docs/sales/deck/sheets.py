"""Turn a sheet of a sample Excel file (docs/sales/excel-samples) into the HTML
table a slide shows. Run by hand when a sample file changes, then paste the
output over the matching <div class="xl"> in deck.html.

    python3 sheets.py parts.xlsx สรุป 14
"""
import html, re, sys
import openpyxl


def text(cell, total):
    v = cell.value
    if v is None:
        return "", ""
    if isinstance(v, str) and v.startswith("=SUBTOTAL"):
        v = total(cell)
    if isinstance(v, (int, float)):
        money = "0.00" in (cell.number_format or "")
        return (f"{v:,.2f}" if money else f"{v:,.0f}"), "amt"
    return html.escape(str(v)), ""


def sheet(path, name, keep=99):
    wb = openpyxl.load_workbook(path)
    ws = wb[name]
    cols = ws.max_column
    widths = [ws.column_dimensions[openpyxl.utils.get_column_letter(i + 1)].width or 10 for i in range(cols)]
    spans = {(r.min_row, r.min_col): r.max_col - r.min_col + 1 for r in ws.merged_cells.ranges}
    hidden = {(r.min_row, c) for r in ws.merged_cells.ranges for c in range(r.min_col + 1, r.max_col + 1)}
    head = next(r for r in range(1, ws.max_row + 1) if ws.cell(r, 2).value is not None)

    def total(cell):
        a, b = map(int, re.search(r"[A-Z]+(\d+):[A-Z]+(\d+)", cell.value).groups())
        return sum(ws.cell(r, cell.column).value or 0 for r in range(a, b + 1))

    out = ['<table><colgroup>' + "".join(f'<col style="width:{w / sum(widths) * 100:.2f}%">' for w in widths) + "</colgroup>"]
    last = ws.max_row
    for r in range(1, last + 1):
        if head + keep < r < last:
            if r == head + keep + 1:
                out.append(f'<tr class="more"><td colspan="{cols}">⋮ &nbsp; อีก {last - 1 - head - keep} แถว</td></tr>')
            continue
        cells = []
        for c in range(1, cols + 1):
            if (r, c) in hidden:
                continue
            cell = ws.cell(r, c)
            t, cls = text(cell, total)
            classes = [cls] if cls else []
            fill = cell.fill.fgColor.rgb if cell.fill and cell.fill.fill_type else None
            if fill == "FFFFFF00":
                classes.append("y")
            if r == head:
                classes = ["h"]
            elif cell.font and cell.font.b:
                classes.append("b")
            if r > head and cell.alignment and cell.alignment.horizontal == "right":
                classes.append("amt")
            span = spans.get((r, c), 1)
            cells.append(f'<td{" class=" + chr(34) + " ".join(dict.fromkeys(classes)) + chr(34) if classes else ""}{f" colspan={chr(34)}{span}{chr(34)}" if span > 1 else ""}>{t}</td>')
        out.append("<tr>" + "".join(cells) + "</tr>")
    out.append("</table>")
    tabs = "".join(f'<span class="tab{" on" if s == name else ""}">{html.escape(s)}</span>' for s in wb.sheetnames)
    return "\n".join(out), tabs


if __name__ == "__main__":
    table, tabs = sheet("../excel-samples/" + sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 99)
    print(table)
    print('<div class="xl-tabs">' + tabs + "</div>")
