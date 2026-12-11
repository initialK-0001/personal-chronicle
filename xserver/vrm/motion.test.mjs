import test from 'node:test';
import assert from 'node:assert/strict';
import {Object3D,Vector3} from 'three';
import {sequence,shot,poseDriver,duration,direct,gazeDriver} from './motion.js';

test('固定演出と自動の違い、ループ境界と全身・表情カット',()=>{
 for (const mode of ['calm','turn','wave']){
  assert.deepEqual(sequence(mode,()=>1),sequence(mode,()=>0));
 }
 const a=sequence('auto',()=>.1),b=sequence('auto',()=>.9);
 assert.notDeepEqual(a,b);
 assert.deepEqual(shot(0,a),shot(duration,a));
 assert.ok(shot(6,a).scale>1.1&&shot(13,a).scale<.35);
 assert.ok(Math.abs(shot(10.599,a).yaw-shot(3.8,a).yaw)>6.26);
});
test('各演出を通して関節と表情が有効、挨拶と瞬き、腕の上げ下げ',()=>{
 for(const seed of [.1,.9]){
  const nodes={},weights={};
  const vrm={humanoid:{getNormalizedBoneNode:name=>nodes[name]??=new Object3D()},
   expressionManager:{getExpression:()=>true,setValue:(name,v)=>weights[name]=v}};
  const drive=poseDriver(vrm),plan=sequence('auto',()=>seed);
  let raised=false,blink=false;
  for(let n=0;n<=duration*30;n++){
   const t=n/30;drive(t,plan,shot(t,plan).yaw);
   for(const b of Object.values(nodes))assert.ok(Math.abs(b.quaternion.length()-1)<1e-6);
   for(const v of Object.values(weights))assert.ok(v>=0&&v<=1);
   blink ||= weights.blink>.95;
   for(const sign of [1,-1]){
    const key=sign>0?'left':'right',q=nodes[key+'UpperArm'].quaternion;
    const arm=new Vector3(sign,0,0).applyQuaternion(q);
    const forearm=new Vector3(sign,0,0).applyQuaternion(nodes[key+'LowerArm'].quaternion).applyQuaternion(q);
    if(!n||n===duration*30)assert.ok(arm.y<-.85&&forearm.y<-.7);
    if(t>15&&t<17&&forearm.y>.85)raised=true;
   }
  }
  assert.ok(raised&&blink);
 }
});

test('VRM 0.x の座標系でも腕は下を向き、挨拶では上を向く',()=>{
 const nodes={};
 const drive=poseDriver({meta:{metaVersion:'0'},humanoid:{getNormalizedBoneNode:key=>nodes[key]??=new Object3D()}});
 const plan=sequence('wave');
 for(const [time,sign] of [[0,-1],[16,1]]){
  drive(time,plan);
  const forearm=new Vector3(1,0,0).applyQuaternion(nodes.rightLowerArm.quaternion).applyQuaternion(nodes.rightUpperArm.quaternion);
  assert.ok(forearm.y*sign>.73);
 }
});
test('見本のVRMを実際の読み込み処理で解析し、腕・目・ウインクを確認',async()=>{
 const {sample}=await import('./sample.js');
 const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
 const {VRMLoaderPlugin}=await import('@pixiv/three-vrm');
 const loader=new GLTFLoader();
 loader.register(parser=>new VRMLoaderPlugin(parser));
 const {userData:{vrm}}=await loader.parseAsync(sample(),'');
 const bone=name=>vrm.humanoid.getRawBoneNode(name);
 const drive=poseDriver(vrm),plan=sequence('wave');
 const hand=()=>bone('rightHand').getWorldPosition(new Vector3()).y;
 drive(0,plan);vrm.update(0);
 const low=hand();
 drive(12.5,plan);vrm.update(.03);
 assert.ok(vrm.expressionManager.getValue('blinkRight')>.95);
 assert.ok(bone('leftEye').getWorldPosition(new Vector3()).y>1.25);
 drive(16,plan);vrm.update(.03);assert.ok(hand()>low+.38);
});

import {interpret,describe,examples} from '../ui/vrm/direction.js';
test('同じ入力は同じ演出になり、未対応や空欄では既存の演出を維持する',()=>{
 const base=sequence('auto',()=>.2);
 for(const text of ['','　　 ','水族館を背景にしたい']){
  assert.equal(describe(interpret(text)),'');
  assert.equal(direct(base,interpret(text)),base);
 }
 for(const text of Object.values(examples))assert.ok(describe(interpret(text)));
 assert.equal(interpret(examples['元気']).smile,'on');
 assert.equal(interpret(examples['クール']).gaze,'aside');
 assert.equal(interpret(examples['はにかむ']).smile,'end');
 assert.equal(interpret(examples['気だるげ']+'最後に少しだけ微笑む').smile,'end');
 assert.equal(interpret('半目で気だるげ').lids,'half');
 assert.equal(interpret('気だるげ。手を振る').wave,'on');
 assert.equal(interpret('ゆっくり、口は閉じる').mouth,'closed');
});
test('否定の範囲、単独指定、表記揺れを判定する',()=>{
 assert.deepEqual(interpret('笑顔も手振りもウインクもなし'),{smile:'off',wave:'off',wink:'off'});
 assert.deepEqual(interpret('笑顔なしで軽く手を振る'),{smile:'off',wave:'on'});
 assert.deepEqual(interpret('手を振らずにお辞儀'),{wave:'off',bow:'on'});
 assert.deepEqual(interpret('笑顔で手は振らない'),{smile:'on',wave:'off'});
 assert.equal(interpret('元気だが、ｳｨﾝｸはしない').wink,'off');
 assert.equal(interpret('ウインクなし。笑顔でウインク').wink,'off');
 assert.equal(interpret('笑わずに伏し目がち').smile,'off');
 for(const text of ['気だるげ','アンニュイ','媚びない','気だるげなキャラなので、笑顔で媚び媚びするような展示にはしたくないのです。',examples['気だるげ']]){
  const d=interpret(text);
  for(const k of ['smile','wave','wink','bow','tilt'])assert.equal(d[k],'off',text);
 }
});
function rig(){
 const nodes={},weights={};
 const drive=poseDriver({humanoid:{getNormalizedBoneNode:k=>nodes[k]??=new Object3D()},
  expressionManager:{getExpression:()=>true,setValue:(k,v)=>weights[k]=v}});
 return {nodes,weights,drive};
}
test('気だるげでは再生全体、自由視点、固定演出でも笑顔や手振りを出さない',()=>{
 const {nodes,weights,drive}=rig();
 for(const mode of ['auto','calm','wave','turn'])for(const seed of [.1,.9]){
  const plan=direct(sequence(mode,()=>seed),interpret(examples['気だるげ']));
  assert.equal(plan.turn,mode==='turn');
  assert.equal(shot(1,plan).label,'ポートレート');
  assert.equal(shot(16,plan).label,'ポートレート');
  for(const free of [false,true]){
   let initial;
   for(let n=0;n<=duration*30;n++){
    const t=n/30;
    drive(t,plan,shot(t,plan).yaw,free);
    for(const k of ['happy','relaxed','aa','blinkLeft','blinkRight'])assert.equal(weights[k],0);
    if(n===0)initial=nodes.head.rotation.x;
    if(n===390)assert.ok(initial>nodes.head.rotation.x+.11&&weights.blink<.21);
    if(n===540)assert.ok(Math.abs(initial-nodes.head.rotation.x)<1e-6);
    for(const side of [1,-1]){
     const key=side===1?'left':'right';
     const arm=new Vector3(side,0,0).applyQuaternion(nodes[key+'LowerArm'].quaternion).applyQuaternion(nodes[key+'UpperArm'].quaternion);
     assert.ok(arm.y<-.7);
    }
   }
  }
 }
});
test('終盤だけのほほ笑み、切り替え後の表情リセット、瞬き',()=>{
 const {drive,weights}=rig(),base=sequence('wave');
 const run=(s,text)=>drive(s,direct(base,interpret(text)));
 run(13,'悲しげ');assert.ok(weights.sad>0);
 run(13,'不機嫌');assert.ok(weights.angry>0&&!weights.sad);
 run(13,examples['はにかむ']);assert.equal(weights.happy+weights.angry,0);
 run(16,examples['はにかむ']);assert.ok(weights.happy>0);
 run(16,'気だるげ');assert.equal(weights.happy,0);
 run(12.5,examples['元気']);assert.equal(weights.blinkRight,1);
 run(12.5,'気だるげ');assert.equal(weights.blinkRight,0);
 run(2.79,'気だるげ');assert.ok(weights.blink>.98);
 run(16,'');assert.ok(weights.happy>0);
});

test('やる気のなさに薄い悲しみを足す。表情の切替と静止にも対応',()=>{
 const {drive,weights,nodes}=rig();
 const d=interpret('やや悲しげな表情にしつつやる気のなさそうな動き');
 assert.equal(d.face,'tired');assert.match(describe(d),/やや悲しげ/);
 const plan=direct(sequence('wave'),d);
 drive(0,plan);const initial=weights.sad;
 drive(1.9,plan);assert.ok(initial>.1&&weights.sad>initial&&weights.sad<.3);
 drive(6,plan);assert.ok(weights.sad>0&&!weights.happy);
 drive(6,direct(sequence('wave'),interpret('元気')));assert.equal(weights.sad,0);
 const still=direct(sequence('auto'),interpret('気だるげ、静止'));
 drive(0,still);
 const frame=()=>Object.values(nodes).map(b=>b.quaternion.toArray().map(x=>x===0?0:x));
 const before=frame();
 drive(6,still);assert.deepEqual(frame(),before);
});
test('左右に荷重を移し、両足の接地とループ境界を保ち、解除すると元に戻る',async()=>{
 const {sample}=await import('./sample.js');
 const {GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
 const {VRMLoaderPlugin}=await import('@pixiv/three-vrm');
 const loader=new GLTFLoader();
 loader.register(parser=>new VRMLoaderPlugin(parser));
 const {userData:{vrm}}=await loader.parseAsync(sample(),'');
 const drive=poseDriver(vrm),node=n=>vrm.humanoid.getRawBoneNode(n);
 const point=n=>node(n).getWorldPosition(new Vector3());
 const feet=['leftFoot','rightFoot'],home=feet.map(point),rest=point('hips');
 for(const seed of [.1,.9]){
  const plan=direct(sequence('auto',()=>seed),interpret('気だるげ'));
  const hips=[],hands=[];
  for(let i=0;i<=540;i++){
   const t=i/30;drive(t,plan,shot(t,plan).yaw);vrm.update(1/30);
   hips.push(point('hips'));hands.push(point('leftHand'));
   for(const [idx,k] of feet.entries())assert.ok(point(k).distanceTo(home[idx])<1e-6);
  }
  assert.ok(hips[180].distanceTo(hips[270])>.065);
  assert.ok(hands[180].distanceTo(hands[270])>.055);
  assert.ok(hips[0].distanceTo(hips[540])<1e-6&&hands[0].distanceTo(hands[540])<1e-6);
  drive(6,sequence('calm'));vrm.update(0);
  assert.ok(point('hips').distanceTo(rest)<1e-6);
 }
});
test('カメラ目線は左右と高さに追従し、オフ・背面・繰り返しでも角度が残らない',()=>{
 for(const version of ['0','1']){
  const head=new Object3D(),leftEye=new Object3D(),rightEye=new Object3D();
  head.add(leftEye,rightEye);
  const nodes={head,leftEye,rightEye},sign=version==='0'?-1:1;
  if(sign<0){const scene=new Object3D();scene.rotation.y=Math.PI;scene.add(head)}
  const track=gazeDriver({meta:{metaVersion:version},humanoid:{getNormalizedBoneNode:k=>nodes[k]}});
  const target=new Vector3(.4,.28,1.1);
  const pose=()=>{for(const b of Object.values(nodes))b.quaternion.identity()};
  track(target,false);assert.equal(leftEye.rotation.y,0);
  for(let i=0;i<20;i++){
   pose();track(target,true);
   const ray=new Vector3(0,0,sign).applyQuaternion(leftEye.quaternion).applyQuaternion(head.quaternion);
   if(sign<0)ray.applyQuaternion(head.parent.quaternion);
   assert.ok(ray.angleTo(target)<.01);
  }
  pose();track(new Vector3(-.2,0,1),true);assert.ok(rightEye.rotation.y<0);
  pose();track(new Vector3(.1,0,-2),true);assert.ok(Math.abs(head.rotation.y)+Math.abs(leftEye.rotation.y)<1e-7);
  pose();track(target,false);assert.equal(rightEye.rotation.y,0);
 }
});
test('VRMの視線変換を利用し、表情式の目線を解除、目がないモデルは頭で追う',()=>{
 for(const type of ['expression','bone','none']){
  const head=new Object3D(),calls=[],eye=new Object3D();
  const vrm={humanoid:{getNormalizedBoneNode:k=>k==='head'?head:type==='bone'?eye:null}};
  if(type!=='none')vrm.lookAt={applier:{constructor:{type},applyYawPitch:(x,y)=>calls.push([x,y])}};
  const track=gazeDriver(vrm),at=new Vector3(.09,.04,1);
  track(at,true);track(at,false);
  if(type==='none')assert.ok(head.rotation.y>0);
  else{
   assert.ok(calls[0][0]>0&&calls[0][1]<0);
   if(type==='expression')assert.deepEqual(calls.at(-1),[0,0]);
  }
 }
});
