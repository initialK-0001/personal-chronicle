// Public and private previews use the same sorted expression slots for this VRM.
// An empty vector keeps the original performance. Otherwise the first value is
// the automatic mix and the rest are sparse [slot, percent] pairs.
export function portraitMixer(manager,initial){
 const map=manager?.expressionMap??{};
 const names=Object.keys(map).sort();
 const eyes=new Set(['blink','blinkLeft','blinkRight','lookUp','lookDown','lookLeft','lookRight']);
 const auto=['happy','relaxed','aa','angry','sad'].map(key=>map[key]).filter(Boolean);
 const list=names.map((name,id)=>({name,id,binary:!!map[name].isBinary})).filter(x=>!eyes.has(x.name));
 let strength=1,weights=[];
 function set(values){
  for(const [exp] of weights)exp.weight=0;
  weights=[];strength=1;
  if(!Array.isArray(values)||!values.length)return;
  strength=values[0]/100;
  for(let i=1;i<values.length;i+=2){
   const name=names[values[i]];
   if(name!==undefined&&!eyes.has(name))weights.push([map[name],values[i+1]/100]);
  }
 }
 set(initial);
 // Called exactly once after the pose driver rewrites all five automatic channels.
 function apply(){
  if(strength!==1)for(const exp of auto)exp.weight*=strength;
  for(const [exp,amount] of weights){
   const value=amount+(auto.includes(exp)?exp.weight:0);
   exp.weight=Math.max(-1,Math.min(2,value));
  }
 }
 return {list,set,apply};
}
