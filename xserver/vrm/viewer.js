import {loadOrbit,orbitRig,orbitShot,orbitCue} from './orbit.js';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {OrbitControls} from 'three/addons/controls/OrbitControls.js';
import {VRMLoaderPlugin,VRMUtils} from '@pixiv/three-vrm';
import {duration,poseDriver,sequence,shot,direct,gazeDriver} from './motion.js';

import {portraitMixer} from './portrait.js';
import {gestureDriver} from './gestures.js';

export async function viewer(host,buffer,options){
 const manager=new T.LoadingManager();
 manager.setURLModifier(url=>{if(!url.startsWith('blob:'))throw Error('外部ファイルは読み込めません');return url});
 const loader=new GLTFLoader(manager);
 loader.register(parser=>new VRMLoaderPlugin(parser));
 const gltf=await loader.parseAsync(buffer,'');
 const vrm=gltf.userData.vrm;
 if(!vrm)throw Error('モデルが読み込めません');
 VRMUtils.rotateVRM0(vrm);
 const scene=new T.Scene();
 scene.add(vrm.scene);
 vrm.scene.traverse(o=>{if(o.isMesh)o.frustumCulled=false});
 const portrait=portraitMixer(vrm.expressionManager,options.face);
 const drive=poseDriver(vrm),updateModel=gazeDriver(vrm);
 const gestures=gestureDriver(vrm),rig=orbitRig(vrm);
 let base=sequence(options.motion),plan=direct(base,options.direction);
 let contact=options.direction?.eyeContact??options.eyeContact??false;
 drive(0,plan);vrm.update(0);vrm.scene.updateMatrixWorld(true);
 const vec=new T.Vector3();
 const bone=name=>vrm.humanoid.getRawBoneNode(name);
 const heightOf=name=>bone(name)?.getWorldPosition(vec).y;
 const face=heightOf('leftEye')??heightOf('head')*1.045;
 const bounds=new T.Box3().setFromObject(vrm.scene,true);
 const floor=bounds.min.y, h=Math.max(bounds.max.y-floor,(face-floor)*1.095);
 if(!Number.isFinite(h)||h<=0||!Number.isFinite(face))throw Error('身長を計算できません');
 const eyeSpan=bone('leftEye')&&bone('rightEye')?bone('leftEye').getWorldPosition(vec).distanceTo(bone('rightEye').getWorldPosition(new T.Vector3())):0;
 const faceScale=T.MathUtils.clamp(eyeSpan*5/h,.27,.52);
 const cam=new T.PerspectiveCamera(20,9/16,h*.008,h*45);
 const renderer=new T.WebGLRenderer({alpha:true,antialias:true,powerPreference:'low-power'});
 const canvas=renderer.domElement;
 const stage=host.querySelector('.vs-screen');
 stage.prepend(canvas);
 canvas.setAttribute('aria-label','3Dモデル');
 const light=new T.DirectionalLight(0xfff9f4,1.6);light.position.set(-2,3,4);
 scene.add(new T.HemisphereLight(0xfffcff,0xf4efff,1.48),light);
 const orbit=new OrbitControls(cam,canvas);
 orbit.minDistance=h*.37;orbit.maxDistance=h*6;orbit.enableDamping=true;
 orbit.minPolarAngle=.13;orbit.maxPolarAngle=3.01;orbit.enabled=false;
 canvas.style.touchAction='pan-y';
 const use=(s)=>host.querySelector(s);
 const play=use('[data-vs-play]'),freeBtn=use('[data-vs-free]'),reset=use('[data-vs-reset]');
 const stamp=use('.vs-shot'),bar=use('.vs-fill');
 let portraitView=false,free=false,playing=!matchMedia('(prefers-reduced-motion: reduce)').matches;
 let active=true,disposed=false,last=0,elapsed=0,frame=0,dirty=true,ratio=1;
 const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
 let target=new T.Vector3();
 let quality=1,slow=0,fast=0;
 // Bind the optional clip only on explicit selection. Ignore stale asynchronous loads.
 let reach=null,waiting=false,ticket=0;
 function clearReach(){
  rig.restore();
  const ih=vrm.expressionManager?.getExpression('ih');
  if(ih)ih.weight=0;
 }
 function selectReach(){
  const request=++ticket;
  if(reach){clearReach();reach=null}
  waiting=options.motion==='orbit';
  if(!waiting)return;
  stamp.textContent='動きを読み込んでいます';
  loadOrbit().then(clip=>{
   if(disposed||request!==ticket)return;
   reach=rig.bind(clip);waiting=false;
   vrm.springBoneManager?.reset();
   sync();
  }).catch(()=>{
   if(disposed||request!==ticket)return;
   stamp.textContent='動きを読み込めませんでした。「最初から」で再試行';
  });
 }
 selectReach();
 function camera(v){
  const y=v.scale<.95?face+h*(v.focus-.88):floor+h*v.focus;
  const size=h*Math.max(v.scale,faceScale)*Math.max(1,.55/cam.aspect);
  const distance=size/(2*Math.tan(T.MathUtils.degToRad(cam.fov/2)));
  target.set(h*(v.pan||0),y,0);
  if(v.scale<=.5){
   const head=vrm.humanoid.getNormalizedBoneNode('head').getWorldPosition(vec);
   // Keep the close-up framed without cancelling the full lateral gesture.
   target.x=head.x*.66;target.z=head.z;
   target.y+=head.y-(heightRest);
  }
  cam.position.set(distance*Math.sin(v.yaw),distance*v.pitch,distance*Math.cos(v.yaw)).add(target);
  cam.lookAt(target);
 }
 const heightRest=vrm.humanoid.getNormalizedBoneNode('head').getWorldPosition(vec).y;
 const resize=new ResizeObserver(()=>{
  const w=stage.clientWidth,hp=stage.clientHeight;if(!w||!hp)return;
  cam.aspect=w/hp;cam.updateProjectionMatrix();
  ratio=Math.min(devicePixelRatio||1,1.65,960/w,1600/hp);
  renderer.setPixelRatio(ratio*quality);renderer.setSize(w,hp,false);dirty=true;schedule();
 });
 resize.observe(stage);
 function sync(){
  play.textContent=playing?'一時停止':'再生';
  freeBtn.textContent=free?'紹介に戻る':'3Dで見る';
  freeBtn.setAttribute('aria-pressed',String(free));
  reset.textContent=free?'正面に戻す':'最初から';
  orbit.enabled=free;canvas.style.touchAction=free?'none':'pan-y';
  use('.vs-help').textContent=free?'ドラッグで回転　ピンチやホイールで拡大・縮小':'';
  dirty=true;last=0;schedule();
 }
 function toggle(){
  portraitView=false;
  free=!free;
  if(free){orbit.target.copy(target);orbit.update()}
  sync();
 }
 function rewind(){
  portraitView=false;
  if(free){
   orbit.reset();camera({yaw:0,pitch:0,focus:.5,scale:1.18});orbit.target.copy(target);orbit.update();
  }else{
   if(waiting)selectReach();
   elapsed=0;base=sequence(options.motion);plan=direct(base,options.direction);playing=true;
   vrm.springBoneManager?.reset();
  }
  sync();
 }
 const events=new AbortController();
 const on=(el,name,fn)=>el.addEventListener(name,fn,{signal:events.signal});
 on(play,'click',()=>{playing=!playing;sync()});on(freeBtn,'click',toggle);on(reset,'click',rewind);
 orbit.addEventListener('change',()=>{dirty=true;schedule()});
 on(canvas,'webglcontextlost',ev=>{ev.preventDefault();stamp.textContent='描画を中断しました';active=false});
 on(canvas,'webglcontextrestored',()=>{active=true;sync()});
 const visible=new IntersectionObserver(([entry])=>{active=entry.isIntersecting;last=0;schedule()});
 visible.observe(stage);on(document,'visibilitychange',()=>{last=0;schedule()});
 function schedule(){if(!disposed&&active&&!document.hidden&&!frame)frame=requestAnimationFrame(update)}
 function update(now){
  frame=0;if(waiting||!active||disposed||document.hidden)return;
  if(!dirty&&last&&now-last<31){schedule();return}
  // Camera and poses run in real time. Only spring physics needs a bounded step.
  const delta=playing&&last?(now-last)/1000:0;
  last=now;elapsed+=delta;
  const dt=Math.min(.08,delta);
  if(delta>0){
   slow=delta>.063?slow+1:0;fast=delta<.042?fast+1:0;
   if((slow>=5&&quality>.55)||(fast>=125&&quality<1)){
    quality=slow?Math.max(.55,quality-.2):Math.min(1,quality+.1);
    slow=fast=0;renderer.setPixelRatio(ratio*quality);
   }
  }
  const activeReach=reach&&!plan.still;
  const s=elapsed%duration,v=portraitView?{label:'顔の動き',yaw:0,scale:.34,focus:.88,pitch:.025}:activeReach?orbitShot(s):shot(s,plan);
  dirty=false;
  if(free)orbit.update();
  drive(s,plan,v.yaw,free);
  if(activeReach){
   portrait.apply(s,plan,free,reach(s));
  }else{
   portrait.apply(s,plan,free);
   gestures.pose(s,plan,free,portrait.glance);
  }
  if(!free)camera(v);
  updateModel(cam,contact,dt);
  if(!activeReach)gestures.gaze();
  const text=free?'自由視点':v.label;
  if(stamp.textContent!==text)stamp.textContent=text;
  bar.style.transform='scaleX('+(free?0:s/duration)+')';
  renderer.render(scene,cam);if(playing||dirty)schedule();
 }
 function dispose(){
  if(disposed)return;disposed=true;cancelAnimationFrame(frame);events.abort();resize.disconnect();visible.disconnect();
  orbit.dispose();VRMUtils.deepDispose(vrm.scene);renderer.dispose();renderer.forceContextLoss();canvas.remove();
 }
 on(window,'pagehide',e=>{if(!e.persisted)dispose()});
 sync();
 function setDirection(direction){
  if(reach&&direction?.amount==='still')clearReach();
  options.direction=direction;plan=direct(base,direction);contact=direction?.eyeContact??false;sync();
 }
 function setMotion(motion,direction=options.direction){
  portraitView=false;options.motion=motion;free=false;elapsed=0;base=sequence(motion);playing=!reduced;selectReach();vrm.springBoneManager?.reset();setDirection(direction);
 }
 function seek(seconds,animateFace=false){
  portraitView=animateFace;elapsed=options.motion==='orbit'&&!plan.still?orbitCue(seconds):seconds;free=false;playing=animateFace;vrm.springBoneManager?.reset();sync();
 }
 function setFace(values){portrait.set(values);dirty=true;schedule()}
 return {dispose,setMotion,setDirection,seek,expressions:portrait.list,setFace};
}
export {sample} from './sample.js';
