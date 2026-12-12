const d = require('/tmp/rev1/dossier.json');
const lines = d.text.split('\n');
console.log('Total lines:', lines.length);
console.log('---');
let inSources = false;
for (let i = 0; i < lines.length; i++) {
  if (lines[i] === '## Sources') { inSources = true; console.log('Found ## Sources at line', i); }
  if (inSources) {
    console.log(i, lines[i]);
    if (i > 20 && lines[i].startsWith('```')) break;
  }
}
