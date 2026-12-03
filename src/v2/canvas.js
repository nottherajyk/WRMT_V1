import { check } from './fields.js';

export function canvas(width,height) {
  width=Math.round(width);height=Math.round(height);
  check(width>0&&height>0&&width<=8192&&height<=8192&&width*height<=24e6,'Choose an output within 8,192 pixels per side and 24 megapixels.');
  const node=document.createElement('canvas');
  node.width=width;node.height=height;
  return node;
}
export function imageBlob(node,format='PNG',quality=.92) {
  const type='image/'+({JPEG:'jpeg',PNG:'png',WebP:'webp'}[format]||'png');
  return new Promise((resolve,reject)=>node.toBlob(blob=>{
    if(blob?.type===type)resolve(blob);
    else reject(new Error('This browser cannot encode '+format+'.'));
  },type,quality));
}
export async function bitmap(file) {
  try {
    return await createImageBitmap(file);
  } catch {
    throw new Error('Could not open '+file.name+'. Use an image format supported by this browser.');
  }
}
export function contain(context,image,x,y,width,height,cover=false) {
  const scale=(cover?Math.max:Math.min)(width/image.width,height/image.height);
  const w=image.width*scale,h=image.height*scale;
  context.drawImage(image,x+(width-w)/2,y+(height-h)/2,w,h);
}
