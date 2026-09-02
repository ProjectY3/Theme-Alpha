"""Public-distribution safety contracts.

These tests protect the repository's public defaults: local execution must not
send notifications unless a caller explicitly opts in, and the bundled theme
configuration must remain a small, project-authored example universe.
"""

from __future__ import annotations

import ast
import importlib.util
import inspect
import json
import sys
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]

# Linked audit worktrees are not necessarily named ``theme_alpha``. Load the
# package from its repository root so the same test works both there and in the
# documented public clone layout.
if "theme_alpha" not in sys.modules:
    package_spec = importlib.util.spec_from_file_location(
        "theme_alpha",
        REPO_ROOT / "__init__.py",
        submodule_search_locations=[str(REPO_ROOT)],
    )
    assert package_spec and package_spec.loader
    package = importlib.util.module_from_spec(package_spec)
    sys.modules["theme_alpha"] = package
    package_spec.loader.exec_module(package)

from theme_alpha.engines.advisor import generate_advisor_report
from theme_alpha.engines.alert import build_and_save_intraday_alerts
from theme_alpha.engines.analyst import generate_analyst_report
from theme_alpha.engines.post_market import run_post_market_close_loop
from theme_alpha.main import run_pipeline
from theme_alpha.scripts.run_assistant import run_assistant_once


def _default(callable_object, parameter: str):
    return inspect.signature(callable_object).parameters[parameter].default


def _cli_options(path: Path) -> set[str]:
    tree = ast.parse(path.read_text(encoding="utf-8"))
    options: set[str] = set()
    for node in ast.walk(tree):
        if not isinstance(node, ast.Call):
            continue
        if not isinstance(node.func, ast.Attribute) or node.func.attr != "add_argument":
            continue
        for argument in node.args:
            if isinstance(argument, ast.Constant) and isinstance(argument.value, str):
                options.add(argument.value)
    return options


def _assert_notification_capable_public_apis_default_to_disabled():
    assert _default(run_pipeline, "push_feishu") is False
    assert _default(generate_advisor_report, "push_feishu") is False
    assert _default(build_and_save_intraday_alerts, "push_feishu") is False
    assert _default(generate_analyst_report, "push_feishu") is False
    assert _default(run_post_market_close_loop, "push_feishu") is False
    assert _default(run_assistant_once, "push") is False


def _assert_command_line_notification_delivery_requires_explicit_opt_in():
    for relative_path in ("main.py", "scripts/run_post_market.py"):
        options = _cli_options(REPO_ROOT / relative_path)
        assert "--push" in options
        assert "--no-push" not in options


def _assert_public_notification_configuration_is_disabled():
    for filename in ("advisor.json", "alert.json", "analyst.json"):
        config = json.loads((REPO_ROOT / "config" / filename).read_text(encoding="utf-8"))
        assert config["feishu"]["enabled"] is False

    notification = json.loads(
        (REPO_ROOT / "config" / "notification_config.json").read_text(encoding="utf-8")
    )
    assert notification["channels"]["feishu"]["enabled"] is False
    assert all(rule["enabled"] is False for rule in notification["rules"].values())


def _assert_example_theme_universe_is_small_explicit_and_well_formed():
    theme = json.loads((REPO_ROOT / "themes" / "AI" / "stocks.json").read_text(encoding="utf-8"))
    stocks = theme["stocks"]
    assert [(stock["code"], stock["name"], stock["market"]) for stock in stocks] == [
        ("300308", "中际旭创", "sz"),
        ("300502", "新易盛", "sz"),
        ("002230", "科大讯飞", "sz"),
        ("688256", "寒武纪", "sh"),
        ("688111", "金山办公", "sh"),
    ]
    assert len({stock["code"] for stock in stocks}) == len(stocks)
    assert all(len(stock["code"]) == 6 and stock["code"].isdigit() for stock in stocks)


def _assert_example_theme_concepts_only_reference_example_universe():
    theme = json.loads((REPO_ROOT / "themes" / "AI" / "stocks.json").read_text(encoding="utf-8"))
    concepts = json.loads((REPO_ROOT / "themes" / "AI" / "concepts.json").read_text(encoding="utf-8"))
    names = {stock["name"] for stock in theme["stocks"]}
    assert set(concepts).issubset(names)
    assert concepts == {
        "中际旭创": ["光通信基础设施"],
        "新易盛": ["光通信基础设施"],
        "科大讯飞": ["人工智能应用"],
        "寒武纪": ["AI芯片"],
        "金山办公": ["生产力软件"],
    }


class PublicDefaultTests(unittest.TestCase):
    def test_notification_capable_public_apis_default_to_disabled(self):
        _assert_notification_capable_public_apis_default_to_disabled()

    def test_command_line_notification_delivery_requires_explicit_opt_in(self):
        _assert_command_line_notification_delivery_requires_explicit_opt_in()

    def test_public_notification_configuration_is_disabled(self):
        _assert_public_notification_configuration_is_disabled()

    def test_example_theme_universe_is_small_explicit_and_well_formed(self):
        _assert_example_theme_universe_is_small_explicit_and_well_formed()

    def test_example_theme_concepts_only_reference_example_universe(self):
        _assert_example_theme_concepts_only_reference_example_universe()


if __name__ == "__main__":
    unittest.main()
