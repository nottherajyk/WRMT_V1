import { check } from './fields.js';

export function parseColor(value) {
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=1;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#000000';
  ctx.fillStyle=value;
  const first=ctx.fillStyle;
  ctx.fillStyle='#ffffff';
  ctx.fillStyle=value;
  check(first===ctx.fillStyle,'Enter a valid CSS color.');
  ctx.fillRect(0,0,1,1);
  return Array.from(ctx.getImageData(0,0,1,1).data);
}
export const rgbHex=(rgb)=>'#'+rgb.slice(0,3).map(value=>Math.round(value).toString(16).padStart(2,'0')).join('');
export function linearRgb(rgb) {
  return rgb.slice(0,3).map(value=>{
    const s=value/255;
    return s<=.04045?s/12.92:((s+.055)/1.055)**2.4;
  });
}
export function describeColor(rgb) {
  const [r,g,b,alpha]=rgb;
  const [rr,gg,bb]=[r,g,b].map(x=>x/255);
  const max=Math.max(rr,gg,bb),min=Math.min(rr,gg,bb),delta=max-min,l=(max+min)/2;
  let hue=0;
  if(delta) {
    if(max===rr) hue=60*(gg-bb)/delta;
    else if(max===gg) hue=60*(2+(bb-rr)/delta);
    else hue=60*(4+(rr-gg)/delta);
  }
  hue=(hue+360)%360;
  const [x,y,z]=linearRgb(rgb);
  const a=Math.cbrt(.4122214708*x+.5363325363*y+.0514459929*z);
  const m=Math.cbrt(.2119034982*x+.6806995451*y+.1073969566*z);
  const s=Math.cbrt(.0883024619*x+.2817188376*y+.6299787005*z);
  const okL=.2104542553*a+.7936177850*m-.0040720468*s;
  const okA=1.9779984951*a-2.4285922050*m+.4505937099*s;
  const okB=.0259040371*a+.7827717662*m-.8086757660*s;
  const chroma=Math.hypot(okA,okB);
  const okH=chroma<1e-6?0:(Math.atan2(okB,okA)*180/Math.PI+360)%360;
  const pct=value=> (100*value).toFixed(1)+'%';
  const opacity=alpha===255?'':' / '+(alpha/255).toFixed(3);
  return [rgbHex(rgb)+(alpha===255?'':alpha.toString(16).padStart(2,'0')),
    'rgb('+r+' '+g+' '+b+opacity+')','hsl('+hue.toFixed(1)+' '+pct(delta?delta/(1-Math.abs(2*l-1)):0)+' '+pct(l)+opacity+')',
    'HSV '+hue.toFixed(1)+'°, '+pct(max?delta/max:0)+', '+pct(max),
    'oklch('+pct(okL)+' '+chroma.toFixed(4)+' '+okH.toFixed(1)+opacity+')'].join('\n');
}
