import { basicText, field, input, area, option, tool, check } from './fields.js';
import { utf8, decoder, toBase64, fromBase64, encrypt, decrypt } from './crypto.js';

const styles = {
  Bold: [0x1d400, 0x1d41a, 0x1d7ce],
  Bubble: [0x24b6, 0x24d0, null],
  Cursive: [0x1d4d0, 0x1d4ea, null],
  Monospace: [0x1d670, 0x1d68a, 0x1d7f6],
};
function stylize(text, style) {
  const [upper, lower, digits] = styles[style];
  return text.replace(/[A-Za-z0-9]/g, char => {
    const code = char.charCodeAt(0);
    if (code >= 97) return String.fromCodePoint(lower + code - 97);
    if (code >= 65) return String.fromCodePoint(upper + code - 65);
    if (style === 'Bubble') return char === '0' ? '⓪' : String.fromCodePoint(0x2460 + code - 49);
    return digits ? String.fromCodePoint(digits + code - 48) : char;
  });
}
export const words = text => text.replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, '$1 $2')
  .replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, '$1 $2').match(/[\p{L}\p{N}]+/gu) || [];
const upperFirst = text => text.charAt(0).toUpperCase() + text.slice(1);
export function convertCase(text, mode) {
  const parts = words(text).map(word => word.toLowerCase());
  const titled = parts.map(upperFirst);
  switch (mode) {
    case 'Uppercase': return text.toUpperCase();
    case 'Lowercase': return text.toLowerCase();
    case 'Title case': return text.toLowerCase().replace(/(^|[^\p{L}\p{N}’'])(\p{L})/gu, (_, prefix, char) => prefix + char.toUpperCase());
    case 'Sentence case': return text.toLowerCase().replace(/(^|[.!?]\s+)(\p{L})/gu, (_, prefix, char) => prefix + char.toUpperCase());
    case 'camelCase': return parts.slice(0, 1).concat(titled.slice(1)).join('');
    case 'PascalCase': return titled.join('');
    case 'snake_case': return parts.join('_');
    case 'kebab-case': return parts.join('-');
    case 'CONSTANT_CASE': return parts.join('_').toUpperCase();
    case 'dot.case': return parts.join('.');
    default: throw new Error('Choose a case.');
  }
}
const textTool = (description, run) => tool(description, [basicText()], ({ text }) => run(text));
function extractor(description, pattern, cleanup = value => value) {
  return tool(description, [basicText(), option(['Unique matches', 'All matches'], 'Duplicates')], ({ text, mode }) => {
    const matches = [...text.matchAll(pattern)].map(match => cleanup(match[0]));
    return (mode === 'Unique matches' ? [...new Set(matches)] : matches).join('\n') || 'No matches found.';
  });
}
const password = field('password', 'Password', 'password', { required: true });
export const text = {
  'bold-text-generator': textTool('Turn letters and numbers into Unicode bold characters.', value => stylize(value, 'Bold')),
  'bubble-text': textTool('Turn letters and numbers into circled Unicode characters.', value => stylize(value, 'Bubble')),
  'cursive-text-generator': textTool('Turn letters into Unicode script characters.', value => stylize(value, 'Cursive')),
  'fancy-text-generator': tool('Apply a Unicode lettering style to your text.', [basicText(), option(Object.keys(styles), 'Style')], ({ text, mode }) => stylize(text, mode)),
  'fancy-to-plain-text': textTool('Normalize styled Unicode letters and numbers to plain characters.', value => value.normalize('NFKC')),
  'case-converter': tool('Change text to upper, lower, title, sentence or code case.', [
    basicText(), option(['Uppercase','Lowercase','Title case','Sentence case','camelCase','PascalCase','snake_case','kebab-case','CONSTANT_CASE','dot.case']),
  ], ({ text, mode }) => convertCase(text, mode)),
  'encrypt-text': tool('Encrypt text with a password using AES-GCM.', [basicText(), password], async ({ text, password }) => toBase64(await encrypt(utf8.encode(text), password))),
  'decrypt-text': tool('Open a password-protected result from Encrypt Text.', [basicText('Encrypted Base64'), password], async ({ text, password }) => decoder.decode(await decrypt(fromBase64(text), password))),
  'duplicate-word-finder': textTool('Count repeated words and flag adjacent duplicates.', value => {
    const tokens = value.toLowerCase().match(/[\p{L}\p{N}]+(?:['’][\p{L}]+)*/gu) || [];
    const counts = new Map();
    const adjacent = new Set();
    tokens.forEach((word, index) => {
      counts.set(word, (counts.get(word) || 0) + 1);
      if (word === tokens[index - 1]) adjacent.add(word);
    });
    return [...counts].filter(([, count]) => count > 1).sort((a, b) => b[1] - a[1])
      .map(([word, count]) => word + ' × ' + count + (adjacent.has(word) ? ' (adjacent repeat)' : '')).join('\n') || 'No repeated words found.';
  }),
  'extract-emails': extractor('Find email addresses in pasted text.', /[A-Z0-9.!#$%&'*+/=?^_⁃{|}~-]+@[A-Z0-9]+(?:[.-][A-Z0-9]+)*\.[A-Z]{2,}/gi),
  'extract-hashtags': extractor('Find hashtags in captions and posts.', /(?<![\p{L}\p{N}_])#[\p{L}\p{N}_]+/gu),
  'extract-mentions': extractor('Find @mentions in text.', /(?<![\p{L}\p{N}._+-])@[\p{L}\p{N}_]+/gu),
  'extract-numbers': extractor('Find signed numbers, decimals and scientific notation.', /[+-]?(?:\d+(?:,\d{3})*(?:\.\d+)?|\.\d+)(?:e[+-]?\d+)?/gi),
  'extract-phone-numbers': extractor('Find phone-number candidates with at least seven digits.', /(?<!\d)(?:\+?\d|\(\d)(?:[ ().-]*\d){6,14}(?!\d)/g),
  'extract-urls': extractor('Find HTTP and HTTPS links in pasted text.', /https?:\/\/[^\s<>"']+/gi, value => value.replace(/[),.!?;:\]}]+$/, '')),
  'find-replace': tool('Find and replace literal text or an optional regular expression.', [
    basicText(), input('find', 'Find'), area('replacement', 'Replace with', '', false),
    option(['Literal', 'Literal, ignore case', 'Regular expression', 'Regular expression, ignore case']),
  ], ({ text, find, replacement, mode }) => {
    check(find.length, 'Enter something to find.');
    if (mode.startsWith('Regular')) return text.replace(new RegExp(find, mode.endsWith('ignore case') ? 'giu' : 'gu'), replacement);
    if (mode === 'Literal') return text.replaceAll(find, () => replacement);
    return text.replace(new RegExp(find.replace(/[.*+?^$(){}|[\]\\]/g, '\\$&'), 'giu'), () => replacement);
  }),
  'caption-formatter': tool('Tidy line endings and preserve blank lines in social captions.', [
    basicText('Caption'), area('tags', 'Optional hashtags', '', false), option(['Keep blank lines', 'Use invisible spacer on blank lines']),
  ], ({ text, tags, mode }) => {
    const lines = text.trim().split(/\r?\n/).map(line => line.trimEnd());
    return lines.map(line => line || (mode.startsWith('Use') ? '\u2800' : '')).join('\n') +
      (tags.trim() ? '\n\n' + hashtags(tags) : '');
  }),
  'hashtag-formatter': {
    ...tool('Turn phrases into unique hashtags. Separate phrases with commas or line breaks.', [
      { ...basicText('Words or phrases'), placeholder: 'Coffee shops, design systems, weekend plans' },
    ], ({ text }) => hashtags(text)),
    actionLabel: 'Format hashtags',
  },
};
function hashtags(value) {
  const unique = new Map();
  for (const phrase of value.split(/[,\r\n]+|\s+(?=#)/u)) {
    const tag = words(phrase).map(part => upperFirst(part.toLowerCase())).join('');
    if (tag && !unique.has(tag.toLowerCase())) unique.set(tag.toLowerCase(), '#' + tag);
  }
  return [...unique.values()].join(' ');
}
