import { tool, files, check, stem } from './fields.js';
import { bitmap, canvas, imageBlob } from './canvas.js';

const labels={
  0x010f:'Make',0x0110:'Model',0x0112:'Orientation',0x0131:'Software',0x0132:'Modified',0x013b:'Artist',
  0x8298:'Copyright',0x829a:'Exposure time',0x829d:'F-number',0x8827:'ISO',0x9003:'Date taken',0x9004:'Date digitized',
  0x9204:'Exposure compensation',0x9209:'Flash',0x920a:'Focal length',0xa002:'Pixel width',0xa003:'Pixel height',
  0xa431:'Camera serial number',0xa432:'Lens specification',0xa433:'Lens make',0xa434:'Lens model',0xa435:'Lens serial number',
};
function jpegBlocks(bytes){
  const positions=[];
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  let i=2;
  while(i+4<=bytes.length && bytes[i]===0xff){
    const start=i;
    while(bytes[i]===0xff)i++;
    const marker=bytes[i++];
    if(marker===0xda||marker===0xd9)break;
    check(i+2<=bytes.length,'Incomplete JPEG marker.');
    const length=view.getUint16(i);
    check(length>=2&&i+length<=bytes.length,'Invalid JPEG marker length.');
    positions.push({marker,start,data:bytes.subarray(i+2,i+length)});
    i+=length;
  }
  return {positions,tail:i};
}
function signature(bytes,offset,length) {
  return String.fromCharCode(...bytes.subarray(offset,offset+length));
}
function exifBytes(bytes){
  if(bytes[0]===0xff&&bytes[1]===0xd8){
    const match=jpegBlocks(bytes).positions.find(({marker,data})=>marker===0xe1&&signature(data,0,6)==='Exif\0\0');
    return match?.data.subarray(6);
  }
  const reader=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  if(signature(bytes,1,3)==='PNG'){
    for(let i=8;i+12<=bytes.length;){
      const size=reader.getUint32(i);
      check(size<=bytes.length-i-12,'Invalid PNG chunk size.');
      if(signature(bytes,i+4,4)==='eXIf')return bytes.subarray(i+8,i+8+size);
      i+=12+size;
    }
  }
  if(signature(bytes,0,4)==='RIFF'&&signature(bytes,8,4)==='WEBP'){
    for(let i=12;i+8<=bytes.length;){
      const size=reader.getUint32(i+4,true);
      check(size<=bytes.length-i-8,'Invalid WebP chunk size.');
      if(signature(bytes,i,4)==='EXIF')return bytes.subarray(i+8+(signature(bytes,i+8,6)==='Exif\0\0'?6:0),i+8+size);
      i+=8+size+(size%2);
    }
  }
  if(['II','MM'].includes(signature(bytes,0,2)))return bytes;
  return null;
}
function tags(bytes){
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.length);
  const endian=signature(bytes,0,2);
  check(view.byteLength>=8&&['II','MM'].includes(endian),'Invalid EXIF TIFF header.');
  const little=endian==='II',u16=offset=>view.getUint16(offset,little),u32=offset=>view.getUint32(offset,little);
  check(u16(2)===42,'Unsupported EXIF TIFF format.');
  const sizes={1:1,2:1,3:2,4:4,5:8,7:1,9:4,10:8,11:4,12:8};
  const gps={0:'GPS version',1:'Latitude reference',2:'Latitude DMS',3:'Longitude reference',4:'Longitude DMS',5:'Altitude reference',
    6:'Altitude (m)',7:'GPS time',12:'Speed reference',13:'GPS speed',16:'Direction reference',17:'Direction',29:'GPS date'};
  const known={...labels};
  const output={};
  const visited=new Set();
  function readIfd(start,group){
    if(!start||visited.has(start))return;
    visited.add(start);
    check(start+2<=bytes.length,'Invalid EXIF directory offset.');
    const count=u16(start);
    check(start+2+count*12<=bytes.length,'Truncated EXIF directory.');
    for(let index=0;index<count;index++){
      const at=start+2+index*12;
      const id=u16(at),type=u16(at+2),count=u32(at+4),size=sizes[type]*count;
      if(!size)continue;
      if(group==='Image'&&[0x8769,0x8825].includes(id)){
        readIfd(u32(at+8),id===0x8825?'GPS':'Camera');
        continue;
      }
      const offset=size>4?u32(at+8):at+8;
      if(offset+size>bytes.length)continue;
      const name=(group==='GPS'?gps[id]:known[id])||group+' tag 0x'+id.toString(16).padStart(4,'0');
      if(type===2){
        output[name]=new TextDecoder().decode(bytes.subarray(offset,offset+Math.min(count,4096))).replace(/\0+$/,'');
        continue;
      }
      if(type===7&&size>16){output[name]=size+' bytes';continue;}
      const values=[];
      for(let i=0;i<Math.min(count,64);i++){
        const pos=offset+i*sizes[type];
        const reader=type===5?u32:offset=>view.getInt32(offset,little);
        const value=type===1||type===7?bytes[pos]:type===3?u16(pos):type===4?u32(pos):
          type===9?view.getInt32(pos,little):type===11?view.getFloat32(pos,little):type===12?view.getFloat64(pos,little):
            reader(pos+4)?reader(pos)/reader(pos+4):null;
        values.push(value);
      }
      output[name]=values.length===1?values[0]:values;
    }
  }
  readIfd(u32(4),'Image');
  for(const [tag,negative] of [['Latitude','S'],['Longitude','W']]){
    const values=output[tag+' DMS'];
    if(Array.isArray(values)&&values.length>=3)output[tag+' (decimal)']=(values[0]+values[1]/60+values[2]/3600)*(output[tag+' reference']===negative?-1:1);
  }
  return output;
}
const photos=files('Photo','image/*,.tif,.tiff');
export const exifTools={
  'exif-viewer':tool('Inspect EXIF fields, including camera information and GPS when present.',[photos],async ({files:[file]})=>{
    const bytes=new Uint8Array(await file.arrayBuffer());
    const metadata=exifBytes(bytes);
    return metadata?JSON.stringify(tags(metadata),null,2):'No supported EXIF block was found in this file.';
  }),
  'exif-remover':tool('Export a fresh PNG from the image pixels to discard embedded EXIF, GPS and other source metadata.',[photos],async ({files:[file]})=>{
    const image=await bitmap(file);
    try{
      const node=canvas(image.width,image.height);
      node.getContext('2d').drawImage(image,0,0);
      return {text:'Exported '+image.width+' × '+image.height+' pixels. Original EXIF, GPS, and source metadata were discarded.',
        downloads:[{name:stem(file.name)+'-metadata-removed.png',blob:await imageBlob(node)}]};
    }finally{image.close();}
  }),
};
