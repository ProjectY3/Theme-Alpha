"""B1 invented publication descriptors only; no network or real receipts."""
from dataclasses import replace
from pathlib import Path
import importlib
import tempfile
import unittest
from test_byod_provider_view import fixture
from data.byod import ByodError


def owner(test):
    test.assertTrue((Path(__file__).parents[1]/'data/byod/provider_publication.py').exists(),'Missing publication owner')
    return importlib.import_module('data.byod.provider_publication')


class PublicationTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.cfg,self.generation=fixture(Path(self.tmp.name),n=25)

    def test_exact_descriptor_current_policy_limits_and_scope(self):
        mod=owner(self);descriptor=mod.describe(self.cfg)
        self.assertEqual(mod.config_for(descriptor,self.cfg),self.cfg)
        raw=descriptor.to_dict();self.assertNotIn('policy',raw);self.assertNotIn('data_root',raw)
        raw['policy']={}
        with self.assertRaises(ByodError):mod.descriptor(raw,self.cfg)
        removed=replace(self.cfg,symbols=self.cfg.symbols[1:])
        with self.assertRaises(ByodError):mod.config_for(descriptor,removed)
        disabled=replace(self.cfg,policy=replace(self.cfg.policy,display_enabled=False))
        with self.assertRaises(ByodError):mod.config_for(descriptor,disabled)
        smaller=replace(self.cfg,max_generation_bytes=1024)
        with self.assertRaises(ByodError):mod.make_publication(descriptor,self.generation,1,smaller)

    def test_publication_exact_window_and_digest_not_just_self_consistency(self):
        mod=owner(self);desc=mod.describe(self.cfg)
        publication=mod.make_publication(desc,self.generation,1,self.cfg)
        self.assertEqual(publication.generation,self.generation)
        raw=publication.to_dict();raw['digest']='0'*64
        with self.assertRaises(ByodError):mod.decode_publication(raw,self.cfg)
        changed=mod.describe(replace(self.cfg,start_date='2026-01-02'))
        with self.assertRaises(ByodError):mod.make_publication(changed,self.generation,1,self.cfg)
        with self.assertRaises(ByodError):mod.make_publication(desc,replace(self.generation,complete=False),1,self.cfg)

    def test_duplicate_json_unknown_and_nonfinite_fail_closed(self):
        mod=owner(self)
        for text in ('{"a":1,"a":2}','{"a":NaN}','{"a":Infinity}'):
            with self.assertRaises(ByodError):mod.strict_json(text)

    def test_current_row_limits_reject_price_reference_and_migration(self):
        mod=owner(self);desc=mod.describe(self.cfg);small=replace(self.cfg,max_rows=1)
        for key,receipt in [('price:'+self.generation.entities[0].symbol,self.generation.entities[0].segments[0]),
                            ('reference:'+self.generation.references[0].source_id,self.generation.references[0])]:
            with self.assertRaises(ByodError):mod.receipt_payload(desc,small,key,receipt)
        with self.assertRaises(ByodError):mod.make_publication(desc,self.generation,1,small,migration=True)

    def test_publication_health_cannot_claim_different_cutoff_or_capture(self):
        mod=owner(self);desc=mod.describe(self.cfg)
        for changed in (replace(self.generation,health=tuple(replace(h,cutoff='2026-01-24') for h in self.generation.health)),
                        replace(self.generation,reference_health=(replace(self.generation.reference_health[0],fetched_at='2026-07-09T00:00:00+00:00'),)+self.generation.reference_health[1:])):
            with self.assertRaises(ByodError):mod.make_publication(desc,changed,1,self.cfg)
