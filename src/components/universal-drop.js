import { detectFile, detectTypedText } from '../file-type.js';
import { tools } from '../tools-data.js';
import { queueToolInput } from '../tool-input.js';

const textInput='#inputText';
const v2Text='[name="text"]';
const local='On-device processing';
const pdfLibraryNote='PDF stays on this device. This tool loads a PDF library from a CDN.';
const csvTools=['csv-studio','csv-analyzer','csv-cleaner','csv-chart','csv-to-json','csv-validator'];

function choices(type, isText) {
  switch(type.kind) {
    case 'Image': {
      const converters={
        jpeg:['jpg-to-png','jpg-to-svg'],png:['png-to-jpg','png-to-svg'],webp:['webp-to-jpg'],
        gif:['gif-frames','gif-to-png'],avif:['avif-to-png','avif-to-jpg'],bmp:['bmp-to-png'],
      };
      const familiar=['jpeg','png','webp'].includes(type.key);
      return [...(familiar?['compress-image','enhance-image']:[]),...(converters[type.key]||[]),'add-text-to-image',
        'color-extractor','exif-remover'].map(id=>({id}));
    }
    case 'SVG': return [{id:'svg-to-png'},{id:'image-to-base64'}];
    case 'PDF': return [
      {id:'compress-pdf'},{id:'split-pdf'},{id:'organize-pdf',note:pdfLibraryNote},
      {id:'pdf-to-images',note:pdfLibraryNote},{id:'pdf-metadata'},
    ];
    case 'Audio': return [
      {id:'audio-converter'},{id:'audio-trimmer'},{id:'audio-waveform'},
      {id:'mp3-to-text',note:'Browser mode processes locally after a model download. Cloud mode sends audio to Groq or OpenAI.'},
    ];
    case 'Video': return [{id:'mp4-to-mp3'}];
    case 'CSV': return [
      ...csvTools.map(id=>({id,target:isText?'[name="csv"]':'',delimiter:type.key==='tsv'?'Tab':'Comma'})),
      {id:'excel-to-pdf'},
    ];
    case 'JSON': return [{id:'code-to-image',target:'[name="code"]'},{id:'base64',target:v2Text},
      ...(!isText?[{id:'file-inspector'}]:[])];
    case 'ZIP': return [{id:'file-inspector'},{id:'file-hash'}];
    case 'Text': return [
      {id:'character-counter',target:textInput},{id:'case-converter',target:v2Text},
      {id:'find-replace',target:v2Text},{id:'base64',target:v2Text},
    ];
    case 'Office': return [{id:{docx:'word-to-pdf',pptx:'powerpoint-to-pdf',xlsx:'excel-to-pdf'}[type.key]}];
    default: return [];
  }
}

export function renderUniversalDrop() {
  const pasteShortcut = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘ V' : 'Ctrl V';
  return '<section class="universal-drop" id="universal-drop" aria-labelledby="universal-drop-heading">' +
    '<div class="universal-drop-main"><div class="universal-drop-symbol" aria-hidden="true">' +
    '<svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12m-4-4 4 4 4-4M4 15v5h16v-5"/></svg></div>' +
    '<h2 id="universal-drop-heading">Universal Drop</h2>' +
    '<p>Drop a file here, or paste a file or text to find a tool.</p>' +
    '<div class="universal-drop-actions"><button class="btn btn-primary" id="universal-choose" type="button">Choose file</button>' +
    '<button class="btn btn-secondary" id="universal-paste" type="button" aria-keyshortcuts="Control+V Meta+V">Paste <kbd aria-hidden="true">' + pasteShortcut + '</kbd></button>' +
    '<input id="universal-file" type="file" hidden></div>' +
    '<p class="universal-drop-state" id="universal-state" role="status" aria-live="polite" aria-atomic="true">No file or text selected.</p></div>' +
    '<div class="universal-drop-matches" aria-label="Matching tools" hidden></div></section>';
}

function extension(type) {
  return ({
    'image/jpeg':'jpg','image/svg+xml':'svg','application/pdf':'pdf','application/json':'json','application/zip':'zip',
    'audio/mpeg':'mp3','text/plain':'txt','text/tab-separated-values':'tsv',
  })[type] || type.split('/').at(-1).split('+')[0];
}
function clipboardFile(blob) {
  return new File([blob],'pasted-file.'+extension(blob.type),{type:blob.type});
}
async function clipboardInput() {
  const clipboard=navigator.clipboard;
  if (!clipboard) throw new Error('Your browser blocks clipboard access here.');
  try {
    if (clipboard.read) {
      const items=await clipboard.read();
      for (const item of items) {
        const type=item.types.find(value=>/^(image\/|audio\/|video\/|application\/(pdf|zip|json)|text\/(csv|tab-separated-values))/.test(value));
        if (type) return {file:clipboardFile(await item.getType(type))};
      }
      for (const item of items) {
        if (item.types.includes('text/plain')) return {text:await (await item.getType('text/plain')).text()};
      }
    }
  } catch(error) {
    if(!clipboard.readText)throw error;
  }
  if (clipboard.readText) return {text:await clipboard.readText()};
  return {};
}
function inputFromTransfer(data) {
  const file=data.files[0] || [...data.items].find(item=>item.kind==='file')?.getAsFile();
  return file ? {file} : {text:data.getData('text/plain')};
}

export function bindUniversalDrop(navigateTo) {
  const box=document.getElementById('universal-drop');
  if (!box) return () => {};
  const controller=new AbortController();
  const opts={signal:controller.signal};
  const input=box.querySelector('#universal-file');
  const state=box.querySelector('#universal-state');
  const matches=box.querySelector('.universal-drop-matches');
  const paste=box.querySelector('#universal-paste');
  let revision=0,dragDepth=0;

  function status(message,kind) {
    state.textContent=message;
    box.dataset.state=kind;
  }
  function resetResults() {
    matches.replaceChildren();
    matches.hidden=true;
  }
  async function selectSource(read) {
    const current=++revision;
    resetResults();
    status('Reading selection…','loading');
    box.setAttribute('aria-busy','true');
    try {
      const {file,text}=await read();
      if(controller.signal.aborted||current!==revision)return;
      if(!file && !text?.trim()){
        status('No file or text found. Choose a file or copy something to paste.','empty');
        return;
      }
      const type=file?await detectFile(file):detectTypedText(text);
      if(controller.signal.aborted||current!==revision)return;
      const name=file?.name||'Pasted text';
      const items=choices(type,!file).map(choice=>({...choice,tool:tools.find(tool=>tool.id===choice.id)})).filter(choice=>choice.tool);
      if(!items.length){
        status(name+' · '+type.label+'. No matching tool is available for this input.','unsupported');
        return;
      }
      status(name+' · '+type.label+'. '+items.length+(items.length===1?' matching tool.':' matching tools.'),'ready');
      for (const choice of items) {
        const article=document.createElement('div');
        article.className='universal-drop-choice';
        const note=document.createElement('p');
        note.textContent=choice.note||local;
        const button=document.createElement('button');
        button.type='button';
        button.className=items.length===1?'btn btn-primary':'btn btn-secondary';
        button.textContent='Open '+choice.tool.name;
        const id='universal-note-'+choice.id;
        note.id=id;
        button.setAttribute('aria-describedby',id);
        button.addEventListener('click',()=>{
          let selected=file;
          if(!choice.target&&!selected){
            selected=new File([text],'pasted-data.'+extension(type.mime),{type:type.mime});
          }
          if(selected&&type.mime&&!type.mime.includes('*')&&selected.type!==type.mime){
            selected=new File([selected],selected.name,{type:type.mime,lastModified:selected.lastModified});
          }
          queueToolInput(choice.id,{
            files:selected?[selected]:[],text,target:choice.target,delimiter:choice.delimiter,label:name,
          });
          navigateTo('/tool/'+choice.id);
        },opts);
        article.append(button,note);
        matches.append(article);
      }
      matches.hidden=false;
    } catch {
      if(controller.signal.aborted||current!==revision)return;
      const keyboard=/Mac|iPhone|iPad/.test(navigator.platform)?'Cmd+V':'Ctrl+V';
      status(read===clipboardInput
        ?'Clipboard access is unavailable. Try '+keyboard+' while on this page, or choose a file.'
        :'The selection could not be read. Choose a file or paste again.','error');
    } finally {
      if(!controller.signal.aborted&&current===revision)box.removeAttribute('aria-busy');
    }
  }

  box.querySelector('#universal-choose').addEventListener('click',()=>input.click(),opts);
  input.addEventListener('change',()=>{
    const file=input.files[0];
    input.value='';
    if(file)selectSource(()=>({file}));
  },opts);
  paste.addEventListener('click',()=>selectSource(clipboardInput),opts);
  document.addEventListener('paste',event=>{
    if(!event.clipboardData||event.defaultPrevented||event.target.closest?.('input:not([type=button]),textarea,[contenteditable]:not([contenteditable="false"])'))return;
    const source=inputFromTransfer(event.clipboardData);
    event.preventDefault();
    selectSource(()=>source);
  },opts);
  function dragSupported(event) {
    const types=event.dataTransfer?.types||[];
    return types.includes('Files')||types.includes('text/plain');
  }
  box.addEventListener('dragenter',event=>{
    if (!dragSupported(event)) return;
    event.preventDefault();
    event.stopPropagation();
    dragDepth++;
    box.classList.add('is-dragging');
  },opts);
  box.addEventListener('dragover',event=>{
    if (!dragSupported(event)) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect='copy';
    box.classList.add('is-dragging');
  },opts);
  box.addEventListener('dragleave',event=>{
    event.stopPropagation();
    dragDepth=Math.max(0,dragDepth-1);
    if(!dragDepth)box.classList.remove('is-dragging');
  },opts);
  box.addEventListener('drop',event=>{
    event.preventDefault();
    event.stopPropagation();
    dragDepth=0;
    box.classList.remove('is-dragging');
    selectSource(()=>inputFromTransfer(event.dataTransfer));
  },opts);
  return ()=>controller.abort();
}
