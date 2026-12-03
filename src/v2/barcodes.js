import { tool, input, number, check, escapeHtml, outputFile } from './fields.js';

const left = ['0001101','0011001','0010011','0111101','0100011','0110001','0101111','0111011','0110111','0001011'];
const even = ['0100111','0110011','0011011','0100001','0011101','0111001','0000101','0010001','0001001','0010111'];
const parity = ['LLLLLL','LLGLGG','LLGGLG','LLGGGL','LGLLGG','LGGLLG','LGGGLL','LGLGLG','LGLGGL','LGGLGL'];
const alphabet = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-. $/+%*';
const code39 = [
  0x034,0x121,0x061,0x160,0x031,0x130,0x070,0x025,0x124,0x064,
  0x109,0x049,0x148,0x019,0x118,0x058,0x00d,0x10c,0x04c,0x01c,
  0x103,0x043,0x142,0x013,0x112,0x052,0x007,0x106,0x046,0x016,
  0x181,0x0c1,0x1c0,0x091,0x190,0x0d0,0x085,0x184,0x0c4,0x0a8,0x0a2,0x08a,0x02a,0x094,
];

function render(bits, value, height, name) {
  const start = 12;
  const width = bits.length + start * 2;
  let bars = '';
  for (let i=0; i<bits.length; i++) {
    if (bits[i] === '1') bars += '<rect x="' + (i + start) + '" y="4" width="1" height="' + height + '"/>';
  }
  const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + width + ' ' + (height+19) + '" width="' + width*3 + '" height="' + (height+19)*3 + '">' +
    '<rect width="100%" height="100%" fill="white"/><g shape-rendering="crispEdges">' + bars +
    '</g><text x="' + width/2 + '" y="' + (height+14) + '" text-anchor="middle" font-size="9" font-family="monospace">' + escapeHtml(value) + '</text></svg>';
  const node = document.createElement('img');
  node.alt = 'Barcode for ' + value;
  node.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
  return { node, text:value, downloads:[outputFile(name + '.svg',svg,'image/svg+xml')] };
}
const h = number('height', 'Bar height (modules)', 40, 25, 200, 1);
export const barcodes = {
  'barcode-generator': tool('Generate a downloadable Code 39 barcode.', [input('value','Code 39 text','WRMT-200'),h], ({value,height}) => {
    const code = value.trim().toUpperCase();
    check(code.length <= 64 && code.length > 0 && [...code].every(char => char !== '*' && alphabet.includes(char)), 'Use 1–64 letters, digits, spaces, or . - $ / + %.');
    const bits = [...('*' + code + '*')].map(char => {
      const mask = code39[alphabet.indexOf(char)];
      return Array.from({length:9}, (_,i) => (i%2 ? '0':'1').repeat(mask & (1<<(8-i)) ? 3 : 1)).join('');
    }).join('0');
    return render(bits,code,height,'code39');
  }),
  'ean-barcode': tool('Generate an EAN-13 barcode and validate its check digit.', [input('value','12 or 13 digits','590123412345'),h], ({value,height}) => {
    const code = value.trim();
    check(/^\d{12,13}$/.test(code), 'Enter exactly 12 or 13 digits.');
    const sum = [...code.slice(0,12)].reduce((acc,digit,i) => acc + Number(digit)*(i%2 ? 3 : 1),0);
    const digit = (10 - sum%10)%10;
    check(code.length === 12 || Number(code[12]) === digit, 'The check digit should be ' + digit + '.');
    const ean = code.slice(0,12) + digit;
    const pattern = parity[ean[0]];
    const first = [...ean.slice(1,7)].map((number,i) => (pattern[i]==='L' ? left : even)[number]).join('');
    const second = [...ean.slice(7)].map(number => left[number].replace(/[01]/g, bit => bit === '1' ? '0' : '1')).join('');
    return render('101'+first+'01010'+second+'101',ean,height,'ean-13');
  }),
};
