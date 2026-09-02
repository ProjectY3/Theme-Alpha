"""Helpers for producing strict JSON-compatible API payloads."""

import math
from numbers import Real


def json_safe_records(dataframe):
    """Convert a DataFrame to records, replacing only non-finite reals with null."""
    records = dataframe.to_dict(orient="records")
    for record in records:
        for key, value in record.items():
            if isinstance(value, Real) and not math.isfinite(float(value)):
                record[key] = None
    return records
