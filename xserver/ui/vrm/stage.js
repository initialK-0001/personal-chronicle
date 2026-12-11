const byId=id=>document.getElementById('vs-'+id);
const query=new URLSearchParams(location.search);
const base='/api/admin/vrm/';
async function request(url,opts={}){
 const r=await fetch(url,{cache:'no-store',...opts});
 const data=await r.json().catch(()=>null);
 if(!r.ok||!data)throw Error(data?.error||'通信に失敗しました　再読み込みしてください');
 return data;
}
const keyPattern=/^(?:[1-9]\d{0,17}|hub-[1-9]\d{0,17}-model-[1-9]\d{0,19})$/;
function keyFromURL(){
 const model=query.get('model')||'';
 const room=location.pathname.match(/^\/exhibitions\/(\d+)\/?$/)?.[1]||query.get('post');
 if(!location.pathname.startsWith('/admin')&&!location.pathname.startsWith('/exhibitions/'))return query.get('post')||'';
 if(model.startsWith('local-'))return model.slice(6);
 if(model&&room)return 'hub-'+room+'-model-'+model;
 return query.get('edit')||query.get('post')||'';
}
function adminLink(key=''){
 const a=document.createElement('a');
 a.textContent=key?'このバージョンのVRMを管理':'3Dモデルの管理';
 a.href='/admin/vrm'+(key?'?post='+encodeURIComponent(key):'');
 a.className='vs-manage';a.target='_blank';a.rel='noopener';return a;
}
function buildStage(name){
 const root=document.createElement('section');
 root.className='vs-stage';root.setAttribute('aria-label',name+'の3D紹介');
 root.innerHTML=`<div class="vs-screen"><div class="vs-loading" role="status">3Dモデルを準備しています</div><span class="vs-shot"></span><div class="vs-track"><span class="vs-fill"></span></div></div>
 <div class="vs-controls" hidden><button type="button" data-vs-play>一時停止</button><button type="button" data-vs-free>3Dで見る</button><button type="button" data-vs-reset>最初から</button></div><div class="vs-help"></div>`;
 let instance=null,token=0;
 const screen=root.querySelector('.vs-screen'),loading=root.querySelector('.vs-loading'),controls=root.querySelector('.vs-controls');
 function stop(){token++;instance?.dispose();instance=null}
 root.addEventListener('vs-remove',stop);
 const color=value=>{screen.dataset.color=value};
 async function start(source,settings){
  stop();const expected=token;
  color(settings.color);loading.hidden=false;controls.hidden=true;
  loading.textContent='3Dモデルを読み込んでいます';
  try{
   const mod=await import('/vrm/viewer.js');
   if(expected!==token)return false;
   const bytes=await source();
   let v;
   try{
    if(expected!==token)return false;
    v=await mod.viewer(root,bytes.scene??bytes,{...settings});
   }finally{bytes.release?.()}
   if(expected!==token){v.dispose();return false}
   instance=v;loading.hidden=true;controls.hidden=false;return true;
  }catch(e){
   if(expected!==token)return false;
   loading.textContent='3D表示ができませんでした。WebGL対応のブラウザーでお試しください。';
   const retry=document.createElement('button');retry.type='button';retry.className='vs-start';retry.textContent='再読み込み';
   retry.onclick=()=>start(source,settings);loading.append(retry);
   return false;
  }
 }
 function deferred(source,settings){
  color(settings.color);
  if(navigator.connection?.saveData||matchMedia('(prefers-reduced-motion: reduce)').matches){
   const button=document.createElement('button');button.className='vs-start';
   button.textContent='3Dで見る（'+(settings.bytes/1048576).toFixed(1)+' MB）';
   button.onclick=()=>start(source,settings);loading.replaceChildren(button);
  }else{
   const observe=new IntersectionObserver(([entry])=>{if(entry.isIntersecting){observe.disconnect();start(source,settings)}});
   root.addEventListener('vs-remove',()=>observe.disconnect(),{once:true});observe.observe(root);
  }
 }
 return {root,start,stop,deferred,color,motion:(value,d)=>instance?.setMotion(value,d),
  direction:d=>instance?.setDirection(d),seek:time=>instance?.seek(time)};
}
const protectedView=(url,csrf)=>async()=>{
 const {openPreview}=await import('/vrm/preview.js');
 return openPreview(url,csrf);
};
async function publicView(key){
 if(!keyPattern.test(key))return;
 const url='/api/vrm/'+key;
 const data=await request(url);
 if(!data.item)return;
 const {item}=data;
 const insert=()=>{
  const gallery=location.pathname.startsWith('/exhibitions/');
  const intro=gallery?document.querySelector('main section[aria-label="モデル紹介"]'):document.querySelector('#articlePage .rendered');
  const version=gallery?[...document.querySelectorAll('main h3')].find(h=>!h.closest('section')):null;
  const anchor=intro||version;
  if(!anchor||document.querySelector('.vs-stage'))return;
  const name=document.querySelector('main h2')?.textContent||document.title;
  const stage=buildStage(name);
  if(gallery)(version||anchor).after(stage.root);
  else {
   const heading=intro.querySelector('h1')||intro.querySelector('.hint')||intro.querySelector('time');
   if(heading)heading.after(stage.root);else intro.prepend(stage.root);
  }
  stage.deferred(protectedView(url+'/preview?v='+item.id),item);
 };
 // The article is redrawn once after the public API finishes.
 const article=document.getElementById('articlePage');
 if(article){
  let old;
  const watch=new MutationObserver(()=>{
   if(!article.querySelector('.rendered'))return;
   if(old&&!old.isConnected)old.dispatchEvent(new Event('vs-remove'));
   insert();old=article.querySelector('.vs-stage');
  });
  watch.observe(article,{childList:true});
  if(article.querySelector('.rendered')){insert();old=article.querySelector('.vs-stage')}
 }else insert();
}
async function desk(){
 const get=byId,field=get('fields'),select=get('item'),input=get('file'),search=get('search'),notice=get('message');
 const stage=buildStage('プレビュー');
 let demo=false,state=null,key='',token='',busy=false,previewReady=false,seq=0;
 const note=(text,error=false)=>{notice.dataset.error=String(error);notice.textContent=text};
 const {examples,interpret,describe}=await import('/vrm/direction.js');
 const contact=get('contact');
 const prompt=get('prompt'),result=get('result'),chips=get('examples');
 let direction={};
 const palette=get('color');
 // A fieldset's named collection can keep reporting the initial radio in Chrome.
 const colors=Array.from(palette.querySelectorAll('input[name="background"]'));
 const currentColor=()=>colors.find(input=>input.checked)?.value??'mint';
 const settings=()=>({motion:get('motion').value,color:currentColor()});
 // Keep camera tracking independent of example buttons and prompt edits.
 const previewDirection=()=>({...direction,eyeContact:contact.checked});
 const unsaved=()=>!demo&&(!!input.files.length||!!(state?.draft&&(
  !!state.draft.eyeContact!==contact.checked||(state.draft.prompt??'')!==prompt.value||Object.entries(settings()).some(([k,v])=>state.draft[k]!==v))));
 function feedback(){
  get('contact-help').textContent=contact.checked?
   'オン　VRMビューアと同じ強さ（200％）でカメラを追います。':
   'オフ　カメラを追わず、しぐさに合わせて視線を動かします。';
  const summary=describe(direction);
  result.dataset.unknown=String(!summary&&!!prompt.value.trim());
  result.textContent=summary?'反映する指定　'+summary:prompt.value.trim()?
   '対応する言葉が見つかりません。上の「紹介の動き」がそのまま使われます。':
   '例文を選ぶか、日本語で入力してください。空欄なら上の設定で動きます。';
  for(const button of chips.children){
   if(button.dataset.example)button.setAttribute('aria-pressed',String(prompt.value===button.dataset.example));
   else button.disabled=!prompt.value;
  }
 }
 function edit(){
  direction=interpret(prompt.value);feedback();stage.direction(previewDirection());lock();
 }
 for(const [label,text] of Object.entries({...examples,'クリア':''})){
  const button=document.createElement('button');button.type='button';button.textContent=label;button.dataset.example=text;
  button.onclick=()=>{prompt.value=text;edit()};
  chips.append(button);
 }
 contact.onchange=()=>{feedback();stage.direction(previewDirection());lock()};
 prompt.oninput=e=>{if(!e.isComposing)edit()};
 prompt.oncompositionend=edit;
 for(const button of get('seek').querySelectorAll('button')){
  button.onclick=()=>stage.seek(Number(button.dataset.time));
 }
 const lock=()=>{
  get('seek').hidden=!previewReady;
  select.disabled=search.disabled=busy;
  field.disabled=busy||(!demo&&(!key||!state));
  input.disabled=demo;
  get('sample').disabled=busy||unsaved();
  get('sample').textContent=demo?'見本を閉じる':'見本のロボットで動きを試す';
  if(demo){for(const id of ['publish','save','discard','hide'])get(id).disabled=true;return}
  get('save').disabled=!previewReady||!unsaved();
  get('publish').disabled=!state?.visible||!state?.draft||!previewReady||unsaved()||JSON.stringify(state?.draft)===JSON.stringify(state?.live);
  get('discard').disabled=!unsaved()&&JSON.stringify(state?.draft)===JSON.stringify(state?.live);
  get('hide').disabled=!state?.live;
 };
 const showState=()=>{
  get('state').textContent=!state?'':state.live?(state.visible?'3D表示を公開中':'紹介ページが非公開です'):state.draft?'下書きのみ':'VRM未登録';
  get('link').hidden=!state?.visible;
  get('link').href='/?post='+key;
 };
 function clear(){
  stage.stop();get('preview').innerHTML='<div class="vs-placeholder">ここに3Dプレビューが表示されます</div>';
  previewReady=false;
 }
 async function preview(source){
  const own=++seq;
  previewReady=false;lock();get('preview').replaceChildren(stage.root);
  const ready=await stage.start(source,{...settings(),direction:previewDirection()});
  if(own!==seq)return;
  previewReady=ready;
  if(ready){stage.color(settings().color);stage.motion(settings().motion,previewDirection())}
  else note('プレビューを読み込めませんでした　ファイルと端末の3D対応をご確認ください',true);
  lock();
 }
 async function display(s){
  state=s;input.value='';showState();clear();
  get('motion').value=s?.draft?.motion||'auto';
  const selected=colors.find(input=>input.value===s?.draft?.color)??colors[0];
  selected.checked=true;
  contact.checked=s?.draft?.eyeContact===true;
  prompt.value=s?.draft?.prompt??'';direction=s?.draft?.direction??{};feedback();
  if(s?.draft){
   note('保護プレビュー　VRM '+s.draft.format+'　'+(s.draft.bytes/1048576).toFixed(1)+' MB'+(!s.visible?'　作品とバージョンの公開後に3D表示を公開できます':''));
   await preview(protectedView(base+key+'/preview?v='+s.revision,token));
  }else note(key?'このバージョンのVRMを選んでください':'バージョンを選んでください');
 }
 const handle=fn=>async()=>{
  if(busy)return;busy=true;lock();
  try{await fn()}catch(e){note(e.message,true)}finally{busy=false;lock()}
 };
 const [session,{models}]=await Promise.all([request('/api/session'),request(base+'list')]);
 token=session.csrf;
 function options(){
  const q=search.value.trim().toLocaleLowerCase();
  select.replaceChildren(new Option('選んでください',''));
  for(const m of models){
   if(m.key===key||!q||(m.name+' '+m.key).toLocaleLowerCase().includes(q))select.add(new Option(m.name+'　（'+m.key+'）',m.key));
  }
  select.value=key;
 }
 search.oninput=options;
 const choose=handle(async()=>{
  if(unsaved()&&!confirm('保存していない3D設定を破棄して切り替えますか')){select.value=key;return}
  demo=false;key=select.value;seq++;state=null;clear();showState();input.value='';
  history.replaceState(null,'',location.pathname+(key?'?post='+key:''));
  await display(key?await request(base+key):null);
 });
 select.onchange=choose;
 get('sample').onclick=handle(async()=>{
  if(demo){
   demo=false;
   if(state?.draft)await display(state);
   else{clear();note(key?'設定を引き継ぎました。VRMを選んでください':'バージョンを選んでください')}
   return;
  }
  demo=true;lock();
  note('保護プレビューで見本を表示中です。表情と動き、背景を試せます。見本は保存・公開されません。');
  await preview(protectedView(base+'sample',token));
 });
 input.onchange=async()=>{
  const file=input.files[0];
  if(!file){await display(state);return}
  if(!/\.vrm$/i.test(file.name)||!file.size||file.size>64*1048576){await display(state);note('64MB以下のVRMを選んでください',true);lock();return}
  note('端末内でプレビューしています　まだ保存されていません');
  await preview(()=>file.arrayBuffer());
 };
 get('motion').onchange=()=>{stage.motion(settings().motion,previewDirection());lock()};
 palette.onchange=()=>{stage.color(currentColor());lock()};
 const change=async(action,confirm=false)=>{
  const file=action==='upload'?input.files[0]:null;
  const acting={prompt:prompt.value,direction,eyeContact:contact.checked};
  const tail=file?'?'+new URLSearchParams(settings()):'';
  note(file?'VRMを保存しています':'変更を反映しています');
  const s=await request(base+key+'/'+action+tail,{method:'POST',headers:{
   ...(file?{'X-VRM-Acting':encodeURIComponent(JSON.stringify(acting))}:{}),
   'X-CSRF-Token':token,'X-VRM-Revision':String(state.revision),'Content-Type':file?'application/octet-stream':'application/json'
  },body:file||JSON.stringify(action==='save'?{...settings(),...acting}:{confirm})});
  if(file||action==='discard'){
   await display(s);
   if(s.draft&&!previewReady)return;
   if(file){note('下書きに保存しました。公開時と同じ保護プレビューを表示しています。');return}
  }
  else{state=s;showState()}
  note(({publish:'3D表示を公開しました',hide:'3D表示の公開を停止しました',discard:'下書きの変更を取り消しました'})[action]||'下書きを保存しました　公開中の表示は変わりません');
 };
 get('save').onclick=handle(()=>change(input.files.length?'upload':'save'));
 get('hide').onclick=handle(()=>change('hide'));
 get('discard').onclick=handle(async()=>{if(confirm('下書きの変更を取り消して公開時の状態に戻しますか'))await change('discard')});
 get('publish').onclick=handle(async()=>{
  const dlg=get('confirm');get('which').textContent=select.selectedOptions[0].textContent;
  dlg.returnValue='cancel';
  const answer=new Promise(resolve=>dlg.addEventListener('close',()=>resolve(dlg.returnValue),{once:true}));
  dlg.showModal();if(await answer==='yes')await change('publish',true);
 });
 window.addEventListener('beforeunload',e=>{if(unsaved()){e.preventDefault();e.returnValue=''}});
 options();select.value=query.get('post')||'';await choose();
}
function adminEntry(){
 const nav=document.querySelector('.trial,main nav');
 if(nav)nav.append(adminLink());
 const key=keyFromURL();
 if(!keyPattern.test(key))return;
 if(query.has('model')){
  const item=document.querySelector('section[aria-label="モデル紹介"]')||document.querySelector('main h2');
  item?.after(adminLink(key));
 }else if(query.has('edit')){
  const parent=document.querySelector('#workSettings'),role=document.getElementById('workRole');
  if(!parent||!role)return;
  const a=adminLink(key);parent.after(a);
  const refresh=()=>{a.hidden=role.value!=='version'};
  role.addEventListener('change',refresh);
  const editor=document.getElementById('editor');if(editor)new MutationObserver(refresh).observe(editor,{attributes:true,attributeFilter:['hidden']});
  refresh();
 }
}
if(byId('admin'))desk().catch(e=>{byId('message').textContent=e.message});
else if(location.pathname.startsWith('/admin'))adminEntry();
else publicView(keyFromURL()).catch(()=>{ /* A failed viewer must leave the original article usable. */ });
