const d = require('/tmp/rev2/dossier.json');
const lines = d.text.split('\n');
console.log('Total lines:', lines.length);
let inSources = false;
let count = 0;
for (let i = 0; i < lines.length && count < 30; i++) {
  if (lines[i] === '## Sources') { inSources = true; console.log('Found ## Sources at', i); }
  if (inSources) {
    console.log(i, lines[i].substring(0, 100));
    count++;
  }
}
