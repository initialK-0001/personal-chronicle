import test from 'node:test';
import assert from 'node:assert/strict';
import {Object3D} from 'three';
import {gestureDriver} from './gestures.js';

function fixture(version='1'){
 const scene=new Object3D(),bones={};
 const get=name=>bones[name]??=new Object3D();
 const gestures=gestureDriver({meta:{metaVersion:version},scene,humanoid:{getRawBoneNode:get,getNormalizedBoneNode:get}});
 return (t,p={},free=false)=>{
  for(const [name,bone] of Object.entries(bones)){
   if(!name.includes('Thumb'))bone.quaternion.identity();
   if(name.endsWith('Eye'))bone.rotateY(.01);
  }
  gestures.pose(t,{wave:true,side:1,...p},free);
  gestures.gaze();
  return Object.fromEntries(Object.keys(bones).map(name=>[name,bones[name].rotation.toArray().slice(0,3)]));
 };
}
test('カメラ追従から短く目を外す。頭は後から動き、正面ほかの指定では視線を上書きしない',()=>{
 const frame=fixture(),start=frame(0);
 assert.ok(frame(.54).leftEye[1]>.1);
 assert.ok(Math.abs(frame(.54).head[1])<.005);
 assert.ok(frame(.84).head[1]>.03);
 assert.ok(frame(11.26).rightEye[1]<-.11);
 assert.deepEqual(frame(13.7).leftEye,start.leftEye);
 for(const gaze of ['front','down','lift','aside'])assert.deepEqual(frame(.54,{d:{gaze}}).leftEye,start.leftEye);
});
test('全身の区間で手首・前腕と各指が異なる時点で動く。リセット、静止、周回と再描画で蓄積しない',()=>{
 for(const version of ['0','1']){
  const f=fixture(version),rest=f(0),reach=f(5),curl=f(7);
  assert.ok(Math.abs(reach.rightLowerArm[1])>.3);
  assert.ok(Math.abs(reach.rightHand[0])>.19);
  assert.ok(Math.abs(reach.rightThumbMetacarpal[1])>.15);
  assert.ok(Math.abs(curl.rightLittleIntermediate[2])>.3);
  assert.ok(Math.abs(curl.rightIndexIntermediate[2])<Math.abs(curl.rightRingIntermediate[2]));
  assert.notDeepEqual(f(15.65).rightIndexIntermediate,f(15.65,{},true).rightIndexIntermediate);
  assert.notDeepEqual(reach.leftHand,reach.rightHand);
  assert.deepEqual(f(5),reach);
  assert.deepEqual(f(5,{still:true}),rest);
  assert.deepEqual(f(18),rest);
 }
});
test('任意の指や眼球のボーンがないモデルも再生できる',()=>{
 const g=gestureDriver({humanoid:{getRawBoneNode:()=>null,getNormalizedBoneNode:()=>null}});
 g.pose(2.1,{});g.gaze();
});
