import test from 'node:test';
import assert from 'node:assert/strict';
import {portraitMixer} from './portrait.js';

function rig(){
 const map=Object.fromEntries(['neutral','happy','Fcl_BRW_Joy','Fcl_EYE_Fun','Fcl_MTH_Fun','Fcl_MTH_Joy','Fcl_EYE_Joy','Fcl_ALL_Joy','aa','sad','angry','relaxed','blink','blinkRight','lookLeft'].map(name=>[name,{weight:0}]));
 const drive=()=>{map.happy.weight=.3;map.aa.weight=.15;map.blink.weight=.9;map.blinkRight.weight=.8;map.lookLeft.weight=.55};
 const mixer=portraitMixer({expressionMap:map});
 return {mixer,map,drive,slot:name=>mixer.list.find(x=>x.name===name).id};
}

test('未設定・解除時は自動、手動では目線とまばたきに干渉しない',()=>{
 const {mixer,map,drive,slot}=rig();
 assert.ok(!mixer.list.some(x=>x.name.startsWith('blink')||x.name.startsWith('look')));
 drive();mixer.apply();assert.equal(map.happy.weight,0);assert.ok(map.Fcl_MTH_Fun.weight>0);
 mixer.set([0,slot('Fcl_BRW_Joy'),30,slot('Fcl_EYE_Fun'),35,slot('Fcl_MTH_Fun'),30,slot('neutral'),100]);
 for(let i=0;i<540;i++){
  drive();mixer.apply();
  assert.deepEqual([map.neutral,map.Fcl_BRW_Joy,map.Fcl_EYE_Fun,map.Fcl_MTH_Fun].map(x=>x.weight),[1,.3,.35,.3]);
  assert.deepEqual([map.happy,map.aa,map.blink,map.blinkRight,map.lookLeft].map(x=>x.weight),[0,0,.9,.8,.55]);
 }
 mixer.set([]);drive();mixer.apply();assert.equal(map.Fcl_EYE_Fun.weight,0);assert.equal(map.happy.weight,0);assert.ok(map.Fcl_MTH_Fun.weight>0);
});
test('負値・強調・自動の混合と中立の表情を再現する',()=>{
 const {mixer,map,drive,slot}=rig();
 mixer.set([50,slot('aa'),30,slot('Fcl_BRW_Joy'),-100,slot('Fcl_EYE_Fun'),200]);
 for(let i=0;i<4;i++){
  drive();mixer.apply(13.7);
  assert.ok(Math.abs(map.aa.weight-.375)<1e-6);
  assert.equal(map.Fcl_BRW_Joy.weight,-1);assert.equal(map.Fcl_EYE_Fun.weight,2);
 }
 mixer.set([0]);drive();mixer.apply();assert.equal(map.happy.weight,0);assert.equal(map.Fcl_EYE_Fun.weight,0);
});
test('表情を持たないモデルと登録順が異なるモデルに対応する',()=>{
 const empty=portraitMixer(null,[0,2,30]);empty.apply();assert.deepEqual(empty.list,[]);
 const a=portraitMixer({expressionMap:{z:{},a:{}}}),b=portraitMixer({expressionMap:{a:{},z:{}}});
 assert.deepEqual(a.list,b.list);
});

test('目を細めず、眉に少し遅れて口角が動く。停止と一周後は元の表情',()=>{
 const {mixer,map,drive,slot}=rig();
 const baseline=[0,slot('neutral'),100,slot('Fcl_BRW_Joy'),30,slot('Fcl_EYE_Fun'),35,slot('Fcl_MTH_Fun'),30];
 mixer.set(baseline);
 const frame=(t,p={})=>{
  drive();mixer.apply(t,p);
  assert.equal(map.happy.weight,0);assert.equal(map.relaxed.weight,0);
  assert.equal(map.Fcl_EYE_Fun.weight,.35);assert.equal(map.Fcl_EYE_Joy.weight,0);
  assert.equal(map.blink.weight,.9);assert.equal(map.lookLeft.weight,.55);
  return [map.Fcl_BRW_Joy.weight,map.Fcl_MTH_Fun.weight];
 };
 const start=frame(0);
 assert.deepEqual(start,[.3,.3]);
 assert.ok(frame(.32)[0]>.3);assert.equal(frame(.32)[1],.3);
 assert.ok(frame(1)[1]>.36);assert.ok(frame(7.5)[1]<.25);
 const same=frame(1);frame(4);assert.deepEqual(frame(1),same);
 assert.deepEqual(frame(18),start);assert.deepEqual(frame(13.7),start);
 assert.deepEqual(frame(1,{still:true}),start);
 mixer.set([...baseline,65535,0]);assert.deepEqual(frame(1),start);
 mixer.set([...baseline,65535,100]);assert.ok(frame(1)[0]>same[0]);
 assert.equal(frame(1,{d:{smile:'off'}})[1],.3);
 mixer.set([]);drive();mixer.apply(1);assert.equal(map.Fcl_BRW_Joy.weight,.135);
});
test('自動の笑顔が混ざっても手動の目元は保ち、口と眉のJoyは連続値を使える',()=>{
 const {mixer,map,drive,slot}=rig();
 for(const name of ['happy','Fcl_ALL_Joy','Fcl_EYE_Joy'])assert.ok(mixer.list.find(x=>x.name===name).binary);
 for(const name of ['Fcl_BRW_Joy','Fcl_MTH_Joy'])assert.ok(!mixer.list.find(x=>x.name===name).binary);
 mixer.set([100,slot('neutral'),100,slot('Fcl_MTH_Fun'),30]);
 drive();mixer.apply(1);assert.equal(map.happy.weight,0);assert.ok(map.Fcl_MTH_Fun.weight>.3);
 mixer.set([0,slot('Fcl_MTH_Joy'),26,slot('Fcl_EYE_Joy'),40]);
 drive();mixer.apply(13.7);assert.equal(map.Fcl_MTH_Joy.weight,.26);assert.equal(map.Fcl_EYE_Joy.weight,0);
 mixer.set([0,slot('Fcl_EYE_Joy'),100]);drive();mixer.apply(1);assert.equal(map.Fcl_EYE_Joy.weight,1);
 mixer.set([0]);drive();mixer.apply(1);assert.equal(map.Fcl_MTH_Fun.weight,0);
});

test('通常は唇を閉じ、保存した開きは2回だけ。閉口指定と静止を尊重する',()=>{
 const {mixer,map,drive,slot}=rig();
 mixer.set([0,slot('aa'),35,slot('Fcl_MTH_Joy'),26,slot('Fcl_MTH_Fun'),30,slot('neutral'),100]);
 const frame=(t,p={})=>{
  drive();mixer.apply(t,p);
  assert.equal(map.Fcl_EYE_Joy.weight,0);assert.equal(map.happy.weight,0);
  assert.ok(map.Fcl_MTH_Fun.weight>.2);
  return [map.aa.weight,map.Fcl_MTH_Joy.weight];
 };
 let frames=0,rises=0,last=false;
 for(let i=0;i<540;i++){
  const [vowel,smile]=frame(i/30);
  const open=vowel>0;
  assert.equal(open,smile>0);
  if(open)frames++;
  if(open&&!last)rises++;
  last=open;
 }
 assert.ok(frames>35&&frames<60);assert.equal(rises,2);
 assert.deepEqual(frame(13.7),[.35,.26]);
 assert.deepEqual(frame(13.7,{d:{mouth:'closed'}}),[0,0]);
 assert.deepEqual(frame(2,{still:true}),[.35,.26]);
 assert.deepEqual(frame(18),[0,0]);
});
test('いつもの表情の小さな開きと強さ0％、明示した目のJoyを区別する',()=>{
 const {mixer,map,drive,slot}=rig();
 for(const setting of [[],[0,slot('neutral'),100,slot('Fcl_MTH_Fun'),30]]){
  mixer.set(setting);drive();mixer.apply(13.7);assert.ok(map.aa.weight>.1);
  drive();mixer.apply(5);assert.equal(map.aa.weight,0);
 }
 mixer.set([0,slot('happy'),100]);drive();mixer.apply(0);assert.equal(map.happy.weight,1);
 mixer.set([0]);drive();mixer.apply(13.7);assert.equal(map.aa.weight,0);
});

test('視線の設定は未指定で40％。指定した0％、100％、眉と口元の強さを区別する',()=>{
 const {mixer,map,drive,slot}=rig();
 const base=[0,slot('neutral'),100,slot('Fcl_MTH_Fun'),30];
 for(const n of [0,1,40,68,100]){
  mixer.set([...base,65534,n,65535,0]);drive();mixer.apply(1);
  assert.equal(mixer.glance,n/100);
  assert.equal(map.Fcl_MTH_Fun.weight,.3);
 }
 for(const data of [[],base,[...base,65535,10]]){mixer.set(data);assert.equal(mixer.glance,.4)}
});
