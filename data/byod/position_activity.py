"""Pure observed-window position and CNY amount activity; never fund flow."""
import math
from dataclasses import replace

from .analytics_models import AmountActivity, PositionActivity
from .models import NormalizedDataset, StockHistoryPoint
from .stock_metrics import _fact, stock_metrics
from .analytics_input import entities_of

METHOD_VERSION = 'position-activity.v2-prior20'


def amount_median_20(amounts):
    """Median of exactly 20 validated nonnegative amounts, plus bounded reason.

    The positive subnormal midpoint must not be mistaken for a true zero.
    This formula owner is reusable without changing the observation window.
    """
    if len(amounts) != 20:
        return None, ('INSUFFICIENT_OBSERVATIONS',)
    if any(value is None for value in amounts):
        return None, ('MISSING_AMOUNT',)
    ordered = sorted(amounts)
    lower, upper = ordered[9:11]
    midpoint = lower + (upper - lower) / 2
    if not math.isfinite(midpoint) or (midpoint == 0 and upper > 0):
        return None, ('NUMERIC_RANGE',)
    return midpoint, ('ZERO_MEDIAN',) if upper == 0 else ()


def amount_ratio(selected_amount, baseline):
    """Divide validated amounts by a positive median without inventing a zero."""
    if selected_amount is None:
        return None, ('MISSING_AMOUNT',)
    if baseline is None or baseline <= 0:
        return None, ('ZERO_MEDIAN',) if baseline == 0 else ('MISSING_AMOUNT',)
    ratio = selected_amount / baseline
    if not math.isfinite(ratio) or (selected_amount > 0 and ratio == 0):
        return None, ('NUMERIC_RANGE',)
    return ratio, ()


def prior_amount_window(history, index):
    """Exactly the previous 20 active rows; never refill past a missing amount."""
    return history[max(0, index - 20):index]


def position_activity(dataset: NormalizedDataset, code: str, as_of: str) -> PositionActivity:
    """Reuse D2 exact-date validation and OHLC extrema, with no I/O or clock."""
    stock = stock_metrics(dataset, code, as_of)
    exact = stock.snapshot.available
    known = any(e.kind == 'STOCK' and e.code == code for e in entities_of(dataset))
    history = tuple(p for p in dataset.points if isinstance(p, StockHistoryPoint)
                    and p.entity_id == code and p.date <= as_of) if known else ()
    lineage = stock.snapshot.lineage

    def fact(name, value, unit, window, required, reasons=()):
        return replace(_fact(name, value, unit, window, required, lineage, reasons, exact=exact),
                       method_version=METHOD_VERSION)

    window = history[-60:]
    high, low, close = stock.high_60.value, stock.low_60.value, stock.snapshot.close
    position = high_distance = low_distance = None
    missing = () if exact else tuple(r for r in stock.snapshot.reasons if r not in
                                      ('SYNTHETIC_EXAMPLE', 'LOCAL_ATTESTATION_NOT_LICENSE_VERIFICATION',
                                       'PROVIDER_RESPONSE_NOT_RIGHTS_VERIFICATION'))
    reason = missing or (() if high is not None else ('INSUFFICIENT_OBSERVATIONS',))
    position_reason = reason
    if high is not None and low is not None:
        high_distance, low_distance = close / high - 1, close / low - 1
        if high == low:
            position_reason = ('FLAT_RANGE',)
        else:
            position = (close - low) / (high - low)

    activity_window = prior_amount_window(history, len(history)-1) if exact else history[-20:]
    amounts = tuple(p.amount for p in activity_window)
    numeric_count = sum(amount is not None for amount in amounts)
    baseline, activity_reason = amount_median_20(amounts) if exact else (None, missing)
    ratio = None
    ratio_reason = activity_reason
    if baseline is not None and baseline > 0:
        ratio, ratio_reason = amount_ratio(stock.snapshot.amount, baseline)
    ratio_fact = fact('amount_activity_20', ratio, 'RATIO', activity_window, 20, ratio_reason)
    category = None if not ratio_fact.available else 'LOW' if ratio < .7 else 'ACTIVE' if ratio > 1.3 else 'NORMAL'
    activity = AmountActivity(
        fact('amount_median_20', baseline, 'CNY', activity_window, 20, activity_reason),
        ratio_fact, stock.snapshot.amount, numeric_count, category)
    return PositionActivity(code, as_of, stock.last_observed_date, stock.high_60, stock.low_60,
                            fact('position_60', position, 'FRACTION_OF_RANGE', window, 60, position_reason),
                            fact('distance_high_60', high_distance, 'FRACTION', window, 60, reason),
                            fact('distance_low_60', low_distance, 'FRACTION', window, 60, reason),
                            activity, METHOD_VERSION)
