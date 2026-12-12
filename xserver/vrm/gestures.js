import {armSwingTrack} from './sway-v2.js';

// The eyes settle before the chin follows. All offsets are relative to
// the current frame, so a seek and a real-time frame produce the same pose.
export function gestureDriver(vrm){
 const node=name=>vrm.humanoid.getNormalizedBoneNode(name);
 const facing=vrm.meta?.metaVersion==='0'?-1:1;
 const head=node('head');
 const eyes=[];
 for(const key of ['leftEye','rightEye']){
  const bone=vrm.humanoid.getRawBoneNode(key);
  if(!bone||!node(key))continue;
  // Convert from the model's rest axes to each eyeball's own local axes.
  const post=vrm.scene.getWorldQuaternion(bone.quaternion.clone()).invert()
   .multiply(bone.getWorldQuaternion(bone.quaternion.clone()));
  eyes.push({bone,post,inverse:post.clone().invert()});
 }
 const hips=node('hips');
 const arms=['left','right'].map((key,i)=>{
  const part=name=>node(key+name);
  const fingers=['Index','Middle','Ring','Little'].map(name=>
   ['Proximal','Intermediate','Distal'].map(joint=>part(name+joint)));
  // The base driver writes the four long fingers, but not the thumb.
  const thumb=['Metacarpal','Proximal','Distal'].map(name=>part('Thumb'+name));
  const upper=part('UpperArm'),lower=part('LowerArm'),wrist=part('Hand');
  const length=lower&&wrist?lower.position.length()+wrist.position.length():0;
  // Measure the shoulder in the unposed model, before the torso tilts.
  const shoulder=hips&&upper?hips.worldToLocal(upper.getWorldPosition(upper.position.clone())).x:0;
  const radius=Math.max(Math.abs(shoulder),Math.abs(part('UpperLeg')?.position.x??0))+.31*length;
  return {side:i?-1:1,upper,lower,wrist,length,radius,
   fingers,thumb,rest:thumb.map(b=>b?.quaternion.clone())};
 });
 // Undo most of the parent's tilt, retaining its yaw. This makes the
 // resting arm hang towards the floor while the torso leans.
 const reference=arms.find(a=>a.upper)?.upper;
 const up=reference?.position.clone().set(0,1,0),local=up?.clone();
 const tilt=reference?.quaternion.clone(),identity=tilt?.clone().identity();
 const origin=up?.clone(),hand=up?.clone(),aim=up?.clone(),space=tilt?.clone();
 // Keep the relaxed swing beside the pelvis. Rotate the whole arm at its
 // shoulder, preserving elbow flexion, segment lengths and finger timing.
 function besideHip({upper,wrist,side,length,radius},lateral,depth,weight){
  if(!hips||!upper?.parent||!wrist||length<1e-5||weight<=0)return;
  hips.worldToLocal(upper.getWorldPosition(origin));
  hips.worldToLocal(wrist.getWorldPosition(hand));
  const outward=side*facing;
  // Compress inward travel smoothly. Leave some lateral travel from the
  // torso, and let the hand pass behind the hip on the return swing.
  const sway=Math.tanh((hand.x*outward-radius)/(.18*length));
  const x=outward*(radius+length*.045*sway)+length*.52*facing*lateral;
  const z=length*facing*(.04+.95*depth)+.23*hand.z;
  hand.sub(origin);
  aim.set(x,0,z).sub(origin);
  const reach=hand.length();
  if(reach<1e-5)return;
  aim.y=-Math.sqrt(Math.max(reach*reach*.55,reach*reach-aim.x*aim.x-aim.z*aim.z));
  upper.parent.getWorldQuaternion(space).invert().multiply(hips.getWorldQuaternion(tilt));
  hand.normalize().applyQuaternion(space);aim.normalize().applyQuaternion(space);
  tilt.setFromUnitVectors(hand,aim).slerp(identity,1-weight);
  upper.quaternion.premultiply(tilt);
 }
 let trackedPlan,swing;
 const ease=x=>x<=0?0:x>=1?1:x*x*(3-2*x);
 const pulse=(t,a,b,c,d)=>ease((t-a)/(b-a))*ease((d-t)/(d-c));
 // Each look has a short travel, a hold and its own return. Keep the
 // greeting, wink and last pose on the viewer. Positive pitch looks down.
 const looks=[
  [.39,.54,.86,1.04, .116,.042],
  [1.93,2.06,2.47,2.65,-.153,.018],[2.32,2.41,2.54,2.66,.039,.036],
  [3.14,3.27,3.55,3.72, .072,-.028],
  [4.37,4.52,5.04,5.23, .136,.068],
  [6.84,7.01,7.79,7.96,-.122,.028],[7.37,7.5,7.77,7.9,-.034,.03],
  [9.19,9.36,9.67,9.89,.108,-.01],
  [10.98,11.11,11.69,11.88,-.151,.036],[11.39,11.5,11.72,11.89,.055,-.048],
  [13.02,13.14,13.41,13.59,.123,.043],
  [15.04,15.18,15.54,15.72,-.119,.023],
  [16.63,16.76,17.02,17.18,.077,.027]
 ];
 let yaw=0,pitch=0;
 function pose(seconds,p,free=false,glance=.4){
  const s=seconds%18,sign=p.side??1;
  const k=p.still?0:(p.amount??1)*((p.soft||p.d?.face==='tired') ? .72 : 1);
  if(k&&trackedPlan!==p){swing=armSwingTrack(p);trackedPlan=p}
  yaw=pitch=0;
  if(k&&!p.d?.gaze){
   let turn=0,nod=0;
   for(const [a,b,c,d,y,x] of looks){
    const now=pulse(s,a,b,c,d),follow=pulse(s,a+.12,b+.24,c+.06,d+.24);
    yaw+=y*now;pitch+=x*now;turn+=y*follow;nod+=x*follow;
   }
   const strength=Math.min(1.06,k);
   yaw*=sign*strength*glance;pitch*=facing*strength;
   head?.rotateY(turn*sign*strength*glance*(eyes.length ? .31 : .67));
   if(p.tilt!==false)head?.rotateX(nod*facing*strength*.38);
  }
  for(const arm of arms){
   const {side,upper,lower,wrist,fingers,thumb,rest}=arm;
   for(let j=0;j<thumb.length;j++)thumb[j]?.quaternion.copy(rest[j]);
   if(!k)continue;
   const lead=side===-sign;
   const wave=lead&&p.wave&&!free?pulse(s,14.2,15.15,16.85,17.78):0;
   // Keep the previous finger phrasing while the arms hang freely.
   const reach=t=>lead?
    .35*pulse(t,.24,.81,1.2,2.27)+pulse(t,3.59,4.66,5.01,6.35)
    +.43*pulse(t,8,8.75,9.09,10.28)+.52*pulse(t,13.73,14.72,15.27,16.75):
    .46*pulse(t,1.65,2.38,2.71,3.75)+.87*pulse(t,5.76,6.76,7.24,8.67)
    +.57*pulse(t,9.15,10.09,10.47,11.61)+.66*pulse(t,14.68,15.72,16.36,17.59);
   const squeeze=t=>lead?
    pulse(t,2.32,2.87,3.12,4.19)+.86*pulse(t,6,6.82,7.15,8.49)
    +.77*pulse(t,9.62,10.25,10.81,11.78)+.59*pulse(t,13.07,13.65,13.89,14.93):
    .64*pulse(t,.53,1.19,1.46,2.26)+.95*pulse(t,3.54,4.49,4.85,6.29)
    +pulse(t,7.67,8.46,8.71,9.9)+.72*pulse(t,12.25,13.19,13.72,15.21)
    +.42*pulse(t,16.48,16.95,17.12,17.67);
   const loose=1-wave;
   const open=reach(s-.22)*k*loose,tuck=squeeze(s)*k*loose;
   // The base pose already includes a small elbow bend. Bring the arm
   // closer to the hip and let it pass the skirt. Preserve the full wave.
   const relax=loose*(p.d?.face==='tired' ? .77 : 1);
   const lag=(delay,axis)=>swing(s-delay,axis)*loose;
   const depth=delay=>lag(delay,1)-side*lag(delay,2);
   const x=lag(0,0),z=depth(0);
   if(upper?.parent&&loose){
    upper.parent.getWorldQuaternion(tilt).invert();
    local.copy(up).applyQuaternion(tilt);
    tilt.setFromUnitVectors(up,local).slerp(identity,1-.83*relax);
    upper.quaternion.premultiply(tilt);
   }
   // Let the elbow sit slightly behind the wrist at rest. Release the
   // side constraint before the raised hand reaches shoulder height.
   upper?.rotateY(side*(.188*relax-.7*z));
   upper?.rotateZ(facing*(x+side*.036*relax));
   lower?.rotateY(side*(.058*relax-.028*tuck-.36*depth(.08)));
   lower?.rotateZ(facing*(.44*lag(.08,0)-side*.155*relax));
   lower?.rotateX(side*facing*(.094*open-.065*tuck+.34*depth(.14)));
   besideHip(arm,lag(.055,0),depth(.09),ease(1-wave/.56));
   wrist?.rotateY(side*(.148*relax+.045*open-.033*tuck-.46*depth(.14)));
   wrist?.rotateZ(facing*(.53*lag(.15,0)-side*(.196*relax-.055*tuck)));
   wrist?.rotateX(side*facing*(.088*open-.069*tuck+.135*wave*Math.sin((s-15.32)*7.1)));
   for(let i=0;i<4;i++){
    const [base,mid,tip]=fingers[i];
    const spread=reach(s-.23-i*.036)*(1-wave);
    const close=squeeze(s-.046*(3-i))*(1-wave);
    const ripple=wave*(.5+.5*Math.sin((s-15.05)*6.7-i*.63));
    const curl=k*((.15+i*.036)*close-(.072+i*.026)*spread+(.10+i*.025)*ripple);
    const z=-side*facing*curl;
    base?.rotateY(side*k*(i-1.45)*(.055*spread+.044*ripple-.015*close));
    base?.rotateZ(z*.8);mid?.rotateZ(z*1.24);tip?.rotateZ(z*.66);
   }
   thumb[0]?.rotateY(-side*(.11*open+.12*wave-.075*tuck));
   thumb[1]?.rotateZ(-side*facing*(.23*tuck+.06*wave));
   thumb[2]?.rotateZ(-side*facing*(.14*tuck+.054*open));
  }
 }
 // Apply after the 200% eye solver, which rewrites raw bones each frame.
 function gaze(){
  if(!yaw&&!pitch)return;
  for(const {bone,post,inverse} of eyes){
   bone.quaternion.multiply(inverse);
   bone.rotateY(yaw);bone.rotateX(pitch);
   bone.quaternion.multiply(post).normalize();
   bone.updateMatrixWorld(true);
  }
 }
 return {pose,gaze};
}
