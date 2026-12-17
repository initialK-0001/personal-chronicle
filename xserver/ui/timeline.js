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
// 自動日常系 v1. Offsets count Unicode code points, not bytes or UTF-16 units.
const castNames={karen:'加恋',midori:'美都理',rouge:'Rouge',violet:'Violet',frieda:'Frieda'};
const defaultBubbles={karen:'rose',midori:'mint',rouge:'coral',violet:'lilac',frieda:'lemon'};
const bubbleColors=new Set('mint sky lilac rose peach lemon lime soda coral sand pine marine dusk plum wine white ivory silver charcoal black'.split(' '));
const memberLinks=new Map();
export function setNichijoCast(cast) {
 for(const id of memberLinks.keys())if(typeof document!=='undefined')document.documentElement?.style?.removeProperty('--nichijo-'+id);
 memberLinks.clear();
 for(const id of Object.keys(castNames))if(id.startsWith('vroid-')){delete castNames[id];delete defaultBubbles[id];}
 for(const [id,profile] of Object.entries(cast||{})){
  if(!/^vroid-[1-9]\d{0,17}-[1-9]\d{0,19}$/.test(id)||typeof profile?.name!=='string'||
     !profile.name.trim()||profile.name.length>160||/[\p{Cc}\p{Cf}]/u.test(profile.name))continue;
  castNames[id]=profile.name;defaultBubbles[id]='mint';
 }
 for(const [id,name] of Object.entries(castNames)){
  const profile=cast?.[id];
  const custom=typeof profile?.portrait==='string' && /^data:image\/(?:png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(profile.portrait)?profile.portrait:'';
  const face=!!custom||typeof profile?.face==='string' && /^UklGR[A-Za-z0-9+/]+=*$/.test(profile.face);
  const url=/^\/exhibitions\/[1-9]\d{0,17}\?character=[1-9]\d{0,19}$/.test(profile?.url)?profile.url:'';
  const style=typeof document!=='undefined' && document.documentElement?.style;
  if(style){
   if(face)style.setProperty('--nichijo-'+id,'url("'+(custom||'data:image/webp;base64,'+profile.face)+'")');
   else style.removeProperty('--nichijo-'+id);
  }
  const image=typeof profile?.image==='string'&&/^(?:\/api\/public\/images\/[a-f0-9]{64}|https:\/\/vroid-hub\.pximg\.net\/[a-zA-Z0-9._~?&%+=/-]+)$/.test(profile.image)?profile.image:'';
  memberLinks.set(id,{face,url,name,image});
 }
}
function portrait(id,name) {
 const {face,url,image}=memberLinks.get(id)||{};
 const inside=face?'':image?'<img src="'+esc(image)+'" alt="" loading="lazy" referrerpolicy="no-referrer" style="width:100%;height:100%;object-fit:cover;border-radius:inherit">':esc(name[0]);
 const attrs=`class="nichijo-face nichijo-${id}"`+(face?` style="background-image:var(--nichijo-${id});background-position:center;background-size:cover"`:'');
 return url?`<a ${attrs} href="${esc(url)}" aria-label="${esc(name)}の紹介ページ">${inside}</a>`
  :`<span ${attrs} role="img" aria-label="${esc(name)}">${inside}</span>`;
}
const warning='この会話には、加恋との内緒話が含まれています。';
const marked=b=>b.type==='paragraph'&&(b.nichijo?.v===1||b.nichijo?.v===0||/^nichijo-[a-f0-9-]{7,48}-(?:1-[1-9]\d{0,5}|[1-9]\d{0,2})$/.test(b.id));
function decodeTurn(text,id,color,lead) {
 if(text===warning&&!id)return {notice:text};
 const newline=text.indexOf('\n');
 if(newline<1)return null;
 const label=text.slice(0,newline), rest=text.slice(newline+1);
 // v1 では先頭の人物をIDに残し、白い発言の見出しだけで同時発言した全員を照合する。
 if(color==='white'&&lead===0&&label!==castNames[id]&&label.includes('・')){
  const ids=[];
  let pending=label;
  const keys=Object.keys(castNames).sort((a,b)=>castNames[b].length-castNames[a].length);
  while(pending){
   const next=ids.length?keys.find(k=>pending===castNames[k]||pending.startsWith(castNames[k]+'・')):id;
   if(!next||!castNames[next]||!(pending===castNames[next]||pending.startsWith(castNames[next]+'・')))return null;
   ids.push(next);pending=pending.slice(castNames[next].length+1);
  }
  if(ids.length<2||ids[0]!==id||ids.some(k=>!k)||new Set(ids).size!==ids.length||
     !rest.trim()||rest.length>80||/[\r\n]/u.test(rest))return null;
  return {id,color,name:label,body:rest,ids};
 }
 const quote=label==='美都理が紹介したぐりさんの感想';
 const relay=label==='【みんなへの伝言】預かった原文';
 const secret=label==='【内緒話】あなた → 加恋';
 const expected=quote?'midori':relay||secret?'karen':id&&castNames[id]===label?id:Object.keys(castNames).find(k=>castNames[k]===label);
 if(!expected||(id!==undefined&&id!==expected))return null;
 id=expected;
 const row={id,color:bubbleColors.has(color)?color:defaultBubbles[id],body:rest,name:castNames[id]};
 if(!quote&&!relay&&!secret)return row;
 const sep='\n'+(secret?'【内緒話】加恋 → あなた':row.name)+'\n';
 const offset=lead===undefined?rest.indexOf(sep):Array.from(rest).slice(0,lead).join('').length;
 if(relay&&(offset===rest.length||offset===-1))return {...row,label,quote:rest,body:''};
 if(offset<=0||!rest.startsWith(sep,offset))return null;
 return {...row,label,quote:rest.slice(0,offset),body:rest.slice(offset+sep.length),secret};
}
function decodeBlock(b){
 const text=b.text||'';
 if(b.nichijo?.v!==1){
  // Only explicitly marked old paragraphs qualify. Ordinary diary text stays untouched.
  return text.split(/\n\n(?=(?:\d{4}\/\d\d\/\d\d \d\d:\d\d:\d\d　)?(?:加恋|美都理|Rouge|Violet|Frieda|【みんなへの伝言】預かった原文|【内緒話】あなた → 加恋|美都理が紹介したぐりさんの感想)\n)/u)
   .map(s=>decodeTurn(s.replace(/^\d{4}\/\d\d\/\d\d \d\d:\d\d:\d\d　/,'')));
 }
 const parts=b.nichijo.parts;
 if(!Array.isArray(parts)||!parts.length)return [];
 const chars=Array.from(text),rows=[];
 let pos=0;
 for(const part of parts){
  if(!Array.isArray(part)||part.length!==4)return [];
  const [id,color,len,lead]=part;
  if(!Number.isSafeInteger(len)||len<1||!Number.isSafeInteger(lead)||lead<0)return [];
  if(pos){if(chars[pos]!=='\n'||chars[pos+1]!=='\n')return [];pos+=2;}
  rows.push(decodeTurn(chars.slice(pos,pos+len).join(''),id,color,lead));
  pos+=len;
 }
 return pos===chars.length?rows:[];
}

// 元の区切りが正しい場合は常にそちらを使う。引用中やセリフ中の人物名を拾わない。
const dialogueHeading={exec(text){
 const m=/^(【発言】)?([^\r\n]{1,160}?)[ \t　]*\r?\n/u.exec(text);
 return m&&Object.values(castNames).includes(m[2])?m:null;
}};
function editedDialogue(b,colors){
 if(b.type!=='paragraph')return [];
 const text=(b.text||'').replace(/\r\n?/g,'\n');
 const parts=b.nichijo?.parts;
 if(parts&&(!Array.isArray(parts)||parts.some(p=>!Array.isArray(p)||p.length!==4)))return [];
 // 複数の発言をまとめた段落は、発言数・順序・人物が揃う場合だけ復元する。
 if(Array.isArray(parts)&&parts.length>1){
  const lines=[];
  for(const section of text.split('\n\n')){
   const head=section.split('\n',1)[0];
   if(!lines.length||Object.values(castNames).includes(head)||['【みんなへの伝言】預かった原文','【内緒話】あなた → 加恋','美都理が紹介したぐりさんの感想'].includes(head))lines.push(section);
   else lines[lines.length-1]+='\n\n'+section;
  }
  if(lines.length!==parts.length)return [];
  return lines.map((line,i)=>{
   const [id,color,,lead]=parts[i];
   return decodeTurn(line,id,color,lead);
  });
 }
 // 画像を挟むなどして区切り情報を失った伝言。原文と加恋の返答が同じ欄に
 // 残っていたら、原文は通常の段落にし、独立した名前の行から先だけを復元する。
 const relayTitle='【みんなへの伝言】預かった原文\n';
 if(text.startsWith(relayTitle)){
  const [id,color,,lead]=parts?.[0]||[];
  if(id==='karen'&&Number.isSafeInteger(lead)&&lead>0){
   const original=decodeTurn(text,id,color,lead);
   if(original)return [original];
  }
  const sep='\n加恋\n',pos=text.indexOf(sep);
  if(pos<=relayTitle.length||pos!==text.lastIndexOf(sep)||!text.slice(relayTitle.length,pos).trim())return [];
  const body=text.slice(pos+sep.length);
  if(!body.trim()||body.startsWith('\n'))return [];
  return [{prefix:text.slice(0,pos),id:'karen',name:castNames.karen,body,
   color:id==='karen'&&bubbleColors.has(color)?color:colors.karen||defaultBubbles.karen}];
 }
 const match=dialogueHeading.exec(text);
 if(match){
  const id=Object.keys(castNames).find(k=>castNames[k]===match[2]);
  const body=text.slice(match[0].length);
  if(!body.trim()||body.startsWith('\n'))return [];
  const own=parts?.[0];
  const color=own?.[0]===id&&bubbleColors.has(own[1])?own[1]:colors[id]||defaultBubbles[id];
  return [{id,name:castNames[id],color,body}];
 }
 // 伝言等の後半を編集した場合も、預かった原文と本人の発言は分けて扱う。
 if(parts?.length===1){
  const [id,color,,lead]=parts[0];
  if(lead||color==='white')return [decodeTurn(text,id,color,lead)];
 }
 return [];
}

export function nichijoHTML(post,limit=Infinity,admin=false) {
 // 会話情報をすべて失っても、自動日常系タグと明示的な「【発言】加恋」で戻せる。
 // 通常の記事は名前やタグだけで変換しない。
 const conversation=post.blocks.some(marked);
 const manual=b=>b.type==='paragraph'&&dialogueHeading.exec(b.text||'')?.[1]&&b.text.slice(b.text.indexOf('\n')+1).trim();
 if(!conversation&&!(post.tags?.includes('自動日常系')&&post.blocks.some(manual)))return null;
 const colors={};
 for(const b of post.blocks){
  if(!marked(b)||!Array.isArray(b.nichijo?.parts))continue;
  for(const part of b.nichijo.parts){
   if(!Array.isArray(part))continue;
   const [id,color]=part;
   if(!Object.hasOwn(castNames,id)||!bubbleColors.has(color))continue;
   if(color==='white'&&b.text?.split('\n',1)[0].includes('・'))continue;
   colors[id]??=color;
  }
 }
 let left=limit,html='';
 function clip(text){
  if(left===Infinity)return esc(text);
  const chars=characters(text),visible=chars.slice(0,left);
  left-=visible.length;
  return esc(visible.join(''))+(visible.length<chars.length?'…':'');
 }
 for(const [i,b] of post.blocks.entries()){
  if(!left)break;
  if(i===0&&b.type==='link'&&/^https?:\/\/[^\s\\]+$/i.test(b.url)){
   html+=`<div class="nichijo-origin">元記事 <a href="${esc(b.url)}" target="_blank" rel="noopener noreferrer">${clip(b.url)}</a></div>`;
   continue;
  }
  let rows=marked(b)?decodeBlock(b):[];
  if((!rows.length||rows.includes(null))&&(conversation||manual(b)))rows=editedDialogue(b,colors);
  if(!rows.length||rows.includes(null)){
   // Mixed posts and owner edits retain their actual content and formatting.
   if(limit===Infinity)html+=admin?blockHTML(b):publicBlockHTML(b);
   else if(b.type!=='image')html+='<p>'+clip(blockText(b))+'</p>';
   continue;
  }
  for(const row of rows){
   if(!left)break;
   if(row.notice){html+='<div class="nichijo-notice">'+clip(row.notice)+'</div>';continue;}
   if(row.prefix){
    html+='<p>'+clip(row.prefix)+'</p>';
    if(left)left--;
   }
   const {id,name,color,body,quote,label,secret}=row;
   const header=secret?'【内緒話】加恋 → あなた':name;
   if(left<=characters(label||header).length+1){left=0;break;}
   let content='';
   if(quote){
    content=`<div class="nichijo-quote"><small>${clip(label)}</small>${clip('\n'+quote)}</div>`;
    if(left&&body)left--;
   }
   if(left&&body){
    const heading=clip(header);
    if(left)left--;
    if(left)content+=`<strong>${heading}</strong><div class="nichijo-bubble">${clip(body)}</div>`;
   }
   const faces=row.ids?`<div class="nichijo-voices">${row.ids.map(k=>portrait(k,castNames[k])).join('')}</div>`:portrait(id,name);
   if(content)html+=`<div class="nichijo-turn${row.ids?' nichijo-chorus':''}" data-bubble="${color}">${faces}<div class="nichijo-lines">${content}</div></div>`;
  }
 }
 return '<div class="nichijo-talk">'+html+'</div>';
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
 const body=(nichijoHTML(post,400,admin)??content)+(!article&&image?`<a class="post-image-link" href="${esc(url)}" aria-label="投稿全体を見る">${blockHTML(image)}</a>`:'');
 const thumbnail=article&&image?`<a class="article-thumbnail" href="${esc(url)}" aria-label="${esc(post.title||'投稿全体を見る')}"><img src="${esc(image.src)}" alt="${esc(image.alt||'投稿画像')}" loading="lazy"${(image.src.startsWith('https://vroid-hub.pximg.net/') || (admin && image.src===post.hubThumbnail))?' referrerpolicy="no-referrer"':''}></a>`:'';
 return `<article data-post-id="${esc(post.id)}" class="timeline-post ${article?'article-row':'short-post'} ${thumbnail?'has-thumbnail':''}" ${linked?`data-destination="${esc(url)}"`:''}>${thumbnail}<div class="entry-body">${admin?'':characterLinks(post)}${post.sample?'<p class="hint">表示確認用の記事</p>':''}${admin&&!post.sample?adminStatusBadge(post):''}${heading}<div class="timeline-content">${body}</div><div class="postmeta">${!admin&&post.postCharacters?.length&&!linked?`<a class="readmore" href="${esc(url)}">投稿を見る</a>`:''}${info.truncated?`<a class="readmore" href="${esc(url)}">${info.images>1?'投稿全体を見る':'続きを読む'}</a>`:''}<span class="post-tags">${post.tags.map(esc).join(' / ')}</span><time datetime="${esc(stamp||'')}">${date}</time>${!admin?`<a href="${esc(url)}#comments">コメント</a>`:String()}</div></div>${admin&&!post.sample?`<div class="post-management">${post.visibility==='trash'?`<button data-restore="${esc(post.id)}">戻す</button>`:`<button data-edit="${esc(post.id)}">編集</button>${post.visibility==='public'?`<button data-unpublish="${esc(post.id)}">非公開にする</button>`:''}<button data-trash="${esc(post.id)}">削除</button>`}</div>`:''}</article>`;
}

// ポーズは作品集に含めない 投稿自体は保持する
export const collectionEligible=post=>!(post.tags||[]).includes('ポーズ');
