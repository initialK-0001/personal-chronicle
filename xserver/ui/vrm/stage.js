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
  expressions:()=>instance?.expressions??[],face:data=>instance?.setFace?.(data),
  direction:d=>instance?.setDirection(d),seek:(time,animateFace=false)=>instance?.seek(time,animateFace)};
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
function portraitPanel(stage,onEdit){
 const panel=document.createElement('div');
 panel.innerHTML=`<section class="vs-face" aria-label="表情の動き">
  <div class="vs-face-body">
   <div class="vs-chips"><button type="button" data-play-face>顔の動きを見る</button><button type="button" data-zoom>顔を拡大</button><button type="button" id="vs-glance-pause" data-glance-pause>横目で一時停止</button></div>
   <div class="vs-face-mix"><label for="vs-glance">視線の横振れ幅</label><input type="range" id="vs-glance" min="0" max="100" step="1" value="40" aria-describedby="vs-glance-hint"><output for="vs-glance">40%</output></div>
   <p id="vs-glance-hint"><strong id="vs-glance-note"></strong>0％で横にそらさず、100％で従来の幅です。カメラ追従はオンのとき200％のままです。</p>
   <div class="vs-face-mix" data-natural hidden><label for="vs-natural">眉と口元の動き</label><input type="range" id="vs-natural" min="0" max="100" value="0"><output for="vs-natural">0%</output></div>
   <div data-expressions><div class="vs-face-mix"><label for="vs-mix">自動表情の強さ</label><input type="range" id="vs-mix" min="0" max="100" value="100"><output for="vs-mix">100%</output></div>
   <p><strong data-paused></strong>紹介中はときどき口を開きます。「顔を拡大」で口の開き具合を止めて確認できます。</p></div>
  </div>
 </section>
 <details class="vs-face">
  <summary>表情を調整 <small></small></summary>
  <div class="vs-face-body">
   <div class="vs-chips" data-tools>
    <button type="button" data-preset>いつもの表情</button>
    <button type="button" data-auto>自動に戻す</button>
   </div>
   <p data-hint></p>
   <p>手動調整を始めると自動表情は0％になります。目を閉じる笑顔は0％か100％で指定できます。</p>
   <div class="vs-face-filter"><select aria-label="表情の分類"></select><input type="search" aria-label="表情を検索" placeholder="眉・目・口や表情名で検索"></div>
   <div class="vs-face-list" aria-label="表情の強さ"></div>
   <div class="vs-chips"><button type="button" data-restore>保存時に戻す</button><button type="button" data-zero>すべて0％</button></div>
  </div>
 </details>`;
 byId('motion').closest('label').after(panel);
 const find=selector=>panel.querySelector(selector),box=find('details');
 const info=find('small'),list=find('.vs-face-list'),mix=find('#vs-mix'),output=find('output[for="vs-mix"]');
 const natural=find('#vs-natural'),naturalValue=find('output[for="vs-natural"]');
 const glance=find('#vs-glance'),glanceValue=find('output[for="vs-glance"]');
 let customMotion=null,center=[],canMove=false;
 const defaultMotion=()=>canMove&&weights.get(center[0])===100&&weights.has(center[1])?45:0;
 const filter=find('select'),search=find('[type=search]'),preset=find('[data-preset]');
 const defaults=[['neutral',100],['BRW_Joy',30],['EYE_Fun',35],['MTH_Fun',30]];
 const labels={neutral:'通常',happy:'笑顔',angry:'怒り',sad:'悲しみ',relaxed:'穏やか',surprised:'驚き',
  aa:'口・あ',ih:'口・い',ou:'口・う',ee:'口・え',oh:'口・お',
  BRW_Joy:'眉・喜び',EYE_Fun:'目・楽しげ',MTH_Fun:'口・楽しげ'};
 const short=name=>name.replace(/^Fcl_/i,'');
 const canon=name=>short(name).toLowerCase();
 const group=name=>/brw|brow/i.test(name)?'眉':/eye|pupil|lid|gaze/i.test(name)?'目':
  /mth|mouth|lip|tongue|jaw|cheek|^(aa|ih|ou|ee|oh)$/i.test(name)?'口':
  /^(ALL_|neutral|happy|relaxed|sad|angry|surprised)/i.test(name)?'顔全体':'その他';
 const groups=['よく使う','調整済み','顔全体','眉','目','口','その他','すべて'];
 for(const group of groups)filter.add(new Option(group,group));
 let fields=[],original=[],usual=[],weights=new Map();
 const values=()=>{
  const values=[Number(mix.value),...[...weights].sort((a,b)=>a[0]-b[0]).flat()];
  if(glance.value!==glance.defaultValue)values.push(65534,Number(glance.value));
  if(customMotion!==null)values.push(65535,customMotion);
  return values.length===1&&values[0]===100?[]:values;
 };
 const load=(data,keepGlance=false)=>{
  if(!keepGlance)glance.value=glance.defaultValue;
  mix.value=String(data[0]??100);weights.clear();
  customMotion=null;
  for(let i=1;i<data.length;i+=2){
   if(data[i]===65534)glance.value=String(data[i+1]);
   else if(data[i]===65535)customMotion=data[i+1];else weights.set(data[i],data[i+1]);
  }
 };
 function update(emit=true){
  const data=values();
  natural.value=String(customMotion??defaultMotion());
  glanceValue.textContent=glance.value+'%';
  naturalValue.textContent=natural.value+'%';
  output.textContent=mix.value+'%';
  const off=[];
  if(canMove&&natural.value==='0')off.push('眉と口元の動き');
  if(mix.value==='0')off.push('自動表情');
  find('[data-paused]').textContent=off.length?off.join('・')+'は0％です。':'';
  for(const input of [glance,natural,mix])input.setAttribute('aria-valuetext',input.value+'％');
  info.textContent=!fields.length?'調整できる表情がありません':data.length?(weights.size?'手動 '+weights.size+'項目':'自動 '+mix.value+'％'):'自動';
  find('[data-auto]').disabled=!weights.size&&customMotion===null&&mix.value==='100';
  find('[data-restore]').disabled=JSON.stringify(data)===JSON.stringify(original);
  if(emit){stage.face(data);onEdit()}
 }
 function setWeight(item,n){
  if(!weights.size&&mix.value==='100')mix.value='0';
  if(n===0)weights.delete(item.id);else weights.set(item.id,n);
  update();
 }
 function row(item){
  const div=document.createElement('div');
  div.className='vs-face-row';
  div.innerHTML=`<label><b></b><small></small></label><input type="range"><div><input type="number" step="1" inputmode="numeric"><span>%</span></div><button type="button">戻す</button>`;
  const label=div.querySelector('label'),[bar,number]=div.querySelectorAll('input'),reset=div.querySelector('button');
  const title=item.label||item.key;
  label.querySelector('b').textContent=title;
  label.querySelector('small').textContent=item.label?item.key:item.group;
  bar.id='vs-exp-'+item.id;label.htmlFor=bar.id;
  number.setAttribute('aria-label',title+'の数値（％）');
  reset.setAttribute('aria-label',title+'を0％に戻す');
  for(const input of [bar,number]){
   input.min=item.binary?'0':'-100';input.max=item.binary?'100':'200';
   input.step=item.binary?'100':'1';
   input.value=String(weights.get(item.id)??0);
  }
  function mark(){
   reset.disabled=Number(bar.value)===0;
   div.classList.toggle('is-set',!reset.disabled);
   bar.setAttribute('aria-valuetext',bar.value+'％');
  }
  function change(n,typing=false){
   bar.value=String(n);
   if(!typing)number.value=bar.value;
   setWeight(item,Number(bar.value));mark();
  }
  bar.oninput=()=>change(bar.value);
  number.oninput=()=>{if(number.value!=='')change(number.value,true)};
  number.onchange=()=>{number.value=bar.value};
  number.onblur=()=>{number.value=bar.value};
  reset.onclick=()=>change(0);
  mark();return div;
 }
 function draw(){
  const q=search.value.trim().toLowerCase(),kind=filter.value;
  const show=fields.filter(x=>q?[x.name,x.label,x.group].join(' ').toLowerCase().includes(q):
   kind==='よく使う'?x.common:kind==='調整済み'?weights.has(x.id):kind==='すべて'||x.group===kind);
  list.replaceChildren(...show.map(row));
  if(!show.length)list.textContent=q?'一致する表情がありません。':kind==='調整済み'?'まだ調整した項目はありません。':'該当する表情がありません。';
  list.scrollTop=0;
 }
 function showCommon(data,keepGlance=true){
  load(data,keepGlance);filter.value='よく使う';search.value='';draw();update();
 }
 filter.onchange=()=>{search.value='';draw()};
 search.oninput=draw;
 glance.oninput=()=>update();
 find('[data-glance-pause]').onclick=()=>stage.seek(11.26);
 mix.oninput=()=>update();
 natural.oninput=()=>{
  const n=Number(natural.value);
  customMotion=n===defaultMotion()?null:n;update();
 };
 find('[data-play-face]').onclick=()=>stage.seek(0,true);
 find('[data-zoom]').onclick=()=>stage.seek(13.7);
 find('[data-auto]').onclick=()=>showCommon([]);
 find('[data-zero]').onclick=()=>showCommon([0]);
 find('[data-restore]').onclick=()=>showCommon(original,false);
 preset.onclick=()=>showCommon(usual);
 box.ontoggle=()=>{
  document.body.classList.toggle('vs-face-open',box.open&&!panel.hidden);
  if(box.open&&!panel.hidden){
   if(matchMedia('(max-width:740px)').matches)find('summary').scrollIntoView({block:'start'});
  }
 };
 function reset(data=[]){
  original=data;load(data);fields=[];panel.hidden=true;box.open=false;
  document.body.classList.remove('vs-face-open');
  list.replaceChildren();
 }
 function attach(items){
  const preferred=[...new Set([...defaults.map(([key])=>key),...Object.keys(labels)])];
  fields=items.map(item=>{
   const key=short(item.name),i=preferred.findIndex(n=>n.toLowerCase()===canon(key));
   return {...item,key,group:group(key),label:labels[preferred[i]],common:i>=0,rank:i<0?999:i};
  }).sort((a,b)=>a.rank-b.rank);
  if(fields.length&&!fields.some(x=>x.common))fields.slice(0,6).forEach(x=>x.common=true);
  const chosen=defaults.map(([k,v])=>[fields.find(x=>canon(x.name)===k.toLowerCase())?.id,v]);
  center=[chosen[0][0],chosen[3][0]];
  canMove=['brw_joy','mth_fun'].every(k=>fields.some(f=>canon(f.name)===k&&!f.binary));
  find('[data-natural]').hidden=!canMove;
  const supported=chosen.every(([id])=>id!==undefined);
  usual=[0,...chosen.sort((a,b)=>a[0]-b[0]).flat()];
  preset.hidden=!supported;
  find('[data-hint]').textContent=supported?'いつもの表情　通常100％・眉の喜び30％・楽しげな目35％・口30％':'このモデルで使える表情を表示しています。';
  find('[data-expressions]').hidden=box.querySelector('.vs-face-body').hidden=!fields.length;
  panel.hidden=false;search.value='';filter.value='よく使う';update(false);draw();
 }
 reset();
 return {reset,attach,values,saved:data=>{original=data;update(false)}};
}

async function desk(){
 const get=byId,field=get('fields'),select=get('item'),input=get('file'),search=get('search'),notice=get('message');
 const stage=buildStage('プレビュー');
 let demo=false,state=null,key='',token='',busy=false,previewReady=false,seq=0;
 const note=(text,error=false)=>{notice.dataset.error=String(error);notice.textContent=text};
 const {examples,interpret,describe}=await import('/vrm/direction.js');
 const contact=get('contact');
 const faces=portraitPanel(stage,()=>lock());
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
  JSON.stringify(state.draft.face??[])!==JSON.stringify(faces.values())||
  !!state.draft.eyeContact!==contact.checked||(state.draft.prompt??'')!==prompt.value||Object.entries(settings()).some(([k,v])=>state.draft[k]!==v))));
 function feedback(){
  get('contact-help').textContent=contact.checked?
   'オン　カメラを追いながら（200％）、ときどき視線を外します。「正面」と指定すると視線を外しません。':
   'オフ　カメラを追わず、しぐさに合わせて視線を動かします。';
  const fixed=direction.amount==='still'||!!direction.gaze;
  get('glance-note').textContent=fixed?'現在はプロンプトの静止・視線指定が優先されます。':'';
  get('glance').disabled=fixed;
  get('glance-pause').disabled=fixed;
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
  faces.reset();stage.stop();get('preview').innerHTML='<div class="vs-placeholder">ここに3Dプレビューが表示されます</div>';
  previewReady=false;
 }
 async function preview(source,face=[]){
  faces.reset(face);
  const own=++seq;
  previewReady=false;lock();get('preview').replaceChildren(stage.root);
  const ready=await stage.start(source,{...settings(),face,direction:previewDirection()});
  if(own!==seq)return;
  previewReady=ready;
  if(ready){faces.attach(stage.expressions());stage.color(settings().color);stage.motion(settings().motion,previewDirection())}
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
   await preview(protectedView(base+key+'/preview?v='+s.revision,token),s.draft.face??[]);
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
  const face=faces.values();
  if(face.length>1025)throw Error('同時に調整できる表情は512項目です');
  const acting={prompt:prompt.value,direction,eyeContact:contact.checked};
  const tail=file?'?'+new URLSearchParams(settings()):'';
  note(file?'VRMを保存しています':'変更を反映しています');
  const s=await request(base+key+'/'+action+tail,{method:'POST',headers:{
   ...(file?{'X-VRM-Acting':encodeURIComponent(JSON.stringify(acting)),'X-VRM-Face':JSON.stringify(face)}:{}),
   'X-CSRF-Token':token,'X-VRM-Revision':String(state.revision),'Content-Type':file?'application/octet-stream':'application/json'
  },body:file||JSON.stringify(action==='save'?{...settings(),...acting,face}:{confirm})});
  if(file||action==='discard'){
   await display(s);
   if(s.draft&&!previewReady)return;
   if(file){note('下書きに保存しました。公開時と同じ保護プレビューを表示しています。');return}
  }
  else{state=s;showState();if(action==='save'){
   if(JSON.stringify(s.draft?.face??[])!==JSON.stringify(face))throw Error('表情を保存できませんでした。再読み込みしてからお試しください。');
   faces.saved(face);
  }}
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
