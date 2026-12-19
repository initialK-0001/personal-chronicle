import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const js=readFileSync(process.env.ADMIN_JS || new URL('../ui/admin.js',import.meta.url),'utf8');
const conversation={id:'14',visibility:'private',date:null,tags:['自動日常系'],blocks:[
 {type:'link',url:'https://example.org/'},
 {type:'paragraph',id:'nichijo-abcdef012-1-1',text:'加恋\nこんにちは'}
]};
function fixture(post=conversation){
 const node=()=>({classList:{add(){},remove(){}},dataset:{},setAttribute(){},addEventListener(){},replaceChildren(...items){this.children=items;}});
 const actions=node(),dialog={...node(),close(){this.open=false;}};
 const calls=[],nodes={'#detailActions':actions,'#detail':dialog,'#detailLabel':node(),'#detailContent':node(),'#closeDetail':node(),'#saveState':node(),'#connection':node()};
 const ctx={document:{createElement:node},$:k=>nodes[k],openDetail:()=>{dialog.open=true;},openEditor:{},ready:true,
  state:{posts:[post]},etag:{14:3,16:9},queued:Promise.resolve(),dirty:false,uploading:false,editing:null,conflict:false,
  editVersion:0,clearTimeout(){},saveTimer:0,render(){ctx.rendered=true;},message(){},requestAPI:async(path,opts)=>{
   calls.push([path,JSON.parse(opts.body)]);return {state:{posts:[{...post,visibility:'public'}]},etag:{14:4}};
  }};
 vm.runInNewContext(js.slice(js.indexOf('function persist('),js.indexOf('function collect('))+
  js.slice(js.indexOf('function isRoomDraft('),js.indexOf('async function confirmTrash(')),ctx);
 ctx.attachPostActions({before(b){ctx.button=b;}},post);
 return {ctx,calls,actions,dialog};
}
test('日常系の非公開記事だけ。タグだけの投稿、見本、公開記事、ゴミ箱には出さない',()=>{
 for(const variant of [{sample:true},{visibility:'public'},{visibility:'trash'},{blocks:[{type:'paragraph',text:'あ'}]}])
  assert.equal(fixture({...conversation,...variant}).ctx.button,undefined);
 assert.equal(fixture({...conversation,blocks:[{type:'paragraph',nichijo:{v:1,parts:[]}}]}).ctx.button.textContent,'公開する');
 assert.equal(fixture({...conversation,date:'2026-11-02'}).ctx.button.textContent,'再公開する');
});
test('プレビューとキャンセルでは送信せず、二重操作でも確認した記事の版だけを一度公開する',async()=>{
 const {ctx,actions,calls,dialog}=fixture();
 ctx.button.onclick();assert.equal(dialog.open,true);
 actions.children[1].onclick();assert.equal(dialog.open,false);assert.equal(calls.length,0);
 ctx.button.onclick();
 const confirm=actions.children[2];await Promise.all([confirm.onclick(),confirm.onclick()]);
 assert.deepEqual(calls,[['/api/state',{action:'release',post:null,id:'14',etag:{14:3}}]]);
 assert.equal(dialog.open,false);assert.equal(ctx.rendered,true);assert.equal(ctx.dirty,false);
});
test('確認後に下書きが差し替わると、別の内容や版を公開しない',async()=>{
 for(const stale of ['revision','removed','server']){
  const {ctx,actions,calls,dialog}=fixture();ctx.button.onclick();
  if(stale==='revision')ctx.etag['14']=4;
  if(stale==='removed')ctx.state.posts=[];
  if(stale==='server')ctx.requestAPI=async()=>{ctx.conflict=true;throw Error('競合');};
  await actions.children[2].onclick();
  assert.equal(calls.length,0);assert.equal(dialog.open,true);
  assert.match(actions.children[0].textContent,/公開しませんでした/);
  assert.equal(actions.children[2].textContent,'再読み込み');
  assert.equal(ctx.dirty,false);assert.equal(ctx.rendered,undefined);
 }
});
