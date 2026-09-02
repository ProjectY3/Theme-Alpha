"""日报 API"""
from typing import Optional
from fastapi import APIRouter

from theme_alpha.engines.daily_report import generate_daily_report, report_to_markdown
from theme_alpha.engines.advisor import build_advisor_report, advisor_to_markdown

router = APIRouter()


@router.get("")
def daily_report(date: Optional[str] = None, theme: str = "AI",
                 format: str = "json"):
    """收盘复盘日报。format=json 返回字典，format=markdown 返回渲染好的文本"""
    report = generate_daily_report(date=date, theme=theme, initialize_schema=False)
    if format == "markdown":
        return {"date": report["date"], "markdown": report_to_markdown(report)}
    return report

@router.get("/advisor")
def advisor_report(date: Optional[str] = None, theme: str = "AI",
                   format: str = "json"):
    """Return Advisor Engine report for web and notification clients."""
    report = build_advisor_report(theme=theme, date=date, initialize_schema=False)
    if format == "markdown":
        return {"date": report.get("date"), "markdown": advisor_to_markdown(report)}
    return report
