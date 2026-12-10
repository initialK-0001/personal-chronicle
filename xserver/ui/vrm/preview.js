// BTP1: one ephemeral ECDH exchange, one authenticated scene record and 1 MiB data records.
const MiB=1048576;
const P256={name:'ECDH',namedCurve:'P-256'};
const invalid=()=>{throw Error('保護された3Dデータを確認できません')};
function join(...parts){
 const bytes=new Uint8Array(parts.reduce((n,p)=>n+p.byteLength,0));
 let offset=0;
 for(const p of parts){bytes.set(new Uint8Array(p),offset);offset+=p.byteLength}
 return bytes;
}
export async function openPreview(url,csrf='',send=fetch){
 const subtle=globalThis.crypto?.subtle;
 if(!subtle)throw Error('このブラウザーでは保護された3D表示を利用できません');
 const pair=await subtle.generateKey(P256,false,['deriveBits']);
 const client=await subtle.exportKey('spki',pair.publicKey);
 const headers={'Content-Type':'application/octet-stream'};
 if(csrf)headers['X-CSRF-Token']=csrf;
 const r=await send(url,{method:'POST',body:client,headers,credentials:csrf?'same-origin':'omit',cache:'no-store',redirect:'error',mode:'same-origin'});
 if(!r.ok||r.headers.get('content-type')?.split(';')[0]!=='application/octet-stream')invalid();
 const data=new Uint8Array(await r.arrayBuffer());
 if(data.length<136||new DataView(data.buffer).getUint32(0)!==0x42545031)invalid();
 const head=data.subarray(0,103),server=head.subarray(4,95);
 const sizes=new DataView(data.buffer,95,8);
 const metaSize=sizes.getUint32(0),byteLength=sizes.getUint32(4);
 if(!metaSize||metaSize>16*MiB||!byteLength||byteLength>68*MiB||
    data.length!==103+metaSize+byteLength+16*(1+Math.ceil(byteLength/MiB)))invalid();
 const peer=await subtle.importKey('spki',server,P256,false,[]);
 const secret=await subtle.deriveBits({name:'ECDH',public:peer},pair.privateKey,256);
 const material=await subtle.importKey('raw',secret,'HKDF',false,['deriveKey']);
 new Uint8Array(secret).fill(0);
 const key=await subtle.deriveKey({name:'HKDF',salt:join(client,server),info:new TextEncoder().encode('BNT preview 1'),hash:'SHA-256'},
   material,{name:'AES-GCM',length:256},false,['decrypt']);
 let offset=head.length,count=0;
 async function read(length){
  const iv=new Uint8Array(12);new DataView(iv.buffer).setUint32(8,count++);
  const bytes=data.subarray(offset,offset+length+16);
  offset+=bytes.length;
  return subtle.decrypt({name:'AES-GCM',iv,additionalData:join(head,iv.subarray(8)),tagLength:128},key,bytes);
 }
 const scene=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(await read(metaSize)));
 if(scene.buffers?.length!==1||scene.buffers[0].byteLength!==byteLength||'uri' in scene.buffers[0]||
    scene.images?.some(image=>'uri' in image))invalid();
 const parts=[];
 for(let left=byteLength;left>0;left-=MiB)parts.push(await read(Math.min(left,MiB)));
 const uri=URL.createObjectURL(new Blob(parts));
 scene.buffers[0].uri=uri;
 return {scene,release:()=>URL.revokeObjectURL(uri)};
}
