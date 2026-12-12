const { readGameTree } = require('./main.ts'); // wont work, TS
// instead, inline the logic
const { lstatSync, readdirSync, readFileSync } = require('fs');
const { join } = require('path');

const gameDir = '/tmp/rev1/game';
const files = [];
const stack = [''];
while (stack.length > 0) {
  const rel = stack.pop();
  const dirPath = rel === '' ? gameDir : join(gameDir, rel);
  const entries = readdirSync(dirPath, { withFileTypes: true });
  for (const e of entries) {
    const path = rel === '' ? e.name : rel + '/' + e.name;
    if (e.isDirectory()) {
      stack.push(path);
    } else if (e.isFile()) {
      files.push({ path, bytes: lstatSync(join(gameDir, path)).size });
    }
  }
}
files.sort((a, b) => a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
console.log('Files in game/:', files.map(f => f.path).join(', '));
console.log('Count:', files.length);

// classify
const SOURCE_EXTENSIONS = ['html', 'js', 'mjs', 'css', 'glsl', 'vert', 'frag', 'wgsl', 'json'];
const SOURCE_NAME = new RegExp('\\.(?: ' + SOURCE_EXTENSIONS.join('|') + ')$', 'i');
function classifyGamePath(path) {
  const base = path.split('/').pop() || '';
  if (path.includes('/vendor/') || /\.min\.(?:js|mjs|css)$/i.test(base)) return 'vendored';
  return SOURCE_NAME.test(base) ? 'source' : 'asset';
}
const sources = files.filter(f => classifyGamePath(f.path) === 'source');
console.log('Source files:', sources.map(f => f.path).join(', '));
console.log('Source count:', sources.length);

// byPath
const byPath = new Map(sources.map(f => [f.path, f]));
console.log('byPath has index.html:', byPath.has('index.html'));
console.log('byPath has src/main.js:', byPath.has('src/main.js'));
