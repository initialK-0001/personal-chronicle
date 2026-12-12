import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {Object3D} from 'three';
import {readOrbit,orbitRig,orbitShot,orbitCue} from './orbit.js';
import {portraitMixer} from './portrait.js';
import payload from '../ui/vrm/orbit-reach.js';

const clip=readOrbit(payload);
const keys=Object.keys(clip.q);
const mapFor=()=>Object.fromEntries([...keys].map(k=>[k,new Object3D()]));
function attach(bones,v='1'){
 bones.hips.position.fromArray(clip.origin);
 return orbitRig({meta:{metaVersion:v},humanoid:{getNormalizedBoneNode:k=>bones[k]}});
}
test('表情ありの元ファイルと一致し、52関節と表情3種を持つ',()=>{
 assert.equal(createHash('sha256').update(Buffer.from(payload,'base64')).digest('hex'),'bb76748070fcf0e7b64b115dd40e7a3cbe281f3c6396951765c056d3fdbba7bd');
 assert.equal(keys.length,52);assert.deepEqual(Object.keys(clip.morph).sort(),['aa','blink','ih']);
});
test('元の全469コマで関節の回転と腰の位置を保持し、18秒で最初に戻る',()=>{
 const bones=mapFor(),rig=attach(bones),pose=rig.bind(clip);
 for(let i=0;i<=468;i++){
  const f=pose(i/30);
  for(const k of keys)assert.ok(bones[k].quaternion.toArray().every((v,c)=>Math.abs(v-clip.q[k][4*i+c])<1e-5),k);
  assert.ok(bones.hips.position.toArray().every((v,c)=>Math.abs(v-clip.hip[3*i+c])<1e-5));
  assert.ok(Math.abs(f.blink-clip.morph.blink[3*i])<1e-5);
 }
 const all=()=>keys.flatMap(k=>bones[k].quaternion.toArray()).concat(bones.hips.position.toArray());
 pose(0);const a=all();pose(17.9999);assert.ok(all().every((v,i)=>Math.abs(v-a[i])<1e-5));
 rig.restore();
 assert.ok(keys.every(k=>bones[k].quaternion.w===1));
 assert.deepEqual(bones.hips.position.toArray(),clip.origin);
});
test('0.xでは前向きを補正し、上胸・鎖骨・指がない場合も移植する',()=>{
 const a=mapFor(),b=mapFor(),small=mapFor();
 for(const k of ['upperChest','leftShoulder','leftRingDistal','neck','leftToes'])delete small[k];
 const x=attach(a).bind(clip),y=attach(b,'0').bind(clip),z=attach(small).bind(clip);
 for(let i=0;i<540;i++){
  x(i/30);y(i/30);z(i/30);
  assert.equal(a.head.quaternion.x,-b.head.quaternion.x);
  assert.ok(a.leftShoulder.quaternion.clone().multiply(a.leftUpperArm.quaternion).angleTo(small.leftUpperArm.quaternion)<.003);
  assert.ok(a.chest.quaternion.clone().multiply(a.upperChest.quaternion).angleTo(small.chest.quaternion)<.003);
 }
});
test('口閉じと手動表情を尊重し、目の開閉はVRMAに合わせる',()=>{
 const expressionMap=Object.fromEntries(['blink','aa','ih','neutral'].map(k=>[k,{weight:0}]));
 const p=portraitMixer({expressionMap}),face={blink:1,aa:.38,ih:.15};
 p.apply(0,{},false,face);assert.equal(expressionMap.blink.weight,1);assert.equal(expressionMap.aa.weight,.38);
 p.apply(0,{d:{mouth:'closed'}},false,face);assert.equal(expressionMap.aa.weight+expressionMap.ih.weight,0);
 p.set([0]);p.apply(0,{},false,face);assert.equal(expressionMap.aa.weight+expressionMap.ih.weight,0);
});
test('冒頭・全身・表情・ラストのシークとカメラが合う',()=>{
 assert.deepEqual([1.3,6.4,12.5,16].map(t=>orbitShot(orbitCue(t)).label),['はじまり','全身','表情','星に手を伸ばす']);
 assert.deepEqual(orbitShot(0),orbitShot(17.999));
});
