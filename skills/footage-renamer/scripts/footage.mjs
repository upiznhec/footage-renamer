#!/usr/bin/env node
// footage.mjs: the helper script of the footage-renamer skill.
//
// It lists the clips in a folder, makes a small picture of each clip for the
// agent to look at, keeps the list of new names, renames the files only when
// asked, and can undo the renaming. Run `node footage.mjs help` for the commands.
//
// Needs Node.js 20 or later and ffmpeg. No other packages.

import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const SKILL_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VIDEO = new Set(['.mp4', '.mov', '.m4v', '.mts', '.m2ts', '.avi', '.mkv', '.webm', '.mxf', '.3gp', '.wmv', '.mpg', '.mpeg']);
const PHOTO = new Set(['.jpg', '.jpeg', '.png', '.heic', '.heif', '.webp', '.tif', '.tiff', '.gif', '.bmp']);
const RAW = new Set(['.dng', '.arw', '.cr2', '.cr3', '.nef', '.raf', '.orf', '.rw2']);
const FRAME_BOX = 360; // each frame of a clip's picture fits in a 360 x 360 box
const PHOTO_BOX = 600; // a photo's picture fits in a 600 x 600 box
const STATE_FILE = 'files.json';
const LIST_FILE = 'rename-list.md';
const BATCH_FILE = 'batch.md';
const LIBRARY_FILE = 'word-library.md';
const WORD_LIST_FILE = 'word-list.md';
const FFMPEG_STATIC = 'ffmpeg-static@5.3.0';
const BAD = /[\\/:*?"<>|\u0000-\u001f]/;
const BAD_ALL = /[\\/:*?"<>|\u0000-\u001f]/g;

const HELP = `footage.mjs: helper for the footage-renamer skill.

  node footage.mjs check
      Is Node.js new enough, and where is ffmpeg?
  node footage.mjs scan <folder> [--photos] [--subfolders] [--order filmed]
      List the clips (and photos with --photos). Writes files.json and
      rename-list.md to the work folder and prints a summary.
  node footage.mjs words [<folder>]
      Print the word library and, with a folder, its word list (marking words
      new to the library or close to another word) and any words its names
      use that are on neither.
  node footage.mjs pictures <folder> [--sample N | --from N --to N]
      Make one picture per file (start, middle and end frame of a clip; a
      small copy of a photo). With --sample or --from/--to, print the paths.
  node footage.mjs add <folder>
      Put the rows in batch.md into rename-list.md (a description, a new
      name, or both; an empty cell keeps what is there), add the numbers and
      file endings, and print what is still missing, new words and problems.
  node footage.mjs status <folder>
      Like add, but changes nothing.
  node footage.mjs order <folder> filmed|name
      Number the files in the order they were filmed, or of their current
      names. The words of the new names stay; the numbers follow the order.
  node footage.mjs rename <folder> [--dry-run] [--folders]
      Rename the files as rename-list.md says, log every change, and save
      the words of the new names to the word library, with their notes from
      the word list.
      --folders also moves each file into a folder named after its use.
  node footage.mjs undo <folder>
      Put back the names from the latest log.

The work folder is "renaming <folder name>" in the current folder, unless
you give --work <path>. A folder's word list is word-list.md in its work
folder. The word library is word-library.md in the current folder, unless
you give --library <path>.`;

// ---------- small helpers ----------

const VALUE_FLAGS = new Set(['work', 'order', 'sample', 'from', 'to', 'library', 'log', 'jobs']);

function parseArgs(argv) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      if (VALUE_FLAGS.has(key) && argv[i + 1] !== undefined) out[key] = argv[++i];
      else out[key] = true;
    } else out._.push(a);
  }
  return out;
}

const natural = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
const pad = (n, w) => String(n).padStart(w, '0');
const norm = (s) => String(s).normalize('NFC').trim().toLowerCase().replace(/[\s_]+/g, '-').replace(/-{2,}/g, '-');
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const cell = (s) => String(s ?? '').replace(/\|/g, '/').replace(/\s*\r?\n\s*/g, ' ').trim();

function kindOf(file) {
  const e = path.extname(file).toLowerCase();
  if (VIDEO.has(e)) return 'video';
  if (PHOTO.has(e)) return 'photo';
  if (RAW.has(e)) return 'raw';
  return 'other';
}

function stamp() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1, 2)}-${pad(d.getDate(), 2)} ${pad(d.getHours(), 2)}-${pad(d.getMinutes(), 2)}-${pad(d.getSeconds(), 2)}`;
}

function duration(sec) {
  const s = Math.round(sec);
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h} h ${pad(m, 2)} min` : m ? `${m} min ${pad(r, 2)} s` : `${r} s`;
}

function sizeText(bytes) {
  return bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1e6))} MB`;
}

function csvRow(fields) {
  return fields.map((f) => (/[",\n\r]/.test(f) ? `"${String(f).replace(/"/g, '""')}"` : String(f))).join(',') + '\n';
}

function parseCsv(text) {
  const rows = [];
  let row = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field.replace(/\r$/, '')); rows.push(row); row = []; field = ''; }
    else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows;
}

function run(cmd, argv) {
  return new Promise((resolve) => {
    let out = '', err = '';
    const p = spawn(cmd, argv, { stdio: ['ignore', 'pipe', 'pipe'] });
    p.stdout.on('data', (d) => { if (out.length < 100000) out += d; });
    p.stderr.on('data', (d) => { if (err.length < 200000) err += d; });
    p.on('error', (e) => resolve({ code: -1, stdout: out, stderr: String(e) }));
    p.on('close', (code) => resolve({ code, stdout: out, stderr: err }));
  });
}

async function pool(items, n, fn) {
  let next = 0;
  const worker = async () => { while (next < items.length) { const k = next++; await fn(items[k], k); } };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(n, items.length)) }, worker));
}

// A path that is not taken yet: adds (2), (3) ... before the ending when needed.
function freePath(p) {
  if (!fs.existsSync(p)) return p;
  const ext = path.extname(p), stem = p.slice(0, -ext.length);
  for (let i = 2; ; i++) if (!fs.existsSync(`${stem} (${i})${ext}`)) return `${stem} (${i})${ext}`;
}

function sameFile(a, b) {
  try {
    const x = fs.statSync(a), y = fs.statSync(b);
    return x.ino === y.ino && x.dev === y.dev;
  } catch { return false; }
}

// ---------- ffmpeg ----------

function findFfmpeg() {
  const tries = [];
  if (process.env.FFMPEG_PATH) tries.push(process.env.FFMPEG_PATH);
  tries.push('ffmpeg');
  try {
    const p = createRequire(path.join(SKILL_DIR, 'package.json'))('ffmpeg-static');
    if (p) tries.push(p);
  } catch { /* not installed next to the skill */ }
  tries.push('/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg', '/usr/bin/ffmpeg');
  for (const t of tries) {
    const r = spawnSync(t, ['-hide_banner', '-version'], { encoding: 'utf8' });
    if (r.status === 0) return { path: t, version: (r.stdout.split('\n')[0] || '').trim() };
  }
  return null;
}

let FFMPEG = null;
function ffmpeg() {
  if (!FFMPEG) {
    const f = findFfmpeg();
    if (!f) throw new Error('ffmpeg was not found. Run "node footage.mjs check" to see how to install it.');
    FFMPEG = f.path;
  }
  return FFMPEG;
}

async function probe(abs) {
  const r = await run(ffmpeg(), ['-hide_banner', '-i', abs]);
  const t = r.stderr;
  const d = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(t);
  const c = /creation_time\s*:\s*(\S+)/.exec(t);
  return {
    readable: /Input #0/.test(t) && /Stream #\d+:\d+.*Video:/.test(t),
    seconds: d ? Number(d[1]) * 3600 + Number(d[2]) * 60 + parseFloat(d[3]) : null,
    filmed: c ? c[1] : null,
  };
}

function lastLine(text) {
  const lines = String(text).trim().split(/\r?\n/).filter(Boolean);
  return lines.length ? lines[lines.length - 1].slice(0, 200) : '';
}

// When a photo was taken, from its EXIF data, or null. Works for JPEG, HEIC and
// TIFF-based files. Without the photo's own time zone, the computer's is used.
function photoTaken(abs) {
  let fd;
  try {
    fd = fs.openSync(abs, 'r');
    const size = fs.fstatSync(fd).size;
    const read = (pos, len) => {
      const b = Buffer.alloc(Math.max(0, Math.min(len, size - pos)));
      fs.readSync(fd, b, 0, b.length, pos);
      return b;
    };
    const isTiff = (b, i) => b.length >= i + 4 && ((b[i] === 0x49 && b[i + 1] === 0x49 && b[i + 2] === 0x2a && b[i + 3] === 0)
      || (b[i] === 0x4d && b[i + 1] === 0x4d && b[i + 2] === 0 && b[i + 3] === 0x2a));
    const head = read(0, 1 << 20);
    if (isTiff(head, 0)) return exifDate(head);
    const tail = size > head.length ? read(Math.max(head.length, size - (1 << 19)), 1 << 19) : null;
    for (const buf of [head, tail]) {
      if (!buf) continue;
      for (let i = buf.indexOf('Exif\0\0', 0, 'latin1'); i !== -1; i = buf.indexOf('Exif\0\0', i + 1, 'latin1')) {
        if (isTiff(buf, i + 6)) return exifDate(buf.subarray(i + 6));
      }
    }
    return null;
  } catch {
    return null;
  } finally {
    if (fd !== undefined) fs.closeSync(fd);
  }
}

function exifDate(t) {
  const le = t[0] === 0x49;
  const u16 = (o) => (le ? t.readUInt16LE(o) : t.readUInt16BE(o));
  const u32 = (o) => (le ? t.readUInt32LE(o) : t.readUInt32BE(o));
  const entries = (ifd) => {
    const out = new Map();
    for (let k = 0, n = u16(ifd); k < n; k++) out.set(u16(ifd + 2 + k * 12), ifd + 2 + k * 12);
    return out;
  };
  const text = (e) => {
    const count = u32(e + 4);
    const at = count > 4 ? u32(e + 8) : e + 8;
    return t.toString('latin1', at, at + count).replace(/\0[\s\S]*$/, '').trim();
  };
  const ifd0 = entries(u32(4));
  let when = '', zone = '';
  if (ifd0.has(0x8769)) {
    const exif = entries(u32(ifd0.get(0x8769) + 8));
    if (exif.has(0x9003)) when = text(exif.get(0x9003)); // DateTimeOriginal
    if (exif.has(0x9011)) zone = text(exif.get(0x9011)); // OffsetTimeOriginal
  }
  if (!when && ifd0.has(0x0132)) when = text(ifd0.get(0x0132)); // DateTime
  const m = /^(\d{4}):(\d\d):(\d\d)[ T](\d\d):(\d\d):(\d\d)/.exec(when);
  if (!m || Number(m[1]) < 1900) return null;
  const [y, mo, d, h, mi, s] = m.slice(1).map(Number);
  const z = /^([+-])(\d\d):?(\d\d)$/.exec(zone);
  const ms = z
    ? Date.UTC(y, mo - 1, d, h, mi, s) - (z[1] === '-' ? -1 : 1) * (Number(z[2]) * 60 + Number(z[3])) * 60000
    : new Date(y, mo - 1, d, h, mi, s).getTime();
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

async function stripPicture(abs, times, out) {
  const a = ['-hide_banner', '-v', 'error', '-y'];
  for (const t of times) a.push('-ss', t.toFixed(3), '-i', abs);
  const scale = `scale=w=${FRAME_BOX}:h=${FRAME_BOX}:force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1`;
  let graph = times.map((_, i) => `[${i}:v:0]${scale}[v${i}]`).join(';');
  if (times.length > 1) graph += `;${times.map((_, i) => `[v${i}]`).join('')}hstack=inputs=${times.length}[out]`;
  a.push('-filter_complex', graph, '-map', times.length > 1 ? '[out]' : '[v0]', '-frames:v', '1', '-q:v', '5', out);
  const r = await run(ffmpeg(), a);
  const ok = r.code === 0 && fs.existsSync(out) && fs.statSync(out).size > 0;
  if (!ok) fs.rmSync(out, { force: true });
  return { ok, error: lastLine(r.stderr) || `ffmpeg stopped with code ${r.code}` };
}

async function photoPicture(abs, out) {
  const r = await run(ffmpeg(), ['-hide_banner', '-v', 'error', '-y', '-i', abs, '-vf', `scale=w=${PHOTO_BOX}:h=${PHOTO_BOX}:force_original_aspect_ratio=decrease:force_divisible_by=2`, '-frames:v', '1', '-q:v', '4', out]);
  const ok = r.code === 0 && fs.existsSync(out) && fs.statSync(out).size > 0;
  if (!ok) fs.rmSync(out, { force: true });
  return { ok, error: lastLine(r.stderr) || `ffmpeg stopped with code ${r.code}` };
}

async function sipsPicture(abs, out) {
  if (process.platform !== 'darwin') return false;
  const r = await run('sips', ['-s', 'format', 'jpeg', '-Z', String(PHOTO_BOX), abs, '--out', out]);
  const ok = r.code === 0 && fs.existsSync(out) && fs.statSync(out).size > 0;
  if (!ok) fs.rmSync(out, { force: true });
  return ok;
}

async function makePicture(abs, item, out) {
  if (item.kind === 'video') {
    const d = item.seconds;
    const times = d && d > 1.5 ? [d * 0.1, d * 0.5, d * 0.9] : d && d > 0.4 ? [0, d / 2] : [0];
    let r = await stripPicture(abs, times, out);
    if (!r.ok && times.length > 1) r = await stripPicture(abs, [0], out);
    return r.ok ? true : r.error;
  }
  const ext = path.extname(abs).toLowerCase();
  // ffmpeg before 7.1 shows only one tile of an iPhone HEIC photo, so ask macOS first.
  if ((ext === '.heic' || ext === '.heif' || RAW.has(ext)) && await sipsPicture(abs, out)) return true;
  const r = await photoPicture(abs, out);
  if (r.ok) return true;
  if (await sipsPicture(abs, out)) return true;
  return r.error;
}

// ---------- the work folder ----------

function footageFolder(args) {
  if (!args._[1]) throw new Error('Give the footage folder, for example: node footage.mjs scan "Busan trip"');
  const folder = path.resolve(args._[1]);
  if (!fs.existsSync(folder) || !fs.statSync(folder).isDirectory()) throw new Error(`There is no folder at ${folder}`);
  return folder;
}

function workFolder(args, folder) {
  return args.work ? path.resolve(args.work) : path.join(process.cwd(), `renaming ${path.basename(folder)}`);
}

function loadState(work, folder) {
  const p = path.join(work, STATE_FILE);
  if (!fs.existsSync(p)) throw new Error(`No list yet for ${folder}. Run scan first.`);
  const state = JSON.parse(fs.readFileSync(p, 'utf8'));
  if (path.resolve(state.folder) !== folder) {
    throw new Error(`The work folder ${work} belongs to ${state.folder}. Give another one with --work.`);
  }
  return state;
}

function picturePath(work, n, file) {
  return path.join(work, 'pictures', `${pad(n, 4)} ${path.basename(file).replace(BAD_ALL, '-')}.jpg`);
}

function listFiles(root, subfolders, work) {
  const out = [];
  const walk = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      if (ent.name.startsWith('.')) continue;
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        if (!subfolders || ent.name.startsWith('_') || ent.name === 'footage-renamer' || ent.name.startsWith('renaming ')) continue;
        if (path.resolve(full) === work) continue;
        walk(full);
      } else if (ent.isFile()) out.push(path.relative(root, full));
    }
  };
  walk(root);
  return out;
}

// Files that share a name with a clip (an .SRT, .LRF, .THM or a RAW next to a JPG,
// Sony's C0001M01.XML, an .xmp) move with it, so they stay together.
function buildItems(files, withPhotos) {
  const byDir = new Map();
  for (const f of files) {
    const d = path.dirname(f);
    if (!byDir.has(d)) byDir.set(d, []);
    byDir.get(d).push(f);
  }
  const items = [];
  for (const [, list] of byDir) {
    const groups = new Map();
    for (const f of list) {
      const key = path.basename(f, path.extname(f)).toLowerCase();
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(f);
    }
    const taken = new Set();
    const pending = [];
    for (const [, members] of groups) {
      members.sort(natural);
      const videos = members.filter((f) => kindOf(f) === 'video');
      let mains = videos;
      if (!mains.length && withPhotos) {
        const photos = members.filter((f) => kindOf(f) === 'photo');
        mains = photos.length ? photos : members.filter((f) => kindOf(f) === 'raw').slice(0, 1);
      }
      if (!mains.length) continue;
      mains.forEach((m) => taken.add(m));
      const rest = members.filter((f) => !mains.includes(f));
      rest.forEach((f) => taken.add(f));
      mains.forEach((m, i) => pending.push({ file: m, kind: kindOf(m), companions: i === 0 ? rest : [] }));
    }
    for (const it of pending) {
      const base = path.basename(it.file, path.extname(it.file));
      const sony = new RegExp(`^${escapeRe(base)}M\\d\\d\\.xml$`, 'i');
      for (const f of list) {
        if (taken.has(f)) continue;
        if (sony.test(path.basename(f))) { it.companions.push(f); taken.add(f); }
      }
      items.push(it);
    }
  }
  return items;
}

// ---------- the list ----------

function parseTable(text) {
  const rows = [];
  for (const raw of String(text).split(/\r?\n/)) {
    const line = raw.trim();
    if (!line.startsWith('|')) continue;
    const cells = line.replace(/^\|/, '').replace(/\|$/, '').split('|').map((s) => s.trim());
    if (!/^\d+$/.test(cells[0] || '')) continue; // the header, a divider or a stray line
    rows.push(cells);
  }
  return rows;
}

function emptyRows(state) {
  return state.items.map((it, i) => ({ n: i + 1, current: it.file, ext: path.extname(it.file), newName: '', use: '', what: '' }));
}

function loadRows(work, state) {
  const rows = emptyRows(state);
  const p = path.join(work, LIST_FILE);
  if (!fs.existsSync(p)) return rows;
  const byName = new Map(rows.map((r) => [r.current.toLowerCase(), r]));
  for (const cells of parseTable(fs.readFileSync(p, 'utf8'))) {
    const [, current = '', newName = '', use = '', ...what] = cells;
    const r = byName.get(current.toLowerCase());
    if (!r) continue;
    r.newName = newName; r.use = use; r.what = what.join(' / ');
  }
  return rows;
}

function writeList(work, state, rows) {
  const named = rows.filter((r) => r.newName).length;
  const lines = [
    `# Rename list: ${path.basename(state.folder)}`,
    '',
    `Folder: ${state.folder}`,
    '',
    `${rows.length} files, ${named} with a new name. New names follow Subject_Place_Action_Use_number. Nothing is renamed until you say OK.`,
    '',
    "| # | Current name | New name | Use | What's in it |",
    '|---|---|---|---|---|',
    ...rows.map((r) => `| ${r.n} | ${cell(r.current)} | ${cell(r.newName)} | ${cell(r.use)} | ${cell(r.what)} |`),
  ];
  fs.writeFileSync(path.join(work, LIST_FILE), lines.join('\n') + '\n');
}

// The words of a new name, without a number or file ending someone may have typed.
function cleanWords(s) {
  let t = String(s).normalize('NFC').trim();
  const e = /\.[A-Za-z0-9]{2,5}$/.exec(t);
  if (e && kindOf(`x${e[0]}`) !== 'other') t = t.slice(0, -e[0].length);
  t = t.replace(/_\d{1,6}$/, '');
  return t.split('_')
    .map((p) => p.replace(BAD_ALL, ' ').trim().replace(/\s+/g, '-').replace(/-{2,}/g, '-').replace(/^[-.]+|[-.]+$/g, ''))
    .filter(Boolean)
    .join('_');
}

// ---------- the word library ----------
// The words of names the person approved, by part. New names reuse a word from it
// when one fits, so the same thing gets the same word in every project. It is not
// a fixed list: any word may be used, and new ones are added after each renaming.

const PARTS = ['subjects', 'places', 'actions', 'uses'];
const TITLES = { subjects: 'Subjects', places: 'Places', actions: 'Actions', uses: 'Uses' };

function libraryPath(args) {
  return path.resolve(args.library || LIBRARY_FILE);
}

function partOfHeading(text) {
  const t = text.toLowerCase();
  return /subject/.test(t) ? 'subjects' : /place/.test(t) ? 'places' : /action/.test(t) ? 'actions' : /\buses?\b/.test(t) ? 'uses' : null;
}

// Reads the word library or a folder's word list: "## Subjects" and so on, then
// one "- Word: what it means" line per word.
function loadLibrary(file) {
  const lib = { found: false, path: file, notes: {} };
  for (const p of PARTS) { lib[p] = new Map(); lib.notes[p] = new Map(); } // normalised word -> word, note
  if (!fs.existsSync(file)) return lib;
  lib.found = true;
  let cur = null;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const h = /^#{1,4}\s+(.*)$/.exec(line);
    if (h) { cur = partOfHeading(h[1]); continue; }
    const b = /^\s*[-*]\s+(.+)$/.exec(line);
    if (!b || !cur) continue;
    const text = b[1].replace(/\*\*/g, '');
    const sep = /:|：|\s[—–-]\s/.exec(text);
    const word = cleanWords(sep ? text.slice(0, sep.index) : text);
    const note = sep ? text.slice(sep.index + sep[0].length).trim() : '';
    if (!word || word.includes('_') || lib[cur].has(norm(word))) continue;
    lib[cur].set(norm(word), word);
    if (note) lib.notes[cur].set(norm(word), note);
  }
  return lib;
}

function wordListPath(work) {
  return path.join(work, WORD_LIST_FILE);
}

// The four parts of a finished new name, or null when the row has no name yet.
function partsOf(r) {
  return r.newName ? r.newName.slice(0, -r.ext.length).replace(/_\d+$/, '').split('_') : null;
}

function editDistance(a, b) {
  const A = [...a], B = [...b];
  let prev = Array.from({ length: B.length + 1 }, (_, j) => j);
  for (let i = 1; i <= A.length; i++) {
    const cur = [i];
    for (let j = 1; j <= B.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (A[i - 1] === B[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[B.length];
}

// Words a letter or two apart (Street and Streets, 草地 and 草坪), or one that starts
// with the other (Walk and Walking), may mean the same thing.
function looksClose(a, b) {
  if (a === b) return false;
  const x = a.replace(/-/g, ''), y = b.replace(/-/g, '');
  if (x === y) return true;
  const [short, long] = [...x].length <= [...y].length ? [x, y] : [y, x];
  const n = [...short].length;
  if (n < 2) return false;
  if (n >= 4 && long.startsWith(short)) return true;
  return editDistance(x, y) <= (n <= 4 ? 1 : 2);
}

// Words in the batch's rows that are not in the word list, the library or any other row.
function newWords(rows, batchNs, lists) {
  const known = {};
  for (const p of PARTS) known[p] = new Map(lists.flatMap((l) => [...l[p]]));
  for (const r of rows) {
    const parts = partsOf(r);
    if (batchNs.has(r.n) || !parts || parts.length !== 4) continue;
    PARTS.forEach((p, i) => known[p].set(norm(parts[i]), parts[i]));
  }
  const found = [];
  const seen = new Set();
  for (const r of rows) {
    const parts = partsOf(r);
    if (!batchNs.has(r.n) || !parts || parts.length !== 4) continue;
    PARTS.forEach((p, i) => {
      const k = norm(parts[i]);
      if (known[p].has(k) || seen.has(`${p} ${k}`)) return;
      seen.add(`${p} ${k}`);
      const close = [...known[p]].filter(([kk]) => looksClose(k, kk)).map(([, w]) => w);
      found.push({ part: p, word: parts[i], row: r.n, close });
    });
  }
  for (const a of found) { // close words inside the batch itself
    for (const b of found) {
      if (a !== b && a.part === b.part && looksClose(norm(a.word), norm(b.word))) a.close.push(b.word);
    }
  }
  return found;
}

function saveWords(file, rows, wordList) {
  const lib = loadLibrary(file);
  const add = {};
  for (const p of PARTS) add[p] = [];
  for (const r of rows) {
    const parts = partsOf(r);
    if (!parts || parts.length !== 4) continue;
    PARTS.forEach((p, i) => {
      const k = norm(parts[i]);
      if (!lib[p].has(k)) { lib[p].set(k, parts[i]); add[p].push(parts[i]); }
    });
  }
  const total = PARTS.reduce((s, p) => s + add[p].length, 0);
  if (!total) return 0;
  const lines = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split(/\r?\n/) : [
    '# Word library',
    '',
    'The words of names you approved. New names reuse them where they fit, so the same thing gets the same word in every project. You can edit this file.',
  ];
  for (const p of PARTS) {
    if (!add[p].length) continue;
    const bullets = add[p].map((w) => {
      const note = wordList.notes[p].get(norm(w));
      return note ? `- ${w}: ${note}` : `- ${w}`;
    });
    const h = lines.findIndex((l) => { const m = /^#{1,4}\s+(.*)$/.exec(l); return m && partOfHeading(m[1]) === p; });
    if (h === -1) {
      while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
      lines.push('', `## ${TITLES[p]}`, ...bullets);
      continue;
    }
    let at = h + 1;
    while (at < lines.length && !/^#{1,4}\s+/.test(lines[at])) at++;
    while (at > h + 1 && lines[at - 1].trim() === '') at--;
    lines.splice(at, 0, ...bullets);
  }
  fs.writeFileSync(file, lines.join('\n').replace(/\n*$/, '\n'));
  return total;
}

// ---------- checking the list ----------

function checkRows(rows) {
  const problems = [];
  for (const r of rows) {
    const parts = partsOf(r);
    if (!parts) continue;
    if (parts.length !== 4) problems.push(`Row ${r.n}: the name has ${parts.length} part(s) before the number; it needs four, Subject_Place_Action_Use.`);
    const use = parts[parts.length - 1];
    if (r.use && parts.length === 4 && norm(r.use) !== norm(use)) {
      problems.push(`Row ${r.n}: the Use column says "${r.use}" but the name ends in "${use}".`);
    }
    if (r.newName.length > 150) problems.push(`Row ${r.n}: the name is ${r.newName.length} characters long; keep it under 150.`);
  }
  return problems;
}

function finishRows(rows) {
  const width = Math.max(3, String(rows.length).length);
  for (const r of rows) {
    const words = r.newName ? cleanWords(r.newName) : '';
    r.newName = words ? `${words}_${pad(r.n, width)}${r.ext}` : '';
    if (words && !r.use) r.use = words.split('_')[3] || '';
  }
}

function sortItems(items, how) {
  items.sort((a, b) => (how === 'filmed' ? String(a.filmed).localeCompare(String(b.filmed)) || natural(a.file, b.file) : natural(a.file, b.file)));
}

function report(rows, problems, found) {
  const named = rows.filter((r) => r.newName).length;
  const described = rows.filter((r) => r.what).length;
  console.log(`${named} of ${rows.length} files have a new name; ${described} have a description.`);
  const nextDesc = rows.find((r) => !r.what);
  const nextName = rows.find((r) => !r.newName);
  if (nextDesc) console.log(`Next file without a description: row ${nextDesc.n} (${nextDesc.current}).`);
  if (nextName && (!nextDesc || named)) console.log(`Next file without a name: row ${nextName.n} (${nextName.current}).`);
  if (found.length) {
    console.log(`New words (${found.length}), not on the word list, in the word library or in other rows. If one means the same as a word already there, use that word instead:`);
    for (const p of PARTS) {
      const f = found.filter((x) => x.part === p);
      if (f.length) console.log(`- ${TITLES[p]}: ${f.map((x) => `${x.word} (row ${x.row}${x.close.length ? `; looks like ${x.close.join(', ')}` : ''})`).join('; ')}`);
    }
  }
  if (problems.length) {
    console.log(`Problems (${problems.length}):`);
    for (const p of problems.slice(0, 40)) console.log(`- ${p}`);
    if (problems.length > 40) console.log(`- ... and ${problems.length - 40} more`);
  } else console.log('Problems: none.');
}

// ---------- commands ----------

function check() {
  const major = Number(process.versions.node.split('.')[0]);
  console.log(`Node.js ${process.versions.node}${major >= 20 ? '' : ' (too old: this needs version 20 or later)'}`);
  const f = findFfmpeg();
  if (f) console.log(`ffmpeg: ${f.path} (${f.version})`);
  else console.log(`ffmpeg: not found. With the person's OK, install it with:\n  npm install --prefix "${SKILL_DIR}" ${FFMPEG_STATIC}`);
  console.log(f && major >= 20 ? 'Ready.' : 'Not ready yet.');
}

async function scan(args) {
  const folder = footageFolder(args);
  const work = workFolder(args, folder);
  const old = path.join(work, STATE_FILE);
  let prevOrder = null;
  if (fs.existsSync(old)) {
    const prev = JSON.parse(fs.readFileSync(old, 'utf8'));
    if (path.resolve(prev.folder) !== folder) throw new Error(`The work folder ${work} belongs to ${prev.folder}. Give another one with --work.`);
    prevOrder = prev.items.map((it) => it.file).join('\n');
  }
  const files = listFiles(folder, Boolean(args.subfolders), work);
  const items = buildItems(files, Boolean(args.photos));
  const unreadable = [];
  await pool(items, 6, async (it) => {
    const abs = path.join(folder, it.file);
    const st = fs.statSync(abs);
    it.size = st.size + it.companions.reduce((s, c) => s + fs.statSync(path.join(folder, c)).size, 0);
    it.filmed = st.mtime.toISOString();
    it.seconds = null;
    if (it.kind === 'video') {
      const p = await probe(abs);
      if (!p.readable) unreadable.push(it.file);
      it.seconds = p.seconds;
      if (p.filmed) it.filmed = p.filmed;
    } else {
      const taken = photoTaken(abs);
      if (taken) it.filmed = taken;
    }
  });
  const byFilmed = args.order === 'filmed';
  sortItems(items, byFilmed ? 'filmed' : 'name');
  fs.mkdirSync(work, { recursive: true });
  const state = { folder, made: new Date().toISOString(), options: { photos: Boolean(args.photos), subfolders: Boolean(args.subfolders), order: byFilmed ? 'filmed' : 'name' }, items };
  const keep = fs.existsSync(path.join(work, LIST_FILE)) ? loadRows(work, state) : emptyRows(state);
  finishRows(keep);
  fs.writeFileSync(old, JSON.stringify(state, null, 1));
  writeList(work, state, keep);
  if (prevOrder !== null && prevOrder !== items.map((it) => it.file).join('\n')) {
    fs.rmSync(path.join(work, 'pictures'), { recursive: true, force: true }); // their row numbers changed
  }

  const videos = items.filter((i) => i.kind === 'video');
  const photos = items.length - videos.length;
  const seconds = videos.reduce((s, i) => s + (i.seconds || 0), 0);
  const bytes = items.reduce((s, i) => s + i.size, 0);
  const companions = items.flatMap((i) => i.companions);
  console.log(`Folder: ${folder}`);
  console.log(`Work folder: ${work}`);
  console.log(`Found ${videos.length} clip(s), ${duration(seconds)} in all${args.photos ? `, and ${photos} photo(s)` : ''}; ${sizeText(bytes)}.`);
  if (companions.length) {
    const kinds = [...new Set(companions.map((c) => path.extname(c).toUpperCase() || '(no ending)'))].join(', ');
    console.log(`${companions.length} file(s) share a name with a clip (${kinds}); each will be renamed with its clip.`);
  }
  if (unreadable.length) console.log(`Could not read ${unreadable.length} file(s): ${unreadable.slice(0, 10).join(', ')}${unreadable.length > 10 ? ' ...' : ''}`);
  console.log(`Numbered in the order ${byFilmed ? 'they were filmed' : 'of their current names'}.`);
  console.log(`List: ${path.join(work, LIST_FILE)}`);
  if (!items.length) console.log(`No ${args.photos ? 'clips or photos' : 'clips'} were found${args.subfolders ? '' : ' (subfolders were not searched; add --subfolders to include them)'}.`);
}

async function pictures(args) {
  const folder = footageFolder(args);
  const work = workFolder(args, folder);
  const state = loadState(work, folder);
  fs.mkdirSync(path.join(work, 'pictures'), { recursive: true });
  const all = state.items.map((it, i) => ({ ...it, n: i + 1 }));
  let sel = all;
  let printPaths = false;
  if (args.sample) {
    const k = Math.min(Number(args.sample) || 12, all.length);
    const picks = new Set(Array.from({ length: k }, (_, i) => (k === 1 ? 0 : Math.round((i * (all.length - 1)) / (k - 1)))));
    sel = [...picks].sort((a, b) => a - b).map((i) => all[i]);
    printPaths = true;
  } else if (args.from || args.to) {
    const from = Math.max(1, Number(args.from) || 1);
    const to = Math.min(all.length, Number(args.to) || all.length);
    sel = all.slice(from - 1, to);
    printPaths = true;
  }
  const jobs = Number(args.jobs) || Math.max(1, Math.min(4, os.cpus().length));
  let made = 0, kept = 0, doneCount = 0;
  const failed = [];
  const started = Date.now();
  await pool(sel, jobs, async (it) => {
    const out = picturePath(work, it.n, it.file);
    if (fs.existsSync(out) && fs.statSync(out).size > 0) kept++;
    else {
      const r = await makePicture(path.join(folder, it.file), it, out);
      if (r === true) made++; else failed.push({ it, error: r });
    }
    doneCount++;
    if (!printPaths && sel.length > 40 && doneCount % 40 === 0) console.log(`... ${doneCount} of ${sel.length}`);
  });
  const secs = Math.round((Date.now() - started) / 1000);
  console.log(`Pictures: ${made} made, ${kept} already there${failed.length ? `, ${failed.length} could not be made` : ''} (${secs} s).`);
  console.log(`Folder: ${path.join(work, 'pictures')}. Each picture is named "<row number> <file name>.jpg"; a clip's picture shows a frame from the start, middle and end, left to right.`);
  for (const f of failed) console.log(`- Row ${f.it.n} ${f.it.file}: ${f.error}`);
  if (printPaths) {
    for (const it of sel) {
      const p = picturePath(work, it.n, it.file);
      if (fs.existsSync(p)) console.log(p);
    }
  }
}

function addRows(args, write) {
  const folder = footageFolder(args);
  const work = workFolder(args, folder);
  const state = loadState(work, folder);
  const rows = loadRows(work, state);
  const problems = [];
  const batch = path.join(work, BATCH_FILE);
  const batchNs = new Set();
  let added = 0;
  if (write && fs.existsSync(batch)) {
    for (const cells of parseTable(fs.readFileSync(batch, 'utf8'))) {
      const n = Number(cells[0]);
      const r = rows[n - 1];
      if (!r) { problems.push(`batch.md has a row ${n}, but the list has ${rows.length} rows.`); continue; }
      let rest = cells.slice(1);
      if (rest.length >= 3 && rest[0].toLowerCase() === r.current.toLowerCase()) rest = rest.slice(1);
      const [newName = '', use = '', ...what] = rest;
      const desc = what.join(' / ').trim();
      if (newName) { r.newName = newName; r.use = use; } else if (use) r.use = use;
      if (desc) r.what = desc;
      batchNs.add(n);
      added++;
    }
  }
  finishRows(rows);
  problems.push(...checkRows(rows));
  const found = newWords(rows, batchNs, [loadLibrary(libraryPath(args)), loadLibrary(wordListPath(work))]);
  if (write) {
    writeList(work, state, rows);
    if (fs.existsSync(batch)) fs.writeFileSync(batch, '');
    console.log(`Added ${added} row(s) to ${path.join(work, LIST_FILE)}.`);
  }
  report(rows, problems, found);
}

function words(args) {
  const lib = loadLibrary(libraryPath(args));
  const show = (p, ws) => console.log(`- ${TITLES[p]}: ${ws.join(', ') || '(none yet)'}`);
  if (lib.found) {
    console.log(`Word library: ${lib.path}`);
    for (const p of PARTS) show(p, [...lib[p].values()]);
  } else console.log(`No word library yet (${lib.path}). It is made after the first renaming, from the names the person approved.`);
  if (!args._[1]) return;
  const folder = footageFolder(args);
  const work = workFolder(args, folder);
  const rows = loadRows(work, loadState(work, folder));
  finishRows(rows);
  const list = loadLibrary(wordListPath(work));
  if (list.found) {
    console.log(`Word list for this folder: ${list.path}`);
    for (const p of PARTS) {
      const ws = [...list[p]].map(([k, w]) => {
        if (lib[p].has(k)) return w; // already approved before
        const marks = lib.found ? ['new'] : [];
        const close = [...lib[p], ...list[p]].filter(([kk]) => kk !== k && looksClose(k, kk)).map(([, x]) => x);
        if (close.length) marks.push(`looks like ${[...new Set(close)].join(', ')}`);
        return marks.length ? `${w} (${marks.join('; ')})` : w;
      });
      show(p, ws);
    }
  } else console.log(`No word list for this folder yet (${list.path}).`);
  const off = {};
  for (const p of PARTS) off[p] = new Map();
  for (const r of rows) {
    const parts = partsOf(r);
    if (!parts || parts.length !== 4) continue;
    PARTS.forEach((p, i) => {
      const k = norm(parts[i]);
      if (lib[p].has(k) || list[p].has(k)) return;
      const u = off[p].get(k) || { word: parts[i], rows: [] };
      u.rows.push(r.n);
      off[p].set(k, u);
    });
  }
  const rowText = (ns) => (ns.length > 10 ? `${ns.slice(0, 10).join(', ')} and ${ns.length - 10} more` : ns.join(', '));
  if (PARTS.some((p) => off[p].size)) {
    console.log(`Words in the new names that are not on the word list${lib.found ? ' or in the word library' : ''} (rows):`);
    for (const p of PARTS) {
      if (off[p].size) console.log(`- ${TITLES[p]}: ${[...off[p].values()].map((u) => `${u.word} (${rowText(u.rows)})`).join('; ')}`);
    }
  } else if (rows.some((r) => r.newName)) console.log(`Every word in the new names is on the word list${lib.found ? ' or in the word library' : ''}.`);
}

function order(args) {
  const folder = footageFolder(args);
  const work = workFolder(args, folder);
  const state = loadState(work, folder);
  const how = args._[2];
  if (how !== 'filmed' && how !== 'name') throw new Error('Say how to number the files: node footage.mjs order <folder> filmed (or name)');
  const rows = loadRows(work, state);
  const before = state.items.map((it) => it.file).join('\n');
  sortItems(state.items, how);
  state.options.order = how;
  const changed = before !== state.items.map((it) => it.file).join('\n');
  const byName = new Map(rows.map((r) => [r.current.toLowerCase(), r]));
  const sorted = state.items.map((it, i) => ({ ...byName.get(it.file.toLowerCase()), n: i + 1 }));
  finishRows(sorted);
  fs.writeFileSync(path.join(work, STATE_FILE), JSON.stringify(state, null, 1));
  writeList(work, state, sorted);
  console.log(`Numbered in the order ${how === 'filmed' ? 'the files were filmed' : 'of their current names'}${changed ? '' : ' (this was already the order)'}. The words of the new names stay the same; only the numbers follow the new order.`);
  if (changed && fs.existsSync(path.join(work, 'pictures'))) {
    fs.rmSync(path.join(work, 'pictures'), { recursive: true, force: true });
    console.log('The pictures were removed because their row numbers changed; run pictures again if you need them.');
  }
}

function planRenames(folder, state, rows, folders) {
  const plan = [];
  const problems = [];
  const madeDirs = new Set();
  const targets = new Map();
  const sources = new Set(state.items.flatMap((it) => [it.file, ...it.companions]).map((f) => f.toLowerCase()));
  for (const r of rows) {
    if (!r.newName) continue;
    const it = state.items[r.n - 1];
    if (BAD.test(r.newName)) { problems.push(`Row ${r.n}: the new name has a character that file names cannot have.`); continue; }
    const dir = path.dirname(it.file);
    let destDir = dir;
    if (folders) {
      const f = cleanWords(r.use || r.newName.split('_')[3] || '').replace(/_/g, '-');
      if (!f) { problems.push(`Row ${r.n}: no use to name its folder after.`); continue; }
      destDir = path.join(dir, f);
      if (!fs.existsSync(path.join(folder, destDir))) madeDirs.add(destDir);
    }
    const base = path.basename(it.file, path.extname(it.file));
    const newBase = r.newName.slice(0, -r.ext.length);
    const ops = [{ from: it.file, to: path.join(destDir, r.newName), row: r.n }];
    for (const c of it.companions) ops.push({ from: c, to: path.join(destDir, newBase + path.basename(c).slice(base.length)), row: r.n });
    for (const op of ops) {
      const src = path.join(folder, op.from), dst = path.join(folder, op.to);
      if (!fs.existsSync(src)) { problems.push(`Row ${op.row}: ${op.from} is not there any more. Was it renamed or moved? Run scan again.`); continue; }
      const key = op.to.toLowerCase();
      if (targets.has(key)) { problems.push(`Row ${op.row}: ${op.to} is also the new name in row ${targets.get(key)}.`); continue; }
      targets.set(key, op.row);
      if (op.from === op.to) continue;
      if (fs.existsSync(dst)) {
        if (sameFile(src, dst)) op.caseOnly = true;
        else { problems.push(`Row ${op.row}: a file called ${op.to} is already there.`); continue; }
      } else if (sources.has(key)) { problems.push(`Row ${op.row}: ${op.to} is the current name of another file in the list.`); continue; }
      plan.push(op);
    }
  }
  return { plan, problems, madeDirs };
}

function rename(args) {
  const folder = footageFolder(args);
  const work = workFolder(args, folder);
  const state = loadState(work, folder);
  const rows = loadRows(work, state);
  finishRows(rows);
  const { plan, problems, madeDirs } = planRenames(folder, state, rows, Boolean(args.folders));
  const mains = new Set(state.items.map((it) => it.file));
  const fileOps = plan.filter((op) => mains.has(op.from));
  const unnamed = rows.filter((r) => !r.newName).length;
  if (args['dry-run'] || problems.length) {
    console.log(`${args['dry-run'] ? 'Dry run. ' : ''}Nothing has been renamed.`);
    console.log(`Ready to rename ${fileOps.length} file(s)${plan.length > fileOps.length ? ` and ${plan.length - fileOps.length} file(s) that share their names` : ''} in ${folder}.`);
    if (args.folders) console.log(`Files go into ${madeDirs.size} new folder(s) named after their use.`);
    if (unnamed) console.log(`${unnamed} file(s) have no new name and will keep their names.`);
    for (const op of fileOps.slice(0, 5)) console.log(`  ${op.from} -> ${op.to}`);
    if (problems.length) {
      console.log(`Problems (${problems.length}); fix these first:`);
      for (const p of problems.slice(0, 40)) console.log(`- ${p}`);
      process.exitCode = 2;
    } else console.log('Problems: none.');
    return;
  }
  const logPath = freePath(path.join(work, `rename-log ${stamp()}.csv`));
  fs.writeFileSync(logPath, csvRow(['old', 'new', 'kind']));
  for (const d of [...madeDirs].sort()) {
    fs.mkdirSync(path.join(folder, d), { recursive: true });
    fs.appendFileSync(logPath, csvRow(['', d, 'folder']));
  }
  let done = 0;
  try {
    for (const op of plan) {
      const src = path.join(folder, op.from), dst = path.join(folder, op.to);
      if (op.caseOnly) {
        const tmp = `${dst}.renaming-${process.pid}`;
        fs.renameSync(src, tmp);
        fs.renameSync(tmp, dst);
      } else {
        if (fs.existsSync(dst)) throw new Error(`a file called ${op.to} appeared while renaming`);
        fs.renameSync(src, dst);
      }
      fs.appendFileSync(logPath, csvRow([op.from, op.to, 'file']));
      done++;
    }
  } catch (e) {
    console.log(`Stopped after ${done} of ${plan.length} renames: ${e.message}`);
    console.log(`Every rename so far is in ${logPath}; "node footage.mjs undo" puts them back.`);
    process.exitCode = 1;
    return;
  }
  console.log(`Renamed ${fileOps.length} file(s)${plan.length > fileOps.length ? ` and ${plan.length - fileOps.length} file(s) that share their names` : ''} in ${folder}.`);
  if (madeDirs.size) console.log(`Made ${madeDirs.size} folder(s) named after their use.`);
  console.log(`Log of every change: ${logPath}`);
  const lib = libraryPath(args);
  const saved = saveWords(lib, rows, loadLibrary(wordListPath(work)));
  console.log(saved ? `Saved ${saved} new word(s) from these names to the word library: ${lib}` : `The word library already had every word in these names: ${lib}`);
}

function undo(args) {
  const folder = footageFolder(args);
  const work = workFolder(args, folder);
  if (!fs.existsSync(work)) throw new Error(`There is no work folder at ${work}.`);
  const logs = fs.readdirSync(work).filter((f) => /^rename-log .*\.csv$/.test(f) && !/ undone( \(\d+\))?\.csv$/.test(f))
    .sort((a, b) => fs.statSync(path.join(work, a)).mtimeMs - fs.statSync(path.join(work, b)).mtimeMs || natural(a, b));
  const name = args.log ? path.basename(args.log) : logs[logs.length - 1];
  if (!name) throw new Error('There is no rename log to undo.');
  const logPath = path.join(work, name);
  const rows = parseCsv(fs.readFileSync(logPath, 'utf8')).slice(1).filter((r) => r.length >= 2);
  let back = 0;
  const skipped = [];
  for (const [oldRel, newRel, kind] of [...rows].reverse()) {
    if (kind === 'folder') continue;
    const src = path.join(folder, newRel), dst = path.join(folder, oldRel);
    if (!fs.existsSync(src)) { skipped.push(`${newRel} is not there`); continue; }
    if (fs.existsSync(dst) && !sameFile(src, dst)) { skipped.push(`${oldRel} already exists`); continue; }
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    if (fs.existsSync(dst)) {
      const tmp = `${dst}.renaming-${process.pid}`;
      fs.renameSync(src, tmp);
      fs.renameSync(tmp, dst);
    } else fs.renameSync(src, dst);
    back++;
  }
  let removed = 0;
  for (const [, dirRel, kind] of rows) {
    if (kind !== 'folder') continue;
    const d = path.join(folder, dirRel);
    try { if (fs.readdirSync(d).length === 0) { fs.rmdirSync(d); removed++; } } catch { /* already gone */ }
  }
  fs.renameSync(logPath, freePath(logPath.replace(/\.csv$/, ' undone.csv')));
  console.log(`Put back the old names of ${back} file(s)${removed ? ` and removed ${removed} empty folder(s)` : ''}.`);
  const lib = libraryPath(args);
  if (fs.existsSync(lib)) console.log(`The words that renaming saved are still in the word library (${lib}); remove any the person does not want.`);
  if (skipped.length) {
    console.log(`Skipped ${skipped.length}:`);
    for (const s of skipped.slice(0, 40)) console.log(`- ${s}`);
  }
}

// ---------- main ----------

const args = parseArgs(process.argv.slice(2));
try {
  switch (args._[0]) {
    case 'check': check(); break;
    case 'scan': await scan(args); break;
    case 'pictures': await pictures(args); break;
    case 'add': addRows(args, true); break;
    case 'status': addRows(args, false); break;
    case 'words': words(args); break;
    case 'order': order(args); break;
    case 'rename': rename(args); break;
    case 'undo': undo(args); break;
    default: console.log(HELP);
  }
} catch (e) {
  console.error(`Error: ${e.message}`);
  process.exitCode = 1;
}
