"""Actual owned subprocess locking; all data synthetic and temporary."""
import json
import os
from pathlib import Path
import sqlite3
from contextlib import closing
import subprocess
import sys
import tempfile
import unittest
import queue
import threading
from dataclasses import replace
from test_byod_provider_collection import modules,config_value,fake_response


class GenerationTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory(); self.addCleanup(self.tmp.cleanup); self.root=Path(self.tmp.name)

    def setup_store(self):
        cfg,col=modules(self)
        raw=config_value(self.root); config=cfg.parse_config(raw)
        c=col.Collector(config,transport=fake_response,sleep=lambda _:None)
        snapshot=c.run('init')
        path=self.root/'config.json'; path.write_text(json.dumps(raw),encoding='utf8')
        return c,snapshot,path

    def test_reader_snapshot_unchanged_after_update(self):
        c,old,_=self.setup_store(); before=old.entities[0].points
        def revision(j):
            r=fake_response(j); r['rows'][0][5]='12'; return r
        c.transport=revision; new=c.run('update')
        self.assertEqual(old.entities[0].points,before)
        self.assertNotEqual(new.entities[0].points,before)

    def test_cross_process_writer_contention_and_interruption_rollback(self):
        from data.byod import ByodError
        c,old,path=self.setup_store()
        code="from data.byod.provider_config import load_config; from data.byod.provider_store import ProviderGenerationStore; import sys,os; s=ProviderGenerationStore(load_config(sys.argv[1])); exec(\"with s.writer() as con:\\n con.execute('UPDATE provider_generation SET payload=? WHERE id=1', ('broken',))\\n print('LOCKED',flush=True)\\n sys.stdin.readline()\\n os._exit(23)\")"
        process=subprocess.Popen([sys.executable,'-B','-c',code,str(path)],stdin=subprocess.PIPE,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
        ready=queue.Queue()
        reader=threading.Thread(target=lambda:ready.put(process.stdout.readline()),daemon=True)
        reader.start()
        try:
            self.assertEqual(ready.get(timeout=5).strip(),'LOCKED')
            self.assertEqual(c.store().read(),old)
            with self.assertRaises(ByodError): c.run('update')
            process.communicate('\n',timeout=10)
            self.assertEqual(process.returncode,23)
            self.assertEqual(c.store().read(),old)
            self.assertTrue(c.run('update').complete)
        finally:
            if process.poll() is None: process.kill(); process.communicate(timeout=5)
            reader.join(timeout=5)
            for stream in (process.stdin,process.stdout,process.stderr): stream.close()

    def test_sidecar_hardlinks_rejected_before_sqlite_without_touching_sentinel(self):
        from data.byod import ByodError
        c,old,_=self.setup_store()
        sentinel=self.root/'protected'/'sentinel'; sentinel.write_bytes(b'PRIVATE SYNTHETIC SENTINEL')
        for suffix in ('-journal','-wal','-shm'):
            with self.subTest(suffix=suffix):
                private=self.root/('case'+suffix); private.mkdir()
                c.config=replace(c.config,data_root=private); c.run('init')
                sidecar=Path(str(c.store().path)+suffix); os.link(sentinel,sidecar)
                try:
                    with self.assertRaises(ByodError): c.store().read()
                    with self.assertRaises(ByodError): c.run('update')
                    self.assertEqual(sentinel.read_bytes(),b'PRIVATE SYNTHETIC SENTINEL')
                finally: sidecar.unlink(missing_ok=True)

    def test_sidecar_symlinks_rejected_without_touching_sentinel(self):
        from data.byod import ByodError
        c,_,_=self.setup_store(); sentinel=self.root/'protected'/'sentinel'
        sentinel.write_bytes(b'SYNTHETIC')
        for suffix in ('-journal','-wal','-shm'):
            sidecar=Path(str(c.store().path)+suffix)
            try: sidecar.symlink_to(sentinel)
            except OSError as exc:
                if getattr(exc,'winerror',None)==1314: self.skipTest('Windows symlink privilege absent')
                raise
            try:
                with self.assertRaises(ByodError): c.run('update')
                self.assertEqual(sentinel.read_bytes(),b'SYNTHETIC')
            finally: sidecar.unlink(missing_ok=True)

    def test_real_hot_journal_recovers_last_good_without_force_unlock(self):
        c,old,path=self.setup_store()
        before=c.store().path.read_bytes()
        code="from data.byod.provider_config import load_config; from data.byod.provider_store import ProviderGenerationStore; import sys,os; s=ProviderGenerationStore(load_config(sys.argv[1])); exec(\"with s.writer() as con:\\n con.execute('PRAGMA cache_size=1')\\n con.execute('UPDATE provider_generation SET payload=? WHERE id=1', ('broken'*200000,))\\n os._exit(24)\")"
        result=subprocess.run([sys.executable,'-B','-c',code,str(path)],capture_output=True,text=True,timeout=10)
        self.assertEqual(result.returncode,24,result.stderr)
        journal=Path(str(c.store().path)+'-journal'); self.assertTrue(journal.exists())
        self.assertNotEqual(journal.read_bytes()[:8],bytes(8),'hot journal header must be nonzero')
        self.assertNotEqual(c.store().path.read_bytes(),before,'dirty pages must have spilled into the DB')
        # SQLite itself recovers its regular journal on the next owned write.
        with c.store().writer() as con:
            self.assertEqual(c.store().from_connection(con),old)
        new=c.run('update')
        self.assertEqual([e.points for e in new.entities],[e.points for e in old.entities])
        self.assertEqual([e.price_digest for e in new.entities],[e.price_digest for e in old.entities])
        self.assertEqual(new.price_version,old.price_version)
        self.assertTrue(new.complete); self.assertFalse(journal.exists())

    def test_unrelated_database_and_hardlink_rejected_unchanged(self):
        from data.byod import ByodError
        cfg,col=modules(self); config=cfg.parse_config(config_value(self.root))
        dest=config.data_root/'generation.db'
        with closing(sqlite3.connect(dest)) as con: con.execute('CREATE TABLE other(x)'); con.commit()
        before=dest.read_bytes()
        with self.assertRaises(ByodError): col.Collector(config,transport=fake_response).run('init')
        self.assertEqual(dest.read_bytes(),before)
        alias=config.data_root/'alias.db'; os.link(dest,alias)
        with self.assertRaises(ByodError): col.Collector(config,transport=fake_response).status()

    def test_protected_repo_and_symlink_roots_rejected(self):
        from data.byod import ByodError
        cfg,_=modules(self); raw=config_value(self.root)
        for root in (self.root/'protected', Path(__file__).resolve().parents[1]):
            with self.assertRaises(ByodError): cfg.parse_config(dict(raw,data_root=str(root)))
        link=self.root/'link'
        try: link.symlink_to(self.root/'private',target_is_directory=True)
        except OSError as exc:
            if getattr(exc,'winerror',None)==1314: self.skipTest('Windows symlink privilege absent')
            raise
        with self.assertRaises(ByodError): cfg.parse_config(dict(raw,data_root=str(link)))
