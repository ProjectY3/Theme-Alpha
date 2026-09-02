import json
import sys
import types
import unittest
from contextlib import ExitStack
from pathlib import Path
from unittest.mock import patch

import numpy as np
import pandas as pd
from starlette.responses import JSONResponse


ROOT = Path(__file__).resolve().parent.parent

package = types.ModuleType("theme_alpha")
package.__path__ = [str(ROOT)]
package.__file__ = str(ROOT / "__init__.py")
sys.modules.setdefault("theme_alpha", package)


def render_json(payload):
    return json.loads(JSONResponse(payload).body)


class ApiDataConnectivityTests(unittest.TestCase):
    def _stock_payload(self, *, code, daily, scores, signals):
        from theme_alpha.api.routers import stocks

        themes = [{"name": "AI", "display_name": "AI", "stock_name": f"Stock {code}"}]
        with ExitStack() as stack:
            stack.enter_context(
                patch.object(stocks, "_find_themes_for_code", return_value=themes)
            )
            stack.enter_context(
                patch.object(stocks, "query_stock_daily", return_value=pd.DataFrame(daily))
            )
            stack.enter_context(
                patch.object(stocks, "query_stock_scores", return_value=pd.DataFrame(scores))
            )
            stack.enter_context(
                patch.object(stocks, "query_signals", return_value=pd.DataFrame(signals))
            )
            return stocks.get_stock(code)

    def test_advisor_module_has_valid_python_syntax(self):
        source_path = ROOT / "engines" / "advisor.py"
        source = source_path.read_text(encoding="utf-8")

        compile(source, str(source_path), "exec")

    def test_signals_response_converts_non_finite_values_to_none(self):
        from theme_alpha.api.routers import signals

        frame = pd.DataFrame(
            [{"code": "688187", "name": np.nan, "score": np.inf, "extra": -np.inf}]
        )
        with patch.object(signals, "query_signals", return_value=frame):
            payload = signals.list_signals(theme="AI", days=3650)

        body = render_json(payload)
        self.assertEqual(body["total"], 1)
        self.assertIsNone(body["signals"][0]["name"])
        self.assertIsNone(body["signals"][0]["score"])
        self.assertIsNone(body["signals"][0]["extra"])

    def test_market_history_converts_non_finite_values_to_none(self):
        from theme_alpha.api.routers import market

        frame = pd.DataFrame(
            [{"date": "2026-08-03", "status": "RED", "sh_change": np.nan, "sz_change": np.inf}]
        )
        with patch.object(market, "query_market_status", return_value=frame):
            payload = market.market_history(days=3650)

        body = render_json(payload)
        self.assertEqual(body["total"], 1)
        self.assertIsNone(body["data"][0]["sh_change"])
        self.assertIsNone(body["data"][0]["sz_change"])

    def test_assistant_messages_converts_non_finite_values_to_none(self):
        from theme_alpha.api.routers import assistant

        frame = pd.DataFrame(
            [
                {
                    "id": 1,
                    "date": "2026-08-03",
                    "code": np.nan,
                    "name": np.float64(np.nan),
                    "confidence": np.float32(0.75),
                    "title": "Keep this text",
                    "pushed_at": None,
                    "is_read": False,
                }
            ]
        )
        with patch.object(assistant, "query_assistant_messages", return_value=frame):
            payload = assistant.assistant_messages(theme="AI", limit=20)

        body = render_json(payload)
        self.assertEqual(set(body), {"messages", "total"})
        self.assertEqual(body["total"], 1)
        self.assertEqual(len(body["messages"]), 1)
        self.assertIsNone(body["messages"][0]["code"])
        self.assertIsNone(body["messages"][0]["name"])
        self.assertEqual(body["messages"][0]["confidence"], 0.75)
        self.assertEqual(body["messages"][0]["title"], "Keep this text")
        self.assertIsNone(body["messages"][0]["pushed_at"])
        self.assertIs(body["messages"][0]["is_read"], False)

    def test_assistant_messages_preserves_legal_empty_response(self):
        from theme_alpha.api.routers import assistant

        with patch.object(
            assistant,
            "query_assistant_messages",
            return_value=pd.DataFrame(),
        ):
            payload = assistant.assistant_messages(theme="AI", limit=20)

        self.assertEqual(render_json(payload), {"messages": [], "total": 0})

    def test_stock_detail_preserves_finite_values_and_response_shape(self):
        payload = self._stock_payload(
            code="002049",
            daily=[
                {
                    "date": "2026-08-10",
                    "close": 12.5,
                    "change_pct": np.float64(1.25),
                    "note": "finite",
                    "extra": None,
                    "eligible": True,
                }
            ],
            scores=[{"date": "2026-08-10", "final_score": np.float32(59.014)}],
            signals=[],
        )

        body = render_json(payload)

        self.assertEqual(
            set(body),
            {"code", "name", "themes", "daily", "scores_history", "signals"},
        )
        self.assertNotIn("total", body)
        self.assertEqual(len(body["daily"]), 1)
        self.assertEqual(len(body["scores_history"]), 1)
        self.assertEqual(body["daily"][0]["close"], 12.5)
        self.assertEqual(body["daily"][0]["change_pct"], 1.25)
        self.assertEqual(body["daily"][0]["note"], "finite")
        self.assertIsNone(body["daily"][0]["extra"])
        self.assertIs(body["daily"][0]["eligible"], True)

    def test_stock_detail_converts_300308_style_nan_to_none(self):
        payload = self._stock_payload(
            code="300308",
            daily=[
                {
                    "date": "2026-08-10",
                    "close": 72.0,
                    "change_pct": np.nan,
                    "turnover": float("nan"),
                }
            ],
            scores=[{"date": "2026-08-10", "final_score": 57.0}],
            signals=[{"date": "2026-08-10", "signal_type": "research", "extra": np.nan}],
        )

        body = render_json(payload)

        self.assertIsNone(body["daily"][0]["change_pct"])
        self.assertIsNone(body["daily"][0]["turnover"])
        self.assertIsNone(body["signals"][0]["extra"])
        self.assertEqual(body["daily"][0]["close"], 72.0)
        self.assertEqual(body["scores_history"][0]["final_score"], 57.0)

    def test_stock_detail_converts_688008_style_non_finite_reals_to_none(self):
        payload = self._stock_payload(
            code="688008",
            daily=[
                {
                    "date": "2026-08-10",
                    "nan_python": float("nan"),
                    "positive_infinity": float("inf"),
                    "negative_infinity": -float("inf"),
                    "nan_numpy": np.float64(np.nan),
                    "positive_numpy_infinity": np.float32(np.inf),
                    "finite_numpy": np.float64(3.5),
                    "label": "keep",
                    "missing": None,
                    "flag": False,
                }
            ],
            scores=[
                {
                    "date": "2026-08-10",
                    "final_score": np.float64(58.0),
                    "non_finite": np.float64(-np.inf),
                }
            ],
            signals=[{"date": "2026-08-10", "extra": np.float32(np.nan)}],
        )

        body = render_json(payload)

        row = body["daily"][0]
        for key in (
            "nan_python",
            "positive_infinity",
            "negative_infinity",
            "nan_numpy",
            "positive_numpy_infinity",
        ):
            self.assertIsNone(row[key])
        self.assertEqual(row["finite_numpy"], 3.5)
        self.assertEqual(row["label"], "keep")
        self.assertIsNone(row["missing"])
        self.assertIs(row["flag"], False)
        self.assertIsNone(body["scores_history"][0]["non_finite"])
        self.assertIsNone(body["signals"][0]["extra"])


if __name__ == "__main__":
    unittest.main()
