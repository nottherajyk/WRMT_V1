import { tool, field, input, basicText, number as n, option, select, check, format } from './fields.js';
import { barcodes } from './barcodes.js';

const whole = (key, title, value, min, max) => n(key, title, value, min, max, 1);
const positive = (key, title, value) => n(key, title, value, 0.000001);
const zero = (key, title, value) => n(key, title, value, 0);
const date = (key, title) => field(key, title, 'date', { required: true });
const day = 86400000;
const parseDate = value => {
  const parsed = new Date(value + 'T00:00:00Z');
  check(Number.isFinite(+parsed), 'Enter a valid date.');
  return parsed;
};
const isoDate = value => value.toISOString().slice(0, 10);
const numeric = (description, fields, calculate, unit = '') => tool(description, fields, values => {
  const result = calculate(values);
  check(Number.isFinite(result), 'The result is outside the supported numeric range.');
  return format(result) + unit;
});

function unitTool(description, units, defaults) {
  const keys = Object.keys(units);
  const reorder = first => [first, ...keys.filter(unit => unit !== first)];
  return numeric(description, [n('value', 'Value', 1), select('from', 'From', reorder(defaults[0])), select('to', 'To', reorder(defaults[1]))],
    ({ value, from, to }) => value * units[from] / units[to]);
}
function gcd(a, b) {
  while (b) [a, b] = [b, a % b];
  return a < 0n ? -a : a;
}
function integer(value) {
  check(/^[+-]?\d{1,200}$/.test(value.trim()), 'Enter an integer with up to 200 digits.');
  return BigInt(value.trim());
}
function fraction(value) {
  const parts = value.trim().split('/');
  check(parts.length <= 2, 'Enter a whole number or a fraction such as 3/4.');
  const top = integer(parts[0]);
  const bottom = parts.length === 2 ? integer(parts[1]) : 1n;
  check(bottom !== 0n, 'The denominator must be nonzero.');
  return bottom < 0n ? [-top, -bottom] : [top, bottom];
}
function parts(seconds) {
  const count = Math.abs(Math.trunc(seconds));
  return [Math.floor(count / 3600), Math.floor(count / 60) % 60, count % 60];
}
function timeText(seconds) {
  return (seconds < 0 ? '−' : '') + parts(seconds).map(x => String(x).padStart(2, '0')).join(':');
}
function parseTime(time) {
  const match = /^(\d{1,9}):([0-5]\d)(?::([0-5]\d))?$/.exec(time.trim());
  check(match, 'Enter a duration in HH:MM or HH:MM:SS format.');
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3] || 0);
}

const ones = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const tens = 'zero ten twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const scales = ['', 'thousand', 'million', 'billion', 'trillion', 'quadrillion', 'quintillion'];
function smallWords(value) {
  const result = [];
  if (value >= 100) result.push(ones[Math.floor(value / 100)] + ' hundred');
  const tail = value % 100;
  if (tail) result.push(tail < 20 ? ones[tail] : tens[Math.floor(tail / 10)] + (tail % 10 ? '-' + ones[tail % 10] : ''));
  return result.join(' ');
}
function integerWords(value) {
  if (value === 0n) return 'zero';
  const result = [];
  for (let i = 0; value; i++, value /= 1000n) {
    const chunk = Number(value % 1000n);
    if (chunk) result.unshift([smallWords(chunk), scales[i]].filter(Boolean).join(' '));
  }
  return result.join(' ');
}
const distance = [zero('distance', 'Distance (km)', 100), positive('efficiency', 'Fuel economy (km/L)', 15), zero('price', 'Price per litre', 100)];
export const utilities = {
  ...barcodes,
  'add-days': tool('Add or subtract calendar days from a date.', [date('start', 'Start date'), whole('days', 'Days (negative to subtract)', 7, -1000000, 1000000)],
    ({ start, days }) => isoDate(new Date(+parseDate(start) + days * day))),
  'age-calculator': tool('Calculate elapsed calendar years, months and days.', [date('birth', 'Date of birth'), field('end', 'As of (defaults to today)', 'date')], ({ birth, end }) => {
    const now = new Date();
    const last = parseDate(end || [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((value, i) => String(value).padStart(i ? 2 : 4, '0')).join('-'));
    const first = parseDate(birth);
    check(last >= first, 'Choose an end date on or after the birth date.');
    function anniversary(months) {
      const year = first.getUTCFullYear(), month = first.getUTCMonth() + months;
      const shifted = new Date(first);
      shifted.setUTCFullYear(year, month, 1);
      const monthEnd = new Date(shifted);
      monthEnd.setUTCMonth(monthEnd.getUTCMonth() + 1, 0);
      shifted.setUTCDate(Math.min(first.getUTCDate(), monthEnd.getUTCDate()));
      return shifted;
    }
    let months = (last.getUTCFullYear() - first.getUTCFullYear()) * 12 + last.getUTCMonth() - first.getUTCMonth();
    if (anniversary(months) > last) months--;
    return Math.floor(months / 12) + ' years, ' + months % 12 + ' months, ' + ((last - anniversary(months)) / day) + ' days';
  }),
  'amount-in-words': tool('Render a currency amount as words.', [input('amount', 'Amount', '1250.50'), option(['USD','EUR','GBP','INR'], 'Currency')], ({ amount, mode }) => {
    const match = /^(-)?(\d{1,21})(?:\.(\d{1,2}))?$/.exec(amount.trim());
    check(match, 'Enter an amount with up to 21 whole digits and two decimal places.');
    const [, minus, major, decimals = ''] = match;
    const [unit, subunit, plural] = { USD: ['dollar','cent','cents'], EUR:['euro','cent','cents'], GBP:['pound','penny','pence'], INR:['rupee','paisa','paise'] }[mode];
    const minor = BigInt(decimals.padEnd(2, '0'));
    return (minus ? 'minus ' : '') + integerWords(BigInt(major)) + ' ' + unit + (BigInt(major) === 1n ? '' : 's') +
      ' and ' + integerWords(minor) + ' ' + (minor === 1n ? subunit : plural);
  }),
  'area-converter': unitTool('Convert between metric, imperial and land-area units.', { 'm²':1, 'km²':1e6, 'cm²':1e-4, 'mm²':1e-6, 'ft²':.09290304, 'yd²':.83612736, 'in²':.00064516, 'mi²':2589988.110336, Acres:4046.8564224, Hectares:10000 }, ['m²','ft²']),
  'bytes-converter': unitTool('Convert decimal and binary storage units.', { B:1, kB:1000, MB:1e6, GB:1e9, TB:1e12, PB:1e15, KiB:1024, MiB:1024**2, GiB:1024**3, TiB:1024**4, PiB:1024**5 }, ['MB','MiB']),
  'average-calculator': tool('Find the mean, median, mode, minimum and maximum.', [basicText('Numbers separated by spaces or commas')], ({ text }) => {
    const values = text.trim().split(/[\s,;]+/).filter(Boolean).map(Number).sort((a, b) => a - b);
    check(values.length && values.every(Number.isFinite), 'Enter a list of finite numbers.');
    const sum = values.reduce((a, b) => a + b, 0);
    check(Number.isFinite(sum), 'The sum exceeds the numeric range.');
    const counts = new Map();
    let maxCount = 0;
    for (const value of values) {
      const count = (counts.get(value) || 0) + 1;
      counts.set(value, count);
      maxCount = Math.max(count, maxCount);
    }
    const half = Math.floor(values.length / 2);
    const median = values.length % 2 ? values[half] : (values[half - 1] / 2 + values[half] / 2);
    const modes = maxCount === 1 ? 'none' : [...counts].filter(([, count]) => count === maxCount).map(([value]) => format(value)).join(', ');
    return ['Count '+values.length, 'Sum '+format(sum), 'Mean '+format(sum / values.length), 'Median '+format(median), 'Mode '+modes,
      'Minimum '+format(values[0]), 'Maximum '+format(values.at(-1))].join('\n');
  }),
  'bmi-calculator': tool('Calculate adult BMI from your height and weight.', [positive('weight','Weight (kg)',70), positive('height','Height (cm)',170)], ({ weight,height }) => {
    const bmi = weight / (height / 100) ** 2;
    return 'BMI ' + format(bmi) + ' kg/m²';
  }),
  'cagr-calculator': numeric('Calculate compound annual growth from starting and ending values.', [positive('start','Initial value',1000), zero('end','Final value',1800), positive('years','Years',5)], ({start,end,years}) => 100 * ((end/start)**(1/years)-1), '%'),
  'calorie-calculator': tool('Estimate adult daily energy expenditure with the Mifflin–St Jeor equation.', [
    option(['Female','Male'], 'Equation'), whole('age','Age (years)',30,18,120), positive('weight','Weight (kg)',70), positive('height','Height (cm)',170),
    select('activity','Activity',['Sedentary','Light','Moderate','Very active','Extremely active']),
  ], ({ mode,age,weight,height,activity }) => {
    const bmr = 10*weight + 6.25*height - 5*age + (mode === 'Male' ? 5 : -161);
    check(bmr > 0, 'Enter realistic height and weight values.');
    const multiplier = { Sedentary:1.2, Light:1.375, Moderate:1.55, 'Very active':1.725, 'Extremely active':1.9 }[activity];
    return 'Resting estimate: ' + Math.round(bmr) + ' kcal/day\nMaintenance estimate: ' + Math.round(bmr * multiplier) + ' kcal/day';
  }),
  'compound-interest': tool('Project growth with periodic contributions and selectable compounding.', [zero('principal','Principal',1000),n('rate','Annual rate (%)',5,-99,1000),
    whole('years','Years',10,1,100),zero('deposit','Monthly contribution',100),select('frequency','Compounds per year',['12','1','4','365'])], ({principal,rate,years,deposit,frequency}) => {
      const annualFactor = (1 + rate / 100 / Number(frequency)) ** Number(frequency);
      const monthlyFactor = annualFactor ** (1/12);
      let balance = principal;
      const rows = [];
      for (let year=1;year<=years;year++) {
        for (let month=0;month<12;month++) balance = balance * monthlyFactor + deposit;
        rows.push('Year ' + year + '   ' + format(balance));
      }
      check(Number.isFinite(balance), 'The projected balance is too large.');
      return 'Final balance: ' + format(balance) + '\nTotal contributed: ' + format(principal+deposit*years*12) + '\n\n' + rows.join('\n');
    }),
  'countdown-timer': tool('Start an on-screen countdown.', [whole('hours','Hours',0,0,999),whole('minutes','Minutes',1,0,59),whole('seconds','Seconds',0,0,59)], ({hours,minutes,seconds}) => {
    const total = hours*3600 + minutes*60 + seconds;
    check(total > 0, 'Set a duration greater than zero.');
    const node = document.createElement('p');
    node.setAttribute('role','timer');
    node.style.fontSize = '2rem';
    const end = Date.now() + total * 1000;
    const update = () => {
      const remaining = Math.max(0, Math.ceil((end-Date.now())/1000));
      node.textContent = remaining ? timeText(remaining) : 'Time is up!';
      if (!remaining) clearInterval(interval);
    };
    const interval = setInterval(update, 200);
    update();
    return { node, text:'Duration: ' + timeText(total), dispose: () => clearInterval(interval) };
  }),
  'date-difference': tool('Find the number of days and weeks between dates.', [date('start','Start date'),date('end','End date'),option(['Exclude end date','Include both dates'])], ({start,end,mode}) => {
    const days = Math.abs(parseDate(end)-parseDate(start))/day + Number(mode === 'Include both dates');
    return days + ' days\n' + Math.floor(days/7) + ' weeks and ' + days%7 + ' days';
  }),
  'dice-roller': tool('Roll standard or custom dice and add a modifier.', [whole('count','Dice',2,1,100),whole('sides','Sides per die',6,2,1000000),whole('modifier','Modifier',0,-1000000,1000000)], ({count,sides,modifier}) => {
    const limit = 2**32 - (2**32 % sides);
    const sample = new Uint32Array(1);
    const rolls = Array.from({length:count}, () => {
      do { crypto.getRandomValues(sample); } while (sample[0] >= limit);
      return sample[0] % sides + 1;
    });
    return 'Rolls: ' + rolls.join(', ') + '\nTotal with modifier: ' + (rolls.reduce((a,b)=>a+b,modifier));
  }),
  'discount-calculator': tool('Calculate a sale price and savings, with optional tax.', [zero('price','Original price',100),n('discount','Discount (%)',20,0,100),zero('tax','Sales tax (%)',0)], ({price,discount,tax}) => {
    const savings = price * discount/100;
    return 'Savings: ' + format(savings) + '\nPrice before tax: ' + format(price-savings) + '\nFinal price: ' + format((price-savings)*(1+tax/100));
  }),
  'duration-calculator': tool('Add or subtract two durations.', [input('a','First duration','01:30:00'),input('b','Second duration','00:35:00'),option(['Add','Subtract'])],
    ({a,b,mode}) => timeText(parseTime(a) + parseTime(b)*(mode==='Add'?1:-1))),
  'electricity-cost-calculator': tool('Estimate electricity consumption and running cost.', [zero('watts','Power (W)',1000),n('hours','Hours per day',2,0,24),whole('days','Days',30,1,366),zero('rate','Price per kWh',.15)],
    ({watts,hours,days,rate}) => 'Energy: ' + format(watts*hours*days/1000) + ' kWh\nCost: ' + format(watts*hours*days*rate/1000)),
  'emi-calculator': tool('Estimate loan instalments and total interest.', [positive('amount','Principal',100000),n('rate','Annual interest (%)',8,0,1000),whole('months','Term (months)',60,1,1200)],
    ({amount,rate,months}) => {
      const monthlyRate = rate/1200;
      const payment = monthlyRate ? amount * monthlyRate / -Math.expm1(-months * Math.log1p(monthlyRate)) : amount/months;
      return 'Monthly payment: ' + format(payment) + '\nTotal payment: ' + format(payment*months) + '\nTotal interest: ' + format(payment*months-amount);
    }),
  'exponent-calculator': numeric('Raise a base to a power.', [n('base','Base',2),n('exponent','Exponent',8)], ({base,exponent}) => base**exponent),
  'factorial-calculator': tool('Calculate the exact factorial of a whole number.', [whole('value','n',10,0,1000)], ({value}) => {
    let total=1n;
    for (let i=2n;i<=BigInt(value);i++) total*=i;
    return total.toString();
  }),
  'fraction-calculator': tool('Add, subtract, multiply or divide exact fractions.', [input('a','First fraction','1/2'),input('b','Second fraction','3/4'),option(['Add','Subtract','Multiply','Divide'])], ({a,b,mode}) => {
    const [x,y]=fraction(a), [p,q]=fraction(b);
    const pairs={ Add:[x*q+p*y,y*q], Subtract:[x*q-p*y,y*q], Multiply:[x*p,y*q], Divide:[x*q,y*p] };
    let [top,bottom]=pairs[mode];
    check(bottom !== 0n, 'Cannot divide by zero.');
    if (bottom < 0n) [top,bottom]=[-top,-bottom];
    const divisor=gcd(top,bottom);
    return (top/divisor) + '/' + (bottom/divisor);
  }),
  'freelance-rate-calculator': numeric('Estimate an hourly rate from your annual target and billable hours.', [zero('income','Annual income target',60000),zero('expenses','Annual expenses',10000),positive('hours','Billable hours per year',1200)],
    ({income,expenses,hours}) => (income+expenses)/hours, ' per hour'),
  'fuel-cost-calculator': tool('Estimate the fuel and cost of a trip.', distance, ({distance,efficiency,price}) => 'Fuel: ' + format(distance/efficiency) + ' L\nCost: ' + format(distance/efficiency*price)),
  'gcd-lcm': tool('Find the greatest common divisor and least common multiple.', [input('a','First integer','12'),input('b','Second integer','18')], ({a,b}) => {
    const x=integer(a),y=integer(b), divisor=gcd(x,y);
    const product=divisor ? x/divisor*y : 0n;
    return 'GCD: ' + divisor + '\nLCM: ' + (product < 0 ? -product : product);
  }),
};
