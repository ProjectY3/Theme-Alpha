"""验证 baostock 6月数据"""
import baostock as bs
import datetime

bs.login()

codes = {
    "sh.000001": "上证指数",
    "sh.000300": "沪深300",
    "sz.399006": "创业板指",
}

for code, name in codes.items():
    print(f"\n=== {name} ({code}) 6月数据 ===")
    rs = bs.query_history_k_data_plus(
        code, "date,close",
        start_date="2026-06-01",
        end_date="2026-06-25",
        frequency="d"
    )
    rows = []
    while rs.next():
        rows.append(rs.get_row_data())
    for r in rows:
        print(f"  {r[0]}  close={r[1]}")

bs.logout()
