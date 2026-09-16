"""Portable runtime on isolated SYNTHETIC temp roots; never real provider config."""
import importlib.util
from pathlib import Path
import json
import socket
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
from contextlib import redirect_stdout
import io
from test_byod_provider_collection import config_value


class ProviderRuntimeTests(unittest.TestCase):
    def test_portable_runtime_owner_exists_without_importing_collector(self):
        self.assertIsNotNone(importlib.util.find_spec('data.byod.provider_runtime'),
                             'Missing inert portable provider-only serve entrypoint')

    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.addCleanup(self.tmp.cleanup)
        self.root=Path(self.tmp.name);self.config=self.root/'synthetic-config.json'
        self.config.write_text(json.dumps(config_value(self.root)),encoding='utf8')

    def run_python(self,script,*args):
        self.assertIsNotNone(importlib.util.find_spec('data.byod.provider_runtime'),'Missing portable runtime')
        return subprocess.run([sys.executable,'-B','-c',script,*args],capture_output=True,text=True,timeout=15)

    def test_import_is_inert_and_does_not_import_acquisition_owners(self):
        result=self.run_python("import sys; import data.byod.provider_runtime; assert 'baostock' not in sys.modules; assert 'data.byod.provider_collection' not in sys.modules; assert 'data.byod.provider_worker' not in sys.modules")
        self.assertEqual(result.returncode,0,result.stderr);self.assertEqual(result.stdout,'')
        self.assertEqual(list((self.root/'private').iterdir()),[])

    def test_invalid_config_and_occupied_port_fail_without_private_output(self):
        for path in (self.root/'missing-secret.json',self.config):
            with socket.socket() as occupied:
                occupied.bind(('127.0.0.1',0));occupied.listen()
                result=self.run_python("from data.byod.provider_runtime import main; import sys; raise SystemExit(main(sys.argv[1:]))",'--config',str(path),'--port',str(occupied.getsockname()[1]))
            self.assertNotEqual(result.returncode,0)
            self.assertNotIn(str(self.root),result.stdout+result.stderr)
            self.assertEqual(json.loads(result.stdout)['event'],'FAILED')
        self.assertEqual(list((self.root/'private').iterdir()),[])

    def test_synthetic_subprocess_health_unavailable_guards_and_owned_ctrl_c_close(self):
        with socket.socket() as reserve:
            reserve.bind(('127.0.0.1',0));port=reserve.getsockname()[1]
        script=r'''
import _thread,http.client,json,socket,sys,threading,time
from unittest.mock import patch
from data.byod.provider_runtime import main
port=int(sys.argv[2]); errors=[]; checks=[]
original=socket.socket.connect
def local_only(sock,address):
 if address[0]!='127.0.0.1':raise AssertionError('SYNTHETIC external connection forbidden')
 return original(sock,address)
def client():
 try:
  for attempt in range(100):
   try:
    con=http.client.HTTPConnection('127.0.0.1',port,timeout=.5);con.request('GET','/api/provider/health');response=con.getresponse();body=json.loads(response.read());con.close();break
   except OSError:time.sleep(.02)
  else:raise AssertionError('not listening')
  assert response.status==200 and body['state']=='READ_ONLY' and body['acquisition_on_read'] is False
  checks.append('health')
  for method,path,headers,expected in [('GET','/api/provider/homepage',{},503),('GET','/api/provider/health',{'Host':'evil.invalid'},400),('GET','/admin',{},404),('GET','/raw.json',{},404),('POST','/api/provider/homepage',{},501)]:
   con=http.client.HTTPConnection('127.0.0.1',port,timeout=2);con.request(method,path,headers=headers);r=con.getresponse();r.read();con.close();assert r.status==expected,(path,r.status);checks.append(path)
 except BaseException as exc:errors.append(repr(exc))
 finally:_thread.interrupt_main()
with patch('data.byod.provider_worker.acquire',side_effect=AssertionError('No SDK')),patch('data.byod.provider_collection.Collector.run',side_effect=AssertionError('No collection')),patch('data.byod.provider_store.ProviderGenerationStore.ensure_owned',side_effect=AssertionError('No init')),patch.object(socket.socket,'connect',local_only):
 thread=threading.Thread(target=client);thread.start()
 code=main(['--config',sys.argv[1],'--port',str(port)])
 thread.join(timeout=3)
 assert code==0 and not errors and len(checks)==6,(code,errors,checks)
 with socket.socket() as probe:probe.bind(('127.0.0.1',port))
'''
        result=self.run_python(script,str(self.config),str(port))
        self.assertEqual(result.returncode,0,result.stdout+result.stderr)
        events=[json.loads(line) for line in result.stdout.splitlines()]
        self.assertEqual([e['event'] for e in events],['LISTENING','STOPPED'])
        self.assertNotIn(str(self.root),result.stdout)
        self.assertEqual(list((self.root/'private').iterdir()),[])

    def test_runtime_never_accepts_unspecified_or_multicast_even_internal_opt_in(self):
        from data.byod import provider_runtime
        for host in ('0.0.0.0','::','224.0.0.1'):
            with patch.object(provider_runtime,'create_server',side_effect=AssertionError('Must reject before socket')),redirect_stdout(io.StringIO()):
                self.assertEqual(provider_runtime.main(['--config',str(self.config),'--host',host,'--allow-internal']),2)

    def test_explicit_publication_mode_wires_only_read_service(self):
        from data.byod import provider_runtime
        from unittest.mock import MagicMock
        captured=[];real=provider_runtime.ProviderService
        def service(*args,**kwargs):
            captured.append(kwargs);return real(*args,**kwargs)
        server=MagicMock();server.server_address=('127.0.0.1',8225)
        with patch.object(real,'prepare_publication') as prepare,patch.object(provider_runtime,'ProviderService',side_effect=service),patch.object(provider_runtime,'create_server',return_value=server),redirect_stdout(io.StringIO()):
            code=provider_runtime.main(['--config',str(self.config),'--store','publication'])
        self.assertEqual(code,0);self.assertEqual(captured,[{'store':'publication'}])
        prepare.assert_called_once_with()
        self.assertEqual(list((self.root/'private').iterdir()),[])
