"""CLI reads/config/imports only, no live acquisition."""
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from test_byod_provider_collection import modules,config_value


class CLITests(unittest.TestCase):
    def test_status_is_readonly_and_sdk_not_imported(self):
        modules(self)
        with tempfile.TemporaryDirectory() as directory:
            root=Path(directory); config=config_value(root); path=root/'config.json'
            path.write_text(json.dumps(config),encoding='utf8')
            before=list((root/'private').iterdir())
            result=subprocess.run([sys.executable,'-B','-m','data.byod.provider_cli','status','--config',str(path)],capture_output=True,text=True,timeout=10)
            self.assertEqual(result.returncode,0,result.stderr)
            data=json.loads(result.stdout); self.assertEqual(data['state'],'NOT_CONNECTED')
            self.assertEqual(list((root/'private').iterdir()),before)
            result=subprocess.run([sys.executable,'-B','-c',"import data.byod.provider_cli,sys; print('baostock' in sys.modules)"],capture_output=True,text=True,timeout=10)
            self.assertEqual(result.stdout.strip(),'False')

    def test_invalid_cli_config_nonzero_bounded_error(self):
        modules(self)
        with tempfile.TemporaryDirectory() as directory:
            p=Path(directory)/'config.json'; p.write_text('{"unknown":"private-value"}',encoding='utf8')
            result=subprocess.run([sys.executable,'-B','-m','data.byod.provider_cli','status','--config',str(p)],capture_output=True,text=True,timeout=10)
            self.assertNotEqual(result.returncode,0)
            self.assertNotIn('private-value',result.stdout+result.stderr)
