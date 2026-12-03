import { decodeFileText } from './utils.js';
import { parseDelimited } from './v2/data.js';

const types={
  jpeg:['Image','JPEG image','image/jpeg'], png:['Image','PNG image','image/png'], webp:['Image','WebP image','image/webp'],
  gif:['Image','GIF image','image/gif'], bmp:['Image','BMP image','image/bmp'], avif:['Image','AVIF image','image/avif'],
  svg:['SVG','SVG image','image/svg+xml'], pdf:['PDF','PDF document','application/pdf'],
  csv:['CSV','CSV data','text/csv'], tsv:['CSV','Tab-separated data','text/tab-separated-values'],
  json:['JSON','JSON data','application/json'], zip:['ZIP','ZIP archive','application/zip'],
  audio:['Audio','Audio file','audio/*'], wav:['Audio','WAV audio','audio/wav'], mp3:['Audio','MP3 audio','audio/mpeg'],
  flac:['Audio','FLAC audio','audio/flac'], ogg:['Audio','Ogg audio','audio/ogg'],
  video:['Video','Video file','video/*'], mp4:['Video','MP4 video','video/mp4'], webm:['Video','WebM video','video/webm'],
  docx:['Office','Word document','application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  pptx:['Office','PowerPoint presentation','application/vnd.openxmlformats-officedocument.presentationml.presentation'],
  xlsx:['Office','Excel workbook','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  xls:['Office','Excel workbook','application/vnd.ms-excel'],
  text:['Text','Plain text','text/plain'], unknown:['Unknown','Unrecognized file type',''],
};
const extensions={
  ...Object.fromEntries(Object.keys(types).map(key=>[key,key])),
  jpg:'jpeg',jpe:'jpeg',txt:'text',md:'text',log:'text',jsonl:'text',m4a:'audio',aac:'audio',opus:'audio',
  mov:'video',m4v:'video',mkv:'video',avi:'video',ogv:'video',oga:'ogg',
};
const mimeTypes=Object.fromEntries(Object.entries(types).filter(([,value])=>value[2]).map(([key,value])=>[value[2],key]));
const maxSample=64*1024;

function identify(key) {
  const [kind,label,mime]=types[key];
  return {key,kind,label,mime};
}
function fromText(text,{complete=true,hint='',delimiter}={}){
  const value=text.replace(/^\uFEFF/,'').trim();
  if (!value) return 'text';
  if (/^(?:<\?xml[\s\S]*?\?>\s*)?(?:<!--[\s\S]*?-->\s*)*<svg(?:\s|>)/i.test(value)) return 'svg';
  if (/^[{[]/.test(value)){
    if(complete){
      try { JSON.parse(value); return 'json'; } catch { /* This may be incomplete or plain text. */ }
    }
    if(hint==='json'||(!complete&&/^(?:\{\s*"[^\r\n"]+"\s*:|\[\s*\{)/.test(value)))return 'json';
  }
  if(hint==='csv'||hint==='tsv')return hint;
  if(value.includes('\n')){
    for(const [separator,key] of delimiter ? [[delimiter,hint]] : [['\t','tsv'],[',','csv']]){
      if(!value.includes(separator))continue;
      try{
        const rows=parseDelimited(complete?value:value.slice(0,value.lastIndexOf('\n')),separator);
        if(rows.length>=2&&rows[0].length>=2&&rows.every(row=>row.length===rows[0].length))return key;
      }catch{ /* Text without consistent quoting is not auto classified as CSV. */ }
    }
  }
  return 'text';
}
export function detectTypedText(text) {
  return identify(fromText(text));
}
function sniff(bytes,hint){
  const at=(offset,...values)=>values.every((value,index)=>bytes[offset+index]===value);
  const ascii=(offset,value)=>at(offset,...Array.from(value,char=>char.charCodeAt(0)));
  if(ascii(0,'%PDF-')||/^\s*%PDF-\d/.test(new TextDecoder().decode(bytes.subarray(0,1024))))return 'pdf';
  if(at(0,0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a))return 'png';
  if(at(0,0xff,0xd8,0xff))return 'jpeg';
  if(ascii(0,'GIF87a')||ascii(0,'GIF89a'))return 'gif';
  if(ascii(0,'BM')&&at(6,0,0,0,0))return 'bmp';
  if(ascii(0,'RIFF')){
    if(ascii(8,'WEBP'))return 'webp';
    if(ascii(8,'WAVE'))return 'wav';
    if(ascii(8,'AVI '))return 'video';
  }
  if(ascii(4,'ftyp')){
    if(ascii(8,'avif')||ascii(8,'avis'))return 'avif';
    if(ascii(8,'M4A ')||hint==='audio')return 'audio';
    if(ascii(8,'heic')||ascii(8,'heix')||ascii(8,'mif1'))return 'unknown';
    return 'mp4';
  }
  if(at(0,0x1a,0x45,0xdf,0xa3))return hint==='audio'||hint==='ogg'?'audio':hint==='webm'?'webm':'video';
  const hasMp3Frame=bytes.length>=4 && bytes[0]===0xff && (bytes[1]&0xe6)===0xe2 &&
    (bytes[1]&0x18)!==0x08 && (bytes[2]&0xf0)!==0xf0 && (bytes[2]&0x0c)!==0x0c;
  if(ascii(0,'ID3')||hasMp3Frame)return 'mp3';
  if(ascii(0,'fLaC'))return 'flac';
  if(ascii(0,'OggS'))return hint==='video'||new TextDecoder().decode(bytes.subarray(0,128)).includes('theora')?'video':'ogg';
  if(at(0,0x50,0x4b,3,4)||at(0,0x50,0x4b,5,6)||at(0,0x50,0x4b,7,8)){
    if(['docx','pptx','xlsx'].includes(hint))return hint;
    if (new TextDecoder().decode(bytes.subarray(0,8192)).includes('word/'))return 'docx';
    return 'zip';
  }
  if(at(0,0xd0,0xcf,0x11,0xe0,0xa1,0xb1,0x1a,0xe1))return hint==='xls'?'xls':'unknown';
  return '';
}

export async function detectFile(file){
  const extension=(file.name.match(/\.([^.]+)$/)?.[1]||'').toLowerCase();
  const mime=file.type.split(';')[0].toLowerCase();
  const byMime=Object.hasOwn(mimeTypes,mime)?mimeTypes[mime]:mime.startsWith('audio/')?'audio':mime.startsWith('video/')?'video':
    mime.endsWith('+json')?'json':'';
  const byExtension=Object.hasOwn(extensions,extension)?extensions[extension]:'';
  const extensionRefinesMime = (['text','csv','tsv'].includes(byMime) && ['csv','tsv','json','svg'].includes(byExtension)) ||
    (byMime==='zip' && ['docx','pptx','xlsx'].includes(byExtension));
  const hint=extensionRefinesMime?byExtension:byMime||byExtension;
  const bytes=new Uint8Array(await file.slice(0,maxSample).arrayBuffer());
  const signature=sniff(bytes,hint);
  if(signature)return identify(signature);
  try{
    const complete=bytes.length===file.size;
    const text=decodeFileText(bytes,{fatal:true,stream:!complete});
    const printable=!/[\x00-\x08\x0e-\x1f]/.test(text);
    if(printable&&(!hint||['text','csv','tsv','json','svg'].includes(hint))){
      const classified=fromText(text,{complete,hint});
      return identify(classified==='text'&&['json','svg'].includes(hint)?hint:classified);
    }
  }catch{ /* Fall back to MIME or extension for formats with indistinct signatures. */ }
  return identify(hint||'unknown');
}
