import test from 'node:test';
import assert from 'node:assert/strict';
import {Object3D} from 'three';
import {gestureDriver} from './gestures.js';

function fixture(version='1'){
 const scene=new Object3D(),bones={};
 const get=name=>bones[name]??=new Object3D();
 const gestures=gestureDriver({meta:{metaVersion:version},scene,humanoid:{getRawBoneNode:get,getNormalizedBoneNode:get}});
 return (t,p={},free=false,width)=>{
  for(const [name,bone] of Object.entries(bones)){
   if(!name.includes('Thumb'))bone.quaternion.identity();
   if(name.endsWith('Eye'))bone.rotateY(.01);
  }
  gestures.pose(t,{wave:true,side:1,...p},free,width);
  gestures.gaze();
  return Object.fromEntries(Object.keys(bones).map(name=>[name,bones[name].rotation.toArray().slice(0,3)]));
 };
}
test('カメラ追従から短く目を外す。頭は後から動き、正面ほかの指定では視線を上書きしない',()=>{
 const frame=fixture(),start=frame(0);
 assert.ok(frame(.54).leftEye[1]>.05);
 assert.ok(Math.abs(frame(.54).head[1])<.005);
 assert.ok(frame(.84).head[1]>.01);
 assert.ok(frame(11.26).rightEye[1]<-.045);
 assert.deepEqual(frame(13.7).leftEye,start.leftEye);
 for(const gaze of ['front','down','lift','aside'])assert.deepEqual(frame(.54,{d:{gaze}}).leftEye,start.leftEye);
});
test('全身の区間で手首・前腕と各指が異なる時点で動く。リセット、静止、周回と再描画で蓄積しない',()=>{
 for(const version of ['0','1']){
  const f=fixture(version),rest=f(0),reach=f(5),curl=f(7);
  assert.ok(Math.abs(reach.rightLowerArm[2])>.055);
  assert.notDeepEqual(reach.rightLowerArm,curl.rightLowerArm);
  assert.ok(Math.abs(reach.rightHand[0])>.04);
  assert.ok(Math.abs(reach.rightThumbMetacarpal[1])>.09);
  assert.ok(Math.abs(curl.rightLittleIntermediate[2])>.23);
  assert.ok(Math.abs(curl.rightIndexIntermediate[2])<Math.abs(curl.rightRingIntermediate[2]));
  assert.notDeepEqual(f(15.65).rightIndexIntermediate,f(15.65,{},true).rightIndexIntermediate);
  assert.notDeepEqual(reach.leftHand,reach.rightHand);
  assert.deepEqual(f(5),reach);
  const stopped=f(5,{still:true});
  assert.deepEqual(stopped,f(0,{still:true}));
  assert.deepEqual(stopped,f(5,{amount:0}));
  assert.ok(stopped.rightUpperArm.every(x=>x===0)&&stopped.leftHand.every(x=>x===0));
  assert.deepEqual(f(18),rest);
 }
});
test('任意の指や眼球のボーンがないモデルも再生できる',()=>{
 const g=gestureDriver({humanoid:{getRawBoneNode:()=>null,getNormalizedBoneNode:()=>null}});
 g.pose(2.1,{});g.gaze();
});

test('横目だけを0～100％で調整でき、カメラ追従の基準と上下方向は保つ',()=>{
 const f=fixture(),a=f(11.26,{},false,0),b=f(11.26),c=f(11.26,{},false,1);
 for(const eye of ['leftEye','rightEye']){
  assert.ok(Math.abs(a[eye][1]-.01)<.0001);
  assert.ok(Math.abs(b[eye][1]-(a[eye][1]+.4*(c[eye][1]-a[eye][1])))<.0001);
  assert.ok(Math.abs(a[eye][0]-c[eye][0])<.001);
  assert.ok(Math.abs(a[eye][0])>.02);
 }
 assert.deepEqual(a.leftHand,c.leftHand);
});
test('手を振る山では腕の脱力を解除し、通常時は体が傾いても下を向く',()=>{
 const s=new Object3D(),chest=new Object3D(),upper=new Object3D(),lower=new Object3D(),hand=new Object3D();
 s.add(chest);chest.add(upper);upper.add(lower);lower.add(hand);
 const nodes={leftUpperArm:upper,leftLowerArm:lower,leftHand:hand};
 const driver=gestureDriver({scene:s,humanoid:{getRawBoneNode:()=>null,getNormalizedBoneNode:name=>nodes[name]}});
 const plan={wave:true,side:-1};
 lower.position.x=.25;hand.position.x=.25;
 for(const angle of [-.18,.18]){
  chest.rotation.z=angle;
  upper.rotation.set(0,-.13,-1.29,'ZYX');
  lower.rotation.set(0,-.26,-.028,'ZYX');
  driver.pose(4.8,plan);
  const end=hand.getWorldPosition(hand.position.clone());
  // The hand remains at least 90% of the arm length below the shoulder.
  assert.ok(end.y<-.45);
  const up=upper.quaternion.clone(),low=lower.quaternion.clone();
  driver.pose(16,plan);
  assert.ok(up.angleTo(upper.quaternion)<1e-6&&low.angleTo(lower.quaternion)<1e-6);
 }
});

test('切り返しで両腕がしなり、周回の境界で跳ねない',()=>{
 const f=fixture(),p={fast:true,amount:1.22};
 const samples=Array.from({length:205},(_,i)=>f(3.8+i/30,p));
 const span=key=>{
  const z=samples.map(a=>a[key][2]);
  return Math.max(...z)-Math.min(...z);
 };
 for(const side of ['left','right']){
  assert.ok(span(side+'UpperArm')>.11);
  assert.ok(span(side+'LowerArm')>.04);
  assert.ok(span(side+'Hand')>.05);
  const key=side+'UpperArm';
  assert.ok(Math.abs(f(17.999,p)[key][2]-f(0,p)[key][2])<.001);
 }
});

test('手首は腰の真横を中心に揺れ、傾き・向き・左右が変わっても胴の前に回り込まない',()=>{
 for(const version of ['0','1'])for(const side of [1,-1]){
  const facing=version==='0'?-1:1,sign=side*facing,key=side===1?'left':'right';
  const scene=new Object3D(),hips=new Object3D(),chest=new Object3D();
  const upper=new Object3D(),lower=new Object3D(),hand=new Object3D();
  scene.rotation.y=facing<0?Math.PI:0;
  scene.add(hips);hips.add(chest);chest.add(upper);upper.add(lower);lower.add(hand);
  chest.position.y=.18;upper.position.set(sign*.07,.12,-.032*facing);
  lower.position.x=sign*.194;hand.position.x=sign*.182;
  const nodes={hips,[key+'UpperArm']:upper,[key+'LowerArm']:lower,[key+'Hand']:hand};
  const driver=gestureDriver({scene,meta:{metaVersion:version},humanoid:{getRawBoneNode:()=>null,getNormalizedBoneNode:n=>nodes[n]}});
  const plan={side:-side,fast:true,amount:1.22,wave:true};
  const at=t=>{
   const phase=t*Math.PI*2/18;
   hips.rotation.y=.45*Math.cos(phase);
   chest.rotation.set(.09*Math.sin(3*phase),.19*Math.cos(3*phase),.14*Math.sin(6*phase));
   upper.rotation.set(0,-side*.13,-sign*1.29,'ZYX');
   lower.rotation.set(0,-side*.26,-sign*.028,'ZYX');
   hand.rotation.set(.045*sign,-.06*side,.065*sign,'YXZ');
   driver.pose(t,plan);
   return hips.worldToLocal(hand.getWorldPosition(hand.position.clone()));
  };
  const samples=Array.from({length:204},(_,i)=>at(3.8+i/30));
  assert.ok(samples.every(p=>sign*p.x>.14&&sign*p.x<.225&&Math.abs(p.z)<.08&&p.y<0));
  const depths=samples.map(p=>p.z);
  assert.ok(Math.abs(depths.reduce((a,b)=>a+b)/depths.length)<.03);
  assert.ok(Math.max(...depths)-Math.min(...depths)>.03);
  const first=at(6.4);at(10);assert.ok(at(6.4).distanceTo(first)<1e-6);
  assert.ok(at(18).distanceTo(at(0))<1e-6);
  // The raised arm is not pulled back to the hip.
  chest.quaternion.identity();upper.quaternion.identity();lower.quaternion.identity();
  const before=hand.getWorldPosition(hand.position.clone());
  driver.pose(16,plan);
  assert.ok(hand.getWorldPosition(hand.position.clone()).distanceTo(before)<1e-6);
 }
});
