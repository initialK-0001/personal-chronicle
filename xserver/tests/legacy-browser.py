"""End-to-end test on a disposable local site. Requires Playwright and Chromium."""
import base64, gzip, hashlib, json, os, pathlib, socket, sqlite3, subprocess, tempfile, time
from playwright.sync_api import sync_playwright

root=pathlib.Path(__file__).resolve().parents[1]
php=os.environ.get('PHP_BIN','php')
with tempfile.TemporaryDirectory() as tmp:
    p=pathlib.Path(tmp)
    for folder in ('images','sessions'):
        (p/folder).mkdir()
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port=sock.getsockname()[1]
    origin=f'http://127.0.0.1:{port}'
    password=os.urandom(24).hex()
    digest=subprocess.check_output([php,'-r','echo password_hash(stream_get_contents(STDIN),PASSWORD_DEFAULT);'],input=password.encode()).decode()
    cfg=dict(dsn='sqlite:'+str(p/'db'),origin=origin,password_hash=digest,local_test=True,
             legacy_public_enabled=True,sessions=str(p/'sessions'),images=str(p/'images'),rate_secret=os.urandom(24).hex())
    (p/'config.json').write_text(json.dumps(cfg))
    env=dict(os.environ,CHRONICLE_CONFIG=str(p/'config.json'))
    subprocess.run([php,str(root/'bin/setup.php')],env=env,check=True)
    with sqlite3.connect(p/'db') as db:
        packed=dict(models=[dict(name=k,character=str(i+1)) for i,k in enumerate(['花','空','Cyan']+[f'サンプル {i}' for i in range(24)])])
        doc=dict(title='展示',tags=[],blocks=[],vroidHub=base64.b64encode(gzip.compress(json.dumps(packed).encode())).decode())
        db.execute('INSERT INTO chronicle_posts(id,draft_json,created_at) VALUES(1,?,?)',(json.dumps(doc),'2025-06-01'))
        for i in range(1,54):
            record=dict(legacy_id=i,type='post',title='撮影日記' if i==2 else '',path=f'/old/{i}',status='private' if i==3 else 'publish',
                original_html='<p>新しい衣装で撮影してみました。<br>今日の一枚です。</p>' if i==1 else '<p>春の公園で、桜を見てきました。</p>',
                published_at='2026-04-05T04:22:00Z' if i==1 else '2025-02-11T15:02:00Z' if i<=3 else '2024-05-30T10:00:00Z',
                updated_at=None,terms=[],original_record={},archive_source='mixi2' if i<=3 else 'Bluesky')
            if i==2:
                record['thumbnail']='https://example.invalid/fixture.png'
            payload=json.dumps(record)
            db.execute('INSERT INTO chronicle_imports VALUES(?,?,?,?,?)',(i,record['path'],record['status'],payload,hashlib.sha256(payload.encode()).hexdigest()))
    server=subprocess.Popen([php,'-S',f'127.0.0.1:{port}','-t',str(root/'public'),str(root/'public/index.php')],env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    try:
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_BIN','/usr/bin/chromium'),args=['--no-sandbox'])
            page=browser.new_page(viewport={'width':1160,'height':920})
            page.set_default_timeout(6000)
            page.on('pageerror',lambda exc:print(exc))
            page.on('response',lambda r:print(r.status,r.url) if r.status>=400 else None)
            page.route('https://example.invalid/fixture.png',lambda r:r.fulfill(content_type='image/svg+xml',body='<svg xmlns="http://www.w3.org/2000/svg" width="120" height="100"><rect width="120" height="100" fill="#82b49a"/></svg>'))
            api=page.request
            assert api.get(origin+'/api/admin/legacy-browse').status==401
            assert api.get(origin+'/api/admin/legacy-memories?character=vroid-1-1').status==401
            csrf=api.get(origin+'/api/session').json()['csrf']
            assert api.post(origin+'/api/login',headers={'Origin':origin,'X-CSRF-Token':csrf},data={'password':password}).ok
            assert api.post(origin+'/api/admin/legacy-characters',headers={'Origin':origin},data={}).status==403
            page.goto(origin+'/admin/legacy-edit?source=mixi2')
            loc=page.locator
            loc('#legacy-1 .link-character').wait_for()
            assert loc('#feed article').count()==3
            assert loc('#feed img').count()==1
            def shot(name):
                if os.environ.get('TEST_SHOTS'):
                    page.screenshot(path=os.environ['TEST_SHOTS']+'/'+name+'.png')
                assert page.evaluate('document.documentElement.scrollWidth<=innerWidth')
            shot('desktop')
            loc('#legacy-1 .link-character').click()
            loc('#pickerSearch').fill('cyan')
            loc('#characterOptions input:visible').check()
            loc('#saveCharacter').click()
            loc('#legacy-1 .tag').wait_for()
            page.reload()
            loc('#legacy-1 .tag').wait_for()
            page.set_viewport_size({'width':375,'height':812})
            shot('phone')
            for i in (1,2):
                loc(f'#legacy-{i} .memory-bar input').check()
            loc('#bulkAdd').click()
            shot('picker')
            loc('#pickerSearch').fill('花')
            loc('#characterOptions input:visible').check()
            loc('#saveCharacter').click()
            loc('#legacy-2 .tag').wait_for()
            assert loc('#legacy-1 .tag').count()==2
            loc('#selectAll').check()
            loc('#bulkRemove').click()
            loc('#pickerSearch').fill('花')
            loc('#characterOptions input:visible').check()
            loc('#saveCharacter').click()
            loc('#legacy-2 .tag').wait_for(state='detached')
            assert loc('#legacy-1 .tag').inner_text()=='Cyan'
            loc('#filterPanel summary').click()
            loc('#character').select_option('none')
            loc('#legacy-2').wait_for()
            assert loc('#feed article').count()==2
            loc('#character').select_option('vroid-1-3')
            loc('#legacy-1').wait_for()
            assert loc('#feed article').count()==1
            loc('#legacy-1 .memory-bar a').first.click()
            loc('#editorCharacters .link-character').click()
            loc('#clearCharacter').click()
            loc('#saveCharacter').click()
            loc('#editorCharacters .tag').wait_for(state='detached')
            loc('#legacyEditor > a').first.click()
            loc('#legacyEmpty').wait_for()
            loc('#filterPanel summary').click()
            loc('#character').select_option('')
            loc('#legacy-1').wait_for()
            loc('#source').select_option('')
            loc('#moreLegacy').click()
            loc('#prevLegacy').wait_for()
            assert loc('#feed article').count()==3
            loc('#legacySearch').fill('衣装')
            loc('#legacy-1').wait_for()
            assert loc('#feed article').count()==1
            assert not sqlite3.connect(p/'db').execute('SELECT count(*) FROM chronicle_legacy_edits').fetchone()[0]
            browser.close()
            print('認証・一覧・個別/一括操作・再読込・編集・検索・画面幅を確認')
    finally:
        server.terminate()
        server.wait()
