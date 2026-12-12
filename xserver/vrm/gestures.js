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
 const arms=['left','right'].map((key,i)=>{
  const part=name=>node(key+name);
  const fingers=['Index','Middle','Ring','Little'].map(name=>
   ['Proximal','Intermediate','Distal'].map(joint=>part(name+joint)));
  // The base driver writes the four long fingers, but not the thumb.
  const thumb=['Metacarpal','Proximal','Distal'].map(name=>part('Thumb'+name));
  return {side:i?-1:1,upper:part('UpperArm'),lower:part('LowerArm'),wrist:part('Hand'),
   fingers,thumb,rest:thumb.map(b=>b?.quaternion.clone())};
 });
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
 function pose(seconds,p,free=false){
  const s=seconds%18,sign=p.side??1;
  const k=p.still?0:(p.amount??1)*((p.soft||p.d?.face==='tired') ? .72 : 1);
  yaw=pitch=0;
  if(k&&!p.d?.gaze){
   let turn=0,nod=0;
   for(const [a,b,c,d,y,x] of looks){
    const now=pulse(s,a,b,c,d),follow=pulse(s,a+.12,b+.24,c+.06,d+.24);
    yaw+=y*now;pitch+=x*now;turn+=y*follow;nod+=x*follow;
   }
   const strength=Math.min(1.06,k);
   yaw*=sign*strength;pitch*=facing*strength;
   head?.rotateY(turn*sign*strength*(eyes.length ? .31 : .67));
   if(p.tilt!==false)head?.rotateX(nod*facing*strength*.38);
  }
  for(const {side,upper,lower,wrist,fingers,thumb,rest} of arms){
   for(let j=0;j<thumb.length;j++)thumb[j]?.quaternion.copy(rest[j]);
   if(!k)continue;
   const lead=side===-sign;
   const wave=lead&&p.wave&&!free?pulse(s,14.2,15.15,16.85,17.78):0;
   // Open one palm near the start of the full shot. The other hand
   // answers later and with a shorter reach. Give the wrist time to settle.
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
   const lift=reach(s)*k*(1-wave),bend=reach(s-.12)*k*(1-wave);
   const open=reach(s-.22)*k*(1-wave),tuck=squeeze(s)*k*(1-wave);
   upper?.rotateZ(side*facing*(.145*lift+.038*tuck));
   lower?.rotateY(-side*(.34*bend+.115*tuck));
   lower?.rotateX(side*facing*(.24*open-.094*tuck));
   wrist?.rotateY(side*(.19*open-.151*tuck));
   wrist?.rotateZ(side*facing*(.135*open-.087*tuck));
   wrist?.rotateX(side*facing*(.24*open-.15*tuck+.135*wave*Math.sin((s-15.32)*7.1)));
   for(let i=0;i<4;i++){
    const [base,mid,tip]=fingers[i];
    const spread=reach(s-.23-i*.036)*(1-wave);
    const close=squeeze(s-.046*(3-i))*(1-wave);
    const ripple=wave*(.5+.5*Math.sin((s-15.05)*6.7-i*.63));
    const curl=k*((.22+i*.048)*close-(.072+i*.026)*spread+(.10+i*.025)*ripple);
    const z=-side*facing*curl;
    base?.rotateY(side*k*(i-1.45)*(.055*spread+.044*ripple-.015*close));
    base?.rotateZ(z*.8);mid?.rotateZ(z*1.24);tip?.rotateZ(z*.66);
   }
   thumb[0]?.rotateY(-side*(.20*open+.12*wave-.092*tuck));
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
