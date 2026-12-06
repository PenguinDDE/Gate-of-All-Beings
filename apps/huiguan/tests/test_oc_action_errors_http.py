"""Run as a separate process: python -B this_file.py. Synthetic loopback only."""
from contextlib import closing
from pathlib import Path
import json
import logging
import http.client
import os
import sys
import tempfile
import threading


def run():
 root = Path(__file__).resolve().parents[3]
 with tempfile.TemporaryDirectory(prefix='gallery-history-http-fixture-') as d:
  for k in list(os.environ):
   if k.startswith(('IRIDESCENTLY_','LAB_','USSO_','HX_','TURNSTILE_')): os.environ.pop(k)
  os.environ.update(IRIDESCENTLY_STORAGE_ROOT=str(Path(d)/'synthetic-storage'), IRIDESCENTLY_ENVIRONMENT='test')
  sys.path[:0]=[str(root/'apps/huiguan'),str(root/'services/platform')]
  from storage_paths import initialize_storage
  initialize_storage()
  import server_huiguan as s
  with closing(s.db()) as db,db:
   ids={}
   for label,role in (('owner','executor'),('admin','admin')):
    ident=db.execute("INSERT INTO local_users(username,nickname,pass_hash,role) VALUES(?,?,?,?)",(label+'-private-login',label.title(),'fixture',role)).lastrowid
    ids[label]=str(ident)
    s.legal_consent.record(db,'local',ident)
  sessions={label:s.create_session('local',uid,'iridescently.cn') for label,uid in ids.items()}
  import http.server
  with http.server.ThreadingHTTPServer(('127.0.0.1',0),s.Handler) as srv:
   threading.Thread(target=srv.serve_forever,daemon=True).start()
   def call(path, actor=None, body=None):
    h={'Host':'huiguan.iridescently.cn'}
    if actor: h['Cookie']='session='+sessions[actor]
    if body is not None: h.update({'Origin':'https://huiguan.iridescently.cn','Content-Type':'application/json'})
    with closing(http.client.HTTPConnection('127.0.0.1',srv.server_port,timeout=5)) as c:
     c.request('GET' if body is None else 'POST',path,json.dumps(body) if body is not None else None,h)
     r=c.getresponse(); return r.status,dict(r.headers),json.loads(r.read())
   def ok(path,*args):
    status,h,d=call(path,*args);assert status==200,(status,d);return h,d
   def problem(path, body, code, field, status=400):
    actual,_,result=call(path,'owner',body)
    assert actual==status,(actual,result)
    assert result['code']==code and result.get('field')==field and result['message'],result
    return result
   save='/api/save-character'; submit='/api/fan/submit'; publish='/api/fan/publish'
   problem(save, {'data':{}}, 'invalid_oc_record','code')
   problem(save, {'code':'fixture','data':{'name':{'type':'wrong'}}}, 'invalid_oc_name','name')
   problem(save, {'code':'fixture','data':{},'html':'x'*(2*1024*1024+1)}, 'showcase_too_large','html',413)
   for html in ('随意文本', '{"page":"展示"}', '<!doctype html><html><head><title>非设表</title></head><body></body></html>'):
    problem(save, {'code':'fixture','data':{'name':'Synthetic'},'html':html}, 'invalid_showcase_html','html')
   problem(save, {'code':'fixture','data':{'name':'Synthetic','arbitrary':{'value':1}}}, 'invalid_oc_field','data')
   problem(save, {'code':'fixture','data':{'name':'Synthetic','story':{'value':1}}}, 'invalid_oc_field','story')
   for field, value in (('type','小说'), ('species_type','小说'), ('species',['物种']), ('gender','小说'), ('faction',101)):
    problem(save, {'code':'fixture','data':{'name':'Synthetic',field:value}}, 'invalid_oc_field',field)
   owner_key='oc-save:local:'+ids['owner']
   with s.RATE_LOCK:
    s.RATE.pop(owner_key,None)
   problem(save, {'code':'fixture','data':{'name':'Synthetic','image':'/api/uploads/preview?name=missing'}}, 'oc_image_preview_expired','image')
   problem(submit, {'name':'x'*51}, 'oc_name_too_long','name')
   problem(submit, {'name':'Synthetic','story':['invalid']}, 'invalid_fan_field','story')
   problem(submit, {'name':'Synthetic','image_data':'/api/uploads/preview?name=missing'}, 'oc_image_preview_expired','image_data')
   ok(save,'owner',{'code':'fixture','data':{'name':'Synthetic','code':'fixture'}})
   with s.character_store().transaction(write=True) as store:
    store.save({'kind':'local','uid':ids['owner']},
               {'code':'legacy-format','data':{'name':'旧记录','legacy_extra':{'kept':True}},'html':'旧版展示文本'})
   assert ok('/api/oc?code=legacy-format','owner')[1]['character']['data']['legacy_extra']=={'kept':True}
   problem(publish, {'character_codes':'fixture'}, 'invalid_fan_selection','character_codes')
   mixed=problem(publish, {'character_codes':['fixture','unavailable']}, 'fan_publish_partial','character_codes')
   assert mixed['partial'] and mixed['published']==1 and mixed['pending']==1
   assert mixed['issues']==[{'character_code':'unavailable','code':'oc_not_found','message':'该角色不在当前账号的登记列表中，请刷新后重新选择。'}]
   assert problem(publish, {'character_codes':['unavailable']}, 'fan_publish_blocked','character_codes')['published']==0
   assert ok('/api/fan/review/queue','admin')[1]['characters'][0]['name']=='Synthetic'
   status,_,taken=call(submit,'admin',{'name':'Synthetic'})
   assert status==400 and taken['code']=='oc_name_taken' and taken['field']=='name'
   problem(submit, {'name':'Boundary Test','story':'字'*8001}, 'fan_field_too_long','story')
   problem(submit, {'name':'Boundary Test','is_public':'false'}, 'invalid_fan_field','is_public')
   ok(submit,'owner',{'name':'Boundary Test','story':'字'*8000,'is_public':False})
   problem(submit, {'name':'Boundary Test'}, 'fan_submission_exists','name',409)
   s.FAN_DIRECT_DRAFT_LIMIT = 2
   ok(submit,'owner',{'name':'Second independent draft'})
   problem(submit, {'name':'Third independent draft'}, 'fan_draft_limit',None,409)
   ok(submit,'admin',{'name':'Separate owner draft'})
   s.FAN_DIRECT_DRAFT_LIMIT = 80
   s.OC_SAVE_LIMITS = ((20,60),(120,3600))
   with s.RATE_LOCK:
    s.RATE.pop(owner_key,None)
   from concurrent.futures import ThreadPoolExecutor
   with ThreadPoolExecutor(max_workers=8) as pool:
    responses = list(pool.map(lambda i: call(submit,'owner',{'name':f'Rate fixture {i}'}), range(25)))
   assert sum(status==200 for status,_,_ in responses)==20, responses
   assert sum(status==429 and body['code']=='oc_save_rate_limited' for status,_,body in responses)==5, responses
   with s.RATE_LOCK:
    import time
    s.RATE[owner_key]=[time.time()-90]*119
   assert not s.oc_save_throttled({'kind':'local','uid':ids['owner']},'test')
   assert s.oc_save_throttled({'kind':'local','uid':ids['owner']},'test')
   srv.shutdown()
  logging.shutdown()
  print('PASS actionable Hall save/submit/partial publish with bounded direct submissions and unchanged review rules')


if __name__ == "__main__":
    run()
