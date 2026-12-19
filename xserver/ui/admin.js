import {mountExhibitionEditor} from '/admin/exhibition-editor.js';
import {mountDateFilter} from '/date-filter.js';
let csrf='';const session=await fetch('/api/session',{cache:'no-store'}).then(r=>r.json());if(!session.authenticated)location.href='/login';csrf=session.csrf;
const samples=[];
import {nichijoHTML,setNichijoCast,timelineHTML,collectionEligible} from './timeline.js';
'use strict';
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const id=()=>crypto.randomUUID();
const textBlock=text=>({id:id(),type:'paragraph',text});
const imgBlock=(src,alt)=>({id:id(),type:'image',src,alt});

let state={draft:null,posts:[]},etag=null,ready=false,conflict=false,saveTimer,editVersion=0,editing=null,view='all',search='',tag='',activeIndex=0,arranging=false,dirty=false,uploading=false,queued=Promise.resolve();
const message=t=>{$('#toast').textContent=t;$('#toast').hidden=false;clearTimeout(message.timer);message.timer=setTimeout(()=>$('#toast').hidden=true,5000);};
const prose=p=>p.blocks.filter(b=>b.type==='paragraph'||b.type==='quote').map(b=>b.text).join('\n');
const dateLabel=p=>p.date?esc(new Date(p.date).toLocaleDateString('ja-JP',{timeZone:'Asia/Tokyo'})):'';
const allPosts=()=>[...(view==='trash'?(state.trash||[]):state.posts),...samples.filter(p=>!state.posts.some(saved=>saved.id===p.id))];
let sessionRefresh=null;
async function refreshAdminSession(){
 if(!sessionRefresh)sessionRefresh=(async()=>{const r=await fetch('/api/session',{cache:'no-store'});if(!r.ok)throw Error('認証情報を更新できません もう一度お試しください');const current=await r.json();if(!current.authenticated)throw Error('ログインの有効期限が切れています 別のタブでログインしてからもう一度操作してください');csrf=current.csrf;})().finally(()=>{sessionRefresh=null;});
 return sessionRefresh;
}
async function requestAPI(path,options={},retried=false){
 const r=await fetch(path,{...options,cache:'no-store',headers:{'X-CSRF-Token':csrf,...(options.headers||{})}});
 let data;try{data=await r.json();}catch{throw Error('サーバーに接続できません');}
 // This 403 is returned before mutation dispatch. Retry only once after refreshing the token.
 if(r.status===403&&data.error==='画面の認証情報が古くなっています 再読み込みしてください'&&!retried){await refreshAdminSession();return requestAPI(path,options,true);}
 if(!r.ok){if(r.status===409)conflict=true;if(r.status===401)throw Error('ログインの有効期限が切れています 別のタブでログインしてからもう一度操作してください');throw Error(data.error||'保存できません');}
 return data;
}
function persist(action='draft',post=editing,postId,reviewedRevision){
 clearTimeout(saveTimer);if(!ready||conflict)return Promise.reject(Error(conflict?'別の端末で変更されています 入力を書き出してから読み直してください':'保存先に接続できません'));
 dirty=true;$('#saveState').textContent='保存中';const snapshot=post?structuredClone(post):null,version=editVersion;
 const job=queued.catch(()=>{}).then(async()=>{if(conflict)throw Error('別の端末で変更されています 入力を書き出してから読み直してください');const result=await requestAPI('/api/state',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,post:snapshot,id:postId,etag:reviewedRevision===undefined?etag:{[postId]:reviewedRevision}})});etag=result.etag;state=result.state;if(action==='draft'&&editing?.id===snapshot?.id){editing.date=state.draft.date;editing.updatedAt=state.draft.updatedAt;}return result;});queued=job;
 job.then(()=>{if(queued===job&&version===editVersion){dirty=false;$('#saveState').textContent='サーバーに保存済み';$('#connection').textContent='';}}).catch(e=>{$('#saveState').textContent='未保存';$('#connection').textContent=e.message;message(e.message);});return job;
}
function collect(){if(!editing)return;editing.title=$('#title').value;editing.work=$('#workRole').value?{role:$('#workRole').value,parent:$('#workRole').value==='work'?null:$('#workParent').value}:null;editing.tags=$('#tags').value.split(/[\s,、]+/).map(s=>s.trim()).filter(Boolean);dirty=true;editVersion++;$('#saveState').textContent='保存待ち';clearTimeout(saveTimer);if(editing.work&&editing.work.role!=='work'&&!editing.work.parent){$('#saveState').textContent='作品を選択してください';return;}saveTimer=setTimeout(()=>persist().catch(()=>{}),700);}
const dateFilter=mountDateFilter($('#dateFilter'),()=>allPosts().map(p=>p.date),()=>render());
function filtered(){const pool=new URLSearchParams(location.search).has('works')?allPosts().filter(collectionEligible):allPosts();return pool.filter(p=>dateFilter.matches(p.date)&&(view!=='works'||['work','version'].includes(p.work?.role))&&(view!=='drafts'||!p.date)&&(view!=='images'||p.blocks.some(b=>b.type==='image'))&&(view!=='articles'||(prose(p).trim()&&!p.blocks.some(b=>b.type==='image')))&&(!tag||p.tags.includes(tag))&&(!search||[p.title,prose(p),...p.tags].join(' ').toLowerCase().includes(search.toLowerCase()))).sort((a,b)=>(b.date||'').localeCompare(a.date||''));}
function render(){dateFilter.refresh();const posts=filtered();$('#feed').className='feed timeline';$('#empty').hidden=!!posts.length;$('#pageTitle').textContent=view==='trash'?'ゴミ箱':view==='works'?'ギャラリー':view==='drafts'?'下書き':search?'検索結果':tag||'タイムライン';$('#activeFilters').innerHTML=[search?`<span>検索 ${esc(search)}</span>`:'',tag?`<span>${esc(tag)}</span>`:'',dateFilter.active()?`<span>${esc(dateFilter.label())}</span>`:'',(tag||search||dateFilter.active())?'<button id="resetSearch">条件を解除</button>':''].join('');$('#resetSearch')?.addEventListener('click',clearFilters);
$('#feed').innerHTML=posts.map(p=>timelineHTML(p,postURL(p),true)+(p.visibility!=='trash'&&p.work?.role==='work'?`<p><button data-version="${esc(p.id)}">バージョンを追加</button></p>`:'')).join('');
 $$('#feed [data-destination]').forEach(el=>el.onclick=e=>{if(!e.target.closest('a,button,.nichijo-face')&&!window.getSelection()?.toString())location.href=el.dataset.destination;});
 $$('#feed [data-version]').forEach(el=>el.onclick=()=>openEditor(null,{role:'version',parent:el.dataset.version}));
 $$('#feed [data-trash]').forEach(el=>el.onclick=()=>trashPost(el.dataset.trash));
 $$('#feed [data-restore]').forEach(el=>el.onclick=()=>restorePost(el.dataset.restore));
 $$('#feed [data-unpublish]').forEach(el=>el.onclick=()=>unpublish(el.dataset.unpublish));
 const postsById=new Map(posts.map(p=>[p.id,p]));
 $$('#feed [data-edit]').forEach(el=>attachPostActions(el,postsById.get(el.dataset.edit)));
 renderPage();
const themes=['すべて',...new Set(allPosts().flatMap(p=>p.tags))];$('#themes').innerHTML=themes.map(t=>`<button data-tag="${esc(t)}" class="${(t==='すべて'&&!tag)||tag===t?'active':''}">${esc(t)}</button>`).join('');$$('#themes button').forEach(b=>b.onclick=()=>{tag=b.dataset.tag==='すべて'?'':b.dataset.tag;applyBrowseFilters();});}
function applyBrowseFilters(){const q=new URLSearchParams();if(view!=='all')q.set('view',view);if(search)q.set('search',search);if(tag)q.set('theme',tag);if(new URLSearchParams(location.search).has('works'))q.set('works','1');const url=dateFilter.withPeriod(basePage+(q.size?'?'+q:''));if(new URLSearchParams(location.search).has('post')||new URLSearchParams(location.search).has('edit')){location.href=url;return;}history.replaceState(null,'',url);render();}
function clearFilters(){dateFilter.clear();if(location.search){location.href=basePage;return;}search='';tag='';view='all';$('#search').value='';$$('[data-view]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.view==='all')));render();}
function renderContent(p){return `${p.sample?'<p class="hint">表示確認用の記事</p>':''}<div class="rendered"><div class="hint">${dateLabel(p)}${p.updatedAt&&p.updatedAt!==p.date?'　更新 '+esc(new Date(p.updatedAt).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'})):''} ${p.tags.map(esc).join(' / ')}</div>${p.title?`<h1>${esc(p.title)}</h1>`:''}${nichijoHTML(p,Infinity,true)??p.blocks.map(b=>b.type==='image'?`<figure><img src="${esc(b.src)}" alt="${esc(b.alt||'投稿画像')}">${b.alt?`<figcaption>${esc(b.alt)}</figcaption>`:''}</figure>`:b.type==='heading'?`<h2>${esc(b.text)}</h2>`:b.type==='quote'?`<blockquote>${esc(b.text)}</blockquote>`:b.type==='link'?`<p>${/^https?:\/\//i.test(b.url)?`<a href="${esc(b.url)}" target="_blank" rel="noopener noreferrer">${esc(b.text||b.url)}</a>`:'リンク先を確認してください'}</p>`:`<p>${esc(b.text)}</p>`).join('')}</div>`;}
let exhibitionPreview;
function openDetail(p){$('#detailLabel').textContent='プレビュー';$('#detailContent').innerHTML=renderContent(p);if(exhibitionPreview && Array.isArray(p.exhibition))$('#detailContent').append(exhibitionPreview());$('#detailActions').innerHTML='';$('#detail').showModal();}
function resize(el){el.style.height='0';el.style.height=Math.max(46,el.scrollHeight)+'px';}
function focusPiece(i){activeIndex=i;const b=editing.blocks[i];$('#format').value=['paragraph','heading','quote'].includes(b?.type)?b.type:'paragraph';}
function ensureTrailing(){if(!editing.blocks.length||editing.blocks.at(-1).type!=='paragraph')editing.blocks.push(textBlock(''));}
function drawWriting(){ensureTrailing();$('#writing').classList.toggle('arranging',arranging);$('#writing').innerHTML=editing.blocks.map((b,i)=>`<div class="piece ${esc(b.type)}" data-index="${i}"><div class="piececontrols"><button data-move="-1" ${i===0?'disabled':''} aria-label="上へ移動">上へ</button><button data-move="1" ${i===editing.blocks.length-1?'disabled':''} aria-label="下へ移動">下へ</button><button data-remove>削除</button></div>${b.type==='image'?`<figure><img src="${esc(b.src)}" alt="${esc(b.alt||'投稿画像')}"><input data-field="alt" value="${esc(b.alt)}" placeholder="画像の説明 任意" aria-label="画像の説明"></figure>`:b.type==='link'?`<input data-field="text" value="${esc(b.text)}" aria-label="リンクの表示名"><input class="url" data-field="url" value="${esc(b.url)}" aria-label="リンク先URL">`:`<textarea data-field="text" aria-label="${b.type==='heading'?'見出し':b.type==='quote'?'引用':'本文'}" placeholder="${i===0?'本文を入力 または画像を追加':'本文を入力'}" rows="1">${esc(b.text)}</textarea>`}</div>`).join('');
$$('#writing .piece').forEach(el=>{const i=Number(el.dataset.index);el.querySelectorAll('[data-field]').forEach(input=>{input.onfocus=()=>focusPiece(i);input.oninput=()=>{editing.blocks[i][input.dataset.field]=input.value;if(input.tagName==='TEXTAREA')resize(input);collect();};if(input.tagName==='TEXTAREA'){resize(input);input.onpaste=e=>{const imgs=[...e.clipboardData.files].filter(f=>f.type.startsWith('image/'));if(imgs.length){e.preventDefault();addFiles(imgs,captureInsertion());}};}});el.querySelectorAll('[data-move]').forEach(btn=>btn.onclick=()=>{const n=i+Number(btn.dataset.move);[editing.blocks[i],editing.blocks[n]]=[editing.blocks[n],editing.blocks[i]];activeIndex=n;drawWriting();collect();});el.querySelector('[data-remove]').onclick=()=>{const removed=editing.blocks.splice(i,1)[0];drawWriting();collect();message('削除しました');const undo=document.createElement('button');undo.textContent='元に戻す';const editorId=editing.id;undo.onclick=()=>{if(editing?.id===editorId&&!$('#editor').hidden){editing.blocks.splice(i,0,removed);drawWriting();collect();}$('#toast').hidden=true;};$('#toast').append(undo);clearTimeout(message.timer);message.timer=setTimeout(()=>$('#toast').hidden=true,15000);};});
 showParagraphTools();
}
async function openEditor(p,initialWork=null){if(openEditor.busy)return;openEditor.busy=true;$('#newButton').disabled=true;try{if(!p){try{const r=await requestAPI('/api/admin/posts',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({title:'',tags:[],blocks:[textBlock('')],work:initialWork})});const fresh=await requestAPI('/api/state');state=fresh.state;etag=fresh.etag;p=state.posts.find(x=>x.id===String(r.post.id));}catch(e){message(e.message);return;}}if(new URLSearchParams(location.search).get('edit')!==p.id){location.assign('/admin?edit='+encodeURIComponent(p.id));return;}editing=structuredClone(p);exhibitionPreview=mountExhibitionEditor(editing,collect,requestAPI);$('#historyLink').href='/admin/history?post='+encodeURIComponent(p.id);$('#workRole').value=editing.work?.role||'';drawWorkParents(editing.work?.parent);$('#workSettings').open=!!editing.work;$('#title').value=editing.title;$('#tags').value=editing.tags.join(' ');arranging=false;activeIndex=0;$('#arrange').setAttribute('aria-pressed','false');$('#editorTitle').textContent=state.posts.some(x=>x.id===editing.id)?'投稿を編集':'投稿';$('#publishButton').textContent=state.posts.some(x=>x.id===editing.id&&x.visibility==='public')?'公開内容を更新':'公開';document.body.classList.add('editing-page');$('#editor').hidden=false;document.title='投稿を編集 | Brand-new TOKYO';drawWriting();$('#saveState').textContent=state.draft?.id===editing.id?'サーバーに保存済み':'下書き';$('#writing textarea')?.focus();}finally{openEditor.busy=false;$('#newButton').disabled=false;}}
function drawWorkParents(selected){const role=$('#workRole').value;$('#workParentLabel').hidden=!['version','related'].includes(role);const candidates=state.posts.filter(p=>p.id!==editing?.id&&!(p.tags||[]).includes('ポーズ')&&(p.work?.role==='work'||role==='related'&&p.work?.role==='version'));$('#workParent').innerHTML='<option value="">選択してください</option>'+candidates.map(p=>`<option value="${esc(p.id)}">${esc(p.title||'無題の作品紹介')}</option>`).join('');if(selected&&!candidates.some(p=>p.id===selected))$('#workParent').innerHTML+=`<option value="${esc(selected)}">関連先を確認してください</option>`;$('#workParent').value=selected||'';}
$('#workRole').onchange=()=>{drawWorkParents(editing.work?.parent);collect();};$('#workParent').onchange=collect;
// 本文の追加では編集中の文章を分割しない。画像や会話情報も元のブロックに残す。
function addParagraph(index){
 if(!editing||uploading)return;
 if(editing.blocks.length>=300){message('本文などのブロックは1記事に300件までです。');return;}
 editing.blocks.splice(index,0,textBlock(''));
 activeIndex=index;
 drawWriting();
 collect();
 const field=$('#writing .piece[data-index="'+index+'"] textarea');
 field?.focus({preventScroll:true});
 field?.scrollIntoView({block:'center'});
}
const paragraphWhere=document.createElement('select');
paragraphWhere.id='paragraphWhere';
paragraphWhere.setAttribute('aria-label','本文の追加位置');
for(const [value,label] of [['after','選択中の後に'],['before','選択中の前に'],['first','記事の先頭に'],['last','記事の末尾に']])
 paragraphWhere.add(new Option(label,value));
const addText=document.createElement('button');
addText.id='addText';addText.type='button';addText.textContent='本文を追加';
addText.onclick=()=>{
 if(!editing||uploading)return;
 const where=paragraphWhere.value;
 paragraphWhere.value='after';
 addParagraph(where==='first'?0:where==='last'?editing.blocks.length:activeIndex+Number(where==='after'));
};
$('#addImage').before(paragraphWhere,addText);
$('#addImage').parentElement.style.flexWrap='wrap';
function showParagraphTools(){
 if(!$('#nichijoHint')&&(editing.tags?.includes('自動日常系')||editing.blocks.some(b=>b.nichijo))){
  const help=document.createElement('details');
  help.id='nichijoHint';help.className='hint';
  help.innerHTML='<summary>吹き出しの書き方</summary><p>本文欄を発言ごとに分け、1行目に「加恋」などの名前だけを、2行目からセリフを入力します。前書きや伝言の原文は別の欄に書けます。</p><p>会話の印が消えた場合は、タグ「自動日常系」を付け、1行目を「【発言】加恋」のようにしてください。「プレビュー」で確認できます。</p>';
  $('#writing').before(help);
 }
 for(const piece of $$('#writing .piece')){
  const index=Number(piece.dataset.index),controls=piece.querySelector('.piececontrols');
  controls.style.flexWrap='wrap';
  const actions=[['前に本文',index],['後に本文',index+1]].map(([label,at])=>{
   const btn=document.createElement('button');
   btn.type='button';btn.textContent=label;
   btn.setAttribute('aria-label',(index+1)+'番目のブロックの'+label+'を追加');
   btn.onclick=()=>addParagraph(at);
   return btn;
  });
  controls.prepend(...actions);
  const image=piece.querySelector('img');
  if(image)image.onclick=()=>piece.querySelector('input')?.focus();
 }
}
function captureInsertion(){const i=Math.min(activeIndex,editing.blocks.length-1);const field=$(`#writing .piece[data-index="${i}"] textarea`);return {index:i,caret:field?field.selectionStart:null};}
function insert(items,position){const i=position.index;const current=editing.blocks[i];if(current&&['paragraph','heading','quote'].includes(current.type)&&position.caret!==null){const before=current.text.slice(0,position.caret),after=current.text.slice(position.caret);editing.blocks.splice(i,1,{...current,text:before},...items,textBlock(after));activeIndex=i+items.length+1;}else{editing.blocks.splice(i+1,0,...items,textBlock(''));activeIndex=i+items.length+1;}drawWriting();collect();$(`#writing .piece[data-index="${activeIndex}"] textarea`)?.focus();}
let filePosition=null,linkPosition=null;
function setUploading(value){uploading=value;$('#uploadState').textContent=value?'画像を読み込み中':'下書き保存では公開内容は変わりません';['#closeEditor','#publishButton','#previewButton','#paragraphWhere','#addText','#addImage','#format','#addLink','#arrange'].forEach(s=>$(s).disabled=value);$('#writing').inert=value;}
async function addFiles(files,position){if(uploading)return;setUploading(true);const items=[];try{for(const f of files){if(!['image/jpeg','image/png','image/webp'].includes(f.type)){message('JPEG PNG WebPの画像を選択してください');continue;}if(f.size>30*1024*1024){message('画像は1枚30MBまでです');continue;}try{const result=await requestAPI('/api/upload',{method:'POST',body:f,headers:{'Content-Type':f.type}});items.push({...imgBlock(result.src,''),bytes:result.bytes});}catch(e){message(e.message||'画像を読み取れません');}}if(items.length)insert(items,position||captureInsertion());}finally{setUploading(false);$('#file').value='';}}

const basePage='/admin';
if(new URLSearchParams(location.search).has('collections'))location.replace('/admin?view=works');
const postURL=p=>basePage+'?'+(p.visibility==='trash'?'view=trash&':'')+'post='+encodeURIComponent(p.id);
function editPost(p){if(!p||p.sample)return;location.assign('/admin?edit='+encodeURIComponent(p.id));}
// 編集画面を開かず、談話室から届いた非公開の会話を全文で確認する。
function isRoomDraft(p){
 return !!p && !p.sample && p.visibility==='private' && p.blocks.some(b=>
  b.type==='paragraph' && (b.nichijo?.v===1 || /^nichijo-[a-f0-9-]{7,48}-(?:1-[1-9]\d{0,5}|[1-9]\d{0,2})$/.test(b.id)));
}
function attachPostActions(edit,p){
 edit.onclick=()=>editPost(p);
 if(!isRoomDraft(p))return;
 const button=document.createElement('button');
 button.type='button';
 button.className='primary';
 button.dataset.releaseRoom=p.id;
 button.textContent=p.date?'再公開する':'公開する';
 button.setAttribute('aria-haspopup','dialog');
 button.onclick=()=>reviewRoomDraft(p);
 edit.before(button);
}
function reviewRoomDraft(p){
 const dialog=$('#detail'), revision=etag?.[p.id];
 if(!ready||editing||dirty||uploading||openEditor.busy||dialog.open||!isRoomDraft(p)||!Number.isInteger(revision))return;
 dialog.classList.add('room-release');
 dialog.setAttribute('aria-labelledby','detailLabel');
 openDetail(p);
 $('#detailLabel').textContent='公開内容の確認';
 $('#detailContent').scrollTop=0;
 const actions=$('#detailActions'),close=$('#closeDetail');
 const note=document.createElement('span'),cancel=document.createElement('button'),confirm=document.createElement('button');
 note.setAttribute('role','status');
 note.textContent=$('#detailContent .nichijo-notice')?'内緒話も含め、全文が公開されます。':'この内容が一般公開されます。';
 cancel.type=confirm.type='button';
 cancel.textContent='キャンセル';
 cancel.onclick=()=>dialog.close();
 confirm.className='primary';
 confirm.textContent=p.date?'再公開を確定':'公開を確定';
 actions.replaceChildren(note,cancel,confirm);
 let sending=false;
 const onCancel=e=>{if(sending)e.preventDefault();};
 dialog.addEventListener('cancel',onCancel);
 dialog.addEventListener('close',()=>{
  dialog.removeEventListener('cancel',onCancel);
  dialog.classList.remove('room-release');
  actions.replaceChildren();
 },{once:true});
 function retry(text){
  note.textContent=text;
  note.className='release-error';
  confirm.textContent='再読み込み';
  confirm.onclick=()=>location.reload();
 }
 confirm.onclick=async()=>{
  if(sending||!dialog.open)return;
  const stale='下書きが変更されたため公開しませんでした。読み直して内容をご確認ください。';
  if(conflict||etag?.[p.id]!==revision||!isRoomDraft(state.posts.find(x=>x.id===p.id)))return retry(stale);
  sending=close.disabled=cancel.disabled=confirm.disabled=true;
  confirm.textContent='公開中…';
  try{
   // 本文を再送せず、確認した版だけをサーバー側で公開する。
   await persist('release',null,p.id,revision);
  }catch(e){
   // ここでは編集や下書き保存は行っていない。再読込時の離脱警告を残さない。
   dirty=false;
   retry(conflict?stale:e.message+'　再読み込みして公開状態をご確認ください。');
   return;
  }finally{
   sending=close.disabled=cancel.disabled=confirm.disabled=false;
  }
  dialog.close();
  render();
  message('公開しました');
 };
}

async function confirmTrash(){const dialog=$('#deleteDialog');dialog.returnValue='cancel';dialog.showModal();return new Promise(resolve=>dialog.addEventListener('close',()=>resolve(dialog.returnValue==='delete'),{once:true}));}
async function trashPost(postId){if(uploading||!await confirmTrash())return;try{if(editing?.id===postId){collect();await persist();}await persist('trash',null,postId);if(editing){location.assign('/admin');return;}render();message('ゴミ箱に移動しました');}catch(e){message(e.message);}}
async function restorePost(postId){try{await persist('restore',null,postId);render();message('非公開で戻しました');}catch(e){message(e.message);}}
$('#deletePost').onclick=()=>trashPost(editing.id);
async function unpublish(postId){try{await persist('unpublish',null,postId);render();message('非公開にしました');}catch(e){message(e.message);}}
function renderPage(){
 const query=new URLSearchParams(location.search),postId=query.get('post');const articlePage=$('#articlePage');const collection=query.has('collections');const detail=!!postId||collection;
 $('#dateFilter').hidden=detail;$('#feed').hidden=detail;$('#empty').hidden=detail||!!filtered().length;$('.resulthead').hidden=detail;$('#activeFilters').hidden=detail;articlePage.hidden=!detail;
 if(!detail)return;
 if(collection){articlePage.innerHTML='<a href="'+basePage+'">一覧へ戻る</a><h1>ギャラリー</h1><div class="collectionlinks">'+[...new Set(allPosts().filter(collectionEligible).flatMap(p=>p.tags))].map(t=>`<a href="${basePage}?works=1&theme=${encodeURIComponent(t)}">${esc(t)}</a>`).join('')+'</div>';return;}
 const p=allPosts().find(p=>p.id===postId);
 articlePage.innerHTML=`<a href="${basePage}">一覧へ戻る</a>`+(p?renderContent(p):'<h1>投稿が見つかりません</h1>')+(p&&!p.sample?'<div class="post-management"><button id="pageEdit">'+'編集'+'</button>'+(p.visibility==='public'?'<button id="pagePrivate">非公開にする</button>':'')+'<button id="pageDelete">削除</button></div>':'');
 document.title=p?(p.title||'投稿')+' | Brand-new TOKYO':'投稿が見つかりません | Brand-new TOKYO';
 if(p?.visibility==='public' && Array.isArray(p.exhibition))articlePage.insertAdjacentHTML('beforeend','<p><a href="/exhibitions/'+encodeURIComponent(p.id)+'">展示室を開く</a></p>');
 if(p?.visibility==='trash'){articlePage.querySelector('.post-management').innerHTML='<button id="pageRestore">非公開で戻す</button>';$('#pageRestore').onclick=async()=>{await restorePost(p.id);location.assign('/admin?view=trash');};return;}
 if(p&&!p.sample)attachPostActions($('#pageEdit'),p);if($('#pageDelete'))$('#pageDelete').onclick=()=>trashPost(p.id);if($('#pagePrivate'))$('#pagePrivate').onclick=()=>unpublish(p.id);
}

search=new URLSearchParams(location.search).get('search')||'';$('#search').value=search;tag=new URLSearchParams(location.search).get('theme')||'';view=new URLSearchParams(location.search).get('view')||'all';$$('[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===view)));

$$('[data-view]').forEach(b=>b.onclick=()=>{view=b.dataset.view;$$('[data-view]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));applyBrowseFilters();});$('#search').oninput=e=>{search=e.target.value;applyBrowseFilters();};$('#searchForm').onsubmit=e=>{e.preventDefault();search=$('#search').value;applyBrowseFilters();};$('#brand').onclick=clearFilters;$('#clearFilters').onclick=clearFilters;$('#collectionsButton').onclick=()=>{location.href='/admin?view=works';};

$('#newButton').onclick=()=>openEditor(null,view==='works'?{role:'work',parent:null}:null);$('#draftButton').onclick=()=>{location.href=basePage+'?view=drafts';};$('#addImage').onclick=()=>{filePosition=captureInsertion();$('#file').click();};$('#file').onchange=e=>addFiles(e.target.files,filePosition);$('#format').onchange=e=>{const b=editing.blocks[activeIndex];if(b&&['paragraph','heading','quote'].includes(b.type)){b.type=e.target.value;drawWriting();collect();$(`#writing .piece[data-index="${activeIndex}"] textarea`)?.focus();}else message('書式を変える文章を選んでください');};$('#arrange').onclick=()=>{arranging=!arranging;$('#arrange').setAttribute('aria-pressed',String(arranging));$('#writing').classList.toggle('arranging',arranging);};$('#addLink').onclick=()=>{linkPosition=captureInsertion();$('#linkName').value='';$('#linkUrl').value='';$('#linkDialog').showModal();};$('#cancelLink').onclick=()=>$('#linkDialog').close();$('#linkForm').onsubmit=e=>{e.preventDefault();const url=$('#linkUrl').value.trim();if(!/^https?:\/\//i.test(url)){message('http または https のURLを入力してください');return;}insert([{id:id(),type:'link',text:$('#linkName').value||url,url}],linkPosition);$('#linkDialog').close();};
[$('#title'),$('#tags')].forEach(x=>x.oninput=collect);$('#closeEditor').onclick=async()=>{collect();try{await persist();location.assign('/admin');}catch(e){message(e.message);}};$('#editor').addEventListener('cancel',e=>{if(uploading){e.preventDefault();message('画像の読み込み完了をお待ちください');}else{e.preventDefault();$('#closeEditor').click();}});$('#closeDetail').onclick=()=>$('#detail').close();$('#previewButton').onclick=()=>openDetail(editing,true);
$('#publishButton').onclick=async()=>{if(uploading)return;collect();$('#publishButton').disabled=true;$('#editor').inert=true;try{await persist('release');location.assign('/admin?post='+encodeURIComponent(editing.id));}catch(e){message(e.message);}finally{$('#publishButton').disabled=false;$('#editor').inert=false;}};
$('#editor').addEventListener('dragover',e=>e.preventDefault());$('#editor').addEventListener('drop',e=>{e.preventDefault();if(e.dataTransfer.files.length)addFiles(e.dataTransfer.files,captureInsertion());});window.addEventListener('beforeunload',e=>{if(dirty||uploading){e.preventDefault();e.returnValue='';}});
async function downloadBackup(data,name){const copy=structuredClone(data);const posts=copy.posts?[...copy.posts]:[copy.post];if(copy.trash)posts.push(...copy.trash);if(copy.draft)posts.push(copy.draft);for(const p of posts.filter(Boolean)){for(const b of p.blocks||[]){if(b.type==='image'&&!b.src.startsWith('data:')){const r=await fetch(b.src,{cache:'no-store'});if(!r.ok)throw Error('画像を書き出せません');const blob=await r.blob();b.src=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(blob);});}}}const url=URL.createObjectURL(new Blob([JSON.stringify(copy)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
$('#exportButton').onclick=async()=>{try{await downloadBackup({schemaVersion:2,post:editing},'brand-new-tokyo-draft.json');}catch(e){message(e.message);}};
$('#backupButton').onclick=async()=>{try{const result=await requestAPI('/api/state');await downloadBackup({schemaVersion:2,...result.state},'brand-new-tokyo-backup.json');}catch(e){message(e.message);}};
$('#legacyButton').onclick=()=>{const r=indexedDB.open('bnt-design-lab-v1',1);r.onsuccess=()=>{const db=r.result;if(!db.objectStoreNames.contains('state')){db.close();message('旧試作データはありません');return;}const q=db.transaction('state','readonly').objectStore('state').get('main');q.onsuccess=async()=>{db.close();if(!q.result)return message('旧試作データはありません');try{await downloadBackup({schemaVersion:1,...q.result},'brand-new-tokyo-legacy.json');}catch(e){message(e.message);}};};r.onerror=()=>message('旧試作データを読み取れません');};
$('#newButton').disabled=true;$('#draftButton').disabled=true;(async()=>{render();try{const result=await requestAPI('/api/state?nichijo=1');setNichijoCast(result.nichijoCast);state=result.state;etag=result.etag;ready=true;$('#newButton').disabled=false;$('#draftButton').disabled=false;$('#newButton').textContent=view==='works'?'作品紹介を書く':'投稿する';render();const query=new URLSearchParams(location.search);if(query.has('edit')){const p=state.posts.find(p=>p.id===query.get('edit'));if(p)await openEditor(p);else{$('#connection').textContent='投稿が見つかりません 削除済みの場合はゴミ箱を確認してください';}}else if(['work','version'].includes(query.get('new'))){await openEditor(null,{role:query.get('new'),parent:query.get('new')==='work'?null:query.get('parent')});}}catch(e){$('#connection').textContent=e.message+' 再読み込みしてください';}})();
window.addEventListener('focus',async()=>{if(!ready||dirty||!$('#editor').hidden||openEditor.busy||uploading)return;const version=editVersion,pending=queued;try{const r=await requestAPI('/api/state?nichijo=1');if(dirty||!$('#editor').hidden||openEditor.busy||uploading||editVersion!==version||queued!==pending)return;setNichijoCast(r.nichijoCast);state=r.state;etag=r.etag;render();}catch{}});

$('#logoutButton').onclick=async()=>{if(dirty||uploading){message('保存が終わってからログアウトしてください');return;}await requestAPI('/api/logout',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});location.href='/login';};
