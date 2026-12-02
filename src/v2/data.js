import { readFileAsText } from '../utils.js';
import { tool, area, field, input, select, number, outputFile, check, format } from './fields.js';

const delimiters = { Comma:',', Tab:'\t', Semicolon:';', Pipe:'|' };
const separator = (key='delimiter', label='Input delimiter') => select(key,label,Object.keys(delimiters));
const source = [
  area('csv','Paste CSV or select a file','',false),
  field('files','Delimited file','file',{accept:'.csv,.tsv,.txt,text/csv'}),
  separator(),
];
export function parseDelimited(input, delimiter = ',') {
  const value = input.replace(/^\ufeff/, '');
  const rows = [];
  let row=[], cell='', quoted=false, afterQuote=false;
  function pushCell() {
    row.push(cell);
    cell='';
    afterQuote=false;
  }
  function pushRow() {
    pushCell();
    rows.push(row);
    row=[];
  }
  for (let i=0;i<value.length;i++) {
    const char = value[i];
    if (quoted) {
      if (char === '"' && value[i+1] === '"') { cell+='"'; i++; }
      else if (char === '"') { quoted=false; afterQuote=true; }
      else cell+=char;
      continue;
    }
    if (char === delimiter) pushCell();
    else if (char === '\r' || char === '\n') {
      pushRow();
      if (char === '\r' && value[i+1] === '\n') i++;
    } else if (char === '"' && !cell && !afterQuote) quoted=true;
    else {
      check(char !== '"' && !afterQuote, 'Unexpected character after a quote in record ' + (rows.length+1) + '.');
      cell+=char;
    }
  }
  check(!quoted, 'Unclosed quoted field in record ' + (rows.length+1) + '.');
  if (cell || row.length || afterQuote || (value && !/[\r\n]$/.test(value))) pushRow();
  return rows;
}
export function serialize(rows, delimiter=',') {
  return rows.map(row => row.map(value => {
    const cell=String(value ?? '');
    return cell.includes(delimiter) || /["\r\n]/.test(cell) ? '"' + cell.replaceAll('"','""') + '"' : cell;
  }).join(delimiter)).join('\r\n');
}
function asFile(rows, name, delimiter=',') {
  const text=serialize(rows,delimiter);
  return { text, downloads:[outputFile(name,text,delimiter==='\t'?'text/tab-separated-values':'text/csv')] };
}
function uniqueRows(rows) {
  const seen=new Set();
  return rows.filter(row => {
    const key=JSON.stringify(row);
    if(seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
const namedColumn=number('column','Column number (starts at 1)',1,1,10000,1);
function column(headers,index) {
  check(index>=1 && index<=headers.length, 'Enter a valid column number.');
  return index-1;
}
function numeric(value) {
  return value.trim() && Number.isFinite(Number(value));
}
function summary(headers, rows, missingOnly=false) {
  return headers.map((name,i) => {
    const group=rows.map(row=>row[i]).filter(value=>value.trim());
    const empty=rows.length-group.length;
    if(missingOnly) return name + ': ' + empty + '/' + rows.length + ' blank';
    const counts=new Map();
    for(const value of group) counts.set(value,(counts.get(value)||0)+1);
    const common=[...counts].sort((a,b)=>b[1]-a[1]).slice(0,5).map(([value,count])=>value+' × '+count).join(', ');
    if (group.length && group.every(numeric)) {
      const numbers=group.map(Number).sort((a,b)=>a-b);
      const quantile=p=>numbers[Math.floor((numbers.length-1)*p)];
      const q1=quantile(.25), q3=quantile(.75), iqr=q3-q1;
      const outliers=numbers.filter(value=>value<q1-1.5*iqr||value>q3+1.5*iqr).length;
      return name + ' [number]\n  Min ' + format(numbers[0]) + '  Max ' + format(numbers.at(-1)) +
        '  Mean ' + format(numbers.reduce((a,b)=>a+b/numbers.length,0)) + '  IQR outliers ' + outliers + '  Blank ' + empty;
    }
    return name+' [text]\n  Unique '+counts.size+'  Blank '+empty+(common?'  Common: '+common:'');
  }).join('\n');
}
function csvTool(description, inputs, run, validate=false) {
  return tool(description, [...source,...inputs], async values => {
    const raw=values.files[0] ? await readFileAsText(values.files[0]) : values.csv;
    const parsed=parseDelimited(raw,delimiters[values.delimiter]);
    check(parsed.length>0,'Enter data or choose a delimited file.');
    const [headers,...rows]=parsed;
    const widths=rows.flatMap((row,i)=>row.length===headers.length?[]:['Record '+(i+2)+': '+row.length+' fields (expected '+headers.length+')']);
    if (validate) return widths.length ? widths.join('\n') : 'Valid: '+rows.length+' data rows, '+headers.length+' columns.';
    check(!widths.length,widths[0] || '');
    return run(headers,rows,values);
  });
}
const chartOptions = select('chart','Chart',['Bar','Line','Histogram','Scatter','Pie']);
const xColumn=number('x','Label or X column',1,1,10000,1);
const yColumn=number('y','Numeric or Y column',2,1,10000,1);
async function chart(headers, rows, {x,y,chart}) {
  const a=column(headers,x), b=column(headers,y);
  check(rows.length>0 && rows.length<=2000,'Charts support 1–2,000 rows.');
  check(rows.every(row=>numeric(row[b])),'Choose a Y column containing finite numbers.');
  check(chart!=='Scatter' || rows.every(row=>numeric(row[a])),'Scatter charts require a numeric X column.');
  const canvas=document.createElement('canvas');
  canvas.width=900; canvas.height=480;
  canvas.setAttribute('aria-label',chart+' chart of '+headers[b]);
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#fff'; ctx.fillRect(0,0,900,480);
  ctx.fillStyle='#232226'; ctx.font='20px sans-serif'; ctx.fillText(headers[b],60,32,800);
  const ys=rows.map(row=>Number(row[b]));
  let labels=rows.map(row=>row[a]);
  let series=ys;
  if(chart==='Histogram') {
    const min=Math.min(...ys), max=Math.max(...ys), bins=Math.min(20,Math.ceil(Math.sqrt(ys.length)));
    const width=(max-min||1)/bins;
    series=Array(bins).fill(0);
    for(const value of ys) series[Math.min(bins-1,Math.floor((value-min)/width))]++;
    labels=series.map((_,i)=>format(min+i*width));
  }
  const colors=['#7450a1','#d88958','#287e80','#b95472','#53834f','#435db3'];
  if(chart==='Pie') {
    const total=series.reduce((sum,value)=>sum+value,0);
    check(series.every(value=>value>=0) && total>0 && series.length<=20,'Pie charts need 1–20 nonnegative slices and a positive total.');
    let angle=-Math.PI/2;
    series.forEach((value,i)=>{
      const end=angle+value/total*Math.PI*2;
      ctx.beginPath();ctx.moveTo(280,260);ctx.arc(280,260,165,angle,end);ctx.closePath();
      ctx.fillStyle=colors[i%colors.length];ctx.fill();
      ctx.fillRect(510,64+i*19,12,12);ctx.fillStyle='#232226';ctx.font='13px sans-serif';
      ctx.fillText(labels[i]+' · '+format(value/total*100)+'%',530,75+i*19,330);
      angle=end;
    });
  } else {
    const min=Math.min(0,...series),max=Math.max(0,...series);
    const scale=value=>405-(value-min)/(max-min||1)*340;
    const xs=rows.map(row=>Number(row[a]));
    const minX=Math.min(...xs), maxX=Math.max(...xs);
    const pitch=790/series.length;
    const px=index=>chart==='Scatter'?61+(xs[index]-minX)/(maxX-minX||1)*790:61+(index+.5)*pitch;
    ctx.strokeStyle='#98929d';ctx.beginPath();ctx.moveTo(60,60);ctx.lineTo(60,405);ctx.lineTo(860,405);ctx.stroke();
    ctx.fillStyle='#232226';ctx.font='12px sans-serif';ctx.fillText(format(max),4,72,52);ctx.fillText(format(min),4,405,52);
    ctx.strokeStyle=colors[0];ctx.beginPath();
    series.forEach((value,i)=>{
      const xx=px(i),yy=scale(value);
      ctx.fillStyle=colors[i%colors.length];
      if(chart==='Bar'||chart==='Histogram') ctx.fillRect(xx-pitch*.34,Math.min(yy,scale(0)),pitch*.68,Math.abs(yy-scale(0)));
      else {
        ctx.fillRect(xx-2,yy-2,4,4);
        if(chart==='Line') i ? ctx.lineTo(xx,yy) : ctx.moveTo(xx,yy);
      }
      if (chart!=='Scatter' && i%Math.ceil(series.length/8)===0) {
        ctx.fillStyle='#232226';ctx.fillText(labels[i],xx-10,435,Math.min(95,pitch*2));
      }
    });
    if(chart==='Line') ctx.stroke();
    if(chart==='Scatter') {ctx.fillText(format(minX),60,430);ctx.fillText(format(maxX),810,430);}
  }
  const blob=await new Promise(resolve=>canvas.toBlob(resolve));
  check(blob,'Could not render the chart.');
  return {node:canvas,text:chart+' chart: '+headers[b]+' ('+rows.length+' rows)',downloads:[{name:'chart.png',blob}]};
}
const sortMode=select('direction','Sort order',['Ascending','Descending']);
const filter=input('filter','Keep cells containing (optional)');
function sortedRows(header,rows,values) {
  const i=column(header,values.column);
  const filtered=rows.filter(row=>row[i].toLowerCase().includes(values.filter.toLowerCase()));
  const collator=new Intl.Collator(undefined,{numeric:true,sensitivity:'base'});
  return filtered.toSorted((a,b)=>collator.compare(a[i],b[i])*(values.direction==='Ascending'?1:-1));
}
export const data = {
  'csv-analyzer':csvTool('Profile column types, values, numeric ranges and outliers.',[],(h,r)=>summary(h,r)),
  'csv-chart':csvTool('Plot CSV data as a bar, line, histogram, scatter or pie chart.',[xColumn,yColumn,chartOptions],chart),
  'csv-cleaner':csvTool('Trim cells, remove blank rows and optionally deduplicate.',[select('dedupe','Duplicate records',['Remove','Keep'])],(h,r,v)=>{
    const cleaned=r.map(row=>row.map(cell=>cell.trim())).filter(row=>row.some(Boolean));
    return asFile([h.map(value=>value.trim()),...(v.dedupe==='Remove'?uniqueRows(cleaned):cleaned)],'cleaned.csv');
  }),
  'csv-delimiter-converter':csvTool('Convert between comma, tab, semicolon and pipe delimiters.',[separator('output','Output delimiter')],
    (h,r,v)=>asFile([h,...r],v.output==='Tab'?'converted.tsv':'converted.csv',delimiters[v.output])),
  'csv-duplicates':csvTool('Count and remove exact duplicate records.',[],(h,r)=>{
    const filtered=uniqueRows(r);
    return {...asFile([h,...filtered],'unique.csv'),text:(r.length-filtered.length)+' duplicates removed.\n\n'+serialize([h,...filtered])};
  }),
  'csv-formatter':csvTool('Normalize CSV quoting and record separators.',[],(h,r)=>asFile([h,...r],'formatted.csv')),
  'csv-merge-columns':csvTool('Join two columns into a new column.',[namedColumn,number('second','Second column',2,1,10000,1),input('join','Join with',' '),input('name','New header','Combined')],
    (h,r,v)=>{
      const a=column(h,v.column),b=column(h,v.second);
      return asFile([[...h,v.name||'Combined'],...r.map(row=>[...row,row[a]+v.join+row[b]])],'merged.csv');
    }),
  'csv-missing':csvTool('Count blank cells by column.',[],(h,r)=>summary(h,r,true)),
  'csv-sort-filter':csvTool('Filter and sort records by a selected column.',[namedColumn,filter,sortMode],(h,r,v)=>asFile([h,...sortedRows(h,r,v)],'sorted.csv')),
  'csv-split-column':csvTool('Split the values in a column by a separator.',[namedColumn,input('delimiterValue','Split on',' ')],(h,r,v)=>{
    const i=column(h,v.column);
    check(v.delimiterValue,'Enter the separator to split on.');
    const parts=r.map(row=>row[i].split(v.delimiterValue));
    const count=parts.reduce((max,row)=>Math.max(max,row.length),1);
    const label=Array.from({length:count},(_,part)=>h[i]+'_'+(part+1));
    return asFile([[...h.slice(0,i),...label,...h.slice(i+1)],...r.map((row,index)=>[...row.slice(0,i),
      ...label.map((_,j)=>parts[index][j]??''),...row.slice(i+1)])],'split.csv');
  }),
  'csv-studio':csvTool('Inspect, clean, sort, chart and export your dataset.',[
    select('operation','Operation',['Profile','Clean and export','Sort and export','Chart']),
    namedColumn,filter,sortMode,xColumn,yColumn,chartOptions,
  ],(h,r,v)=>{
    if(v.operation==='Chart') return chart(h,r,v);
    if(v.operation==='Sort and export') return asFile([h,...sortedRows(h,r,v)],'studio-sorted.csv');
    if(v.operation==='Clean and export') return asFile([h.map(value=>value.trim()),...uniqueRows(r.map(row=>row.map(value=>value.trim())).filter(row=>row.some(Boolean)))],'studio-clean.csv');
    return summary(h,r)+'\n\nPreview\n'+serialize([h,...r.slice(0,12)]);
  }),
  'csv-to-json':csvTool('Convert each CSV row to a JSON object.',[],(h,r)=>{
    check(h.every(value=>value.trim()) && new Set(h).size===h.length,'Use unique, nonempty column names.');
    const text=JSON.stringify(r.map(row=>Object.fromEntries(h.map((key,i)=>[key,row[i]]))),null,2);
    return {text,downloads:[outputFile('data.json',text,'application/json')]};
  }),
  'csv-to-sql':csvTool('Generate SQL to create and populate a table with text columns.',[input('table','Table name','imports')],(h,r,v)=>{
    check(v.table.trim()&&h.every(value=>value.trim())&&new Set(h.map(value=>value.toLowerCase())).size===h.length,'Use a table name and unique, nonempty headers.');
    check(![v.table,...h,...r.flat()].some(value=>value.includes('\0')),'SQL output does not support NUL characters.');
    const id=value=>'"'+value.replaceAll('"','""')+'"';
    const literal=value=>"'"+value.replaceAll("'","''")+"'";
    const text='CREATE TABLE '+id(v.table)+' ('+h.map(value=>id(value)+' TEXT').join(', ')+');\n'+
      r.map(row=>'INSERT INTO '+id(v.table)+' VALUES ('+row.map(literal).join(', ')+');').join('\n');
    return {text,downloads:[outputFile('data.sql',text,'application/sql')]};
  }),
  'csv-to-tsv':csvTool('Export comma-separated data as tab-separated values.',[],(h,r)=>asFile([h,...r],'data.tsv','\t')),
  'csv-validator':csvTool('Check quoting and report records with inconsistent column counts.',[],null,true),
};
