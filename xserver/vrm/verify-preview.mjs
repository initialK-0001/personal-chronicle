// Called only by the disposable loopback server in tests/vrm-http.py.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {openPreview} from '../ui/vrm/preview.js';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {VRMLoaderPlugin,VRMUtils} from '@pixiv/three-vrm';
import {poseDriver,sequence,shot} from './motion.js';
const {url,file,csrf,cookie,full}=JSON.parse(readFileSync(0,'utf8'));
const {origin,hostname}=new URL(url);
assert.equal(hostname,'127.0.0.1');
const input=readFileSync(file),size=input.readUInt32LE(12);
const original=JSON.parse(input.subarray(20,20+size).toString());
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
let first,wireHash;
const send=async(url,opts)=>{
 const r=await fetch(url,{...opts,mode:'cors',headers:{...opts.headers,origin,...(cookie?{cookie}:{})}});
 assert.equal(r.status,200);
 assert.equal(r.headers.get('cross-origin-resource-policy'),'same-origin');
 assert.match(r.headers.get('cache-control'),/no-store/);
 const wire=Buffer.from(await r.arrayBuffer());
 assert.equal(wire.subarray(0,4).toString(),'BTP1');
 assert.ok(!wire.includes(input.subarray(0,36)));
 wireHash=hash(wire);
 return new Response(wire,{headers:r.headers});
};
const p=await openPreview(url,csrf,send);
first=wireHash;
const src=input.subarray(28+size),doc=p.scene;
const bin=Buffer.from(await (await fetch(doc.buffers[0].uri)).arrayBuffer());
assert.equal(bin.length,doc.buffers[0].byteLength);
const viewHash=(d,bytes,n)=>{
 const v=d.bufferViews[n],from=v.byteOffset||0;
 return hash(bytes.subarray(from,from+v.byteLength));
};
const canonical=(d,bytes)=>{
 const data=structuredClone(d);
 for(const v of data.images??[])v.bufferView=viewHash(d,bytes,v.bufferView);
 for(const a of data.accessors??[])for(const item of [a,a.sparse?.indices,a.sparse?.values]){
  if(item?.bufferView!=null)item.bufferView=viewHash(d,bytes,item.bufferView);
 }
 const meta=data.extensions.VRMC_vrm?.meta;
 if(meta?.thumbnailImage!=null){
  if(data.images.length>(doc.images?.length||0))data.images.splice(meta.thumbnailImage,1);
  delete meta.thumbnailImage;
  if(!data.images.length)delete data.images;
 }
 delete data.asset.generator;
 delete data.buffers;delete data.bufferViews;
 return data;
};
assert.deepEqual(canonical(doc,bin),canonical(original,src));
const hashes=(d,bytes)=>d.bufferViews.map((v,i)=>viewHash(d,bytes,i));
const origHashes=hashes(original,src);
if(doc.bufferViews.length<original.bufferViews.length){
 const cover=original.images[original.extensions.VRMC_vrm.meta.thumbnailImage];
 origHashes.splice(cover.bufferView,1);
}
assert.deepEqual(hashes(doc,bin),origHashes);
console.log('表示データの一致',doc.bufferViews.length,'範囲',doc.images?.length??0,'画像');
if(full){
 // Compare the loader, material settings, world transforms, skin and expression weights.
 // Image bytes are compared above. No screen or graphics context is used in this test.
 globalThis.self=globalThis;
 globalThis.ProgressEvent??=class extends Event { constructor(name,details){super(name);Object.assign(this,details)} };
 globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}});
 const loader=new GLTFLoader();
 loader.manager.setURLModifier(uri=>{assert.ok(uri.startsWith('blob:'));return uri});
 loader.register(parser=>new VRMLoaderPlugin(parser));
 const read=async source=>{
  const {userData:{vrm}}=await loader.parseAsync(source,'');
  VRMUtils.rotateVRM0(vrm);
  const drive=poseDriver(vrm),plan=sequence('wave');
  const digest=createHash('sha256');
  for(let n=0;n<=540;n++){
   const t=n/30;drive(t,plan,shot(t,plan).yaw);vrm.update(1/30);vrm.scene.updateMatrixWorld(true);
   vrm.scene.traverse(o=>{
    digest.update(new Uint8Array(new Float64Array(o.matrixWorld.elements).buffer));
    if(o.morphTargetInfluences)digest.update(new Uint8Array(new Float64Array(o.morphTargetInfluences).buffer));
    if(n===0&&o.isMesh)for(const m of [].concat(o.material)){
     digest.update(JSON.stringify([m.type,m.color?.getHex(),m.opacity,m.side,m.alphaTest,m.transparent,m.outlineWidthFactor]));
    }
   });
  }
  VRMUtils.deepDispose(vrm.scene);
  return digest.digest('hex');
 };
 const a=await read(input.buffer.slice(input.byteOffset,input.byteOffset+input.length));
 const b=await read(doc);
 assert.equal(a,b);
 console.log('541時点で関節、表情とメッシュの変換が一致',a.slice(0,14));
}
p.release();
if(!full||input.length<100000){
 const b=await openPreview(url,csrf,send);b.release();assert.notEqual(first,wireHash);
 for(const change of ['modify','truncate','replay']){
  await assert.rejects(openPreview(url,csrf,async(u,opts)=>{
   if(change==='replay')opts.body=(await crypto.subtle.exportKey('spki',(await crypto.subtle.generateKey({name:'ECDH',namedCurve:'P-256'},false,['deriveBits'])).publicKey));
   const r=await send(u,opts),d=new Uint8Array(await r.arrayBuffer());
   if(change==='modify')d[d.length-1]^=1;
   return new Response(change==='truncate'?d.slice(1):d,{headers:r.headers});
  }));
 }
 console.log('暗号化結果の変化と改変・切断・別の鍵での拒否を確認');
}
