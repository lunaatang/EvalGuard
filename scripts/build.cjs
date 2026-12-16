// Rebuild a portable demo from checked-in code and explicitly synthetic inputs.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
const src = file => read('src/' + file);
const jsFiles = ['engine', 'ui', 'report', 'files', 'review', 'feedback', 'events'];
const samples = {demoData:'inspection', fixedData:'rechecked', specimen:'sample'};
const examples = Object.entries(samples).map(([name, basename]) => {
  const raw = read('examples/' + basename + '.jsonl');
  const records = raw.trim().split('\n').map(line => JSON.parse(line));
  if (!records.length || records.some(record => record.synthetic !== true)) {
    throw Error('Only explicitly marked fictional records can be bundled.');
  }
  return 'const ' + name + ' = () => ' + JSON.stringify(raw).replaceAll('<','\\u003c') + ';';
});
const script = [
  "(() => {\n'use strict';",
  'const icons = ' + JSON.stringify(JSON.parse(src('icons.json'))) + ';',
  ...examples,
  ...jsFiles.map(file => src(file + '.js')),
  '})();'
].join('\n');
new vm.Script(script);
if (/<\/script/i.test(script)) throw Error('Unexpected script terminator');
const result = src('shell.html')
  .replace('/*CSS*/', () => src('styles.css'))
  .replace('/*JS*/', () => script)
  .replace('<!--NOTICE-->', () => '<!--\n' + read('THIRD_PARTY_NOTICES.txt').replaceAll('--', '—') + '\n-->');
const dest = path.join(root, 'demo/index.html');
if (process.argv.includes('--check')) {
  if (!fs.existsSync(dest) || read('demo/index.html') !== result) throw Error('Rebuild demo/index.html');
  console.log('Demo matches source and fixtures.');
} else {
  fs.mkdirSync(path.dirname(dest), {recursive: true});
  fs.writeFileSync(dest, result);
  console.log('Built demo/index.html');
}

// The case study compares six known, synthetic examples. It never reads user files.
const matrix = ['inspection', 'rechecked'].map(name =>
  read('examples/' + name + '.jsonl').trim().split('\n').slice(0, 6).map(line => {
    const {uid, gold} = JSON.parse(line);
    return {uid, gold};
  }));
const casePage = src('case.html').replace('/*FIXTURES*/', () =>
  JSON.stringify(matrix).replaceAll('<', '\\u003c'));
if (process.argv.includes('--check')) {
  if (read('index.html') !== casePage) throw Error('Rebuild index.html');
  console.log('Case study matches source and fixtures.');
} else {
  fs.writeFileSync(path.join(root, 'index.html'), casePage);
}
