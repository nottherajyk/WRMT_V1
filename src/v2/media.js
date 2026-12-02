import { tool, files, input, number as n, option, check, format } from './fields.js';
import { canvas, imageBlob } from './canvas.js';
import { gifMaker } from './gif.js';
import { audioBufferToWav, encodeAudioBufferToMp3 } from '../tools/audio-tools.js';

const audio=files('Audio file','audio/*,video/mp4,.aac,.m4a,.ogg,.flac,.wav,.mp3');
const seconds=(name,label,initial)=>n(name,label,initial,0,3600);
const fadeIn=seconds('fadeIn','Fade-in seconds',1);
const fadeOut=seconds('fadeOut','Fade-out seconds',1);
const wave=option(['Sine','Triangle','Square','Sawtooth'],'Waveform');
const rate=44100;
const maxSamples=20e6;
const lengthCheck=(frames,channels)=>{
  check(frames>0&&frames*channels<=maxSamples,'Choose a clip or settings that produce up to 20 million total samples.');
};
async function decode(file,sampleRate){
  let context;
  try {
    context=new AudioContext(sampleRate?{sampleRate}:undefined);
    const buffer=await context.decodeAudioData(await file.arrayBuffer());
    lengthCheck(buffer.length,buffer.numberOfChannels);
    return buffer;
  } catch(error){
    if(error.name==='EncodingError'||error.name==='NotSupportedError')throw new Error('This browser could not decode '+file.name+'. Try WAV, MP3, or another browser-supported format.');
    throw error;
  } finally {if(context)await context.close();}
}
function bufferLike(channels,length,sampleRate){
  lengthCheck(length,channels);
  return new AudioBuffer({numberOfChannels:channels,length,sampleRate});
}
function result(buffer,name='audio',extra=''){
  return {text:format(buffer.duration)+' s · '+buffer.sampleRate+' Hz · '+buffer.numberOfChannels+' channel(s)'+(extra?'\n'+extra:''),
    downloads:[{name:name+'.wav',blob:audioBufferToWav(buffer)}]};
}
function audioTool(description,fields,run){
  return tool(description,[audio,...fields],async (values,context)=>{
    context.signal.throwIfAborted();
    return run(await decode(values.files[0]),values,context);
  });
}
function levels(buffer,{fadeIn=0,fadeOut=0,gain=0}){
  const copy=bufferLike(buffer.numberOfChannels,buffer.length,buffer.sampleRate);
  const fadeA=Math.round(fadeIn*buffer.sampleRate),fadeB=Math.round(fadeOut*buffer.sampleRate);
  const factor=10**(gain/20);
  for(let ch=0;ch<copy.numberOfChannels;ch++){
    const from=buffer.getChannelData(ch),to=copy.getChannelData(ch);
    for(let i=0;i<to.length;i++)to[i]=from[i]*factor*Math.min(1,fadeA?i/fadeA:1,fadeB?(to.length-1-i)/fadeB:1);
  }
  return copy;
}
async function speed(buffer,factor){
  const length=Math.max(1,Math.round(buffer.length/factor));
  lengthCheck(length,buffer.numberOfChannels);
  const context=new OfflineAudioContext(buffer.numberOfChannels,length,buffer.sampleRate);
  const source=context.createBufferSource();
  source.buffer=buffer;source.playbackRate.value=factor;
  source.connect(context.destination);source.start();
  return context.startRendering();
}
async function stretch(buffer,ratio,signal,targetFrames=Math.round(buffer.length*ratio)){
  if(targetFrames===buffer.length)return buffer;
  const result=bufferLike(buffer.numberOfChannels,targetFrames,buffer.sampleRate);
  const source=Array.from({length:buffer.numberOfChannels},(_,i)=>buffer.getChannelData(i));
  const target=source.map((_,i)=>result.getChannelData(i));
  const hop=Math.min(Math.floor(buffer.length/2),Math.round(buffer.sampleRate*.022));
  if(hop<32)return speed(buffer,1/ratio);
  const window=2*hop;
  const range=Math.round(buffer.sampleRate*.009);
  const stride=Math.max(2,Math.round(buffer.sampleRate/11025));
  for(let output=0;output<targetFrames;output+=hop){
    if(output%(hop*100)===0){
      signal.throwIfAborted();
      await new Promise(resolve=>setTimeout(resolve,0));
    }
    const expected=Math.max(0,Math.min(buffer.length-window,Math.round(output/ratio)));
    let position=expected,score=-Infinity;
    if(output){
      for(let candidate=Math.max(0,expected-range);candidate<=Math.min(buffer.length-window,expected+range);candidate+=stride*2){
        let cross=0,energy=1e-9;
        for(let i=0;i<hop && output+i<targetFrames;i+=stride*4){
          const sample=source[0][candidate+i];
          cross+=target[0][output+i]*sample;
          energy+=sample*sample;
        }
        const correlation=cross/Math.sqrt(energy)-Math.abs(candidate-expected)*1e-7;
        if(correlation>score){score=correlation;position=candidate;}
      }
    }
    for(let channel=0;channel<target.length;channel++){
      for(let i=0;i<window&&output+i<targetFrames;i++){
        const blend=output&&i<hop?i/hop:1;
        target[channel][output+i]=target[channel][output+i]*(1-blend)+source[channel][position+i]*blend;
      }
    }
  }
  return result;
}
function waveform(buffer){
  const node=canvas(960,320),ctx=node.getContext('2d');
  ctx.fillStyle='#211b2b';ctx.fillRect(0,0,node.width,node.height);
  const channels=buffer.numberOfChannels;
  for(let ch=0;ch<channels;ch++){
    const samples=buffer.getChannelData(ch),band=node.height/channels,y=band*(ch+.5);
    ctx.strokeStyle='#524965';ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(960,y);ctx.stroke();
    ctx.strokeStyle=['#cfafec','#efac86','#88c8cd'][ch%3];ctx.beginPath();
    for(let x=0;x<960;x++){
      const from=Math.floor(x*samples.length/960),to=Math.max(from+1,Math.floor((x+1)*samples.length/960));
      let min=0,max=0;
      for(let i=from;i<to;i++){min=Math.min(min,samples[i]);max=Math.max(max,samples[i]);}
      ctx.moveTo(x,y-max*band*.45);ctx.lineTo(x,y-min*band*.45);
    }
    ctx.stroke();
  }
  node.setAttribute('aria-label','Audio waveform');
  return node;
}
function fft(real,imag){
  const length=real.length;
  for(let i=1,j=0;i<length;i++){
    let bit=length>>1;
    for(;j&bit;bit>>=1)j^=bit;
    j^=bit;
    if(i<j)[real[i],real[j]]=[real[j],real[i]];
  }
  for(let span=2;span<=length;span*=2){
    const angle=-2*Math.PI/span,cos=Math.cos(angle),sin=Math.sin(angle);
    for(let start=0;start<length;start+=span){
      let x=1,y=0;
      for(let i=0;i<span/2;i++){
        const first=start+i,second=first+span/2;
        const r=real[second]*x-imag[second]*y,im=real[second]*y+imag[second]*x;
        real[second]=real[first]-r;imag[second]=imag[first]-im;
        real[first]+=r;imag[first]+=im;
        [x,y]=[x*cos-y*sin,x*sin+y*cos];
      }
    }
  }
}
async function spectrogram(buffer,{fftSize}){
  const count=Number(fftSize),width=760,height=330,node=canvas(width,height);
  const ctx=node.getContext('2d'),frame=ctx.createImageData(width,height);
  const samples=buffer.getChannelData(0),real=new Float32Array(count),imag=new Float32Array(count);
  const win=Float32Array.from({length:count},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/(count-1)));
  const energy=new Float64Array(count/2);
  const maxFreq=Math.min(buffer.sampleRate/2,10000);
  for(let x=0;x<width;x++){
    const start=Math.floor(x*Math.max(0,samples.length-count)/(width-1));
    imag.fill(0);
    for(let i=0;i<count;i++)real[i]=(samples[start+i]||0)*win[i];
    fft(real,imag);
    for(let i=1;i<energy.length;i++)energy[i]+=real[i]*real[i]+imag[i]*imag[i];
    for(let y=0;y<height;y++){
      const hz=(height-1-y)/(height-1)*maxFreq,bin=Math.min(count/2-1,Math.round(hz*count/buffer.sampleRate));
      const db=20*Math.log10(Math.hypot(real[bin],imag[bin])/count+1e-9);
      const light=Math.max(0,Math.min(1,(db+80)/68));
      const index=(y*width+x)*4;
      frame.data[index]=26+229*light;frame.data[index+1]=17+170*light**2;frame.data[index+2]=35+145*Math.sqrt(light);frame.data[index+3]=255;
    }
  }
  ctx.putImageData(frame,0,0);
  node.setAttribute('aria-label','Audio spectrogram');
  let peak=1;
  for(let i=2;i<energy.length;i++)if(energy[i]>energy[peak])peak=i;
  const blob=await imageBlob(node);
  return {node,text:(energy[peak]>1e-12?'Dominant frequency: '+format(peak*buffer.sampleRate/count)+' Hz':'No significant frequency detected.')+
    '\nVertical range: 0–'+format(maxFreq)+' Hz. Horizontal range: 0–'+format(buffer.duration)+' s.',
    downloads:[{name:'spectrogram.png',blob}]};
}
function signalBuffer(duration,channels,sample){
  const buffer=bufferLike(channels,Math.round(duration*rate),rate);
  for(let ch=0;ch<channels;ch++){
    const channel=buffer.getChannelData(ch);
    for(let i=0;i<channel.length;i++){
      const t=i/rate;
      const fade=Math.min(1,t*100,(duration-t)*100);
      channel[i]=sample(t,ch)*fade;
    }
  }
  return buffer;
}
function oscillator(phase,type) {
  const value=phase/(2*Math.PI)%1;
  if(type==='Square')return value<.5?1:-1;
  if(type==='Triangle')return 1-4*Math.abs(value-.5);
  if(type==='Sawtooth')return 2*value-1;
  return Math.sin(phase);
}
export const media={
  'gif-maker-media':gifMaker,
  'audio-converter':audioTool('Convert browser-supported audio to WAV or MP3.',[
    option(['WAV','MP3'],'Output format'),{...option(['192','128','256','320','96','64','32'],'MP3 bitrate (kbps)'),name:'bitrate'},
  ],async (buffer,{mode,bitrate})=>{
    if(mode==='WAV')return result(buffer,'converted');
    const supported=[32000,44100,48000];
    if(!supported.includes(buffer.sampleRate)){
      const context=new OfflineAudioContext(buffer.numberOfChannels,Math.ceil(buffer.duration*44100),44100);
      const source=context.createBufferSource();
      source.buffer=buffer;source.connect(context.destination);source.start();
      buffer=await context.startRendering();
    }
    return {text:'MP3 output at '+bitrate+' kbps.',downloads:[{name:'converted.mp3',blob:await encodeAudioBufferToMp3(buffer,{bitrate:Number(bitrate)})}]};
  }),
  'audio-fade':audioTool('Fade a clip in or out and export it as WAV.',[fadeIn,fadeOut],(buffer,values)=>result(levels(buffer,values),'faded')),
  'audio-inspector':audioTool('Inspect the file type, decoded duration, channels, sample rate and waveform.',[],async (buffer,{files:[file]})=>{
    const node=waveform(buffer);
    let peak=0,mean=0;
    for(let ch=0;ch<buffer.numberOfChannels;ch++){
      const source=buffer.getChannelData(ch);
      for(const value of source){peak=Math.max(peak,Math.abs(value));mean+=value*value;}
    }
    const text=[file.name,file.type||'Browser MIME unknown',file.size+' bytes',format(buffer.duration)+' seconds',
      buffer.sampleRate+' Hz decoded',buffer.numberOfChannels+' channels','Peak '+format(peak),'RMS '+format(Math.sqrt(mean/buffer.length/buffer.numberOfChannels))].join('\n');
    return {node,text,downloads:[{name:'waveform.png',blob:await imageBlob(node)}]};
  }),
  'audio-joiner':tool('Concatenate multiple clips into a WAV in selection order.',[
    {...audio,label:'Audio files',multiple:true},seconds('gap','Silence between clips (seconds)',0),
  ],async ({files,gap},{signal})=>{
    check(files.length>=2&&files.length<=40,'Select 2–40 audio files.');
    const buffers=[];let channels=1,frames=0;
    const gapFrames=Math.round(gap*rate);
    for(const file of files){
      signal.throwIfAborted();
      const buffer=await decode(file,rate);
      channels=Math.max(channels,buffer.numberOfChannels);
      frames+=buffer.length+(buffers.length?gapFrames:0);
      lengthCheck(frames,channels);
      buffers.push(buffer);
    }
    const joined=bufferLike(channels,frames,rate);
    let offset=0;
    for(const buffer of buffers){
      for(let ch=0;ch<channels;ch++){
        if(ch<buffer.numberOfChannels||buffer.numberOfChannels===1)
          joined.getChannelData(ch).set(buffer.getChannelData(Math.min(ch,buffer.numberOfChannels-1)),offset);
      }
      offset+=buffer.length+gapFrames;
    }
    return result(joined,'joined');
  }),
  'audio-pitch':audioTool('Shift pitch by semitones while keeping the clip length approximately constant.',[
    n('semitones','Semitones',3,-12,12),
  ],async (buffer,{semitones},{signal})=>{
    const factor=2**(semitones/12);
    return result(await stretch(await speed(buffer,factor),factor,signal,buffer.length),'pitch-shifted');
  }),
  'audio-spectrogram':audioTool('Visualize frequency over time and estimate the dominant frequency.',[
    {...option(['2048','1024','4096'],'FFT window'),name:'fftSize'},
  ],spectrogram),
  'audio-speed':audioTool('Change playback speed and pitch together.',[
    n('factor','Speed factor',1.25,.25,4),
  ],async (buffer,{factor})=>result(await speed(buffer,factor),'speed-adjusted')),
  'audio-tempo':audioTool('Change clip length while approximately preserving pitch.',[
    n('factor','Tempo factor',1.25,.5,2),
  ],async (buffer,{factor},{signal})=>result(await stretch(buffer,1/factor,signal),'tempo-adjusted')),
  'audio-trimmer':audioTool('Export a selected section as WAV. Set end to zero to use the end of the clip.',[
    seconds('start','Start (seconds)',0),seconds('end','End (seconds)',0),
  ],(buffer,{start,end})=>{
    const actual=end||buffer.duration;
    check(start<actual&&actual<=buffer.duration+.005,'Choose a start and end inside the clip.');
    const first=Math.floor(start*buffer.sampleRate),last=Math.min(buffer.length,Math.round(actual*buffer.sampleRate));
    const sliced=bufferLike(buffer.numberOfChannels,last-first,buffer.sampleRate);
    for(let ch=0;ch<buffer.numberOfChannels;ch++)sliced.copyToChannel(buffer.getChannelData(ch).subarray(first,last),ch);
    return result(sliced,'trimmed');
  }),
  'audio-volume':audioTool('Adjust audio gain in decibels with optional fades.',[
    n('gain','Gain (dB)',3,-60,24),{...fadeIn,value:0},{...fadeOut,value:0},
  ],(buffer,values)=>result(levels(buffer,values),'volume-adjusted')),
  'audio-waveform':audioTool('Render and download an audio waveform as PNG.',[],async buffer=>{
    const node=waveform(buffer);
    return {node,text:'Waveform · '+format(buffer.duration)+' seconds',downloads:[{name:'waveform.png',blob:await imageBlob(node)}]};
  }),
  'binaural-beats':tool('Generate two slightly different stereo tones for headphone listening.',[
    n('carrier','Carrier (Hz)',220,20,2000),n('beat','Difference between ears (Hz)',8,.1,80),n('duration','Duration (seconds)',10,.5,120),
  ],({carrier,beat,duration})=>result(signalBuffer(duration,2,(t,ch)=>.18*Math.sin(2*Math.PI*t*(carrier+(ch-.5)*beat))),'binaural-beat')),
  'dtmf-generator':tool('Generate standard telephone keypad tones as WAV.',[
    input('digits','Digits, letters A–D, * or #','123#'),n('tone','Tone duration (ms)',160,40,1000,1),n('gap','Gap (ms)',80,0,1000,1),
  ],({digits,tone,gap})=>{
    const map='123A456B789C*0#D',sequence=digits.toUpperCase().replace(/\s/g,'');
    check(sequence.length>0&&sequence.length<=100&&[...sequence].every(key=>map.includes(key)),'Enter up to 100 keypad characters.');
    const step=(tone+gap)/1000,duration=step*sequence.length-gap/1000;
    return result(signalBuffer(duration,1,t=>{
      const key=map.indexOf(sequence[Math.min(sequence.length-1,Math.floor(t/step))]);
      const current=t%step,active=tone/1000;
      if(current>=active)return 0;
      const low=[697,770,852,941][key>>2],high=[1209,1336,1477,1633][key%4];
      return .18*Math.min(1,current*200,(active-current)*200)*(Math.sin(2*Math.PI*current*low)+Math.sin(2*Math.PI*current*high));
    }),'dtmf');
  }),
  'frequency-sweep':tool('Generate a linear or logarithmic frequency sweep.',[
    n('start','Start frequency (Hz)',100,20,20000),n('end','End frequency (Hz)',8000,20,20000),
    n('duration','Duration (seconds)',5,.1,120),option(['Logarithmic','Linear'],'Sweep'),{...wave,name:'wave'},
  ],({start,end,duration,mode,wave})=>{
    const k=Math.log(end/start)/duration;
    return result(signalBuffer(duration,1,t=>{
      const cycles=mode==='Linear'?start*t+(end-start)*t*t/(2*duration):k===0?start*t:start*Math.expm1(k*t)/k;
      return .22*oscillator(cycles*2*Math.PI,wave);
    }),'frequency-sweep');
  }),
};
