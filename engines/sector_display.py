"""Sector display mapping — 内部标签 → 市场认知板块。

所有对外展示的板块名称必须通过此模块，内部标签永不直接展示。
"""
import json, os
from functools import lru_cache

_MAPPING = None
_LABEL_ORDER = None


def _load():
    global _MAPPING, _LABEL_ORDER
    if _MAPPING is not None:
        return
    path = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
                        "config", "sector_mapping.json")
    with open(path, encoding="utf-8") as f:
        data = json.load(f)
    _MAPPING = data["mappings"]
    _LABEL_ORDER = data["_rules"]["label_order"]


def display_sector(labels: list[str]) -> str:
    """将内部标签列表转换为对外展示的板块名称。

    按 label_order 优先级取第一个有映射的标签。
    来源：config/sector_mapping.json
    """
    _load()
    for lbl in _LABEL_ORDER:
        if lbl in labels and lbl in _MAPPING:
            return _MAPPING[lbl]
    # 回落：取第一个标签的映射，或直接用第一个标签
    if labels:
        first = labels[0]
        return _MAPPING.get(first, first)
    return "未知"
