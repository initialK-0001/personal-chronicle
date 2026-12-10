// Build a tiny, completely local VRM for trying the same loader and camera before choosing a file.
import {SphereGeometry,Color} from 'three';
export function sample(){
 const sphere=new SphereGeometry(1,28,18);
 const blocks=[],bufferViews=[],accessors=[],nodes=[],meshes=[],materials=[],humanBones={};
 let length=0;
 function buffer(array,type,componentType){
  const bytes=new Uint8Array(array.buffer,array.byteOffset,array.byteLength);
  blocks.push(bytes);
  const bufferView=bufferViews.push({buffer:0,byteOffset:length,byteLength:bytes.length})-1;
  length+=bytes.length;length+=(-length)&3;
  return accessors.push({bufferView,componentType,count:array.length/(type==='VEC3'?3:1),type})-1;
 }
 const POSITION=buffer(sphere.attributes.position.array,'VEC3',5126);
 Object.assign(accessors[POSITION],{min:[-1,-1,-1],max:[1,1,1]});
 const NORMAL=buffer(sphere.attributes.normal.array,'VEC3',5126);
 const indices=buffer(sphere.index.array,'SCALAR',5123);
 const d=sphere.attributes.position.array.map((v,i)=>i%3===1?-.93*v:0);
 const closed=buffer(d,'VEC3',5126);
 Object.assign(accessors[closed],{min:[0,-1,0],max:[0,1,0]});
 const paint=['f6fafb','14655f','78e6ca','182c40','ff9a7c','fff196','536983'].map(hex=>
  materials.push({pbrMetallicRoughness:{baseColorFactor:[...new Color('#'+hex).toArray(),1],metallicFactor:.07,roughnessFactor:.62}})-1);
 function bone(name,parent,x,y,z=0){
  const node=nodes.push({name,translation:[x,y,z],children:[]})-1;
  if(parent!=null)nodes[parent].children.push(node);
  humanBones[name]={node};return node;
 }
 function part(parent,shade,x,y,z,w,h,r,blink=false){
  const primitive={attributes:{POSITION,NORMAL},indices,material:paint[shade]};
  if(blink)primitive.targets=[{POSITION:closed}];
  const mesh=meshes.push({primitives:[primitive]})-1;
  const n=nodes.push({mesh,translation:[x,y,z],scale:[w,h,r]})-1;
  nodes[parent].children.push(n);return n;
 }
 const hips=bone('hips',null,0,.68),spine=bone('spine',hips,0,.1);
 const chest=bone('chest',spine,0,.24),neck=bone('neck',chest,0,.105),head=bone('head',neck,0,.045);
 part(hips,3,0,.005,0,.145,.105,.105);
 part(spine,0,0,.07,0,.177,.235,.123);
 part(chest,1,0,.038,0,.182,.055,.144);
 part(chest,3,0,.09,0,.078,.092,.072);
 part(spine,1,0,.12,.112,.053,.053,.019);
 part(spine,2,0,.12,.132,.033,.033,.009);
 part(head,0,0,.134,0,.248,.224,.205);
 part(head,3,0,.124,.11,.226,.168,.125);
 part(head,2,0,.063,.228,.023,.008,.006);
 part(head,1,0,.37,0,.012,.078,.012);
 part(head,5,0,.446,0,.036,.036,.036);
 const preset={blink:{morphTargetBinds:[]}};
 for(const [key,sign] of [['left',1],['right',-1]]){
  const eye=bone(key+'Eye',head,.082*sign,.135,.224);
  const node=part(eye,2,0,0,0,.024,.047,.012,true);
  const bind={node,index:0,weight:1};
  preset.blink.morphTargetBinds.push(bind);preset['blink'+(sign===1?'Left':'Right')]={morphTargetBinds:[bind]};
  part(head,4,.129*sign,.084,.206,.023,.009,.008);
  part(head,1,.236*sign,.122,0,.05,.096,.09);
  part(head,2,.27*sign,.122,0,.024,.067,.058);
  const arm=bone(key+'UpperArm',chest,sign*.184,-.018);
  const elbow=bone(key+'LowerArm',arm,sign*.255,0),hand=bone(key+'Hand',elbow,sign*.214,0);
  part(arm,1,sign*.004,0,0,.077,.078,.078);
  part(arm,0,sign*.13,0,0,.122,.055,.055);
  part(elbow,3,0,0,0,.049,.049,.049);
  part(elbow,0,sign*.115,0,0,.105,.064,.064);
  part(elbow,2,sign*.185,0,0,.023,.053,.053);
  part(hand,1,sign*.042,0,0,.066,.041,.05);
  part(hand,2,sign*.037,0,.041,.035,.026,.023);
  const leg=bone(key+'UpperLeg',hips,sign*.084,-.015);
  const knee=bone(key+'LowerLeg',leg,0,-.303),foot=bone(key+'Foot',knee,0,-.285);
  part(leg,6,0,-.14,0,.059,.161,.059);
  part(knee,3,0,0,0,.055,.055,.055);
  part(knee,0,0,-.151,0,.08,.142,.082);
  part(foot,1,0,0,.033,.081,.077,.122);
  part(foot,2,0,.017,.066,.075,.054,.091);
 }
 const vrm={specVersion:'1.0',meta:{name:'見本',authors:['Brand-new TOKYO'],licenseUrl:'https://vrm.dev/licenses/1.0/'},
  humanoid:{humanBones},expressions:{preset}};
 const doc={asset:{version:'2.0'},scene:0,scenes:[{nodes:[hips]}],nodes,meshes,materials,accessors,bufferViews,
  buffers:[{byteLength:length}],extensionsUsed:['VRMC_vrm'],extensions:{VRMC_vrm:vrm}};
 const json=new TextEncoder().encode(JSON.stringify(doc)),size=(json.length+3)&~3;
 const bytes=new Uint8Array(28+size+length),view=new DataView(bytes.buffer);
 [0x46546c67,2,bytes.length,size,0x4e4f534a].forEach((v,i)=>view.setUint32(4*i,v,true));
 bytes.fill(32,20,20+size);bytes.set(json,20);
 view.setUint32(20+size,length,true);view.setUint32(24+size,0x004e4942,true);
 blocks.forEach((b,i)=>bytes.set(b,28+size+bufferViews[i].byteOffset));
 sphere.dispose();return bytes.buffer;
}
