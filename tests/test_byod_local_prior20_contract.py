"""SYNTHETIC cross-language LOCAL version correction; no acquisition."""
import unittest
import statistics
from data.byod.local_view import prepare_entry, project
from test_byod_position_activity import dataset
from test_byod_relationship_metadata import pair_data, metadata
from data.byod.relationship_factors import relationship_factors


class LocalPrior20ContractTests(unittest.TestCase):
    def page(self, amounts):
        data = dataset(amounts)
        return project(prepare_entry('synthetic', data, metadata=None, theme_id='DEMO_THEME', benchmark_id=None, comparison_codes=[]), '000001', data.points[-1].date)

    def test_strict_new_envelopes_and_prior20_numeric_witness(self):
        page = self.page(list(range(1, 22)))
        self.assertEqual(page['schema_version'], 'byod-workspace.v5')
        self.assertEqual(page['analytics']['schema_version'], 'selected-date-facts.v3')
        facts = page['analytics']['price_date_facts'][-1]
        self.assertEqual(facts['activity']['baseline']['value'], 10.5)
        self.assertEqual(facts['activity']['ratio']['value'], 2)
        self.assertEqual(facts['activity']['baseline']['end_date'], '2026-01-20')
        self.assertEqual(facts['activity']['baseline']['method_version'], 'position-activity.v2-prior20')

    def test_selected_spike_short_window_and_missing_prior_amount(self):
        spike = self.page(list(range(1, 21)) + [2100])['analytics']['price_date_facts'][-1]['activity']
        self.assertEqual(spike['baseline']['value'], 10.5)
        self.assertEqual(spike['ratio']['value'], 200)
        short = self.page(list(range(1, 21)))['analytics']['price_date_facts'][-1]['activity']
        self.assertFalse(short['baseline']['available'])
        missing = self.page([1000] + list(range(1, 20)) + [None, 21])['analytics']['price_date_facts'][-1]['activity']
        self.assertFalse(missing['baseline']['available'])
        self.assertEqual(missing['numeric_count'], 19)

    def test_factor_c_transport_equals_current_shared_owner(self):
        data = pair_data(100)
        meta = metadata(data)
        cutoff = data.points[-1].date
        expected = relationship_factors(data, '000001', '000002', cutoff, metadata=meta)
        page = project(prepare_entry('synthetic-pair', data, metadata=meta, theme_id='X', benchmark_id=None, comparison_codes=['000002']), '000001', cutoff)
        detail = page['factor_details'][0]
        factor = expected.c
        self.assertEqual(detail['factors']['C']['value'], factor.value)
        self.assertEqual(detail['factors']['C']['correlation'], factor.correlation)
        self.assertEqual(detail['factors']['C']['pair_identities'], factor.pair_identities)
        self.assertEqual(detail['coverage_percent'], expected.coverage_percent)
        self.assertEqual(detail['method_version'], 'relationship-factors.v2-prior20')
        # Independent prior-20 vector: identical nonconstant activity sequences
        # have Pearson 1, and the final 60 eligible identities are indices40..99.
        history = [p for p in data.points if p.entity_id == '000001']
        amounts = [p.amount for p in history]
        ratios = [amounts[i] / statistics.median(amounts[i-20:i]) for i in range(40, 100)]
        self.assertGreater(statistics.variance(ratios), 0)
        self.assertAlmostEqual(detail['factors']['C']['correlation'], statistics.correlation(ratios, ratios))
        self.assertEqual(detail['factors']['C']['pair_identities'], tuple((p.date,) for p in history[40:100]))
