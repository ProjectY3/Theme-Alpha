"""One bounded original-owner batch for D7 facts and D8 fixed comparison."""
from ._selected_date_context import selected_date_results
from .local_analytics import _fact, project_date_fact, project_results


def project_workspace_analytics(dataset, code, theme_id, as_of, *, benchmark_id=None):
    results = selected_date_results(dataset, code, theme_id, as_of,
                                    benchmark_id=benchmark_id, include_comparison_dates=True)
    by_date = {r.date: r for r in results}
    observed = tuple(r for r in results if r.position_activity.last_observed_date == r.date)[-120:]
    default = tuple(sorted(observed + (() if any(r.date == as_of for r in observed) else
                                      (by_date[as_of],)), key=lambda r: r.date))
    analytics = project_results(default, as_of)
    source = analytics['sources'][0]
    comparison = by_date[as_of].relative_strength
    price_dates = {r.date for r in observed}
    benchmark = next((e for e in dataset.manifest.entities
                      if e.kind == 'MARKET_BENCHMARK' and e.code == benchmark_id), None)
    plot = dict(schema_version='relative-plot.v1', method_version=comparison.method_version,
                requested_date=as_of, theme_id=theme_id,
                benchmark=dict(id=benchmark.code, name=benchmark.name) if benchmark else None,
                **{k: getattr(comparison, k) for k in ('date_basis_version', 'base_date', 'last_common_date', 'stale')},
                pair_status=_fact(comparison.pair_status, source, status=True),
                benchmark_status=_fact(comparison.benchmark_status, source, status=True), source_ref='source-0',
                points=[{k: getattr(p, k) for k in ('date', 'stock_rebased', 'theme_rebased',
                         'benchmark_rebased', 'stock_theme_gap', 'stock_benchmark_gap')} for p in comparison.points],
                extra_date_facts=[project_date_fact(by_date[p.date], source) for p in comparison.points
                                  if p.date not in price_dates])
    return analytics, plot
