import {build} from 'esbuild';
import {readFileSync,writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('.',import.meta.url)));
const licenses=['three','@pixiv/three-vrm'].map(name=>readFileSync('node_modules/'+name+'/LICENSE','utf8')).join('\n');
const result=await build({absWorkingDir:process.cwd(),entryPoints:['./viewer.js'],bundle:true,format:'esm',target:'es2022',minify:true,write:false,legalComments:'inline',banner:{js:'/*!\n'+licenses+'\n*/'}});
writeFileSync('../ui/vrm/viewer.js',result.outputFiles[0].contents);
