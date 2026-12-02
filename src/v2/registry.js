import manifest from '../../docs/v2-toolbox-manifest.json';
import { images } from './images.js';
import { utilities } from './utilities.js';
import { developer } from './developer.js';
import { design } from './design.js';
import { media } from './media.js';
import { fileTools } from './files.js';
import { business } from './business.js';
import { text } from './text.js';
import { data } from './data.js';

const definitions = { ...images, ...utilities, ...developer, ...design, ...media, ...fileTools, ...business, ...text, ...data };
const abbreviations = new Map(Object.entries({
  app:'App', ascii:'ASCII', avif:'AVIF', bmi:'BMI', bmp:'BMP', cagr:'CAGR', cidr:'CIDR', cpc:'CPC', cpm:'CPM',
  css:'CSS', csv:'CSV', ctr:'CTR', curl:'cURL', dpi:'DPI', dtmf:'DTMF', ean:'EAN', emi:'EMI', exif:'EXIF',
  gcd:'GCD', gif:'GIF', github:'GitHub', jpg:'JPG', json:'JSON', lcm:'LCM', png:'PNG', sql:'SQL', tsv:'TSV',
  urls:'URLs', base32:'Base32', base64:'Base64', axios:'Axios', chmod:'chmod', gitignore:'.gitignore',
}));
const categoryIds = { images:'image', media:'audio' };
const names = { 'gif-maker-media':'GIF Maker (Audio & Media)', 'gcd-lcm':'GCD and LCM' };

export const newCategories = [
  { id:'utilities',name:'Utilities' }, { id:'developer',name:'Developer' }, { id:'design',name:'Design' },
  { id:'files',name:'Files' }, { id:'business',name:'Business' }, { id:'data',name:'Data' }, { id:'security',name:'Security' },
];

export const v2Tools = manifest.tools.map(({ slug, category }) => {
  const definition = definitions[slug];
  if (!definition) throw new Error('Missing V2 implementation for ' + slug);
  return {
    id:slug,
    name:names[slug] || slug.split('-').map(word => word === 'to' ? word : abbreviations.get(word) || word[0].toUpperCase() + word.slice(1)).join(' '),
    desc:definition.description,
    category:categoryIds[category] || category,
    definition,
  };
});
