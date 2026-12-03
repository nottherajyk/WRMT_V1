import JSZip from 'jszip';
import { tool, field, files, input, area, option, number as n, outputFile, check, stem } from './fields.js';
import { bitmap, canvas, contain, imageBlob } from './canvas.js';
import { gifTools } from './gif.js';
import { parseColor, rgbHex } from './color.js';
import { exifTools } from './exif.js';

const upload=files('Image','image/*');
const batch=files('Images','image/*',true);
const color=(name,label,value)=>field(name,label,'color',{value});
const size=(name,label,value,max=8192)=>n(name,label,value,1,max,1);
const width=size('width','Width (px)',1024);
const height=size('height','Height (px)',768);
const quality=n('quality','Quality for JPEG / WebP (%)',85,1,100,1);
const output=option(['PNG','JPEG','WebP'],'Output format');
const colors=[color('dark','Shadow color','#24213d'),color('light','Highlight color','#f9c07c')];
const extension={PNG:'png',JPEG:'jpg',WebP:'webp'};
function blank(width,height,fill){
  const node=canvas(width,height);
  if(fill){
    const ctx=node.getContext('2d');
    ctx.fillStyle=fill;ctx.fillRect(0,0,node.width,node.height);
  }
  return node;
}
function draw(image,mode='PNG') {
  const node=blank(image.width,image.height,mode==='JPEG'?'#fff':null);
  node.getContext('2d').drawImage(image,0,0);
  return node;
}
async function encode(node,name,mode='PNG',quality=92){
  let target=node;
  if(mode==='JPEG'){
    target=blank(node.width,node.height,'#fff');
    target.getContext('2d').drawImage(node,0,0);
  }
  return {name:name+'.'+extension[mode],blob:await imageBlob(target,mode,quality/100)};
}
function imageTool(desc,fields,process,accept=upload){
  return tool(desc,[accept,...fields],async values=>{
    const file=values.files[0];
    const image=await bitmap(file);
    try {
      const result=await process(image,values);
      if(!(result instanceof HTMLCanvasElement))return result;
      return {downloads:[await encode(result,stem(file.name)+'-edited',values.mode&&extension[values.mode]?values.mode:'PNG',values.quality)]};
    }finally{image.close();}
  });
}
function batchTool(desc,fields,process,format){
  return tool(desc,[batch,...fields],async (values,{signal})=>{
    check(values.files.length<=100,'Choose at most 100 images.');
    const zip=new JSZip();
    let size=0;
    const details=[];
    for(const [i,file] of values.files.entries()){
      signal.throwIfAborted();
      const image=await bitmap(file);
      try {
        const node=process(image,values);
        const target=await encode(node, String(i+1).padStart(3,'0')+'-'+stem(file.name),format||values.mode||'PNG',values.quality);
        check((size+=target.blob.size)<=128e6,'The batch outputs exceed 128 MB.');
        zip.file(target.name,target.blob);
        details.push(file.name+' → '+target.name+' ('+node.width+' × '+node.height+', '+target.blob.size+' bytes)');
      }finally{image.close();}
    }
    return {text:details.join('\n'),downloads:[{name:'processed-images.zip',blob:await zip.generateAsync({type:'blob'})}]};
  });
}
function resize(image,{width,height,shape}){
  if(shape==='Fit within') {
    const factor=Math.min(width/image.width,height/image.height);
    const node=blank(Math.max(1,image.width*factor),Math.max(1,image.height*factor));
    node.getContext('2d').drawImage(image,0,0,node.width,node.height);
    return node;
  }
  const node=blank(width,height);
  const ctx=node.getContext('2d');
  if(shape==='Fill and crop')contain(ctx,image,0,0,node.width,node.height,true);
  else ctx.drawImage(image,0,0,node.width,node.height);
  return node;
}
const shape=field('shape','Resize fit','select',{options:['Fit within','Fill and crop','Stretch']});
const rotation=n('degrees','Clockwise rotation (°)',90,-360,360);
function rotate(image,{degrees}){
  const angle=degrees*Math.PI/180,cos=Math.abs(Math.cos(angle)),sin=Math.abs(Math.sin(angle));
  const node=blank(Math.ceil(image.width*cos+image.height*sin-1e-8),Math.ceil(image.height*cos+image.width*sin-1e-8));
  const ctx=node.getContext('2d');
  ctx.translate(node.width/2,node.height/2);ctx.rotate(angle);ctx.drawImage(image,-image.width/2,-image.height/2);
  return node;
}
function crop(image,{x,y,width,height}){
  check(x+width<=image.width&&y+height<=image.height,'The crop rectangle must fit inside every image.');
  const node=blank(width,height);
  node.getContext('2d').drawImage(image,x,y,width,height,0,0,width,height);
  return node;
}
const cropFields=[n('x','Left (px)',0,0,8191,1),n('y','Top (px)',0,0,8191,1),size('width','Crop width (px)',256),size('height','Crop height (px)',256)];
function pixels(image, process) {
  const node=draw(image),ctx=node.getContext('2d'),data=ctx.getImageData(0,0,node.width,node.height);
  process(data.data,data.width,data.height);
  ctx.putImageData(data,0,0);
  return node;
}
function rgbEach(data,fn){
  for(let i=0;i<data.length;i+=4) fn(data,i,data[i],data[i+1],data[i+2]);
}
const luminance=(r,g,b)=>.2126*r+.7152*g+.0722*b;
function tint(image,values){
  const low=parseColor(values.dark),high=parseColor(values.light);
  return pixels(image,data=>rgbEach(data,(array,i,r,g,b)=>{
    const amount=luminance(r,g,b)/255;
    for(let channel=0;channel<3;channel++)array[i+channel]=low[channel]+(high[channel]-low[channel])*amount;
  }));
}
function convolution(image,matrix,bias=0){
  return pixels(image,(to,w,h)=>{
    const from=to.slice();
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const dest=(y*w+x)*4;
      let sum=0;
      for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
        const offset=(Math.max(0,Math.min(h-1,y+dy))*w+Math.max(0,Math.min(w-1,x+dx)))*4;
        sum+=matrix[(dy+1)*3+dx+1]*luminance(from[offset],from[offset+1],from[offset+2]);
      }
      to[dest]=to[dest+1]=to[dest+2]=bias?sum+bias:Math.abs(sum);
    }
  });
}
function caption(image,{text,position,fg,bg,fontSize,x,y},outside) {
  const lines=text.split(/\r?\n/);
  check(lines.length<=20&&lines.every(line=>line.length<=300),'Use up to 20 lines of 300 characters each.');
  const padding=Math.ceil(fontSize*.5), lineHeight=Math.ceil(fontSize*1.22), band=lines.length*lineHeight+padding*2;
  const node=blank(image.width,image.height+(outside?band:0));
  const ctx=node.getContext('2d');
  ctx.drawImage(image,0,outside&&position==='Top'?band:0);
  let start;
  if(outside){
    start=position==='Top'?0:image.height;
    ctx.fillStyle=bg;ctx.fillRect(0,start,node.width,band);
    ctx.textAlign='center';
  }else{
    start=y*node.height/100;
    ctx.textAlign='left';
    ctx.strokeStyle=bg;ctx.lineWidth=Math.max(2,fontSize/12);ctx.lineJoin='round';
  }
  ctx.textBaseline='top';ctx.font='700 '+fontSize+'px system-ui';ctx.fillStyle=fg;
  lines.forEach((line,i)=>{
    const left=outside?node.width/2:node.width*x/100;
    const yy=start+padding+i*lineHeight;
    const limit=outside?node.width-padding*2:node.width-left-padding;
    if(!outside)ctx.strokeText(line,left,yy,Math.max(1,limit));
    ctx.fillText(line,left,yy,Math.max(1,limit));
  });
  return node;
}
const text=area('text','Text');
const typography=[size('fontSize','Font size (px)',36,500),color('fg','Text color','#ffffff'),color('bg','Background or outline','#20212b')];
const matrices={
  Protanopia:[.152286,1.052583,-.204868,.114503,.786281,.099216,-.003882,-.048116,1.051998],
  Deuteranopia:[.367322,.860646,-.227968,.280085,.672501,.047413,-.01182,.04294,.968881],
  Tritanopia:[1.255528,-.076749,-.178779,-.078411,.930809,.147602,.004733,.691367,.3039],
  Achromatopsia:[.2126,.7152,.0722,.2126,.7152,.0722,.2126,.7152,.0722],
};
async function icons({files:[file],letter,bg,fg,mode},favicon){
  const image=file?await bitmap(file):null;
  const sizes=favicon?[16,32,48,180,192,512]:mode==='iOS'?[60,120,180,1024]:mode==='Android'?[48,72,96,144,192,512]:[48,96,192,512,1024];
  check(image||letter.trim(),'Enter initials or select a logo.');
  const zip=new JSZip();
  const ico=[];
  try {
    for(const size of sizes){
      const node=blank(size,size,bg),ctx=node.getContext('2d');
      if(image)contain(ctx,image,size*.1,size*.1,size*.8,size*.8);
      else{
        ctx.font='700 '+Math.floor(size*.52)+'px system-ui';ctx.fillStyle=fg;
        ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(letter.trim().slice(0,4),size/2,size/2,size*.88);
      }
      const png=await imageBlob(node);
      const name=favicon&&size===180?'apple-touch-icon.png':(favicon?'favicon-':'icon-')+size+'.png';
      zip.file(name,png);
      if(favicon&&size<=48)ico.push({size,png});
    }
    if(ico.length){
      const header=new ArrayBuffer(6+16*ico.length),view=new DataView(header);
      view.setUint16(2,1,true);view.setUint16(4,ico.length,true);
      let offset=header.byteLength;
      for(const [i,{size,png}] of ico.entries()){
        const pos=6+i*16;
        view.setUint8(pos,size);view.setUint8(pos+1,size);view.setUint16(pos+4,1,true);view.setUint16(pos+6,32,true);
        view.setUint32(pos+8,png.size,true);view.setUint32(pos+12,offset,true);offset+=png.size;
      }
      zip.file('favicon.ico',new Blob([header,...ico.map(({png})=>png)],{type:'image/x-icon'}));
    }
    return {text:'PNG sizes: '+sizes.join(', ')+(favicon?'\nIncludes favicon.ico.':''),downloads:[{name:favicon?'favicons.zip':'app-icons.zip',blob:await zip.generateAsync({type:'blob'})}]};
  } finally {image?.close();}
}
const iconFields=[field('files','Optional logo','file',{accept:'image/*'}),input('letter','Initials (without a logo)','W'),
  color('bg','Background','#483361'),color('fg','Letter color','#ffffff')];
const jpeg=field('mode','Output format','select',{options:['JPEG','WebP']});

function cssPattern({mode,fg,bg,scale,angle}){
  const tile=mode==='Dots'?'radial-gradient(circle, '+fg+' 18%, transparent 20%)':
    mode==='Grid'?'linear-gradient('+fg+' 1px, transparent 1px), linear-gradient(90deg, '+fg+' 1px, transparent 1px)':
      'repeating-linear-gradient('+angle+'deg, '+fg+' 0 '+scale/2+'px, transparent '+scale/2+'px '+scale+'px)';
  const text='background-color: '+bg+';\nbackground-image: '+tile+';'+(mode==='Stripes'?'':'\nbackground-size: '+scale+'px '+scale+'px;');
  const node=document.createElement('div');node.style.cssText='height:200px;border-radius:12px;'+text;
  return {text,node};
}

export const images={
  ...gifTools,...exifTools,
  'add-caption':imageTool('Add a caption band above or below an image.',[text,option(['Bottom','Top'],'Position'),...typography],(image,v)=>caption(image,{...v,position:v.mode},true)),
  'add-text-to-image':imageTool('Place text directly over an image with an adjustable outline.',[text,n('x','Horizontal position (%)',10,0,95),n('y','Vertical position (%)',10,0,95),...typography],
    (image,v)=>caption(image,v,false)),
  'app-icon-generator':tool('Export a set of app icon PNGs from a logo or initials.',[...iconFields,option(['iOS','Android','Cross-platform'],'Size set')],v=>icons(v,false)),
  'avif-to-jpg':imageTool('Convert a browser-readable AVIF image to JPEG.',[quality],async (image,v)=>({downloads:[await encode(draw(image),'converted','JPEG',v.quality)]}),files('AVIF image','.avif,image/avif')),
  'avif-to-png':imageTool('Convert a browser-readable AVIF image to PNG.',[],draw,files('AVIF image','.avif,image/avif')),
  'background-generator':tool('Create a downloadable solid or gradient background.',[width,height,option(['Gradient','Solid']),
    color('first','First color','#7b4eab'),color('last','Second color','#faac75'),n('angle','Gradient angle (°)',45,0,360)],async ({width,height,mode,first,last,angle})=>{
    const node=blank(width,height),ctx=node.getContext('2d');
    const radians=angle*Math.PI/180;
    const dx=Math.sin(radians)*width,dy=-Math.cos(radians)*height;
    const gradient=ctx.createLinearGradient((width-dx)/2,(height-dy)/2,(width+dx)/2,(height+dy)/2);
    gradient.addColorStop(0,first);gradient.addColorStop(1,last);
    ctx.fillStyle=mode==='Solid'?first:gradient;ctx.fillRect(0,0,width,height);
    return {downloads:[await encode(node,'background')]};
  }),
  'batch-compress':batchTool('Compress selected images as JPEG or WebP and download them together.',[jpeg,quality],draw),
  'batch-convert':batchTool('Convert multiple images into one output format.',[output,quality],draw),
  'batch-crop':batchTool('Apply the same pixel rectangle to multiple images.',[...cropFields,output,quality],crop),
  'batch-images':batchTool('Resize, convert and compress multiple images in one operation.',[width,height,shape,output,quality],resize),
  'batch-resize':batchTool('Resize selected images to fit, fill or stretch to a common size.',[width,height,shape],resize),
  'batch-rotate':batchTool('Rotate multiple images by the same angle.',[rotation,output,quality],rotate),
  'blur-image':imageTool('Apply a blur to an image with an adjustable radius.',[n('radius','Blur radius (px)',8,0,80)],(image,{radius})=>{
    const node=blank(image.width,image.height),ctx=node.getContext('2d');
    ctx.filter='blur('+radius+'px)';ctx.drawImage(image,0,0);return node;
  }),
  'bmp-to-png':imageTool('Convert a BMP image to PNG.',[],draw,files('BMP image','.bmp,image/bmp')),
  'browser-mockup':imageTool('Frame a screenshot in a browser window.',[input('address','Displayed address','example.com'),color('bg','Frame color','#ddd1e6')],(image,{address,bg})=>{
    const pad=26,top=60;
    const node=blank(image.width+pad*2,image.height+pad+top,bg),ctx=node.getContext('2d');
    ['#d96f72','#e6ac5f','#75ad78'].forEach((fill,i)=>{
      ctx.fillStyle=fill;ctx.beginPath();ctx.arc(24+19*i,29,5,0,Math.PI*2);ctx.fill();
    });
    ctx.fillStyle='#fff';ctx.fillRect(90,15,Math.max(0,node.width-110),28);
    ctx.fillStyle='#222';ctx.font='14px system-ui';if(node.width>115)ctx.fillText(address,100,34,node.width-112);
    ctx.drawImage(image,pad,top);
    return node;
  }),
  'circle-crop':imageTool('Crop a centered or offset circle and preserve transparency.',[
    n('x','Circle center X (%)',50,0,100),n('y','Circle center Y (%)',50,0,100),n('diameter','Diameter (% of shorter side)',100,1,100),
  ],(image,{x,y,diameter})=>{
    const size=Math.max(1,Math.round(Math.min(image.width,image.height)*diameter/100));
    const node=blank(size,size),ctx=node.getContext('2d');
    ctx.beginPath();ctx.arc(size/2,size/2,size/2,0,Math.PI*2);ctx.clip();
    const left=Math.min(image.width-size,Math.max(0,image.width*x/100-size/2));
    const top=Math.min(image.height-size,Math.max(0,image.height*y/100-size/2));
    ctx.drawImage(image,-left,-top);return node;
  }),
  'color-blindness-simulator':imageTool('Preview approximate color-vision deficiency simulations.',[option(Object.keys(matrices),'Vision simulation')],(image,{mode})=>pixels(image,data=>{
    const transform=matrices[mode];
    const linear=value=>value/255<=.04045?value/3294.6:((value/255+.055)/1.055)**2.4;
    const srgb=value=>255*(value<=.0031308?12.92*value:1.055*value**(1/2.4)-.055);
    rgbEach(data,(array,i,r,g,b)=>{
      const x=linear(r),y=linear(g),z=linear(b);
      for(let ch=0;ch<3;ch++)array[i+ch]=srgb(x*transform[ch*3]+y*transform[ch*3+1]+z*transform[ch*3+2]);
    });
  })),
  'color-extractor':imageTool('Find a palette of dominant colors in an image.',[n('count','Palette size',6,1,24,1)],(image,{count})=>{
    const node=resize(image,{width:250,height:250,shape:'Fit within'}),ctx=node.getContext('2d'),data=ctx.getImageData(0,0,node.width,node.height).data;
    const buckets=new Map();
    for(let i=0;i<data.length;i+=4){
      if(data[i+3]<128)continue;
      const key=(data[i]>>5)*64+(data[i+1]>>5)*8+(data[i+2]>>5);
      const bin=buckets.get(key)||[0,0,0,0];bin[0]++;for(let c=0;c<3;c++)bin[c+1]+=data[i+c];
      buckets.set(key,bin);
    }
    check(buckets.size,'The image has no opaque colors.');
    const palette=[...buckets.values()].sort((a,b)=>b[0]-a[0]).slice(0,count).map(([n,r,g,b])=>rgbHex([r/n,g/n,b/n]));
    const preview=document.createElement('div');
    preview.style.cssText='display:flex;flex-wrap:wrap;gap:8px;';
    for(const shade of palette){
      const square=document.createElement('span');square.textContent=shade;
      square.style.cssText='border:1px solid currentColor;border-radius:8px;padding:6px;border-top:34px solid '+shade+';';
      preview.append(square);
    }
    return {node:preview,text:palette.join('\n')};
  }),
  'colorize-image':imageTool('Tint an image by blending a selected color into its luminance.',[
    color('tint','Tint color','#b66f45'),n('amount','Tint strength (%)',70,0,100),
  ],(image,{tint,amount})=>{
    const rgb=parseColor(tint);
    return pixels(image,data=>rgbEach(data,(array,i,r,g,b)=>{
      const l=luminance(r,g,b)/255;
      for(let ch=0;ch<3;ch++)array[i+ch]=array[i+ch]*(1-amount/100)+Math.min(255,rgb[ch]*l*1.65)*amount/100;
    }));
  }),
  'contact-sheet':tool('Lay out images in a captioned grid and download a PNG.',[batch,n('columns','Columns',4,1,12,1),size('tile','Cell width (px)',210,640),
    color('bg','Background','#f3eee8')],async ({files,columns,tile,bg},{signal})=>{
    const node=blank(columns*tile,Math.ceil(files.length/columns)*(tile+26),bg),ctx=node.getContext('2d');
    ctx.font='13px system-ui';ctx.fillStyle='#181820';
    for(const [index,file] of files.entries()){
      signal.throwIfAborted();
      const image=await bitmap(file);
      try{
        const x=index%columns*tile,y=Math.floor(index/columns)*(tile+26);
        contain(ctx,image,x+8,y+8,tile-16,tile-16);ctx.fillText(file.name,x+8,y+tile+15,tile-16);
      }finally{image.close();}
    }
    return {downloads:[await encode(node,'contact-sheet')]};
  }),
  'css-pattern-generator':tool('Generate reusable dots, grid or stripe backgrounds.',[option(['Dots','Grid','Stripes'],'Pattern'),color('fg','Pattern color','#9968bc'),
    color('bg','Background color','#fff7e4'),n('scale','Tile size (px)',22,2,300,1),n('angle','Stripe angle (°)',45,0,360)],cssPattern),
  'duotone-generator':imageTool('Map image brightness between two colors.',colors,tint),
  'edge-detection':imageTool('Highlight image edges with a Laplacian filter.',[],image=>convolution(image,[0,-1,0,-1,4,-1,0,-1,0])),
  'emboss-image':imageTool('Apply a grayscale emboss effect.',[],image=>convolution(image,[-2,-1,0,-1,1,1,0,1,2],128)),
  'favicon-generator':tool('Make favicon.ico, PNG favicons and Apple touch icons.',iconFields,v=>icons(v,true)),
  'film-grain':imageTool('Add adjustable monochrome grain to a photo.',[n('amount','Grain strength',28,0,100)],(image,{amount})=>pixels(image,data=>{
    rgbEach(data,(array,i)=>{
      const shift=(Math.random()+Math.random()+Math.random()-1.5)*amount;
      for(let ch=0;ch<3;ch++)array[i+ch]+=shift;
    });
  })),
  'gamma-correction':imageTool('Adjust image midtones with a gamma curve.',[n('gamma','Gamma',1.3,.05,10)],(image,{gamma})=>{
    const lookup=Array.from({length:256},(_,i)=>255*(i/255)**(1/gamma));
    return pixels(image,data=>rgbEach(data,(array,i)=>{for(let ch=0;ch<3;ch++)array[i+ch]=lookup[array[i+ch]];}));
  }),
  'green-screen-remover':imageTool('Remove a selected chroma-key color and export a transparent PNG.',[
    color('key','Key color','#00ff00'),n('tolerance','Tolerance',120,0,440),n('softness','Edge softness',40,0,255),
  ],(image,{key,tolerance,softness})=>{
    const target=parseColor(key);
    return pixels(image,data=>rgbEach(data,(array,i,r,g,b)=>{
      const distance=Math.hypot(r-target[0],g-target[1],b-target[2]);
      array[i+3]*=distance<=tolerance?0:softness?Math.min(1,(distance-tolerance)/softness):1;
    }));
  }),
  'halftone-generator':imageTool('Turn a picture into an adjustable halftone dot pattern.',[n('step','Dot spacing (px)',8,3,60,1),
    color('ink','Ink color','#231c30'),color('paper','Paper color','#fff8df')],(image,{step,ink,paper})=>{
    const original=draw(image),source=original.getContext('2d').getImageData(0,0,image.width,image.height).data;
    const node=blank(image.width,image.height,paper),ctx=node.getContext('2d');ctx.fillStyle=ink;
    ctx.beginPath();
    for(let y=step/2;y<node.height;y+=step)for(let x=step/2;x<node.width;x+=step){
      const index=(Math.floor(y)*node.width+Math.floor(x))*4;
      const radius=step*.62*Math.sqrt((1-luminance(source[index],source[index+1],source[index+2])/255)*source[index+3]/255);
      ctx.moveTo(x+radius,y);ctx.arc(x,y,radius,0,Math.PI*2);
    }
    ctx.fill();return node;
  }),
};
