"""Strict research-day times, independent of machine locale and wall clock."""
from datetime import date, datetime, time, timedelta, timezone
import re

SHANGHAI = timezone(timedelta(hours=8))


def day(value):
    if type(value) is not str or not re.fullmatch(r'\d{4}-\d{2}-\d{2}', value):
        raise ValueError('INVALID_DATE')
    try:
        return date.fromisoformat(value)
    except ValueError:
        raise ValueError('INVALID_DATE') from None


def research_cutoff(as_of: str):
    return datetime.combine(day(as_of), time.max, SHANGHAI)


def context_dates(as_of=None, *, research_as_of=None, market_data_cutoff=None):
    """Resolve explicit inputs only; legacy as_of is a research-day alias.

    With no separate market cutoff, the supplied research day bounds both.
    This is a requested observation bound, never evidence that a row exists.
    """
    if as_of is not None:
        day(as_of)
    if research_as_of is not None:
        day(research_as_of)
    if as_of is not None and research_as_of is not None and as_of != research_as_of:
        raise ValueError('RESEARCH_DATE_ALIAS')
    research = research_as_of if research_as_of is not None else as_of
    day(research)
    market = research if market_data_cutoff is None else market_data_cutoff
    if day(market) > day(research):
        raise ValueError('MARKET_CUTOFF_AFTER_RESEARCH')
    return research, market


def timestamp(value):
    if type(value) is not str or not re.fullmatch(
            r'\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?(?:Z|[+-]\d{2}:\d{2})', value):
        raise ValueError('INVALID_TIMESTAMP')
    # fromisoformat accepts some non-ISO offset overflow; disallow it explicitly.
    if value[-1] != 'Z' and (int(value[-5:-3]) > 23 or int(value[-2:]) > 59):
        raise ValueError('INVALID_TIMESTAMP')
    try:
        return datetime.fromisoformat(value.replace('Z', '+00:00')).astimezone(SHANGHAI)
    except (ValueError, OverflowError):
        raise ValueError('INVALID_TIMESTAMP') from None


def publication_time(value, precision):
    if precision == 'date' and type(precision) is str:
        return research_cutoff(value)
    if precision == 'timestamp' and type(precision) is str:
        return timestamp(value)
    raise ValueError('INVALID_PRECISION')
