import test from 'node:test';
import assert from 'node:assert/strict';
import {Object3D,Vector3} from 'three';
import {sequence,shot,poseDriver,duration} from './motion.js';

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
