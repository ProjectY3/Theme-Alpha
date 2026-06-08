"""从 AkShare 拉取板块成分股，生成 themes/<theme>/stocks.json

用法:
    python -m theme_alpha.scripts.init_theme \\
        --theme semiconductor \\
        --display-name "半导体" \\
        --board "半导体" \\
        --board-type industry \\
        --top 30

board-type 可选 industry / concept，分别对应东财 行业板块 / 概念板块
top 取按总市值倒序前 N 只
"""
import argparse
import json
import sys
from pathlib import Path

import akshare as ak

BASE_DIR = Path(__file__).resolve().parent.parent
THEMES_DIR = BASE_DIR / "themes"


def fetch_board_constituents(board: str, board_type: str = "industry"):
    """拉取板块成分股，返回 DataFrame（含 代码、名称、最新价、总市值 等列）"""
    if board_type == "industry":
        df = ak.stock_board_industry_cons_em(symbol=board)
    elif board_type == "concept":
        df = ak.stock_board_concept_cons_em(symbol=board)
    else:
        raise ValueError(f"board_type must be 'industry' or 'concept', got: {board_type}")
    return df


def determine_market(code: str) -> str:
    """根据代码前缀判断市场：sh / sz / bj"""
    code = str(code).zfill(6)
    if code.startswith(("60", "68", "51", "58")):
        return "sh"
    if code.startswith(("00", "30", "15", "16")):
        return "sz"
    if code.startswith(("8", "9", "43")):
        return "bj"
    return "sh"


def build_stocks_json(theme: str, display_name: str, description: str, df, top: int):
    df = df.copy()

    if "总市值" in df.columns:
        df = df.sort_values("总市值", ascending=False)
    elif "成交额" in df.columns:
        df = df.sort_values("成交额", ascending=False)

    df = df.head(top)

    stocks = []
    for _, row in df.iterrows():
        code = str(row.get("代码", "")).zfill(6)
        name = str(row.get("名称", "")).strip()
        if not code or not name:
            continue
        stocks.append({
            "code": code,
            "name": name,
            "market": determine_market(code),
        })

    return {
        "theme_name": theme,
        "display_name": display_name,
        "description": description,
        "index_method": "equal_weight",
        "stocks": stocks,
    }


def write_theme_files(theme: str, payload: dict):
    theme_dir = THEMES_DIR / theme
    theme_dir.mkdir(parents=True, exist_ok=True)

    stocks_path = theme_dir / "stocks.json"
    with open(stocks_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
    print(f"  [OK] 写入 {stocks_path} ({len(payload['stocks'])} 只)")

    concepts_path = theme_dir / "concepts.json"
    if not concepts_path.exists():
        concepts = {s["name"]: [payload["display_name"]] for s in payload["stocks"]}
        with open(concepts_path, "w", encoding="utf-8") as f:
            json.dump(concepts, f, ensure_ascii=False, indent=2)
        print(f"  [OK] 写入 {concepts_path} (默认概念占位)")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--theme", required=True, help="主题英文 slug，如 semiconductor")
    parser.add_argument("--display-name", required=True, help="显示名，如 半导体")
    parser.add_argument("--board", required=True, help="东财板块名（精确匹配）")
    parser.add_argument("--board-type", default="industry", choices=["industry", "concept"])
    parser.add_argument("--top", type=int, default=30, help="取前 N 只（按总市值）")
    parser.add_argument("--description", default="", help="主题描述")
    args = parser.parse_args()

    print(f"拉取 {args.board_type} 板块: {args.board}")
    try:
        df = fetch_board_constituents(args.board, args.board_type)
    except Exception as e:
        print(f"[ERROR] {e}", file=sys.stderr)
        sys.exit(1)

    if df is None or df.empty:
        print("[ERROR] 板块成分股为空", file=sys.stderr)
        sys.exit(1)

    print(f"  全板块共 {len(df)} 只，取前 {args.top} 只")

    description = args.description or f"{args.display_name} 板块成分股（按总市值 TOP {args.top}，来源东财 {args.board_type}）"
    payload = build_stocks_json(args.theme, args.display_name, description, df, args.top)
    write_theme_files(args.theme, payload)


if __name__ == "__main__":
    main()
