"""Fixed safe DTO projection of original D7A results; no financial arithmetic."""
from ._selected_date_context import selected_date_results
from .validation import fail

REASONS = frozenset(('SYNTHETIC_EXAMPLE', 'LOCAL_ATTESTATION_NOT_LICENSE_VERIFICATION',
    'PROVIDER_RESPONSE_NOT_RIGHTS_VERIFICATION', 'EXACT_SESSION_ENDPOINT_MISSING', 'INTERVENING_SESSION_GAPS',
    'RESEARCH_INDEX_NOT_INVESTABLE_RETURN', 'PARTIAL_WINDOW', 'STALE_COMMON_DATE',
    'NUMERIC_RANGE', 'UNKNOWN_STOCK', 'NO_OBSERVATIONS', 'EXACT_DATE_MISSING',
    'INSUFFICIENT_OBSERVATIONS', 'FLAT_RANGE', 'MISSING_AMOUNT', 'ZERO_MEDIAN',
    'UNKNOWN_THEME', 'NO_STOCK_OBSERVATIONS', 'NO_THEME_OBSERVATIONS',
    'INSUFFICIENT_PAIR_INTERSECTION', 'BENCHMARK_NOT_SELECTED', 'UNKNOWN_BENCHMARK',
    'NO_BENCHMARK_OBSERVATIONS', 'INSUFFICIENT_BENCHMARK_INTERSECTION', 'EXACT_COMMON_DATE_MISSING'))
SOURCE_FIELDS = ('source_id', 'source_name', 'source_kind', 'dataset_as_of',
                 'source_updated_at', 'adjustment', 'adjustment_vintage')
COMMON_FIELDS = ('available', 'quality', 'window_completeness', 'observed_count',
                 'required_count', 'start_date', 'end_date', 'method_version')


def _fact(original, source, *, status=False):
    if len(original.reasons) > 16 or any(reason not in REASONS for reason in original.reasons):
        fail('INVALID_PROJECTION')
    if any(getattr(original.lineage, key) != source[key] for key in SOURCE_FIELDS):
        fail('INVALID_PROJECTION')
    keys = COMMON_FIELDS + (('stale',) if status else ('name', 'value', 'unit'))
    return dict(**{key: getattr(original, key) for key in keys},
                reasons=list(original.reasons), source_ref='source-0')


def project_date_fact(result, source):
    """Pure whitelist projection, shared by price and comparison date transport."""
    pa, rs = result.position_activity, result.relative_strength
    observation_date = result.date if pa.last_observed_date == result.date else None
    return dict(date=result.date, observation_date=observation_date,
        position={key: _fact(getattr(pa, key), source) for key in
                  ('high_60', 'low_60', 'position_60', 'distance_high_60', 'distance_low_60')},
        activity=dict(baseline=_fact(pa.activity.baseline, source), ratio=_fact(pa.activity.ratio, source),
                      selected_amount=pa.activity.selected_amount, numeric_count=pa.activity.numeric_count,
                      category=pa.activity.category),
        relative=dict(**{key: getattr(rs, key) for key in
                     ('theme_id', 'benchmark_id', 'date_basis_version', 'base_date', 'last_common_date', 'stale')},
                     **{key: _fact(getattr(rs, key), source) for key in
                     ('current_theme_gap', 'current_benchmark_gap', 'theme_change_20', 'benchmark_change_20')},
                     pair_status=_fact(rs.pair_status, source, status=True),
                     benchmark_status=_fact(rs.benchmark_status, source, status=True)))


def project_results(results, as_of):
    """Project an already computed, default-bounded D7 result collection."""
    lineage = results[0].position_activity.high_60.lineage
    source = dict(id='source-0', **{key: getattr(lineage, key) for key in SOURCE_FIELDS})
    observed, missing = [], None
    for result in results:
        bundle = project_date_fact(result, source)
        observation_date = bundle['observation_date']
        if observation_date is None:
            if result.date != as_of or missing is not None:
                fail('INVALID_PROJECTION')
            missing = bundle
        else:
            observed.append(bundle)
    return dict(schema_version='selected-date-facts.v3', requested_date=as_of,
                requested_facts=dict(kind='missing-date', facts=missing) if missing is not None else
                                dict(kind='price-date-ref', date=as_of),
                price_date_facts=observed, sources=[source], interpretation_state='FACTS_ONLY')


def project_analytics(dataset, code, theme_id, as_of, *, benchmark_id=None):
    results = selected_date_results(dataset, code, theme_id, as_of, benchmark_id=benchmark_id)
    return project_results(results, as_of)
