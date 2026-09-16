"""Offline synthetic demo safety and calculated-data acceptance checks."""
import importlib.util
from pathlib import Path
import unittest


class DemoTests(unittest.TestCase):
    def test_generator_exists(self):
        self.assertTrue(Path(__file__).with_name('generate.py').is_file(), 'offline generator missing')

    def test_calculated_synthetic_payload(self):
        path = Path(__file__).with_name('generate.py')
        if not path.exists():
            self.skipTest('generator missing')
        spec = importlib.util.spec_from_file_location('demo_generate', path)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        payload, context = module.build_payload()
        self.assertEqual(payload['marker'], 'SYNTHETIC_DEMO_ONLY')
        self.assertEqual(context['events'], [])
        home = payload['latest']['homepage']
        self.assertTrue(home['graph']['edges'])
        for code, stock in payload['latest']['stocks'].items():
            self.assertGreaterEqual(len(stock['history']), 80)
            self.assertIn('SYNTHETIC', stock['subject']['name'])
            self.assertTrue(all(s['source_kind'] == 'SYNTHETIC' for s in stock['sources']))
            self.assertTrue(all(s['origin'] == 'SYNTHETIC' for s in stock['reference_sources']))
            facts = stock['facts_by_date'][stock['as_of']]
            self.assertIsNotNone(facts['position']['position_60']['value'])
            self.assertIsNotNone(facts['activity']['ratio']['value'])
            self.assertIsNotNone(facts['relative']['benchmark_change_20']['value'])
            self.assertTrue(stock['factor_details'])
            self.assertEqual(stock['missing']['news'], 'NOT_CONNECTED')
            self.assertTrue(all(x['factors']['D']['value'] is None for x in stock['factor_details']))

    def test_output_is_fixed_and_existing_directory_rejected(self):
        path = Path(__file__).with_name('generate.py')
        if not path.exists():
            self.skipTest('generator missing')
        spec = importlib.util.spec_from_file_location('demo_guard', path)
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        self.assertEqual(module.OUTPUT, module.ROOT / '.demo')
        with self.assertRaises(ValueError):
            module.check_new_output(module.ROOT)
        with self.assertRaises(ValueError):
            module.check_new_output(module.ROOT.parent / 'outside-demo')


if __name__ == '__main__':
    unittest.main()
