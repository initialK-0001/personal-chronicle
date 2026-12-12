import test from 'node:test';
import assert from 'node:assert/strict';
import {Object3D,Vector3} from 'three';
import {poseDriver,sequence,direct,shot} from './motion.js';
import {sample} from './sample.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {VRMLoaderPlugin} from '@pixiv/three-vrm';
import {interpret} from '../ui/vrm/direction.js';

async function setup(){
 const loader=new GLTFLoader();
 loader.register(parser=>new VRMLoaderPlugin(parser));
 const {userData:{vrm}}=await loader.parseAsync(sample(),'');
 const drive=poseDriver(vrm);
 const point=k=>vrm.humanoid.getRawBoneNode(k).getWorldPosition(new Vector3());
 const sampleAt=(t,p)=>{drive(t,p,shot(t,p).yaw);vrm.update(0);return point('head')};
 return {point,sampleAt};
}
test('静止指定以外は冒頭から揺れ、18秒の境目と足位置を維持する',async()=>{
 const {point,sampleAt}=await setup();
 for(const mode of ['calm','wave','turn','auto']){
  const plan=sequence(mode,()=>.3);
  const start=sampleAt(0,plan), left=point('leftFoot'), right=point('rightFoot');
  const head=[];
  for(let n=0;n<=540;n++){
   head.push(sampleAt(n/30,plan).x);
   assert.ok(left.distanceTo(point('leftFoot'))<1e-6 && right.distanceTo(point('rightFoot'))<1e-6);
  }
  assert.ok(Math.max(...head)-Math.min(...head)>.08);
  assert.ok(Math.max(...head.slice(0,30))-Math.min(...head.slice(0,30))>.03);
  assert.ok(point('head').distanceTo(start)<1e-6);
  const hold=direct(plan,interpret('静止'));
  const anchor=sampleAt(0,hold);
  assert.ok(sampleAt(8.3,hold).distanceTo(anchor)<1e-6);
 }
});
test('同じ時刻に戻ると同じ姿勢、揺れを重ねても手振りと指の形は変わらない',()=>{
 const nodes={};
 const drive=poseDriver({humanoid:{getNormalizedBoneNode:k=>nodes[k]??=new Object3D()}});
 const plan=sequence('wave');
 const pose=(t,p)=>{
  drive(t,p,shot(t,p).yaw);
  return Object.fromEntries(Object.entries(nodes).map(([k,v])=>[k,v.quaternion.toArray()]));
 };
 const start=pose(16.3,plan);
 pose(4,plan);pose(13,plan);
 assert.deepEqual(pose(16.3,plan),start);
 const staticOverlay=pose(16.3,{...plan,still:true});
 for(const k in start)if(/Arm|Hand|Shoulder|Index|Little|Middle|Ring/.test(k))assert.deepEqual(start[k],staticOverlay[k]);
 assert.notDeepEqual(start.head,staticOverlay.head);
});
test('VRM 0.x/1.0の顔向き、首かしげ禁止、速さと振幅を守る',()=>{
 const make=metaVersion=>{
  const nodes={},drive=poseDriver({meta:{metaVersion},humanoid:{getNormalizedBoneNode:k=>nodes[k]??=new Object3D()}});
  return (t,opts)=>{
   const plan=direct(sequence('calm'),opts);drive(t,plan,0,true);
   const sum=new Vector3();
   for(const bone of ['spine','chest','neck','head'])sum.add(new Vector3().setFromEuler(nodes[bone].rotation));
   return sum;
  };
 };
 const v1=make('1'),v0=make('0');
 for(const speed of ['slow','fast',undefined])for(const t of [.75,4,8,12.5,17.9]){
  const a=v1(t,{speed}),b=v0(t,{speed});
  assert.ok(Math.abs(a.z+b.z)+Math.abs(a.x+b.x)+Math.abs(a.y-b.y)<1e-6);
  assert.ok(Math.abs(v1(t,{speed,tilt:'off'}).z)<.02);
  assert.ok(v1(t,{speed,amount:'small'}).distanceTo(a.multiplyScalar(.46))<1e-6);
 }
});
