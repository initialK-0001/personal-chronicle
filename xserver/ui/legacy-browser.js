import {timelineHTML,timelineDate} from '/timeline.js';
import {mountDateFilter} from '/date-filter.js';

const $=s=>document.querySelector(s);
const el=(tag,text,cls='')=>{
 const e=document.createElement(tag);
 if(text!==undefined)e.textContent=text;
 if(cls)e.className=cls;
 return e;
};
let noticeTimer;
function notice(text){
 clearTimeout(noticeTimer);
 $('#memoryNotice').textContent=text;
 noticeTimer=setTimeout(()=>$('#memoryNotice').textContent='',2700);
}

function choose(api,names,posts,action,done){
 const dialog=$('#characterPicker'),options=$('#characterOptions'),search=$('#pickerSearch');
 const save=$('#saveCharacter'),cancel=$('#cancelCharacter'),clear=$('#clearCharacter');
 const single=action==='set',values=new Set(single?posts[0].characters:[]);
 const labels={set:'保存',add:'追加',remove:'外す'};
 $('#pickerHeading').textContent=single?'キャラを設定':posts.length+'件のキャラを'+labels[action];
 $('#pickerHelp').textContent=single?'複数選択できます。公開済みの内容だけが、選んだキャラの記憶の対象になります。':'選んだキャラだけを一括で'+(action==='add'?'追加':'解除')+'します。他のキャラの設定は残ります。';
 const summary=()=>{
  $('#pickedNames').textContent=values.size?[...values].map(k=>names[k]||'登録のないキャラ').join('、'):'選択なし';
  clear.disabled=!values.size;
  save.disabled=!single&&!values.size;
  save.textContent=single&&!values.size&&posts[0].characters.length?'設定を解除':labels[action];
 };
 const filter=()=>{
  const term=search.value.normalize('NFKC').toLowerCase().trim();
  for(const item of options.children)item.hidden=!item.textContent.normalize('NFKC').toLowerCase().includes(term);
  $('#pickerError').textContent=options.querySelector('label:not([hidden])')?'':'該当するキャラがいません';
 };
 search.value='';
 search.oninput=filter;
 options.replaceChildren();
 for(const key of new Set([...values,...Object.keys(names)])){
  const item=el('label',undefined,'option'),check=el('input');
  check.type='checkbox';
  check.checked=values.has(key);
  check.onchange=()=>{if(check.checked)values.add(key);else values.delete(key);summary();};
  item.append(check,document.createTextNode(names[key]||'登録のないキャラ（解除できます）'));
  options.append(item);
 }
 filter();summary();
 clear.onclick=()=>{values.clear();for(const c of options.querySelectorAll('input'))c.checked=false;summary();};
 cancel.onclick=()=>dialog.close();
 let working=false;
 dialog.oncancel=e=>{if(working)e.preventDefault();};
 save.onclick=async()=>{
  if(working)return;
  working=true;
  const inputs=dialog.querySelectorAll('button,input');
  for(const e of inputs)e.disabled=true;
  try{
   const result=await api('/api/admin/legacy-characters',{
    posts:posts.map(({id,version})=>({id,version})),characters:[...values],action
   });
   dialog.close();
   done(result.posts);
   notice('キャラの設定を保存しました');
  }catch(e){$('#pickerError').textContent=e.message;}
  finally{working=false;for(const e of inputs)e.disabled=false;summary();}
 };
 dialog.showModal();
 options.scrollTop=0;
}

function characterGroup(api,post,names,done){
 const group=el('div',undefined,'memory-group');
 if(!post.characters.length)group.append(el('span','キャラ未設定'));
 for(const key of post.characters)group.append(el('span',names[key]||'登録のないキャラ','tag'));
 const button=el('button',post.characters.length?'キャラを変更':'キャラを設定','link-character');
 button.onclick=()=>choose(api,names,[post],'set',done);
 group.append(button);
 return group;
}

export async function mountEditor(api,id){
 const {post,catalogue}=await api('/api/admin/legacy-browse?id='+encodeURIComponent(id));
 const draw=()=>$('#editorCharacters').replaceChildren(el('span','記憶の対象'),characterGroup(api,post,catalogue,([change])=>{
  Object.assign(post,change);draw();
 }));
 draw();
}

export async function mountListing(api){
 const feed=$('#feed'),more=$('#moreLegacy'),status=$('#status'),all=$('#selectAll');
 const previous=el('button','前の50件');
 previous.id='prevLegacy';previous.hidden=true;more.before(previous);
 const query=new URLSearchParams(location.search);
 const filters=['source','character','visibility'];
 let years=[],catalogue={},rows=new Map(),request=0,delay,first=true;
 const dateFilter=mountDateFilter($('#dateFilter'),()=>years.map(y=>y+'-01-01'),()=>load());
 const narrow=matchMedia('(max-width:800px)');
 const panel=$('#filterPanel');
 panel.open=!narrow.matches;
 narrow.addEventListener('change',()=>{panel.open=!narrow.matches;});
 const selected=new Set();
 function selection(){
  const n=selected.size;
  all.disabled=!rows.size;all.checked=!!n&&n===rows.size;all.indeterminate=!!n&&n<rows.size;
  $('#bulkCount').textContent=n?n+'件を選択中':'複数選択でキャラを一括設定';
  $('#bulkActions').hidden=!n;
  for(const [id,row]of rows)row.box.checked=selected.has(id);
 }
 function changed(posts){
  for(const post of posts){
   const row=rows.get(post.id);
   if(!row)continue;
   Object.assign(row.post,post);
   row.bar.querySelector('.memory-group').replaceWith(characterGroup(api,row.post,catalogue,changed));
   selected.delete(post.id);
   const key=query.get('character'),keys=post.characters;
   if(key&&!(key==='linked'?keys.length:key==='none'?!keys.length:keys.includes(key))){
    row.article.remove();rows.delete(post.id);
   }
  }
  selection();
  if(!rows.size||query.has('search'))load(Number(query.get('offset'))||0);
 }
 function card(post){
  const params=new URLSearchParams(location.search);
  params.set('id',post.id);
  const url='/admin/legacy-edit?'+params;
  const t=el('template');
  t.innerHTML=timelineHTML({...post,id:'legacy-'+post.id},url,false);
  const article=t.content.firstElementChild;
  article.id='legacy-'+post.id;
  article.querySelector('.postmeta a[href$="#comments"]')?.remove();
  for(const img of article.querySelectorAll('img'))img.referrerPolicy='no-referrer';
  if(post.visibility!=='public'||post.hasDraft){
   for(const frame of article.querySelectorAll('iframe'))frame.remove();
  }
  const bar=el('div',undefined,'memory-bar'),label=el('label'),box=el('input');
  box.type='checkbox';
  box.onchange=()=>{if(box.checked)selected.add(post.id);else selected.delete(post.id);selection();};
  label.append(box,document.createTextNode('選択'));
  const isPublic=post.visibility==='public';
  bar.append(label,el('span',post.source),el('span',isPublic?'公開':'非公開',isPublic?'':'private'));
  if(post.hasDraft)bar.append(el('span','下書きを表示中','private'));
  if(post.updatedAt&&Date.parse(post.updatedAt)>Date.parse(post.date||0))bar.append(el('span','更新 '+timelineDate(post.updatedAt)));
  const edit=el('a','編集');edit.href=url;bar.append(edit);
  if(isPublic&&/^\/(?![\/\\])/.test(post.path)){
   const link=el('a','公開ページ');link.href=post.path;link.target='_blank';link.rel='noopener noreferrer';bar.append(link);
  }
  bar.append(characterGroup(api,post,catalogue,changed));
  article.append(bar);
  article.onclick=e=>{
   if(e.target.closest('a,button,input,label,.memory-bar,iframe')||window.getSelection()?.toString())return;
   location.assign(url);
  };
  rows.set(post.id,{box,post,article,bar});feed.append(article);
 }
 const updateParam=(key,value)=>value?query.set(key,value):query.delete(key);
 async function load(offset=0,scroll=false){
  clearTimeout(delay);
  const seq=++request;
  const period=new URLSearchParams(location.search);
  for(const key of ['month','year'])updateParam(key,period.get(key));
  updateParam('offset',offset?String(offset):'');
  updateParam('search',$('#legacySearch').value.trim());
  if(!first)for(const key of filters)updateParam(key,$('#'+key).value);
  const next='/admin/legacy-edit'+(query.size?'?'+query:'');
  history.replaceState(null,'',next+(first?location.hash:''));
  for(const button of document.querySelectorAll('[data-view]'))button.setAttribute('aria-pressed',String(button.dataset.view===(query.get('view')||'')));
  status.textContent='読み込み中…';
  $('#legacyEmpty').hidden=more.hidden=previous.hidden=true;
  feed.replaceChildren();rows.clear();selected.clear();selection();
  try{
   const data=await api('/api/admin/legacy-browse?'+query);
   if(request!==seq)return;
   if(offset&&!data.posts.length)return load(0,true);
   catalogue=data.catalogue;
   years=data.years;dateFilter.refresh();
   if(first){
    for(const name of data.sources)$('#source').add(new Option(name,name));
    for(const [key,name]of Object.entries(catalogue))$('#character').add(new Option(name,key));
    for(const key of filters)$('#'+key).value=query.get(key)||'';
   }
   const active=filters.map(k=>$('#'+k)).filter(e=>e.value).map(e=>e.selectedOptions[0].text);
   if(dateFilter.active())active.push(dateFilter.label());
   panel.querySelector('summary').textContent=active.length?'絞り込み　'+active.join(' ／ '):'投稿元・キャラ・公開状態・年月で絞り込む';
   for(const post of data.posts)card(post);
   status.textContent='';
   selection();
   $('#legacyEmpty').hidden=!!rows.size;
   more.hidden=!data.more;previous.hidden=offset<=0;
   more.textContent='次の50件';
   previous.onclick=()=>load(Math.max(0,offset-50),true);
   more.onclick=()=>load(offset+50,true);
   if(first&&location.hash)document.getElementById(location.hash.slice(1))?.scrollIntoView();
   if(scroll)window.scrollTo(0,0);
   first=false;
  }catch(e){if(seq===request)status.textContent=e.message;}
 }
 for(const key of filters)$('#'+key).onchange=e=>{updateParam(key,e.target.value);load();};
 for(const button of document.querySelectorAll('[data-view]'))button.onclick=()=>{updateParam('view',button.dataset.view);load();};
 $('#legacySearch').value=query.get('search')||'';
 $('#legacySearch').oninput=e=>{clearTimeout(delay);if(!e.isComposing)delay=setTimeout(()=>load(),450);};
 $('#searchForm').onsubmit=e=>{e.preventDefault();load();};
 all.onchange=()=>{selected.clear();if(all.checked)for(const id of rows.keys())selected.add(id);selection();};
 $('#bulkCancel').onclick=()=>{selected.clear();selection();};
 const bulk=action=>choose(api,catalogue,[...selected].map(id=>rows.get(id).post),action,changed);
 $('#bulkAdd').onclick=()=>bulk('add');
 $('#bulkRemove').onclick=()=>bulk('remove');
 $('#searchForm').hidden=$('#legacyListing').hidden=false;
 await load(Math.max(0,Number(query.get('offset'))||0));
}
