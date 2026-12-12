import {applyShowcaseSway} from './sway-v2.js';
import {Vector3,Quaternion,Euler,Matrix4,MathUtils} from 'three';
import {ensureGaze,setCameraGazeStrength,setCameraGaze,updateCameraGaze} from './gaze.js';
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
 const tired=p.d?.face==='tired';
 const s=t%duration;
 // The first and last frames join at the same angle and framing.
 if(s<3.8) {
  const u=ramp(s,0,3.8);
  return {label:p.bow===false?'ポートレート':'ごあいさつ',yaw:side*lerp(.12,-.24,u),scale:lerp(.50,.39,u),focus:lerp(.78,.82,u)+(tired?.025:0),pitch:.034};
 }
 if(s<10.6) {
  const u=ramp(s,3.8,10.6);
  return {label:'全身',yaw:side*(turn?(-.28+tau*u):lerp(-sweep,sweep,u)),scale:1.17-.045*Math.sin(u*Math.PI),focus:.50,pitch:.012};
 }
 if(s<14.5) {
  const u=ramp(s,10.6,14.5);
  return {label:'表情',yaw:side*lerp(.35,.025,u),scale:lerp(.36,tired?.32:soft?.295:.27,u),focus:.88,pitch:.048};
 }
 const u=ramp(s,14.5,18);
 const showHand=p.wave?windowAt(s,14.3,14.8,17.05,18):0;
 return {label:p.wave?'手を振る':'ポートレート',yaw:side*lerp(-.19,.12,u),scale:lerp(.72,.50,u)+.14*showHand,pan:-side*.079*showHand,focus:lerp(.708,tired?.805:.78,u),pitch:.034};
}

// World-space forearm orientation in a normalized +Z-facing rig. Local X points to the fingertips.
function armAxis(side,x,y,z,palm){
 const axis=new Vector3(x*side,y*side,z*side).normalize();
 const up=new Vector3(0,1,-palm).normalize();
 const forward=new Vector3().crossVectors(axis,up).normalize();
 up.crossVectors(forward,axis);
 return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(axis,up,forward));
}
// Solve each two-link leg in normalized hips space. The ankle target and sole
// orientation stay fixed as the pelvis eases sideways and the knees soften.
function stance(bones,facing){
 const node=name=>bones.getNormalizedBoneNode(name);
 const hips=node('hips'),legs=[];
 for(const side of ['left','right']){
  const thigh=node(side+'UpperLeg'),shin=node(side+'LowerLeg'),foot=node(side+'Foot');
  if(!hips||!thigh||!shin||!foot||thigh.parent!==hips||shin.parent!==thigh||foot.parent!==shin)return ()=>{};
  const a=shin.position.length(),b=foot.position.length();
  if(Math.min(a,b)<1e-5)return ()=>{};
  legs.push({thigh,shin,foot,a,b,upper:shin.position.clone().normalize(),lower:foot.position.clone().normalize(),
   ankle:shin.position.clone().add(foot.position)});
 }
 const home=hips.position.clone(),length=Math.min(...legs.map(l=>l.a+l.b));
 const offset=new Vector3(),axis=new Vector3(),knee=new Vector3(),lower=new Vector3(),q=new Quaternion();
 let changed=false;
 return (shift,sink)=>{
  if(!shift&&!sink){
   if(!changed)return;
   hips.position.copy(home);
   for(const leg of legs)for(const joint of [leg.thigh,leg.shin,leg.foot])joint.quaternion.identity();
   changed=false;return;
  }
  changed=true;
  offset.set(shift*facing,-sink,0).multiplyScalar(length);
  for(const leg of legs){
   // A slightly slanted bind pose may need more clearance on the standing side.
   const x=leg.ankle.x-offset.x;
   const reach=Math.sqrt(Math.max(0,(leg.a+leg.b)**2-x*x-leg.ankle.z**2));
   offset.y=Math.min(offset.y,leg.ankle.y+reach);
  }
  hips.position.copy(home).add(offset);
  for(const {thigh,shin,foot,a,b,upper,lower:rest,ankle} of legs){
   axis.copy(ankle).sub(offset);
   const distance=axis.length();
   if(distance<1e-6)continue;
   axis.divideScalar(distance);
   const along=(a*a-b*b+distance*distance)/(2*distance);
   knee.set(0,0,facing).addScaledVector(axis,-facing*axis.z).normalize()
    .multiplyScalar(Math.sqrt(Math.max(0,a*a-along*along))).addScaledVector(axis,along);
   lower.copy(ankle).sub(offset).sub(knee).normalize();
   thigh.quaternion.setFromUnitVectors(upper,knee.normalize());
   q.setFromUnitVectors(rest,lower);
   shin.quaternion.copy(thigh.quaternion).invert().multiply(q);
   foot.quaternion.copy(q).invert();
  }
 };
}
export function poseDriver(vrm){
 const bones=vrm.humanoid;
 const facing=vrm.meta?.metaVersion==='0'?-1:1;
 const stand=stance(bones,facing);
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
  // A sigh, a slow change of supporting leg, then the head catches up. Leave
  // the wrists trailing the shoulders instead of moving the rig as one piece.
  const effort=tired&&!p.still?(d.amount==='big'?1.18:1):0;
  const sigh=effort*(windowAt(s,.18,1.65,2.12,3.72)+.78*windowAt(s,14.46,15.94,16.44,17.96));
  const transfer=delay=>effort*p.side*(windowAt(s,3.26+delay,5.48+delay,6.4+delay,8.6+delay)
   -.82*windowAt(s,6.45+delay,8.8+delay,9.75+delay,11.75+delay));
  const weightSide=transfer(0),lean=transfer(.36);
  const glance=effort*p.side*(windowAt(s,.2,1.9,2.6,4.32)-.92*windowAt(s,7.9,10.57,11.11,13.22)
   +.62*windowAt(s,14.75,16.02,16.45,17.95));
  const droop=tired?.04:0;
  const bob=p.tilt===false?0:amount*.038*Math.sin(beat*(p.slow?2:4)/duration)+.075*wave;
  rot('spine',droop+.049*sigh+.012*breath+.045*hello,.028*sway+.088*lean,.021*sway-.083*lean);
  rot('chest',.038*sigh-.009*breath,.035*sway+turn*.27+.08*glance,.012*sway+.041*lean-.042*sigh*p.side);
  rot('neck',.055*hello+.042*down+.042*sigh,turn*.33+.07*glance,-.022*sway+.019*lean);
  const lookAway=d.gaze==='front'?0:glance;
  rot('head',.02*breath+.112*hello+.138*down+.077*sigh,turn*.64-.03*sway+aside+.21*lookAway,p.side*tilt+bob);
  applyShowcaseSway(s,p,bones,facing,stand,.072*weightSide,.008*effort+.012*Math.abs(weightSide)+.014*sigh);
  const eyeX=(tired?.025:.058)*down+(tired&&d.gaze!=='front'?.021:0);
  const eyeY=.18*aside+.04*lookAway+(tired&&d.gaze!=='front'?.025*p.side:0);
  for(const eye of ['leftEye','rightEye'])rot(eye,eyeX,eyeY,0);
  for(const {key,side,upper,lower,high,bend} of arms){
   const w=side===-p.side?wave:0;
   const hang=(1-w)*(.58*sigh+Math.max(0,side*lean));
   const drag=(1-w)*Math.max(0,side*transfer(.72));
   const bendArm=effort*(side===p.side?windowAt(s,4.0,5.9,6.59,8.55):windowAt(s,7.35,9.18,9.72,11.48));
   rot(key+'Shoulder',0,-side*hang*.067,side*(w*.095+breath*.012-droop*.62-.12*hang));
   upper.quaternion.setFromEuler(euler.set(0,-side*(.13+.075*drag),-side*(1.29+.024*breath-.105*hang-.025*drag),'ZYX')).slerp(high,w);
   tmp.setFromEuler(euler.set(0,-side*(.26+.028*sway+.24*bendArm),-side*(.028+.045*drag),'ZYX'));
   lower.quaternion.copy(tmp).slerp(bend,w);
   const swing=w*amount*Math.sin((s-15.13)*tau*1.27*p.pace);
   lower.quaternion.premultiply(rest.setFromAxisAngle(axis,.145*swing));
   if(facing<0){
    for(const joint of [upper,lower]){joint.quaternion.x*=-1;joint.quaternion.z*=-1}
   }
   rot(key+'Hand',side*(.045+.17*drag),-side*(.06+.13*bendArm),side*(.065+.235*swing-.23*drag));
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
  const sadness=tired&&d.smile==='off'?.18+.095*sigh+.046*lift:d.face==='sad'?.37:0;
  weight('sad',sadness*(1-wink));
 };
}

// Keep the presentation pose separate from the VRM viewer's eye solver.
// Bind before posing. The solver stores each model's original head/eye axes.
export function gazeDriver(vrm){
 const get=name=>vrm.humanoid.getNormalizedBoneNode(name);
 const head=get('head'),eyes=[get('leftEye'),get('rightEye')].filter(Boolean);
 const facing=vrm.meta?.metaVersion==='0'?-1:1;
 const position=new Vector3(),delta=new Vector3(),inv=new Quaternion(),turn=new Quaternion(),angles=new Euler();
 const supported=ensureGaze(vrm);
 if(supported)setCameraGazeStrength(vrm,200);
 let tracking=false;
 function guideHead(camera){
  if(!head)return false;
  if(eyes.length===2)eyes[0].getWorldPosition(position).lerp(eyes[1].getWorldPosition(delta),.5);
  else head.getWorldPosition(position);
  camera.getWorldPosition(delta).sub(position).applyQuaternion(head.getWorldQuaternion(inv).invert());
  const yaw=Math.atan2(delta.x*facing,delta.z*facing);
  const pitch=Math.atan2(-delta.y,Math.hypot(delta.x,delta.z));
  // Retain the sideways gesture. Raise a lowered chin enough for the pupils
  // to remain visible below the upper lids, even at the peak of a sigh.
  const strength=(1-ramp(Math.abs(yaw),.80,1.48))*(1-ramp(Math.abs(pitch),.58,1.28));
  if(strength<=0)return false;
  const guide=(a,limit,max)=>clamp(a-clamp(a,-limit,limit),-max,max)*strength;
  const x=guide(pitch,supported?.03:0,.43),y=guide(yaw,supported?.19:0,.60);
  head.quaternion.multiply(turn.setFromEuler(angles.set(x*facing,y,0,'YXZ')));
  return supported;
 }
 return (camera,active,dt=0)=>{
  const next=!!active&&guideHead(camera);
  // Transfer pose first. A later vrm.update() would overwrite raw eye bones.
  vrm.humanoid.update();
  vrm.nodeConstraintManager?.update();
  vrm.springBoneManager?.update(dt);
  if(tracking!==next){
   setCameraGaze(vrm,camera,next);
   tracking=next;
  }else if(tracking)updateCameraGaze(vrm,camera,dt);
  vrm.expressionManager?.update();
  vrm.materials?.forEach(material=>material.update?.(dt));
  vrm.scene.updateMatrixWorld(true);
 };
}
