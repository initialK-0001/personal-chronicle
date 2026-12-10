import {Vector3,Quaternion,Euler,Matrix4,MathUtils} from 'three';
const {clamp,lerp}=MathUtils;
const tau=Math.PI*2;
const eased=t=>{t=clamp(t,0,1);return t*t*(3-2*t)};
const ramp=(t,a,b)=>eased((t-a)/(b-a));
const windowAt=(t,a,b,c,d)=>ramp(t,a,b)*(1-ramp(t,c,d));
const blink=(t,at)=>windowAt(t,at,at+.065,at+.094,at+.215);
export const duration=18;
export function sequence(mode,random=Math.random) {
 const variation=mode==='auto';
 return {side:variation&&random()<.5?-1:1,pace:variation?.89+.22*random():1,
  turn:mode==='turn'||(variation&&random()<.36), wave:mode==='wave'||variation,
  soft:mode==='calm',sweep:variation?.45+random()*.44:.64,
  wink:mode==='wave'||(variation&&random()<.68),phase:variation?random()*tau:.65};
}
// Apply overrides to the original draw, so editing a prompt never rerolls the shot.
export function direct(base,d={}){
 if(!Object.keys(d).length)return base;
 const enabled=(key,fallback)=>d[key]?d[key]==='on':fallback;
 const still=d.amount==='still',slow=d.speed==='slow',fast=d.speed==='fast';
 const amount=still?0:d.amount==='small'?.46:d.amount==='big'?1.22:1;
 return {...base,d,amount,slow,fast,still,
  turn:enabled('turn',base.turn&&!(base.wave&&d.amount==='small')),
  wave:enabled('wave',base.wave),wink:enabled('wink',base.wink),
  bow:enabled('bow',true),tilt:enabled('tilt',true),
  sweep:base.sweep*(d.amount==='small'?.62:1),
  pace:base.pace*(slow?.63:fast?1.28:1)};
}
export function shot(t,p) {
 const {side,sweep,turn,soft}=p;
 const s=t%duration;
 // The first and last frames join at the same angle and framing.
 if(s<3.8) {
  const u=ramp(s,0,3.8);
  return {label:p.bow===false?'ポートレート':'ごあいさつ',yaw:side*lerp(.12,-.24,u),scale:lerp(.50,.39,u),focus:lerp(.78,.82,u),pitch:.034};
 }
 if(s<10.6) {
  const u=ramp(s,3.8,10.6);
  return {label:'全身',yaw:side*(turn?(-.28+tau*u):lerp(-sweep,sweep,u)),scale:1.17-.045*Math.sin(u*Math.PI),focus:.50,pitch:.012};
 }
 if(s<14.5) {
  const u=ramp(s,10.6,14.5);
  return {label:'表情',yaw:side*lerp(.35,.025,u),scale:lerp(.36,soft?.295:.27,u),focus:.88,pitch:.048};
 }
 const u=ramp(s,14.5,18);
 const showHand=p.wave?windowAt(s,14.3,14.8,17.05,18):0;
 return {label:p.wave?'手を振る':'ポートレート',yaw:side*lerp(-.19,.12,u),scale:lerp(.72,.50,u)+.14*showHand,pan:-side*.079*showHand,focus:lerp(.708,.78,u),pitch:.034};
}

// World-space forearm orientation in a normalized +Z-facing rig. Local X points to the fingertips.
function armAxis(side,x,y,z,palm){
 const axis=new Vector3(x*side,y*side,z*side).normalize();
 const up=new Vector3(0,1,-palm).normalize();
 const forward=new Vector3().crossVectors(axis,up).normalize();
 up.crossVectors(forward,axis);
 return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(axis,up,forward));
}
export function poseDriver(vrm){
 const bones=vrm.humanoid;
 const facing=vrm.meta?.metaVersion==='0'?-1:1;
 const rot=(name,x,y,z)=>bones.getNormalizedBoneNode(name)?.rotation.set(x*facing,y,z*facing,'YXZ');
 const exp=vrm.expressionManager;
 const weight=(k,v)=>{if(exp?.getExpression(k))exp.setValue(k,clamp(v,0,1))};
 const arms=['left','right'].map((key,i)=>{
  const side=i?-1:1;
  const upper=bones.getNormalizedBoneNode(key+'UpperArm'),lower=bones.getNormalizedBoneNode(key+'LowerArm');
  const high=armAxis(side,side*.68,-.65,.34,.45);
  const raised=armAxis(side,side*.05,.94,.35,9);
  return {key,side,upper,lower,high,bend:high.clone().invert().multiply(raised)};
 });
 const axis=new Vector3(0,0,1),rest=new Quaternion(),tmp=new Quaternion(),euler=new Euler();
 return (t,p,angle=0,free=false)=>{
  const d=p.d||{},amount=p.amount??1;
  const s=t%duration, beat=t*tau;
  const breath=amount*Math.sin(beat*(p.slow?3:p.fast?6:5)/duration+p.phase);
  const sway=amount*Math.sin(beat*(p.slow?2:p.fast?4:3)/duration);
  const hello=free||p.bow===false?0:windowAt(s,.22,1.10,1.58,2.4);
  const wave=free||!p.wave?0:windowAt(s,14.20,15.15,16.85,17.78);
  const turn=free||p.still||d.gaze==='front'?0:Math.sin(angle)*.23;
  const tilt=(free||p.tilt===false?0:windowAt(s,10.4,11.6,13.5,14.8))*(p.soft?.09:.145)*amount;
  const tired=d.face==='tired';
  // Look up in the close-up, return to the opening pose by the end of the loop.
  const lift=p.still?0:windowAt(s,p.slow?9.3:10.6,12.65,14.2,17.85);
  const down=d.gaze==='lift'?1-lift:d.gaze==='down'?1:0;
  const aside=d.gaze==='aside'?p.side*(p.still?.23:.08+.27*lift):0;
  const droop=tired?.042:0;
  const bob=p.tilt===false?0:amount*.038*Math.sin(beat*(p.slow?2:4)/duration)+.075*wave;
  rot('spine',droop+.012*breath+.045*hello,.028*sway,.021*sway);
  rot('chest',-.009*breath,.035*sway+turn*.27,.012*sway);
  rot('neck',.055*hello+.042*down,turn*.33,-.022*sway);
  rot('head',.02*breath+.112*hello+.138*down,turn*.64-.03*sway+aside,p.side*tilt+bob);
  for(const eye of ['leftEye','rightEye'])rot(eye,.058*down,.34*aside,0);
  for(const {key,side,upper,lower,high,bend} of arms){
   const w=side===-p.side?wave:0;
   rot(key+'Shoulder',0,0,side*(w*.095+breath*.012-droop*.62));
   upper.quaternion.setFromEuler(euler.set(0,-side*.13,-side*(1.29+.024*breath),'ZYX')).slerp(high,w);
   tmp.setFromEuler(euler.set(0,-side*(.26+.028*sway),-side*.028,'ZYX'));
   lower.quaternion.copy(tmp).slerp(bend,w);
   const swing=w*amount*Math.sin((s-15.13)*tau*1.27*p.pace);
   lower.quaternion.premultiply(rest.setFromAxisAngle(axis,.145*swing));
   if(facing<0){
    for(const joint of [upper,lower]){joint.quaternion.x*=-1;joint.quaternion.z*=-1}
   }
   rot(key+'Hand',side*.045,-side*.06,side*(.065+.235*swing));
   for(const [index,finger] of ['Index','Middle','Ring','Little'].entries()){
    for(const part of ['Proximal','Intermediate','Distal']){
     rot(key+finger+part,0,part==='Proximal'?(index-1.5)*.045*w:0,-side*(.11+index*.035)*(1-.85*w));
    }
   }
  }
  const close=p.still?0:p.slow?Math.max(...[2.67,8.3,14.12,17.35].map(at=>blink((s-at)*.63,0))):
   Math.max(blink(s,2.67),blink(s,6.52),blink(s,10.08),blink(s,14.12),blink(s,17.61));
  const wink=p.wink&&!free?windowAt(s,12.23,12.38,12.68,12.9):0;
  const sideKey=p.side>0?'blinkRight':'blinkLeft';
  const restLid=d.lids==='half'?.45:(tired?.18:0)+down*.105;
  const lid=exp?.getExpression('blink')?.isBinary?0:restLid*(1-wink);
  weight('blink',Math.max(lid,close,exp?.getExpression(sideKey)?0:wink));
  weight('blinkLeft',sideKey==='blinkLeft'?wink:0);weight('blinkRight',sideKey==='blinkRight'?wink:0);
  const end=free?0:windowAt(s,14.3,15.7,16.95,17.98);
  const smile=d.smile==='off'?0:d.smile==='end'?.24*end:d.smile==='small'?.17:
   d.smile==='on'?.46+.13*wave:.12+.22*hello+.27*wave+.12*tilt;
  const eyes=1-Math.max(close,wink);
  weight('happy',smile*eyes);
  weight('relaxed',d.smile?0:.08+.03*breath);
  weight('aa',d.mouth==='closed'||(d.smile&&d.smile!=='on')?0:.034+.045*wave);
  weight('angry',d.face==='angry'?.42*eyes:0);
  weight('sad',d.face==='sad'?.37*eyes:0);
 };
}
