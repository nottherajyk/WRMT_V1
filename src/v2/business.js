import { jsPDF } from 'jspdf';
import { tool, input, area, option, number as n, check, format } from './fields.js';
import { parseDelimited } from './data.js';

const count=(key,label,value,min=0)=>n(key,label,value,min,undefined,1);
const amount=(key,label,value,min=0)=>n(key,label,value,min);
function ratio(description, fields, fn, label, unit='') {
  return tool(description,fields,values=>{
    const result=fn(values);
    check(Number.isFinite(result),'The calculation exceeds the numeric range.');
    return label+': '+format(result)+unit;
  });
}
function documentTool(title, description) {
  return tool(description, [
    input('from','Issued by'),input('to','Issued to'),input('ref','Reference'),option(['USD','INR','EUR','GBP'],'Currency'),
    area('items','Line items in CSV format: description, quantity, unit price','Service,1,100'),
    n('tax','Tax (%)',0,0,100),
  ], async values=>{
    check(values.from.trim()&&values.to.trim(),'Enter the issuer and recipient.');
    const rows=parseDelimited(values.items);
    check(rows.length && rows.length<=250,'Enter between 1 and 250 line items.');
    const lines=rows.map(([name,quantity,price,...extra],i)=>{
      check(name?.trim() && quantity?.trim() && price?.trim() && !extra.length && Number.isFinite(+quantity*+price) &&
        +quantity>0 && +price>=0,'Check line item '+(i+1)+'. Use a description, positive quantity, and nonnegative unit price.');
      return {name,quantity:+quantity,price:+price,total:Math.round(+quantity*+price*100)/100};
    });
    const subtotal=lines.reduce((total,line)=>total+line.total,0);
    check(Number.isFinite(subtotal) && subtotal < 1e12,'The subtotal exceeds the supported range.');
    const tax=Math.round(subtotal*values.tax)/100;
    const money=new Intl.NumberFormat('en',{currency:values.mode,style:'currency'});
    const moneyText=value=>money.format(value);
    const text=[title, 'From: '+values.from,'To: '+values.to,'Reference: '+(values.ref||'—'),'',
      ...lines.map(line=>line.name+' — '+line.quantity+' × '+moneyText(line.price)+' = '+moneyText(line.total)),
      '', 'Subtotal: '+moneyText(subtotal),'Tax: '+moneyText(tax),'Total: '+moneyText(subtotal+tax)].join('\n');

    const pdf=new jsPDF();
    let y=20;
    pdf.setFontSize(20);pdf.text(title,16,y);y+=12;
    pdf.setFontSize(11);
    const pdfMoney=value=>values.mode+' '+value.toFixed(2);
    const print=text=>{
      for(const row of pdf.splitTextToSize(text,178)){
        if(y>277){pdf.addPage();y=17;}
        pdf.text(row,16,y);y+=6;
      }
    };
    print('From: '+values.from);print('To: '+values.to);print('Reference: '+(values.ref||'--'));y+=4;
    for(const line of lines) print(line.name+' | '+line.quantity+' × '+pdfMoney(line.price)+' | '+pdfMoney(line.total));
    y+=4;
    print('Subtotal: '+pdfMoney(subtotal));print('Tax: '+pdfMoney(tax));print('Total: '+pdfMoney(subtotal+tax));
    return {text,downloads:[{name:title.toLowerCase().replaceAll(' ','-')+'.pdf',blob:pdf.output('blob')}]};
  });
}
const impressions=()=>count('impressions','Impressions',10000,1);
const clicks=()=>count('clicks','Clicks',200,1);
const spend=()=>amount('spend','Ad spend',250);
export const business={
  'bill-generator':documentTool('Bill','Prepare an itemized bill and download it as a PDF.'),
  'credit-note':documentTool('Credit Note','Prepare an itemized credit note with a reference to the original bill.'),
  'expense-report':documentTool('Expense Report','Prepare itemized expenses for reimbursement and export them as a PDF.'),
  'break-even-calculator':tool('Find the number of units and revenue required to cover fixed costs.',[amount('fixed','Fixed costs',2000),amount('price','Sale price per unit',50),amount('cost','Variable cost per unit',20)],({fixed,price,cost})=>{
    check(price>cost,'The sale price must exceed the variable cost per unit.');
    const units=Math.ceil(fixed/(price-cost));
    return 'Break-even units: '+format(units)+'\nBreak-even revenue: '+format(units*price);
  }),
  'commission-calculator':ratio('Calculate commission on a sale.',[amount('sales','Sales amount',1000),n('rate','Commission (%)',10,0,100)],({sales,rate})=>sales*rate/100,'Commission'),
  'conversion-rate':ratio('Calculate the percentage of visits that convert.',[count('conversions','Conversions',35),count('visits','Visits',1000,1)],({conversions,visits})=>100*conversions/visits,'Conversion rate','%'),
  'cpc-calculator':ratio('Calculate ad cost per click.',[spend(),clicks()],({spend,clicks})=>spend/clicks,'Cost per click'),
  'cpm-calculator':ratio('Calculate ad cost per thousand impressions.',[spend(),impressions()],({spend,impressions})=>1000*spend/impressions,'Cost per 1,000 impressions'),
  'ctr-calculator':ratio('Calculate clicks as a percentage of impressions.',[count('clicks','Clicks',200),impressions()],({clicks,impressions})=>100*clicks/impressions,'Click-through rate','%'),
};
