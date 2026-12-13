import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const code=readFileSync(process.env.EDITOR_UNDER_TEST||new URL('../ui/admin.js',import.meta.url),'utf8');
function fixture(){
 const nodes=new Map(),actions=[];
 const ctx={
  editing:{blocks:[{id:'first',type:'paragraph',text:'加恋\n桜です。',nichijo:{v:1,parts:[['karen','lilac',7,0]]}},
     {id:'image',type:'image',src:'sample'},{id:'last',type:'paragraph',text:'おしまい'}],tags:['自動日常系']},
  activeIndex:1,uploading:false,saves:0,draws:0,
  textBlock:text=>({id:'new',type:'paragraph',text}),
  collect(){ctx.saves++;},drawWriting(){ctx.draws++;},message(msg){ctx.msg=msg;},
  Option:class {constructor(label,value){Object.assign(this,{label,value});}},
  document:{createElement:()=>({setAttribute(){},add(o){this.value??=o.value;}})},
  $(q){if(!nodes.has(q))nodes.set(q,{parentElement:{style:{}},before(...args){for(const item of args)nodes.set('#'+item.id,item);},focus(){ctx.focus=q;},scrollIntoView(){}});return nodes.get(q);},
  $$:()=>ctx.editing.blocks.map((b,i)=>({dataset:{index:String(i)},querySelector(q){return q==='.piececontrols'?{style:{},prepend(...items){actions[i]=items;}}:null;}}))
 };
 vm.runInNewContext(code.slice(code.indexOf('function addParagraph('),code.indexOf('function captureInsertion(')),ctx);
 ctx.showParagraphTools();
 return {ctx,nodes,actions};
}
test('本文を追加。前後と先頭・末尾の全位置で独立した欄ができ、元の画像・文章・会話情報は変わらない',()=>{
 for(const [where,n] of [['before',1],['after',2],['first',0],['last',3]]){
  const {ctx,nodes}=fixture(),prev=structuredClone(ctx.editing.blocks);
  const select=nodes.get('#paragraphWhere');select.value=where;
  nodes.get('#addText').onclick();
  assert.equal(ctx.saves,1);assert.equal(ctx.draws,1);assert.equal(ctx.activeIndex,n);
  assert(ctx.focus.includes('data-index="'+n+'"'));assert.equal(select.value,'after');
  assert.deepEqual(ctx.editing.blocks.splice(n,1)[0],{id:'new',type:'paragraph',text:''});
  assert.deepEqual(ctx.editing.blocks,prev);
 }
});
test('移動モードの各ボタンも対象の欄の直前・直後へ追加できる',()=>{
 for(const i of [0,1,2])for(const offset of [0,1]){
  const {ctx,actions}=fixture();
  actions[i][offset].onclick();
  assert.equal(ctx.editing.blocks[i+offset].id,'new');
  assert.equal(ctx.saves,1);
 }
});
test('画像の読み込み中と既存の保存上限では本文を壊さない',()=>{
 const {ctx,nodes,actions}=fixture();
 ctx.uploading=true;nodes.get('#addText').onclick();actions[1][1].onclick();
 assert.equal(ctx.editing.blocks.length,3);ctx.uploading=false;
 ctx.editing.blocks.length=300;nodes.get('#addText').onclick();
 assert.equal(ctx.saves,0);assert.match(ctx.msg,/300/);
});
