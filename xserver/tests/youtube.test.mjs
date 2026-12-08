import test from 'node:test';
import assert from 'node:assert/strict';
import {publicBlockHTML,timelineHTML,blockHTML,listExcerpt} from '../ui/timeline.js';

const id='aB-12_efg34';
const url='https://www.youtube.com/watch?v='+id;
const para=text=>({type:'paragraph',text});
const sample=(...blocks)=>({id:'1',title:'',tags:[],blocks});
const card=(p,admin=false)=>timelineHTML(p,'/?post=1',admin);
const count=html=>(html.match(/<iframe /g)||[]).length;

test('文章末尾のURLをタイムライン・個別記事の同じ位置で再生できる',()=>{
 const b=para('本文1\n本文2\n\n'+url);
 for(const html of [card(sample(b)),publicBlockHTML(b)]){
  assert.equal(count(html),1);
  assert.ok(html.includes('<p>本文1\n本文2\n</p><div class="post-video">'));
  assert.ok(html.includes('src="https://www.youtube.com/embed/'+id+'?playsinline=1"'));
  assert.ok(html.includes('href="'+url+'"'));
  assert.match(html,/loading="lazy".*allowfullscreen/);
  assert.doesNotMatch(html,/autoplay|<p>https:/);
 }
 assert.equal(listExcerpt(sample(b)),b.text);
 assert.equal(count(card(sample(b),true)),0);
 assert.equal(count(blockHTML(b)),0);
});
test('共有URL・ショート・ライブ・時刻指定・スマホ用リンクを安全に正規化',()=>{
 for(const [raw,start] of [
  ['https://youtu.be/'+id+'?si=abc&t=1m23s',83],
  ['https://www.youtube.com/shorts/'+id,0],
  ['https://youtube.com/live/'+id+'?feature=share',0],
  ['http://m.youtube.com/watch?ab=1&v='+id+'#t=2h5s',7205],
  ['https://music.youtube.com/watch?v='+id+'&list=abcd',0],
  ['https://www.youtube-nocookie.com/embed/'+id+'?start=90',90],
  [url+'&autoplay=1&start=abc',0]
 ]){
  const html=publicBlockHTML(para(raw));
  assert.equal(count(html),1);
  assert.ok(html.includes('src="https://www.youtube.com/embed/'+id+'?playsinline=1'+(start?'&amp;start='+start:'')+'"'));
 }
});
test('リンク名・本文のHTML文字、句読点、複数動画、画像を保持',()=>{
 const link={type:'link',text:'<歌> & "音"',url};
 for(const html of [card(sample(link)),publicBlockHTML(link)]){
  assert.equal(count(html),1);
  assert.match(html,/&lt;歌&gt; &amp; &quot;音&quot; をYouTubeで見る/);
  assert.doesNotMatch(html,/<歌>/);
 }
 const p=sample(para('冒頭\n'+url+'\n間の文章\nhttps://youtu.be/'+id+'。\n末尾'),{type:'image',src:'/p.jpg'});
 assert.equal(count(card(p)),2);
 assert.match(card(p),/<p>冒頭<\/p>.*<p>間の文章<\/p>.*<p>。\n末尾<\/p>.*<img/s);
});
test('別ドメイン・不正ID・動画以外・別URLに含まれた文字列を埋め込まない',()=>{
 for(const raw of ['https://www.youtube.com.example.org/watch?v='+id,'https://youtu.be@evil.example/'+id,
 'https://evil.example/?url='+url,url+'A',url.slice(0,-1),'https://www.youtube.com/playlist?list='+id,
 'https://youtube.com:8080/watch?v='+id,'javascript:alert(1)','https://www.youtube.com/watch?v=%3Cscript%3E',
 'https://youtube.com/redirect?q='+url,'https://www.youtube.com/@user','https://example.com/']){
  assert.equal(count(publicBlockHTML(para(raw))),0,raw);
  assert.equal(count(card(sample({type:'link',url:raw,text:'見出し'}))),0,raw);
 }
 assert.match(publicBlockHTML({type:'link',text:'外部',url:'https://example.com/'}),/href="https:\/\/example.com\/".*>外部<\/a>/);
});
test('400字を超えた先の動画は個別記事で表示、キャラクター紹介は全文と直リンクを維持',()=>{
 const b=para('あ'.repeat(401)+'\n'+url+'\n末尾');
 assert.equal(count(card(sample(b))),0);
 assert.equal(count(publicBlockHTML(b)),1);
 const html=card({...sample(b),work:{role:'work'},characterWork:{name:'紹介',url:'/exhibitions/1?character=1'}});
 assert.equal(count(html),1);
 assert.ok(html.includes('<p><a href="/exhibitions/1?character=1">末尾</a></p>'));
 assert.doesNotMatch(html,/続きを読む/);
});
