import { tool, input, area, basicText, field, files, number as n, option, select, check, format } from './fields.js';
import { utf8, decoder, toBase64, fromBase64, hex } from './crypto.js';
import { convertCase, words } from './text.js';
import { parseColor, describeColor, linearRgb } from './color.js';

const textTool=(desc,run)=>tool(desc,[basicText()],({text})=>run(text));
const caseTool=(name,mode)=>textTool('Convert text to '+name+'.',text=>convertCase(text,mode));
const methods=['GET','POST','PUT','PATCH','DELETE','HEAD','OPTIONS'];
const requestFields=[option(methods,'HTTP method'),input('url','HTTP(S) URL','https://example.com/api'),area('headers','Headers as JSON object','{}'),
  area('body','Request body (optional)','',false)];
const quote=value=>"'"+value.replaceAll("'","'\\''")+"'";
const js=value=>JSON.stringify(value,null,2);
function request({mode,url,headers,body}) {
  const target=new URL(url);
  check(['http:','https:'].includes(target.protocol),'Only HTTP and HTTPS URLs are supported.');
  const h=JSON.parse(headers);
  check(h && typeof h==='object' && !Array.isArray(h) && Object.entries(h).every(([key,value])=>/^[!#$%&'*+.^_\x60|~0-9A-Za-z-]+$/.test(key)&&typeof value==='string'&&!/[\r\n]/.test(value)),
    'Use a JSON object with valid HTTP header names and single-line string values.');
  check(!body || !['GET','HEAD'].includes(mode),'GET and HEAD requests cannot include a body in Fetch.');
  return {method:mode,url:target.href,headers:h,body};
}
function fetchCode({method,url,headers,body}) {
  const context={method,headers,...(body?{body}:{})};
  return 'const response = await fetch('+js(url)+', '+js(context)+');\nif (!response.ok) throw new Error("HTTP " + response.status);\nconst data = await response.text();';
}
function axiosCode({method,url,headers,body}) {
  return 'import axios from "axios";\n\nconst { data } = await axios('+js({method,url,headers,...(body?{data:body}:{})})+');';
}
function curlCode({method,url,headers,body}) {
  return ['curl --request '+method,...Object.entries(headers).map(([key,value])=>'--header '+quote(key+': '+value)),
    ...(body?['--data-raw '+quote(body)]:[]),'-- '+quote(url)].join(' \\\n  ');
}
function shellArguments(source) {
  const args=[];
  let current='', state='', active=false;
  const text=source.replace(/\\\r?\n/g,'');
  for(let i=0;i<text.length;i++){
    const char=text[i];
    if(char===state){state='';continue;}
    if(state==="'"){current+=char;continue;}
    if(!state&&/\s/.test(char)){
      if(active){args.push(current);active=false;current='';}
      continue;
    }
    active=true;
    if(char==="'"&&!state){state=char;continue;}
    if(char==='"'&&!state){state=char;continue;}
    if(char==='\\'&&(!state||/["\\$]/.test(text[i+1]||''))){
      check(i+1<text.length,'Incomplete escape at the end of the command.');
      current+=text[++i];continue;
    }
    check(state || !/[;&|<>]/.test(char),'Enter a single cURL command.');
    current+=char;
  }
  check(!state,'Close quoted arguments.');
  if(active)args.push(current);
  return args;
}
function convertCurl(source) {
  const [program,...args]=shellArguments(source);
  check(program==='curl','Start the command with curl.');
  let mode='',url='',body='';
  const headers=Object.create(null);
  for(let i=0;i<args.length;i++){
    const arg=args[i];
    if(['--request','-X','--header','-H','--data','--data-raw','--data-binary','-d','--url'].includes(arg)){
      const value=args[++i];
      check(value != null,'Missing value for '+arg+'.');
      if(arg==='-X'||arg==='--request') mode=value.toUpperCase();
      else if(arg==='-H'||arg==='--header'){
        const colon=value.indexOf(':');
        check(colon>0,'Expected a header in Name: Value form.');
        headers[value.slice(0,colon)]=value.slice(colon+1).trim();
      } else if(arg==='--url')url=value;
      else {
        check(arg==='--data-raw' || !value.startsWith('@'),'Use an inline body instead of a file reference.');
        body=body?body+'&'+value:value;
      }
    } else if(arg==='--') {
      check(!url&&i+2===args.length,'Enter a single URL.');
      url=args[++i];
    } else if(!arg.startsWith('-')&&!url) url=arg;
    else throw new Error('Unsupported cURL argument: '+arg);
  }
  check(!mode||methods.includes(mode),'Unsupported HTTP method.');
  return request({mode:mode||(body?'POST':'GET'),url,headers:JSON.stringify(headers),body});
}
const hashMode=option(['SHA-256','SHA-384','SHA-512','SHA-1'],'Digest algorithm');
async function hash(bytes, mode, key) {
  check(crypto.subtle,'Open this tool on HTTPS or localhost.');
  if (!key) return hex(await crypto.subtle.digest(mode,bytes));
  const hmac=await crypto.subtle.importKey('raw',utf8.encode(key),{name:'HMAC',hash:mode},false,['sign']);
  return hex(await crypto.subtle.sign('HMAC',hmac,bytes));
}
const base32='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
function base32Encode(bytes) {
  let bits=0, buffer=0, output='';
  for(const byte of bytes){
    buffer=(buffer<<8)|byte;bits+=8;
    while(bits>=5){bits-=5;output+=base32[(buffer>>bits)&31];}
  }
  if(bits)output+=base32[(buffer<<(5-bits))&31];
  return output.padEnd(Math.ceil(output.length/8)*8,'=');
}
function base32Decode(value) {
  const normalized=value.toUpperCase().replace(/\s/g,'');
  check(/^[A-Z2-7]*={0,6}$/.test(normalized),'Invalid Base32 characters.');
  let bits=0,buffer=0;
  const bytes=[];
  for(const char of normalized.replace(/=+$/,'')){
    buffer=(buffer<<5)|base32.indexOf(char);bits+=5;
    if(bits>=8){bits-=8;bytes.push((buffer>>bits)&255);}
  }
  const canonical=base32Encode(bytes);
  check(normalized===canonical||normalized===canonical.replace(/=+$/,''),'Invalid Base32 length or padding.');
  return Uint8Array.from(bytes);
}
function ipv4(value) {
  const parts=value.split('.');
  check(parts.length===4&&parts.every(part=>/^\d{1,3}$/.test(part)&&Number(part)<=255),'Enter an IPv4 address.');
  return parts.reduce((n,part)=>(n<<8n)|BigInt(part),0n);
}
const formatIp=value=>[24n,16n,8n,0n].map(bits=>Number((value>>bits)&255n)).join('.');
function subnets(cidr,prefix) {
  const match=/^([^/]+)\/(\d{1,2})$/.exec(cidr.trim());
  check(match&&Number(match[2])<=32,'Enter IPv4 CIDR notation such as 192.0.2.0/24.');
  const old=Number(match[2]);
  check(prefix>=old&&prefix<=32&&prefix-old<=12,'Choose a longer prefix that produces at most 4,096 subnets.');
  const base=ipv4(match[1]);
  const block=1n<<BigInt(32-prefix);
  const parent=1n<<BigInt(32-old);
  const network=base-base%parent;
  return Array.from({length:2**(prefix-old)},(_,index)=>{
    const address=network+BigInt(index)*block;
    return formatIp(address)+'/'+prefix+'   '+formatIp(address)+' – '+formatIp(address+block-1n);
  }).join('\n');
}

function cssTokens(css) {
  const tokens=css.match(/\/\*[\s\S]*?\*\/|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|\\[\s\S]|[{}:;,()]|\s+|[^{}:;,()'"\\\s/]+|./gs)||[];
  return tokens;
}
function cssTransform(css,pretty) {
  let depth=0, parentheses=0, brackets=0;
  let result='', pending=false, line=true;
  const write=value=>{
    if(pretty&&line)result+='  '.repeat(depth);
    if(pending&&result&&!line&&!/\s$/.test(result)) result+=' ';
    result+=value;line=false;pending=false;
  };
  const newline=()=>{result=result.trimEnd()+'\n';line=true;pending=false;};
  function structure(token){
    return parentheses===0&&brackets===0&&['{','}',';',':',','].includes(token);
  }
  for(const token of cssTokens(css)){
    if(token.startsWith('/*')){pending=true;if(pretty){write(token);newline();}continue;}
    if(/^\s+$/.test(token)){pending=true;continue;}
    if(token==='(')parentheses++;
    if(token===')')parentheses--;
    if(token==='[')brackets++;
    if(token===']')brackets--;
    if(!structure(token)){write(token);continue;}
    if(token==='{'){pending=pretty;write(token);depth++;if(pretty)newline();}
    else if(token==='}'){
      depth--;check(depth>=0,'Unmatched closing brace in CSS.');
      if(pretty&&!line)newline();
      pending=false;write(token);if(pretty)newline();
    } else {
      if(token!==':')pending=false;
      write(token);
      if(pretty&&token===';')newline();
      if(pretty&&token===',')pending=true;
    }
  }
  check(depth===0&&parentheses===0&&brackets===0,'Check for unclosed CSS blocks, brackets or functions.');
  return result.trim();
}
const algorithms=['SHA-256','SHA-384','SHA-512','SHA-1'];
function diff(before,after){
  const a=before.split(/\r?\n/),b=after.split(/\r?\n/);
  check(a.length<=1200&&b.length<=1200,'Compare at most 1,200 lines per input.');
  const table=Array.from({length:a.length+1},()=>new Uint16Array(b.length+1));
  for(let i=a.length-1;i>=0;i--) for(let j=b.length-1;j>=0;j--)
    table[i][j]=a[i]===b[j]?1+table[i+1][j+1]:Math.max(table[i+1][j],table[i][j+1]);
  const result=[];
  let i=0,j=0;
  while(i<a.length||j<b.length){
    if(i<a.length&&j<b.length&&a[i]===b[j]){result.push('  '+a[i]);i++;j++;}
    else if(i<a.length&&(j===b.length||table[i+1][j]>=table[i][j+1]))result.push('- '+a[i++]);
    else result.push('+ '+b[j++]);
  }
  return result.join('\n');
}
const templates={
  Node:'node_modules/\n.env\n.env.*\n!.env.example\ndist/\ncoverage/',
  Python:'__pycache__/\n.venv/\n*.py[cod]\n.pytest_cache/\ndist/\n.env',
  Java:'*.class\n*.jar\ntarget/\n.gradle/\nbuild/',
  Editors:'.idea/\n.vscode/\n*.swp',
  'Operating systems':'.DS_Store\nThumbs.db\nDesktop.ini',
};
const gitCommands={
  'Working tree':'git status\ngit diff\ngit diff --staged',
  'Stage and commit':'git add -- path/to/file\ngit commit -m "Describe the change"',
  'Branches':'git branch --list\ngit switch -c feature/example\ngit switch main',
  'History':'git log --oneline --graph --all\ngit show HEAD',
  'Remotes':'git remote -v\ngit fetch origin\ngit log HEAD..origin/main --oneline',
};
function cronField(value,min,max){
  return value.split(',').every(part=>{
    const match=/^(\*|\d+(?:-\d+)?)(?:\/(\d+))?$/.exec(part);
    if(!match)return false;
    if(match[2]&&(+match[2]<1||+match[2]>max-min+1))return false;
    if(match[1]==='*')return true;
    const [start,end=start]=match[1].split('-').map(Number);
    return start>=min&&end<=max&&end>=start;
  });
}
const screenCode=tool('Render a code snippet as a PNG with a filename and line numbers.',[area('code','Code'),input('name','Filename','snippet.js'),
  option(['Dark','Light'],'Theme')],async ({code,name,mode})=>{
  const lines=code.replaceAll('\t','    ').split(/\r?\n/);
  check(lines.length<=180&&lines.every(line=>line.length<=240),'Use up to 180 lines and 240 characters per line.');
  const light=mode==='Light';
  const canvas=document.createElement('canvas');
  const ctx=canvas.getContext('2d');
  ctx.font='16px monospace';
  canvas.width=Math.max(420,Math.ceil(Math.max(...lines.map(line=>ctx.measureText(line).width)))+105);
  canvas.height=lines.length*25+103;
  ctx.fillStyle=light?'#e6dfd6':'#282432';ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle=light?'#fff':'#181620';ctx.fillRect(16,16,canvas.width-32,canvas.height-32);
  ctx.font='16px monospace';ctx.fillStyle=light?'#453f48':'#c4b4dc';ctx.fillText(name,40,48,canvas.width-80);
  for(const [i,line] of lines.entries()){
    const y=82+i*25;
    ctx.fillStyle=light?'#756783':'#a298af';ctx.fillText(String(i+1).padStart(3),36,y);
    let x=88;
    for(const token of line.match(/\/\/.*$|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\b(?:function|const|let|return|import|from|async|await|if|else|class|var)\b|\b\d+(?:\.\d+)?\b|./gu)||[]){
      ctx.fillStyle=token.startsWith('//')?(light?'#4c6c55':'#9ec8a3'):/^['"]/.test(token)?(light?'#934b20':'#f8bb89'):
        token.length>1&&/^\w+$/.test(token)?(light?'#6434a3':'#d4b3fb'):(light?'#1f2028':'#f1edf6');
      ctx.fillText(token,x,y);x+=ctx.measureText(token).width;
    }
  }
  const blob=await new Promise(resolve=>canvas.toBlob(resolve));
  check(blob,'Could not render the code.');
  return {downloads:[{name:'code.png',blob}]};
});
export const developer={
  'ascii-table':tool('Look up decimal, hexadecimal, binary and character values for ASCII.',[option(['All 128','Printable','Control characters'])],({mode})=>{
    const control='NUL SOH STX ETX EOT ENQ ACK BEL BS HT LF VT FF CR SO SI DLE DC1 DC2 DC3 DC4 NAK SYN ETB CAN EM SUB ESC FS GS RS US'.split(' ');
    return Array.from({length:128},(_,i)=>i).filter(i=>mode==='All 128'||(mode==='Printable'?i>=32&&i<127:i<32||i===127))
      .map(i=>String(i).padStart(3)+'   0x'+i.toString(16).padStart(2,'0')+'   '+i.toString(2).padStart(8,'0')+'   '+(control[i]||(i===127?'DEL':i===32?'SPACE':String.fromCharCode(i)))).join('\n');
  }),
  'axios-generator':tool('Generate an Axios request snippet.',requestFields,v=>axiosCode(request(v))),
  'base32-encoder':tool('Encode UTF-8 as RFC 4648 Base32 or decode it back to text.',[basicText(),option(['Encode','Decode'])],({text,mode})=>
    mode==='Encode'?base32Encode(utf8.encode(text)):decoder.decode(base32Decode(text))),
  'base64':tool('Encode text or files as Base64 and decode Base64 or data URLs.',[area('text','Text or Base64','',false),field('files','File to encode','file'),
    option(['Encode','Decode text','Encode file as data URL','Decode to file'])],async ({text,files,mode})=>{
      if(mode.startsWith('Decode')){
        const match=/^data:([^;,]*)(?:;[^;,]*)*;base64,/i.exec(text.trim());
        const bytes=fromBase64(match?text.trim().slice(match[0].length):text);
        if(mode==='Decode text')return decoder.decode(bytes);
        return {downloads:[{name:'decoded.bin',blob:new Blob([bytes],{type:'application/octet-stream'})}]};
      }
      const file=files[0];
      if(mode==='Encode file as data URL')check(file,'Select a file for a data URL.');
      const base=toBase64(file?new Uint8Array(await file.arrayBuffer()):utf8.encode(text));
      return mode==='Encode file as data URL'?'data:'+(file.type||'application/octet-stream')+';base64,'+base:base;
    }),
  'browser-info':tool('Inspect browser, viewport and device values available to this page.',[],()=>{
    const data={userAgent:navigator.userAgent,language:navigator.language,platform:navigator.userAgentData?.platform||navigator.platform,
      screen:{width:screen.width,height:screen.height},viewport:{width:innerWidth,height:innerHeight},devicePixelRatio,timezone:Intl.DateTimeFormat().resolvedOptions().timeZone,
      logicalProcessors:navigator.hardwareConcurrency,touchPoints:navigator.maxTouchPoints,cookiesEnabled:navigator.cookieEnabled};
    return js(data);
  }),
  'camel-case':caseTool('camelCase','camelCase'),
  'chmod-calculator':tool('Translate Unix permissions between numeric and symbolic form.',[input('value','Octal or symbolic permissions','755')],({value})=>{
    const keys=['r','w','x'];
    let raw=value.trim();
    if(raw.length===10&&/^[-dlsbc]/.test(raw))raw=raw.slice(1);
    let octal=raw;
    if(!/^[0-7]{3,4}$/.test(raw)){
      check(/^[r-][w-][xsS-][r-][w-][xsS-][r-][w-][xtT-]$/.test(raw),'Use octal such as 755 or symbolic permissions such as rwxr-xr-x.');
      const chunks=raw.match(/.{3}/g);
      const special=chunks.reduce((sum,chunk,i)=>sum+(/[sStT]/.test(chunk[2])?1<<(2-i):0),0);
      octal=(special?String(special):'')+chunks.map(chunk=>(chunk[0]==='r'?4:0)+(chunk[1]==='w'?2:0)+(/[xst]/.test(chunk[2])?1:0)).join('');
    }
    const special=octal.length===4?Number(octal[0]):0;
    const symbolic=[...octal.slice(-3)].map((value,i)=>keys.map((key,j)=>{
      const on=Number(value)&(1<<(2-j));
      if(j===2&&(special&(1<<(2-i))))return i===2?(on?'t':'T'):(on?'s':'S');
      return on?key:'-';
    }).join('')).join('');
    return 'Octal: '+octal+'\nSymbolic: '+symbolic+'\nCommand: chmod '+octal+' path/to/file';
  }),
  'cidr-splitter':tool('Split an IPv4 CIDR range into smaller networks.',[input('value','Parent CIDR','192.0.2.0/24'),n('prefix','New prefix',26,0,32,1)],({value,prefix})=>subnets(value,prefix)),
  'clamp-generator':tool('Generate a fluid CSS clamp from viewport and size bounds.',[n('min','Minimum size (px)',16,0),n('max','Maximum size (px)',24,0),
    n('from','Minimum viewport (px)',360,1),n('to','Maximum viewport (px)',1280,1)],({min,max,from,to})=>{
      check(max>=min&&to>from,'The range must increase and the viewport bounds must differ.');
      const slope=(max-min)/(to-from);
      return 'clamp('+min+'px, '+Number((min-slope*from).toFixed(5))+'px + '+Number((slope*100).toFixed(5))+'vw, '+max+'px)';
    }),
  'code-point-converter':tool('Convert characters to Unicode code points or decode hexadecimal code points.',[basicText(),option(['Characters to hex','Hex to characters'])],({text,mode})=>{
    if(mode==='Characters to hex')return [...text].map(char=>'U+'+char.codePointAt(0).toString(16).toUpperCase().padStart(4,'0')).join(' ');
    return text.trim().split(/[\s,]+/).map(token=>{
      check(/^(?:U\+|0x)?[0-9a-f]{1,6}$/i.test(token),'Invalid code point: '+token);
      const value=parseInt(token.replace(/^(?:U\+|0x)/i,''),16);
      check(value<=0x10ffff&&(value<0xd800||value>0xdfff),'Invalid Unicode scalar: '+token);
      return String.fromCodePoint(value);
    }).join('');
  }),
  'code-to-image':screenCode,
  'color-tools':tool('Convert CSS colors to HEX, RGB, HSL, HSV and OKLCH.',[input('value','CSS color','#8d5db6')],({value})=>describeColor(parseColor(value))),
  'constant-case':caseTool('CONSTANT_CASE','CONSTANT_CASE'),
  'contrast-checker':tool('Check WCAG contrast for text and background colors.',[field('fg','Text color','color',{value:'#202020'}),
    field('bg','Background','color',{value:'#ffffff'})],({fg,bg})=>{
      const lum=value=>linearRgb(parseColor(value)).reduce((sum,channel,i)=>sum+channel*[.2126,.7152,.0722][i],0);
      const x=lum(fg),y=lum(bg),ratio=(Math.max(x,y)+.05)/(Math.min(x,y)+.05);
      return ratio.toFixed(2)+':1\nAA normal: '+(ratio>=4.5?'Pass':'Fail')+'\nAA large and non-text: '+(ratio>=3?'Pass':'Fail')+
        '\nAAA normal: '+(ratio>=7?'Pass':'Fail')+'\nAAA large: '+(ratio>=4.5?'Pass':'Fail');
    }),
  'conventional-commit':tool('Compose a conventional commit message.',[
    option(['feat','fix','docs','style','refactor','perf','test','build','ci','chore','revert'],'Type'),input('scope','Scope (optional)'),
    input('subject','Short description'),area('body','Body (optional)','',false),area('breaking','Breaking change description (optional)','',false),
  ],({mode,scope,subject,body,breaking})=>{
    check(subject.trim()&&(!scope||/^[\w./-]+$/.test(scope)),'Enter a description and use a simple scope name.');
    return mode+(scope?'('+scope+')':'')+(breaking.trim()?'!':'')+': '+subject.trim()+(body.trim()?'\n\n'+body.trim():'')+
      (breaking.trim()?'\n\nBREAKING CHANGE: '+breaking.trim():'');
  }),
  'cron-helper':tool('Validate a five-field Unix cron schedule and inspect the field ranges.',[input('value','Cron expression','*/15 9-17 * * 1-5')],({value})=>{
    const values=value.trim().split(/\s+/);
    const ranges=[['Minute',0,59],['Hour',0,23],['Day of month',1,31],['Month',1,12],['Day of week',0,7]];
    check(values.length===5,'Use a five-field cron expression.');
    return ranges.map(([title,min,max],i)=>{
      check(cronField(values[i],min,max),title+' must be in '+min+'–'+max+'.');
      return title+': '+values[i]+' ('+min+'–'+max+')';
    }).join('\n')+(values[2]!=='*'&&values[4]!=='*'?'\nDay-of-month and weekday matching depend on the cron implementation.':'');
  }),
  'css-formatter':textTool('Indent CSS blocks while preserving strings and functions.',css=>cssTransform(css,true)),
  'css-minifier':textTool('Remove unnecessary CSS spacing and comments.',css=>cssTransform(css,false)),
  'css-playground':tool('Preview your HTML and CSS in an isolated frame.',[area('html','HTML','<main>Hello, toolbox!</main>'),area('css','CSS','main { padding: 2rem; color: rebeccapurple; }')],({html,css})=>{
    const markup=document.createElement('template');
    markup.innerHTML=html;
    for (const node of markup.content.querySelectorAll('script,iframe,object,embed,base,meta,link,template,form')) node.remove();
    const urls = new Set(['href','src','srcset','action','formaction','ping','poster','background']);
    for (const node of markup.content.querySelectorAll('*')) {
      for (const attr of node.getAttributeNames()) {
        const name=attr.toLowerCase().split(':').at(-1);
        const safeImage=node.localName==='img'&&name==='src'&&/^data:image\/(png|jpeg|gif|webp);base64,/i.test(node.getAttribute(attr));
        if (name.startsWith('on') || (urls.has(name)&&!safeImage)) node.removeAttribute(attr);
      }
    }
    const frame=document.createElement('iframe');
    frame.title='CSS preview';frame.setAttribute('sandbox','');
    frame.srcdoc='<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; style-src \'unsafe-inline\'; img-src data:; navigate-to \'none\'; form-action \'none\'"><style>'+
      css.replace(/<\/style/gi,'<\\/style')+'</style>'+markup.innerHTML;
    frame.setAttribute('referrerpolicy','no-referrer');
    frame.style.pointerEvents='none';
    frame.tabIndex=-1;
    return {node:frame,text:css};
  }),
  'curl-converter':tool('Convert a common cURL command into Fetch or Axios code.',[area('value','cURL command',"curl -- https://example.com/api"),option(['Fetch','Axios'],'Output')],({value,mode})=>{
    const data=convertCurl(value);
    return mode==='Fetch'?fetchCode(data):axiosCode(data);
  }),
  'curl-generator':tool('Build a shell-quoted cURL request.',requestFields,v=>curlCode(request(v))),
  'diff-checker':tool('Compare two texts and mark the inserted and removed lines.',[area('before','Original','',false),area('after','Revised','',false)],({before,after})=>diff(before,after)),
  'dot-case':caseTool('dot.case','dot.case'),
  'fetch-generator':tool('Generate a Fetch API request snippet.',requestFields,v=>fetchCode(request(v))),
  'file-hash':tool('Compute or verify the hash of a file.',[files('File'),hashMode,input('expected','Expected hexadecimal hash (optional)')],async ({files:[file],mode,expected})=>{
    const digest=await hash(await file.arrayBuffer(),mode);
    const value=expected.trim().toLowerCase();
    check(!value||(/^[a-f0-9]+$/.test(value)&&value.length===digest.length),'The expected digest length or format does not match the selected algorithm.');
    return digest+(value?'\n'+(value===digest?'Match confirmed.':'Digest does not match.'):'');
  }),
  'git-branch-name':tool('Generate a readable Git branch name from an issue or task title.',[
    input('title','Task title'),input('ticket','Ticket key (optional)'),option(['feature','fix','docs','chore','refactor'],'Prefix'),
  ],({title,ticket,mode})=>{
    const value=[...words(ticket),...words(title)].join('-').toLowerCase();
    check(value,'Enter a task title or ticket.');
    return mode+'/'+value.slice(0,90).replace(/-$/,'');
  }),
  'git-commands':tool('Look up common Git commands using examples.',[option(Object.keys(gitCommands),'Task')],({mode})=>gitCommands[mode]),
  'github-url-parser':tool('Parse GitHub repository, issue, pull request and source links.',[input('url','GitHub URL','https://github.com/owner/repo/pull/12')],({url})=>{
    const target=new URL(url);
    check(target.protocol==='https:'&&target.hostname==='github.com','Enter a GitHub HTTPS URL.');
    const [owner,raw,resource,identifier,...rest]=target.pathname.split('/').filter(Boolean).map(decodeURIComponent);
    check(owner&&raw,'Enter a link to a GitHub repository or resource.');
    return js({owner,repository:raw.replace(/\.git$/,''),resource:resource||'repository',identifier,path:rest.join('/')||undefined,line:target.hash||undefined});
  }),
  'gitignore-generator':tool('Build a .gitignore from selected templates and custom patterns.',[
    field('templates','Templates separated by commas: Node, Python, Java, Editors, Operating systems','text',{value:'Node, Editors'}),
    area('extra','Additional patterns','',false),
  ],({templates:requested,extra})=>{
    const selected=requested.split(',').map(name=>name.trim()).filter(Boolean);
    check(selected.every(name=>Object.hasOwn(templates,name)),'Choose templates from the listed names.');
    const result=[...new Set([...selected.map(name=>templates[name]).join('\n').split('\n'),...extra.split(/\r?\n/)].filter(Boolean))].join('\n');
    return {text:result,downloads:[{name:'.gitignore',blob:new Blob([result],{type:'text/plain'})}]};
  }),
  'golden-ratio':tool('Calculate the smaller and larger quantities in a golden ratio.',[n('value','Known measurement',100,0),option(['Total','Larger part','Smaller part'],'Known part')],({value,mode})=>{
    const phi=(1+Math.sqrt(5))/2;
    const larger=mode==='Total'?value/phi:mode==='Larger part'?value:value*phi;
    const smaller=larger/phi;
    return 'Larger: '+format(larger)+'\nSmaller: '+format(smaller)+'\nTotal: '+format(larger+smaller);
  }),
  'grid-calculator':tool('Calculate equal grid column widths and generate CSS.',[n('width','Container width (px)',1200,1),
    n('columns','Columns',12,1,100,1),n('gap','Gap (px)',24,0)],({width,columns,gap})=>{
    const available=width-(columns-1)*gap;
    check(available>0,'Reduce the gap or increase container width.');
    return 'Column width: '+format(available/columns)+'px\n\ndisplay: grid;\ngrid-template-columns: repeat('+columns+', minmax(0, 1fr));\ngap: '+gap+'px;';
  }),
  'hash-generator':tool('Generate a SHA digest or HMAC from text.',[basicText(),option(algorithms,'Digest algorithm'),field('key','HMAC key (optional)','password')],({text,mode,key})=>hash(utf8.encode(text),mode,key)),
};
