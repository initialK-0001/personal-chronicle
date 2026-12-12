"""Disposable HTTP integration test. Never read or write production data."""
from urllib.parse import quote
import re
import pathlib as pl, subprocess as sp, hashlib, urllib.request as req, urllib.error, tempfile, json, os, socket, time, http.cookiejar, struct
root=pl.Path(__file__).resolve().parents[1]
php=os.getenv('PHP_BIN','php')
def model(uri=False):
    bones=['hips','spine','head']+[s+j for s in ('left','right') for j in ('UpperArm','LowerArm','Hand','UpperLeg','LowerLeg','Foot')]
    d={'asset':{'version':'2.0'},'buffers':[{'byteLength':4}],'bufferViews':[{'buffer':0,'byteLength':4}],
       'nodes':[{} for _ in bones],'meshes':[{'primitives':[{'attributes':{'POSITION':0}}]}],
       'extensions':{'VRMC_vrm':{'specVersion':'1.0','humanoid':{'humanBones':{k:{'node':i} for i,k in enumerate(bones)}}}}}
    if uri:d['images']=[{'uri':'https://invalid.example/test.png'}]
    raw=json.dumps(d).encode()
    raw+=b' '*(-len(raw)%4)
    return struct.pack('<4sIII4s',b'glTF',2,len(raw)+32,len(raw),b'JSON')+raw+struct.pack('<I4sI',4,b'BIN\0',0)
with tempfile.TemporaryDirectory() as folder:
    d=pl.Path(folder)
    for name in ['images','sessions']:(d/name).mkdir()
    with socket.socket() as s:s.bind(('127.0.0.1',0));port=s.getsockname()[1]
    host='127.0.0.1:'+str(port);origin='http://'+host
    password=os.urandom(16).hex()
    h=sp.check_output([php,'-r','echo password_hash(stream_get_contents(STDIN),PASSWORD_DEFAULT);'],input=password.encode()).decode()
    cfg=dict(origin=origin,local_test=True,dsn='sqlite:'+str(d/'db'),password_hash=h,rate_secret=os.urandom(24).hex(),images=str(d/'images'),sessions=str(d/'sessions'))
    (d/'config.json').write_text(json.dumps(cfg));env=dict(os.environ,CHRONICLE_CONFIG=str(d/'config.json'))
    sp.run([php,str(root/'bin/setup.php')],env=env,check=True)
    proc=sp.Popen([php,'-d','post_max_size=72M','-S',host,'-t',str(root/'public'),str(root/'public/index.php')],env=env,stdout=sp.DEVNULL,stderr=open(d/'log','w'))
    try:
        def client(jar=None):return req.build_opener(req.ProxyHandler({}),req.HTTPCookieProcessor(jar if jar is not None else http.cookiejar.CookieJar()))
        jar=http.cookiejar.CookieJar();admin=client(jar);public=client();csrf=''
        def call(url,data=None,code=200,anon=False,rev=0,auth=True,raw=False,acting=None,face=None):
            headers={'Origin':origin,'X-VRM-Revision':str(rev)}
            if acting is not None:headers['X-VRM-Acting']=quote(json.dumps(acting,ensure_ascii=False))
            if face is not None:headers['X-VRM-Face']=json.dumps(face,separators=(',',':'))
            if auth:headers['X-CSRF-Token']=csrf
            if isinstance(data,bytes):headers['Content-Type']='application/octet-stream'
            elif data is not None:data=json.dumps(data).encode();headers['Content-Type']='application/json'
            try:r=(public if anon else admin).open(req.Request(origin+url,data,headers))
            except urllib.error.HTTPError as e:r=e
            b=r.read()
            assert r.status==code,(url,r.status,code,b[:300])
            return b if raw else json.loads(b)
        for _ in range(50):
            try:csrf=call('/api/session')['csrf'];break
            except urllib.error.URLError:time.sleep(.05)
        csrf=call('/api/login',{'password':password})['csrf']
        desk=call('/admin/vrm',raw=True).decode()
        assert '3Dモデルの管理' in desk
        colors=re.findall(r'name="background" value="([a-z]+)"',desk)
        assert len(set(colors))==len(colors)==20 and {'mint','rose','sky','dusk'}<=set(colors)
        paint=call('/vrm/stage.css',anon=True,raw=True).decode()
        assert all(f'.vs-palette input[value={c}]' in paint for c in colors)
        assert all(f'.vs-screen[data-color={c}]' in paint for c in colors if c!='mint')
        for name in ['stage.js','stage.css','viewer.js','preview.js','direction.js']:assert len(call('/vrm/'+name,anon=True,raw=True))>100
        def create(title,work):
            return str(call('/api/admin/posts',{'title':title,'work':work,'blocks':[{'type':'paragraph','text':'説明'}],'tags':[]},201)['post']['id'])
        parent=create('作品',{'role':'work','parent':None})
        version=create('初版',{'role':'version','parent':parent})
        def post(i,action,rev):return call('/api/admin/posts/'+i,{'action':action,'revision':rev})
        post(parent,'release',1)
        path='/api/admin/vrm/'+version;pub='/api/vrm/'+version
        assert call('/api/admin/vrm/list')['models'][0]['key']==version
        call('/api/admin/vrm/list',anon=True,code=401)
        call(path+'/upload',model(),auth=False,code=403)
        call(path+'/upload',model(True),code=422)
        call(path+'/upload',b'not a vrm',code=422)
        call('/api/admin/vrm/'+parent+'/upload',model(),code=404)
        m=pl.Path(os.environ['VRM_TEST_FILE']).read_bytes() if os.getenv('VRM_TEST_FILE') else model()
        cues={'face':'tired','smile':'off','wave':'off','gaze':'lift'}
        acting={'eyeContact':True,'prompt':'気だるげ。笑顔なし。\\n管理用メモ & + %','direction':cues}
        call(path+'/upload',model(),acting='bad header',code=422)
        call(path+'/upload',model(),acting={'prompt':'a','direction':{'voice':'x'}},code=422)
        call(path+'/upload',model(),acting={**acting,'eyeContact':'false'},code=422)
        call(path+'/upload',model(),acting={**acting,'eyeContact':None},code=422)
        state=call(path+'/upload?color=rose&motion=wave',m,acting=acting)
        assert state['draft']['eyeContact'] is True
        assert state['draft']['prompt']==acting['prompt'] and state['draft']['direction']==cues
        assert state['draft']['hash']==hashlib.sha256(m).hexdigest()
        tail='/file?v='+state['draft']['hash']
        def verify(route,file,admin=False,full=True):
            options=dict(url=origin+route,file=str(file),csrf=csrf if admin else '',
                         cookie='; '.join(c.name+'='+c.value for c in jar) if admin else '',full=full)
            sp.run(['node',str(root/'vrm/verify-preview.mjs')],input=json.dumps(options).encode(),check=True)
        src=d/'model.vrm';src.write_bytes(m)
        assert (d/'images'/'vrm-showcase'/(state['draft']['hash']+'.vrm')).read_bytes()==m
        call(path+tail,code=404)
        call(path+tail,anon=True,code=401);call(pub+tail,anon=True,code=404)
        call(path+'/preview?v=1',b'test',anon=True,code=401)
        call(path+'/preview?v=1',b'test',auth=False,code=403)
        call(path+'/preview?v=0',b'test',code=409)
        call('/api/admin/vrm/sample',b'x',anon=True,code=401)
        verify('/api/admin/vrm/sample',root/'ui/vrm/robot.bin',True)
        verify(path+'/preview?v=1',src,True,False)
        call(path+'/publish',{'confirm':True},rev=1,code=409)
        post(version,'release',1)
        assert call(pub,anon=True)['item'] is None
        assert '/vrm/stage.js' in call('/?post='+version,anon=True,raw=True).decode()
        assert '/vrm/stage.js' not in call('/',anon=True,raw=True).decode()
        call(path+'/publish',{},rev=1,code=422)
        call(path+'/publish',{'confirm':True},rev=1)
        meta=call(pub,anon=True)['item']
        assert meta['direction']==cues and meta['eyeContact'] is True and set(meta)=={'id','color','motion','bytes','direction','eyeContact'} and meta['id']!=state['draft']['hash']
        view=pub+'/preview?v='+meta['id']
        call(pub+tail,anon=True,code=404)
        call(view,anon=True,code=404)
        call(view,b'not a key',anon=True,code=400)
        call(pub+'/preview?v=wrong',b'x',anon=True,code=404)
        try:public.open(req.Request(origin+view,b'x',headers={'Origin':'https://example.invalid','Content-Type':'application/octet-stream'}))
        except urllib.error.HTTPError as e:assert e.code==403
        else:raise AssertionError('cross-origin')
        verify(view,src,False,bool(os.getenv('VRM_TEST_FILE')))
        call(path+'/save',{'color':'sky'},rev=1,code=409)
        for invalid in [{'prompt':'あ'*241,'direction':{}},{'prompt':'x','direction':{'face':'free-form'}},
                        {'prompt':'x','direction':{'gaze':[]}}, {'prompt':'','direction':cues}]:
            call(path+'/save',invalid,rev=2,code=422)
        call(path+'/save',{'eyeContact':1},rev=2,code=422)
        call(path+'/save',{'eyeContact':False,'color':'sky','prompt':'元気','direction':{'face':'bright'}},rev=2)
        assert call(path)['draft']['eyeContact'] is False
        assert call(pub,anon=True)['item']==meta and call(path)['draft']['prompt']=='元気'
        assert call(pub,anon=True)['item']['color']=='rose'
        assert call(path+'/discard',{},rev=3)['draft']['prompt']==acting['prompt']
        assert call(path)['draft']['eyeContact'] is True
        post(parent,'unpublish',2);call(view,b'x',anon=True,code=404)
        call(pub+tail,anon=True,code=404)
        post(parent,'release',3)
        assert call(pub,anon=True)['item']['color']=='rose'
        call(path+'/hide',{},rev=4);call(pub+tail,anon=True,code=404)
        call(path+tail,code=404);call(view,b'x',anon=True,code=404)
        call(path+'/publish',{'confirm':True},rev=5)
        assert call(path+'/save',{'color':'mint'},rev=6)['draft']['direction']==cues
        assert call(path)['draft']['eyeContact'] is True
        call(path+'/save',{'eyeContact':False,'prompt':'','direction':{}},rev=7)
        assert call(pub,anon=True)['item']['direction']==cues
        call(path+'/publish',{'confirm':True},rev=8)
        assert set(call(pub,anon=True)['item'])=={'id','color','motion','bytes'}
        call(path+'/save',{'eyeContact':True,'prompt':'','direction':{}},rev=9)
        assert 'eyeContact' not in call(pub,anon=True)['item']
        call(path+'/publish',{'confirm':True},rev=10)
        assert call(pub,anon=True)['item']['eyeContact'] is True
        assert 'direction' not in call(pub,anon=True)['item']
        # Saving a background alone must not change the release until publish.
        rev=11
        call(path+'/save',{'color':'unknown'},rev=rev,code=400)
        call(path+'/upload?color=unknown',m,rev=rev,code=400)
        for color in colors:
            before=call(pub,anon=True)['item']
            draft=call(path+'/save',{'color':color},rev=rev)['draft']
            assert draft['color']==color and draft['eyeContact'] is True
            assert call(path)['draft']['color']==color and call(pub,anon=True)['item']==before
            call(path+'/publish',{'confirm':True},rev=rev+1)
            assert call(pub,anon=True)['item']=={**before,'color':color}
            rev+=2
        print('背景色を全色保存・再取得・公開し、未定義色の拒否を確認',len(colors))
        # No mesh change on edit. Manual weights are private until release.
        old=call(pub,anon=True)['item']
        for invalid in [[-1],[101],[0,1],[0,1,201],[0,1,-101],[0,2,20,2,30],[0,3,20,1,30],[0,'x',10],[True],[0,2,0.5]]:
            call(path+'/save',{'face':invalid},rev=rev,code=422)
        call(path+'/upload',m,face=[0,1,220],rev=rev,code=422)
        portrait=[0,1,35,3,-100,4,200]
        assert call(path+'/upload',m,face=portrait,rev=rev)['draft']['face']==portrait
        assert call(path+'/save',{'color':'mint'},rev=rev+1)['draft']['face']==portrait
        assert call(pub,anon=True)['item']==old
        call(path+'/publish',{'confirm':True},rev=rev+2)
        assert call(pub,anon=True)['item']['face']==portrait
        assert 'face' not in call(path+'/save',{'face':[]},rev=rev+3)['draft']
        assert call(pub,anon=True)['item']['face']==portrait
        assert call(path+'/discard',{},rev=rev+4)['draft']['face']==portrait
        call(path+'/save',{'face':[]},rev=rev+5)
        call(path+'/publish',{'confirm':True},rev=rev+6)
        assert 'face' not in call(pub,anon=True)['item']
        assert 'value="orbit"' in desk
        assert len(call('/vrm/orbit-reach.js',anon=True,raw=True))>500000
        before=call(pub,anon=True)['item']
        call(path+'/save',{'motion':'bogus','color':'mint'},rev=rev+7,code=400)
        saved=call(path+'/save',{'motion':'orbit','color':'mint'},rev=rev+7)
        assert saved['draft']['motion']=='orbit' and call(pub,anon=True)['item']==before
        call(path+'/publish',{'confirm':True},rev=rev+8)
        assert call(pub,anon=True)['item']['motion']=='orbit'
        post(version,'unpublish',2);call(view,b'x',anon=True,code=404);call(pub+tail,anon=True,code=404)
        print('VRMの登録・認証・公開前後・改稿・競合・非公開・親の公開範囲を確認',len(m))
    finally:
        proc.terminate();proc.wait()
