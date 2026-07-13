"""Intelligence Layer — 判断为什么值得行动 + 强制压缩 + Top N 排序。

核心产品层。不新增数据链路——所有字段来自 Detection 和已有数据。
职责：相对优势、信号压缩、排序、排名理由。

系统不变量（TEAM_WORKFLOW.md 第 5 条）：
    Intelligence 每次运行必须输出 ①候选 N ②入选 M ③淘汰原因 ④Top3 排名理由。
    若 M ≈ N，则视为架构退化。Push 层只允许发送 M。
"""
from typing import Optional


def add_intelligence(setups: list, stocks: list[dict], quotes: dict) -> tuple[list, dict]:
    """Intelligence 主入口：Enrich → Compress → Rank。

    Returns:
        (ranked_setups, report) — 排名后的列表 + 完整报告
    """
    setups = _enrich(setups, stocks, quotes)
    compressed, report = _compress(setups)
    ranked = _rank(compressed)
    report["top3"] = [
        {"rank": i+1, "code": s.code, "name": s.name, "reason": getattr(s, 'rank_reason', '')}
        for i, s in enumerate(ranked[:3])
    ]
    return ranked, report


def _enrich(setups: list, stocks: list[dict], quotes: dict) -> list:
    sector_stocks = {}
    for stock in stocks:
        from theme_alpha.engines.sector_display import display_sector
        sector = display_sector(stock.get("labels", []))
        if sector not in sector_stocks:
            sector_stocks[sector] = []
        sector_stocks[sector].append(stock)
    for setup in setups:
        stock = _find_stock(setup.code, stocks)
        if not stock: continue
        quote = quotes.get(setup.code, {})
        sector_list = sector_stocks.get(setup.sector, [stock])
        setup.relative_edge = _calc_edge(stock, quote, sector_list, quotes, setup.setup_type)
    return setups


def _compress(setups: list) -> tuple[list, dict]:
    FALLBACK = {"板块唯一有效标的", ""}
    passed, rejected = [], []
    for s in setups:
        edge = s.relative_edge or ""
        if edge in FALLBACK:
            rejected.append({"code": s.code, "name": s.name, "reason": f"无实质优势（{edge}）"})
        else:
            passed.append(s)
    report = {
        "candidate_count": len(setups), "selected_count": len(passed),
        "rejected_count": len(rejected), "rejection_reasons": {},
    }
    for r in rejected:
        k = r["reason"]; report["rejection_reasons"][k] = report["rejection_reasons"].get(k, 0) + 1
    return passed, report


def _rank(setups: list) -> list:
    """排序：按信号质量降序。排名理由写入 setup.rank_reason。"""
    def score(s):
        p = s.priority or 3
        edge = s.relative_edge or ""
        edge_s = 2 if ('%' in edge or 'x' in edge) else (1 if '唯一标的' in edge else 0)
        setup_b = 3 if s.setup_type == '突破' and s.trigger_reason.startswith('放量') else \
                  1 if s.setup_type == '突破' else 0
        vol_b = 1 if '量比' in edge else 0
        return p + edge_s + setup_b + vol_b

    ranked = sorted(setups, key=score, reverse=True)
    for i, s in enumerate(ranked):
        sc = score(s)
        edge = s.relative_edge or ''
        parts = [f"综合分{sc}"]
        if s.setup_type == '突破' and s.trigger_reason.startswith('放量'):
            parts.append("放量突破（历史A级率最高）")
        if '量比' in edge:
            parts.append("板块量比第一")
        if '%' in edge:
            parts.append("有板块对比数据")
        s.rank_reason = "、".join(parts)
    return ranked


def _find_stock(code, stocks): 
    for s in stocks:
        if s["code"] == code: return s
    return None


def _calc_edge(stock, quote, sector_stocks, all_quotes, setup_type) -> str:
    if len(sector_stocks) <= 1: return "板块唯一标的"
    code = stock["code"]
    cp = quote.get("price", 0); pc = quote.get("prev_close", cp)
    if pc == 0: return "板块唯一有效标的"
    cur_chg = (cp / pc - 1) * 100
    chgs, vols = [], []
    for s in sector_stocks:
        if s["code"] == code: continue
        q = all_quotes.get(s["code"])
        if not q: continue
        p = q.get("price", 0); pv = q.get("prev_close", p)
        if pv == 0: continue
        chgs.append((p/pv-1)*100)
        v = q.get("volume", 0)
        if v > 0: vols.append(v)
    if not chgs: return "板块唯一有效标的"
    avg = sum(chgs)/len(chgs); mx = max(chgs)
    edges = []
    if setup_type == "低吸":
        if cur_chg > avg + 1: edges.append(f"抗跌（板块均{avg:.1f}%）")
    elif setup_type in ("突破", "突破-Trend"):
        if cur_chg > avg + 2: edges.append(f"领涨（板块均{avg:.1f}%）")
    elif setup_type == "龙回头":
        if cur_chg > mx - 3: edges.append("前期板块龙头")
    vol = quote.get("volume", 0)
    if vols:
        av = sum(vols)/len(vols)
        if vol > av * 1.5: edges.append(f"量比板块第一（{vol/av:.1f}x vs 均1.0x）")
    return "、".join(edges) if edges else "板块唯一有效标的"
