import JSZip from 'jszip';
import { tool, files, field, input, number, option, outputFile, check, stem } from './fields.js';
import { formatBytes } from '../utils.js';
import { encrypt, decrypt, hex } from './crypto.js';

const one=files('File');
const many=files('Files','',true);
const directory={...many,label:'Folder',webkitdirectory:true};
const password=field('password','Password','password',{required:true});
const getBytes=async file=>new Uint8Array(await file.arrayBuffer());
const digest=async file=>hex(await crypto.subtle.digest('SHA-256',await file.arrayBuffer()));
const pathFor=file=>file.webkitRelativePath||file.name;

const magic=[
  ['PNG','89504e470d0a1a0a'],['JPEG','ffd8ff'],['GIF','47494638'],['PDF','255044462d'],['ZIP container','504b0304'],['Empty ZIP','504b0506'],
  ['GZIP','1f8b'],['7-Zip','377abcaf271c'],['RAR','526172211a07'],['TIFF (LE)','49492a00'],['TIFF (BE)','4d4d002a'],
  ['Windows BMP','424d'],['MP3 with ID3','494433'],['Ogg','4f676753'],['FLAC','664c6143'],['WOFF','774f4646'],['WOFF2','774f4632'],
  ['OpenType','4f54544f'],['TrueType','00010000'],['WebAssembly','0061736d'],['SQLite','53514c69746520666f726d6174203300'],
  ['MKV / WebM container','1a45dfa3'],
];
async function inspectHeader(file) {
  const bytes=await getBytes(file.slice(0,512));
  const head=hex(bytes);
  const chars=new TextDecoder().decode(bytes);
  const box=chars.slice(8,12);
  let type=magic.find(([,prefix])=>head.startsWith(prefix))?.[0];
  if (chars.startsWith('RIFF')) type={WEBP:'WebP',WAVE:'WAV','AVI ':'AVI'}[box]||'RIFF';
  if (chars.slice(4,8)==='ftyp') type={avif:'AVIF',avis:'AVIF',heic:'HEIC',heix:'HEIC',mif1:'HEIF','qt  ':'QuickTime'}[box]||'ISO base media (MP4 family)';
  if(!type && !file.size) type='Empty file';
  if(!type) {
    try {
      const text = new TextDecoder('utf-8',{fatal:true}).decode(bytes,{stream:bytes.length<file.size});
      if (!/[\x00-\x08\x0e-\x1f]/.test(text)) type='UTF-8 text candidate';
    } catch { /* Unknown binary input */ }
  }
  return {bytes, type:type||'Unknown signature'};
}
function fileSummary(file) {
  return 'Name: '+file.name+'\nSize: '+formatBytes(file.size)+' ('+file.size+' bytes)\nBrowser MIME: '+(file.type||'Unknown')+
    '\nModified: '+new Date(file.lastModified).toISOString();
}
function inventory(files) {
  const types=new Map();
  let total=0;
  for(const file of files){
    const extension=/\.([^.]+)$/.exec(file.name)?.[1]?.toLowerCase()||'(no extension)';
    const entry=types.get(extension)||{count:0,size:0};
    entry.count++;entry.size+=file.size;
    total+=file.size;
    types.set(extension,entry);
  }
  return {types,total};
}
export const fileTools={
  'batch-rename':tool('Rename copies of selected files and download them in a ZIP.',[
    many,input('prefix','Filename prefix','photo-'),number('start','Starting index',1,0,1e9,1),number('padding','Minimum digits',3,1,12,1),option(['Keep extension','Remove extension']),
  ],async ({files,prefix,start,padding,mode})=>{
    check(!/[\\/:*?"<>|\x00-\x1f]/.test(prefix),'Choose a prefix that is safe in a filename.');
    const zip=new JSZip();
    const names=files.map((file,i)=>{
      const extension=mode==='Keep extension'?file.name.slice(stem(file.name).length):'';
      const name=prefix+String(start+i).padStart(padding,'0')+extension;
      zip.file(name,file);
      return file.name+' → '+name;
    });
    return {text:names.join('\n'),downloads:[{name:'renamed-files.zip',blob:await zip.generateAsync({type:'blob'})}]};
  }),
  'encrypt-file':tool('Encrypt a file locally with AES-GCM and a password.',[one,password],async ({files:[file],password})=>{
    const data=await encrypt(await getBytes(file),password);
    return {downloads:[outputFile(file.name+'.wrmt',data,'application/octet-stream')]};
  }),
  'decrypt-file':tool('Decrypt a WRMT file using its password.',[one,password],async ({files:[file],password})=>{
    const data=await decrypt(await getBytes(file),password);
    return {downloads:[outputFile(file.name.replace(/\.wrmt$/,'')||'decrypted-file',data,'application/octet-stream')]};
  }),
  'duplicate-files':tool('Group selected files by exact content using SHA-256.',[many],async ({files},{signal})=>{
    const groups=new Map();
    for(const file of files){
      signal.throwIfAborted();
      const hash=await digest(file);
      const group=groups.get(hash)||[];
      group.push(file.name+' ('+formatBytes(file.size)+')');
      groups.set(hash,group);
    }
    return [...groups.values()].filter(group=>group.length>1).map(group=>group.join('\n')).join('\n\n')||'No exact duplicates found.';
  }),
  'file-compare':tool('Compare two files byte-for-byte and locate the first difference.',[many],async ({files},{signal})=>{
    check(files.length===2,'Select exactly two files.');
    const [a,b]=files;
    const block=1024*1024;
    const limit=Math.min(a.size,b.size);
    let difference=-1;
    for(let offset=0;offset<limit;offset+=block){
      signal.throwIfAborted();
      const [first,second]=await Promise.all([getBytes(a.slice(offset,offset+block)),getBytes(b.slice(offset,offset+block))]);
      const index=first.findIndex((value,i)=>value!==second[i]);
      if(index!==-1){difference=offset+index;break;}
    }
    if(difference<0&&a.size!==b.size)difference=limit;
    return a.name+' ('+a.size+' bytes)\n'+b.name+' ('+b.size+' bytes)\n\n'+
      (difference<0?'Files are identical.':'First difference at byte offset '+difference+' (zero-based).');
  }),
  'file-inspector':tool('Inspect file metadata, detected type and a hexadecimal preview.',[one],async ({files:[file]})=>{
    const {bytes,type}=await inspectHeader(file);
    const view=[];
    for(let i=0;i<Math.min(256,bytes.length);i+=16){
      const line=bytes.slice(i,i+16);
      view.push(i.toString(16).padStart(4,'0')+'  '+Array.from(line,byte=>byte.toString(16).padStart(2,'0')).join(' ').padEnd(47)+
        '  '+Array.from(line,byte=>byte>=32&&byte<127?String.fromCharCode(byte):'.').join(''));
    }
    return fileSummary(file)+'\nSignature: '+type+'\n\n'+view.join('\n');
  }),
  'file-size-analyzer':tool('Rank selected files by size and see the largest items.',[many],({files})=>{
    const {total}=inventory(files);
    return 'Total: '+formatBytes(total)+'\n\n'+files.slice().sort((a,b)=>b.size-a.size)
      .map(file=>formatBytes(file.size)+'  '+(total?(file.size/total*100).toFixed(1):'0')+'%  '+pathFor(file)).join('\n');
  }),
  'file-type-detector':tool('Identify a file by its bytes and compare the browser-reported type.',[one],async ({files:[file]})=>{
    const {type}=await inspectHeader(file);
    return 'Detected: '+type+'\n'+fileSummary(file);
  }),
  'folder-inspector':tool('Inventory the files, total size and extensions in a folder.',[directory],({files})=>{
    const {types,total}=inventory(files);
    const folders=new Set(files.flatMap(file=>{
      const parts=pathFor(file).split('/').slice(0,-1);
      return parts.map((_,i)=>parts.slice(0,i+1).join('/'));
    }));
    return files.length+' files in '+folders.size+' directories\nTotal: '+formatBytes(total)+'\n\n'+
      [...types].sort((a,b)=>b[1].size-a[1].size).map(([type,{count,size}])=>type+': '+count+' files, '+formatBytes(size)).join('\n');
  }),
};
