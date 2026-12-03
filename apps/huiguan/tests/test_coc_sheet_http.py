"""Run as a separate process: python -B this_file.py. Synthetic loopback only."""
from contextlib import closing
from pathlib import Path
import json
import http.client
import os
import sys
import tempfile
import threading


def run():
 root = Path(__file__).resolve().parents[3]
 with tempfile.TemporaryDirectory(prefix='coc-sheet-http-fixture-') as d:
  for k in list(os.environ):
   if k.startswith(('IRIDESCENTLY_','LAB_','USSO_','HX_','TURNSTILE_')): os.environ.pop(k)
  os.environ.update(IRIDESCENTLY_STORAGE_ROOT=str(Path(d)/'synthetic-storage'), IRIDESCENTLY_ENVIRONMENT='test')
  sys.path[:0]=[str(root/'apps/huiguan'),str(root/'services/platform')]
  from storage_paths import initialize_storage
  initialize_storage()
  import server_huiguan as s
  from oc_store import atomic_json
  # 临时存储先按 json 建库，再切到 sqlite，和 test_oc_sql_api.py 的围栏做法一致。
  atomic_json(Path(s.RUNTIME_DIR) / 'characters-storage-state.json', {'schema': 1, 'backend': 'sqlite'})
  os.environ['IRIDESCENTLY_OC_BACKEND'] = 'sqlite'
  with closing(s.db()) as db,db:
   uid=db.execute("INSERT INTO local_users(username,nickname,pass_hash,role) VALUES(?,?,?,?)",
                  ('coc-owner','Coc Owner','fixture','executor')).lastrowid
   s.legal_consent.record(db,'local',uid)
  session=s.create_session('local',str(uid),'iridescently.cn')
  import http.server
  with http.server.ThreadingHTTPServer(('127.0.0.1',0),s.Handler) as srv:
   threading.Thread(target=srv.serve_forever,daemon=True).start()
   def call(path, body=None, actor='owner', method=None):
    h={'Host':'huiguan.iridescently.cn'}
    if actor: h['Cookie']='session='+session
    if body is not None: h.update({'Origin':'https://huiguan.iridescently.cn','Content-Type':'application/json'})
    with closing(http.client.HTTPConnection('127.0.0.1',srv.server_port,timeout=5)) as c:
     c.request(method or ('POST' if body is not None else 'GET'), path,
               json.dumps(body) if body is not None else None, h)
     r=c.getresponse(); return r.status, json.loads(r.read())
   def ok(path,*a,**k):
    status,result=call(path,*a,**k); assert status==200,(status,result); return result

   status,_=call('/api/oc/coc?code=fixture', actor=None); assert status==401, status
   ok('/api/save-character', {'code':'fixture','data':{'name':'Synthetic','code':'fixture'}})
   first=ok('/api/oc/coc?code=fixture')
   assert first['name']=='Synthetic' and first['seed']['name']=='Synthetic', first
   assert first['coc'] is None and first['version']>=1, first
   status,_=call('/api/oc/coc?code=missing'); assert status==404, status

   status,err=call('/api/oc/coc', {'code':'fixture','version':first['version']-1,'coc':{'identity':{'name':'x'}}})
   assert status==409 and err['code']=='oc_version_conflict', (status,err)
   status,err=call('/api/oc/coc', {'code':'fixture','version':first['version'],'coc':['no']})
   assert status==400 and err['code']=='invalid_oc_record', (status,err)

   sheet={'schema':1,'identity':{'name':'Synthetic','code':'fixture','secret':'hidden'},
          'stats':{'str':55},'skills':[{'name':'侦查','occ':10}],'checks':{'notes':'ok'}}
   saved=ok('/api/oc/coc', {'code':'fixture','version':first['version'],'coc':sheet})
   assert saved['coc']==sheet and saved['version']==first['version']+1, saved
   again=ok('/api/oc/coc?code=fixture')
   assert again['coc']==sheet and again['version']==saved['version'], again
   record=ok('/api/oc?code=fixture')['character']
   assert record['data']['name']=='Synthetic' and record['data']['coc']==sheet, record['data']

   srv.shutdown()
  print('PASS coc sheet read/write stays inside its own field with version + auth checks')


if __name__ == "__main__":
    run()
