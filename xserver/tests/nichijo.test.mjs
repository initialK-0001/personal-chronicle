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
  assert.match(html,/nichijo-karen" href="\/exhibitions\/3\?character=41"/);
  assert.match(html,/span class="nichijo-face nichijo-midori"/);
  assert.match(html,/data-bubble="pine"/);assert.match(html,/data-bubble="lemon"/);
  assert.match(html,/&lt;春&gt;&amp;🌷/);assert.doesNotMatch(html,/javascript|<春>|<iframe/);
 }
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
