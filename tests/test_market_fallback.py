import inspect
import io
import math
import os
import sys
import tempfile
import types
import unittest
from contextlib import redirect_stdout
from datetime import date, datetime
from pathlib import Path
from unittest.mock import patch

import pandas as pd


ROOT = Path(__file__).resolve().parent.parent

package = types.ModuleType("theme_alpha")
package.__path__ = [str(ROOT)]
package.__file__ = str(ROOT / "__init__.py")
sys.modules.setdefault("theme_alpha", package)

TARGET_DATE = "2026-08-07"
PRIOR_DATE = "2026-08-06"


class FixedDateTime(datetime):
    @classmethod
    def now(cls, tz=None):
        return cls(2026, 8, 7)


def eastmoney_rows(*dates: str, amount: float = 100_000_000.0) -> pd.DataFrame:
    return pd.DataFrame(
        {
            "日期": list(dates),
            "开盘": [99.0] * len(dates),
            "收盘": [100.0] * len(dates),
            "最高": [101.0] * len(dates),
            "最低": [98.0] * len(dates),
            "成交量": [1_000_000.0] * len(dates),
            "成交额": [amount] * len(dates),
            "涨跌幅": [1.0] * len(dates),
            "换手率": [1.2] * len(dates),
        }
    )


def sina_rows(
    *,
    amount: float = 102_000_000.0,
    target_close: float = 102.0,
    target_volume: float = 1_200_000.0,
    target_turnover: float = 0.012,
) -> pd.DataFrame:
    return pd.DataFrame(
        {
            "date": [date(2026, 8, 6), date(2026, 8, 7)],
            "open": [99.0, 100.0],
            "high": [101.0, max(103.0, target_close)],
            "low": [98.0, min(99.0, target_close)],
            "close": [100.0, target_close],
            "volume": [1_000_000.0, target_volume],
            "amount": [100_000_000.0, amount],
            "outstanding_share": [100_000_000.0, 100_000_000.0],
            "turnover": [0.01, target_turnover],
        }
    )


def normalized_row(
    code: str = "300308",
    row_date: str = TARGET_DATE,
    *,
    close: float = 102.0,
    amount: float = 102_000_000.0,
    volume: float = 1_200_000.0,
    turnover: float = 1.2,
) -> dict:
    return {
        "code": code,
        "name": f"股票{code}",
        "date": row_date,
        "open": 100.0,
        "close": close,
        "high": max(103.0, close),
        "low": min(99.0, close),
        "volume": volume,
        "amount": amount,
        "change_pct": 2.0,
        "turnover": turnover,
        "market_cap": None,
    }


def market_config(index_count: int = 5) -> dict:
    definitions = [
        ("sh", "000001"),
        ("hs300", "000300"),
        ("zz500", "000905"),
        ("zz1000", "000852"),
        ("cyb", "399006"),
    ][:index_count]
    weight = 1 / len(definitions)
    return {
        "indices": {
            key: {"code": code, "name": key, "weight": weight}
            for key, code in definitions
        },
        "thresholds": {
            "GREEN": {"min_change": -1.0},
            "YELLOW": {"min_change": -2.0},
            "ORANGE": {"min_change": -3.0},
            "RED": {"min_change": -100.0},
        },
        "rules": {"weighted_average_change": True},
    }


class TemporaryDatabaseTestCase(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory(prefix="theme_alpha_fallback_")
        self.db_path = Path(self.temp_dir.name) / "fallback.db"
        self.env = patch.dict(
            os.environ, {"THEME_ALPHA_DB_PATH": str(self.db_path)}
        )
        self.env.start()

        from theme_alpha.database import db

        db.init_db()
        self.db = db

    def tearDown(self):
        self.env.stop()
        self.temp_dir.cleanup()


class StockProviderFallbackTests(TemporaryDatabaseTestCase):
    def test_primary_success_does_not_call_fallback(self):
        from theme_alpha.data import fetcher

        with patch.object(
            fetcher.ak,
            "stock_zh_a_hist",
            return_value=eastmoney_rows(TARGET_DATE),
        ), patch.object(fetcher.ak, "stock_zh_a_daily") as fallback:
            result = fetcher.fetch_stock_daily(
                "300308", "中际旭创", TARGET_DATE, TARGET_DATE
            )

        fallback.assert_not_called()
        self.assertEqual(result.attrs["provider"], "eastmoney")
        self.assertEqual(result["date"].tolist(), [TARGET_DATE])

    def test_primary_failure_uses_sina_fallback(self):
        from theme_alpha.data import fetcher

        with patch.object(
            fetcher.ak, "stock_zh_a_hist", side_effect=RuntimeError("primary down")
        ), patch.object(
            fetcher.ak, "stock_zh_a_daily", return_value=sina_rows()
        ) as fallback:
            result = fetcher.fetch_stock_daily(
                "300308", "中际旭创", TARGET_DATE, TARGET_DATE, market_cap=123.0
            )

        fallback.assert_called_once()
        self.assertEqual(result.attrs["provider"], "sina")
        self.assertEqual(result["date"].tolist(), [TARGET_DATE])
        self.assertEqual(result.iloc[0]["change_pct"], 2.0)
        self.assertEqual(result.iloc[0]["turnover"], 1.2)
        self.assertEqual(result.iloc[0]["market_cap"], 123.0)

    def test_empty_primary_uses_fallback(self):
        from theme_alpha.data import fetcher

        with patch.object(
            fetcher.ak, "stock_zh_a_hist", return_value=pd.DataFrame()
        ), patch.object(
            fetcher.ak, "stock_zh_a_daily", return_value=sina_rows()
        ) as fallback:
            result = fetcher.fetch_stock_daily(
                "300308", "中际旭创", TARGET_DATE, TARGET_DATE
            )

        fallback.assert_called_once()
        self.assertEqual(result.attrs["provider"], "sina")

    def test_primary_and_fallback_failure_returns_empty(self):
        from theme_alpha.data import fetcher

        with patch.object(
            fetcher.ak, "stock_zh_a_hist", side_effect=RuntimeError("primary down")
        ), patch.object(
            fetcher.ak, "stock_zh_a_daily", side_effect=RuntimeError("fallback down")
        ):
            result = fetcher.fetch_stock_daily(
                "300308", "中际旭创", TARGET_DATE, TARGET_DATE
            )

        self.assertTrue(result.empty)

    def test_missing_stock_fields_are_rejected(self):
        from theme_alpha.data import fetcher

        incomplete = sina_rows().drop(columns=["amount"])
        with patch.object(
            fetcher.ak, "stock_zh_a_hist", return_value=pd.DataFrame()
        ), patch.object(fetcher.ak, "stock_zh_a_daily", return_value=incomplete):
            result = fetcher.fetch_stock_daily(
                "300308", "中际旭创", TARGET_DATE, TARGET_DATE
            )

        self.assertTrue(result.empty)

    def test_non_finite_stock_data_is_rejected(self):
        from theme_alpha.data import fetcher

        with patch.object(
            fetcher.ak, "stock_zh_a_hist", return_value=pd.DataFrame()
        ), patch.object(
            fetcher.ak,
            "stock_zh_a_daily",
            return_value=sina_rows(amount=math.nan),
        ):
            result = fetcher.fetch_stock_daily(
                "300308", "中际旭创", TARGET_DATE, TARGET_DATE
            )

        self.assertTrue(result.empty)

    def test_suspended_zero_activity_row_is_valid(self):
        from theme_alpha.data import fetcher

        suspended = sina_rows(
            target_close=100.0,
            target_volume=0.0,
            amount=0.0,
            target_turnover=0.0,
        )
        suspended.loc[1, ["open", "high", "low"]] = 100.0
        with patch.object(
            fetcher.ak, "stock_zh_a_hist", return_value=pd.DataFrame()
        ), patch.object(fetcher.ak, "stock_zh_a_daily", return_value=suspended):
            result = fetcher.fetch_stock_daily(
                "300308", "中际旭创", TARGET_DATE, TARGET_DATE
            )

        self.assertEqual(result["date"].tolist(), [TARGET_DATE])
        self.assertEqual(result.iloc[0]["volume"], 0.0)
        self.assertEqual(result.iloc[0]["amount"], 0.0)
        self.assertEqual(result.iloc[0]["turnover"], 0.0)

    def test_invalid_negative_activity_row_is_rejected(self):
        from theme_alpha.data import fetcher

        invalid = sina_rows(target_volume=-1.0)
        with patch.object(
            fetcher.ak, "stock_zh_a_hist", return_value=pd.DataFrame()
        ), patch.object(fetcher.ak, "stock_zh_a_daily", return_value=invalid):
            result = fetcher.fetch_stock_daily(
                "300308", "中际旭创", TARGET_DATE, TARGET_DATE
            )

        self.assertTrue(result.empty)


class IncrementalPersistenceTests(TemporaryDatabaseTestCase):
    def _theme(self, codes):
        return {
            "display_name": "AI",
            "stocks": [{"code": code, "name": f"股票{code}"} for code in codes],
        }

    def _run_theme_sync(self, config, fetch_result):
        from theme_alpha.data import fetcher

        output = io.StringIO()
        with patch.object(fetcher, "datetime", FixedDateTime), patch.object(
            fetcher, "load_theme_config", return_value=config
        ), patch.object(fetcher, "fetch_market_cap_map", return_value={}), patch.object(
            fetcher, "fetch_stock_daily", return_value=fetch_result
        ) as fetch, patch.object(fetcher.time, "sleep"), redirect_stdout(output):
            fetcher.fetch_theme_stocks("AI", days=120)
        return fetch, output.getvalue()

    def test_existing_history_is_unchanged_when_target_date_is_missing(self):
        prior = pd.DataFrame([normalized_row(row_date=PRIOR_DATE, close=88.0)])
        self.db.upsert_daily_data(prior)
        contaminated = pd.DataFrame(
            [
                normalized_row(row_date=PRIOR_DATE, close=999.0),
                normalized_row(row_date=TARGET_DATE, close=102.0),
            ]
        )

        self._run_theme_sync(self._theme(["300308"]), contaminated)

        rows = self.db.query_stock_daily("300308")
        prior_close = rows.loc[rows["date"] == PRIOR_DATE, "close"].iloc[0]
        target_close = rows.loc[rows["date"] == TARGET_DATE, "close"].iloc[0]
        self.assertEqual(prior_close, 88.0)
        self.assertEqual(target_close, 102.0)

    def test_incomplete_target_date_can_be_updated_without_history_overwrite(self):
        seed = pd.DataFrame(
            [
                normalized_row(row_date=PRIOR_DATE, close=88.0),
                normalized_row(row_date=TARGET_DATE, close=101.0, amount=math.nan),
            ]
        )
        self.db.upsert_daily_data(seed)
        contaminated = pd.DataFrame(
            [
                normalized_row(row_date=PRIOR_DATE, close=999.0),
                normalized_row(row_date=TARGET_DATE, close=103.0),
            ]
        )

        fetch, _output = self._run_theme_sync(
            self._theme(["300308"]), contaminated
        )

        fetch.assert_called_once_with(
            "300308", "股票300308", TARGET_DATE, TARGET_DATE, market_cap=None
        )
        rows = self.db.query_stock_daily("300308")
        prior_close = rows.loc[rows["date"] == PRIOR_DATE, "close"].iloc[0]
        target = rows.loc[rows["date"] == TARGET_DATE].iloc[0]
        self.assertEqual(prior_close, 88.0)
        self.assertEqual(target["close"], 103.0)
        self.assertTrue(math.isfinite(target["amount"]))

    def test_complete_target_date_skips_provider(self):
        self.db.upsert_daily_data(pd.DataFrame([normalized_row()]))
        from theme_alpha.data import fetcher

        with patch.object(fetcher, "datetime", FixedDateTime), patch.object(
            fetcher, "load_theme_config", return_value=self._theme(["300308"])
        ), patch.object(fetcher, "fetch_market_cap_map", return_value={}), patch.object(
            fetcher, "fetch_stock_daily"
        ) as fetch, patch.object(fetcher.time, "sleep"):
            fetcher.fetch_theme_stocks("AI", days=120)

        fetch.assert_not_called()

    def test_get_latest_date_incremental_boundary_is_used(self):
        self.db.upsert_daily_data(
            pd.DataFrame([normalized_row(row_date=PRIOR_DATE, close=88.0)])
        )
        result = pd.DataFrame([normalized_row(row_date=TARGET_DATE)])

        fetch, _output = self._run_theme_sync(self._theme(["300308"]), result)

        fetch.assert_called_once_with(
            "300308", "股票300308", TARGET_DATE, TARGET_DATE, market_cap=None
        )

    def test_explicit_expected_date_controls_theme_sync_window(self):
        from theme_alpha.data import fetcher

        expected = "2026-08-10"
        self.assertIn(
            "expected_date", inspect.signature(fetcher.fetch_theme_stocks).parameters
        )
        result = pd.DataFrame([normalized_row(row_date=expected)])

        with patch.object(fetcher, "datetime", FixedDateTime), patch.object(
            fetcher, "load_theme_config", return_value=self._theme(["300308"])
        ), patch.object(fetcher, "fetch_market_cap_map", return_value={}), patch.object(
            fetcher, "fetch_stock_daily", return_value=result
        ) as fetch, patch.object(fetcher.time, "sleep"):
            fetcher.fetch_theme_stocks("AI", days=2, expected_date=expected)

        self.assertEqual(fetch.call_args.args[0], "300308")
        self.assertEqual(fetch.call_args.args[2:], ("2026-08-08", expected))
        self.assertEqual(fetch.call_args.kwargs, {"market_cap": None})

    def test_full_91_stock_coverage_is_recorded(self):
        codes = [f"{index:06d}" for index in range(1, 92)]
        config = self._theme(codes)
        from theme_alpha.data import fetcher

        def result_for(code, name, start_date, end_date, market_cap=None):
            frame = pd.DataFrame([normalized_row(code=code)])
            frame.attrs["provider"] = "sina"
            return frame

        output = io.StringIO()
        with patch.object(fetcher, "datetime", FixedDateTime), patch.object(
            fetcher, "load_theme_config", return_value=config
        ), patch.object(fetcher, "fetch_market_cap_map", return_value={}), patch.object(
            fetcher, "fetch_stock_daily", side_effect=result_for
        ) as fetch, patch.object(fetcher.time, "sleep"), redirect_stdout(output):
            fetcher.fetch_theme_stocks("AI", days=1)

        connection = self.db.get_connection()
        count = connection.execute(
            "SELECT COUNT(*) FROM stock_daily WHERE date = ?", (TARGET_DATE,)
        ).fetchone()[0]
        connection.close()
        self.assertEqual(fetch.call_count, 91)
        self.assertEqual(count, 91)
        self.assertIn("stock_coverage=91/91", output.getvalue())

    def test_missing_stock_is_reported_as_incomplete_coverage(self):
        config = self._theme(["300308", "300502"])
        current = pd.DataFrame([normalized_row(code="300308")])
        current.attrs["provider"] = "sina"
        from theme_alpha.data import fetcher

        output = io.StringIO()
        with patch.object(fetcher, "datetime", FixedDateTime), patch.object(
            fetcher, "load_theme_config", return_value=config
        ), patch.object(fetcher, "fetch_market_cap_map", return_value={}), patch.object(
            fetcher, "fetch_stock_daily", side_effect=[current, pd.DataFrame()]
        ), patch.object(fetcher.time, "sleep"), redirect_stdout(output):
            fetcher.fetch_theme_stocks("AI", days=1)

        self.assertIn("stock_coverage=1/2", output.getvalue())
        self.assertIn("failed=300502", output.getvalue())


class IndexFallbackTests(TemporaryDatabaseTestCase):
    def test_primary_index_success_does_not_call_fallback(self):
        from theme_alpha.engines import market

        primary = pd.DataFrame(
            {"date": [PRIOR_DATE, TARGET_DATE], "close": [100.0, 101.0]}
        )
        with patch.object(
            market.ak, "stock_zh_index_daily_em", return_value=primary
        ), patch.object(market.ak, "stock_zh_index_daily") as fallback:
            change = market.fetch_index_change("000001", expected_date=TARGET_DATE)

        fallback.assert_not_called()
        self.assertEqual(change, 1.0)

    def test_primary_index_failure_uses_fallback(self):
        from theme_alpha.engines import market

        fallback_rows = pd.DataFrame(
            {
                "date": [date(2026, 8, 6), date(2026, 8, 7)],
                "close": [100.0, 101.0],
            }
        )
        with patch.object(
            market.ak,
            "stock_zh_index_daily_em",
            side_effect=RuntimeError("primary down"),
        ), patch.object(
            market.ak, "stock_zh_index_daily", return_value=fallback_rows
        ) as fallback:
            change = market.fetch_index_change("000001", expected_date=TARGET_DATE)

        fallback.assert_called_once_with(symbol="sh000001")
        self.assertEqual(change, 1.0)

    def test_primary_and_fallback_index_failure_returns_none(self):
        from theme_alpha.engines import market

        with patch.object(
            market.ak,
            "stock_zh_index_daily_em",
            side_effect=RuntimeError("primary down"),
        ), patch.object(
            market.ak,
            "stock_zh_index_daily",
            side_effect=RuntimeError("fallback down"),
        ):
            change = market.fetch_index_change("000001", expected_date=TARGET_DATE)

        self.assertIsNone(change)

    def test_missing_current_index_date_returns_none(self):
        from theme_alpha.engines import market

        stale = pd.DataFrame(
            {"date": ["2026-08-05", PRIOR_DATE], "close": [99.0, 100.0]}
        )
        with patch.object(
            market.ak, "stock_zh_index_daily_em", return_value=stale
        ), patch.object(market.ak, "stock_zh_index_daily", return_value=stale):
            change = market.fetch_index_change("000001", expected_date=TARGET_DATE)

        self.assertIsNone(change)

    def test_full_five_index_coverage_is_persisted(self):
        from theme_alpha.engines import market

        output = io.StringIO()
        with patch.object(
            market, "load_market_config", return_value=market_config(5)
        ), patch.object(
            market,
            "_fetch_index_change_with_provider",
            side_effect=[(1.0, "eastmoney")] * 3 + [(0.5, "sina")] * 2,
        ), patch.object(market, "save_market_status") as save, redirect_stdout(output):
            result = market.evaluate_market(expected_date=TARGET_DATE)

        self.assertEqual(len(result["changes"]), 5)
        self.assertTrue(all(value is not None for value in result["changes"].values()))
        self.assertIn("index_coverage=5/5", output.getvalue())
        save.assert_called_once()

    def test_missing_index_aborts_market_persistence(self):
        from theme_alpha.engines import market

        with patch.object(
            market, "load_market_config", return_value=market_config(5)
        ), patch.object(
            market,
            "_fetch_index_change_with_provider",
            side_effect=[(1.0, "eastmoney")] * 4 + [(None, None)],
        ), patch.object(market, "save_market_status") as save:
            with self.assertRaises(market.MarketDataIncompleteError):
                market.evaluate_market(expected_date=TARGET_DATE)

        save.assert_not_called()


if __name__ == "__main__":
    unittest.main()
