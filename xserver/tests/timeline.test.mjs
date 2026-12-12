import test from 'node:test';
import assert from 'node:assert/strict';
import {timelineHTML,listExcerpt,blockHTML,matchesAdminView,compareAdminPosts,adminPostDate} from '../ui/timeline.js';
const post={id:'1',title:'',tags:[],blocks:[{type:'paragraph',text:'最初\n\n次の行'},{type:'heading',text:'見出し'},{type:'paragraph',text:'本文'}]};
test('一覧と個別本文で改行・空行・ブロックの境界を保持',()=>{assert.equal(listExcerpt(post),'最初\n\n次の行\n見出し\n本文');assert.match(timelineHTML(post,'/?post=1'),/<p>最初\n\n次の行\n見出し\n本文<\/p>/);assert.match(blockHTML(post.blocks[0]),/最初\n\n次の行/)});
test('画像なしも400文字まで 絵文字を壊さない',()=>{const p={...post,blocks:[{type:'paragraph',text:'👨‍👩‍👧‍👦'.repeat(401)}]};assert.equal(listExcerpt(p),'👨‍👩‍👧‍👦'.repeat(400));assert.doesNotMatch(timelineHTML(p,'/'),/<img|NoImage/)});
test('画像1枚の短文は画像を表示 管理操作は高さ制限の外',()=>{const p={...post,title:'記事',blocks:[...post.blocks,{type:'image',src:'/photo.png'}]};const html=timelineHTML(p,'/',true);assert.equal((html.match(/<img /g)||[]).length,1);assert.match(html,/<\/div><\/div><div class="post-management">/);assert.match(timelineHTML({...p,title:''},'/'),/<figure><img/)});

test('管理の分類は下書きと公開済みの現在の内容で判定する',()=>{
 const image={type:'image',src:'/photo.png'};
 for(const visibility of ['private','public']){
  const room={...post,visibility,exhibition:[],hubThumbnail:'https://vroid-hub.pximg.net/cover.png',blocks:[{type:'link',text:'VRoid Hubで見る'}]};
  assert.ok(matchesAdminView(room,'works'));assert.ok(matchesAdminView(room,'images'));assert.ok(!matchesAdminView(room,'articles'));
  assert.ok(!matchesAdminView({...room,tags:['ポーズ']},'works'));
  assert.ok(matchesAdminView({...post,work:{role:'version'}},'works'));
  assert.ok(matchesAdminView({...post,visibility,blocks:[{type:'heading',text:'本文'}]},'articles'));
  assert.ok(!matchesAdminView({...post,visibility,blocks:[]},'articles'));
  assert.ok(!matchesAdminView({...post,visibility,blocks:[...post.blocks,image]},'articles'));
  assert.ok(matchesAdminView({...post,visibility,blocks:[image]},'images'));
  assert.ok(!matchesAdminView({...post,visibility,hubThumbnail:null},'images'));
 }
});
test('下書きの作成日時と初出公開日時を混在させ 同時刻はIDの降順',()=>{
 const posts=[
  {id:'3',date:'2026-11-29T20:00:00Z',createdAt:'2026-01-01T00:00:00Z'},
  {id:'10',createdAt:'2026-11-29T20:00:00Z'},
  {id:'1',date:'2026-11-30T10:00:00Z',updatedAt:'2026-12-01T10:00:00Z'},
  {id:'2',createdAt:'2026-12-01T01:00:00Z'}];
 assert.deepEqual(posts.sort(compareAdminPosts).map(p=>p.id),['2','1','10','3']);
 assert.equal(adminPostDate(posts[2]),'2026-11-29T20:00:00Z');
});
test('管理だけに公開状態のサインと日時を出す',()=>{
 const draft={...post,visibility:'private',createdAt:'2026-11-30T16:23:00Z'};
 assert.match(timelineHTML(draft,'/admin',true),/status-draft">下書き/);
 assert.match(timelineHTML(draft,'/admin',true),/2026\/12\/01 01:23/);
 assert.match(timelineHTML({...draft,date:draft.createdAt},'/admin',true),/status-private">非公開/);
 assert.match(timelineHTML({...draft,visibility:'public'},'/admin',true),/status-public">公開済み</);
 assert.match(timelineHTML({...draft,visibility:'public',hasUnpublishedChanges:true},'/admin',true),/公開済み（未反映の下書きあり）/);
 assert.doesNotMatch(timelineHTML(draft,'/'),/admin-post-status|01:23/);
});

test('先頭・末尾の改行と連続空白を保持し 400文字目までを表示',()=>{
 const blocks=[{type:'paragraph',text:'\r\n  前\r中\n\n後\n'},{type:'paragraph',text:''},{type:'quote',text:'末尾  '}];
 assert.equal(listExcerpt({...post,blocks}),'\r\n  前\r中\n\n後\n\n\n末尾  ');
 assert.equal(listExcerpt({...post,blocks:[{type:'paragraph',text:'あ'.repeat(399)},{type:'paragraph',text:'終次'}]}),'あ'.repeat(399)+'\n終');
});

test('冒頭画像や末尾リンクの編集用空ブロックを抜粋の改行にしない',()=>{
 const blocks=[{type:'paragraph',text:''},{type:'image',src:'/a.png'},{type:'paragraph',text:'前\n\n後'.repeat(102)},{type:'link',text:'外部サイト',url:'https://example.test/'},{type:'paragraph',text:''}];
 assert.equal(listExcerpt({...post,blocks}),'前\n\n後'.repeat(100));
});

const intro={
 ...post,title:'別名の紹介',work:{role:'work',character:'vroid-13-21'},
 characterWork:{name:'キャラクター',url:'/exhibitions/13?character=20'},
 blocks:[{type:'image',src:'/first.png'},{type:'paragraph',text:'あ'.repeat(401)+'\n\n最後まで'},
  {type:'heading',text:'<見出し>'},{type:'image',src:'/second.png'},{type:'link',url:'https://example.test/'}]
};
test('公開のキャラクター紹介は全文を表示し、タイトル・本文・全画像から統合先へ直行',()=>{
 const html=timelineHTML(intro,'/?post=1');
 assert.ok(html.includes('あ'.repeat(401)+'\n\n最後まで\n&lt;見出し&gt;\nhttps://example.test/'));
 assert.doesNotMatch(html,/readmore|続きを読む|投稿全体を見る|…|has-thumbnail|<見出し>/);
 assert.match(html,/data-destination="\/exhibitions\/13\?character=20"/);
 assert.equal(html.split('href="'+intro.characterWork.url+'"').length-1,4);
 assert.equal((html.match(/<img /g)||[]).length,2);
 assert.match(html,/href="\/\?post=1#comments"/);
 const plain=timelineHTML({...intro,title:'',blocks:post.blocks},'/?post=1');
 assert.match(plain,/キャラクター<\/a><\/h2>/);
 assert.match(plain,/最初\n\n次の行\n見出し\n本文/);
 assert.doesNotMatch(plain,/<img/);
});
test('管理・未紐づけの作品・バージョン・関連投稿には通常の省略表示と投稿リンクを維持',()=>{
 for(const other of [{...intro,characterWork:undefined},{...intro,work:{role:'version'}},{...intro,work:{role:'related'}},{...intro,work:null}]){
  const html=timelineHTML(other,'/?post=1');
  assert.match(html,/readmore/);assert.match(html,/data-destination="\/\?post=1"/);
  assert.doesNotMatch(html,/最後まで|character-intro/);
 }
 const admin=timelineHTML(intro,'/admin?post=1',true);
 assert.match(admin,/data-edit="1"/);assert.match(admin,/readmore/);
 assert.doesNotMatch(admin,/character-intro|最後まで/);
});
test('紐付けた全員を作品にリンクし、投稿への導線を残す',()=>{
 const p={...post,id:'legacy-40',postCharacters:[
   {root:'2',name:'花 & 空',url:'/exhibitions/1?character=11'},
   {root:'vroid-1-12',name:'海',url:'/exhibitions/1?character=12'},
   {name:'不明',url:'javascript:invalid'}
 ]};
 const html=timelineHTML(p,'/old/40');
 assert.match(html,/href="\/exhibitions\/1\?character=11">花 &amp; 空/);
 assert.match(html,/href="\/exhibitions\/1\?character=12">海/);
 assert.doesNotMatch(html,/javascript:/);
 assert.match(html,/href="\/old\/40">投稿を見る/);
 assert.doesNotMatch(timelineHTML(post,'/?post=1'),/post-characters/);
 assert.doesNotMatch(timelineHTML(p,'/admin',true),/post-characters/);
});
