# Theme Alpha Daily Close Loop Runbook

Theme Alpha is an AI trading-assistant workflow.

## 1. Import Analyst Insights

Copy and edit:

```powershell
docs\analyst_insights.template.json
```

Then import:

```powershell
python -m theme_alpha.scripts.add_analyst_insight docs\analyst_insights.template.json --theme AI --date 2026-06-05
```

The import permanently archives rows in `analyst_insights` and mirrors them into Advisor context.

## 2. Run Backtest Validation

```powershell
python -m theme_alpha.scripts.run_backtest --theme AI --start-date 2026-06-01 --end-date 2026-06-05 --horizon-days 1
```

The result is saved in `backtest_runs` and `backtest_outcomes`.

## 3. Run Post-Market Close Loop

```powershell
python -m theme_alpha.scripts.run_post_market --theme AI
```

This generates and pushes:

- Market status
- Theme ranking
- Buy, sell, and risk signals
- AI summary
- Analyst insights

Each run is archived in `post_market_runs`, with the linked backtest id when validation is enabled.
