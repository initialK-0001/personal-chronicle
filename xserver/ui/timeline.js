const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const segmenter=new Intl.Segmenter('ja',{granularity:'grapheme'});
export const characters=text=>[...segmenter.segment(text||'')].map(x=>x.segment);
const blockText=b=>b.type==='image'?'':b.text|| (b.type==='link'?b.url:'')||'';
export function summary(post){const length=post.blocks.reduce((n,b)=>n+characters(blockText(b)).length,0);const images=post.blocks.filter(b=>b.type==='image').length;return {length,images,truncated:length>400||images>1};}
export function shownBlocks(post,full=false){if(full)return post.blocks;let remaining=400,images=0;return post.blocks.flatMap(b=>{if(b.type==='image')return ++images===1?[b]:[];const chars=characters(blockText(b));if(!remaining&&chars.length)return [];const text=chars.slice(0,remaining).join('');remaining-=Math.min(chars.length,remaining);return [{...b,text}];});}
export function blockHTML(b){if(b.type==='image')return `<figure><img src="${esc(b.src)}" alt="${esc(b.alt||'投稿画像')}" loading="lazy">${b.alt?`<figcaption>${esc(b.alt)}</figcaption>`:''}</figure>`;const text=esc(b.text);if(b.type==='heading')return `<h3>${text}</h3>`;if(b.type==='quote')return `<blockquote>${text}</blockquote>`;if(b.type==='link')return /^https?:\/\//i.test(b.url)?`<p><a href="${esc(b.url)}" target="_blank" rel="noopener noreferrer">${text||esc(b.url)}</a></p>`:'<p>リンク先を確認してください</p>';return `<p>${text}</p>`;}
// Only recognized video IDs and numeric start times reach the iframe.
function youtubeVideo(raw,label=''){
 if(!/^https?:\/\//i.test(raw) || /[\s\\]/.test(raw))return '';
 let url;
 try {url=new URL(raw);}catch{return '';}
 if(url.username||url.password||url.port)return '';
 const {hostname,pathname:path}=url;
 let id;
 if(hostname==='youtu.be')id=path.match(/^\/([\w-]{11})\/?$/)?.[1];
 else if(['www.youtube.com','youtube.com','m.youtube.com','music.youtube.com'].includes(hostname)){
  id=path==='/watch'?url.searchParams.get('v'):path.match(/^\/(?:shorts|live|embed)\/([\w-]{11})\/?$/)?.[1];
 }else if(hostname==='www.youtube-nocookie.com')id=path.match(/^\/embed\/([\w-]{11})\/?$/)?.[1];
 if(!/^[\w-]{11}$/.test(id||''))return '';
 const time=url.searchParams.get('t')||url.searchParams.get('start')||new URLSearchParams(url.hash.slice(1)).get('t')||'';
 const m=time.match(/^(?:(\d{1,4})h)?(?:(\d{1,6})m)?(?:(\d{1,8})s?)?$/i);
 const start=m?Number(m[1]||0)*3600+Number(m[2]||0)*60+Number(m[3]||0):0;
 const title=label && label!==raw?esc(label):'';
 const embed='https://www.youtube.com/embed/'+id+'?playsinline=1'+(start?'&amp;start='+start:'');
 return `<div class="post-video"><iframe src="${embed}" title="${title||'YouTube 動画'}" loading="lazy" referrerpolicy="strict-origin-when-cross-origin" allow="encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe><a href="${esc(raw)}" target="_blank" rel="noopener noreferrer">${title?title+' を':''}YouTubeで見る</a></div>`;
}

// Parse the original text, never generated HTML. Keep URLs in other domains intact.
function videoProse(blocks,characterURL='',more=false){
 let html='',plain='';
 function flush(){
  if(plain){
   const text=esc(plain);
   html+='<p>'+(characterURL?`<a href="${esc(characterURL)}">${text}</a>`:text)+'</p>';
  }
  plain='';
 }
 function appendVideo(player){
  plain=plain.replace(/(?:\r\n|[\r\n])$/,'');
  flush();
  html+=player;
 }
 for(const [i,b] of blocks.entries()){
  if(i && plain)plain+='\n';
  const text=blockText(b);
  if(b.type==='link'){
   const player=youtubeVideo(b.url,text);
   if(player)appendVideo(player);
   else plain+=text;
   continue;
  }
  if(b.type!=='paragraph'||!text.includes('://')){plain+=text;continue;}
  let from=0;
  for(const match of text.matchAll(/https?:\/\/[^\s<>"'「」『』（）【】、。！？…]+/gi)){
   if(match[0].length>4096)continue;
   const raw=match[0].replace(/[.,!?:;\])]+$/,'');
   const player=youtubeVideo(raw);
   if(!player)continue;
   plain+=text.slice(from,match.index);
   appendVideo(player);
   from=match.index+raw.length;
   from+=text.slice(from,from+2).match(/^(?:\r\n|[\r\n])/)?.[0].length||0;
  }
  plain+=text.slice(from);
 }
 if(more)plain+='…';
 flush();
 return html;
}

function excerptBlocks(post,full){
 const blocks=shownBlocks(post,full).filter(b=>b.type!=='image');
 while(blocks.length&&!blockText(blocks[0]))blocks.shift();
 while(blocks.length&&!blockText(blocks.at(-1)))blocks.pop();
 return blocks;
}

export function publicBlockHTML(b){
 if(b.type==='paragraph')return videoProse([b])||'<p></p>';
 if(b.type==='link')return youtubeVideo(b.url,b.text)||blockHTML(b);
 if(b.type==='heading')return `<h2>${esc(b.text)}</h2>`;
 if(b.type==='image')return `<figure><img ${b.src.startsWith('https://vroid-hub.pximg.net/')?'referrerpolicy="no-referrer" ':''}src="${esc(b.src)}" alt="${esc(b.alt||'投稿画像')}">${b.alt?`<figcaption>${esc(b.alt)}</figcaption>`:''}</figure>`;
 return blockHTML(b);
}

export function listExcerpt(post,full=false){
 return excerptBlocks(post,full).map(blockText).join('\n');
}
export const adminPostDate=post=>post.date || post.createdAt || '';
export function compareAdminPosts(a,b){
 const newest=(Date.parse(adminPostDate(b))||0)-(Date.parse(adminPostDate(a))||0);
 return newest || String(b.id).localeCompare(String(a.id),'en',{numeric:true});
}
export function matchesAdminView(post,view){
 const image=Boolean(post.hubThumbnail) || post.blocks.some(block=>block.type==='image');
 switch(view){
  case 'images': return image;
  case 'articles': return !image && post.blocks.some(block=>blockText(block).trim()!=='');
  case 'works': return collectionEligible(post) && (Array.isArray(post.exhibition) || ['work','version'].includes(post.work?.role));
  case 'drafts': return (post.visibility==='private' && !post.date) || post.hasUnpublishedChanges===true;
  default: return true;
 }
}
export function adminStatusBadge(post){
 let kind='draft',label='下書き';
 if(post.visibility==='public'){
  kind='public';label=post.hasUnpublishedChanges?'公開済み（未反映の下書きあり）':'公開済み';
 }else if(post.visibility==='trash'){kind='private';label='削除済み';}
 else if(post.date){kind='private';label='非公開';}
 return `<span class="admin-post-status status-${kind}">${label}</span>`;
}
const adminTime=new Intl.DateTimeFormat('ja-JP',{timeZone:'Asia/Tokyo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
export const timelineDate=stamp=>/[T ]\d{2}:\d{2}/.test(stamp)?adminTime.format(new Date(stamp)):new Date(stamp).toLocaleDateString('ja-JP',{timeZone:'Asia/Tokyo'});
export function characterLinks(post){
 const links=(post.postCharacters||[]).filter(w=>/^\/exhibitions\/[0-9]+\?character=[0-9]+$/.test(w.url))
  .map(w=>`<a href="${esc(w.url)}">${esc(w.name)}</a>`);
 return links.length?`<div class="post-characters" aria-label="キャラクター">${links.join(' ')}</div>`:'';
}

// Use the resolved public character URL, including any merged character IDs.
function characterCard(post,postURL){
 const url=esc(post.characterWork.url);
 const title=esc(post.title?.trim()||post.characterWork.name);
 const text=videoProse(excerptBlocks(post,true),post.characterWork.url);
 const photos=post.blocks.filter(b=>b.type==='image').map(b=>
  `<a class="article-thumbnail" href="${url}" aria-label="${title}の歴代モデル・撮影作品"><img src="${esc(b.src)}" alt="${esc(b.alt||post.title||'投稿画像')}" loading="lazy"${b.src.startsWith('https://vroid-hub.pximg.net/')?' referrerpolicy="no-referrer"':''}></a>`
 ).join('');
 return `<article data-post-id="${esc(post.id)}" class="timeline-post article-row character-intro" data-destination="${url}">
  <div class="entry-body">
   ${characterLinks(post)}<h2><a href="${url}">${title}</a></h2>
   <div class="timeline-content">${text}</div>
   <div class="postmeta"><span class="post-tags">${post.tags.map(esc).join(' / ')}</span><time datetime="${esc(post.date)}">${post.date?timelineDate(post.date):''}</time><a href="${esc(postURL)}#comments">コメント</a></div>
  </div>${photos}</article>`;
}
export function timelineHTML(post,url,admin=false){
 if(!admin && post.work?.role==='work' && post.characterWork?.url) return characterCard(post,url);
 const info=summary(post);
 const image=post.blocks.find(b=>b.type==='image') || (admin && post.hubThumbnail ? {type:'image',src:post.hubThumbnail,alt:post.title} : null);
 const article=!!post.title?.trim()||info.length>400;
 const linked=article||info.truncated||!!image;
 const heading=post.title?`<h2>${linked?`<a href="${esc(url)}">${esc(post.title)}</a>`:esc(post.title)}</h2>`:'';
 const stamp=admin?adminPostDate(post):post.date;
 const date=stamp?(admin?adminTime.format(new Date(stamp)):timelineDate(stamp)):'';
 const blocks=excerptBlocks(post,false);
 const excerpt=admin?blocks.map(blockText).join('\n'):'';
 const content=admin?(excerpt?`<p>${esc(excerpt)}${info.length>400?'…':''}</p>`:''):videoProse(blocks,'',info.length>400);
 const body=content+(!article&&image?`<a class="post-image-link" href="${esc(url)}" aria-label="投稿全体を見る">${blockHTML(image)}</a>`:'');
 const thumbnail=article&&image?`<a class="article-thumbnail" href="${esc(url)}" aria-label="${esc(post.title||'投稿全体を見る')}"><img src="${esc(image.src)}" alt="${esc(image.alt||'投稿画像')}" loading="lazy"${(image.src.startsWith('https://vroid-hub.pximg.net/') || (admin && image.src===post.hubThumbnail))?' referrerpolicy="no-referrer"':''}></a>`:'';
 return `<article data-post-id="${esc(post.id)}" class="timeline-post ${article?'article-row':'short-post'} ${thumbnail?'has-thumbnail':''}" ${linked?`data-destination="${esc(url)}"`:''}>${thumbnail}<div class="entry-body">${admin?'':characterLinks(post)}${post.sample?'<p class="hint">表示確認用の記事</p>':''}${admin&&!post.sample?adminStatusBadge(post):''}${heading}<div class="timeline-content">${body}</div><div class="postmeta">${!admin&&post.postCharacters?.length&&!linked?`<a class="readmore" href="${esc(url)}">投稿を見る</a>`:''}${info.truncated?`<a class="readmore" href="${esc(url)}">${info.images>1?'投稿全体を見る':'続きを読む'}</a>`:''}<span class="post-tags">${post.tags.map(esc).join(' / ')}</span><time datetime="${esc(stamp||'')}">${date}</time>${!admin?`<a href="${esc(url)}#comments">コメント</a>`:String()}</div></div>${admin&&!post.sample?`<div class="post-management">${post.visibility==='trash'?`<button data-restore="${esc(post.id)}">戻す</button>`:`<button data-edit="${esc(post.id)}">編集</button>${post.visibility==='public'?`<button data-unpublish="${esc(post.id)}">非公開にする</button>`:''}<button data-trash="${esc(post.id)}">削除</button>`}</div>`:''}</article>`;
}

// ポーズは作品集に含めない 投稿自体は保持する
export const collectionEligible=post=>!(post.tags||[]).includes('ポーズ');
