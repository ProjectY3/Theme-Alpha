"""配置加载模块"""
import json
import os
from pathlib import Path


BASE_DIR = Path(__file__).resolve().parent.parent
CONFIG_DIR = BASE_DIR / "config"
THEMES_DIR = BASE_DIR / "themes"
DATA_DIR = BASE_DIR / "data"
REPORTS_DIR = BASE_DIR / "reports"


def load_json(path: Path) -> dict:
    with open(path, "r", encoding="utf-8") as f:
        return json.load(f)


def load_scoring_config() -> dict:
    return load_json(CONFIG_DIR / "scoring.json")


def load_theme_config(theme_name: str) -> dict:
    return load_json(THEMES_DIR / theme_name / "stocks.json")


def load_theme_concepts(theme_name: str) -> dict:
    return load_json(THEMES_DIR / theme_name / "concepts.json")


def load_db_config() -> dict:
    return load_json(CONFIG_DIR / "database.json")


def load_market_config() -> dict:
    return load_json(CONFIG_DIR / "market.json")


def load_signals_config() -> dict:
    return load_json(CONFIG_DIR / "signals.json")


def load_notification_config() -> dict:
    return load_json(CONFIG_DIR / "notification.json")


def load_label_config() -> dict:
    return load_json(CONFIG_DIR / "label.json")


def load_execution_config() -> dict:
    return load_json(CONFIG_DIR / "execution.json")


def load_analyst_config() -> dict:
    return load_json(CONFIG_DIR / "analyst.json")


def load_advisor_config() -> dict:
    return load_json(CONFIG_DIR / "advisor.json")


def load_news_config() -> dict:
    return load_json(CONFIG_DIR / "news.json")


def load_insight_config() -> dict:
    return load_json(CONFIG_DIR / "insight.json")


def load_alert_config() -> dict:
    return load_json(CONFIG_DIR / "alert.json")


def load_assistant_config() -> dict:
    return load_json(CONFIG_DIR / "assistant.json")


def get_db_path() -> Path:
    env_path = os.environ.get("THEME_ALPHA_DB_PATH")
    if env_path:
        return Path(env_path)
    config = load_db_config()
    return BASE_DIR / config["db_path"]
