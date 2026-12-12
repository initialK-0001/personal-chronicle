// Single approved, self-contained VRMA. Never derive the asset URL from a post.
const reachEase=t=>{t=Math.min(1,Math.max(0,t));return t*t*(3-2*t)};
export function readOrbit(base64){
 const binary=atob(base64);
 const bytes=Uint8Array.from(binary,c=>c.charCodeAt(0));
 const dv=new DataView(bytes.buffer);
 const end=20+dv.getUint32(12,true);
 const doc=JSON.parse(new TextDecoder().decode(bytes.subarray(20,end)));
 const clip=doc.animations[0],ext=doc.extensions.VRMC_vrm_animation;
 function array(index){
  const a=doc.accessors[index],v=doc.bufferViews[a.bufferView];
  return new Float32Array(bytes.buffer,end+8+(v.byteOffset??0)+(a.byteOffset??0),a.count*({VEC3:3,VEC4:4,SCALAR:1})[a.type]);
 }
 const bones=ext.humanoid.humanBones,expressions=ext.expressions.preset;
 const nodes=new Map(Object.entries(bones).map(([name,b])=>[b.node,name]));
 const face=new Map(Object.entries(expressions).map(([name,e])=>[e.node,name]));
 const q={},morph={};
 const times=array(clip.samplers[0].input);
 let hip;
 for(const {sampler,target} of clip.channels){
  const keys=array(clip.samplers[sampler].output);
  if(face.has(target.node))morph[face.get(target.node)]=keys;
  else if(target.path==='rotation')q[nodes.get(target.node)]=keys;
  else if(target.node===bones.hips.node)hip=keys;
 }
 if(!hip||!q.hips||!morph.blink||!morph.aa||!morph.ih||times.length!==469)throw Error('モーションを確認してください');
 return {times,q,morph,hip,origin:doc.nodes[bones.hips.node].translation};
}
let orbitAsset;
export async function loadOrbit(){
 if(!orbitAsset){
  const url='/vrm/orbit-reach.js';
  orbitAsset=import(url).then(m=>readOrbit(m.default)).catch(e=>{orbitAsset=null;throw e});
 }
 return orbitAsset;
}
// Save rest transforms before the first procedural pose. Restore on exit, including thumbs and toes.
export function orbitRig(vrm){
 const node=k=>vrm.humanoid.getNormalizedBoneNode(k);
 const hips=node('hips'),home=hips.position.clone(),q=hips.quaternion.clone(),next=q.clone();
 const sign=vrm.meta?.metaVersion==='0'?-1:1;
 const rest=new Map();
 const names=['hips','spine','chest','upperChest','neck','head'];
 for(const side of ['left','right']){
  for(const b of ['Shoulder','UpperArm','LowerArm','Hand','UpperLeg','LowerLeg','Foot','Toes'])names.push(side+b);
  for(const f of ['Thumb','Index','Middle','Ring','Little']){
   for(const p of f==='Thumb'?['Metacarpal','Proximal','Distal']:['Proximal','Intermediate','Distal'])names.push(side+f+p);
  }
 }
 for(const k of names){const b=node(k);if(b)rest.set(b,b.quaternion.clone())}
 const restore=()=>{hips.position.copy(home);for(const [b,rotation] of rest)b.quaternion.copy(rotation)};
 function bind(clip){
  const {times,morph,hip,origin}=clip,last=times.length-1,end=times[last];
  const scale=home.y/origin[1]||1;
  const targets=[];
  const pending={};
  // The normalized VRM skeleton may omit the upper chest, shoulders, neck or finger bones.
  for(const k of names){
   const b=node(k),src=clip.q[k];
   if(!src)continue;
   const parent=k==='upperChest'?(node('chest')?'chest':'spine'):k==='chest'?'spine':null;
   if(!b&&parent){pending[parent]??=[];pending[parent].push(src)}
   if(b)targets.push({k,b,src});
  }
  const pose={};
  return function apply(t){
   const f=Math.min(last,t*30),a=Math.floor(f),b=t>=end?0:Math.min(last,a+1);
   const u=t>=end?reachEase((t-end)/(18-end)):f-a;
   const value=(keys,i=0)=>keys[a*3+i]*(1-u)+keys[b*3+i]*u;
   const sample=(keys)=>{q.fromArray(keys,a*4).slerp(next.fromArray(keys,b*4),u);q.x*=sign;q.z*=sign;return q};
   hips.position.set((value(hip)-origin[0])*sign,value(hip,1)-origin[1],(value(hip,2)-origin[2])*sign).multiplyScalar(scale).add(home);
   for(const item of targets){
    const dest=item.b.quaternion;
    dest.copy(sample(item.src));
    if(pending[item.k])for(const k of pending[item.k])dest.multiply(sample(k));
    if(item.k.endsWith('UpperArm')){
     const side=item.k.startsWith('left')?'left':'right';
     if(!node(side+'Shoulder'))dest.premultiply(sample(clip.q[side+'Shoulder']));
    }
    if(item.k==='head'&&!node('neck'))dest.premultiply(sample(clip.q.neck));
   }
   pose.blink=value(morph.blink);pose.aa=value(morph.aa);pose.ih=value(morph.ih);
   return pose;
  };
 }
 return {bind,restore};
}
// The actor turns, so the full-body camera stays on the audience side.
export function orbitShot(t){
 const ramp=(a,b)=>reachEase((t-a)/(b-a));
 const full={label:'全身',yaw:0,scale:1.34,focus:.55,pan:-.024,pitch:.023};
 if(t<.47||t>=17.55)return {label:'はじまり',scale:.49,focus:.84,yaw:.02,pitch:.015};
 if(t<4.53)return full;
 if(t<7.16)return {label:'手のしぐさ',yaw:-.69-.3*ramp(4.53,7.16),scale:.89,focus:.76,pan:-.071,pitch:.028};
 if(t<8.42)return {label:'表情',yaw:-.11+.18*ramp(7.16,8.42),scale:.5,focus:.86,pitch:.014};
 if(t<10.65)return full;
 if(t<11.76)return {label:'表情',yaw:-.14,scale:.49,focus:.815,pitch:.026};
 if(t<13.43)return full;
 return {...full,label:'星に手を伸ばす',pan:-.024-.056*ramp(13.43,14.42)*(1-ramp(15.45,17.55))};
}
export function orbitCue(t){
 return ({1.3:.09,6.4:3.71,12.5:11.04,13.7:11.04,16:14.76})[t]??t;
}
