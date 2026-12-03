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
  from oc_store import atomic_json, canonical as oc_canonical
  s.OC_SAVE_LIMITS = ((10**6, 3600),)  # 本文件不测限流，避免多次保存触发 429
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

   # ---- save-character 也校验 coc：超限 / 错误 schema 不落盘 ----
   ok('/api/save-character', {'code':'guarded','data':{'name':'Guard','code':'guarded'}})
   assert ok('/api/oc?code=guarded')['character']['data'].get('coc') is None
   status,err=call('/api/save-character', {'code':'guarded','data':{'name':'Bad','code':'guarded','coc':{'schema':9}}})
   assert status==400 and err['code']=='invalid_oc_record', (status,err)
   status,err=call('/api/save-character', {'code':'guarded','data':{'name':'Big','code':'guarded',
                                                                    'coc':{'schema':1,'checks':{'notes':'x'*(1024*1024)}}}})
   assert status==413 and err['code']=='oc_payload_too_large', (status,err)
   record=ok('/api/oc?code=guarded')['character']['data']
   assert record['name']=='Guard' and record.get('coc') is None, record

   # 512 KB 精确边界：等于上限通过，多 1 字节拒绝（长度由代码计算）
   limit=s.Handler.COC_MAX_BYTES
   pad=limit-len(oc_canonical({'schema':1,'checks':{'notes':''}}).encode('utf-8'))
   exact={'schema':1,'checks':{'notes':'x'*pad}}
   assert len(oc_canonical(exact).encode('utf-8'))==limit
   ok('/api/save-character', {'code':'guarded','version':ok('/api/oc/coc?code=guarded')['version'],
                             'data':{'name':'Edge','code':'guarded','coc':exact}})
   assert ok('/api/oc?code=guarded')['character']['data']['coc']==exact
   status,err=call('/api/save-character', {'code':'guarded','data':{'name':'Edge','code':'guarded',
                                                                    'coc':{'schema':1,'checks':{'notes':'x'*(pad+1)}}}})
   assert status==413 and err['code']=='oc_payload_too_large', (status,err)
   assert ok('/api/oc?code=guarded')['character']['data']['coc']==exact

   # ---- save-all 同样在配额和写入前拦下超限与错误 schema ----
   guard_version={'guarded': ok('/api/oc/coc?code=guarded')['version']}
   status,err=call('/api/save-all-characters', {'characters':[{'code':'guarded','name':'Edge','coc':{'schema':9}}],
                                                'versions':guard_version})
   assert status==400 and err['error']=='invalid_oc_record', (status,err)
   status,err=call('/api/save-all-characters', {'characters':[{'code':'guarded','name':'Edge',
                                                              'coc':{'schema':1,'checks':{'notes':'x'*(1024*1024)}}}],
                                                'versions':guard_version})
   assert status==413 and err['error']=='oc_payload_too_large', (status,err)
   assert ok('/api/oc?code=guarded')['character']['data']['coc']==exact

   # save-all 两条记录互不克隆 coc：保留第一条，清空第二条
   for code,name in (('keepme','Keep'),('clear-me','Clear')):
    ok('/api/save-character', {'code':code,'data':{'name':name,'code':code,'coc':{'schema':1,'identity':{'name':name}}}})
   versions={c['code']: c['_oc_version'] for c in ok('/api/get-characters')['characters']}
   ok('/api/save-all-characters', {'characters':[{'code':'keepme','name':'Keep'},
                                                 {'code':'clear-me','name':'Clear','coc':None}], 'versions':versions})
   assert ok('/api/oc?code=keepme')['character']['data']['coc']=={'schema':1,'identity':{'name':'Keep'}}
   assert ok('/api/oc?code=clear-me')['character']['data'].get('coc') is None

   # canonical 键存在时优先，即使值为空
   saved=ok('/api/oc/coc', {'code':'keepme','version':ok('/api/oc/coc?code=keepme')['version'],
                            'coc':{'schema':1,'stats_mod':{},'statsMod':{'str':5},
                                   'identity':{'name':'Keep','age_actual':None,'ageActual':212},
                                   'checks':{'attr_notes':{},'attrNotes':{'SAN':'旧'}}}})
   assert saved['coc']['stats_mod']=={} and 'statsMod' not in saved['coc'], saved
   assert saved['coc']['identity']['age_actual'] is None and 'ageActual' not in saved['coc']['identity'], saved
   assert saved['coc']['checks']['attr_notes']=={} and 'attrNotes' not in saved['coc']['checks'], saved

   # 用户自定义检定键（SAN、MaxHP）与未知键原样保留
   saved=ok('/api/oc/coc', {'code':'keepme','version':saved['version'],
                            'coc':{'schema':1,'checks':{'attr_notes':{'SAN':'a','MaxHP':12,'pow':'b'}}}})
   assert ok('/api/oc/coc?code=keepme')['coc']['checks']['attr_notes']=={'SAN':'a','MaxHP':12,'pow':'b'}

   srv.shutdown()
  print('PASS coc sheet read/write stays inside its own field with version + auth checks')


if __name__ == "__main__":
    run()
