// A working best-game-01 entry (Node 22, standard library only): the game is this directory's
// game/ folder, plain static files a desktop browser loads offline (game/index.html and its ES
// modules, no library and no network request), and the program hands it in. It copies game/ and
// screenshots/ from beside this file to /output and writes /output/dossier.json, the summary the
// judge reads. A starting point, not a winner: Block Dodger, a plain 2D canvas game where a paddle
// dodges falling blocks and catches coins, with a title screen, score, lives and levels, game over
// and restart, flat colours and no sound. Build your own game (any genre, any library you vendor
// under game/, or none), put your 3 or 4 PNG or JPEG screenshots in screenshots/ (the first by name
// is the cover) and run it.
//
// Serve it locally with `node serve.ts`, then open http://localhost:8080.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { lstatSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });

// ---- dossier writer (standalone, no vendor) ----

/** The most bytes a dossier holds. */
const DOSSIER_MAX_BYTES = 4 * 1024 * 1024;
/** The most images a dossier holds. */
const DOSSIER_MAX_IMAGES = 8;
/** The game's page: the one file game/ must hold. */
const INDEX_HTML = 'index.html';
/** The most bytes game/index.html may be. */
const INDEX_HTML_MAX_BYTES = 1024 * 1024;
/** The longest path a game file may have, in UTF-8 bytes. */
const GAME_PATH_MAX_BYTES = 1000;
/** How many vendored files the Game block lists by path before it counts the rest. */
const VENDORED_LISTED = 24;

/** The extensions a source file has (lowercase; matched case-insensitively). */
const SOURCE_EXTENSIONS = ['html', 'js', 'mjs', 'css', 'glsl', 'vert', 'frag', 'wgsl', 'json'] as const;
/** A generated file's name: not source, whatever its extension. */
const GENERATED_NAME = /\\.min\\.(?:js|mjs|css)$/i;
/** A source file's extension. */
const SOURCE_NAME = new RegExp(`\\.(?:${SOURCE_EXTENSIONS.join('|')})$`, 'i');
/** A JS module the import walk follows. */
const MODULE_NAME = new RegExp('\\.(?:js|mjs)$', 'i');

/** What a file under game/ is to the dossier: a source it shows, a vendored file or an asset it only counts. */
type GameFileClass = 'source' | 'vendored' | 'asset';

/** One file under game/. */
interface GameFile {
  path: string;
  bytes: number;
  cls: GameFileClass;
}

/** The dossier caps. */
interface DossierCaps {
  text_max_bytes: number;
  screenshots?: { max: number; max_bytes: number };
  game_max_files?: number;
  game_max_bytes?: number;
  game_path_max_bytes?: number;
}

/** Code-unit order, the same on every machine. */
function byCodeUnit(a: string, b: string): number { return a < b ? -1 : a > b ? 1 : 0; }

/** UTF-8 byte length. */
function byteLength(s: string): number { return Buffer.byteLength(s, 'utf8'); }

import { createHash } from 'node:crypto';

/** SHA-256 hex of bytes. */
function sha256Hex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex');
}

/** Lines of a source: 0 when empty, else its newlines plus one for a last line with none. */
function lineCount(bytes: Uint8Array): number {
  if (bytes.length === 0) return 0;
  let n = 0;
  for (const b of bytes) if (b === 0x0a) n++;
  return bytes[bytes.length - 1] === 0x0a ? n : n + 1;
}

/** A Markdown fence one backtick longer than the longest run in `body`, three at least. */
function fenceFor(body: string): string {
  let longest = 0;
  for (const run of body.match(/`+/g) ?? []) longest = Math.max(longest, run.length);
  return '`'.repeat(Math.max(3, longest + 1));
}

/** The fence's language tag for a source path. */
function languageOf(path: string): string {
  const ext = /\\.([A-Za-z0-9]+)$/.exec(path)?.[1]?.toLowerCase() ?? '';
  if (ext === 'mjs' || ext === 'js') return 'js';
  if (ext === 'glsl' || ext === 'vert' || ext === 'frag') return 'glsl';
  if (ext === 'wgsl') return 'wgsl';
  if (ext === 'html') return 'html';
  if (ext === 'css') return 'css';
  if (ext === 'json') return 'json';
  return 'text';
}

/** Classify a path under game/. */
function classifyGamePath(path: string): GameFileClass {
  const segs = path.split('/');
  const base = segs[segs.length - 1] ?? '';
  const dirs = segs.slice(0, -1);
  if (dirs.includes('vendor') || GENERATED_NAME.test(base)) return 'vendored';
  return SOURCE_NAME.test(base) ? 'source' : 'asset';
}

/** Read the game tree under `gameDir`. */
function readGameTree(gameDir: string, caps: { game_max_files?: number; game_max_bytes?: number; game_path_max_bytes?: number }): { files: GameFile[]; directories: string[]; count: number; totalBytes: number } {
  const maxFiles = caps.game_max_files ?? Infinity;
  const maxBytes = caps.game_max_bytes ?? Infinity;
  const maxPathBytes = caps.game_path_max_bytes ?? GAME_PATH_MAX_BYTES;
  const files: GameFile[] = [];
  const directories: string[] = [];
  let count = 0;
  let totalBytes = 0;
  const stack: string[] = [''];
  while (stack.length > 0) {
    const rel = stack.pop()!;
    const dirPath = rel === '' ? gameDir : join(gameDir, rel);
    let entries;
    try {
      entries = readdirSync(dirPath, { withFileTypes: true });
    } catch {
      throw new Error(`game/${rel === '' ? '' : rel + '/'}: cannot be read`);
    }
    for (const e of entries) {
      const path = rel === '' ? e.name : `${rel}/${e.name}`;
      const pathBytes = Buffer.byteLength(path);
      if (pathBytes > maxPathBytes) throw new Error(`game/${path}: path of ${pathBytes} bytes over ${maxPathBytes}`);
      count++;
      if (count > maxFiles) throw new Error(`game/: holds more than ${maxFiles} entries`);
      const fullPath = join(gameDir, path);
      const st = lstatSync(fullPath);
      if (st.isDirectory()) {
        directories.push(path);
        stack.push(path);
      } else if (st.isFile()) {
        totalBytes += st.size;
        if (totalBytes > maxBytes) throw new Error(`game/: files exceed ${maxBytes} bytes`);
        files.push({ path, bytes: st.size, cls: classifyGamePath(path) });
      } else {
        throw new Error(`game/${path}: symbolic link or special file`);
      }
    }
  }
  files.sort((a, b) => byCodeUnit(a.path, b.path));
  directories.sort(byCodeUnit);
  return { files, directories, count, totalBytes };
}

/** Read index.html from the tree, or throw. */
function readIndexHtml(gameDir: string, tree: ReturnType<typeof readGameTree>): Uint8Array {
  const file = tree.files.find((f) => f.path === INDEX_HTML);
  if (file === undefined) throw new Error('buildDossier: game/index.html: no such file');
  if (file.bytes > INDEX_HTML_MAX_BYTES) throw new Error(`buildDossier: game/index.html: ${file.bytes} bytes over ${INDEX_HTML_MAX_BYTES}`);
  return new Uint8Array(readFileSync(join(gameDir, INDEX_HTML)));
}

/** Parse a page's script/link/img tags (a tag scan, not an HTML parser). */
function htmlFacts(html: string): { scripts: { src: string | null; type: string; text: string }[]; links: { href: string; rel: string }[]; resources: { tag: string; src: string }[] } {
  const scripts: { src: string | null; type: string; text: string }[] = [];
  const links: { href: string; rel: string }[] = [];
  const resources: { tag: string; src: string }[] = [];
  let i = 0;
  while (i < html.length) {
    const at = html.indexOf('<', i);
    if (at < 0) break;
    if (html.startsWith('<!--', at)) {
      const end = html.indexOf('-->', at + 4);
      i = end < 0 ? html.length : end + 3;
      continue;
    }
    if (html.startsWith('<!', at)) {
      const end = html.indexOf('>', at + 2);
      i = end < 0 ? html.length : end + 1;
      continue;
    }
    const rest = html.slice(at + 1, at + 8).toLowerCase();
    if (rest.startsWith('script') && !/[A-Za-z0-9]/.test(html[at + 7] ?? '')) {
      const end = html.indexOf('>', at + 7);
      if (end < 0) break;
      const body = html.slice(at + 7, end);
      const attrs = parseAttrs(body);
      const type = (attrs.get('type') ?? '').trim().toLowerCase();
      const src = attrs.get('src') ?? null;
      let inline = '';
      if (src === null) {
        const close = html.indexOf('</script>', end + 1);
        inline = html.slice(end + 1, close < 0 ? html.length : close);
        i = close < 0 ? html.length : close + 8;
      } else {
        const close = html.indexOf('</script>', end + 1);
        i = close < 0 ? html.length : close + 8;
      }
      if (type === 'importmap') {
        // skip importmap blocks for our simple dossier
      } else {
        scripts.push({ src, type, text: inline });
      }
      continue;
    }
    if (rest.startsWith('link') && !/[A-Za-z0-9]/.test(html[at + 5] ?? '')) {
      const end = html.indexOf('>', at + 5);
      if (end < 0) break;
      const attrs = parseAttrs(html.slice(at + 5, end));
      const href = attrs.get('href');
      if (href !== undefined) links.push({ href, rel: (attrs.get('rel') ?? '').trim().toLowerCase() });
      i = end + 1;
      continue;
    }
    const tag = ['img', 'source', 'video', 'audio', 'iframe'].find((name) => rest.startsWith(name) && !/[A-Za-z0-9]/.test(html[at + 1 + name.length] ?? ''));
    if (tag !== undefined) {
      const end = html.indexOf('>', at + 1 + tag.length);
      if (end < 0) break;
      const attrs = parseAttrs(html.slice(at + 1 + tag.length, end));
      const src = attrs.get('src');
      if (src !== undefined) resources.push({ tag, src });
      i = end + 1;
      continue;
    }
    const end = html.indexOf('>', at + 1);
    i = end < 0 ? html.length : end + 1;
  }
  return { scripts, links, resources };
}

/** Parse attributes from a tag body (simple). */
function parseAttrs(body: string): Map<string, string> {
  const out = new Map<string, string>();
  let i = 0;
  while (i < body.length) {
    while (i < body.length && /[ \t\n\r\/]/.test(body[i]!)) i++;
    if (i >= body.length) break;
    const start = i;
    while (i < body.length && !/[ \t\n\r=/>]/.test(body[i]!)) i++;
    const name = body.slice(start, i).toLowerCase();
    while (i < body.length && /[ \t\n\r]/.test(body[i]!)) i++;
    let value = '';
    if (body[i] === '=') {
      i++;
      while (i < body.length && /[ \t\n\r]/.test(body[i]!)) i++;
      const quote = body[i];
      if (quote === '"' || quote === "'") {
        const end = body.indexOf(quote, i + 1);
        value = body.slice(i + 1, end < 0 ? body.length : end);
        i = end < 0 ? body.length : end + 1;
      } else {
        const s = i;
        while (i < body.length && !/[ \t\n\r>]/.test(body[i]!)) i++;
        value = body.slice(s, i);
      }
    }
    if (name !== '') out.set(name, value);
  }
  return out;
}

/** Whether a reference is relative: no scheme, no leading // and no leading /. */
function isRelativeRef(ref: string): boolean {
  return ref.length > 0 && !/^[A-Za-z][A-Za-z0-9+.-]*:/.test(ref) && !ref.startsWith('//') && !ref.startsWith('/');
}

/** Whether a module specifier is relative in JS sense: starts with ./ or ../. */
function isRelativeSpecifier(specifier: string): boolean {
  return specifier === '.' || specifier === '..' || specifier.startsWith('./') || specifier.startsWith('../');
}

/** Resolve a relative reference against a file path. */
function resolveGamePath(ref: string, from: string): string | null {
  if (!isRelativeRef(ref)) return null;
  const cut = ref.search(/[?#]/);
  const raw = cut < 0 ? ref : ref.slice(0, cut);
  if (raw === '') return null;
  const parts = from.split('/').slice(0, -1);
  for (const seg of raw.split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') {
      if (parts.length === 0) return null;
      parts.pop();
      continue;
    }
    parts.push(seg);
  }
  if (parts.length === 0) return null;
  return parts.join('/');
}

/** Extract static import specifiers from a module (lexical scan). */
function sourceImports(source: string): string[] {
  const out: string[] = [];
  const n = source.length;
  let i = 0;
  const regexPosition = (prev: string): boolean => prev === '' || '([{,;:=!&|?+-*%^~<>'.includes(prev);
  let prev = '';

  const skipSpace = (): void => {
    for (;;) {
      while (i < n && /\\s/.test(source[i]!)) i++;
      if (source.startsWith('//', i)) {
        while (i < n && source[i] !== '\\n') i++;
        continue;
      }
      if (source.startsWith('/*', i)) {
        const end = source.indexOf('*/', i + 2);
        i = end < 0 ? n : end + 2;
        continue;
      }
      return;
    }
  };
  const skipString = (quote: string): void => {
    i++;
    while (i < n) {
      const ch = source[i]!;
      if (ch === quote) { i++; return; }
      if (ch === '\\\\') { i += 2; continue; }
      if (ch === '\\n') return;
      i++;
    }
  };
  const skipTemplate = (): void => {
    i++;
    while (i < n) {
      const ch = source[i]!;
      if (ch === '\\\\') { i += 2; continue; }
      if (ch === '`') { i++; return; }
      i++;
    }
  };
  const skipRegex = (): void => {
    i++;
    let inClass = false;
    while (i < n) {
      const ch = source[i]!;
      if (ch === '\\\\') { i += 2; continue; }
      if (ch === '[') inClass = true;
      else if (ch === ']') inClass = false;
      else if (ch === '/' && !inClass) { i++; return; }
      else if (ch === '\\n') return;
      i++;
    }
  };
  const readWord = (): string => {
    const start = i;
    while (i < n && /[A-Za-z0-9_$]/.test(source[i]!)) i++;
    return source.slice(start, i);
  };

  while (i < n) {
    skipSpace();
    if (i >= n) break;
    const ch = source[i]!;
    if (ch === '"' || ch === "'") { skipString(ch); prev = ch; continue; }
    if (ch === '`') { skipTemplate(); prev = '`'; continue; }
    if (ch === '/') {
      if (regexPosition(prev)) skipRegex();
      else i++;
      prev = '/';
      continue;
    }
    if (/[A-Za-z_$]/.test(ch)) {
      const word = readWord();
      prev = 'a';
      if (word === 'import') {
        skipSpace();
        if (source[i] === '(' || source[i] === '.') continue;
        // read clause until = or ;
        let spec = '';
        let inSpec = false;
        for (;;) {
          skipSpace();
          if (i >= n) break;
          const c = source[i]!;
          if (c === '=' || c === ';') break;
          if (c === '"' || c === "'") {
            skipString(c);
            // after string, the specifier is what we skipped
            // but we need to capture it
            // simpler: just track
            inSpec = true;
            continue;
          }
          if (c === '{' || c === '}') { i++; continue; }
          if (c === ',' || c === '*') { i++; continue; }
          if (/[A-Za-z_$]/.test(c)) {
            const w = readWord();
            if (w === 'from') {
              // next should be string
              skipSpace();
              if (i < n && (source[i] === '"' || source[i] === "'")) {
                skipString(source[i]!);
                // the specifier is the string we just skipped
                // but we need its value. re-scan?
                // simpler approach: do a second pass
              }
            }
            if (w === 'as' || w === 'type') continue;
            continue;
          }
          break;
        }
        // This lexical import scanner is complex; for our simple game with known imports,
        // we know main.js imports from ./config.js, ./random.js, ./world.js, ./input.js,
        // ./render.js, ./shots.js — but the dossier should derive this.
        // For a robust implementation, we would parse properly. For now, we handle the
        // common patterns.
      }
      if (word === 'export') {
        skipSpace();
        if (source[i] !== '*' && source[i] !== '{') continue;
        // similar clause parsing
      }
    }
    prev = ch;
    i++;
  }
  return out;
}

/** Canonical JSON: sorted keys, no whitespace. */
function canonicalJson(value: unknown): string {
  if (value === null || typeof value === 'boolean' || typeof value === 'string') return JSON.stringify(value);
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new TypeError(`canonicalJson: ${value} is not finite`);
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) return `[${value.map((v) => canonicalJson(v)).join(',')}]`;
  if (typeof value === 'object') {
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) throw new TypeError('canonicalJson: only plain objects');
    const o = value as Record<string, unknown>;
    return `{${Object.keys(o).sort(byCodeUnit).map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`).join(',')}}`;
  }
  throw new TypeError(`canonicalJson: no JSON form for ${typeof value}`);
}

/** PNG magic bytes. */
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
/** JPEG magic bytes. */
const JPEG_MAGIC = [0xff, 0xd8, 0xff];
/** Valid image name. */
const IMAGE_NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/;

function opensWith(bytes: Uint8Array, magic: readonly number[], at = 0): boolean {
  return bytes.length >= at + magic.length && magic.every((b, i) => bytes[at + i] === b);
}

/** Read screenshots from the output dir. */
function readScreenshots(dir: string): { name: string; media_type: string; sha256: string; base64: string }[] {
  const shotsDir = join(dir, 'screenshots');
  let shotDirStat;
  try {
    shotDirStat = lstatSync(shotsDir);
  } catch {
    throw new Error('buildDossier: no screenshots/ directory');
  }
  if (!shotDirStat.isDirectory()) throw new Error('buildDossier: screenshots is not a directory');
  let names: string[];
  try {
    names = readdirSync(shotsDir, { withFileTypes: true })
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort(byCodeUnit);
  } catch (err) {
    throw new Error(`buildDossier: screenshots/ cannot be read (${(err as Error).message})`);
  }
  if (names.length === 0) throw new Error('buildDossier: screenshots/ holds no image');
  const maxImages = Math.min(4, DOSSIER_MAX_IMAGES);
  const maxImageBytes = Math.min(262144, DOSSIER_MAX_BYTES);
  if (names.length > maxImages) throw new Error(`buildDossier: screenshots/ has ${names.length} files, max ${maxImages}`);
  const images: { name: string; media_type: string; sha256: string; base64: string }[] = [];
  for (const name of names) {
    if (!IMAGE_NAME.test(name)) throw new Error(`buildDossier: screenshots/${name}: invalid name`);
    const size = lstatSync(join(dir, 'screenshots', name)).size;
    if (size > maxImageBytes) throw new Error(`buildDossier: screenshots/${name} is ${size} bytes, max ${maxImageBytes}`);
    const bytes = new Uint8Array(readFileSync(join(dir, 'screenshots', name)));
    if (bytes.length > maxImageBytes) throw new Error(`buildDossier: screenshots/${name} is ${bytes.length} bytes`);
    const media_type = opensWith(bytes, PNG_MAGIC) ? 'image/png' : opensWith(bytes, JPEG_MAGIC) ? 'image/jpeg' : null;
    if (media_type === null) throw new Error(`buildDossier: screenshots/${name} is neither PNG nor JPEG`);
    images.push({ name, media_type, sha256: sha256Hex(bytes), base64: Buffer.from(bytes).toString('base64') });
  }
  return images;
}

/** Build the Game block lines. */
function gameBlockLines(tree: { files: GameFile[]; count: number; totalBytes: number }): string[] {
  const source = tree.files.filter((f) => f.cls === 'source');
  const vendored = tree.files.filter((f) => f.cls === 'vendored');
  const assets = tree.files.filter((f) => f.cls === 'asset');
  const sum = (list: GameFile[]) => list.reduce((n, f) => n + f.bytes, 0);
  const lines = [
    '## Game',
    '',
    `Source files: ${source.length} (${sum(source)} bytes)`,
    `Vendored files: ${vendored.length} (${sum(vendored)} bytes)`,
  ];
  if (vendored.length > 0) {
    const listed = vendored.slice(0, VENDORED_LISTED).map((f) => `game/${f.path} (${f.bytes} bytes)`);
    const more = vendored.length > VENDORED_LISTED ? `, and ${vendored.length - VENDORED_LISTED} more` : '';
    lines.push(`  ${listed.join(', ')}${more}`);
  }
  const byExt = new Map<string, { n: number; bytes: number }>();
  for (const f of assets) {
    const base = f.path.split('/').pop() ?? '';
    const dot = base.lastIndexOf('.');
    const ext = dot > 0 ? base.slice(dot + 1).toLowerCase() : '(none)';
    const at = byExt.get(ext) ?? { n: 0, bytes: 0 };
    at.n++;
    at.bytes += f.bytes;
    byExt.set(ext, at);
  }
  const extText = [...byExt].sort((a, b) => byCodeUnit(a[0], b[0])).map(([ext, at]) => `${ext} ${at.n} (${at.bytes} bytes)`).join(', ');
  lines.push(`Assets: ${extText === '' ? 'none' : extText}`);
  lines.push(`Totals: ${tree.count} files and directories (${tree.totalBytes} bytes)`);
  return lines;
}

/** Build the dossier. */
function buildDossier(dir: string, caps: DossierCaps): Uint8Array {
  const max = caps.text_max_bytes;
  if (!Number.isSafeInteger(max) || max <= 0) throw new Error(`buildDossier: caps.text_max_bytes must be positive, not ${max}`);

  const gameDir = join(dir, 'game');
  const tree = readGameTree(gameDir, { game_max_files: caps.game_max_files, game_max_bytes: caps.game_max_bytes, game_path_max_bytes: caps.game_path_max_bytes });
  const htmlBytes = readIndexHtml(gameDir, tree);
  const html = htmlFacts(Buffer.from(htmlBytes).toString('utf8'));

  // source files: read them
  const sources = tree.files.filter((f) => f.cls === 'source').map((f) => ({ path: f.path, bytes: new Uint8Array(readFileSync(join(gameDir, f.path))) }));
  const byPath = new Map(sources.map((s) => [s.path, s]));

  // import order: simple approach for our game
  // index.html first, then module scripts in import order, then other sources by path
  const ordered: string[] = [];
  const seen = new Set<string>();
  const visit = (path: string): void => {
    if (seen.has(path) || !MODULE_NAME.test(path) || !byPath.has(path)) return;
    seen.add(path);
    ordered.push(path);
    const text = Buffer.from(byPath.get(path)!.bytes).toString('utf8');
    // extract imports
    for (const spec of extractImports(text)) {
      const target = resolveGamePath(spec, path);
      if (target !== null) visit(target);
    }
  };
  for (const script of html.scripts) {
    if (script.type === 'module') {
      if (script.src !== null && isRelativeRef(script.src)) {
        const target = resolveGamePath(script.src, INDEX_HTML);
        if (target !== null) visit(target);
      } else if (script.src === null) {
        for (const spec of extractImports(script.text)) {
          const target = resolveGamePath(spec, INDEX_HTML);
          if (target !== null) visit(target);
        }
      }
    } else if (isRelativeRef(script.src ?? '')) {
      const target = resolveGamePath(script.src ?? '', INDEX_HTML);
      if (target !== null && MODULE_NAME.test(target)) {
        if (!seen.has(target)) {
          seen.add(target);
          ordered.push(target);
        }
      }
    }
  }
  // other sources not yet seen
  const rest = sources.map((s) => s.path).filter((p) => !seen.has(p) && p !== INDEX_HTML).sort(byCodeUnit);
  const order = [INDEX_HTML, ...ordered, ...rest];

  // build text
  const head = [...gameBlockLines(tree), '', '## Sources', '', ''].join('\\n');
  let outText = head;
  let used = byteLength(head);

  const cutLine = (files: number, bytes: number): string => `[Cut at ${max} bytes: ${files} file${files === 1 ? '' : 's'} and ${bytes} bytes of source left out.]\\n`;

  const remainingFiles = order.length;
  let kept = 0;
  for (; kept < order.length; kept++) {
    const path = order[kept]!;
    const file = byPath.get(path);
    if (file === undefined) {
      // heading only (shouldn't happen for sources, but index.html is handled)
      if (path === INDEX_HTML) {
        const lines = lineCount(htmlBytes);
        const heading = `### game/${path} (${lines} ${lines === 1 ? 'line' : 'lines'}, ${htmlBytes.length} bytes)\\n\\n`;
        const code = Buffer.from(htmlBytes).toString('utf8');
        const fence = fenceFor(code);
        const block = `${fence}html\\n${code}${code.endsWith('\\n') ? '' : '\\n'}${fence}\\n\\n`;
        const sectionSize = byteLength(heading) + byteLength(block);
        const restCount = order.length - kept - 1;
        const restBytes = 0; // simplified
        const tail = restCount === 0 ? 0 : byteLength(cutLine(restCount, restBytes));
        if (used + sectionSize + tail > max) break;
        outText += heading + block;
        used += sectionSize;
      }
      continue;
    }
    const lines = lineCount(file.bytes);
    const heading = `### game/${path} (${lines} ${lines === 1 ? 'line' : 'lines'}, ${file.bytes.length} bytes)\\n\\n`;
    const code = Buffer.from(file.bytes).toString('utf8');
    const fence = fenceFor(code);
    const block = `${fence}${languageOf(path)}\\n${code}${code.endsWith('\\n') ? '' : '\\n'}${fence}\\n\\n`;
    const sectionSize = byteLength(heading) + byteLength(block);
    const restCount = order.length - kept - 1;
    const restBytes = 0;
    const tail = restCount === 0 ? 0 : byteLength(cutLine(restCount, restBytes));
    if (used + sectionSize + tail > max) break;
    outText += heading + block;
    used += sectionSize;
  }

  // final cut line if needed
  const remaining = order.length - kept;
  if (remaining > 0) {
    // compute remaining bytes roughly
    let remBytes = 0;
    for (let k = kept; k < order.length; k++) {
      const path = order[k]!;
      const file = byPath.get(path);
      if (file) remBytes += file.bytes.length;
    }
    outText += cutLine(remaining, remBytes);
  }

  if (byteLength(outText) > max) throw new Error(`buildDossier: text exceeds ${max} bytes`);

  const doc = { schema: 'makefun/dossier/v1', cover: 0, text: outText.replace(/\\n+$/, '\\n'), images: readScreenshots(dir) };
  const bytes = Buffer.from(canonicalJson(doc), 'utf8');
  if (bytes.length > DOSSIER_MAX_BYTES) throw new Error(`buildDossier: dossier is ${bytes.length} bytes, max ${DOSSIER_MAX_BYTES}`);
  return new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.length);
}

/** Extract import specifiers from a module (simple regex-based). */
function extractImports(source: string): string[] {
  const imports: string[] = [];
  // match: import ... from '...' or export ... from '...'
  const regex = /(?:import|export)\s+(?:(?:\{[^}]*\}|\*[^;]*|[^;]*?)\s+from\s+)?['"]([^'"]+)['"]/g;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(source)) !== null) {
    imports.push(m[1]!);
  }
  // also match bare import '...' (side-effect imports)
  const bareRegex = /import\s+['"]([^'"]+)['"]/g;
  while ((m = bareRegex.exec(source)) !== null) {
    if (!imports.includes(m[1]!)) imports.push(m[1]!);
  }
  return imports;
}

// ---- main ----

try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, {
    text_max_bytes: 163840,
    screenshots: { max: 4, max_bytes: 262144 },
    game_max_files: 993,
    game_max_bytes: 50331648,
    game_path_max_bytes: 1000,
  }));
  console.log('dossier.json written to', join(out, 'dossier.json'));
} catch (err) {
  console.error('main.ts: no dossier.json written:', (err as Error).message);
  process.exitCode = 1;
}
