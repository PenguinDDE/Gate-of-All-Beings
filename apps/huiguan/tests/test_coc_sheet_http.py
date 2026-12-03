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

   ok('/api/save-character', {'code':'fixture','version':saved['version'],'data':{'name':'Renamed','code':'fixture'}})
   record=ok('/api/oc?code=fixture')['character']
   assert record['data']['name']=='Renamed' and record['data']['coc']==sheet, record['data']

   bulk_version=ok('/api/oc/coc?code=fixture')['version']
   ok('/api/save-all-characters', {'characters':[{'code':'fixture','name':'Bulk'}],
                                   'versions':{'fixture':bulk_version}})
   record=ok('/api/oc?code=fixture')['character']
   assert record['data']['name']=='Bulk' and record['data']['coc']==sheet, record['data']

   rename_version=ok('/api/oc/coc?code=fixture')['version']
   ok('/api/save-character', {'code':'renamed','previous_code':'fixture','version':rename_version,
                             'data':{'name':'Renamed','code':'renamed'}})
   assert ok('/api/oc/coc?code=renamed')['coc']==sheet
   status,_=call('/api/oc/coc?code=fixture'); assert status==404, status

   legacy_coc={'identity':{'name':'Legacy','code':'legacy','ageActual':212,'ageApparent':24,'speciesType':'妖精'},
               'statsMod':{'str':5},'statsNote':{'str':'旧注'},'meta':{'archiveNo':'A-1'},
               'rules':{'initialBudget':575,'ageNote':'按旧历'},'checks':{'attrNotes':{'pow':'p','SAN':'保留'}}}
   ok('/api/save-character', {'code':'legacy','data':{'name':'Legacy','code':'legacy','coc':legacy_coc}})
   old=ok('/api/oc/coc?code=legacy')
   assert old['coc']=={'schema':1,
          'identity':{'name':'Legacy','code':'legacy','age_actual':212,'age_apparent':24,'species_type':'妖精'},
          'stats_mod':{'str':5},'stats_note':{'str':'旧注'},'meta':{'archive_no':'A-1'},
          'rules':{'initial_budget':575,'age_note':'按旧历'},'checks':{'attr_notes':{'pow':'p','SAN':'保留'}}}, old
   assert ok('/api/oc?code=legacy')['character']['data']['coc']==legacy_coc, 'GET must not migrate storage'

   mixed=old['coc']
   del mixed['schema']
   mixed['identity']['ageActual']=999
   mixed['identity']['speciesType']='人类'
   mixed['statsMod']={'str':999}
   mixed['stats_mod']={'str':6}
   saved=ok('/api/oc/coc', {'code':'legacy','version':old['version'],'coc':mixed})
   assert saved['coc']['schema']==1, saved
   assert saved['coc']['identity']['age_actual']==212, saved
   assert saved['coc']['identity']['species_type']=='妖精', saved
   assert saved['coc']['stats_mod']=={'str':6} and 'statsMod' not in saved['coc'], saved
   record=ok('/api/oc?code=legacy')['character']
   assert record['data']['coc']==saved['coc'], record['data']

   status,err=call('/api/oc/coc', {'code':'legacy','version':saved['version'],'coc':{'schema':2}})
   assert status==400 and err['code']=='invalid_oc_record', (status,err)
   status,err=call('/api/oc/coc', {'code':'legacy','version':saved['version'],'coc':{'schema':True}})
   assert status==400 and err['code']=='invalid_oc_record', (status,err)
   status,err=call('/api/oc/coc', {'code':'legacy','version':saved['version'],
                                   'coc':{'schema':1,'checks':{'notes':'汉'*180000}}})
   assert status==413 and err['code']=='oc_payload_too_large', (status,err)

   srv.shutdown()
  print('PASS coc sheet read/write stays inside its own field with version + auth checks')


if __name__ == "__main__":
    run()
