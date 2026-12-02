import { tool, field, files, input, area, number as n, option, select, check, format, outputFile } from './fields.js';

const color=(key,label,value)=>field(key,label,'color',{value});
const px=(key,label,value,max=500)=>n(key,label,value,0,max);
function swatch(css, markup='Preview') {
  const node=document.createElement('div');
  node.textContent=markup;
  Object.assign(node.style,{padding:'2rem',minHeight:'155px',margin:'0.75rem 0',display:'grid',placeItems:'center'});
  node.style.cssText += ';' + css;
  return {node,text:css};
}
function inspectFont(data) {
  const view=new DataView(data);
  check(view.byteLength>=12,'The font is empty or damaged.');
  const tag=offset=>String.fromCharCode(...new Uint8Array(data,offset,4));
  const type=tag(0);
  if(type==='wOFF'||type==='wOF2')return {format:type==='wOFF'?'WOFF':'WOFF2',tables:view.getUint16(12)};
  check(type==='OTTO'||type==='true'||view.getUint32(0)===0x00010000,'Select an OpenType, TrueType or WOFF font.');
  const count=view.getUint16(4);
  check(12+16*count<=data.byteLength,'Damaged font table directory.');
  const info={format:type==='OTTO'?'OpenType/CFF':'TrueType',tables:[]};
  for(let i=0;i<count;i++){
    const pos=12+i*16;
    const table=tag(pos);
    const offset=view.getUint32(pos+8),length=view.getUint32(pos+12);
    check(offset+length<=data.byteLength,'Damaged '+table+' table.');
    info.tables.push(table);
    if(table==='maxp'&&length>=6)info.glyphs=view.getUint16(offset+4);
    if(table==='head'&&length>=20)info.unitsPerEm=view.getUint16(offset+18);
    if(table==='name'&&length>=6){
      const records=view.getUint16(offset+2),base=view.getUint16(offset+4);
      check(records*12+6<=length,'Damaged font name table.');
      const labels={0:'copyright',1:'family',2:'subfamily',4:'fullName',5:'version',6:'postScriptName',13:'license'};
      for(let j=0;j<records;j++){
        const record=offset+6+j*12;
        const platform=view.getUint16(record), id=view.getUint16(record+6);
        const size=view.getUint16(record+8), start=base+view.getUint16(record+10);
        if(labels[id]&&start+size<=length&&[0,1,3].includes(platform)){
          const value=new TextDecoder(platform===1?'macintosh':'utf-16be').decode(new Uint8Array(data,offset+start,size)).trim();
          if(value&&(!info[labels[id]]||view.getUint16(record+4)===0x409))info[labels[id]]=value;
        }
      }
    }
  }
  return info;
}
function gcd(a,b) {
  while(b)[a,b]=[b,a%b];
  return a;
}
const fonts=['Georgia','Palatino Linotype','Times New Roman','Arial','Verdana','Trebuchet MS','Courier New','system-ui','serif','sans-serif','monospace'];
const textFont=(value)=>value.includes(' ')?'"'+value+'"':value;

export const design={
  'aspect-ratio':tool('Find an aspect ratio or resize to one dimension while keeping proportions.',[
    n('w','Original width',1920,1,1e8,1),n('h','Original height',1080,1,1e8,1),
    option(['Width','Height'],'Target dimension'),n('target','Target size',1280,1,1e8,1),
  ],({w,h,mode,target})=>{
    const divisor=gcd(w,h);
    const dimensions=mode==='Width'?[target,target*h/w]:[target*w/h,target];
    return 'Ratio: '+w/divisor+':'+h/divisor+'\nScaled size: '+dimensions.map(value=>Math.round(value)).join(' × ');
  }),
  'border-radius':tool('Generate per-corner border radius CSS and preview the shape.',[
    px('tl','Top left',16),px('tr','Top right',42),px('br','Bottom right',16),px('bl','Bottom left',42),
    option(['px','%'],'Unit'),color('fill','Fill','#a98acb'),
  ],({tl,tr,br,bl,mode,fill})=>swatch('border-radius: '+[tl,tr,br,bl].map(value=>value+mode).join(' ')+';\nbackground: '+fill+'; color:#111;')),
  'css-blob-generator':tool('Create an organic CSS shape from eight radius values.',[
    n('a','Top-left horizontal',62,0,100),n('b','Top-right horizontal',38,0,100),n('c','Bottom-right horizontal',70,0,100),n('d','Bottom-left horizontal',30,0,100),
    n('e','Top-left vertical',46,0,100),n('f','Top-right vertical',66,0,100),n('g','Bottom-right vertical',34,0,100),n('h','Bottom-left vertical',54,0,100),
    color('fill','Fill','#a47abc'),
  ],values=>{
    const pct=keys=>keys.map(key=>values[key]+'%').join(' ');
    return swatch('border-radius: '+pct(['a','b','c','d'])+' / '+pct(['e','f','g','h'])+';\nbackground: '+values.fill+'; color:#111; width:210px; height:210px;','');
  }),
  'css-button-generator':tool('Style a button and copy its CSS.',[
    input('label','Button label','Continue'),color('bg','Background','#674e90'),color('fg','Text','#ffffff'),color('border','Border','#674e90'),
    px('radius','Corner radius',12),px('x','Horizontal padding',24),px('y','Vertical padding',10),px('size','Font size',16,80),
  ],({label,bg,fg,border,radius,x,y,size})=>{
    const node=document.createElement('button');
    node.type='button';node.textContent=label||'Button';
    const css='background: '+bg+';\ncolor: '+fg+';\nborder: 1px solid '+border+';\nborder-radius: '+radius+'px;\npadding: '+y+'px '+x+'px;\nfont-size: '+size+'px;\ncursor: pointer;';
    node.style.cssText=css;
    return {node,text:'.button {\n  '+css.split('\n').join('\n  ')+'\n}'};
  }),
  'css-noise-generator':tool('Generate tileable SVG noise with adjustable frequency, grain layers and opacity.',[
    n('frequency','Base frequency',.65,.001,1),n('layers','Octaves',3,1,8,1),n('opacity','Opacity (%)',35,0,100),
    n('seed','Random seed',1,0,9999,1),
  ],({frequency,layers,opacity,seed})=>{
    const svg='<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><filter id="noise"><feTurbulence type="fractalNoise" baseFrequency="'+
      frequency+'" numOctaves="'+layers+'" seed="'+seed+'" stitchTiles="stitch"/></filter><rect width="100%" height="100%" filter="url(#noise)" opacity="'+opacity/100+'"/></svg>';
    const value='background-image: url("data:image/svg+xml,'+encodeURIComponent(svg)+'");';
    return {...swatch(value),downloads:[outputFile('noise.svg',svg,'image/svg+xml')]};
  }),
  'css-shadow':tool('Compose layered box shadows and preview their effect.',[
    n('x','X offset',0,-400,400),n('y','Y offset',8,-400,400),px('blur','Blur',24),n('spread','Spread',0,-300,300),
    color('shadow','Shadow color','#262033'),n('opacity','Opacity (%)',30,0,100),option(['One layer','Two layers','Inset'],'Layers'),
  ],({x,y,blur,spread,shadow,opacity,mode})=>{
    const c=shadow+Math.round(opacity/100*255).toString(16).padStart(2,'0');
    const first=(mode==='Inset'?'inset ':'')+[x,y,blur,spread].map(v=>v+'px').join(' ')+' '+c;
    const second=mode==='Two layers'?', '+[x/2,y/3,blur/2,spread/2].map(v=>v+'px').join(' ')+' '+c:'';
    return swatch('box-shadow: '+first+second+';');
  }),
  'dpi-calculator':tool('Calculate print size or required resolution from DPI.',[
    n('width','Width',3000,.01),n('height','Height',2000,.01),n('dpi','Dots per inch',300,1),
    option(['Pixels to inches','Pixels to cm','Inches to pixels','Centimetres to pixels'],'Conversion'),
  ],({width,height,dpi,mode})=>{
    const [factor,suffix]={'Pixels to inches':[1/dpi,'in'],'Pixels to cm':[2.54/dpi,'cm'],
      'Inches to pixels':[dpi,'px'],'Centimetres to pixels':[dpi/2.54,'px']}[mode];
    return [width,height].map(value=>format(suffix==='px'?Math.round(value*factor):value*factor)).join(' × ')+' '+suffix;
  }),
  'font-inspector':tool('Read font metadata and load a local preview.',[
    files('Font','.ttf,.otf,.woff,.woff2'),input('sample','Sample text','Where Are My Tools — Aa Bb 123'),
  ],async ({files:[file],sample})=>{
    const data=await file.arrayBuffer();
    const info=inspectFont(data);
    const face=await new FontFace('WRMT-'+crypto.randomUUID(),data).load();
    document.fonts.add(face);
    const node=document.createElement('p');node.textContent=sample;
    node.style.fontFamily=face.family;node.style.fontSize='2rem';
    return {node,text:JSON.stringify(info,null,2),dispose:()=>document.fonts.delete(face)};
  }),
  'font-pairing':tool('Preview local system fonts as a heading and body pair.',[
    select('heading','Heading font',fonts),select('body','Body font',['Arial',...fonts.filter(font=>font!=='Arial')]),
    input('title','Heading','A practical toolbox'),area('sample','Body text','The tools you use should make the work feel easier.'),
  ],({heading,body,title,sample})=>{
    const node=document.createElement('div'),h=document.createElement('h2'),p=document.createElement('p');
    h.textContent=title;p.textContent=sample;
    h.style.fontFamily=textFont(heading);p.style.fontFamily=textFont(body);
    node.append(h,p);
    return {node,text:'h2 { font-family: '+textFont(heading)+', serif; }\np { font-family: '+textFont(body)+', sans-serif; }'};
  }),
  'glassmorphism-generator':tool('Generate translucent panel styles with backdrop blur.',[
    color('glass','Glass tint','#ffffff'),n('opacity','Opacity (%)',32,0,100),px('blur','Backdrop blur',12,100),px('radius','Corner radius',18,100),
  ],({glass,opacity,blur,radius})=>{
    const css='background: '+glass+Math.round(255*opacity/100).toString(16).padStart(2,'0')+';\nbackdrop-filter: blur('+blur+'px);\nborder: 1px solid '+glass+'88;\nborder-radius: '+radius+'px;';
    const {node}=swatch(css,'Glass panel');
    const background=document.createElement('div');
    background.style.cssText='background: repeating-linear-gradient(135deg,#713d88 0 25px,#4a8da1 25px 50px); padding:1rem; border-radius:1rem; color:white;';
    background.append(node);
    return {node:background,text:css};
  }),
  'gradient-generator':tool('Create a linear, radial or conic CSS gradient.',[
    option(['Linear','Radial','Conic'],'Gradient type'),n('angle','Angle (degrees)',135,0,360),
    color('start','Start color','#6a3f9e'),color('middle','Middle color','#df927f'),color('end','End color','#d3ae56'),
    n('stop','Middle stop (%)',50,0,100),
  ],({mode,angle,start,middle,end,stop})=>{
    const first=mode==='Linear'?angle+'deg, ':mode==='Conic'?'from '+angle+'deg, ':'circle at center, ';
    return swatch('background: '+mode.toLowerCase()+'-gradient('+first+start+' 0%, '+middle+' '+stop+'%, '+end+' 100%);','');
  }),
};
