import JSZip from 'jszip';
import { tool, files, number, check, option } from './fields.js';
import { bitmap, canvas, contain, imageBlob } from './canvas.js';

const u16=value=>[value&255,(value>>8)&255];
const ascii=text=>Array.from(text,letter=>letter.charCodeAt(0));
const palette=Uint8Array.from({length:768},(_,index)=>{
  const color=index/3|0;
  const channel=index%3;
  const value=channel===0?color>>5:channel===1?(color>>2)&7:color&3;
  return Math.round(value*255/(channel===2?3:7));
});

function gifFrame(pixels,width,height,delay) {
  const out=new Uint8Array(Math.ceil((pixels.length/4+Math.ceil(pixels.length/960)+2)*9/8));
  let count=0,buffer=0,bits=0;
  function emit(code){
    buffer|=code<<bits;bits+=9;
    while(bits>=8){out[count++]=buffer&255;bits-=8;buffer>>=8;}
  }
  for(let i=0;i<pixels.length;i+=4){
    if(i%960===0)emit(256);
    const color=((pixels[i]&224)|((pixels[i+1]&224)>>3)|(pixels[i+2]>>6));
    emit(color);
  }
  emit(257);
  if(bits)out[count++]=buffer&255;
  const parts=[
    Uint8Array.of(0x21,0xf9,4,4,...u16(delay),0,0,0x2c,0,0,0,0,...u16(width),...u16(height),0,8),
  ];
  for(let i=0;i<count;i+=255){
    const chunk=out.subarray(i,Math.min(i+255,count));
    parts.push(Uint8Array.of(chunk.length),chunk);
  }
  parts.push(Uint8Array.of(0));
  return parts;
}
export const gifMaker=tool('Create a looping animated GIF from images in selection order.',[
  files('Frame images','image/*',true),number('width','Width (px)',400,16,960,1),number('height','Height (px)',300,16,960,1),
  number('duration','Frame time (ms)',170,20,60000,10),option(['Loop','Play once'],'Playback'),
],async ({files,width,height,duration,mode},{signal})=>{
  check(files.length>=2&&files.length<=100&&files.length*width*height<=20e6,'Choose 2–100 images and a total of at most 20 megapixels across the resized frames.');
  const chunks=[Uint8Array.of(...ascii('GIF89a'),...u16(width),...u16(height),0xf7,0xff,0),palette];
  if(mode==='Loop')chunks.push(Uint8Array.of(0x21,0xff,11,...ascii('NETSCAPE2.0'),3,1,0,0,0));
  const node=canvas(width,height),ctx=node.getContext('2d',{willReadFrequently:true});
  for(const file of files){
    signal.throwIfAborted();
    const image=await bitmap(file);
    try {
      ctx.fillStyle='white';ctx.fillRect(0,0,width,height);
      contain(ctx,image,0,0,width,height);
      chunks.push(...gifFrame(ctx.getImageData(0,0,width,height).data,width,height,Math.round(duration/10)));
    } finally {image.close();}
  }
  chunks.push(Uint8Array.of(0x3b));
  return {text:files.length+' frames, '+width+' × '+height+' pixels.',downloads:[{name:'animation.gif',blob:new Blob(chunks,{type:'image/gif'})}]};
});

async function gifDecoder(file) {
  check(typeof ImageDecoder!=='undefined'&&await ImageDecoder.isTypeSupported('image/gif'),'GIF frame extraction requires a browser with GIF ImageDecoder support, such as Chromium.');
  const reader = new ImageDecoder({type:'image/gif',data:await file.arrayBuffer()});
  try {
    await reader.tracks.ready;
    await reader.completed;
    check(reader.tracks.selectedTrack, 'The GIF has no readable image frames.');
    return reader;
  } catch (error) {
    reader.close();
    throw error;
  }
}
async function decodeFrame(reader,index) {
  const {image}=await reader.decode({frameIndex:index});
  try {
    const node=canvas(image.displayWidth,image.displayHeight);
    node.getContext('2d').drawImage(image,0,0);
    return await imageBlob(node);
  } finally {image.close();}
}
export const gifTools={
  'gif-maker':gifMaker,
  'gif-frames':tool('Extract every frame from an animated GIF and download a ZIP of PNGs.',[
    files('GIF file','image/gif,.gif'),
  ],async ({files:[file]},{signal})=>{
    const reader=await gifDecoder(file);
    try {
      const count=reader.tracks.selectedTrack.frameCount;
      check(count>0&&count<=500,'Extract up to 500 frames at a time.');
      const zip=new JSZip();
      let bytes=0;
      for(let i=0;i<count;i++){
        signal.throwIfAborted();
        const frame=await decodeFrame(reader,i);
        check((bytes+=frame.size)<=128e6,'The extracted PNGs exceed 128 MB.');
        zip.file('frame-'+String(i+1).padStart(4,'0')+'.png',frame);
      }
      return {text:count+' frames extracted.',downloads:[{name:'gif-frames.zip',blob:await zip.generateAsync({type:'blob'})}]};
    } finally {reader.close();}
  }),
  'gif-to-png':tool('Extract an individual GIF frame as a PNG.',[
    files('GIF file','image/gif,.gif'),number('frame','Frame number',1,1,10000,1),
  ],async ({files:[file],frame})=>{
    if(frame===1&&typeof ImageDecoder==='undefined'){
      const image=await bitmap(file);
      try {
        const node=canvas(image.width,image.height);
        node.getContext('2d').drawImage(image,0,0);
        return {downloads:[{name:'frame-1.png',blob:await imageBlob(node)}]};
      } finally {image.close();}
    }
    const reader=await gifDecoder(file);
    try {
      check(frame<=reader.tracks.selectedTrack.frameCount,'The GIF has fewer frames than requested.');
      return {downloads:[{name:'frame-'+frame+'.png',blob:await decodeFrame(reader,frame-1)}]};
    } finally {reader.close();}
  }),
};
