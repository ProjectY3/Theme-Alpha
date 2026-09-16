"""Public provider response bounds, SYNTHETIC values only."""
import unittest
from test_byod_provider_view import api
from data.byod import ByodError


class ProviderContractTests(unittest.TestCase):
    def test_encoding_rejects_nonfinite_private_fields_and_size(self):
        mod=api(self,'provider_page_contract')
        for value in ({'value':float('nan')},{'response':{}},{'row_locator':'private'}, {'x':'x'*(2*1024*1024)}):
            with self.assertRaises(ByodError):mod.encode_response(value)

    def test_page_rejects_unresolved_public_sources_and_unknown_schema(self):
        import tempfile
        from pathlib import Path
        from test_byod_provider_view import fixture
        with tempfile.TemporaryDirectory() as tmp:
            cfg,generation=fixture(Path(tmp))
            value=api(self).project_stock(generation,cfg,'000001')
        mod=api(self,'provider_page_contract')
        value['sources']=[]
        with self.assertRaises(ByodError):mod.encode_response(value)
        with self.assertRaises(ByodError):mod.encode_response({'schema_version':'byod-workspace.v4'})

    def test_closed_typed_page_shapes_dates_enums_and_missing_sentinel(self):
        from copy import deepcopy
        import tempfile
        from pathlib import Path
        from test_byod_provider_view import fixture
        with tempfile.TemporaryDirectory() as tmp:
            cfg,generation=fixture(Path(tmp))
            original=api(self).project_stock(generation,cfg,'000001')
        mod=api(self,'provider_page_contract')
        def bad_root(v):v['unknown']='x'
        def bad_nested(v):v['snapshot']['unknown']='x'
        def bad_date(v):v['history'][0]['date']='not-a-date'
        def bad_quality(v):v['snapshot']['quality']='VERIFIED'
        def bad_price(v):v['history'][0]['close']='100'
        def bad_source(v):v['sources'][0]['source_kind']='LOCAL_BYOD'
        def bad_sentinel(v):v['requested_facts']=dict(kind='missing-date',date=v['as_of'],facts=None,reason='BEYOND_AVAILABLE_DATA')
        def negative_close(v):v['snapshot']['close']=-1
        def wrong_subject(v):v['subject']['code']='999999'
        def wrong_score(v):v['factor_details'][0]['normalized_score']=99
        def negative_volume(v):v['history'][0]['volume']=-1
        def invalid_fact(v):v['metrics']['returns'][0].update(available=True,value=None,quality='REAL')
        def invalid_coverage(v):v['factor_details'][0]['coverage_fraction']=3
        for change in (bad_root,bad_nested,bad_date,bad_quality,bad_price,bad_source,bad_sentinel,
                       negative_close,wrong_subject,wrong_score,negative_volume,invalid_fact,invalid_coverage):
            value=deepcopy(original);change(value)
            with self.subTest(change=change.__name__):
                with self.assertRaises(ByodError):mod.encode_response(value)
