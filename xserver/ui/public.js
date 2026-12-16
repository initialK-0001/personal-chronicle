import {returnPosition,restoreTimelinePosition} from '/timeline-position.js';
import {mountDateFilter} from '/date-filter.js';
import {mountComments} from '/comments.js';
const samples=[];
import {nichijoHTML,setNichijoCast,timelineHTML,characterLinks,collectionEligible,timelineDate,publicBlockHTML} from './timeline.js';
'use strict';
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const id=()=>crypto.randomUUID();
const textBlock=text=>({id:id(),type:'paragraph',text});
const imgBlock=(src,alt)=>({id:id(),type:'image',src,alt});

let loading=true,loadError=false,visibleLimit=50,lastFilter='';
let state={posts:[]},view='all',search='',tag='';
const prose=p=>p.blocks.filter(b=>b.type==='paragraph'||b.type==='quote').map(b=>b.text).join('\n');
const dateLabel=p=>p.date?esc(timelineDate(p.date)):'';
const allPosts=()=>[...state.posts,...samples.filter(p=>!state.posts.some(saved=>saved.id===p.id))];
const themeTools=$('.public-layout .sidebar a[href="/rediscover"]')?.parentElement;
const themeSelect=document.createElement('select');
themeSelect.id='mobileTheme';
themeSelect.setAttribute('aria-label','テーマで絞り込む');
themeSelect.onchange=()=>chooseTheme(themeSelect.value);
themeTools?.append(themeSelect);
themeTools?.classList.add('theme-tools');

function chooseTheme(value){
 tag=value;
 applyBrowseFilters();
}

// PCとモバイルで一覧を共有し、検索入力のたびに選択肢を作り直さない。
function buildThemes(){
 const themes=[...new Set(allPosts().flatMap(p=>p.tags))];
 const buttons=$('#themes');
 buttons.innerHTML=['すべて',...themes].map(t=>`<button data-tag="${esc(t)}">${esc(t)}</button>`).join('');
 for(const button of buttons.children){
  button.onclick=()=>chooseTheme(button.dataset.tag==='すべて'?'':button.dataset.tag);
 }
 themeSelect.replaceChildren(new Option('全テーマ',''),...themes.map(t=>new Option(t,t)));
 if(tag&&!themes.includes(tag))themeSelect.add(new Option(tag,tag));
 themeSelect.disabled=loading||loadError;
}
const dateFilter=mountDateFilter($('#dateFilter'),()=>allPosts().filter(p=>!p.hubIndexOnly).map(p=>p.date),()=>render());
function filtered(){const pool=new URLSearchParams(location.search).has('works')?allPosts().filter(collectionEligible):allPosts();return pool.filter(p=>!p.hubIndexOnly&&dateFilter.matches(p.date)&&(view!=='images'||p.blocks.some(b=>b.type==='image'))&&(view!=='articles'||(prose(p).trim()&&!p.blocks.some(b=>b.type==='image')))&&(!tag||p.tags.includes(tag))&&(!search||[p.title,prose(p),...p.tags].join(' ').toLowerCase().includes(search.toLowerCase()))).sort((a,b)=>(Date.parse(b.date)||0)-(Date.parse(a.date)||0));}
function render(){dateFilter.refresh();const filterKey=JSON.stringify([view,search,tag,dateFilter.key()]);if(filterKey!==lastFilter){visibleLimit=50;lastFilter=filterKey;}if(!loading&&returnPosition())visibleLimit=Math.max(visibleLimit,returnPosition().limit||50);const posts=filtered();$('#feed').className='feed timeline';$('#empty').hidden=!!posts.length;$('#pageTitle').textContent=search?'検索結果':tag||'タイムライン';$('#activeFilters').innerHTML=[search?`<span>検索 ${esc(search)}</span>`:'',tag?`<span>${esc(tag)}</span>`:'',dateFilter.active()?`<span>${esc(dateFilter.label())}</span>`:'',(tag||search||dateFilter.active())?'<button id="resetSearch">条件を解除</button>':''].join('');$('#resetSearch')?.addEventListener('click',clearFilters);
// Do not load a second copy of each player in the hidden timeline on article pages.
$('#feed').innerHTML=new URLSearchParams(location.search).get('post')?'':posts.slice(0,visibleLimit).map(p=>timelineHTML(p,postURL(p),false)).join('');
let more=$('#loadMorePosts');if(!more){more=document.createElement('button');more.id='loadMorePosts';more.textContent='さらに表示';$('#feed').after(more);}more.hidden=posts.length<=visibleLimit||new URLSearchParams(location.search).has('post');more.onclick=()=>{visibleLimit+=50;render();};
 $$('#feed [data-destination]').forEach(el=>el.onclick=e=>{if(!e.target.closest('a,button,.nichijo-face')&&!window.getSelection()?.toString())location.href=el.dataset.destination;});
 $$('#feed [data-edit]').forEach(el=>el.onclick=()=>editPost(allPosts().find(p=>p.id===el.dataset.edit)));
 for(const button of $('#themes').children){
  button.classList.toggle('active',button.dataset.tag===(tag||'すべて'));
 }
 themeSelect.value=tag;
 renderPage();if(!loading)restoreTimelinePosition();
}
function applyBrowseFilters(){const q=new URLSearchParams();if(view!=='all')q.set('view',view);if(search)q.set('search',search);if(tag)q.set('theme',tag);if(new URLSearchParams(location.search).has('works'))q.set('works','1');const url=dateFilter.withPeriod(basePage+(q.size?'?'+q:''));if(new URLSearchParams(location.search).has('post')||new URLSearchParams(location.search).has('edit')){location.href=url;return;}history.replaceState(null,'',url);render();}
function clearFilters(){dateFilter.clear();if(location.search){location.href=basePage;return;}search='';tag='';view='all';$('#search').value='';$$('[data-view]').forEach(x=>x.setAttribute('aria-pressed',String(x.dataset.view==='all')));render();}
function renderContent(p){return `${p.sample?'<p class="hint">表示確認用の記事</p>':''}<div class="rendered"><div class="hint">${dateLabel(p)}${p.updatedAt&&p.updatedAt!==p.date?'　更新 '+esc(new Date(p.updatedAt).toLocaleString('ja-JP',{timeZone:'Asia/Tokyo'})):''} ${p.tags.map(esc).join(' / ')}</div>${characterLinks(p)}${p.title?`<h1>${esc(p.title)}</h1>`:''}${nichijoHTML(p)??p.blocks.map(publicBlockHTML).join('')}</div>`;}


const basePage='/';
if(new URLSearchParams(location.search).has('collections'))location.replace('/works');
const postURL=p=>p.url||basePage+'?post='+encodeURIComponent(p.id);
function workNavigation(p){const pool=allPosts().filter(p=>collectionEligible(p)),roots=[...pool.filter(p=>p.work?.role==='work'),...pool.flatMap(room=>(room.characterWorks||[]).filter(w=>!w.intro).map(w=>({id:w.key,title:w.name,url:w.url})))],rootIds=new Set(roots.map(p=>p.id)),versions=pool.filter(p=>p.work?.role==='version'&&rootIds.has(p.work.parent)),visible=[...roots,...versions];const link=p=>`<a href="${esc(postURL(p))}">${esc(p.title||'作品紹介')}</a>`;let html=p.isExhibition && (!p.hasCharacters || p.hasSelectedWorks)?'<p><a href="/exhibitions/'+encodeURIComponent(p.id)+'">収録作品を見る</a></p>':'';
const root=p.work?.role==='work'?p.id:p.work?.role==='version'?p.work.parent:null;
if(rootIds.has(root))html+='<p><a href="/works/'+encodeURIComponent(root)+'/versions">制作の変遷・バージョン比較</a></p>';
const parent=visible.find(x=>x.id===p.work?.parent);if(parent)html+=`<p>ギャラリー ${link(parent)}</p>`;if(visible.some(x=>x.id===p.id)){const children=versions.filter(x=>x.work.parent===p.id);const manual=children.filter(x=>!x.id.startsWith('hub-'));if(manual.length)html+='<h2>バージョン</h2><ul>'+manual.map(x=>`<li>${link(x)}</li>`).join('')+'</ul>';const ids=new Set([p.id,...children.map(x=>x.id)]);const related=pool.filter(x=>
 (x.work?.role==='related'&&ids.has(x.work.parent)) ||
 (x.id.startsWith('legacy-')&&x.postCharacters?.some(w=>w.root===p.id))
).sort((a,b)=>(Date.parse(b.date)||0)-(Date.parse(a.date)||0)||b.id.localeCompare(a.id,'en',{numeric:true}));if(related.length)html+='<h2>関連投稿</h2><section class="feed timeline">'+related.map(x=>timelineHTML(x,postURL(x),false)).join('')+'</section>';}
return html?`<nav class="work-navigation" aria-label="作品との関連">${html}</nav>`:'';}
function editPost(p){}
const hubPostOverview=document.querySelector('#articlePage [data-hub-post]');
let photoEditorSession;
async function showPhotoEditor(nav, room, key) {
 try {
  photoEditorSession ??= fetch('/api/session', {cache:'no-store'}).then(response => response.json());
  if (!(await photoEditorSession).authenticated || !nav.isConnected) return;
  const link = document.createElement('a');
  link.href = '/admin/vroid-photo?' + new URLSearchParams({post:room, media:key});
  link.textContent = 'キャラクター・モデルを編集';
  nav.append(link);
 } catch { /* The public article remains readable without an admin session. */ }
}
function renderPage(){
 const query=new URLSearchParams(location.search),postId=query.get('post');const articlePage=$('#articlePage');const collection=query.has('collections');const detail=!!postId||collection;
 $('#dateFilter').hidden=detail;$('#feed').hidden=detail;$('#empty').hidden=detail||!!filtered().length;$('#empty').textContent=loadError?'投稿を読み込めません 再読み込みしてください':loading?'読み込み中':'該当する投稿はありません';$('.resulthead').hidden=detail;$('#activeFilters').hidden=detail;articlePage.hidden=!detail;
 if(!detail)return;
 if((loading || loadError) && hubPostOverview?.isConnected && hubPostOverview.dataset.hubPost===postId)return;
 if(collection){articlePage.innerHTML='<a href="'+basePage+'">一覧へ戻る</a><h1>ギャラリー</h1><div class="collectionlinks">'+[...new Set(allPosts().filter(collectionEligible).flatMap(p=>p.tags))].map(t=>`<a href="${basePage}?works=1&theme=${encodeURIComponent(t)}">${esc(t)}</a>`).join('')+'</div>';return;}
 const p=allPosts().find(p=>p.id===postId);
 articlePage.innerHTML=`<a href="${basePage}">一覧へ戻る</a>`+(p?renderContent(p):`<h1>${loadError?'投稿を読み込めません 再読み込みしてください':loading?'読み込み中':'投稿が見つかりません'}</h1>`)+'';
 if(p && hubPostOverview?.dataset.hubPost===p.id){
  const heading=articlePage.querySelector('.rendered h1') || articlePage.querySelector('.rendered .hint');
  heading.after(hubPostOverview);
 }
 if(p){
  if(p.characterWork&&!p.postCharacters?.length){
   const line=document.createElement('p'),link=document.createElement('a');
   link.href=p.characterWork.url;link.textContent=p.characterWork.name+'の歴代モデル・撮影作品';
   line.append(link);(articlePage.querySelector('.rendered h1')||articlePage.querySelector('.rendered .hint')).after(line);
  }
  if(p.hubLinks?.length){
   const nav=document.createElement('nav');nav.className='work-navigation';
   for(const link of p.hubLinks){const a=document.createElement('a');a.href=link.url;a.textContent=link.text;nav.append(a,'　');}
   articlePage.append(nav);
   const photo = /^hub-([0-9]+)-media-/.exec(p.id);
   if (photo) showPhotoEditor(nav, photo[1], p.id);
  }
  articlePage.insertAdjacentHTML('beforeend',workNavigation(p));mountComments(articlePage,p.id);}
 document.title=p?(p.title||'投稿')+' | Brand-new TOKYO':'投稿が見つかりません | Brand-new TOKYO';
 
}

search=new URLSearchParams(location.search).get('search')||'';$('#search').value=search;tag=new URLSearchParams(location.search).get('theme')||document.body.dataset.theme||'';view=new URLSearchParams(location.search).get('view')||'all';$$('[data-view]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.view===view)));

$$('[data-view]').forEach(b=>b.onclick=()=>{view=b.dataset.view;$$('[data-view]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));applyBrowseFilters();});$('#search').oninput=e=>{search=e.target.value;applyBrowseFilters();};$('#searchForm').onsubmit=e=>{e.preventDefault();search=$('#search').value;applyBrowseFilters();};$('#brand').onclick=clearFilters;$('#clearFilters').onclick=clearFilters;$('#collectionsButton').onclick=()=>{location.href='/works';};

buildThemes();
render();

(async()=>{try{const r=await fetch('/api/public/posts',{cache:'no-store'});if(!r.ok)throw Error();const data=await r.json();setNichijoCast(data.nichijoCast);state.posts=data.posts;loading=false;buildThemes();render();}catch{loading=false;loadError=true;render();}})();
