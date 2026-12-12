// The first number is the automatic expression mix. Remaining pairs are
// sorted expression slots and percentages. 65534 controls horizontal
// glances, 65535 controls brow and lip movement. Both are optional.
export function portraitMixer(manager,initial){
 const map=manager?.expressionMap??{};
 const names=Object.keys(map).sort();
 const eyes=new Set(['blink','blinkLeft','blinkRight','lookUp','lookDown','lookLeft','lookRight']);
 const auto=['happy','relaxed','aa','angry','sad'].map(key=>map[key]).filter(Boolean);
 const find=key=>map['Fcl_'+key]??map[key];
 const brow=find('BRW_Joy'),mouth=find('MTH_Fun'),grin=find('MTH_Joy');
 const split=!!(brow&&mouth&&!brow.isBinary&&!mouth.isBinary);
 const eyeSmile=name=>/^(?:happy|(?:Fcl_)?(?:ALL_Joy|EYE_Joy(?:_[LR])?))$/i.test(name);
 const list=names.map((name,id)=>({name,id,binary:!!map[name].isBinary||eyeSmile(name)})).filter(x=>x.id<65534&&!eyes.has(x.name));
 const parts=[brow,mouth,grin].filter(Boolean);
 // Slots such as aa and MTH_Joy can both open the same mouth.
 const openings=new Set(names.filter(k=>/^(?:aa|ih|ou|ee|oh|jawOpen|mouthOpen|(?:Fcl_)?MTH_(?:A|I|U|E|O|Joy|Surprised))$/i.test(k)).map(k=>map[k]));
 const clamp=x=>Math.max(-1,Math.min(2,x));
 let glance=.4,strength=1,weights=new Map(),amount=0;
 function set(values){
  for(const exp of weights.keys())exp.weight=0;
  for(const exp of parts)exp.weight=0;
  weights.clear();glance=.4;strength=1;amount=0;
  if(!Array.isArray(values)||!values.length)return;
  strength=values[0]/100;
  let requested;
  for(let i=1;i<values.length;i+=2){
   if(values[i]===65534){glance=Math.max(0,Math.min(100,values[i+1]))/100;continue}
   if(values[i]===65535){requested=Math.max(0,Math.min(100,values[i+1]));continue}
   const name=names[values[i]];
   if(name===undefined||eyes.has(name))continue;
   const v=values[i+1]/100;
   weights.set(map[name],eyeSmile(name)?(v>.5?1:0):v);
  }
  const standard=weights.get(map.neutral)===1&&weights.has(mouth);
  amount=split?(requested??(standard?45:0))/100:0;
 }
 set(initial);
 // Each beat has its own easing and hold. A quiet interval straddles the loop.
 const ramp=x=>x<=0?0:x>=1?1:x*x*(3-2*x);
 const beat=(t,start,top,hold,end)=>ramp((t-start)/(top-start))*ramp((end-t)/(end-hold));
 function phrase(t,free,plan){
  return (free||plan.bow===false?0:beat(t,.22,.96,1.35,2.24))
   -.64*beat(t,2.36,3.27,3.72,4.57)+.63*beat(t,4.3,5.12,5.4,6.26)
   -.78*beat(t,6.2,7.15,7.73,8.74)+.42*beat(t,8.5,9.28,9.48,10.15)
   -.55*beat(t,10.1,10.62,10.9,11.45)+beat(t,11.32,11.96,12.48,13.26)
   -.64*beat(t,13.76,14.34,14.47,15.08)
   +((free||!plan.wave) ? .56 : 1)*beat(t,14.9,15.72,16.48,17.38);
 }
 // poseDriver rewrites the five automatic channels before every call.
 // Always reconstruct the manual baseline, even on pause, seek or loop.
 function apply(seconds=0,plan={},free=false,performance=null){
  if(performance){
   if(map.blink)map.blink.weight=performance.blink;
   if(map.blinkRight)map.blinkRight.weight=0;
   if(map.blinkLeft)map.blinkLeft.weight=0;
   if(map.aa)map.aa.weight=performance.aa;
   if(map.ih)map.ih.weight=0;
  }
  if(strength!==1)for(const exp of auto)exp.weight*=strength;
  let smile=0,relax=0;
  if(split){
   for(const exp of parts)exp.weight=0;
   smile=map.happy?.weight??0;relax=map.relaxed?.weight??0;
   if(map.relaxed)map.relaxed.weight=0;
  }
  // The driver supplies a partial happy weight, including in automatic
  // mode. A deliberate full-eye smile is restored from the saved slots.
  if(map.happy)map.happy.weight=0;
  for(const [exp,value] of weights)exp.weight=clamp(value+(auto.includes(exp)?exp.weight:0));
  // Keep the explicitly chosen eye shape. Never use an intermediate
  // full-face Joy to articulate an open-eyed smile.
  if(split&&(smile||relax)){
   if(brow.weight>=0)brow.weight=clamp(brow.weight+.45*smile);
   if(mouth.weight>=0)mouth.weight=clamp(mouth.weight+.5*smile+.6*relax);
  }
  const t=seconds%18;
  const closed=plan.d?.mouth==='closed';
  const still=plan.still||plan.amount===0;
  // Single inhales, not a speech cycle. The second peak doubles as
  // the editor's held close-up. Preserve negative corrections and stills.
  if(performance&&!closed){
   if(map.ih&&!weights.has(map.ih))map.ih.weight=performance.ih*strength;
  }else if(!still||closed){
   const open=closed?0:.74*beat(t,.74,1.04,1.18,1.66)+beat(t,13.27,13.62,13.76,14.10);
   const vowel=map.aa;
   let hasShape=false;
   for(const exp of openings){
    if(exp!==vowel&&exp.weight>0)hasShape=true;
    if(exp.weight>0)exp.weight*=exp.isBinary?Number(open>=.98):open;
   }
   const expressive=plan.d?.smile!=='off'&&plan.d?.smile!=='small'&&plan.d?.smile!=='end';
   if(open&&expressive&&vowel&&!vowel.isBinary&&!hasShape&&!weights.has(vowel)){
    vowel.weight=Math.max(vowel.weight,open*(.19*strength+.28*amount));
   }
  }
  if(!amount||still)return;
  const scale=amount*(plan.d?.amount==='small' ? .65 : 1);
  const lead=phrase(t,free,plan),follow=phrase(t-.17,free,plan);
  const adjust=(exp,delta)=>{if(exp.weight>=0&&exp.weight<1)exp.weight=Math.max(0,Math.min(1,exp.weight+delta))};
  adjust(brow,lead*scale*.23);
  if(plan.d?.smile!=='off'){
   adjust(mouth,follow*scale*.21);
  }
 }
 return {list,set,apply,get glance(){return glance}};
}
