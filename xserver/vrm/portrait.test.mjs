import test from 'node:test';
import assert from 'node:assert/strict';
import {portraitMixer} from './portrait.js';

function rig(){
 const map=Object.fromEntries(['neutral','happy','Fcl_BRW_Joy','Fcl_EYE_Fun','Fcl_MTH_Fun','aa','sad','angry','relaxed','blink','blinkRight','lookLeft'].map(name=>[name,{weight:0}]));
 const drive=()=>{map.happy.weight=.3;map.aa.weight=.15;map.blink.weight=.9;map.blinkRight.weight=.8;map.lookLeft.weight=.55};
 const mixer=portraitMixer({expressionMap:map});
 return {mixer,map,drive,slot:name=>mixer.list.find(x=>x.name===name).id};
}

test('未設定・解除時は自動、手動では目線とまばたきに干渉しない',()=>{
 const {mixer,map,drive,slot}=rig();
 assert.ok(!mixer.list.some(x=>x.name.startsWith('blink')||x.name.startsWith('look')));
 drive();mixer.apply();assert.equal(map.happy.weight,.3);
 mixer.set([0,slot('Fcl_BRW_Joy'),30,slot('Fcl_EYE_Fun'),35,slot('Fcl_MTH_Fun'),30,slot('neutral'),100]);
 for(let i=0;i<540;i++){
  drive();mixer.apply();
  assert.deepEqual([map.neutral,map.Fcl_BRW_Joy,map.Fcl_EYE_Fun,map.Fcl_MTH_Fun].map(x=>x.weight),[1,.3,.35,.3]);
  assert.deepEqual([map.happy,map.aa,map.blink,map.blinkRight,map.lookLeft].map(x=>x.weight),[0,0,.9,.8,.55]);
 }
 mixer.set([]);drive();mixer.apply();assert.equal(map.Fcl_EYE_Fun.weight,0);assert.equal(map.happy.weight,.3);
});
test('負値・強調・自動の混合と中立の表情を再現する',()=>{
 const {mixer,map,drive,slot}=rig();
 mixer.set([50,slot('happy'),30,slot('Fcl_BRW_Joy'),-100,slot('Fcl_EYE_Fun'),200]);
 for(let i=0;i<4;i++){
  drive();mixer.apply();
  assert.ok(Math.abs(map.happy.weight-.45)<1e-6);
  assert.equal(map.Fcl_BRW_Joy.weight,-1);assert.equal(map.Fcl_EYE_Fun.weight,2);
 }
 mixer.set([0]);drive();mixer.apply();assert.equal(map.happy.weight,0);assert.equal(map.Fcl_EYE_Fun.weight,0);
});
test('表情を持たないモデルと登録順が異なるモデルに対応する',()=>{
 const empty=portraitMixer(null,[0,2,30]);empty.apply();assert.deepEqual(empty.list,[]);
 const a=portraitMixer({expressionMap:{z:{},a:{}}}),b=portraitMixer({expressionMap:{a:{},z:{}}});
 assert.deepEqual(a.list,b.list);
});
