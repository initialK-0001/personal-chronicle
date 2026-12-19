import test from 'node:test';
import assert from 'node:assert/strict';
import {nichijoHTML,setNichijoCast,timelineHTML} from '../ui/timeline.js';
const post=(...blocks)=>({id:'9',date:'',tags:['自動日常系'],title:'お花見',blocks});
const part=(text,id='karen',color='rose',quote=0)=>[id,color,Array.from(text).length,quote];
const turn=(text,id='karen',color='rose')=>({type:'paragraph',text,nichijo:{v:1,parts:[part(text,id,color)]}});
const origin='https://example.org/news?a=1&b=2';
const link={type:'link',url:origin,text:origin};

test('公開・管理・プレビューとも元記事が先頭。画像とリンク先はサーバーの公開名照合結果のみ',()=>{
 const data=post(link,turn("加恋\n<春>&🌷",'karen','pine'),turn("美都理\n続き",'midori','lemon'));
 setNichijoCast({karen:{url:'/exhibitions/3?character=41',face:'UklGRabc'},midori:{url:'javascript:bad'}});
 for(const html of [nichijoHTML(data),nichijoHTML(data,Infinity,true),timelineHTML(data,'/?post=9'),timelineHTML(data,'/?post=9',true)]){
  assert.ok(html.indexOf('元記事')<html.indexOf('nichijo-turn'));
  assert.match(html,/href="https:\/\/example\.org\/news\?a=1&amp;b=2"/);
  assert.match(html,/<a class="nichijo-face nichijo-karen"[^>]* href="\/exhibitions\/3\?character=41"/);
  assert.match(html,/span class="nichijo-face nichijo-midori"/);
  assert.match(html,/data-bubble="pine"/);assert.match(html,/data-bubble="lemon"/);
  assert.match(html,/&lt;春&gt;&amp;🌷/);assert.doesNotMatch(html,/javascript|<春>|<iframe/);
 }
});

test('追加人物の初期画像はリンクの有無や同時発言にかかわらず顔枠内で切り抜く。保存画像は優先する',()=>{
 const a='vroid-3-71',b='vroid-3-72',image='https://vroid-hub.pximg.net/c/300x400/sample.png';
 const cast={[a]:{name:'甲',image,url:'/exhibitions/3?character=71'},[b]:{name:'乙',image:'/api/public/images/'+'a'.repeat(64)}};
 const data=post(turn('甲\nこんにちは',a),turn('甲・乙\nあっ！',a,'white'));
 setNichijoCast(cast);
 for(const html of [nichijoHTML(data),nichijoHTML(data,Infinity,true),timelineHTML(data,'/',true)]){
  assert.equal((html.match(/<a class="nichijo-face nichijo-vroid-3-71"[^>]*><img /g)||[]).length,2);
  assert.match(html,/<span class="nichijo-face nichijo-vroid-3-72"[^>]*><img /);
  assert.equal((html.match(/width:100%;height:100%;object-fit:cover/g)||[]).length,3);
 }
 setNichijoCast({...cast,[a]:{...cast[a],portrait:'data:image/png;base64,AAAA'}});
 const saved=nichijoHTML(data,Infinity,true);
 assert.ok(!saved.includes(image));
 assert.match(saved,/background-image:var\(--nichijo-vroid-3-71\)/);
 setNichijoCast({});
});

test('段落がまとまっても本文中の空行、別人の名前、引用内の名前で分割しない',()=>{
 const a='加恋\n春🌸\n\nViolet\nこれは本文';
 const quote='ここ\n美都理\n🌳';
 const b='美都理が紹介したぐりさんの感想\n'+quote+'\n美都理\n一言';
 const j={type:'paragraph',text:a+'\n\n'+b,nichijo:{v:1,parts:[part(a),part(b,'midori','mint',Array.from(quote).length)]}};
 const html=nichijoHTML(post(j));
 assert.equal(html.match(/class="nichijo-turn"/g).length,2);
 assert.ok(html.includes(quote)&&html.includes('春🌸\n\nViolet\nこれは本文'));
 j.text+='追記';assert.match(nichijoHTML(post(j)),/追記/);
});

test('既存の談話室は初期色、通常の日記は対象外。元記事を含む一覧は400文字で省略',()=>{
 const old={type:'paragraph',id:'nichijo-abcd1234-1-1',text:'2026/12/13 01:00:00　加恋\nやあ'};
 for(const b of [old,{...old,id:undefined,nichijo:{v:0}}]){
  const html=nichijoHTML(post(b));assert.match(html,/data-bubble="rose"/);assert.doesNotMatch(html,/01:00:00/);
 }
 assert.equal(nichijoHTML(post({...old,id:'normal'})),null);
 const item=post(link,turn('加恋\n'+'春'.repeat(480)));
 assert.equal((nichijoHTML(item,400).match(/春/g)||[]).length,400-origin.length-3);
 assert.match(timelineHTML(item,'/'),/続きを読む/);
 assert.equal((nichijoHTML(item).match(/春/g)||[]).length,480);
});

test('同時発言は白い吹き出し1個に全員の名前と個別の紹介リンク。単独の白色と区別する',()=>{
 const one='美都理\n発表します🌷',more='加恋・Rouge・Violet・Frieda\nええーっ？';
 const block={type:'paragraph',text:one+'\n\n'+more,nichijo:{v:1,parts:[part(one,'midori','white'),part(more,'karen','white')]}};
 setNichijoCast({karen:{url:'/exhibitions/3?character=41'},rouge:{url:'/exhibitions/3?character=43'}});
 for(const html of [nichijoHTML(post(block)),nichijoHTML(post(block),Infinity,true),timelineHTML(post(block),'/')]){
   assert.equal((html.match(/nichijo-chorus/g)||[]).length,1);
   assert.equal((html.match(/class="nichijo-bubble"/g)||[]).length,2);
   assert.equal((html.match(/ええーっ？/g)||[]).length,1);
   assert.equal((html.match(/class="nichijo-face /g)||[]).length,5);
   assert.match(html,/加恋・Rouge・Violet・Frieda/);assert.match(html,/character=41/);assert.match(html,/character=43/);
 }
 for(const [label,id,color] of [['加恋・加恋','karen','white'],['加恋・Rouge','rouge','white'],['加恋・Rouge','karen','rose'],['加恋・<img>','karen','white']])
   assert.doesNotMatch(nichijoHTML(post(turn(label+'\nえっ？',id,color))),/nichijo-chorus|<img>/);
});

test('内緒話と伝言原文を加恋の発言と区別し、元の本文を残す',()=>{
 const secret='【内緒話】あなた → 加恋\n入力\n【内緒話】加恋 → あなた\n返事';
 const relay='【みんなへの伝言】預かった原文\n原文';
 const html=nichijoHTML(post(...[secret,relay].map(text=>({type:'paragraph',text,nichijo:{v:1,parts:[part(text,'karen','rose',2)]}}))));
 assert.match(html,/あなた → 加恋/);assert.match(html,/加恋 → あなた/);
 assert.match(html,/nichijo-bubble">返事/);assert.match(html,/伝言】預かった原文/);assert.match(html,/原文<\/div>/);
});

test('前書き、伝言原文、加恋の発言を別々に編集しても、発言だけを同じ色で表示する',()=>{
 const intro=turn('加恋\n変更前','karen','lilac');
 intro.text='筆者の前書きです。\n加恋のことを書きました。';
 const relay={type:'paragraph',text:'【みんなへの伝言】預かった原文\nお花見について話してください。'};
 const first={type:'paragraph',text:'加恋\n桜の下で会いたいです。'};
 const data=post(intro,relay,first,turn('Violet\nいいね！','violet','rose'),turn('加恋\n明日はどう？','karen','lilac'));
 const before=structuredClone(data);
 for(const html of [nichijoHTML(data),nichijoHTML(data,Infinity,true),timelineHTML(data,'/'),timelineHTML(data,'/',true)]){
  assert.equal((html.match(/class="nichijo-bubble"/gu)||[]).length,3);
  assert.match(html,/<p>筆者の前書きです。\n加恋のことを書きました。<\/p>/u);
  assert.match(html,/<p>【みんなへの伝言】預かった原文\nお花見について話してください。<\/p>/u);
  assert.match(html,/data-bubble="lilac"><(?:a|span) class="nichijo-face nichijo-karen"[^]*?<strong>加恋<\/strong><div class="nichijo-bubble">桜の下で会いたいです。<\/div>/u);
  assert.equal(html.split(first.text.slice(3)).length,2);
 }
 assert.deepEqual(data,before);
});
test('伝言原文と加恋の発言が同じ本文欄に残っても原文はそのまま、発言だけを復元する',()=>{
 const heading='【みんなへの伝言】預かった原文\n';
 const prompt='桜🌸について\n<みんな>に聞きたいです。';
 const text=heading+prompt+'\n加恋\n満開だそうです。';
 const next=turn('加恋\n行きたいですね。','karen','lilac');
 const data=post({type:'paragraph',text},turn('Violet\n行こうよ！','violet','rose'),next);
 for(const html of [nichijoHTML(data),nichijoHTML(data,Infinity,true),timelineHTML(data,'/'),timelineHTML(data,'/',true)]){
  assert.match(html,/<p>【みんなへの伝言】預かった原文\n桜🌸について\n&lt;みんな&gt;に聞きたいです。<\/p><div class="nichijo-turn" data-bubble="lilac">/u);
  assert.match(html,/<strong>加恋<\/strong><div class="nichijo-bubble">満開だそうです。<\/div>/);
  assert.equal((html.match(/満開だそうです。/g)||[]).length,1);
  assert.equal((html.match(/class="nichijo-bubble"/g)||[]).length,3);
 }
 const older=turn('加恋\n昔の発言','karen','dusk');
 older.text=text;
 assert.match(nichijoHTML(post(older)),/data-bubble="dusk"/);
 const clipped=nichijoHTML(data,Array.from(heading+prompt+'\n加恋\n満開').length);
 assert.match(clipped,/満開…/);assert.doesNotMatch(clipped,/行こう/);
 assert.equal(nichijoHTML(post({type:'paragraph',text})),null);
 for(const value of [text+'\n加恋\n別の行',heading+'桜\n加恋\n',heading+'桜\nViolet\n春です。',heading+'桜\n加恋\n\n別の段落']){
  const html=nichijoHTML(post({type:'paragraph',text:value},next));
  assert.equal((html.match(/class="nichijo-bubble"/g)||[]).length,1);
 }
});
test('文字数が変わっても本文を復元し、引用・絵文字・改行・一緒に話した人を壊さない',()=>{
 const quote='春です🌸',relay='【みんなへの伝言】預かった原文\n'+quote+'\n加恋\n短い返事';
 const b={type:'paragraph',text:relay+'を長くしました。',nichijo:{v:1,parts:[part(relay,'karen','dusk',Array.from(quote).length)]}};
 const text=turn('Violet\n変更前','violet','sky');
 text.text='Violet\n追加した行\n続き🌸<script>危険</script>';
 const pair=turn('加恋・美都理\nえっ？','karen','white');pair.text='加恋・美都理\nええーっ！？';
 const html=nichijoHTML(post(b,text,pair));
 assert.match(html,/春です🌸<\/div><strong>加恋/);
 assert.match(html,/短い返事を長くしました。/);
 assert.match(html,/data-bubble="sky"/);assert.match(html,/追加した行\n続き🌸&lt;script&gt;/);
 assert.doesNotMatch(html,/<script>/);assert.match(html,/nichijo-chorus/);
});
test('会話情報を失った場合は明示した発言だけを復元し、通常記事・見出し・引用は維持する',()=>{
 const raw={type:'paragraph',text:'加恋\nこんにちは'};
 const forced={type:'paragraph',text:'【発言】加恋\nこんにちは'};
 assert.equal(nichijoHTML(post(raw)),null);
 assert.equal(nichijoHTML({...post(forced),tags:[]}),null);
 const html=nichijoHTML(post(forced,raw,{...raw,type:'quote'},{...raw,type:'heading'}));
 assert.equal((html.match(/class="nichijo-bubble"/g)||[]).length,1);
 assert.match(html,/<strong>加恋<\/strong><div class="nichijo-bubble">こんにちは/);
 assert.match(html,/<p>加恋\nこんにちは<\/p>/);
 assert.doesNotMatch(html,/【発言】/);
 const marked=turn('加恋\n元の台詞');
 for(const body of ['加恋さん\n例文','加恋：例文','加恋\n\n例文','加恋\n','誰か\n例文','前書き\n加恋\n例文']){
  const other=nichijoHTML(post(marked,{type:'paragraph',text:body}));
  assert.equal((other.match(/class="nichijo-bubble"/g)||[]).length,1);
  assert(other.includes(body));
 }
});
test('結合済みの発言の長さが変わったら元の人数と名前を照合する。曖昧なら文章をそのまま残す',()=>{
 const a='加恋\n春だね。',b='美都理\nいいね。';
 const j={type:'paragraph',text:a+'桜だよ。\n\n'+b,nichijo:{v:1,parts:[part(a),part(b,'midori','lime')]}};
 const html=nichijoHTML(post(j));
 assert.equal((html.match(/class="nichijo-bubble"/g)||[]).length,2);
 assert.match(html,/春だね。桜だよ。/);assert.match(html,/data-bubble="lime"/);
 j.text+='\n\nRouge\n本文に含まれる名前';
 const plain=nichijoHTML(post(j));assert(plain.includes(j.text));assert.doesNotMatch(plain,/nichijo-bubble/);
});
